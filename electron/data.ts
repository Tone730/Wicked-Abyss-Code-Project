import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import tls from 'node:tls'
import { safeStorage } from 'electron'
import type {
  ApiClientState, ApiRequestDef, ApiResponse, DbConnectionInfo, DbKind,
  DbQueryResult, DbTable, EnvEntry,
} from '../shared/types'
import { tr } from './i18n'
import { expandHome, userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'
import type { Tool } from './tools'

/**
 * Data tools: database manager, API client, .env manager.
 *
 * Dependency decisions (Windows-build safety):
 *  - SQLite uses Node's built-in `node:sqlite` (Electron ships it) — no native dep.
 *  - Redis speaks RESP directly over net/tls — pure JS, no dep.
 *  - Postgres/MySQL use the pure-JS `pg` / `mysql2` drivers when installed
 *    (lazy optional import), otherwise fall back to the `psql` / `mysql` CLI
 *    when present. Neither driver is bundled by default.
 * Credentials and API-client secrets are encrypted with safeStorage (DPAPI),
 * exactly like provider keys, and never returned to the renderer in full.
 * Database writes need BOTH the global toggle (off by default) and the
 * per-connection write toggle.
 */

// ── encrypted JSON store ─────────────────────────────────────────────────────

function readEncrypted<T>(file: string, fallback: T): T {
  try {
    const raw = fs.readFileSync(file)
    const text = safeStorage.isEncryptionAvailable() && !raw.toString('utf8').trimStart().startsWith('{')
      ? safeStorage.decryptString(raw)
      : raw.toString('utf8')
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}

function writeEncrypted(file: string, value: unknown): void {
  const text = JSON.stringify(value)
  if (safeStorage.isEncryptionAvailable()) writeFileAtomic(file, safeStorage.encryptString(text))
  else writeFileAtomic(file, text)
}

// ── database connections ─────────────────────────────────────────────────────

interface StoredConnection {
  id: string
  name: string
  kind: DbKind
  /** SQLite file path, or a connection string for the others. Secret. */
  target: string
  writeEnabled: boolean
}

const DB_FILE = () => userPath('db-connections.bin')

function readConnections(): StoredConnection[] {
  const parsed = readEncrypted<StoredConnection[]>(DB_FILE(), [])
  return Array.isArray(parsed) ? parsed : []
}

function maskTarget(conn: StoredConnection): string {
  if (conn.kind === 'sqlite') return conn.target
  try {
    const url = new URL(conn.target)
    if (url.password) url.password = '••••'
    if (url.username) url.username = `${url.username.slice(0, 2)}••`
    return url.toString()
  } catch {
    return '••••'
  }
}

export function listDbConnections(): DbConnectionInfo[] {
  return readConnections().map(conn => ({
    id: conn.id, name: conn.name, kind: conn.kind,
    detail: maskTarget(conn), writeEnabled: conn.writeEnabled,
  }))
}

export function addDbConnection(name: string, kind: DbKind, target: string): DbConnectionInfo[] {
  const cleanName = name.trim().slice(0, 60)
  const cleanTarget = target.trim()
  if (!cleanName || !cleanTarget) throw new Error(tr('Nombre y destino son obligatorios.', 'Name and target are required.'))
  if (!['sqlite', 'postgres', 'mysql', 'redis'].includes(kind)) throw new Error('Unknown database kind')
  const all = readConnections().filter(c => c.name.toLowerCase() !== cleanName.toLowerCase())
  all.push({ id: randomUUID(), name: cleanName, kind, target: cleanTarget, writeEnabled: false })
  writeEncrypted(DB_FILE(), all)
  return listDbConnections()
}

export function removeDbConnection(id: string): DbConnectionInfo[] {
  writeEncrypted(DB_FILE(), readConnections().filter(c => c.id !== id))
  return listDbConnections()
}

export function setDbWriteEnabled(id: string, enabled: boolean): DbConnectionInfo[] {
  const all = readConnections().map(c => (c.id === id ? { ...c, writeEnabled: enabled } : c))
  writeEncrypted(DB_FILE(), all)
  return listDbConnections()
}

function findConnection(idOrName: string): StoredConnection {
  const conn = readConnections().find(c => c.id === idOrName || c.name.toLowerCase() === idOrName.toLowerCase())
  if (!conn) throw new Error(tr(`No existe la conexión "${idOrName}".`, `There is no "${idOrName}" connection.`))
  return conn
}

const READ_ONLY_SQL = /^\s*(select|with|pragma|explain|show|describe|desc)\b/i
const WRITE_SQL = /\b(insert|update|delete|drop|alter|create|truncate|replace|grant|revoke|vacuum|attach|detach|reindex)\b/i

function assertWritable(conn: StoredConnection, query: string): void {
  const isWrite = conn.kind === 'redis'
    ? !/^\s*(get|mget|hget|hgetall|keys|scan|type|ttl|llen|lrange|smembers|zrange|info|ping|exists|dbsize)\b/i.test(query)
    : WRITE_SQL.test(query) || !READ_ONLY_SQL.test(query)
  if (!isWrite) return
  if (!getSettings().dbWritesEnabled || !conn.writeEnabled) {
    throw new Error(tr(
      'Escritura bloqueada: activa el interruptor global de escritura en el panel Data y el de esta conexión.',
      'Write blocked: enable the global database-write toggle in the Data panel and this connection\'s write toggle.',
    ))
  }
}

function rowsToResult(rows: Record<string, unknown>[], message = ''): DbQueryResult {
  const columns = rows.length ? Object.keys(rows[0]!) : []
  const capped = rows.slice(0, 500).map(row =>
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null || v === undefined ? null : typeof v === 'object' ? JSON.stringify(v) : String(v)])),
  )
  return { columns, rows: capped, rowCount: rows.length, message }
}

// SQLite via node:sqlite (built into Electron's Node).
interface SqliteDb {
  prepare(sql: string): { all(...args: unknown[]): Record<string, unknown>[]; run(...args: unknown[]): { changes: number } }
  exec(sql: string): void
  close(): void
}

async function openSqlite(conn: StoredConnection, workspace: string): Promise<SqliteDb> {
  const specifier = 'node:sqlite'
  const mod = await import(/* @vite-ignore */ specifier) as {
    DatabaseSync: new (file: string, opts?: Record<string, unknown>) => SqliteDb
  }
  const file = path.resolve(workspace, expandHome(conn.target))
  const writable = getSettings().dbWritesEnabled && conn.writeEnabled
  return new mod.DatabaseSync(file, writable ? {} : { readOnly: true })
}

async function sqliteQuery(conn: StoredConnection, workspace: string, query: string): Promise<DbQueryResult> {
  const db = await openSqlite(conn, workspace)
  try {
    if (READ_ONLY_SQL.test(query) && !WRITE_SQL.test(query)) {
      return rowsToResult(db.prepare(query).all())
    }
    const result = db.prepare(query).run()
    return { columns: [], rows: [], rowCount: Number(result.changes ?? 0), message: `${result.changes} row(s) changed` }
  } finally {
    db.close()
  }
}

async function sqliteSchema(conn: StoredConnection, workspace: string): Promise<DbTable[]> {
  const db = await openSqlite(conn, workspace)
  try {
    const tables = db.prepare(
      "SELECT name, type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
    ).all()
    return tables.map(row => {
      const name = String(row.name)
      const columns = db.prepare(`PRAGMA table_info(${JSON.stringify(name)})`).all()
        .map(col => `${col.name} ${col.type || ''}${col.pk ? ' PK' : ''}`.trim())
      return { name, kind: String(row.type), columns }
    })
  } finally {
    db.close()
  }
}

// Redis over raw RESP.
function redisCommand(conn: StoredConnection, args: string[]): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const url = new URL(conn.target)
    const port = Number(url.port) || 6379
    const host = url.hostname || '127.0.0.1'
    const useTls = url.protocol === 'rediss:'
    const socket = useTls
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port })
    let buffer = Buffer.alloc(0)
    const queue: string[][] = []
    if (url.password) queue.push(url.username && url.username !== 'default' ? ['AUTH', decodeURIComponent(url.username), decodeURIComponent(url.password)] : ['AUTH', decodeURIComponent(url.password)])
    const dbIndex = url.pathname.replace('/', '')
    if (dbIndex && dbIndex !== '0') queue.push(['SELECT', dbIndex])
    queue.push(args)
    let step = 0
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('Redis timeout')) }, 15_000)
    const encode = (parts: string[]) =>
      `*${parts.length}\r\n${parts.map(part => `$${Buffer.byteLength(part)}\r\n${part}\r\n`).join('')}`
    const parse = (buf: Buffer, offset: number): { value: unknown; next: number } | null => {
      if (offset >= buf.length) return null
      const type = String.fromCharCode(buf[offset]!)
      const lineEnd = buf.indexOf('\r\n', offset)
      if (lineEnd < 0) return null
      const line = buf.toString('utf8', offset + 1, lineEnd)
      if (type === '+' || type === '-') return { value: type === '-' ? new Error(line) : line, next: lineEnd + 2 }
      if (type === ':') return { value: Number(line), next: lineEnd + 2 }
      if (type === '$') {
        const length = Number(line)
        if (length < 0) return { value: null, next: lineEnd + 2 }
        if (buf.length < lineEnd + 2 + length + 2) return null
        return { value: buf.toString('utf8', lineEnd + 2, lineEnd + 2 + length), next: lineEnd + 2 + length + 2 }
      }
      if (type === '*') {
        const count = Number(line)
        if (count < 0) return { value: null, next: lineEnd + 2 }
        const items: unknown[] = []
        let at = lineEnd + 2
        for (let i = 0; i < count; i++) {
          const item = parse(buf, at)
          if (!item) return null
          items.push(item.value)
          at = item.next
        }
        return { value: items, next: at }
      }
      return { value: line, next: lineEnd + 2 }
    }
    socket.on('connect', () => socket.write(encode(queue[0]!)))
    socket.on('data', (data: Buffer) => {
      buffer = Buffer.concat([buffer, data])
      for (;;) {
        const parsed = parse(buffer, 0)
        if (!parsed) return
        buffer = buffer.subarray(parsed.next)
        if (parsed.value instanceof Error) {
          clearTimeout(timer)
          socket.destroy()
          reject(parsed.value)
          return
        }
        step++
        if (step >= queue.length) {
          clearTimeout(timer)
          socket.destroy()
          resolve(parsed.value)
          return
        }
        socket.write(encode(queue[step]!))
      }
    })
    socket.on('error', error => { clearTimeout(timer); reject(error) })
  })
}

function splitCommand(query: string): string[] {
  const parts: string[] = []
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g
  let match: RegExpExecArray | null
  while ((match = re.exec(query))) parts.push(match[1] ?? match[2] ?? match[3]!)
  return parts
}

async function redisQuery(conn: StoredConnection, query: string): Promise<DbQueryResult> {
  const args = splitCommand(query)
  if (args.length === 0) throw new Error('Empty Redis command')
  const value = await redisCommand(conn, args)
  const text = Array.isArray(value) ? value.map(v => String(v)).join('\n') : String(value ?? '(nil)')
  return { columns: ['result'], rows: text.split('\n').slice(0, 500).map(line => ({ result: line })), rowCount: text.split('\n').length, message: args[0]!.toUpperCase() }
}

// Postgres / MySQL: optional pure-JS drivers, CLI fallback.
function runCli(cmd: string, args: string[], env: Record<string, string>, cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true, env: { ...process.env, ...env } })
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill(), 60_000)
    child.stdout.on('data', d => { out += d })
    child.stderr.on('data', d => { err += d })
    child.on('error', error => { clearTimeout(timer); reject(new Error(`${cmd} not available (${error.message}). Install the pure-JS driver (pg/mysql2) or the CLI.`)) })
    child.on('close', code => {
      clearTimeout(timer)
      if (code === 0) resolve(out)
      else reject(new Error(err.trim().slice(0, 1000) || `${cmd} exited ${code}`))
    })
  })
}

function parseCsv(text: string): Record<string, unknown>[] {
  const lines = text.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return []
  const split = (line: string) => {
    const cells: string[] = []
    let cell = ''
    let quoted = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') { cell += '"'; i++ }
        else if (ch === '"') quoted = false
        else cell += ch
      } else if (ch === '"') quoted = true
      else if (ch === ',') { cells.push(cell); cell = '' }
      else cell += ch
    }
    cells.push(cell)
    return cells
  }
  const header = split(lines[0]!)
  return lines.slice(1).map(line => Object.fromEntries(split(line).map((cell, i) => [header[i] ?? `col${i}`, cell])))
}

async function pgMysqlQuery(conn: StoredConnection, workspace: string, query: string): Promise<DbQueryResult> {
  // Optional drivers first (pure JS; lazy so the bundle never depends on them).
  try {
    if (conn.kind === 'postgres') {
      const specifier = 'pg'
      const mod = await import(/* @vite-ignore */ specifier) as {
        Client: new (opts: Record<string, unknown>) => {
          connect(): Promise<void>; query(sql: string): Promise<{ rows: Record<string, unknown>[]; rowCount: number }>
          end(): Promise<void>
        }
      }
      const client = new mod.Client({ connectionString: conn.target })
      await client.connect()
      try {
        const result = await client.query(query)
        return rowsToResult(result.rows, `${result.rowCount ?? result.rows.length} row(s)`)
      } finally { await client.end() }
    }
    const specifier = 'mysql2/promise'
    const mod = await import(/* @vite-ignore */ specifier) as {
      createConnection(target: string): Promise<{
        query(sql: string): Promise<[unknown, unknown]>; end(): Promise<void>
      }>
    }
    const connection = await mod.createConnection(conn.target)
    try {
      const [rows] = await connection.query(query)
      return Array.isArray(rows)
        ? rowsToResult(rows as Record<string, unknown>[])
        : { columns: [], rows: [], rowCount: 0, message: JSON.stringify(rows).slice(0, 500) }
    } finally { await connection.end() }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!/cannot find|not found|ERR_MODULE/i.test(message)) throw error
  }
  // CLI fallback. Password goes through the environment, never argv.
  const url = new URL(conn.target)
  if (conn.kind === 'postgres') {
    const out = await runCli('psql', [
      '-h', url.hostname, '-p', url.port || '5432',
      '-U', decodeURIComponent(url.username || 'postgres'),
      '-d', url.pathname.replace('/', '') || 'postgres',
      '--csv', '-v', 'ON_ERROR_STOP=1', '-c', query,
    ], { PGPASSWORD: decodeURIComponent(url.password || '') }, workspace)
    const rows = parseCsv(out)
    return rows.length ? rowsToResult(rows) : { columns: [], rows: [], rowCount: 0, message: out.trim().slice(0, 500) }
  }
  const out = await runCli('mysql', [
    '-h', url.hostname, '-P', url.port || '3306',
    '-u', decodeURIComponent(url.username || 'root'),
    '--batch', '--raw', url.pathname.replace('/', ''),
    '-e', query,
  ], { MYSQL_PWD: decodeURIComponent(url.password || '') }, workspace)
  const lines = out.trim().split(/\r?\n/).filter(Boolean)
  if (lines.length < 2) return { columns: [], rows: [], rowCount: 0, message: out.trim().slice(0, 500) }
  const header = lines[0]!.split('\t')
  return rowsToResult(lines.slice(1).map(line => Object.fromEntries(line.split('\t').map((cell, i) => [header[i] ?? `col${i}`, cell]))))
}

export async function dbQuery(idOrName: string, workspace: string, query: string): Promise<DbQueryResult> {
  const conn = findConnection(idOrName)
  assertWritable(conn, query)
  if (conn.kind === 'sqlite') return sqliteQuery(conn, workspace, query)
  if (conn.kind === 'redis') return redisQuery(conn, query)
  return pgMysqlQuery(conn, workspace, query)
}

export async function dbSchema(idOrName: string, workspace: string): Promise<DbTable[]> {
  const conn = findConnection(idOrName)
  if (conn.kind === 'sqlite') return sqliteSchema(conn, workspace)
  if (conn.kind === 'redis') {
    const info = String(await redisCommand(conn, ['INFO', 'keyspace']))
    const keys = await redisCommand(conn, ['SCAN', '0', 'COUNT', '50']) as [string, string[]]
    return [
      { name: 'keyspace', kind: 'info', columns: info.split(/\r?\n/).filter(l => l.includes(':')) },
      { name: 'keys (sample)', kind: 'keys', columns: (keys[1] ?? []).slice(0, 50) },
    ]
  }
  const sql = conn.kind === 'postgres'
    ? "SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_name, ordinal_position"
    : 'SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = DATABASE() ORDER BY table_name, ordinal_position'
  const result = await pgMysqlQuery(conn, workspace, sql)
  const byTable = new Map<string, string[]>()
  for (const row of result.rows) {
    const table = String(row.table_name ?? row.TABLE_NAME ?? '?')
    const column = `${row.column_name ?? row.COLUMN_NAME} ${row.data_type ?? row.DATA_TYPE ?? ''}`.trim()
    byTable.set(table, [...(byTable.get(table) ?? []), column])
  }
  return [...byTable.entries()].map(([name, columns]) => ({ name, kind: 'table', columns }))
}

// ── API client ───────────────────────────────────────────────────────────────

const API_FILE = () => userPath('api-client.bin')

const EMPTY_API: ApiClientState = { collections: [], env: [] }

export function apiClientState(): ApiClientState {
  const parsed = readEncrypted<ApiClientState>(API_FILE(), EMPTY_API)
  return {
    collections: Array.isArray(parsed.collections) ? parsed.collections : [],
    // Env values are masked for the renderer; the real ones stay in main.
    env: (Array.isArray(parsed.env) ? parsed.env : []).map(entry => ({
      name: entry.name,
      value: entry.value ? '••••••••' : '',
    })),
  }
}

function readApiRaw(): ApiClientState {
  const parsed = readEncrypted<ApiClientState>(API_FILE(), EMPTY_API)
  return {
    collections: Array.isArray(parsed.collections) ? parsed.collections : [],
    env: Array.isArray(parsed.env) ? parsed.env : [],
  }
}

export function saveApiClient(state: ApiClientState): ApiClientState {
  const previous = readApiRaw()
  // Masked values coming back from the UI keep their stored secret.
  const env = state.env.map(entry => ({
    name: entry.name.trim(),
    value: entry.value === '••••••••'
      ? previous.env.find(p => p.name === entry.name.trim())?.value ?? ''
      : entry.value,
  })).filter(entry => entry.name)
  writeEncrypted(API_FILE(), { collections: state.collections, env })
  return apiClientState()
}

function substitute(text: string, env: { name: string; value: string }[]): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_all, name: string) =>
    env.find(entry => entry.name === name)?.value ?? `{{${name}}}`)
}

export async function runApiRequest(request: ApiRequestDef): Promise<ApiResponse> {
  const env = readApiRaw().env
  const url = substitute(request.url.trim(), env)
  if (!/^https?:\/\//i.test(url)) throw new Error(tr('La URL debe empezar por http:// o https://', 'The URL must start with http:// or https://'))
  const headers: Record<string, string> = {}
  for (const line of substitute(request.headers, env).split(/\r?\n/)) {
    const at = line.indexOf(':')
    if (at > 0) headers[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  const authValue = substitute(request.authValue, env)
  if (request.auth === 'bearer' && authValue) headers.Authorization = `Bearer ${authValue}`
  if (request.auth === 'basic' && authValue) headers.Authorization = `Basic ${Buffer.from(authValue).toString('base64')}`
  if (request.auth === 'api-key' && authValue) headers[request.authHeader || 'x-api-key'] = authValue
  const method = (request.method || 'GET').toUpperCase()
  const body = substitute(request.body, env)
  const started = Date.now()
  const res = await fetch(url, {
    method,
    headers,
    body: ['GET', 'HEAD'].includes(method) || !body ? undefined : body,
    signal: AbortSignal.timeout(60_000),
    redirect: 'follow',
  })
  const text = (await res.text()).slice(0, 100_000)
  let pretty = text
  try { pretty = JSON.stringify(JSON.parse(text), null, 2) } catch { /* not JSON */ }
  return {
    status: res.status,
    statusText: res.statusText,
    ms: Date.now() - started,
    headers: [...res.headers.entries()].map(([k, v]) => `${k}: ${v}`).join('\n'),
    body: pretty,
  }
}

// ── .env manager ─────────────────────────────────────────────────────────────

function envFile(workspace: string, name: string): string {
  const clean = path.basename(name)
  if (!/^\.env(\.[\w.-]+)?$/.test(clean)) throw new Error('Not an env file name')
  return path.join(workspace, clean)
}

export function listEnvFiles(workspace: string): string[] {
  try {
    return fs.readdirSync(workspace).filter(name => /^\.env(\.[\w.-]+)?$/.test(name)).sort()
  } catch {
    return []
  }
}

export function readEnv(workspace: string, name: string): EnvEntry[] {
  const file = envFile(workspace, name)
  let text = ''
  try { text = fs.readFileSync(file, 'utf8') } catch { return [] }
  const entries: EnvEntry[] = []
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=\s*(.*)$/.exec(line)
    if (match) entries.push({ key: match[1]!, masked: match[2]!.trim() ? '••••••••' : '' })
  }
  return entries
}

/** Reveal one value — only from an explicit click in the UI, never in bulk. */
export function revealEnv(workspace: string, name: string, key: string): string {
  const text = fs.readFileSync(envFile(workspace, name), 'utf8')
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=\s*(.*)$/.exec(line)
    if (match && match[1] === key) return match[2]!.trim().replace(/^(['"])(.*)\1$/, '$2')
  }
  return ''
}

export function setEnv(workspace: string, name: string, key: string, value: string | null): EnvEntry[] {
  const file = envFile(workspace, name)
  if (!/^[A-Za-z_][\w.]*$/.test(key)) throw new Error('Invalid env key')
  let lines: string[] = []
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/) } catch { /* new file */ }
  let done = false
  const next: string[] = []
  for (const line of lines) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=/.exec(line)
    if (match && match[1] === key) {
      if (value !== null && !done) next.push(`${key}=${value}`)
      done = true
    } else {
      next.push(line)
    }
  }
  if (!done && value !== null) next.push(`${key}=${value}`)
  writeFileAtomic(file, next.join('\n').replace(/\n{3,}/g, '\n\n'))
  return readEnv(workspace, name)
}

// ── agent tools ──────────────────────────────────────────────────────────────

const P = { type: 'string' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

export const dbSchemaTool: Tool = {
  schema: schema('db_schema',
    'List saved database connections, or the schema (tables + columns / Redis keyspace) of one connection by name. Connections are added in the Data panel; credentials never leave the main process.',
    { connection: P }),
  kind: 'read',
  paths: () => [],
  async run(input, ctx) {
    const name = String(input.connection ?? '').trim()
    if (!name) {
      const all = listDbConnections()
      return { text: all.length ? all.map(c => `- ${c.name} (${c.kind}) ${c.detail}${c.writeEnabled ? ' [write on]' : ''}`).join('\n') : 'No database connections saved. Add one in the Data panel.' }
    }
    const tables = await dbSchema(name, ctx.workspace)
    return { text: tables.map(t => `## ${t.name} (${t.kind})\n${t.columns.join('\n')}`).join('\n\n').slice(0, 24_000) || '(empty schema)' }
  },
}

export const dbQueryTool: Tool = {
  schema: schema('db_query',
    'Run a query on a saved database connection (SQLite/Postgres/MySQL SQL, or a Redis command like "GET key"). Read-only unless both database-write toggles are on in the Data panel.',
    { connection: P, query: P }, ['connection', 'query']),
  kind: 'exec',
  paths: () => [],
  async run(input, ctx) {
    const result = await dbQuery(String(input.connection ?? ''), ctx.workspace, String(input.query ?? ''))
    const table = result.columns.length
      ? [result.columns.join(' | '), ...result.rows.map(row => result.columns.map(c => String(row[c] ?? '')).join(' | '))].join('\n')
      : ''
    return { text: [result.message, table].filter(Boolean).join('\n').slice(0, 28_000) || '(no rows)' }
  },
}

export const httpRequestTool: Tool = {
  schema: schema('http_request',
    'Full HTTP request for APIs: method, url, headers (one "Name: value" per line), body, and auth (none|bearer|basic|api-key with auth_value; basic is "user:pass"). {{VAR}} placeholders resolve from the API client environment variables saved in the Data panel.',
    {
      method: P, url: P, headers: P, body: P,
      auth: { type: 'string', enum: ['none', 'bearer', 'basic', 'api-key'] },
      auth_value: P, auth_header: P,
    },
    ['url']),
  kind: 'exec',
  paths: () => [],
  async run(input) {
    const result = await runApiRequest({
      id: '', name: 'agent',
      method: String(input.method ?? 'GET'),
      url: String(input.url ?? ''),
      headers: String(input.headers ?? ''),
      body: String(input.body ?? ''),
      auth: (String(input.auth ?? 'none') as ApiRequestDef['auth']),
      authValue: String(input.auth_value ?? ''),
      authHeader: String(input.auth_header ?? ''),
    })
    return {
      text: `HTTP ${result.status} ${result.statusText} (${result.ms} ms)\n${result.headers}\n\n${result.body}`.slice(0, 28_000),
      isError: result.status >= 400,
    }
  },
}

export const DATA_TOOLS: Tool[] = [dbSchemaTool, dbQueryTool, httpRequestTool]
