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


export interface IdaDiscoveryInput {
  platform: NodeJS.Platform | string
  home?: string
  pathEntries?: string[]
  commonRoots?: string[]
  exists: (file: string) => boolean
}

export interface IdaDiscoveryResult {
  installed: boolean
  home: string | null
  guiExecutable: string | null
  batchExecutable: string | null
  evidence: string[]
  limitations: string[]
}

/** Read-only, bounded discovery of a local IDA installation. Never launches IDA. */
export function discoverIda(input: IdaDiscoveryInput): IdaDiscoveryResult {
  const windows = input.platform === 'win32'
  const guiNames = windows ? ['ida64.exe', 'ida.exe'] : ['ida64', 'ida']
  const batchNames = windows ? ['idat64.exe', 'idat.exe'] : ['idat64', 'idat']
  const roots = [...new Set([input.home, ...(input.commonRoots ?? []), ...(input.pathEntries ?? [])]
    .filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
    .map(value => value.trim().replace(/[\\/]+$/, ''))
    .filter(Boolean))]
  const evidence: string[] = []
  let detectedHome: string | null = null
  let guiExecutable: string | null = null
  let batchExecutable: string | null = null
  for (const root of roots) {
    const gui = guiNames.map(name => `${root}/${name}`).find(input.exists)
    const batch = batchNames.map(name => `${root}/${name}`).find(input.exists)
    if (!gui && !batch) continue
    detectedHome ??= root
    guiExecutable ??= gui ?? null
    batchExecutable ??= batch ?? null
    evidence.push(`Found IDA executable in ${root}`)
  }
  if (input.home && detectedHome) evidence.unshift('IDA_HOME points to a directory containing an IDA executable.')
  const installed = Boolean(guiExecutable || batchExecutable)
  const limitations = installed
    ? ['Discovery checks executable file presence only; it does not launch IDA, verify its version or license, or confirm IDAPython/Hex-Rays decompiler availability.', 'Wicked AI does not bundle or redistribute IDA Pro; use an installation and license supplied by the user.']
    : ['IDA was not found in IDA_HOME, PATH entries, or the bounded common install locations checked.', 'Set IDA_HOME to the IDA installation directory or add that directory to PATH, then run discovery again.']
  return { installed, home: detectedHome, guiExecutable, batchExecutable, evidence, limitations }
}


export interface ReverseEngineeringToolSpec {
  id: 'dnspyex' | 'detect-it-easy' | 'x64dbg' | 'system-informer' | 'binary-ninja'
  label: string
  envVar: string
  executableNames: string[]
}

export interface ReverseEngineeringToolDiscoveryInput {
  platform: NodeJS.Platform | string
  roots?: Partial<Record<ReverseEngineeringToolSpec['id'], string>>
  pathEntries?: string[]
  commonRoots?: string[]
  exists: (file: string) => boolean
}

export interface ReverseEngineeringToolFinding {
  id: ReverseEngineeringToolSpec['id']
  label: string
  installed: boolean
  installationDirectory: string | null
  executable: string | null
  evidence: string[]
  limitations: string[]
}

export const REVERSE_ENGINEERING_TOOL_SPECS: ReverseEngineeringToolSpec[] = [
  { id: 'dnspyex', label: 'dnSpyEx', envVar: 'DNSPYEX_HOME', executableNames: ['dnSpy.exe', 'dnSpy.Console.exe', 'dnSpy'] },
  { id: 'detect-it-easy', label: 'Detect It Easy', envVar: 'DIE_HOME', executableNames: ['die.exe', 'diec.exe', 'die'] },
  { id: 'x64dbg', label: 'x64dbg', envVar: 'X64DBG_HOME', executableNames: ['x64dbg.exe', 'x32dbg.exe', 'x64dbg'] },
  { id: 'system-informer', label: 'System Informer', envVar: 'SYSTEM_INFORMER_HOME', executableNames: ['SystemInformer.exe', 'SystemInformer'] },
  { id: 'binary-ninja', label: 'Binary Ninja', envVar: 'BINARYNINJA_HOME', executableNames: ['binaryninja.exe', 'binaryninja', 'Binary Ninja.app/Contents/MacOS/binaryninja'] },
]

/** Bounded, read-only presence checks. Does not execute or validate any discovered binary. */
export function discoverReverseEngineeringTools(input: ReverseEngineeringToolDiscoveryInput): ReverseEngineeringToolFinding[] {
  const common = [...new Set((input.commonRoots ?? []).filter(root => typeof root === 'string' && root.trim()).map(root => root.trim()))]
  const pathRoots = (input.pathEntries ?? []).filter(root => typeof root === 'string' && root.trim()).map(root => root.trim())
  return REVERSE_ENGINEERING_TOOL_SPECS.map(spec => {
    const roots = [...new Set([input.roots?.[spec.id], ...common, ...pathRoots]
      .filter((root): root is string => typeof root === 'string' && root.trim().length > 0)
      .map(root => root.trim().replace(/[\\\\/]+$/, '')))]
    let installationDirectory: string | null = null
    let executable: string | null = null
    for (const root of roots) {
      const candidate = spec.executableNames.map(name => name.includes('/') ? `${root}/${name}` : `${root}/${name}`).find(input.exists)
      if (!candidate) continue
      installationDirectory = root
      executable = candidate
      break
    }
    const installed = executable !== null
    return {
      id: spec.id,
      label: spec.label,
      installed,
      installationDirectory,
      executable,
      evidence: installed ? [`Found ${spec.label} executable at ${executable}`] : [],
      limitations: installed
        ? ['Executable presence only: version, signature, license, dependencies, and runtime behavior were not checked.', 'Discovery never launches the executable or opens a sample.']
        : [`${spec.label} was not found in its configured directory, PATH entries, or bounded common roots.`, `Set ${spec.envVar} to its installation directory to make discovery more reliable.`],
    }
  })
}
