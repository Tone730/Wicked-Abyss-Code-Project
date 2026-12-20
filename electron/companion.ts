import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import fg from 'fast-glob'
import type { MockRequest, Notebook, NotebookCell } from '../shared/types'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import { getApiKey, getSettings, modelReady } from './settings'

/**
 * Companion + quality: LAN mobile companion, notebook mode, web quality,
 * i18n helper, log viewer, environment doctor, mock/webhook server,
 * load tester, release manager. Network servers are off by default and
 * token-gated; load testing is capped for your own sites.
 */

function run(cmd: string, args: string[], cwd?: string, timeout = 60_000): Promise<{ code: number | null; out: string }> {
  return new Promise(resolve => {
    execFile(cmd, args, { cwd, timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({
        code: error && typeof (error as { code?: unknown }).code === 'number' ? (error as { code: number }).code : error ? 1 : 0,
        out: `${stdout}${stderr ? `\n${stderr}` : ''}`,
      })
    })
  })
}

export function lanAddress(): string {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) return addr.address
    }
  }
  return '127.0.0.1'
}

// ── mobile companion (LAN, token-gated, off by default) ─────────────────────

export interface CompanionHooks {
  status(): { chats: { id: string; title: string; busy: boolean }[]; approvals: { requestId: string; name: string; chatId: string }[] }
  send(text: string): Promise<{ chatId: string }>
  approve(requestId: string, decision: 'allow' | 'deny'): void
}

let companionServer: http.Server | null = null
let companionToken = ''
let companionPort = 0

const COMPANION_HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wicked Abyss Companion</title><style>
body{font-family:system-ui;background:#0b0b12;color:#e8e6f0;margin:0;padding:16px}
h1{font-size:18px}button{background:#7b3ff2;color:#fff;border:0;border-radius:10px;padding:10px 14px;font-size:15px}
button.ghost{background:#1c1c28}textarea{width:100%;box-sizing:border-box;background:#14141f;color:#e8e6f0;border:1px solid #2a2a3a;border-radius:10px;padding:10px;font-size:15px}
.card{background:#14141f;border:1px solid #23232f;border-radius:12px;padding:12px;margin:10px 0}
small{color:#8b8ba3}</style></head><body>
<h1>Wicked Abyss Companion</h1>
<div id="approvals"></div>
<div class="card"><textarea id="text" rows="4" placeholder="Ask Wicked Abyss…"></textarea>
<p><button onclick="send()">Send to Wicked Abyss</button> <small id="msg"></small></p></div>
<div class="card"><b>Chats</b><div id="chats"></div></div>
<script>
const token = new URLSearchParams(location.search).get('t') || '';
async function api(path, body) {
  const res = await fetch(path + '?t=' + token, { method: body ? 'POST' : 'GET',
    headers: {'content-type':'application/json'}, body: body ? JSON.stringify(body) : undefined });
  return res.json();
}
async function refresh() {
  const s = await api('/api/status');
  document.getElementById('chats').innerHTML = s.chats.map(c =>
    '<p>' + (c.busy ? '⏳ ' : '') + c.title.replace(/</g,'&lt;') + '</p>').join('') || '<small>No chats yet</small>';
  document.getElementById('approvals').innerHTML = s.approvals.map(a =>
    '<div class="card"><b>Approve ' + a.name + '?</b><p>' +
    '<button onclick="approve(\\'' + a.requestId + '\\',\\'allow\\')">Allow</button> ' +
    '<button class="ghost" onclick="approve(\\'' + a.requestId + '\\',\\'deny\\')">Deny</button></p></div>').join('');
}
async function send() {
  const text = document.getElementById('text').value.trim();
  if (!text) return;
  document.getElementById('msg').textContent = 'Sending…';
  await api('/api/send', { text });
  document.getElementById('text').value = '';
  document.getElementById('msg').textContent = 'Sent — watch the desktop app.';
  refresh();
}
async function approve(id, decision) { await api('/api/approve', { requestId: id, decision }); refresh(); }
refresh(); setInterval(refresh, 4000);
</script></body></html>`

export function companionState(): { running: boolean; url: string; qr: string } {
  if (!companionServer) return { running: false, url: '', qr: '' }
  const url = `http://${lanAddress()}:${companionPort}/?t=${companionToken}`
  return {
    running: true,
    url,
    qr: `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(url)}`,
  }
}

export function startCompanion(hooks: CompanionHooks): { running: boolean; url: string; qr: string } {
  if (companionServer) return companionState()
  companionToken = randomBytes(12).toString('hex')
  companionServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (url.searchParams.get('t') !== companionToken) {
      res.writeHead(403, { 'content-type': 'text/plain' })
      res.end('Forbidden')
      return
    }
    const json = (value: unknown) => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(value))
    }
    if (url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end(COMPANION_HTML)
      return
    }
    if (url.pathname === '/api/status') return json(hooks.status())
    let body = ''
    req.on('data', d => { body += d })
    req.on('end', () => {
      let parsed: Record<string, string> = {}
      try { parsed = JSON.parse(body || '{}') } catch { /* empty */ }
      if (url.pathname === '/api/send') {
        hooks.send(String(parsed.text ?? '')).then(json).catch(error => json({ error: (error as Error).message }))
      } else if (url.pathname === '/api/approve') {
        hooks.approve(String(parsed.requestId ?? ''), parsed.decision === 'allow' ? 'allow' : 'deny')
        json({ ok: true })
      } else {
        res.writeHead(404)
        res.end()
      }
    })
  })
  companionServer.listen(0, '0.0.0.0', () => {
    const address = companionServer?.address()
    companionPort = typeof address === 'object' && address ? address.port : 0
  })
  return companionState()
}

export function stopCompanion(): void {
  companionServer?.close()
  companionServer = null
  companionToken = ''
  companionPort = 0
}

// ── notebook mode ────────────────────────────────────────────────────────────

const NOTEBOOK_FILE = () => userPath('notebook.json')

export function loadNotebook(): Notebook {
  try {
    return JSON.parse(fs.readFileSync(NOTEBOOK_FILE(), 'utf8')) as Notebook
  } catch {
    return {
      cells: [
        { id: 'c1', kind: 'markdown', source: '# Notebook\nCode, markdown and AI cells. Export as .ipynb anytime.', output: '' },
        { id: 'c2', kind: 'code', source: 'console.log("hello from Wicked Abyss")', output: '' },
      ],
    }
  }
}

export function saveNotebook(notebook: Notebook): Notebook {
  writeFileAtomic(NOTEBOOK_FILE(), JSON.stringify(notebook, null, 2))
  return notebook
}

export async function runCell(cell: NotebookCell, workspace: string): Promise<string> {
  if (cell.kind === 'markdown') return ''
  if (cell.kind === 'ai') {
    const model = getSettings().model
    if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
    const result = await streamMessage(getApiKey() ?? '', {
      model,
      system: 'You are a notebook AI cell. Answer concisely; use code blocks for code.',
      messages: [{ role: 'user', content: [{ type: 'text', text: cell.source }] }],
      effort: getSettings().effort,
      maxTokens: 3_000,
    }, AbortSignal.timeout(300_000))
    return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n')
  }
  const isPython = /^\s*(import|from|def|print|for|while|class)\b/m.test(cell.source) && !cell.source.includes('console.log')
  const cmd = isPython ? (process.platform === 'win32' ? 'python' : 'python3') : process.execPath
  const args = isPython ? ['-c', cell.source] : ['-e', cell.source]
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd: workspace, windowsHide: true, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
    let out = ''
    const timer = setTimeout(() => child.kill(), 60_000)
    child.stdout?.on('data', d => { out += d })
    child.stderr?.on('data', d => { out += d })
    child.on('error', error => { clearTimeout(timer); resolve(`Error: ${error.message}`) })
    child.on('close', code => { clearTimeout(timer); resolve(`${out}${code ? `\n[exit ${code}]` : ''}`.slice(0, 16_000)) })
  })
}

export function notebookIpynb(notebook: Notebook): string {
  return JSON.stringify({
    cells: notebook.cells.map(cell => ({
      cell_type: cell.kind === 'markdown' ? 'markdown' : 'code',
      metadata: cell.kind === 'ai' ? { abysscode: 'ai-cell' } : {},
      source: cell.source.split('\n').map(line => `${line}\n`),
      ...(cell.kind === 'markdown' ? {} : {
        execution_count: null,
        outputs: cell.output ? [{ output_type: 'stream', name: 'stdout', text: cell.output }] : [],
      }),
    })),
    metadata: { kernelspec: { display_name: 'Wicked Abyss', language: 'javascript', name: 'abysscode' } },
    nbformat: 4,
    nbformat_minor: 5,
  }, null, 2)
}

// ── web quality ──────────────────────────────────────────────────────────────

export async function webQuality(url: string): Promise<string> {
  let target = url.trim()
  if (!/^https?:\/\//.test(target)) target = `https://${target}`
  const lines: string[] = []
  // Lighthouse via CLI when available (not bundled — it's heavy).
  const lighthouse = await run(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['--yes', 'lighthouse', target, '--output=json', '--output-path=stdout', '--quiet', '--chrome-flags=--headless=new'],
    undefined, 180_000,
  )
  try {
    const report = JSON.parse(lighthouse.out.slice(lighthouse.out.indexOf('{'))) as {
      categories: Record<string, { title: string; score: number | null }>
    }
    lines.push('Lighthouse:', ...Object.values(report.categories).map(c =>
      `  ${c.title}: ${c.score === null ? '-' : Math.round(c.score * 100)}/100`))
  } catch {
    lines.push('Lighthouse: not available (install Chrome + lighthouse, or run: npx lighthouse <url>)')
  }
  // Accessibility + SEO checks from the HTML itself.
  const res = await fetch(target, {
    headers: { 'user-agent': 'WickedAbyss/1.0 (desktop app)' },
    signal: AbortSignal.timeout(30_000), redirect: 'follow',
  })
  const html = await res.text()
  const checks: [string, boolean][] = [
    ['<title> present', /<title[^>]*>[^<]{3,}<\/title>/i.test(html)],
    ['meta description', /<meta[^>]+name=["']description["'][^>]+content=["'][^"']{20,}/i.test(html)],
    ['lang attribute', /<html[^>]+lang=/i.test(html)],
    ['viewport meta', /<meta[^>]+name=["']viewport["']/i.test(html)],
    ['h1 present (exactly the main heading)', (html.match(/<h1[\s>]/gi) ?? []).length === 1],
    ['images have alt', !/<img(?![^>]*alt=)[^>]*>/i.test(html)],
    ['links have text', !/<a[^>]*>\s*<\/a>/i.test(html)],
    ['Open Graph tags', /property=["']og:title["']/i.test(html)],
    ['canonical link', /rel=["']canonical["']/i.test(html)],
    ['structured data (JSON-LD)', /application\/ld\+json/i.test(html)],
    ['HTTPS', res.url.startsWith('https://')],
    ['compression (gzip/br)', /gzip|br/.test(res.headers.get('content-encoding') ?? '')],
  ]
  lines.push('', `Accessibility/SEO checks for ${res.url}:`,
    ...checks.map(([label, ok]) => `  ${ok ? '✓' : '✕'} ${label}`))
  return lines.join('\n')
}

export async function bundleAnalysis(workspace: string): Promise<string> {
  const distDirs = ['dist', 'build', '.next/static', 'out']
  for (const dir of distDirs) {
    const root = path.join(workspace, dir)
    if (!fs.existsSync(root)) continue
    const files = await fg('**/*', { cwd: root, onlyFiles: true }).catch(() => [] as string[])
    const sized = files.map(rel => {
      let size = 0
      try { size = fs.statSync(path.join(root, rel)).size } catch { /* gone */ }
      return { rel, size }
    }).sort((a, b) => b.size - a.size)
    const total = sized.reduce((sum, f) => sum + f.size, 0)
    const fmt = (n: number) => n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${(n / 1024).toFixed(0)} KB`
    return [
      `${dir}/: ${fmt(total)} in ${sized.length} files`,
      ...sized.slice(0, 25).map(f => `  ${fmt(f.size)}\t${f.rel}`),
    ].join('\n')
  }
  return tr('No hay carpeta dist/build. Compila el proyecto primero.', 'No dist/build folder. Build the project first.')
}

// ── i18n helper ──────────────────────────────────────────────────────────────

export async function extractStrings(workspace: string): Promise<string> {
  const files = await fg('src/**/*.{ts,tsx,js,jsx}', {
    cwd: workspace, onlyFiles: true, ignore: ['**/node_modules/**'],
  }).catch(() => [] as string[])
  const found = new Map<string, string>()
  for (const rel of files.slice(0, 500)) {
    let text = ''
    try { text = fs.readFileSync(path.join(workspace, rel), 'utf8') } catch { continue }
    for (const match of text.matchAll(/>([A-Z][A-Za-z0-9 ,.'!?-]{3,80})</g)) {
      const value = match[1]!.trim()
      if (value && !found.has(value)) found.set(value, rel)
    }
    for (const match of text.matchAll(/(?:label|title|placeholder)=["']([^"']{3,80})["']/g)) {
      if (!found.has(match[1]!)) found.set(match[1]!, rel)
    }
  }
  const entries = [...found.entries()].slice(0, 300)
  return JSON.stringify(Object.fromEntries(entries.map(([value], i) => [`string_${i + 1}`, value])), null, 2)
}

export async function translateLocale(json: string, targetLang: string): Promise<string> {
  const model = getSettings().model
  if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const result = await streamMessage(getApiKey() ?? '', {
    model,
    system: `Translate the values of this JSON locale file into ${targetLang}. Keep keys, placeholders like {name} and %s, and formatting identical. Reply with ONLY the JSON object.`,
    messages: [{ role: 'user', content: [{ type: 'text', text: json.slice(0, 30_000) }] }],
    effort: 'low',
    maxTokens: 8_000,
  }, AbortSignal.timeout(300_000))
  return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('')
    .replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
}

export function writeLocale(workspace: string, name: string, json: string): string {
  JSON.parse(json) // validate before writing
  const clean = path.basename(name).replace(/[^\w.-]/g, '')
  const file = path.join(workspace, clean.endsWith('.json') ? clean : `${clean}.json`)
  writeFileAtomic(file, json)
  return file
}

// ── log viewer + environment doctor ─────────────────────────────────────────

export function tailLog(workspace: string, file: string, filter: string, lines = 200): string {
  const target = path.resolve(workspace, file)
  const text = fs.readFileSync(target, 'utf8')
  const all = text.split(/\r?\n/)
  const picked = filter
    ? all.filter(line => line.toLowerCase().includes(filter.toLowerCase()))
    : all
  return picked.slice(-lines).join('\n').slice(-32_000)
}

export async function explainError(text: string): Promise<string> {
  const model = getSettings().model
  if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const result = await streamMessage(getApiKey() ?? '', {
    model,
    system: 'Explain this error/log excerpt in plain language: what happened, the likely cause, and the concrete fix steps.',
    messages: [{ role: 'user', content: [{ type: 'text', text: text.slice(0, 12_000) }] }],
    effort: getSettings().effort,
    maxTokens: 2_000,
  }, AbortSignal.timeout(300_000))
  return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n')
}

const DOCTOR: { name: string; cmd: string; args: string[]; hint: string }[] = [
  { name: 'Node.js', cmd: 'node', args: ['--version'], hint: 'winget install OpenJS.NodeJS.LTS / nvm' },
  { name: 'npm', cmd: process.platform === 'win32' ? 'npm.cmd' : 'npm', args: ['--version'], hint: 'comes with Node.js' },
  { name: 'Python', cmd: process.platform === 'win32' ? 'python' : 'python3', args: ['--version'], hint: 'winget install Python.Python.3.12 / pyenv' },
  { name: 'Git', cmd: 'git', args: ['--version'], hint: 'winget install Git.Git' },
  { name: 'GitHub CLI', cmd: 'gh', args: ['--version'], hint: 'winget install GitHub.cli' },
  { name: 'Docker', cmd: 'docker', args: ['--version'], hint: 'Docker Desktop' },
  { name: 'Rust', cmd: 'rustc', args: ['--version'], hint: 'rustup.rs' },
  { name: 'Go', cmd: 'go', args: ['version'], hint: 'go.dev/dl' },
  { name: 'Java', cmd: 'java', args: ['-version'], hint: 'winget install Microsoft.OpenJDK.21' },
  { name: '.NET', cmd: 'dotnet', args: ['--version'], hint: 'winget install Microsoft.DotNet.SDK.8' },
  { name: 'Ollama', cmd: 'ollama', args: ['--version'], hint: 'ollama.com' },
  { name: 'ffmpeg', cmd: 'ffmpeg', args: ['-version'], hint: 'winget install Gyan.FFmpeg' },
  { name: 'Bun', cmd: 'bun', args: ['--version'], hint: 'bun.sh' },
  { name: 'Deno', cmd: 'deno', args: ['--version'], hint: 'deno.land' },
]

export async function envDoctor(): Promise<{ name: string; version: string; hint: string }[]> {
  return Promise.all(DOCTOR.map(async tool => {
    const { code, out } = await run(tool.cmd, tool.args, undefined, 15_000)
    return {
      name: tool.name,
      version: code === 0 ? out.trim().split(/\r?\n/)[0]!.slice(0, 80) : '',
      hint: tool.hint,
    }
  }))
}

// ── mock API + webhook receiver ──────────────────────────────────────────────

let mockServer: http.Server | null = null
let mockPort = 0
const mockRequests: MockRequest[] = []
let mockRoutes: { method: string; path: string; status: number; body: string }[] = []

export function mockState(): { running: boolean; url: string; requests: MockRequest[] } {
  return {
    running: Boolean(mockServer),
    url: mockServer ? `http://localhost:${mockPort}` : '',
    requests: [...mockRequests].reverse(),
  }
}

export function startMock(routes: typeof mockRoutes): { running: boolean; url: string } {
  mockRoutes = routes
  if (mockServer) return { running: true, url: `http://localhost:${mockPort}` }
  mockServer = http.createServer((req, res) => {
    let body = ''
    req.on('data', d => { body += d })
    req.on('end', () => {
      const url = new URL(req.url ?? '/', 'http://localhost')
      mockRequests.push({
        at: Date.now(), method: req.method ?? 'GET', path: url.pathname + url.search,
        headers: Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\n'),
        body: body.slice(0, 20_000),
      })
      if (mockRequests.length > 200) mockRequests.shift()
      const route = mockRoutes.find(r =>
        r.method.toUpperCase() === (req.method ?? 'GET') && r.path === url.pathname)
      res.writeHead(route?.status ?? 200, { 'content-type': 'application/json' })
      res.end(route?.body ?? JSON.stringify({ ok: true, mock: true, path: url.pathname }))
    })
  })
  mockServer.listen(0, '127.0.0.1', () => {
    const address = mockServer?.address()
    mockPort = typeof address === 'object' && address ? address.port : 0
  })
  return { running: true, url: `http://localhost:${mockPort}` }
}

export function stopMock(): void {
  mockServer?.close()
  mockServer = null
  mockPort = 0
}

export async function replayRequest(request: MockRequest, targetBase: string): Promise<string> {
  const url = `${targetBase.replace(/\/+$/, '')}${request.path}`
  const res = await fetch(url, {
    method: request.method,
    headers: { 'content-type': 'application/json' },
    body: ['GET', 'HEAD'].includes(request.method) || !request.body ? undefined : request.body,
    signal: AbortSignal.timeout(30_000),
  })
  return `HTTP ${res.status}\n${(await res.text()).slice(0, 8000)}`
}

// ── load tester (capped, for your own sites) ─────────────────────────────────

export async function loadTest(
  url: string, concurrency: number, seconds: number,
): Promise<{ total: number; ok: number; failed: number; avgMs: number; p95Ms: number; buckets: number[] }> {
  const target = url.trim()
  if (!/^https?:\/\//.test(target)) throw new Error(tr('URL http(s) obligatoria.', 'An http(s) URL is required.'))
  const workers = Math.min(50, Math.max(1, concurrency))
  const duration = Math.min(30, Math.max(1, seconds)) * 1000
  const started = Date.now()
  const latencies: number[] = []
  const buckets = new Array(Math.ceil(duration / 1000)).fill(0) as number[]
  let ok = 0
  let failed = 0
  const worker = async () => {
    while (Date.now() - started < duration) {
      const at = Date.now()
      try {
        const res = await fetch(target, { signal: AbortSignal.timeout(10_000) })
        await res.arrayBuffer()
        if (res.ok) ok++
        else failed++
      } catch {
        failed++
      }
      latencies.push(Date.now() - at)
      const bucket = Math.min(buckets.length - 1, Math.floor((Date.now() - started) / 1000))
      buckets[bucket] = (buckets[bucket] ?? 0) + 1
    }
  }
  await Promise.all(Array.from({ length: workers }, worker))
  const sorted = [...latencies].sort((a, b) => a - b)
  return {
    total: ok + failed, ok, failed,
    avgMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
    p95Ms: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
    buckets,
  }
}

// ── release manager ──────────────────────────────────────────────────────────

export function bumpVersion(workspace: string, part: 'major' | 'minor' | 'patch'): string {
  const file = path.join(workspace, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as { version: string }
  const [major, minor, patch] = pkg.version.split('.').map(Number)
  pkg.version = part === 'major'
    ? `${(major ?? 0) + 1}.0.0`
    : part === 'minor' ? `${major}.${(minor ?? 0) + 1}.0` : `${major}.${minor}.${(patch ?? 0) + 1}`
  writeFileAtomic(file, `${JSON.stringify(pkg, null, 2)}\n`)
  return pkg.version
}

export async function releaseNotes(workspace: string): Promise<string> {
  const { out } = await run('git', ['log', '--oneline', '-40'], workspace)
  return out
}

export async function githubRelease(workspace: string, tag: string, notes: string): Promise<string> {
  if (!/^v?[\w.-]+$/.test(tag)) throw new Error('Invalid tag')
  const { code, out } = await run('gh', ['release', 'create', tag, '--notes', notes || tag], workspace, 120_000)
  if (code !== 0) throw new Error(out.slice(-1500))
  return out.trim()
}

export async function publishPackage(workspace: string, registry: 'npm' | 'pypi' | 'crates'): Promise<string> {
  const commands: Record<typeof registry, [string, string[]]> = {
    npm: [process.platform === 'win32' ? 'npm.cmd' : 'npm', ['publish']],
    pypi: [process.platform === 'win32' ? 'python' : 'python3', ['-m', 'twine', 'upload', 'dist/*']],
    crates: ['cargo', ['publish']],
  }
  const [cmd, args] = commands[registry]
  const { code, out } = await run(cmd, args, workspace, 300_000)
  if (code !== 0) throw new Error(out.slice(-2000))
  return out.slice(-2000)
}
