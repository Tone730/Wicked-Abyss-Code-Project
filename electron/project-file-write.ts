import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Serialize saves to the same path so two stale drafts cannot both pass the
 * compare-before-replace check and silently overwrite one another. */
const writeTails = new Map<string, Promise<void>>()

async function withTargetWriteLock<T>(target: string, write: () => Promise<T>): Promise<T> {
  // Windows paths are case-insensitive by default. Normalize the lock key so
  // differently-cased spellings of the same file cannot bypass serialization.
  const resolved = path.resolve(target)
  const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved
  const previous = writeTails.get(key) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const tail = previous.catch(() => undefined).then(() => gate)
  writeTails.set(key, tail)

  await previous.catch(() => undefined)
  try {
    return await write()
  } finally {
    release()
    if (writeTails.get(key) === tail) writeTails.delete(key)
  }
}

/**
 * Replace a project file through a same-directory temporary file.
 * The final rename is atomic on supported local filesystems, preventing a
 * crash or interrupted write from leaving a half-written project file.
 */
export async function atomicWriteProjectFile(target: string, content: string, expectedContent: string): Promise<number> {
  return withTargetWriteLock(target, async () => {
    const directory = path.dirname(target)
    const temporary = path.join(directory, '.' + path.basename(target) + '.' + randomUUID() + '.wicked-tmp')
    const existing = await fs.promises.stat(target)
    let handle: fs.promises.FileHandle | undefined

    try {
      handle = await fs.promises.open(temporary, 'wx', existing.mode)
      await handle.writeFile(content, { encoding: 'utf8' })
      await handle.sync()
      await handle.close()
      handle = undefined
      // Recheck immediately before replacement so a concurrent editor's changes
      // are not silently overwritten after the renderer's earlier read.
      const currentContent = await fs.promises.readFile(target, 'utf8')
      if (currentContent !== expectedContent) {
        throw new Error('Project file changed on disk during save; refusing to overwrite it.')
      }
      await fs.promises.rename(temporary, target)
      return Buffer.byteLength(content, 'utf8')
    } catch (error) {
      if (handle) {
        try { await handle.close() } catch { /* Preserve the original write error. */ }
      }
      try { await fs.promises.unlink(temporary) } catch { /* No temporary file remains. */ }
      throw error
    }
  })
}
