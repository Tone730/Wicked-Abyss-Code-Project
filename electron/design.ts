import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import tls from 'node:tls'
import type { Tool } from './tools'

const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

/**
 * Design + dev tools: external coding-agent presets, keyless design helpers
 * (Iconify icons, Google Fonts, palettes), GraphQL/WebSocket/MQTT testers,
 * SSL + security-headers checkers, uptime monitor, port checker (own LAN).
 */

export interface CodingAgentPreset {
  id: string
  name: string
  kind: 'cli' | 'vscode' | 'web' | 'framework'
  install: string
  run: string
  site: string
  note: string
}

export const CODING_AGENTS: CodingAgentPreset[] = [
  { id: 'aider', name: 'Aider', kind: 'cli', install: 'pip install aider-chat', run: 'aider', site: 'https://aider.chat', note: 'Pair-programming CLI, git-aware.' },
  { id: 'openhands', name: 'OpenHands', kind: 'web', install: 'docker run ghcr.io/all-hands-ai/openhands', run: 'http://localhost:3000', site: 'https://github.com/All-Hands-AI/OpenHands', note: 'Autonomous dev agent in Docker.' },
  { id: 'swe-agent', name: 'SWE-agent', kind: 'cli', install: 'pip install sweagent (or clone repo)', run: 'sweagent run', site: 'https://swe-agent.com', note: 'Research agent for GitHub issues.' },
  { id: 'cline', name: 'Cline', kind: 'vscode', install: 'VS Code extension: Cline', run: 'code --install-extension saoudrizwan.claude-dev', site: 'https://cline.bot', note: 'VS Code agent with approvals.' },
  { id: 'roo-code', name: 'Roo Code', kind: 'vscode', install: 'VS Code extension: Roo Code', run: 'code --install-extension RooVeterinaryInc.roo-cline', site: 'https://roocode.com', note: 'Cline fork, modes + custom agents.' },
  { id: 'continue', name: 'Continue', kind: 'vscode', install: 'VS Code/JetBrains extension: Continue', run: 'code --install-extension Continue.continue', site: 'https://continue.dev', note: 'Open-source autocomplete + chat.' },
  { id: 'cody', name: 'Cody (Sourcegraph)', kind: 'vscode', install: 'VS Code extension: Cody', run: 'code --install-extension sourcegraph.cody-ai', site: 'https://sourcegraph.com/cody', note: 'Codebase-aware assistant.' },
  { id: 'tabby', name: 'Tabby', kind: 'cli', install: 'docker run tabbyml/tabby serve', run: 'tabby serve --model StarCoder2-3B', site: 'https://tabby.tabbyml.com', note: 'Self-hosted code completion.' },
  { id: 'gpt-engineer', name: 'GPT Engineer', kind: 'cli', install: 'pip install gpt-engineer', run: 'gpte', site: 'https://github.com/AntonOsika/gpt-engineer', note: 'Spec → codebase generator.' },
  { id: 'metagpt', name: 'MetaGPT', kind: 'framework', install: 'pip install metagpt', run: 'metagpt "build a todo app"', site: 'https://github.com/geekan/MetaGPT', note: 'Multi-agent software company.' },
  { id: 'autogen', name: 'AutoGen', kind: 'framework', install: 'pip install autogen-agentchat', run: 'python -m autogenstudio ui', site: 'https://microsoft.github.io/autogen', note: 'Microsoft multi-agent framework.' },
  { id: 'crewai', name: 'CrewAI', kind: 'framework', install: 'pip install crewai', run: 'crewai run', site: 'https://crewai.com', note: 'Role-based agent crews.' },
  { id: 'langgraph', name: 'LangGraph', kind: 'framework', install: 'pip install langgraph', run: 'langgraph dev', site: 'https://langchain-ai.github.io/langgraph', note: 'Stateful agent graphs.' },
  { id: 'smolagents', name: 'smolagents', kind: 'framework', install: 'pip install smolagents', run: 'python -c "from smolagents import CodeAgent"', site: 'https://github.com/huggingface/smolagents', note: 'Hugging Face minimal agents.' },
  { id: 'open-interpreter', name: 'Open Interpreter', kind: 'cli', install: 'pip install open-interpreter', run: 'interpreter', site: 'https://openinterpreter.com', note: 'Natural-language computer control.' },
  { id: 'opencode', name: 'OpenCode', kind: 'cli', install: 'npm i -g opencode-ai', run: 'opencode', site: 'https://opencode.ai', note: 'Terminal agent, 200+ providers via models.dev.' },
  { id: 'kilo-code', name: 'Kilo Code', kind: 'vscode', install: 'VS Code extension: Kilo Code', run: 'code --install-extension kilocode.Kilo-Code', site: 'https://kilocode.ai', note: 'Roo/Cline lineage, orchestrator mode.' },
  { id: 'crush', name: 'Crush', kind: 'cli', install: 'brew install charmbracelet/tap/crush (or go install)', run: 'crush', site: 'https://github.com/charmbracelet/crush', note: 'Charm terminal agent.' },
  { id: 'goose', name: 'Goose', kind: 'cli', install: 'Download from block.github.io/goose', run: 'goose session', site: 'https://block.github.io/goose', note: 'Block open-source agent, MCP-native.' },
  { id: 'gemini-cli', name: 'Gemini CLI', kind: 'cli', install: 'npm i -g @google/gemini-cli', run: 'gemini', site: 'https://github.com/google-gemini/gemini-cli', note: 'Google terminal agent.' },
  { id: 'codex-cli', name: 'Codex CLI', kind: 'cli', install: 'npm i -g @openai/codex', run: 'codex', site: 'https://github.com/openai/codex', note: 'OpenAI terminal agent.' },
  { id: 'claude-code', name: 'Claude Code', kind: 'cli', install: 'npm i -g @anthropic-ai/claude-code', run: 'claude', site: 'https://docs.anthropic.com/en/docs/claude-code', note: 'Anthropic terminal agent.' },
]

export async function iconSearch(query: string): Promise<{ icons: string[]; svg: (name: string) => string }> {
  const res = await fetch(
    `https://api.iconify.design/search?query=${encodeURIComponent(query)}&limit=48`,
    { signal: AbortSignal.timeout(20_000) },
  )
  if (!res.ok) throw new Error(`Iconify ${res.status}`)
  const data = await res.json() as { icons?: string[] }
  return {
    icons: data.icons ?? [],
    svg: name => `https://api.iconify.design/${name.replace(':', '/')}.svg`,
  }
}

export interface FontPair { heading: string; body: string; css: string }

export const FONT_PAIRS: FontPair[] = [
  ['Playfair Display', 'Inter'], ['Space Grotesk', 'Inter'], ['Sora', 'Inter'],
  ['Fraunces', 'Work Sans'], ['Bricolage Grotesque', 'Inter'], ['Instrument Serif', 'Instrument Sans'],
  ['Clash Display', 'Satoshi'], ['General Sans', 'Inter'], ['DM Serif Display', 'DM Sans'],
  ['Archivo', 'Archivo'], ['Manrope', 'Manrope'], ['Plus Jakarta Sans', 'Inter'],
  ['Outfit', 'Inter'], ['Urbanist', 'Inter'], ['Lexend', 'Inter'], ['Figtree', 'Figtree'],
].map(([heading = '', body = '']) => ({
  heading, body,
  css: `@import url('https://fonts.googleapis.com/css2?family=${heading.replace(/ /g, '+')}:wght@500;700&family=${body.replace(/ /g, '+')}:wght@400;500;600&display=swap');\nfont-family: '${body}', sans-serif; /* headings: '${heading}' */`,
}))

export async function graphqlRequest(input: {
  url: string; query: string; variables?: string; headers?: string
}): Promise<{ status: number; ms: number; body: string }> {
  const started = Date.now()
  let headers: Record<string, string> = { 'content-type': 'application/json' }
  try { headers = { ...headers, ...(JSON.parse(input.headers || '{}') as Record<string, string>) } } catch { /* keep defaults */ }
  let variables: unknown
  try { variables = input.variables ? JSON.parse(input.variables) : undefined } catch { variables = undefined }
  const res = await fetch(input.url, {
    method: 'POST', headers,
    body: JSON.stringify({ query: input.query, variables }),
    signal: AbortSignal.timeout(60_000),
  })
  return { status: res.status, ms: Date.now() - started, body: (await res.text()).slice(0, 40_000) }
}

export async function wsTest(url: string, message: string): Promise<string[]> {
  return new Promise(resolve => {
    const log: string[] = []
    let done = false
    const finish = () => { if (!done) { done = true; resolve(log) } }
    try {
      const ws = new WebSocket(url)
      const timer = setTimeout(() => { log.push('(timeout)'); try { ws.close() } catch { /* noop */ } finish() }, 12_000)
      ws.addEventListener('open', () => {
        log.push('connected')
        if (message) { ws.send(message); log.push(`sent: ${message.slice(0, 200)}`) }
      })
      ws.addEventListener('message', event => {
        log.push(`received: ${String(event.data).slice(0, 500)}`)
        if (log.length > 12) { clearTimeout(timer); ws.close(); finish() }
      })
      ws.addEventListener('error', () => { log.push('error'); clearTimeout(timer); finish() })
      ws.addEventListener('close', event => { log.push(`closed (${event.code})`); clearTimeout(timer); finish() })
    } catch (error) {
      resolve([`error: ${error instanceof Error ? error.message : String(error)}`])
    }
  })
}

/** Minimal MQTT 3.1.1 CONNECT + SUBSCRIBE probe (no native deps). */
export function mqttProbe(host: string, port: number, topic: string): Promise<string[]> {
  return new Promise(resolve => {
    const log: string[] = []
    const socket = net.connect(port, host)
    const timer = setTimeout(() => { socket.destroy(); log.push('(timeout)'); resolve(log) }, 10_000)
    const encodeString = (value: string) => {
      const buf = Buffer.from(value)
      return Buffer.concat([Buffer.from([buf.length >> 8, buf.length & 0xff]), buf])
    }
    socket.on('connect', () => {
      log.push(`tcp connected to ${host}:${port}`)
      const variable = Buffer.concat([
        encodeString('MQTT'), Buffer.from([4, 0x02, 0, 30]),
      ])
      const payload = encodeString(`abysscode-${Math.random().toString(36).slice(2, 8)}`)
      const packet = Buffer.concat([Buffer.from([0x10, variable.length + payload.length]), variable, payload])
      socket.write(packet)
    })
    let stage = 0
    socket.on('data', data => {
      if (stage === 0 && data[0] === 0x20) {
        log.push(`CONNACK return code ${data[3]}${data[3] === 0 ? ' (accepted)' : ''}`)
        stage = 1
        const variable = Buffer.from([0, 1])
        const payload = Buffer.concat([encodeString(topic || '#'), Buffer.from([0])])
        const packet = Buffer.concat([Buffer.from([0x82, variable.length + payload.length]), variable, payload])
        socket.write(packet)
        log.push(`subscribed to ${topic || '#'}`)
      } else if (data[0] === 0x90) {
        log.push('SUBACK received — broker is live')
        clearTimeout(timer); socket.end(); resolve(log)
      } else if (((data[0] ?? 0) & 0xf0) === 0x30) {
        log.push(`message: ${data.toString('utf8').slice(2, 300)}`)
      }
    })
    socket.on('error', error => { clearTimeout(timer); log.push(`error: ${error.message}`); resolve(log) })
  })
}

export interface SslInfo {
  host: string
  validFrom: string
  validTo: string
  daysLeft: number
  issuer: string
  subject: string
  protocol: string
  cipher: string
  authorized: boolean
  sans: string[]
}

export function sslCheck(host: string, port = 443): Promise<SslInfo> {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port, servername: host, timeout: 15_000 }, () => {
      const cert = socket.getPeerCertificate(true)
      const cipher = socket.getCipher()
      const info: SslInfo = {
        host,
        validFrom: cert.valid_from ?? '',
        validTo: cert.valid_to ?? '',
        daysLeft: cert.valid_to ? Math.round((new Date(cert.valid_to).getTime() - Date.now()) / 86_400_000) : -1,
        issuer: JSON.stringify(cert.issuer ?? {}),
        subject: JSON.stringify(cert.subject ?? {}),
        protocol: socket.getProtocol() ?? '',
        cipher: cipher ? `${cipher.name} (${cipher.version})` : '',
        authorized: socket.authorized,
        sans: (cert.subjectaltname ?? '').split(',').map(s => s.trim()).slice(0, 30),
      }
      socket.end()
      resolve(info)
    })
    socket.on('error', reject)
    socket.on('timeout', () => { socket.destroy(); reject(new Error('timeout')) })
  })
}

const SECURITY_HEADERS: [string, string][] = [
  ['strict-transport-security', 'Forces HTTPS'],
  ['content-security-policy', 'Limits script/resource sources'],
  ['x-content-type-options', 'Blocks MIME sniffing'],
  ['x-frame-options', 'Clickjacking protection'],
  ['referrer-policy', 'Controls referrer leakage'],
  ['permissions-policy', 'Limits browser features'],
  ['cross-origin-opener-policy', 'Isolates browsing context'],
  ['x-xss-protection', 'Legacy XSS filter'],
]

export async function securityHeaders(url: string): Promise<{
  grade: string; score: number; present: [string, string][]; missing: [string, string][]
}> {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(30_000) })
  const present: [string, string][] = []
  const missing: [string, string][] = []
  for (const [name, why] of SECURITY_HEADERS) {
    const value = res.headers.get(name)
    if (value) present.push([name, value.slice(0, 160)])
    else missing.push([name, `${why} — missing`])
  }
  const score = Math.round((present.length / SECURITY_HEADERS.length) * 100)
  const grade = score >= 87 ? 'A' : score >= 62 ? 'B' : score >= 50 ? 'C' : score >= 37 ? 'D' : 'F'
  return { grade, score, present, missing }
}

export async function uptimeCheck(url: string): Promise<{ up: boolean; status: number; ms: number; error?: string }> {
  const started = Date.now()
  try {
    const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) })
    return { up: res.status < 500, status: res.status, ms: Date.now() - started }
  } catch (error) {
    return { up: false, status: 0, ms: Date.now() - started, error: error instanceof Error ? error.message : String(error) }
  }
}

export function portCheck(host: string, ports: number[]): Promise<{ port: number; open: boolean }[]> {
  return Promise.all(ports.slice(0, 64).map(port => new Promise<{ port: number; open: boolean }>(resolve => {
    const socket = net.connect(port, host)
    const done = (open: boolean) => { socket.destroy(); resolve({ port, open }) }
    socket.setTimeout(2_500)
    socket.on('connect', () => done(true))
    socket.on('timeout', () => done(false))
    socket.on('error', () => done(false))
  })))
}

export function designTokens(workspace: string): { files: string[]; tokens: Record<string, string> } {
  const tokens: Record<string, string> = {}
  const files: string[] = []
  const candidates = [
    'tailwind.config.js', 'tailwind.config.ts', 'src/index.css', 'src/globals.css',
    'src/styles/globals.css', 'tokens.json', 'design-tokens.json', 'theme.json',
  ]
  for (const rel of candidates) {
    const full = path.join(workspace, rel)
    if (!fs.existsSync(full)) continue
    files.push(rel)
    const text = fs.readFileSync(full, 'utf8').slice(0, 200_000)
    for (const match of text.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) tokens[`--${match[1] ?? ''}`] = (match[2] ?? '').trim()
    for (const match of text.matchAll(/["']?([\w-]+)["']?\s*:\s*["'](#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsl\([^)]+\))["']/g)) {
      tokens[match[1] ?? ''] = match[2] ?? ''
    }
  }
  return { files, tokens }
}

export const DESIGN_TOOLS: Tool[] = [
  {
    schema: {
      name: 'coding_agents',
      description: 'List external coding-agent presets (Aider, OpenHands, Cline, Roo, Continue, OpenCode, Kilo, Crush…) with install/run commands.',
      input_schema: { type: 'object', properties: {} },
    },
    kind: 'read',
    paths: () => [],
    run: async () => ({
      text: CODING_AGENTS.map(a => `${a.name} [${a.kind}] — ${a.note}\n  install: ${a.install}\n  run: ${a.run}\n  ${a.site}`).join('\n'),
    }),
  },
  {
    schema: {
      name: 'ssl_check',
      description: 'Check a host TLS certificate: expiry, issuer, protocol, cipher, SANs.',
      input_schema: {
        type: 'object',
        properties: { host: { type: 'string' }, port: { type: 'number' } },
        required: ['host'],
      },
    },
    kind: 'read',
    paths: () => [],
    run: async input => {
      const info = await sslCheck(str(input, 'host').replace(/^https?:\/\//, '').split('/')[0] ?? '', Number(input.port) || 443)
      return { text: JSON.stringify(info, null, 2) }
    },
  },
  {
    schema: {
      name: 'security_headers',
      description: 'Grade a URL HTTP security headers (HSTS, CSP, X-Frame-Options…).',
      input_schema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
    kind: 'read',
    paths: () => [],
    run: async input => ({ text: JSON.stringify(await securityHeaders(str(input, 'url')), null, 2) }),
  },
  {
    schema: {
      name: 'icon_search',
      description: 'Search Iconify (200k+ icons, keyless). Returns names + SVG URLs.',
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
    kind: 'read',
    paths: () => [],
    run: async input => {
      const { icons, svg } = await iconSearch(str(input, 'query'))
      return { text: icons.map(name => `${name} — ${svg(name)}`).join('\n') || 'No icons found.' }
    },
  },
]
