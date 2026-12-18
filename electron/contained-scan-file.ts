import fs from 'node:fs/promises'
import path from 'node:path'
import { isPathInside } from './path-boundary.ts'

/** Resolve a scan result to a regular file whose canonical target remains inside the canonical scan root. */
export async function resolveContainedScanFile(root: string, relativePath: string): Promise<{ path: string; size: number } | null> {
  try {
    const canonicalRoot = await fs.realpath(root)
    const canonicalFile = await fs.realpath(path.resolve(canonicalRoot, relativePath))
    if (!isPathInside(canonicalFile, canonicalRoot)) return null
    const stat = await fs.stat(canonicalFile)
    if (!stat.isFile()) return null
    return { path: canonicalFile, size: stat.size }
  } catch {
    return null
  }
}
