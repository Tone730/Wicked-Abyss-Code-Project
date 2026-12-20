import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { DevScript, DevServerState } from '../shared/types'
import { browserConsoleLines, browserNavigate, clearBrowserConsole } from './browser'
import { tr } from './i18n'
import { getSettings } from './settings'
import type { Tool } from './tools'

/**
 * Dev server manager: detects package.json scripts (plus a few framework
 * fallbacks), starts/stops one server at a time, captures its logs, detects
 * the localhost URL it prints, and feeds the preview console back as context.
 * Starting processes is off by default (Settings.devServerEnabled).
 */

interface Running {
  child: ChildProcess
  script: string
  command: string
  workspace: string
  url: string | null
  port: number | null
  startedAt: number
  exitCode: number | null
  logs: string[]
}

let running: Running | null = null
let onChange: ((state: DevServerState) => void) | null = null

export function setDevServerHandler(handler: (state: DevServerState) => void): void {
  onChange = handler
}

function publish(): void {
  onChange?.(devServerState())
}

const WEB_SCRIPTS = ['dev', 'start', 'serve', 'preview', 'develop', 'watch']

export function detectDevScripts(workspace: string): DevScript[] {
  const scripts: DevScript[] = []
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>
      packageManager?: string
    }
    const manager = pkg.packageManager?.split('@')[0] || (fs.existsSync(path.join(workspace, 'pnpm-lock.yaml')) ? 'pnpm' : fs.existsSync(path.join(workspace, 'yarn.lock')) ? 'yarn' : 'npm')
    for (const [name, command] of Object.entries(pkg.scripts ?? {})) {
      scripts.push({
        name,
        command: `${manager} run ${name}`,
        detail: command,
        web: WEB_SCRIPTS.includes(name) || /vite|next|nuxt|astro|webpack|parcel|serve|http-server|live-server/.test(command),
      })
    }
  } catch { /* no package.json */ }
  if (fs.existsSync(path.join(workspace, 'manage.py'))) {
    scripts.push({ name: 'django', command: 'python manage.py runserver', detail: 'Django dev server', web: true })
  }
  if (fs.existsSync(path.join(workspace, 'Cargo.toml')) && fs.existsSync(path.join(workspace, 'Trunk.toml'))) {
    scripts.push({ name: 'trunk', command: 'trunk serve', detail: 'Rust/WASM dev server', web: true })
  }
  return scripts.sort((a, b) => Number(b.web) - Number(a.web) || a.name.localeCompare(b.name))
}

export function devServerState(): DevServerState {
  if (!running) {
    return { running: false, script: '', command: '', url: null, port: null, pid: null, startedAt: null, exitCode: null, logs: [] }
  }
  return {
    running: running.exitCode === null,
    script: running.script,
    command: running.command,
    url: running.url,
    port: running.port,
    pid: running.child.pid ?? null,
    startedAt: running.startedAt,
    exitCode: running.exitCode,
    logs: running.logs.slice(-300),
  }
}

function noteOutput(chunk: string): void {
  if (!running) return
  const clean = chunk.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
  for (const line of clean.split(/\r?\n/)) {
    if (line.trim()) running.logs.push(line.slice(0, 500))
  }
  if (running.logs.length > 600) running.logs.splice(0, running.logs.length - 600)
  const url = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::(\d{2,5}))?[^\s'"]*/i.exec(clean)
  if (url) {
    running.port = url[1] ? Number(url[1]) : running.port
    running.url = url[0].replace('0.0.0.0', 'localhost').replace(/\/$/, '')
  } else {
    const port = /(?:port|listening on|running at)[^\d]{0,24}(\d{2,5})/i.exec(clean)
    if (port && !running.url) {
      running.port = Number(port[1])
      running.url = `http://localhost:${running.port}`
    }
  }
  publish()
}

export function startDevServer(workspace: string, scriptName: string): DevServerState {
  if (!getSettings().devServerEnabled) {
    throw new Error(tr('El gestor de servidores dev está desactivado. Actívalo en el panel Dev.', 'The dev server manager is off. Enable it in the Dev panel.'))
  }
  if (running && running.exitCode === null) stopDevServer()
  const script = detectDevScripts(workspace).find(s => s.name === scriptName)
  if (!script) throw new Error(tr(`No existe el script "${scriptName}".`, `There is no "${scriptName}" script.`))
  const child = spawn(script.command, {
    cwd: workspace,
    shell: true,
    windowsHide: true,
    detached: process.platform !== 'win32',
    env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
  })
  running = {
    child,
    script: script.name,
    command: script.command,
    workspace,
    url: null,
    port: null,
    startedAt: Date.now(),
    exitCode: null,
    logs: [`$ ${script.command}`],
  }
  child.stdout?.on('data', (data: Buffer) => noteOutput(data.toString('utf8')))
  child.stderr?.on('data', (data: Buffer) => noteOutput(data.toString('utf8')))
  child.on('error', error => noteOutput(`error: ${error.message}`))
  child.on('close', code => {
    if (running?.child === child) {
      running.exitCode = code
      running.logs.push(`[exit ${code ?? '?'}]`)
      publish()
    }
  })
  publish()
  return devServerState()
}

export function stopDevServer(): DevServerState {
  const current = running
  if (current && current.exitCode === null && current.child.pid) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(current.child.pid), '/T', '/F'], { windowsHide: true })
    } else {
      try { process.kill(-current.child.pid, 'SIGTERM') } catch { current.child.kill('SIGTERM') }
    }
    current.logs.push('[stopped by Wicked Abyss]')
  }
  publish()
  return devServerState()
}

export function openDevPreview(): { ok: boolean; url?: string; error?: string } {
  const url = running?.url
  if (!url) return { ok: false, error: tr('Todavía no se detectó la URL local. Mira los logs del servidor.', 'No localhost URL detected yet. Check the server logs.') }
  browserNavigate(url)
  return { ok: true, url }
}

/** Dev-server logs + preview console, formatted as agent context. */
export function previewContext(clear = false): string {
  const state = devServerState()
  const consoleLines = browserConsoleLines()
  if (clear) clearBrowserConsole()
  const parts = [
    `Dev server: ${state.running ? `running (${state.command})` : state.script ? `exited ${state.exitCode} (${state.command})` : 'not started'}`,
    ...(state.url ? [`Preview URL: ${state.url}`] : []),
    '',
    '## Server logs (last lines)',
    state.logs.slice(-80).join('\n') || '(empty)',
    '',
    '## Preview browser console',
    consoleLines.slice(-80).join('\n') || '(empty)',
  ]
  return parts.join('\n').slice(0, 24_000)
}

// ── agent tools ──────────────────────────────────────────────────────────────

const P = { type: 'string' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

export const devServerTool: Tool = {
  schema: schema('dev_server',
    'Manage the project dev server: action=list shows package.json scripts, start runs one (script name), stop kills it, logs returns output + detected localhost URL, preview opens the URL in the Wicked Abyss browser panel. Needs the dev server toggle in the Dev panel.',
    { action: { type: 'string', enum: ['list', 'start', 'stop', 'logs', 'preview'] }, script: P },
    ['action']),
  kind: 'exec',
  paths: () => [],
  async run(input, ctx) {
    const action = String(input.action ?? 'list')
    if (action === 'list') {
      const scripts = detectDevScripts(ctx.workspace)
      return { text: scripts.length ? scripts.map(s => `- ${s.name}${s.web ? ' (web)' : ''}: ${s.command}  # ${s.detail}`).join('\n') : 'No package.json scripts found.' }
    }
    if (action === 'start') {
      const script = String(input.script ?? '').trim()
        || detectDevScripts(ctx.workspace).find(s => s.web)?.name
        || ''
      if (!script) return { text: 'No web dev script found; pass script explicitly.', isError: true }
      const state = startDevServer(ctx.workspace, script)
      return { text: `Started "${state.script}" (${state.command}), pid ${state.pid}. Use dev_server logs / preview_console to check the URL and errors.` }
    }
    if (action === 'stop') return { text: `Stopped. ${JSON.stringify({ ...devServerState(), logs: undefined })}` }
    if (action === 'preview') {
      const result = openDevPreview()
      return result.ok ? { text: `Preview open: ${result.url}` } : { text: result.error!, isError: true }
    }
    return { text: previewContext() }
  },
}

export const previewConsoleTool: Tool = {
  schema: schema('preview_console',
    'Read the dev preview context: server logs plus everything the preview page wrote to its JavaScript console (errors included). Use after starting a dev server or changing frontend code. clear=true empties the console buffer after reading.',
    { clear: { type: 'boolean' } }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    return { text: previewContext(input.clear === true) }
  },
}

export const DEV_TOOLS: Tool[] = [devServerTool, previewConsoleTool]
