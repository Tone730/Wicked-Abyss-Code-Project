import fs from 'node:fs/promises'
import path from 'node:path'
import { isPathInside } from './path-boundary'

/** Read a FiveM/RedM manifest only when its canonical target remains inside the project root. */
export async function readGameProjectManifest(root: string): Promise<string> {
  try {
    const [canonicalRoot, canonicalManifest] = await Promise.all([
      fs.realpath(root),
      fs.realpath(path.join(root, 'fxmanifest.lua')),
    ])
    if (!isPathInside(canonicalManifest, canonicalRoot)) return ''
    const stat = await fs.stat(canonicalManifest)
    if (!stat.isFile()) return ''
    return await fs.readFile(canonicalManifest, 'utf8')
  } catch {
    return ''
  }
}
