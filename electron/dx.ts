import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'

/** Developer experience: model manager, templates, themes, marketplace helpers. */

export interface OllamaModel { name: string; size: number; modified: string }

export async function ollamaModels(): Promise<{ ok: boolean; models: OllamaModel[]; error?: string }> {
  const base = getSettings().ollamaUrl || 'http://localhost:11434'
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`Ollama ${res.status}`)
    const data = await res.json() as { models?: { name: string; size: number; modified_at: string }[] }
    return {
      ok: true,
      models: (data.models ?? []).map(m => ({ name: m.name, size: m.size, modified: m.modified_at })),
    }
  } catch (error) {
    return { ok: false, models: [], error: error instanceof Error ? error.message : String(error) }
  }
}

export async function ollamaPull(model: string): Promise<string> {
  const base = getSettings().ollamaUrl || 'http://localhost:11434'
  const res = await fetch(`${base}/api/pull`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model, stream: false }),
    signal: AbortSignal.timeout(3_600_000),
  })
  if (!res.ok) throw new Error(`Ollama pull ${res.status}: ${(await res.text()).slice(0, 300)}`)
  return `Pulled ${model}.`
}

export function gpuInfo(): Promise<string> {
  return new Promise(resolve => {
    execFile('nvidia-smi', [
      '--query-gpu=name,memory.total,memory.used,utilization.gpu,temperature.gpu',
      '--format=csv,noheader',
    ], { timeout: 10_000 }, (error, stdout) => {
      if (error || !stdout.trim()) {
        resolve(`No NVIDIA GPU detected (nvidia-smi unavailable). CPU: ${os.cpus()[0]?.model ?? '?'} x${os.cpus().length}, RAM ${(os.totalmem() / 1e9).toFixed(1)} GB.`)
        return
      }
      resolve(stdout.trim())
    })
  })
}

export function vramEstimate(paramsB: number, quant: string): string {
  const bytesPerParam: Record<string, number> = {
    Q4_K_M: 0.56, Q5_K_M: 0.68, Q8_0: 1.06, F16: 2,
  }
  const factor = bytesPerParam[quant] ?? 0.56
  const gb = paramsB * factor * 1.15
  return `${paramsB}B at ${quant}: ~${gb.toFixed(1)} GB VRAM (weights + KV cache headroom). ` +
    (gb <= 8 ? 'Fits 8 GB cards.' : gb <= 12 ? 'Fits 12 GB cards.' : gb <= 16 ? 'Fits 16 GB cards.' : gb <= 24 ? 'Fits 24 GB cards.' : 'Needs 32 GB+ or CPU offload.')
}

export interface ProjectTemplate { id: string; name: string; command: string; note: string }

export const TEMPLATES: ProjectTemplate[] = [
  { id: 'nextjs', name: 'Next.js app', command: 'npx create-next-app@latest my-app', note: 'React full-stack, App Router.' },
  { id: 'vite-react', name: 'Vite + React', command: 'npm create vite@latest my-app -- --template react-ts', note: 'Fast SPA starter.' },
  { id: 'fastapi', name: 'FastAPI', command: 'pip install fastapi uvicorn && mkdir my-api', note: 'Python API with OpenAPI docs.' },
  { id: 'django', name: 'Django', command: 'pip install django && django-admin startproject mysite', note: 'Batteries-included Python web.' },
  { id: 'discord-bot', name: 'Discord bot (Node)', command: 'mkdir my-bot && cd my-bot && npm init -y && npm i discord.js', note: 'Slash commands + gateway.' },
  { id: 'chrome-ext', name: 'Chrome extension', command: 'mkdir my-ext (manifest v3)', note: 'Popup + content script + service worker.' },
  { id: 'electron', name: 'Electron app', command: 'npm create electron-app@latest my-app', note: 'Desktop app like Wicked Abyss.' },
  { id: 'tauri', name: 'Tauri app', command: 'npm create tauri-app@latest', note: 'Rust + webview, tiny binaries.' },
  { id: 'godot-game', name: 'Godot game', command: 'godot --editor (new project)', note: '2D/3D game starter.' },
  { id: 'api-express', name: 'Express API', command: 'mkdir my-api && cd my-api && npm init -y && npm i express', note: 'Minimal Node API.' },
  { id: 'telegram-bot', name: 'Telegram bot', command: 'pip install python-telegram-bot', note: 'Polling or webhook bot.' },
  { id: 'mcp-server', name: 'MCP server', command: 'npm i @modelcontextprotocol/sdk', note: 'Tools for Wicked Abyss + other clients.' },
]

export interface ThemeDef { name: string; accent: string; bg: string; surface: string; text: string }

export function loadThemes(): ThemeDef[] {
  try { return JSON.parse(fs.readFileSync(userPath('themes.json'), 'utf8')) as ThemeDef[] } catch { return [] }
}

export function saveTheme(theme: ThemeDef): ThemeDef[] {
  const all = loadThemes().filter(t => t.name !== theme.name)
  all.push(theme)
  writeFileAtomic(userPath('themes.json'), JSON.stringify(all, null, 2))
  return all
}

export async function githubPluginSearch(query: string): Promise<{ name: string; description: string; stars: number; url: string }[]> {
  const res = await fetch(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(`${query} abysscode plugin OR mcp server`)}&sort=stars&per_page=20`,
    { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) },
  )
  if (!res.ok) throw new Error(`GitHub search ${res.status}`)
  const data = await res.json() as {
    items?: { full_name: string; description: string | null; stargazers_count: number; html_url: string }[]
  }
  return (data.items ?? []).map(item => ({
    name: item.full_name,
    description: item.description ?? '',
    stars: item.stargazers_count,
    url: item.html_url,
  }))
}

export function crashLog(): string {
  const candidates = [
    path.join(userPath(''), 'crash.log'),
    path.join(userPath(''), 'logs', 'main.log'),
  ]
  for (const file of candidates) {
    if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').slice(-8000)
  }
  return 'No crash log found. Wicked Abyss is healthy (or logs live elsewhere).'
}
