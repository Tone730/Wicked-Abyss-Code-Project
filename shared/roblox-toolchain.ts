export type RobloxToolId = 'rojo' | 'rokit' | 'wally' | 'lune' | 'selene' | 'stylua' | 'luau-lsp' | 'darklua' | 'tarmac' | 'rbx-merge' | 'pesde' | 'argon'

export interface RobloxToolSpec {
  id: RobloxToolId
  label: string
  envVar: string
  executableNames: string[]
}

export interface RobloxToolFinding {
  id: RobloxToolId
  label: string
  installed: boolean
  installationDirectory: string | null
  executable: string | null
  evidence: string[]
  limitations: string[]
}

export interface RobloxToolDiscoveryInput {
  platform: string
  roots?: Partial<Record<RobloxToolId, string>>
  pathEntries?: string[]
  commonRoots?: string[]
  exists: (file: string) => boolean
}

export const ROBLOX_TOOL_SPECS: RobloxToolSpec[] = [
  { id: 'rojo', label: 'Rojo', envVar: 'ROJO_HOME', executableNames: ['rojo.exe', 'rojo'] },
  { id: 'rokit', label: 'Rokit', envVar: 'ROKIT_HOME', executableNames: ['rokit.exe', 'rokit'] },
  { id: 'wally', label: 'Wally', envVar: 'WALLY_HOME', executableNames: ['wally.exe', 'wally'] },
  { id: 'lune', label: 'Lune', envVar: 'LUNE_HOME', executableNames: ['lune.exe', 'lune'] },
  { id: 'selene', label: 'Selene', envVar: 'SELENE_HOME', executableNames: ['selene.exe', 'selene'] },
  { id: 'stylua', label: 'StyLua', envVar: 'STYLUA_HOME', executableNames: ['stylua.exe', 'stylua'] },
  { id: 'luau-lsp', label: 'Luau Language Server', envVar: 'LUAU_LSP_HOME', executableNames: ['luau-lsp.exe', 'luau-lsp'] },
  { id: 'darklua', label: 'darklua', envVar: 'DARKLUA_HOME', executableNames: ['darklua.exe', 'darklua'] },
  { id: 'tarmac', label: 'Tarmac', envVar: 'TARMAC_HOME', executableNames: ['tarmac.exe', 'tarmac'] },
  { id: 'rbx-merge', label: 'rbx-merge', envVar: 'RBX_MERGE_HOME', executableNames: ['rbx-merge.exe', 'rbx-merge'] },
  { id: 'pesde', label: 'pesde', envVar: 'PESDE_HOME', executableNames: ['pesde.exe', 'pesde'] },
  { id: 'argon', label: 'Argon', envVar: 'ARGON_HOME', executableNames: ['argon.exe', 'argon'] },
]

/** Bounded, read-only executable-presence discovery. Never launches tools or installs packages. */
export function discoverRobloxToolchain(input: RobloxToolDiscoveryInput): RobloxToolFinding[] {
  const normalize = (value: string) => value.trim().replace(/[\\/]+$/, '')
  const common = (input.commonRoots ?? []).filter(Boolean).map(normalize)
  const pathRoots = (input.pathEntries ?? []).filter(Boolean).map(normalize)
  return ROBLOX_TOOL_SPECS.map(spec => {
    const roots = [...new Set([input.roots?.[spec.id], ...common, ...pathRoots]
      .filter((root): root is string => typeof root === 'string' && root.trim().length > 0)
      .map(normalize))]
    let installationDirectory: string | null = null
    let executable: string | null = null
    for (const root of roots) {
      const found = spec.executableNames.map(name => `${root}/${name}`).find(input.exists)
      if (!found) continue
      installationDirectory = root
      executable = found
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
        ? ['Executable presence only. Version, signature, dependencies, plugin connectivity, account permissions, and runtime behavior were not checked.', 'Discovery never launches the executable, installs packages, syncs files, or connects to Roblox Studio.']
        : [`${spec.label} was not found in its configured directory, PATH entries, or bounded common roots.`, `Set ${spec.envVar} to its installation directory to make discovery more reliable.`],
    }
  })
}
