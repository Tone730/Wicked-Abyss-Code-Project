export interface GhidraDiscoveryInput {
  platform: NodeJS.Platform | string
  home?: string
  pathEntries?: string[]
  commonRoots?: string[]
  exists: (file: string) => boolean
}

export interface GhidraDiscoveryResult {
  installed: boolean
  home: string | null
  launcher: string | null
  headlessAnalyzer: string | null
  evidence: string[]
  limitations: string[]
}

/** Read-only, bounded discovery of a local Ghidra installation. */
export function discoverGhidra(input: GhidraDiscoveryInput): GhidraDiscoveryResult {
  const windows = input.platform === 'win32'
  const launcherNames = windows ? ['ghidraRun.bat', 'ghidraRun'] : ['ghidraRun']
  const headlessNames = windows ? ['analyzeHeadless.bat', 'analyzeHeadless'] : ['analyzeHeadless']
  const roots = [...new Set([input.home, ...(input.commonRoots ?? []), ...(input.pathEntries ?? [])]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map(value => value.trim().replace(/[\\/]+$/, ''))
    .filter(Boolean))]
  const evidence: string[] = []
  let detectedHome: string | null = null
  let launcher: string | null = null
  let headlessAnalyzer: string | null = null

  for (const root of roots) {
    const normalized = root.replace(/[\\/]+$/, '')
    const launcherPath = launcherNames.map(name => `${normalized}/${name}`).find(input.exists)
    const headlessPath = headlessNames.map(name => `${normalized}/${name}`).find(input.exists)
    if (!launcherPath && !headlessPath) continue
    if (launcherPath) detectedHome ??= normalized
    launcher ??= launcherPath ?? null
    headlessAnalyzer ??= headlessPath ?? null
    evidence.push(`Found Ghidra executable in ${normalized}`)
  }

  if (input.home && detectedHome) evidence.unshift('GHIDRA_HOME points to a directory containing a Ghidra launcher.')
  const installed = Boolean(launcher || headlessAnalyzer)
  const limitations = installed
    ? ['Discovery checks executable file presence only; it does not launch Ghidra or verify its Java runtime, version, extensions, or project compatibility.']
    : ['Ghidra was not found in GHIDRA_HOME, PATH entries, or the bounded common install locations checked.', 'Set GHIDRA_HOME or add the Ghidra installation directory to PATH, then run discovery again.']
  return { installed, home: detectedHome, launcher, headlessAnalyzer, evidence, limitations }
}
