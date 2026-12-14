import fs from 'node:fs'
import path from 'node:path'
import { isPathInside } from './path-boundary'

/** True when any reviewer read path cannot be proven to resolve inside the workspace. */
export function reviewerReadRequiresApproval(workspace: string, requestedPaths: string[]): boolean {
  try {
    const workspaceReal = fs.realpathSync.native(workspace)
    return requestedPaths.some(requestedPath => {
      try {
        return !isPathInside(requestedPath, workspaceReal)
      } catch {
        // Missing, inaccessible, or otherwise unresolvable paths fail closed.
        return true
      }
    })
  } catch {
    return true
  }
}
