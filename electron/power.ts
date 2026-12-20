import { execFile, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fg from 'fast-glob'
import { tr } from './i18n'
import { expandHome } from './paths'
import { getSettings } from './settings'
import { isInside, type Tool } from './tools'

/**
 * Desktop Commander-style power tools. System-touching ones sit behind the
 * "power tools" toggle (off by default) on top of the normal approval rules.
 * Registry and services are read-only; nothing here writes to the OS.
 */

function requirePower(): void {
  if (!getSettings().powerToolsEnabled) {
    throw new Error(tr(
      'Herramientas avanzadas apagadas: actívalas en el panel Toolbox.',
      'Power tools are off: enable them in the Toolbox panel.',
    ))
  }
}

function run(cmd: string, args: string[], timeout = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && !stdout) reject(new Error((stderr || error.message).trim().slice(0, 1000)))
      else resolve(stdout)
    })
  })
}

const P = { type: 'string' }
const N = { type: 'number' }
const B = { type: 'boolean' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cs|c|cpp|h|rb|php|lua|json|md|txt|yml|yaml|toml|html|css|sh|ps1|sql|xml|env|gitignore)$/i

export const searchReplaceTool: Tool = {
  schema: schema('search_replace_files',
    'Search (and optionally replace) text across project files. Dry-run by default: set apply=true to write. Regex supported with regex=true; $1 groups work in replacement.',
    { find: P, replace: P, glob: P, regex: B, apply: B }, ['find']),
  kind: 'write',
  paths: (_input, workspace) => [workspace],
  async run(input, ctx) {
    const find = String(input.find ?? '')
    if (!find) throw new Error('find is required')
    const replace = String(input.replace ?? '')
    const apply = input.apply === true
    const pattern = String(input.glob ?? '**/*')
    const files = await fg(pattern, {
      cwd: ctx.workspace, onlyFiles: true, dot: false,
      ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**'],
    })
    const re = input.regex === true ? new RegExp(find, 'g') : null
    const hits: string[] = []
    let total = 0
    for (const rel of files.slice(0, 2000)) {
      if (!TEXT_EXT.test(rel) && !input.glob) continue
      const file = path.join(ctx.workspace, rel)
      let text: string
      try {
        if (fs.statSync(file).size > 1024 * 1024) continue
        text = fs.readFileSync(file, 'utf8')
      } catch { continue }
      const count = re ? [...text.matchAll(re)].length : text.split(find).length - 1
      if (count === 0) continue
      total += count
      hits.push(`${rel}: ${count}`)
      if (apply) {
        fs.writeFileSync(file, re ? text.replace(re, replace) : text.split(find).join(replace))
      }
      if (hits.length >= 100) break
    }
    return {
      text: `${apply ? 'Replaced' : 'Would replace'} ${total} occurrence(s) in ${hits.length} file(s)${apply ? '' : ' (dry run — set apply=true to write)'}:\n${hits.join('\n')}`,
    }
  },
}

export const dirTreeTool: Tool = {
  schema: schema('dir_tree',
    'Directory tree with file sizes, depth-limited. Path may be inside the workspace or any folder (power tools).',
    { path: P, depth: N }),
  kind: 'read',
  paths: () => [],
  async run(input, ctx) {
    const root = path.resolve(ctx.workspace, expandHome(String(input.path ?? '.')))
    if (!isInside(root, ctx.workspace)) requirePower()
    const maxDepth = Math.min(6, Math.max(1, Number(input.depth ?? 3)))
    const lines: string[] = []
    const walk = (dir: string, depth: number, prefix: string) => {
      if (lines.length > 600) return
      let entries: fs.Dirent[]
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
      entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
      for (const entry of entries.slice(0, 120)) {
        if (entry.name === 'node_modules' || entry.name === '.git') {
          lines.push(`${prefix}${entry.name}/ (skipped)`)
          continue
        }
        if (entry.isDirectory()) {
          lines.push(`${prefix}${entry.name}/`)
          if (depth < maxDepth) walk(path.join(dir, entry.name), depth + 1, `${prefix}  `)
        } else {
          let size = 0
          try { size = fs.statSync(path.join(dir, entry.name)).size } catch { /* gone */ }
          lines.push(`${prefix}${entry.name} (${size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`})`)
        }
      }
    }
    walk(root, 1, '')
    return { text: `${root}\n${lines.join('\n')}`.slice(0, 24_000) }
  },
}

export const diskUsageTool: Tool = {
  schema: schema('disk_usage',
    'Largest files and folders under a path (default: workspace).',
    { path: P }),
  kind: 'read',
  paths: () => [],
  async run(input, ctx) {
    const root = path.resolve(ctx.workspace, expandHome(String(input.path ?? '.')))
    if (!isInside(root, ctx.workspace)) requirePower()
    const sizes = new Map<string, number>()
    const files: { file: string; size: number }[] = []
    const walk = (dir: string, depth: number): number => {
      let total = 0
      let entries: fs.Dirent[]
      try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return 0 }
      for (const entry of entries) {
        if (entry.name === '.git') continue
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          const size = walk(full, depth + 1)
          if (depth <= 2) sizes.set(path.relative(root, full), size)
          total += size
        } else {
          let size = 0
          try { size = fs.statSync(full).size } catch { /* gone */ }
          files.push({ file: path.relative(root, full), size })
          total += size
        }
      }
      return total
    }
    const total = walk(root, 0)
    const fmt = (n: number) => n > 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : n > 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${(n / 1024).toFixed(0)} KB`
    const topDirs = [...sizes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)
    const topFiles = files.sort((a, b) => b.size - a.size).slice(0, 20)
    return {
      text: [
        `${root}: ${fmt(total)} total`,
        '\nLargest folders:', ...topDirs.map(([name, size]) => `  ${fmt(size)}\t${name}`),
        '\nLargest files:', ...topFiles.map(f => `  ${fmt(f.size)}\t${f.file}`),
      ].join('\n'),
    }
  },
}

// File watcher: one watcher at a time, recent changes kept in memory.
let watcher: fs.FSWatcher | null = null
let watchedDir = ''
const watchEvents: string[] = []

export const fileWatchTool: Tool = {
  schema: schema('file_watch',
    'Watch a folder for changes: action=start (path), stop, or events (recent changes since start).',
    { action: { type: 'string', enum: ['start', 'stop', 'events'] }, path: P }, ['action']),
  kind: 'read',
  paths: () => [],
  async run(input, ctx) {
    const action = String(input.action)
    if (action === 'stop') {
      watcher?.close()
      watcher = null
      return { text: `Stopped watching ${watchedDir || '(nothing)'}.` }
    }
    if (action === 'events') {
      return { text: watcher ? `Watching ${watchedDir}\n${watchEvents.slice(-100).join('\n') || '(no changes yet)'}` : 'Not watching anything. Use action=start.' }
    }
    const dir = path.resolve(ctx.workspace, expandHome(String(input.path ?? '.')))
    watcher?.close()
    watchEvents.length = 0
    watchedDir = dir
    watcher = fs.watch(dir, { recursive: true }, (event, filename) => {
      watchEvents.push(`${new Date().toISOString()} ${event} ${filename ?? ''}`)
      if (watchEvents.length > 500) watchEvents.splice(0, 100)
    })
    return { text: `Watching ${dir} recursively. Ask for action=events to see changes.` }
  },
}

// Process start with captured output (companion to process_list/process_kill).
const started = new Map<number, { child: ChildProcess; command: string; output: string }>()

export const processStartTool: Tool = {
  schema: schema('process_start',
    'Start a long-running program and capture its output (power tools). Returns a pid; use process_output to read, process_kill to stop.',
    { command: P, args: { type: 'array', items: P }, cwd: P }, ['command']),
  kind: 'exec',
  paths: () => [],
  async run(input, ctx) {
    requirePower()
    const command = String(input.command ?? '')
    const args = Array.isArray(input.args) ? input.args.map(String) : []
    const child = spawn(command, args, {
      cwd: input.cwd ? path.resolve(ctx.workspace, expandHome(String(input.cwd))) : ctx.workspace,
      windowsHide: true, detached: false,
    })
    const pid = child.pid ?? -1
    const entry = { child, command: [command, ...args].join(' '), output: '' }
    started.set(pid, entry)
    const capture = (d: Buffer) => { entry.output = (entry.output + d.toString()).slice(-32_000) }
    child.stdout?.on('data', capture)
    child.stderr?.on('data', capture)
    child.on('error', error => { entry.output += `\n[error] ${error.message}` })
    await new Promise(resolve => setTimeout(resolve, 800))
    return { text: `Started pid ${pid}: ${entry.command}\n${entry.output.slice(-2000) || '(no output yet)'}` }
  },
}

export const processOutputTool: Tool = {
  schema: schema('process_output', 'Read captured output of a process started with process_start.', { pid: N }, ['pid']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const entry = started.get(Number(input.pid))
    if (!entry) return { text: 'No such started process (it may have exited and been forgotten).', isError: true }
    return { text: `${entry.command} (pid ${input.pid}, ${entry.child.exitCode === null ? 'running' : `exited ${entry.child.exitCode}`})\n${entry.output.slice(-16_000) || '(no output)'}` }
  },
}

export const systemDetailTool: Tool = {
  schema: schema('system_detail',
    'Detailed system info: CPU model/cores/load, RAM, disks, network interfaces, uptime, OS build.',
    {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const cpus = os.cpus()
    const nets = Object.entries(os.networkInterfaces())
      .flatMap(([name, addrs]) => (addrs ?? []).filter(a => !a.internal).map(a => `  ${name}: ${a.address} (${a.family})`))
    let disks = ''
    try {
      const stats = fs.statfsSync(process.platform === 'win32' ? 'C:\\' : '/')
      const total = stats.blocks * stats.bsize
      const free = stats.bavail * stats.bsize
      disks = `Disk: ${(free / 1024 ** 3).toFixed(1)} GB free of ${(total / 1024 ** 3).toFixed(1)} GB`
    } catch { /* statfs unavailable */ }
    return {
      text: [
        `OS: ${os.type()} ${os.release()} (${os.arch()}) · host ${os.hostname()}`,
        `CPU: ${cpus[0]?.model ?? '?'} × ${cpus.length} · load ${os.loadavg().map(n => n.toFixed(2)).join(' ')}`,
        `RAM: ${(os.freemem() / 1024 ** 3).toFixed(1)} GB free of ${(os.totalmem() / 1024 ** 3).toFixed(1)} GB`,
        disks,
        `Uptime: ${(os.uptime() / 3600).toFixed(1)} h · Node ${process.version} · Electron ${process.versions.electron ?? '-'}`,
        'Network:', ...nets,
      ].filter(Boolean).join('\n'),
    }
  },
}

export const windowListTool: Tool = {
  schema: schema('window_list', 'List open windows with titles (Windows, power tools).', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    requirePower()
    if (process.platform !== 'win32') return { text: 'window_list is Windows-only.', isError: true }
    const out = await run('powershell.exe', [
      '-NoProfile', '-Command',
      "Get-Process | Where-Object { $_.MainWindowTitle } | ForEach-Object { \"$($_.Id)`t$($_.ProcessName)`t$($_.MainWindowTitle)\" }",
    ])
    return { text: out.trim() || '(no titled windows)' }
  },
}

export const registryReadTool: Tool = {
  schema: schema('registry_read',
    'Read a Windows registry key (read-only, power tools). Example: HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    { key: P }, ['key']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    requirePower()
    if (process.platform !== 'win32') return { text: 'registry_read is Windows-only.', isError: true }
    const key = String(input.key ?? '')
    if (!/^HK(CU|LM|CR|U|CC)\\[\w\\ .()-]+$/.test(key)) throw new Error('Key must look like HKCU\\Software\\...')
    const out = await run('reg.exe', ['query', key])
    return { text: out.slice(0, 16_000) }
  },
}

export const serviceListTool: Tool = {
  schema: schema('service_list', 'List OS services and their state (Windows sc query / systemd, read-only, power tools). Optional name filter.', { filter: P }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    requirePower()
    const filter = String(input.filter ?? '').toLowerCase()
    const out = process.platform === 'win32'
      ? await run('powershell.exe', ['-NoProfile', '-Command', "Get-Service | ForEach-Object { \"$($_.Status)`t$($_.Name)`t$($_.DisplayName)\" }"])
      : await run('systemctl', ['list-units', '--type=service', '--no-pager', '--plain'])
    const lines = out.split(/\r?\n/).filter(line => !filter || line.toLowerCase().includes(filter))
    return { text: lines.slice(0, 300).join('\n') || '(no services match)' }
  },
}

export const envReadTool: Tool = {
  schema: schema('env_read',
    'Read environment variables of the Wicked Abyss process (names, or one value by name). Secret-looking values are masked.',
    { name: P }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    requirePower()
    const name = String(input.name ?? '').trim()
    const secret = /key|token|secret|password|auth/i
    if (name) {
      const value = process.env[name]
      if (value === undefined) return { text: `${name} is not set.`, isError: true }
      return { text: `${name}=${secret.test(name) ? `${value.slice(0, 2)}••••(${value.length} chars)` : value}` }
    }
    return {
      text: Object.keys(process.env).sort()
        .map(key => `${key}=${secret.test(key) ? '••••' : (process.env[key] ?? '').slice(0, 80)}`)
        .join('\n').slice(0, 16_000),
    }
  },
}

export const POWER_TOOLS: Tool[] = [
  searchReplaceTool, dirTreeTool, diskUsageTool, fileWatchTool,
  processStartTool, processOutputTool, systemDetailTool, windowListTool,
  registryReadTool, serviceListTool, envReadTool,
]
