import fs from 'node:fs/promises'
import path from 'node:path'
import { isPathInside } from './path-boundary.ts'

/** Read an existing regular file only when its canonical target remains inside the canonical project root. */
export async function readContainedProjectFile(root: string, filename: string): Promise<string | null> {
  try {
    const [canonicalRoot, canonicalFile] = await Promise.all([
      fs.realpath(root),
      fs.realpath(path.join(root, filename)),
    ])
    if (!isPathInside(canonicalFile, canonicalRoot)) return null
    const stat = await fs.stat(canonicalFile)
    if (!stat.isFile()) return null
    return await fs.readFile(canonicalFile, 'utf8')
  } catch {
    return null
  }
}
