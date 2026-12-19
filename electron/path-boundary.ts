import fs from 'node:fs'
import path from 'node:path'

function resolveForBoundary(target: string): string | null {
  let current = path.resolve(target)
  const missing: string[] = []
  for (;;) {
    try {
      return path.resolve(fs.realpathSync.native(current), ...missing)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return null
      try {
        fs.lstatSync(current)
        return null
      } catch (statError) {
        if ((statError as NodeJS.ErrnoException).code !== 'ENOENT') return null
      }
      const parent = path.dirname(current)
      if (parent === current) return null
      missing.unshift(path.basename(current))
      current = parent
    }
  }
}

export function isPathInside(target: string, workspace: string): boolean {
  try {
    const root = resolveForBoundary(workspace)
    const resolvedTarget = resolveForBoundary(target)
    if (!root || !resolvedTarget) return false
    const relative = path.relative(root, resolvedTarget)
    return relative === '' || (
      relative !== '..' &&
      !relative.startsWith('..' + path.sep) &&
      !path.isAbsolute(relative)
    )
  } catch {
    return false
  }
}
