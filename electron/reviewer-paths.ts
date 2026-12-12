import fs from 'node:fs'
import path from 'node:path'

function isInside(target: string, root: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

/** True when any reviewer read path cannot be proven to resolve inside the workspace. */
export function reviewerReadRequiresApproval(workspace: string, requestedPaths: string[]): boolean {
  try {
    const workspaceReal = fs.realpathSync.native(workspace)
    return requestedPaths.some(requestedPath => {
      try {
        return !isInside(fs.realpathSync.native(requestedPath), workspaceReal)
      } catch {
        // Missing, inaccessible, or otherwise unresolvable paths fail closed.
        return true
      }
    })
  } catch {
    return true
  }
}
