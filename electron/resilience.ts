import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { userPath, writeFileAtomic } from './paths'
import { getSettings, modelReady } from './settings'
import { PROVIDERS } from './providers'
import { ollamaModels } from './dx'
import { growthMetrics } from './learning'

/**
 * Out-of-the-box intelligence + resilience: hardware detection, health
 * checks, fallback chains, self-healing diagnostics, capability browser.
 */

export interface HardwareInfo {
  cpu: string
  cores: number
  ramGb: number
  platform: string
  recommendedLocalModel: string
  recommendation: string
}

export function hardware(): HardwareInfo {
  const ramGb = os.totalmem() / 1e9
  const recommended = ramGb >= 32 ? 'qwen3-coder:30b'
    : ramGb >= 16 ? 'qwen3:14b'
    : ramGb >= 8 ? 'qwen3:8b'
    : 'qwen3:4b'
  return {
    cpu: os.cpus()[0]?.model ?? 'unknown',
    cores: os.cpus().length,
    ramGb: Number(ramGb.toFixed(1)),
    platform: `${os.type()} ${os.arch()}`,
    recommendedLocalModel: recommended,
    recommendation: `With ${ramGb.toFixed(0)} GB RAM, start local with ${recommended} via Ollama (one-click pull in DX tab). Keyless cloud fallback works with zero setup.`,
  }
}

export async function healthCheck(): Promise<string> {
  const settings = getSettings()
  const lines: string[] = []
  lines.push(`Selected model: ${settings.model} (${modelReady(settings.model) ? 'ready' : 'NOT ready — check key/endpoint'})`)
  lines.push(`Fallback model: ${settings.fallbackModel || '(none set)'}`)
  const readyProviders = PROVIDERS.filter(provider =>
    provider.models.some(model => modelReady(`${provider.id}/${model.id}`)))
  lines.push(`Providers with at least one ready model: ${readyProviders.map(p => p.label).join(', ') || 'none'}`)
  const keyless = PROVIDERS.filter(p => p.keyless)
  lines.push(`Keyless providers preconfigured: ${keyless.map(p => p.label).join(', ')}`)
  const ollama = await ollamaModels()
  lines.push(ollama.ok
    ? `Ollama: online, ${ollama.models.length} local models (${ollama.models.slice(0, 6).map(m => m.name).join(', ')})`
    : `Ollama: offline (${ollama.error ?? 'not running'}) — keyless cloud still works.`)
  try {
    const res = await fetch('https://text.pollinations.ai/models', { signal: AbortSignal.timeout(15_000) })
    lines.push(`Pollinations keyless endpoint: ${res.ok ? 'reachable' : `HTTP ${res.status}`}`)
  } catch {
    lines.push('Pollinations keyless endpoint: unreachable (offline mode still has local models/memory/vault).')
  }
  lines.push(`Offline mode: ${settings.offlineMode ? 'ON (local only)' : 'off'}`)
  lines.push(`Learning: ${settings.learningEnabled ? 'on' : 'off'} · Wicked730 feed: ${settings.wicked730LearningEnabled ? 'on' : 'off'}`)
  return lines.join('\n')
}

export function fallbackChain(): string[] {
  const settings = getSettings()
  const chain: string[] = []
  const push = (model: string) => {
    if (model && !chain.includes(model) && modelReady(model)) chain.push(model)
  }
  push(settings.model)
  push(settings.fallbackModel)
  for (const provider of PROVIDERS.filter(p => p.keyless)) {
    for (const model of provider.models.slice(0, 2)) push(`${provider.id}/${model.id}`)
  }
  push('ollama/qwen3-coder')
  return chain
}

export function selfHeal(): string {
  const lines: string[] = []
  const settings = getSettings()
  if (!modelReady(settings.model)) {
    const chain = fallbackChain()
    lines.push(chain.length
      ? `Selected model not ready. Working fallback available: ${chain[0]}. Switch in the model picker or set it as fallback.`
      : 'No ready model found. Add a provider key in Settings → Connection, or install Ollama for local models.')
  } else {
    lines.push('Selected model is ready.')
  }
  const dataDir = userPath('')
  for (const file of ['settings.json', 'learning.json', 'lifeos.json']) {
    const full = path.join(dataDir, file)
    if (!fs.existsSync(full)) {
      lines.push(`${file}: not created yet (normal on first run).`)
      continue
    }
    try {
      JSON.parse(fs.readFileSync(full, 'utf8'))
      lines.push(`${file}: OK`)
    } catch {
      const backup = `${full}.broken-${Date.now()}`
      fs.renameSync(full, backup)
      lines.push(`${file}: CORRUPT — moved to ${path.basename(backup)}, defaults will be recreated.`)
    }
  }
  const pluginsDir = userPath('plugins')
  if (fs.existsSync(pluginsDir)) {
    const broken = fs.readdirSync(pluginsDir).filter(f => f.endsWith('.lua'))
      .filter(f => !fs.readFileSync(path.join(pluginsDir, f), 'utf8').includes('return'))
    lines.push(broken.length
      ? `Plugins missing return table (will fail to load): ${broken.join(', ')}`
      : 'User plugins look structurally OK.')
  }
  return lines.join('\n')
}

export function autoBackup(): string {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = userPath(`backups/${stamp}`)
  fs.mkdirSync(dest, { recursive: true })
  let copied = 0
  for (const file of ['settings.json', 'learning.json', 'lifeos.json', 'council-presets.json', 'router-rules.json']) {
    const src = userPath(file)
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(dest, file))
      copied += 1
    }
  }
  return `Backed up ${copied} state files to ${dest} (credentials excluded — use encrypted settings backup in Workflow).`
}

export const CAPABILITIES: { area: string; examples: string[] }[] = [
  { area: 'Coding', examples: ['Build a Next.js app with auth', '@codebase explain the payment flow', 'Review my diff and fix issues'] },
  { area: 'Models', examples: ['Ask the council: Postgres vs SQLite?', 'Switch models mid-chat, context carries over', 'Route short prompts to a fast model'] },
  { area: 'Data', examples: ['Query my SQLite DB read-only', 'Test this API with env vars', 'Explain this cron expression'] },
  { area: 'Network', examples: ['Check DNS propagation for my domain', 'Grade my site security headers', 'Is my IP on blocklists?'] },
  { area: 'Security', examples: ['Scan dependencies for CVEs (KEV first)', 'Analyze this binary defensively', 'Write a Sigma rule for this behavior'] },
  { area: 'Memory', examples: ['Learn from this chat', 'Save this research to my vault', 'What do you remember about my project?'] },
  { area: 'Creator', examples: ['Make a thumbnail for my video', 'Generate flashcards for Anki', 'Draft an invoice for a client'] },
  { area: 'Business', examples: ['CRM pipeline for my store', 'Grammar-check this listing', 'Draft a privacy policy template'] },
]

export function growthDashboard(): string {
  return `${growthMetrics()}\n\nFallback chain: ${fallbackChain().join(' → ') || '(none ready)'}\nHardware: ${hardware().recommendation}`
}

export function saveSessionSnapshot(data: unknown): void {
  writeFileAtomic(userPath('session-snapshot.json'), JSON.stringify(data))
}
