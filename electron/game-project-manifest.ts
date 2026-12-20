import fs from 'node:fs/promises'
import path from 'node:path'
import { isPathInside } from './path-boundary'

/** Read a supported game manifest only when its canonical target remains inside the project root. */
export async function readGameProjectManifest(root: string, filename: 'fxmanifest.lua' | 'default.project.json' = 'fxmanifest.lua'): Promise<string> {
  try {
    const [canonicalRoot, canonicalManifest] = await Promise.all([
      fs.realpath(root),
      fs.realpath(path.join(root, filename)),
    ])
    if (!isPathInside(canonicalManifest, canonicalRoot)) return ''
    const stat = await fs.stat(canonicalManifest)
    if (!stat.isFile()) return ''
    return await fs.readFile(canonicalManifest, 'utf8')
  } catch {
    return ''
  }
}
