export type ProjectEditorTab = { path: string; content: string; savedContent: string }

export type ProjectEditorRecoverySnapshot = {
  folder: string
  activePath: string
  tabs: ProjectEditorTab[]
}

const MAX_RECOVERY_TABS = 20
const MAX_RECOVERY_CHARACTERS = 2_000_000

function isSafeRelativePath(value: string, allowEmpty = false): boolean {
  if (allowEmpty && value === '') return true
  if (!value || value.length > 1024 || /[\u0000-\u001f\u007f]/u.test(value)) return false
  if (value.startsWith('/') || value.startsWith('\\') || /^[a-z]:/iu.test(value)) return false
  const segments = value.split(/[\\/]/u)
  return segments.every(segment => segment.length > 0 && segment !== '.' && segment !== '..')
}

/**
 * Parse renderer-local recovery data defensively. Recovery is a convenience,
 * not authority: only bounded, unique, workspace-relative editor tabs survive.
 */
export function parseProjectEditorRecovery(serialized: string | null): ProjectEditorRecoverySnapshot | null {
  if (!serialized) return null

  try {
    const raw: unknown = JSON.parse(serialized)
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
    const value = raw as Record<string, unknown>
    if (!Array.isArray(value.tabs)) return null

    const tabs: ProjectEditorTab[] = []
    const seenPaths = new Set<string>()
    let totalCharacters = 0

    for (const item of value.tabs) {
      if (tabs.length >= MAX_RECOVERY_TABS) break
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue
      const tab = item as Record<string, unknown>
      if (typeof tab.path !== 'string' || !isSafeRelativePath(tab.path)) continue
      if (typeof tab.content !== 'string' || typeof tab.savedContent !== 'string') continue
      if (seenPaths.has(tab.path)) continue

      const nextSize = tab.content.length + tab.savedContent.length
      if (totalCharacters + nextSize > MAX_RECOVERY_CHARACTERS) break
      totalCharacters += nextSize
      seenPaths.add(tab.path)
      tabs.push({ path: tab.path, content: tab.content, savedContent: tab.savedContent })
    }

    const folder = typeof value.folder === 'string' && isSafeRelativePath(value.folder, true)
      ? value.folder
      : ''
    const requestedActivePath = typeof value.activePath === 'string' ? value.activePath : ''
    const activePath = tabs.some(tab => tab.path === requestedActivePath) ? requestedActivePath : ''

    return { folder, activePath, tabs }
  } catch {
    return null
  }
}
