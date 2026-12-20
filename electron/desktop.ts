import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { clipboard, desktopCapturer, screen, shell } from 'electron'
import { tr } from './i18n'
import { expandHome } from './paths'
import type { Tool, ToolContext, ToolResult } from './tools'

/**
 * Desktop Commander-style tools, Git/GitHub tools, build/compile tools and
 * screen control. Everything mutating is kind write/exec so the existing
 * approval system (ask / auto-edit / full) gates it.
 */

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new Error(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

function resolvePath(p: string, workspace: string): string {
  return path.resolve(workspace, expandHome(p.trim()))
}

function run(cmd: string, args: string[], cwd: string, ctx?: ToolContext, timeoutMs = 300_000): Promise<ToolResult> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true })
    let out = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    const onAbort = () => child.kill()
    ctx?.signal.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.stderr.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.on('error', err => {
      clearTimeout(timer)
      resolve({ text: `${cmd}: ${err.message}`, isError: true })
    })
    child.on('close', code => {
      clearTimeout(timer)
      ctx?.signal.removeEventListener('abort', onAbort)
      const text = out.trim().slice(-24_000) || `(exit ${code})`
      resolve({ text: code === 0 ? text : `${text}\n[exit ${code}]`, isError: code !== 0 })
    })
  })
}

function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}
const P = { type: 'string' }

// ── files (Desktop Commander style) ─────────────────────────────────────────

export const fileMove: Tool = {
  schema: schema('file_move', 'Move or rename a file/folder.', { from: P, to: P }, ['from', 'to']),
  kind: 'write',
  paths: (i, w) => [resolvePath(str(i, 'from'), w), resolvePath(str(i, 'to'), w)],
  async run(i, ctx) {
    const from = resolvePath(str(i, 'from'), ctx.workspace)
    const to = resolvePath(str(i, 'to'), ctx.workspace)
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.renameSync(from, to)
    return { text: `Moved ${from} -> ${to}` }
  },
}

export const fileCopy: Tool = {
  schema: schema('file_copy', 'Copy a file/folder (recursive).', { from: P, to: P }, ['from', 'to']),
  kind: 'write',
  paths: (i, w) => [resolvePath(str(i, 'from'), w), resolvePath(str(i, 'to'), w)],
  async run(i, ctx) {
    const from = resolvePath(str(i, 'from'), ctx.workspace)
    const to = resolvePath(str(i, 'to'), ctx.workspace)
    fs.cpSync(from, to, { recursive: true })
    return { text: `Copied ${from} -> ${to}` }
  },
}

export const fileDelete: Tool = {
  schema: schema('file_delete', 'Delete a file/folder (recursive). Use with care.', { path: P }, ['path']),
  kind: 'write',
  paths: (i, w) => [resolvePath(str(i, 'path'), w)],
  async run(i, ctx) {
    const target = resolvePath(str(i, 'path'), ctx.workspace)
    fs.rmSync(target, { recursive: true, force: true })
    return { text: `Deleted ${target}` }
  },
}

export const dirCreate: Tool = {
  schema: schema('dir_create', 'Create a folder (with parents).', { path: P }, ['path']),
  kind: 'write',
  paths: (i, w) => [resolvePath(str(i, 'path'), w)],
  async run(i, ctx) {
    const target = resolvePath(str(i, 'path'), ctx.workspace)
    fs.mkdirSync(target, { recursive: true })
    return { text: `Created ${target}` }
  },
}

export const fileZip: Tool = {
  schema: schema('file_zip', 'Zip a file/folder, or unzip an archive when action="unzip".',
    { action: { type: 'string', enum: ['zip', 'unzip'] }, from: P, to: P }, ['action', 'from', 'to']),
  kind: 'exec',
  paths: (i, w) => [resolvePath(str(i, 'from'), w), resolvePath(str(i, 'to'), w)],
  async run(i, ctx) {
    const from = resolvePath(str(i, 'from'), ctx.workspace)
    const to = resolvePath(str(i, 'to'), ctx.workspace)
    if (process.platform === 'win32') {
      const script = str(i, 'action') === 'zip'
        ? `Compress-Archive -LiteralPath '${from.replace(/'/g, "''")}' -DestinationPath '${to.replace(/'/g, "''")}' -Force`
        : `Expand-Archive -LiteralPath '${from.replace(/'/g, "''")}' -DestinationPath '${to.replace(/'/g, "''")}' -Force`
      return run('powershell.exe', ['-NoProfile', '-Command', script], ctx.workspace, ctx)
    }
    return str(i, 'action') === 'zip'
      ? run('zip', ['-r', to, path.basename(from)], path.dirname(from), ctx)
      : run('unzip', ['-o', from, '-d', to], ctx.workspace, ctx)
  },
}

export const processList: Tool = {
  schema: schema('process_list', 'List running processes (name, pid, memory). Optional name filter.', { filter: P }),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const filter = str(i, 'filter', false)
    if (process.platform === 'win32') {
      const script = filter
        ? `Get-Process | Where-Object { $_.ProcessName -like '*${filter.replace(/'/g, '')}*' } | Select-Object -First 60 ProcessName,Id,@{n='MB';e={[math]::Round($_.WS/1MB)}} | Format-Table -AutoSize | Out-String`
        : `Get-Process | Sort-Object WS -Descending | Select-Object -First 40 ProcessName,Id,@{n='MB';e={[math]::Round($_.WS/1MB)}} | Format-Table -AutoSize | Out-String`
      return run('powershell.exe', ['-NoProfile', '-Command', script], ctx.workspace, ctx, 60_000)
    }
    return run('ps', ['aux', '--sort=-%mem'], ctx.workspace, ctx, 60_000)
  },
}

export const processKill: Tool = {
  schema: schema('process_kill', 'Kill a process by pid or exact name.', { pid: { type: 'number' }, name: P }),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const pid = typeof i.pid === 'number' ? i.pid : 0
    const name = str(i, 'name', false)
    if (pid > 0) {
      process.kill(pid)
      return { text: `Killed pid ${pid}` }
    }
    if (!name) throw new Error('pid or name required')
    return process.platform === 'win32'
      ? run('taskkill', ['/IM', name, '/F'], ctx.workspace, ctx, 60_000)
      : run('pkill', ['-x', name], ctx.workspace, ctx, 60_000)
  },
}

export const clipboardTool: Tool = {
  schema: schema('clipboard', 'Read the clipboard, or write text to it when text is given.', { text: P }),
  kind: 'write',
  paths: () => [],
  async run(i) {
    const text = str(i, 'text', false)
    if (text) {
      clipboard.writeText(text)
      return { text: `Clipboard set (${text.length} chars)` }
    }
    return { text: (await clipboard.readText()) || '(clipboard empty)' }
  },
}

export const openApp: Tool = {
  schema: schema('open_app', 'Open an app, file, folder or URL with the OS default handler.', { target: P }, ['target']),
  kind: 'exec',
  paths: (i, w) => /^https?:/i.test(str(i, 'target')) ? [] : [resolvePath(str(i, 'target'), w)],
  async run(i, ctx) {
    const target = str(i, 'target')
    if (/^https?:/i.test(target)) await shell.openExternal(target)
    else {
      const resolved = resolvePath(target, ctx.workspace)
      const error = await shell.openPath(resolved)
      if (error) return { text: error, isError: true }
    }
    return { text: `Opened ${target}` }
  },
}

export const systemInfo: Tool = {
  schema: schema('system_info', 'OS, CPU, RAM, disk and installed dev tool versions (node, python, git, dotnet, java, go, rust, gh).', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const lines = [
      `OS: ${os.type()} ${os.release()} (${os.arch()})`,
      `CPU: ${os.cpus()[0]?.model ?? '?'} x${os.cpus().length}`,
      `RAM: ${Math.round(os.totalmem() / 1e9)} GB total, ${Math.round(os.freemem() / 1e9)} GB free`,
      `Home: ${os.homedir()}`,
    ]
    for (const [name, args] of [
      ['node', ['--version']], ['python', ['--version']], ['python3', ['--version']],
      ['git', ['--version']], ['gh', ['--version']], ['dotnet', ['--version']],
      ['java', ['-version']], ['go', ['version']], ['rustc', ['--version']],
      ['cargo', ['--version']], ['gcc', ['--version']], ['ollama', ['--version']],
    ] as [string, string[]][]) {
      const r = spawnSync(name, args, { encoding: 'utf8', timeout: 8_000, windowsHide: true })
      const first = `${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n')[0]?.trim()
      if (first) lines.push(`${name}: ${first}`)
    }
    return { text: lines.join('\n') }
  },
}

// ── git + GitHub ─────────────────────────────────────────────────────────────

function gitTool(name: string, description: string, props: Record<string, unknown>, required: string[],
  args: (i: Record<string, unknown>) => string[], kind: Tool['kind'] = 'exec'): Tool {
  return {
    schema: schema(name, description, props, required),
    kind,
    paths: () => [],
    run: (i, ctx) => run('git', args(i), ctx.workspace, ctx),
  }
}

export const gitStatus = gitTool('git_status', 'git status + current branch.', {}, [],
  () => ['status', '--short', '--branch'], 'read')
export const gitDiff = gitTool('git_diff', 'git diff (staged=true for --cached).', { staged: { type: 'boolean' } }, [],
  i => i.staged ? ['diff', '--cached'] : ['diff'], 'read')
export const gitLog = gitTool('git_log', 'Recent commits.', { count: { type: 'number' } }, [],
  i => ['log', '--oneline', `-${Math.min(50, Math.max(1, Number(i.count) || 10))}`], 'read')
export const gitAdd = gitTool('git_add', 'Stage paths (default: everything).', { paths: { type: 'array', items: P } }, [],
  i => ['add', ...(Array.isArray(i.paths) && i.paths.length ? i.paths.map(String) : ['-A'])])
export const gitCommit = gitTool('git_commit', 'Commit staged changes with a message.', { message: P }, ['message'],
  i => ['commit', '-m', str(i, 'message')])
export const gitPush = gitTool('git_push', 'Push to origin (branch optional; sets upstream).', { branch: P }, [],
  i => str(i, 'branch', false) ? ['push', '-u', 'origin', str(i, 'branch')] : ['push'])
export const gitPull = gitTool('git_pull', 'Pull from origin.', {}, [], () => ['pull'])
export const gitBranch = gitTool('git_branch', 'List branches, or create+switch when name is given.', { name: P }, [],
  i => str(i, 'name', false) ? ['checkout', '-b', str(i, 'name')] : ['branch', '-a'])
export const gitClone = gitTool('git_clone', 'Clone a repo URL into the workspace.', { url: P, dir: P }, ['url'],
  i => ['clone', str(i, 'url'), ...(str(i, 'dir', false) ? [str(i, 'dir')] : [])])

function ghTool(name: string, description: string, props: Record<string, unknown>, required: string[],
  args: (i: Record<string, unknown>) => string[], kind: Tool['kind'] = 'exec'): Tool {
  return {
    schema: schema(name, description, props, required),
    kind,
    paths: () => [],
    async run(i, ctx) {
      const result = await run('gh', args(i), ctx.workspace, ctx)
      if (result.isError && /not found|ENOENT/i.test(result.text)) {
        return { text: 'GitHub CLI (gh) is not installed or not on PATH. Install it and run `gh auth login`, or use git_push.', isError: true }
      }
      return result
    },
  }
}

export const githubRepo = ghTool('github_repo', 'View the current GitHub repo (gh repo view).', {}, [],
  () => ['repo', 'view'], 'read')
export const githubPrCreate = ghTool('github_pr_create', 'Create a pull request from the current branch.',
  { title: P, body: P, base: P }, ['title'],
  i => ['pr', 'create', '--title', str(i, 'title'), '--body', str(i, 'body', false) || str(i, 'title'),
    ...(str(i, 'base', false) ? ['--base', str(i, 'base')] : [])])
export const githubPrList = ghTool('github_pr_list', 'List open pull requests.', {}, [], () => ['pr', 'list'], 'read')
export const githubIssueCreate = ghTool('github_issue_create', 'Create a GitHub issue.',
  { title: P, body: P }, ['title'],
  i => ['issue', 'create', '--title', str(i, 'title'), '--body', str(i, 'body', false) || str(i, 'title')])
export const githubRelease = ghTool('github_release', 'Create a GitHub release with a tag (assets optional paths).',
  { tag: P, title: P, notes: P }, ['tag'],
  i => ['release', 'create', str(i, 'tag'), '--title', str(i, 'title', false) || str(i, 'tag'),
    '--notes', str(i, 'notes', false) || str(i, 'tag')])

// ── build / compile anything ─────────────────────────────────────────────────

const BUILD_RECIPES: { detect: string; label: string; build: string[]; test: string[]; package: string[] }[] = [
  { detect: 'package.json', label: 'Node/TypeScript', build: ['npm', 'run', 'build'], test: ['npm', 'test'], package: ['npm', 'run', 'dist'] },
  { detect: 'Cargo.toml', label: 'Rust', build: ['cargo', 'build', '--release'], test: ['cargo', 'test'], package: ['cargo', 'build', '--release'] },
  { detect: 'go.mod', label: 'Go', build: ['go', 'build', './...'], test: ['go', 'test', './...'], package: ['go', 'build', '-o', 'app.exe', '.'] },
  { detect: 'pyproject.toml', label: 'Python', build: ['python', '-m', 'compileall', '.'], test: ['python', '-m', 'pytest', '-q'], package: ['python', '-m', 'build'] },
  { detect: 'requirements.txt', label: 'Python', build: ['python', '-m', 'compileall', '.'], test: ['python', '-m', 'pytest', '-q'], package: ['pyinstaller', '--onefile', 'main.py'] },
  { detect: 'pom.xml', label: 'Java/Maven', build: ['mvn', '-q', 'package', '-DskipTests'], test: ['mvn', '-q', 'test'], package: ['mvn', '-q', 'package'] },
  { detect: 'build.gradle', label: 'Java/Gradle', build: ['gradle', 'build', '-x', 'test'], test: ['gradle', 'test'], package: ['gradle', 'build'] },
  { detect: 'CMakeLists.txt', label: 'C/C++ CMake', build: ['cmake', '--build', 'build'], test: ['ctest', '--test-dir', 'build'], package: ['cmake', '--build', 'build', '--config', 'Release'] },
]

export const buildProject: Tool = {
  schema: schema('build_project',
    'Detect the project stack (Node, Rust, Go, Python, Java, C/C++, .NET) and build/test/package it. action: build|test|package (package makes the exe/installer where the stack supports it). command overrides detection.',
    { action: { type: 'string', enum: ['build', 'test', 'package'] }, command: P }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const action = str(i, 'action') as 'build' | 'test' | 'package'
    const override = str(i, 'command', false)
    if (override) {
      const parts = override.split(/\s+/)
      return run(parts[0]!, parts.slice(1), ctx.workspace, ctx, 900_000)
    }
    const sln = fs.readdirSync(ctx.workspace).find(f => /\.(sln|csproj)$/i.test(f))
    if (sln) {
      const args = action === 'test' ? ['test', sln] : ['build', sln, '-c', 'Release']
      const result = await run('dotnet', args, ctx.workspace, ctx, 900_000)
      return { text: `[.NET ${sln}]\n${result.text}`, isError: result.isError }
    }
    for (const recipe of BUILD_RECIPES) {
      if (!fs.existsSync(path.join(ctx.workspace, recipe.detect))) continue
      let cmd = recipe[action]
      if (recipe.detect === 'package.json') {
        try {
          const pkg = JSON.parse(fs.readFileSync(path.join(ctx.workspace, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
          const wanted = action === 'package' ? ['dist', 'package', 'build'] : [action]
          const script = wanted.find(w => pkg.scripts?.[w])
          if (!script) return { text: `No ${action} script in package.json (scripts: ${Object.keys(pkg.scripts ?? {}).join(', ')})`, isError: true }
          cmd = ['npm', 'run', script]
        } catch { /* fall through to default */ }
      }
      const result = await run(cmd[0]!, cmd.slice(1), ctx.workspace, ctx, 900_000)
      return { text: `[${recipe.label}: ${cmd.join(' ')}]\n${result.text}`, isError: result.isError }
    }
    return { text: 'No known project file found (package.json, Cargo.toml, go.mod, pyproject.toml, pom.xml, build.gradle, CMakeLists.txt, .sln/.csproj). Pass command explicitly.', isError: true }
  },
}

// ── screen control ───────────────────────────────────────────────────────────

export const screenScreenshot: Tool = {
  schema: schema('screen_screenshot', 'Take a screenshot of the primary display and return it as an image you can see. Use before clicking.', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const display = screen.getPrimaryDisplay()
    const { width, height } = display.size
    const scale = Math.min(1, 1600 / Math.max(width, 1))
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: Math.round(width * scale), height: Math.round(height * scale) },
    })
    const source = sources[0]
    if (!source) return { text: 'No screen source available.', isError: true }
    const png = source.thumbnail.toPNG()
    return {
      text: `Screenshot ${width}x${height} (shown scaled). Coordinates for screen_click are in real pixels, origin top-left.`,
      image: { data: png.toString('base64'), mediaType: 'image/png' },
    }
  },
}

function psControl(script: string, ctx: ToolContext): Promise<ToolResult> {
  if (process.platform !== 'win32') {
    return Promise.resolve({ text: 'Screen control input is implemented for Windows (the Wicked Abyss target OS).', isError: true })
  }
  const header = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class AbyssInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, IntPtr extra);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, IntPtr extra);
}
"@
`
  return run('powershell.exe', ['-NoProfile', '-Command', header + script], ctx.workspace, ctx, 60_000)
}

export const screenClick: Tool = {
  schema: schema('screen_click', 'Move the mouse and click at real pixel coordinates (see screen_screenshot). button: left|right|middle, double: true for double-click.',
    { x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, double: { type: 'boolean' } },
    ['x', 'y']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const x = Math.round(Number(i.x) || 0)
    const y = Math.round(Number(i.y) || 0)
    const [down, up] = i.button === 'right' ? [0x0008, 0x0010] : i.button === 'middle' ? [0x0020, 0x0040] : [0x0002, 0x0004]
    const click = `[AbyssInput]::mouse_event(${down},0,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60; [AbyssInput]::mouse_event(${up},0,0,0,[IntPtr]::Zero)`
    const script = `[AbyssInput]::SetCursorPos(${x},${y}); Start-Sleep -Milliseconds 120; ${click}${i.double ? `; Start-Sleep -Milliseconds 120; ${click}` : ''}; 'clicked'`
    return psControl(script, ctx)
  },
}

export const screenType: Tool = {
  schema: schema('screen_type', 'Type text into the focused window. Use screen_click first to focus.', { text: P }, ['text']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const text = str(i, 'text')
    const escaped = text.replace(/'/g, "''").replace(/([+^%~(){}[\]])/g, '{$1}')
    return psControl(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${escaped}'); 'typed'`, ctx)
  },
}

export const screenKey: Tool = {
  schema: schema('screen_key', 'Press a key or chord, e.g. "ENTER", "ESC", "CTRL+C", "ALT+TAB", "F5".', { keys: P }, ['keys']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const keys = str(i, 'keys').toUpperCase()
    const map: Record<string, string> = {
      ENTER: '{ENTER}', ESC: '{ESC}', TAB: '{TAB}', BACKSPACE: '{BACKSPACE}', DELETE: '{DELETE}',
      UP: '{UP}', DOWN: '{DOWN}', LEFT: '{LEFT}', RIGHT: '{RIGHT}', HOME: '{HOME}', END: '{END}',
      PAGEUP: '{PGUP}', PAGEDOWN: '{PGDN}', SPACE: ' ',
    }
    const parts = keys.split('+').map(p => p.trim())
    const mods = parts.slice(0, -1).map(p => ({ CTRL: '^', ALT: '%', SHIFT: '+' }[p] ?? '')).join('')
    const last = parts[parts.length - 1]!
    const key = map[last] ?? (/^F\d{1,2}$/.test(last) ? `{${last}}` : last.toLowerCase())
    return psControl(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${mods}${key}'); 'pressed'`, ctx)
  },
}

export const DESKTOP_TOOLS: Tool[] = [
  fileMove, fileCopy, fileDelete, dirCreate, fileZip,
  processList, processKill, clipboardTool, openApp, systemInfo,
  gitStatus, gitDiff, gitLog, gitAdd, gitCommit, gitPush, gitPull, gitBranch, gitClone,
  githubRepo, githubPrCreate, githubPrList, githubIssueCreate, githubRelease,
  buildProject, screenScreenshot, screenClick, screenType, screenKey,
]
