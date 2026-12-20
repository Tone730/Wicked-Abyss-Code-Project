import fs from 'node:fs'
import path from 'node:path'
import type { Checkpoint, CheckpointFile } from '../shared/types'
import { ensureDir, userPath } from './paths'

/**
 * Checkpoints: before the agent runs a write tool, the current content of
 * every file it is about to touch is snapshotted under
 * <userData>/checkpoints/<chatId>/. The Changes panel shows the diff and can
 * restore (reject) or dismiss (accept) each checkpoint.
 *
 * Only write tools are covered — shell commands can change anything and
 * cannot be snapshotted reliably.
 */

const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_PER_CHAT = 50

interface StoredFile {
  path: string
  existed: boolean
  binary: boolean
  /** Base64 of the pre-edit content, when it existed and fit the cap. */
  before?: string
}

interface StoredCheckpoint {
  id: string
  chatId: string
  tool: string
  createdAt: string
  files: StoredFile[]
}

function chatDir(chatId: string): string {
  return userPath('checkpoints', chatId.replace(/[^\w-]/g, '_'))
}

function checkpointPath(chatId: string, id: string): string {
  return path.join(chatDir(chatId), `${id.replace(/[^\w-]/g, '_')}.json`)
}

function readStored(chatId: string, id: string): StoredCheckpoint | null {
  try {
    return JSON.parse(fs.readFileSync(checkpointPath(chatId, id), 'utf8')) as StoredCheckpoint
  } catch {
    return null
  }
}

/** Snapshot the files a write tool is about to touch. Never throws. */
export function snapshotBefore(chatId: string, tool: string, paths: string[]): void {
  try {
    const unique = [...new Set(paths.filter(Boolean))]
    if (unique.length === 0) return
    const files: StoredFile[] = unique.map(file => {
      try {
        const stat = fs.statSync(file)
        if (!stat.isFile()) return { path: file, existed: false, binary: false }
        if (stat.size > MAX_FILE_BYTES) return { path: file, existed: true, binary: true }
        const buf = fs.readFileSync(file)
        return {
          path: file,
          existed: true,
          binary: buf.subarray(0, 8_000).includes(0),
          before: buf.toString('base64'),
        }
      } catch {
        return { path: file, existed: false, binary: false }
      }
    })
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const checkpoint: StoredCheckpoint = {
      id,
      chatId,
      tool,
      createdAt: new Date().toISOString(),
      files,
    }
    ensureDir(chatDir(chatId))
    fs.writeFileSync(checkpointPath(chatId, id), JSON.stringify(checkpoint))
    prune(chatId)
  } catch {
    // A failed snapshot must never block the agent.
  }
}

function prune(chatId: string): void {
  try {
    const dir = chatDir(chatId)
    const names = fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort()
    for (const name of names.slice(0, Math.max(0, names.length - MAX_PER_CHAT))) {
      fs.rmSync(path.join(dir, name), { force: true })
    }
  } catch {
    // ignore
  }
}

export function listCheckpoints(chatId: string): Checkpoint[] {
  try {
    const dir = chatDir(chatId)
    if (!fs.existsSync(dir)) return []
    return fs.readdirSync(dir)
      .filter(name => name.endsWith('.json'))
      .map(name => readStored(chatId, name.replace(/\.json$/, '')))
      .filter((cp): cp is StoredCheckpoint => cp !== null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(cp => ({
        id: cp.id,
        chatId: cp.chatId,
        tool: cp.tool,
        createdAt: cp.createdAt,
        files: cp.files.map(f => ({ path: f.path, existed: f.existed })),
      }))
  } catch {
    return []
  }
}

export function checkpointDiff(chatId: string, id: string): CheckpointFile[] {
  const cp = readStored(chatId, id)
  if (!cp) return []
  return cp.files.map(file => {
    let after: string | null = null
    try {
      const buf = fs.readFileSync(file.path)
      after = buf.subarray(0, 8_000).includes(0) || buf.length > MAX_FILE_BYTES
        ? null
        : buf.toString('utf8')
    } catch {
      after = null
    }
    return {
      path: file.path,
      before: file.before ? Buffer.from(file.before, 'base64').toString('utf8') : null,
      after,
      binary: file.binary,
    }
  })
}

/** Reject the edit: put back the pre-edit content (or delete created files). */
export function restoreCheckpoint(chatId: string, id: string, onlyPath?: string): { ok: boolean; error?: string } {
  const cp = readStored(chatId, id)
  if (!cp) return { ok: false, error: 'Checkpoint not found.' }
  try {
    for (const file of cp.files) {
      if (onlyPath && file.path !== onlyPath) continue
      if (!file.existed) {
        fs.rmSync(file.path, { force: true })
      } else if (file.before) {
        ensureDir(path.dirname(file.path))
        fs.writeFileSync(file.path, Buffer.from(file.before, 'base64'))
      }
    }
    if (!onlyPath) dismissCheckpoint(chatId, id)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: (error as Error).message }
  }
}

/** Accept the edit: drop the snapshot. */
export function dismissCheckpoint(chatId: string, id: string): void {
  try {
    fs.rmSync(checkpointPath(chatId, id), { force: true })
  } catch {
    // ignore
  }
}
