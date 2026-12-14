import fs from 'node:fs'

/**
 * Keep the existing profile when moving from the legacy app name to Wicked AI.
 * Never copy, delete, or merge profile data during startup.
 */
export function selectUserDataPath(legacyPath: string, brandedPath: string): string {
  try {
    if (!fs.statSync(legacyPath).isDirectory()) return brandedPath
  } catch {
    return brandedPath
  }

  try {
    const branded = fs.statSync(brandedPath)
    if (!branded.isDirectory() || fs.readdirSync(brandedPath).length > 0) return brandedPath
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'ENOENT') return brandedPath
  }

  return legacyPath
}
