export type GameProjectEngine = 'auto' | 'roblox' | 'fivem' | 'redm'

export interface GameProjectManifestResult {
  engine: 'roblox' | 'fivem' | 'redm' | 'unknown'
  references: string[]
  issues: string[]
}

/** Parse the local file references and target declared by a Rojo or Cfx manifest. */
export function inspectGameProjectManifest(
  requested: GameProjectEngine,
  manifests: { rojo?: string; cfx?: string },
): GameProjectManifestResult {
  const issues: string[] = []
  const references = new Set<string>()
  let engine: GameProjectManifestResult['engine'] = requested === 'auto'
    ? manifests.rojo !== undefined ? 'roblox'
      : manifests.cfx !== undefined
        ? /game\s+['"]rdr3['"]/i.test(manifests.cfx) ? 'redm' : 'fivem'
        : 'unknown'
    : requested

  if (engine === 'roblox') {
    if (manifests.rojo === undefined) {
      issues.push('Missing default.project.json.')
    } else {
      try {
        const manifest = JSON.parse(manifests.rojo) as { tree?: unknown }
        if (!manifest.tree || typeof manifest.tree !== 'object' || (manifest.tree as Record<string, unknown>).$className !== 'DataModel') {
          issues.push('Rojo project tree must define $className: DataModel.')
        }
        const collect = (node: unknown) => {
          if (!node || typeof node !== 'object') return
          for (const [key, value] of Object.entries(node)) {
            if (key === '$path' && typeof value === 'string') references.add(value)
            else collect(value)
          }
        }
        collect(manifest.tree)
        if (!references.size) issues.push('Rojo tree contains no $path source mappings.')
      } catch (error) {
        issues.push(\`Invalid Rojo JSON: \${error instanceof Error ? error.message : String(error)}\`)
      }
    }
  } else if (engine === 'fivem' || engine === 'redm') {
    if (manifests.cfx === undefined) {
      issues.push('Missing fxmanifest.lua.')
    } else {
      if (!/fx_version\s+['"][^'"]+['"]/i.test(manifests.cfx)) issues.push('Manifest is missing an fx_version declaration.')
      const target = manifests.cfx.match(/game\s+['"]([^'"]+)['"]/i)?.[1]?.toLowerCase()
      const expected = engine === 'redm' ? 'rdr3' : 'gta5'
      if (target !== expected) issues.push(\`Manifest game target is \${target || 'missing'}; expected \${expected}.\`)
      const singles = /(?:client_script|server_script|shared_script|ui_page)\s+['"]([^'"]+)['"]/gi
      const blocks = /(?:client_scripts|server_scripts|shared_scripts|files)\s*\{([^}]*)\}/gi
      for (const match of manifests.cfx.matchAll(singles)) references.add(match[1]!)
      for (const match of manifests.cfx.matchAll(blocks)) {
        for (const item of match[1]!.matchAll(/['"]([^'"]+)['"]/g)) references.add(item[1]!)
      }
      for (const match of manifests.cfx.matchAll(/data_file\s+['"][^'"]+['"]\s+['"]([^'"]+)['"]/gi)) references.add(match[1]!)
    }
  } else {
    issues.push('Could not identify a supported project manifest. Expected default.project.json or fxmanifest.lua.')
  }

  return { engine, references: [...references], issues }
}
