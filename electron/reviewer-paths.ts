import fs from 'node:fs'
import { isPathInside } from './path-boundary'

/** True when any reviewer read path cannot be proven to resolve inside the workspace. */
export function reviewerReadRequiresApproval(workspace: string, requestedPaths: string[]): boolean {
  try {
    const workspaceReal = fs.realpathSync.native(workspace)
    return requestedPaths.some(requestedPath => {
      try {
        // Reviewer reads must name an existing target; path-boundary intentionally
        // supports missing leaf paths for safe write checks, which is too permissive here.
        const requestedReal = fs.realpathSync.native(requestedPath)
        return !isPathInside(requestedReal, workspaceReal)
      } catch {
        // Missing, inaccessible, or otherwise unresolvable paths fail closed.
        return true
      }
    })
  } catch {
    return true
  }
}
