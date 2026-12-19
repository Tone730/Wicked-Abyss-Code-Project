import fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { DesktopAction } from './desktop-control-policy'

export type DesktopAuditOutcome = 'approved' | 'denied' | 'blocked' | 'completed' | 'failed' | 'emergency-stop'

export interface DesktopAuditRecord {
  timestamp: number
  requestId: string
  action: DesktopAction
  outcome: DesktopAuditOutcome
}

const MAX_FILE_BYTES = 1024 * 1024
const MAX_RECORDS = 2_000
const MAX_REQUEST_ID = 200
const actions = new Set<DesktopAction>([
  'capture-screen', 'move-pointer', 'click', 'type-text',
  'press-key', 'scroll', 'start-process', 'stop-process',
])
const outcomes = new Set<DesktopAuditOutcome>([
  'approved', 'denied', 'blocked', 'completed', 'failed', 'emergency-stop',
])
const queues = new Map<string, Promise<void>>()

function validateRecord(value: unknown): DesktopAuditRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const item = value as Record<string, unknown>
  if (typeof item.timestamp !== 'number' || !Number.isFinite(item.timestamp) || typeof item.requestId !== 'string' ||
      !item.requestId.trim() || item.requestId.length > MAX_REQUEST_ID ||
      !actions.has(item.action as DesktopAction) ||
      !outcomes.has(item.outcome as DesktopAuditOutcome)) return null
  // An allowlist prevents command text, typed content, screenshots, and arbitrary
  // model-supplied fields from entering the audit trail.
  return {
    timestamp: item.timestamp as number,
    requestId: item.requestId,
    action: item.action as DesktopAction,
    outcome: item.outcome as DesktopAuditOutcome,
  }
}

function parseRecords(content: string): DesktopAuditRecord[] {
  const records: DesktopAuditRecord[] = []
  for (const line of content.split('\n')) {
    if (!line) continue
    try {
      const record = validateRecord(JSON.parse(line))
      if (record) records.push(record)
    } catch {
      // Ignore a torn final line or malformed historical entry.
    }
  }
  return records.slice(-MAX_RECORDS)
}

async function appendUnlocked(filePath: string, input: DesktopAuditRecord): Promise<void> {
  const record = validateRecord(input)
  if (!record) throw new TypeError('Invalid desktop audit record.')
  const target = path.resolve(filePath)
  await fs.mkdir(path.dirname(target), { recursive: true })
  let previous = ''
  try {
    const stat = await fs.lstat(target)
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('Audit path must be a regular file.')
    if (stat.size > MAX_FILE_BYTES) throw new Error('Audit file exceeds the safety size limit.')
    previous = await fs.readFile(target, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const records = parseRecords(previous)
  records.push(record)
  let output = records.slice(-MAX_RECORDS).map(item => JSON.stringify(item)).join('\n') + '\n'
  while (Buffer.byteLength(output, 'utf8') > MAX_FILE_BYTES && records.length > 1) {
    records.shift()
    output = records.map(item => JSON.stringify(item)).join('\n') + '\n'
  }
  if (Buffer.byteLength(output, 'utf8') > MAX_FILE_BYTES) throw new Error('Desktop audit record exceeds the file size limit.')
  const temporary = `${target}.${randomUUID()}.tmp`
  try {
    await fs.writeFile(temporary, output, { encoding: 'utf8', flag: 'wx', mode: 0o600 })
    await fs.rename(temporary, target)
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => undefined)
  }
}

/** Persist a minimal, bounded, redacted desktop-control audit record. */
export async function appendDesktopAuditRecord(filePath: string, input: DesktopAuditRecord): Promise<void> {
  const key = path.resolve(filePath)
  const previous = queues.get(key) ?? Promise.resolve()
  const current = previous.catch(() => undefined).then(() => appendUnlocked(key, input))
  queues.set(key, current)
  try {
    await current
  } finally {
    if (queues.get(key) === current) queues.delete(key)
  }
}

/** Read only validated records; malformed lines and unknown fields are discarded. */
export async function readDesktopAuditRecords(filePath: string): Promise<DesktopAuditRecord[]> {
  const target = path.resolve(filePath)
  try {
    const stat = await fs.lstat(target)
    if (stat.isSymbolicLink() || !stat.isFile() || stat.size > MAX_FILE_BYTES) return []
    return parseRecords(await fs.readFile(target, 'utf8'))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw error
  }
}
