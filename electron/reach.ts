import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import fg from 'fast-glob'
import type { RouterRule } from '../shared/types'
import { lanAddress } from './companion'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import { getApiKey, getSettings, modelReady } from './settings'
import type { Tool } from './tools'

/**
 * Intelligence + reach: smart model router, semantic cache, offline queue,
 * research mode, meeting notes, learning center, crypto dev tools
 * (read-only), accessibility audit, LAN collaborative sessions.
 */

function store<T>(name: string, fallback: T) {
  const file = () => userPath(name)
  return {
    read(): T {
      try { return JSON.parse(fs.readFileSync(file(), 'utf8')) as T } catch { return fallback }
    },
    write(value: T): T {
      writeFileAtomic(file(), JSON.stringify(value, null, 2))
      return value
    },
  }
}

async function askModel(model: string, system: string, text: string, maxTokens = 4_000): Promise<string> {
  const result = await streamMessage(getApiKey() ?? '', {
    model, system,
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    effort: getSettings().effort,
    maxTokens,
  }, AbortSignal.timeout(300_000))
  return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim()
}

// ── smart router + semantic cache + offline queue ───────────────────────────

const rulesStore = store<RouterRule[]>('router-rules.json', [
  { id: 'r1', name: 'Code → coder model', pattern: 'code|function|bug|refactor|typescript|python', model: '', enabled: true },
  { id: 'r2', name: 'Quick questions → fast model', pattern: '^.{0,80}$', model: '', enabled: false },
])

export function listRouterRules(): RouterRule[] {
  return rulesStore.read()
}

export function saveRouterRules(rules: RouterRule[]): RouterRule[] {
  return rulesStore.write(rules.slice(0, 50))
}

const LOCAL_PREFIX = /^(ollama|lmstudio|llamacpp|localai|jan|koboldcpp|local)\//i

export function routeModel(prompt: string): { model: string; reason: string } {
  const settings = getSettings()
  if (settings.offlineMode) {
    const local = settings.model && LOCAL_PREFIX.test(settings.model) ? settings.model : 'ollama/qwen3-coder'
    return { model: local, reason: 'offline mode: local models only' }
  }
  if (settings.routerEnabled) {
    for (const rule of rulesStore.read()) {
      if (!rule.enabled || !rule.model) continue
      try {
        if (new RegExp(rule.pattern, 'i').test(prompt) && modelReady(rule.model)) {
          return { model: rule.model, reason: `rule "${rule.name}"` }
        }
      } catch { /* bad regex in a rule: skip it */ }
    }
    // Heuristics: long/complex → keep the strong selected model; short → fallback/fast if set.
    if (prompt.length < 120 && settings.fallbackModel && modelReady(settings.fallbackModel)) {
      return { model: settings.fallbackModel, reason: 'short prompt → fast fallback model' }
    }
  }
  return { model: settings.model, reason: 'selected model' }
}

interface CacheEntry { prompt: string; answer: string; model: string; at: number }
const cacheStore = store<CacheEntry[]>('semantic-cache.json', [])

function tokens(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/\W+/).filter(t => t.length > 2))
}

export function cacheLookup(prompt: string): CacheEntry | null {
  const wanted = tokens(prompt)
  let best: { entry: CacheEntry; score: number } | null = null
  for (const entry of cacheStore.read()) {
    const have = tokens(entry.prompt)
    const overlap = [...wanted].filter(t => have.has(t)).length
    const score = overlap / Math.max(1, Math.min(wanted.size, have.size))
    if (score > 0.85 && (!best || score > best.score)) best = { entry, score }
  }
  return best?.entry ?? null
}

export function cacheStoreAnswer(prompt: string, answer: string, model: string): void {
  const entries = cacheStore.read().filter(e => e.prompt !== prompt)
  entries.push({ prompt, answer, model, at: Date.now() })
  cacheStore.write(entries.slice(-500))
}

export function cacheStats(): { entries: number } {
  return { entries: cacheStore.read().length }
}

export function cacheClear(): void {
  cacheStore.write([])
}

const queueStore = store<{ id: string; prompt: string; at: number }[]>('offline-queue.json', [])

export function queuePrompt(prompt: string): { id: string; prompt: string; at: number }[] {
  const queue = queueStore.read()
  queue.push({ id: randomUUID(), prompt, at: Date.now() })
  return queueStore.write(queue.slice(-100))
}

export function listQueue(): { id: string; prompt: string; at: number }[] {
  return queueStore.read()
}

export function clearQueue(): void {
  queueStore.write([])
}

// ── research mode ────────────────────────────────────────────────────────────

const NEWS_FEEDS = [
  'https://feeds.bbci.co.uk/news/technology/rss.xml',
  'https://hnrss.org/frontpage',
  'https://www.theverge.com/rss/index.xml',
]

export async function research(topic: string): Promise<string> {
  const sources: { title: string; url: string; text: string }[] = []
  // Wikipedia
  try {
    const search = await (await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(topic)}&format=json&srlimit=3`,
      { signal: AbortSignal.timeout(30_000) },
    )).json() as { query?: { search?: { title: string }[] } }
    for (const hit of search.query?.search ?? []) {
      const summary = await (await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(hit.title)}`,
        { signal: AbortSignal.timeout(30_000) },
      )).json() as { extract?: string; content_urls?: { desktop?: { page: string } } }
      if (summary.extract) {
        sources.push({ title: hit.title, url: summary.content_urls?.desktop?.page ?? '', text: summary.extract })
      }
    }
  } catch { /* source down */ }
  // News RSS matching the topic
  for (const feed of NEWS_FEEDS) {
    try {
      const xml = await (await fetch(feed, { signal: AbortSignal.timeout(20_000) })).text()
      for (const [, block] of xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)) {
        const title = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/.exec(block!)?.[1]?.trim() ?? ''
        const link = /<link>([\s\S]*?)<\/link>/.exec(block!)?.[1]?.trim() ?? ''
        if (title.toLowerCase().includes(topic.toLowerCase().split(' ')[0]!)) {
          sources.push({ title, url: link, text: title })
        }
      }
    } catch { /* feed down */ }
  }
  if (!sources.length) throw new Error(tr('Sin fuentes para ese tema.', 'No sources found for that topic.'))
  const model = getSettings().model
  const cited = sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}\n${s.text}`).join('\n\n')
  if (!modelReady(model)) return cited
  const answer = await askModel(model,
    'Write a research brief from these sources only. Cite every claim like [1], [2]. End with a Sources list. Note disagreements between sources.',
    `Topic: ${topic}\n\n${cited.slice(0, 40_000)}`)
  return `${answer}\n\n---\n${sources.map((s, i) => `[${i + 1}] ${s.title} — ${s.url}`).join('\n')}`
}

export async function newsDigest(): Promise<string> {
  const items: string[] = []
  for (const feed of NEWS_FEEDS) {
    try {
      const xml = await (await fetch(feed, { signal: AbortSignal.timeout(20_000) })).text()
      for (const [, block] of [...xml.matchAll(/<item[\s>]([\s\S]*?)<\/item>/g)].slice(0, 8)) {
        const title = /<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/.exec(block!)?.[1]?.trim()
        const link = /<link>([\s\S]*?)<\/link>/.exec(block!)?.[1]?.trim()
        if (title) items.push(`- ${title}\n  ${link ?? ''}`)
      }
    } catch { /* feed down */ }
  }
  return items.join('\n') || tr('Sin noticias (feeds no disponibles).', 'No news (feeds unavailable).')
}

// ── meeting notes ────────────────────────────────────────────────────────────

export async function meetingNotes(audioBase64: string, mime: string): Promise<string> {
  const settings = getSettings()
  if (!settings.whisperUrl) {
    throw new Error(tr(
      'Configura la URL de Whisper en Ajustes (dictado) para transcribir.',
      'Set the Whisper URL in Settings (dictation) to transcribe.',
    ))
  }
  const form = new FormData()
  form.append('file', new Blob([Buffer.from(audioBase64, 'base64')], { type: mime }), 'meeting.webm')
  form.append('model', settings.whisperModel || 'whisper-1')
  const res = await fetch(`${settings.whisperUrl.replace(/\/+$/, '')}/v1/audio/transcriptions`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(300_000),
  })
  if (!res.ok) throw new Error(`Whisper HTTP ${res.status}`)
  const data = await res.json() as { text: string }
  const transcript = data.text ?? ''
  if (!modelReady(settings.model)) return transcript
  const summary = await askModel(settings.model,
    'Turn this meeting transcript into notes: summary, decisions, action items with owners if named, open questions.',
    transcript.slice(0, 40_000))
  return `${summary}\n\n---\nTranscript:\n${transcript}`
}

// ── learning center ──────────────────────────────────────────────────────────

export async function learningMaterial(
  workspace: string, kind: 'tutorial' | 'quiz' | 'interview' | 'socratic', topic: string,
): Promise<string> {
  const model = getSettings().model
  if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const files = await fg('**/*.{ts,tsx,js,py,rs,go,md}', {
    cwd: workspace, onlyFiles: true,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**'],
  }).catch(() => [] as string[])
  const prompts: Record<typeof kind, string> = {
    tutorial: `Write a hands-on tutorial teaching ${topic || 'this codebase'} using the actual files listed. Steps with code, checkpoints, and a final exercise.`,
    quiz: `Write a 10-question quiz about ${topic || 'this codebase'} (mix of multiple choice and short answer). Put answers upside-down at the end under a spoiler heading.`,
    interview: `Interview prep for ${topic || 'a role using this stack'}: 12 likely questions with strong answer outlines grounded in this project's files.`,
    socratic: `Act as a Socratic tutor about ${topic || 'this codebase'}: ask me ONE probing question at a time, wait for my answer, and guide me to discover how it works. Start with your first question now.`,
  }
  return askModel(model, 'You are a patient, concrete teacher.',
    `${prompts[kind]}\n\nProject files:\n${files.slice(0, 200).join('\n')}`)
}

// ── crypto dev tools (read-only, no keys, no signing) ───────────────────────

const RPC = 'https://ethereum-rpc.publicnode.com'

async function rpc(method: string, params: unknown[]): Promise<string> {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const data = await res.json() as { result?: string; error?: { message: string } }
  if (data.error) throw new Error(data.error.message)
  return data.result ?? '0x0'
}

export async function walletBalance(address: string): Promise<string> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address.trim())) throw new Error('Invalid Ethereum address')
  const [balance, nonce, gas] = await Promise.all([
    rpc('eth_getBalance', [address.trim(), 'latest']),
    rpc('eth_getTransactionCount', [address.trim(), 'latest']),
    rpc('eth_gasPrice', []),
  ])
  const eth = Number(BigInt(balance)) / 1e18
  const gwei = Number(BigInt(gas)) / 1e9
  return `${address.trim()}\nBalance: ${eth.toFixed(6)} ETH\nTransactions (nonce): ${Number(BigInt(nonce))}\nGas price: ${gwei.toFixed(2)} gwei`
}

export function abiEncode(types: string, values: string): string {
  const typeList = types.split(',').map(t => t.trim()).filter(Boolean)
  const valueList = values.split(',').map(v => v.trim())
  if (typeList.length !== valueList.length) throw new Error('Types and values count differ')
  const words = typeList.map((type, i) => {
    const value = valueList[i]!
    if (type === 'address') return value.replace(/^0x/, '').padStart(64, '0').toLowerCase()
    if (type === 'bool') return (value === 'true' ? '1' : '0').padStart(64, '0')
    if (/^u?int\d*$/.test(type)) return BigInt(value).toString(16).padStart(64, '0')
    if (type === 'bytes32') return value.replace(/^0x/, '').padEnd(64, '0').toLowerCase()
    throw new Error(`Unsupported static type ${type} (supported: address, bool, uint, bytes32)`)
  })
  return `0x${words.join('')}`
}

export function abiDecode(types: string, data: string): string {
  const typeList = types.split(',').map(t => t.trim()).filter(Boolean)
  const hex = data.replace(/^0x/, '')
  return typeList.map((type, i) => {
    const word = hex.slice(i * 64, i * 64 + 64)
    if (type === 'address') return `${type}: 0x${word.slice(24)}`
    if (type === 'bool') return `${type}: ${BigInt(`0x${word || '0'}`) !== 0n}`
    if (/^u?int\d*$/.test(type)) return `${type}: ${BigInt(`0x${word || '0'}`).toString()}`
    return `${type}: 0x${word}`
  }).join('\n')
}

// ── accessibility audit ──────────────────────────────────────────────────────

export async function a11yAudit(workspace: string): Promise<string> {
  const files = await fg('src/**/*.{tsx,jsx,html}', { cwd: workspace, onlyFiles: true }).catch(() => [] as string[])
  const issues: string[] = []
  for (const rel of files.slice(0, 500)) {
    let text = ''
    try { text = fs.readFileSync(path.join(workspace, rel), 'utf8') } catch { continue }
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      if (/<img(?![^>]*alt=)/.test(line)) issues.push(`${rel}:${index + 1} img without alt`)
      if (/<button(?![^>]*aria-label)[^>]*>\s*</.test(line) && !/>\s*[A-Za-z{]/.test(line)) {
        issues.push(`${rel}:${index + 1} icon button may need aria-label`)
      }
      if (/<input(?![^>]*aria-label)(?![^>]*placeholder)/.test(line)) {
        issues.push(`${rel}:${index + 1} input without label/placeholder`)
      }
      if (/onClick/.test(line) && /<div/.test(line) && !/role=/.test(line)) {
        issues.push(`${rel}:${index + 1} clickable div without role/keyboard handler`)
      }
    })
  }
  return issues.length
    ? `${issues.length} potential issues:\n${issues.slice(0, 200).join('\n')}`
    : tr('Sin problemas evidentes de accesibilidad en el código fuente.', 'No obvious accessibility issues in the source.')
}

// ── collaborative LAN sessions (view/comment, off by default) ───────────────

let collabServer: http.Server | null = null
let collabToken = ''
let collabPort = 0
const collabComments: { at: number; name: string; text: string }[] = []
let collabSnapshot = ''

export function collabState(): { running: boolean; url: string; comments: typeof collabComments } {
  return {
    running: Boolean(collabServer),
    url: collabServer ? `http://${lanAddress()}:${collabPort}/?t=${collabToken}` : '',
    comments: [...collabComments].reverse(),
  }
}

export function startCollab(snapshot: string): { running: boolean; url: string } {
  collabSnapshot = snapshot
  if (collabServer) return { running: true, url: collabState().url }
  collabToken = randomBytes(12).toString('hex')
  collabServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.searchParams.get('t') !== collabToken) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    if (req.method === 'POST' && url.pathname === '/comment') {
      let body = ''
      req.on('data', d => { body += d })
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body) as { name?: string; text?: string }
          if (parsed.text?.trim()) {
            collabComments.push({ at: Date.now(), name: String(parsed.name ?? 'Guest').slice(0, 40), text: parsed.text.slice(0, 2000) })
          }
        } catch { /* ignore */ }
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end('{"ok":true}')
      })
      return
    }
    const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')
    res.writeHead(200, { 'content-type': 'text/html' })
    res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wicked Abyss session</title><style>body{font-family:system-ui;background:#0b0b12;color:#e8e6f0;margin:0;padding:16px}
pre{white-space:pre-wrap;background:#14141f;border-radius:12px;padding:14px}textarea,input{width:100%;box-sizing:border-box;background:#14141f;color:#e8e6f0;border:1px solid #2a2a3a;border-radius:10px;padding:10px;margin:4px 0}
button{background:#7b3ff2;color:#fff;border:0;border-radius:10px;padding:10px 14px}</style></head><body>
<h2>Shared Wicked Abyss session (view + comment)</h2><pre>${escape(collabSnapshot)}</pre>
<input id="name" placeholder="Your name"><textarea id="text" rows="3" placeholder="Comment…"></textarea>
<button onclick="send()">Comment</button><div id="done"></div><script>
async function send(){await fetch('/comment?t=${collabToken}',{method:'POST',headers:{'content-type':'application/json'},
body:JSON.stringify({name:document.getElementById('name').value,text:document.getElementById('text').value})});
document.getElementById('text').value='';document.getElementById('done').textContent='Sent.';}
</script></body></html>`)
  })
  collabServer.listen(0, '0.0.0.0', () => {
    const address = collabServer?.address()
    collabPort = typeof address === 'object' && address ? address.port : 0
  })
  return { running: true, url: collabState().url }
}

export function stopCollab(): void {
  collabServer?.close()
  collabServer = null
  collabToken = ''
  collabPort = 0
}

// ── agent tools ──────────────────────────────────────────────────────────────

const P = { type: 'string' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

export const REACH_TOOLS: Tool[] = [
  {
    schema: schema('wallet_balance',
      'Read-only Ethereum wallet balance + gas price via public RPC. No keys, no signing, no trading.',
      { address: P }, ['address']),
    kind: 'read',
    paths: () => [],
    async run(input) {
      return { text: await walletBalance(String(input.address ?? '')) }
    },
  },
  {
    schema: schema('abi_codec',
      'ABI encode/decode static types (address, bool, uint, bytes32). action=encode needs types+values; decode needs types+data.',
      { action: { type: 'string', enum: ['encode', 'decode'] }, types: P, values: P, data: P },
      ['action', 'types']),
    kind: 'read',
    paths: () => [],
    async run(input) {
      return {
        text: String(input.action) === 'encode'
          ? abiEncode(String(input.types), String(input.values ?? ''))
          : abiDecode(String(input.types), String(input.data ?? '')),
      }
    },
  },
  {
    schema: schema('research_topic',
      'Multi-source research brief with citations (Wikipedia + news RSS), synthesized by the selected model.',
      { topic: P }, ['topic']),
    kind: 'read',
    paths: () => [],
    async run(input) {
      return { text: (await research(String(input.topic ?? ''))).slice(0, 28_000) }
    },
  },
]
