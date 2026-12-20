import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { safeStorage } from 'electron'
import fg from 'fast-glob'
import type { DockerState, ReviewFinding, SecurityFinding, SshConnectionInfo } from '../shared/types'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import { getApiKey, getSettings, modelReady } from './settings'
import { isInside } from './tools'

/**
 * Editor + code quality: AI autocomplete, diff review, security scan,
 * Docker panel data, SSH remote workspaces (system ssh/scp, key auth).
 * No new dependencies: the editor is built on highlight.js (already bundled)
 * instead of Monaco, keeping the Windows bundle and lockfile untouched.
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

// ── editor files ─────────────────────────────────────────────────────────────

export async function editorFiles(workspace: string): Promise<string[]> {
  const files = await fg('**/*', {
    cwd: workspace, onlyFiles: true, dot: false,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**'],
  }).catch(() => [] as string[])
  return files.sort().slice(0, 3000)
}

export function editorRead(workspace: string, rel: string): string {
  const file = path.resolve(workspace, rel)
  if (!isInside(file, workspace)) throw new Error(tr('Ruta fuera del proyecto.', 'Path outside the project.'))
  if (fs.statSync(file).size > 2 * 1024 * 1024) throw new Error(tr('Archivo demasiado grande para el editor.', 'File too large for the editor.'))
  return fs.readFileSync(file, 'utf8')
}

export function editorWrite(workspace: string, rel: string, text: string): void {
  const file = path.resolve(workspace, rel)
  if (!isInside(file, workspace)) throw new Error(tr('Ruta fuera del proyecto.', 'Path outside the project.'))
  writeFileAtomic(file, text)
}

export async function autocomplete(file: string, prefix: string, suffix: string): Promise<string> {
  const settings = getSettings()
  if (!settings.editorAutocompleteEnabled) return ''
  const model = settings.autocompleteModel || settings.model
  if (!modelReady(model)) return ''
  const result = await streamMessage(getApiKey() ?? '', {
    model,
    system: 'You are a code completion engine. Reply with ONLY the code that should be inserted at the cursor. No markdown fences, no explanation. Keep it under 12 lines.',
    messages: [{
      role: 'user',
      content: [{ type: 'text', text: `File: ${file}\n\n${prefix.slice(-6000)}<CURSOR>${suffix.slice(0, 2000)}` }],
    }],
    effort: 'low',
    maxTokens: 400,
  }, AbortSignal.timeout(60_000))
  return result.content
    .filter(b => b.type === 'text')
    .map(b => (b as { text: string }).text)
    .join('')
    .replace(/^```[\w]*\n?/, '')
    .replace(/\n?```$/, '')
}

// ── code review ──────────────────────────────────────────────────────────────

export async function reviewDiff(workspace: string): Promise<ReviewFinding[]> {
  const unstaged = await run('git', ['diff', 'HEAD'], workspace, 60_000)
  const diff = unstaged.out
  if (!diff.trim()) throw new Error(tr('No hay cambios sin confirmar para revisar.', 'No uncommitted changes to review.'))
  const settings = getSettings()
  if (!modelReady(settings.model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const result = await streamMessage(getApiKey() ?? '', {
    model: settings.model,
    system: [
      'You are a senior code reviewer. Review the diff and reply with ONLY a JSON array.',
      'Each item: {"file":"path","line":123,"severity":"high|medium|low","title":"short","detail":"why it matters","suggestion":"exact replacement code for the problem lines, or empty"}.',
      'Only real problems: bugs, security, data loss, broken edge cases. Max 20 items. Empty array if clean.',
    ].join('\n'),
    messages: [{ role: 'user', content: [{ type: 'text', text: diff.slice(0, 60_000) }] }],
    effort: settings.effort,
    maxTokens: 4_000,
  }, AbortSignal.timeout(300_000))
  const text = result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('')
  const json = /\[[\s\S]*\]/.exec(text)?.[0] ?? '[]'
  const parsed = JSON.parse(json) as ReviewFinding[]
  return parsed
    .filter(f => f && typeof f.file === 'string' && typeof f.title === 'string')
    .map(f => ({
      file: f.file,
      line: Number(f.line) || 0,
      severity: ['high', 'medium', 'low'].includes(f.severity) ? f.severity : 'medium',
      title: String(f.title).slice(0, 160),
      detail: String(f.detail ?? '').slice(0, 1000),
      suggestion: String(f.suggestion ?? '').slice(0, 4000),
    }))
    .slice(0, 20)
}

/** Apply a review suggestion: replace the exact snippet if it appears once. */
export function applySuggestion(workspace: string, file: string, find: string, replace: string): void {
  const target = path.resolve(workspace, file)
  if (!isInside(target, workspace)) throw new Error(tr('Ruta fuera del proyecto.', 'Path outside the project.'))
  const text = fs.readFileSync(target, 'utf8')
  const occurrences = text.split(find).length - 1
  if (occurrences !== 1) {
    throw new Error(tr(
      `El fragmento aparece ${occurrences} veces; aplícalo a mano en el editor.`,
      `The snippet appears ${occurrences} times; apply it manually in the editor.`,
    ))
  }
  writeFileAtomic(target, text.replace(find, replace))
}

// ── security scan ────────────────────────────────────────────────────────────

const SECRET_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'AWS access key', re: /AKIA[0-9A-Z]{16}/ },
  { name: 'GitHub token', re: /gh[pousr]_[A-Za-z0-9]{36,}/ },
  { name: 'OpenAI-style key', re: /sk-[A-Za-z0-9_-]{20,}/ },
  { name: 'Slack token', re: /xox[baprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: 'JWT', re: /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { name: 'Generic secret assignment', re: /(?:api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"]{12,}['"]/i },
]

const SAST_PATTERNS: { name: string; re: RegExp; severity: SecurityFinding['severity'] }[] = [
  { name: 'eval() usage', re: /\beval\s*\(/, severity: 'high' },
  { name: 'innerHTML assignment', re: /\.innerHTML\s*=/, severity: 'medium' },
  { name: 'Shell exec with interpolation', re: /exec(?:Sync)?\s*\(\s*`[^`]*\$\{/, severity: 'high' },
  { name: 'SQL string concatenation', re: /(?:SELECT|INSERT|UPDATE|DELETE)[^'"]*['"]\s*\+/i, severity: 'high' },
  { name: 'Weak hash (md5/sha1 for security)', re: /createHash\(['"](?:md5|sha1)['"]\)/, severity: 'low' },
  { name: 'Math.random for tokens', re: /Math\.random\(\)[^;\n]*(?:token|password|secret|id)/i, severity: 'medium' },
  { name: 'TLS verification disabled', re: /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED/, severity: 'high' },
  { name: 'CORS wildcard with credentials', re: /Access-Control-Allow-Origin['"]?\s*[:=]\s*['"]\*/, severity: 'low' },
]

export async function securityScan(workspace: string): Promise<SecurityFinding[]> {
  const findings: SecurityFinding[] = []
  const files = await fg('**/*.{ts,tsx,js,jsx,mjs,cjs,py,rb,php,java,cs,go,rs,json,yml,yaml,toml,env,txt,md}', {
    cwd: workspace, onlyFiles: true, dot: true,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**', '**/*.lock'],
  }).catch(() => [] as string[])
  for (const rel of files.slice(0, 3000)) {
    let text: string
    try {
      const file = path.join(workspace, rel)
      if (fs.statSync(file).size > 512 * 1024) continue
      text = fs.readFileSync(file, 'utf8')
    } catch { continue }
    const lines = text.split('\n')
    lines.forEach((line, index) => {
      for (const pattern of SECRET_PATTERNS) {
        if (pattern.re.test(line) && !/example|placeholder|your[-_]|xxxx|\.env\.example/i.test(line)) {
          findings.push({
            kind: 'secret', severity: 'high', file: rel, line: index + 1,
            title: `Possible ${pattern.name}`,
            detail: line.trim().slice(0, 120).replace(/(['"])[^'"]{8,}(['"])/, '$1••••$2'),
          })
        }
      }
      for (const pattern of SAST_PATTERNS) {
        if (pattern.re.test(line)) {
          findings.push({
            kind: 'sast', severity: pattern.severity, file: rel, line: index + 1,
            title: pattern.name, detail: line.trim().slice(0, 160),
          })
        }
      }
    })
    if (findings.length > 400) break
  }
  // Dependency vulnerabilities via OSV (keyless, official).
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>; devDependencies?: Record<string, string>
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    const queries = Object.entries(deps).slice(0, 100).map(([name, version]) => ({
      package: { name, ecosystem: 'npm' },
      version: version.replace(/^[\^~>=<\s]+/, ''),
    }))
    if (queries.length) {
      const res = await fetch('https://api.osv.dev/v1/querybatch', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ queries }),
        signal: AbortSignal.timeout(60_000),
      })
      if (res.ok) {
        const data = await res.json() as { results: { vulns?: { id: string; summary?: string }[] }[] }
        data.results.forEach((result, i) => {
          for (const vuln of result.vulns ?? []) {
            findings.push({
              kind: 'dependency', severity: 'high', file: 'package.json', line: 0,
              title: `${queries[i]!.package.name}@${queries[i]!.version}: ${vuln.id}`,
              detail: vuln.summary ?? 'See https://osv.dev/vulnerability/' + vuln.id,
            })
          }
        })
      }
    }
  } catch { /* no package.json or OSV unreachable */ }
  const order = { high: 0, medium: 1, low: 2 }
  return findings.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 300)
}

export async function npmOutdated(workspace: string): Promise<{ name: string; current: string; latest: string }[]> {
  const { out } = await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['outdated', '--json'], workspace, 120_000)
  try {
    const parsed = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, { current?: string; latest?: string }>
    return Object.entries(parsed).map(([name, info]) => ({
      name, current: info.current ?? '-', latest: info.latest ?? '-',
    }))
  } catch {
    return []
  }
}

export async function npmUpdate(workspace: string, name: string): Promise<string> {
  if (!/^[@\w][\w./-]*$/.test(name)) throw new Error('Invalid package name')
  const { code, out } = await run(
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    ['install', `${name}@latest`], workspace, 300_000,
  )
  if (code !== 0) throw new Error(out.slice(-1500))
  return out.slice(-1500)
}

// ── Docker ───────────────────────────────────────────────────────────────────

export async function dockerState(workspace: string): Promise<DockerState> {
  const version = await run('docker', ['--version'], workspace, 15_000)
  if (version.code !== 0) {
    return { available: false, version: '', containers: [], images: [], compose: [] }
  }
  const [ps, images, compose] = await Promise.all([
    run('docker', ['ps', '-a', '--format', '{{.ID}}\t{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}'], workspace),
    run('docker', ['images', '--format', '{{.Repository}}:{{.Tag}}\t{{.Size}}\t{{.ID}}'], workspace),
    run('docker', ['compose', 'ps', '--format', '{{.Name}}\t{{.Service}}\t{{.State}}'], workspace),
  ])
  const rows = (text: string) => text.trim().split(/\r?\n/).filter(Boolean).map(line => line.split('\t'))
  return {
    available: true,
    version: version.out.trim(),
    containers: rows(ps.out).map(([id, name, image, status, ports]) => ({
      id: id ?? '', name: name ?? '', image: image ?? '', status: status ?? '', ports: ports ?? '',
    })),
    images: rows(images.out).map(([name, size, id]) => ({ name: name ?? '', size: size ?? '', id: id ?? '' })),
    compose: rows(compose.out).map(([name, service, state]) => ({ name: name ?? '', service: service ?? '', state: state ?? '' })),
  }
}

export async function dockerAction(
  workspace: string, action: 'start' | 'stop' | 'restart' | 'logs', id: string,
): Promise<string> {
  if (!/^[\w.-]+$/.test(id)) throw new Error('Invalid container id')
  const args = action === 'logs' ? ['logs', '--tail', '200', id] : [action, id]
  const { code, out } = await run('docker', args, workspace, 120_000)
  if (code !== 0) throw new Error(out.slice(-1500))
  return out.slice(-16_000)
}

// ── SSH remote workspaces (system ssh/scp, key or agent auth) ───────────────

interface StoredSsh {
  id: string
  name: string
  host: string
  user: string
  port: number
  keyPath: string
  remoteDir: string
}

const SSH_FILE = () => userPath('ssh-connections.bin')

function readSsh(): StoredSsh[] {
  try {
    const raw = fs.readFileSync(SSH_FILE())
    const text = safeStorage.isEncryptionAvailable() && !raw.toString('utf8').trimStart().startsWith('[')
      ? safeStorage.decryptString(raw)
      : raw.toString('utf8')
    const parsed = JSON.parse(text) as StoredSsh[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function listSsh(): SshConnectionInfo[] {
  return readSsh().map(({ id, name, host, user, port, remoteDir }) => ({ id, name, host, user, port, remoteDir }))
}

export function saveSsh(input: Omit<StoredSsh, 'id'> & { id?: string }): SshConnectionInfo[] {
  if (!/^[\w.-]+$/.test(input.host) || !/^[\w.-]+$/.test(input.user)) {
    throw new Error(tr('Host y usuario no válidos.', 'Invalid host or user.'))
  }
  const all = readSsh().filter(c => c.id !== input.id && c.name.toLowerCase() !== input.name.toLowerCase())
  const entry: StoredSsh = {
    id: input.id ?? randomUUID(),
    name: input.name.trim().slice(0, 60) || input.host,
    host: input.host, user: input.user,
    port: Math.min(65535, Math.max(1, Number(input.port) || 22)),
    keyPath: input.keyPath.trim(),
    remoteDir: input.remoteDir.trim() || '.',
  }
  const next = [...all, entry]
  const text = JSON.stringify(next)
  writeFileAtomic(SSH_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text)
  return listSsh()
}

export function removeSsh(id: string): SshConnectionInfo[] {
  const next = readSsh().filter(c => c.id !== id)
  const text = JSON.stringify(next)
  writeFileAtomic(SSH_FILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text)
  return listSsh()
}

function sshArgs(conn: StoredSsh): string[] {
  const args = ['-p', String(conn.port), '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15']
  if (conn.keyPath) args.push('-i', conn.keyPath.replace(/^~/, os.homedir()))
  args.push(`${conn.user}@${conn.host}`)
  return args
}

function findSsh(idOrName: string): StoredSsh {
  const conn = readSsh().find(c => c.id === idOrName || c.name.toLowerCase() === idOrName.toLowerCase())
  if (!conn) throw new Error(tr('Esa conexión SSH no existe.', 'That SSH connection does not exist.'))
  return conn
}

const shellQuote = (value: string) => `'${value.replace(/'/g, `'\\''`)}'`

export async function sshExec(id: string, command: string): Promise<string> {
  const conn = findSsh(id)
  const { code, out } = await run('ssh', [...sshArgs(conn), command], undefined, 120_000)
  if (code !== 0) throw new Error(out.slice(-2000) || `ssh exited ${code} (key/agent auth only — check your key)`)
  return out.slice(-24_000)
}

export async function sshList(id: string, dir: string): Promise<string> {
  const conn = findSsh(id)
  return sshExec(id, `ls -la ${shellQuote(dir || conn.remoteDir)}`)
}

export async function sshRead(id: string, file: string): Promise<string> {
  return sshExec(id, `cat ${shellQuote(file)}`)
}

export async function sshWrite(id: string, file: string, text: string): Promise<void> {
  const conn = findSsh(id)
  const tmp = path.join(os.tmpdir(), `abyss-ssh-${randomUUID()}`)
  fs.writeFileSync(tmp, text)
  try {
    const args = ['-P', String(conn.port), '-o', 'BatchMode=yes']
    if (conn.keyPath) args.push('-i', conn.keyPath.replace(/^~/, os.homedir()))
    args.push(tmp, `${conn.user}@${conn.host}:${file}`)
    const { code, out } = await run('scp', args, undefined, 120_000)
    if (code !== 0) throw new Error(out.slice(-2000) || `scp exited ${code}`)
  } finally {
    fs.rmSync(tmp, { force: true })
  }
}
