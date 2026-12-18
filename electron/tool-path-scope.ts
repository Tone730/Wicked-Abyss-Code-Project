/** Treat path-resolution failures as outside the workspace; permission checks must fail closed. */
export function pathsRequireOutsideApproval(
  resolvePaths: () => string[],
  workspace: string,
  isInside: (candidate: string, root: string) => boolean,
): boolean {
  try {
    return resolvePaths().some(candidate => !isInside(candidate, workspace))
  } catch {
    return true
  }
}
