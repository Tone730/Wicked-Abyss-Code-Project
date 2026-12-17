/**
 * Detect whether a file changed on disk after the editor loaded it.
 * A disk version equal to the current draft is already in sync and is safe.
 */
export function hasExternalProjectFileChange(
  diskContent: string,
  savedContent: string,
  draftContent: string,
): boolean {
  return diskContent !== savedContent && diskContent !== draftContent
}
