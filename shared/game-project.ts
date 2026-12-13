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
        issues.push(`Invalid Rojo JSON: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  } else if (engine === 'fivem' || engine === 'redm') {
    if (manifests.cfx === undefined) {
      issues.push('Missing fxmanifest.lua.')
    } else {
      const manifestSource = stripLuaComments(manifests.cfx)
      if (!/fx_version\s+['"][^'"]+['"]/i.test(manifestSource)) issues.push('Manifest is missing an fx_version declaration.')
      const target = manifestSource.match(/game\s+['"]([^'"]+)['"]/i)?.[1]?.toLowerCase()
      const expected = engine === 'redm' ? 'rdr3' : 'gta5'
      if (target !== expected) issues.push(`Manifest game target is ${target || 'missing'}; expected ${expected}.`)
      const singles = /(?:client_script|server_script|shared_script|ui_page)\s+['"]([^'"]+)['"]/gi
      const blocks = /(?:client_scripts|server_scripts|shared_scripts|files)\s*\{([^}]*)\}/gi
      for (const match of manifestSource.matchAll(singles)) references.add(match[1]!)
      for (const match of manifestSource.matchAll(blocks)) {
        for (const item of match[1]!.matchAll(/['"]([^'"]+)['"]/g)) references.add(item[1]!)
      }
      for (const match of manifestSource.matchAll(/data_file\s+['"][^'"]+['"]\s+['"]([^'"]+)['"]/gi)) references.add(match[1]!)
    }
  } else {
    issues.push('Could not identify a supported project manifest. Expected default.project.json or fxmanifest.lua.')
  }

  return { engine, references: [...references], issues }
}



export interface FiveMManifestFinding {
  severity: 'error' | 'warning'
  message: string
}
export interface FiveMManifestAudit {
  findings: FiveMManifestFinding[]
  fxVersion: string | null
  game: string | null
  directives: string[]
}

/** Remove Lua comments without treating comment text as manifest declarations. */
export function stripLuaComments(source: string): string {
  let output = ''
  let index = 0
  let state: 'code' | 'single' | 'double' | 'line' | 'long' = 'code'
  let longEnd = ''
  while (index < source.length) {
    const char = source[index]!
    const next = source[index + 1] ?? ''
    if (state === 'line') {
      if (char === '\n') { output += char; state = 'code' } else output += ' '
      index++
      continue
    }
    if (state === 'long') {
      if (source.startsWith(longEnd, index)) {
        output += ' '.repeat(longEnd.length)
        index += longEnd.length
        state = 'code'
      } else {
        output += char === '\n' ? '\n' : ' '
        index++
      }
      continue
    }
    if (state === 'single' || state === 'double') {
      output += char
      if (char === '\\') {
        if (index + 1 < source.length) output += source[++index]
      } else if ((state === 'single' && char === "'") || (state === 'double' && char === '"')) state = 'code'
      index++
      continue
    }
    if (char === "'" || char === '"') {
      state = char === "'" ? 'single' : 'double'
      output += char
      index++
      continue
    }
    if (char === '-' && next === '-') {
      const longOpen = source.slice(index + 2).match(/^\[(=*)\[/)
      if (longOpen) {
        longEnd = ']' + longOpen[1] + ']'
        const length = 2 + longOpen[0].length
        output += ' '.repeat(length)
        index += length
        state = 'long'
      } else {
        output += '  '
        index += 2
        state = 'line'
      }
      continue
    }
    output += char
    index++
  }
  return output
}

/** Static fxmanifest checks only; this does not evaluate Lua or launch FXServer. */
export function auditFiveMManifest(source: string): FiveMManifestAudit {
  const code = stripLuaComments(source)
  const findings: FiveMManifestFinding[] = []
  const directiveNames = new Set<string>()
  const declarations = new Map<string, string[]>()
  const declarationPattern = /^\s*([a-z_][a-z0-9_]*)\s*(?:\(([^)]*)\))?\s*(.*)$/gim
  for (const match of code.matchAll(declarationPattern)) {
    const name = match[1]!.toLowerCase()
    directiveNames.add(name)
    const values = declarations.get(name) ?? []
    values.push((match[3] ?? '').trim())
    declarations.set(name, values)
  }
  const valueOf = (name: string) => {
    const line = code.split(/\r?\n/).find(entry => entry.trimStart().toLowerCase().startsWith(name + ' '))
    const match = line?.match(/^\s*[a-z_][a-z0-9_]*\s+(['"])(.*?)\1/i)
    return match?.[2]?.toLowerCase() ?? null
  }
  const fxVersion = valueOf('fx_version')
  const game = valueOf('game')
  if (!fxVersion) findings.push({ severity: 'error', message: 'Missing fx_version declaration.' })
  if (!game) findings.push({ severity: 'error', message: 'Missing game target declaration (gta5 or rdr3).' })
  else if (!['gta5', 'rdr3'].includes(game)) findings.push({ severity: 'error', message: 'Unsupported game target "' + game + '"; expected gta5 or rdr3.' })
  for (const name of ['fx_version', 'game']) {
    if ((declarations.get(name)?.length ?? 0) > 1) findings.push({ severity: 'warning', message: 'Duplicate ' + name + ' declarations were found.' })
  }
  let depth = 0
  let quote: "'" | '"' | null = null
  for (let i = 0; i < code.length; i++) {
    const char = code[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = null
    } else if (char === "'" || char === '"') quote = char
    else if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth < 0) { findings.push({ severity: 'error', message: 'Unexpected closing brace in manifest.' }); depth = 0 }
    }
  }
  if (depth > 0) findings.push({ severity: 'error', message: 'Manifest has ' + depth + ' unclosed table brace(s).' })
  if (quote) findings.push({ severity: 'error', message: 'Manifest contains an unterminated quoted string.' })
  if (!['client_script', 'client_scripts', 'server_script', 'server_scripts', 'shared_script', 'shared_scripts', 'ui_page', 'files', 'data_file'].some(name => directiveNames.has(name))) {
    findings.push({ severity: 'warning', message: 'No script, NUI, file, or data-file declarations were detected.' })
  }
  return { findings, fxVersion, game, directives: [...directiveNames].sort() }
}


export interface FiveMEventAudit {
  events: Array<{ name: string; line: number; registration: string }>
  findings: Array<{ severity: 'review'; event: string; line: number; message: string }>
}

/**
 * Heuristic review of remotely triggerable server events. Findings are prompts
 * for human review, not proof of an exploitable vulnerability.
 */
export function auditFiveMServerEvents(source: string): FiveMEventAudit {
  const code = stripLuaComments(source)
  const lines = code.split(/\r?\n/)
  const events: FiveMEventAudit['events'] = []
  const findings: FiveMEventAudit['findings'] = []
  const registration = /\b(RegisterNetEvent|RegisterServerEvent)\s*\(\s*(['"])([^'"]+)\2\s*\)/g
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    for (const match of line.matchAll(registration)) {
      const name = match[3]!
      events.push({ name, line: index + 1, registration: match[1]! })
      const context = lines.slice(index, Math.min(lines.length, index + 35)).join('\n')
      const hasGuard = /\b(IsPlayerAceAllowed|IsPlayerAceAllowed|HasPermission|hasPermission|getGroup|IsPlayerBanned|isAdmin|isModerator|isWhitelisted|IsPlayerAceAllowed)\b|(?:source|src)\s*==?\s*(?:0|nil)|\bassert\s*\(/i.test(context)
      if (!hasGuard) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'No obvious permission or caller-validation guard appears near this remote event registration; verify authorization inside the server-side handler.',
        })
      }
      if (/\b(AddMoney|RemoveMoney|AddItem|RemoveItem|SetJob|GiveWeapon|RemoveWeapon|Bank|Withdraw|Deposit|SetPlayerData)\b/i.test(context)) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'This event context appears to touch economy, inventory, job, weapon, or player state; validate all client-supplied values and derive identity from the server-side source.',
        })
      }
    }
  }
  return { events, findings }
}
