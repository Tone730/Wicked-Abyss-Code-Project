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
  let state: 'code' | 'single' | 'double' | 'line' | 'long-comment' | 'long-string' = 'code'
  let longEnd = ''
  while (index < source.length) {
    const char = source[index]!
    const next = source[index + 1] ?? ''
    if (state === 'line') {
      if (char === '\n') { output += char; state = 'code' } else output += ' '
      index++
      continue
    }
    if (state === 'long-comment' || state === 'long-string') {
      if (source.startsWith(longEnd, index)) {
        output += state === 'long-string' ? longEnd : ' '.repeat(longEnd.length)
        index += longEnd.length
        state = 'code'
      } else {
        output += state === 'long-string' || char === '\n' ? char : ' '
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
    if (char === '[') {
      const longOpen = source.slice(index).match(/^\[(=*)\[/)
      if (longOpen) {
        longEnd = ']' + longOpen[1] + ']'
        output += longOpen[0]
        index += longOpen[0].length
        state = 'long-string'
        continue
      }
    }
    if (char === '-' && next === '-') {
      const longOpen = source.slice(index + 2).match(/^\[(=*)\[/)
      if (longOpen) {
        longEnd = ']' + longOpen[1] + ']'
        const length = 2 + longOpen[0].length
        output += ' '.repeat(length)
        index += length
        state = 'long-comment'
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


/** Mask Lua string literals while preserving offsets and line numbers for static analysis. */
export function maskLuaStrings(source: string): string {
  let output = ''
  let index = 0
  let state: 'code' | 'single' | 'double' | 'long' = 'code'
  let longEnd = ''
  while (index < source.length) {
    const char = source[index]!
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
      if (char === '\\') {
        output += ' '
        if (index + 1 < source.length) {
          const escaped = source[index + 1]!
          output += escaped === '\n' ? '\n' : ' '
          index += 2
        } else index++
      } else {
        output += char === '\n' ? '\n' : ' '
        if ((state === 'single' && char === "'") || (state === 'double' && char === '"')) state = 'code'
        index++
      }
      continue
    }
    if (char === "'" || char === '"') {
      state = char === "'" ? 'single' : 'double'
      output += ' '
      index++
      continue
    }
    if (char === '[') {
      const longOpen = source.slice(index).match(/^\[(=*)\[/)
      if (longOpen) {
        longEnd = ']' + longOpen[1] + ']'
        output += ' '.repeat(longOpen[0].length)
        index += longOpen[0].length
        state = 'long'
        continue
      }
    }
    output += char
    index++
  }
  return output
}


/** Extract one anonymous Lua callback body with nested block-aware boundaries. */
export function extractLuaHandlerContext(source: string, startOffset: number, maxLines = 100): string {
  const bounded = source.slice(startOffset)
  const functionStart = /\bfunction\b/.exec(bounded)
  if (!functionStart) return bounded.split(/\r?\n/).slice(0, maxLines).join('\n')
  const tokens = [...bounded.slice(functionStart.index).matchAll(/\b(function|if|for|while|do|repeat|until|end)\b/g)]
  const blocks: Array<{ kind: 'function' | 'if' | 'loop' | 'do' | 'repeat'; sawDo?: boolean }> = []
  for (const token of tokens) {
    const word = token[1]
    if (word === 'function') blocks.push({ kind: 'function' })
    else if (word === 'if') blocks.push({ kind: 'if' })
    else if (word === 'for' || word === 'while') blocks.push({ kind: 'loop' })
    else if (word === 'do') {
      const top = blocks[blocks.length - 1]
      if (top?.kind === 'loop' && !top.sawDo) top.sawDo = true
      else blocks.push({ kind: 'do' })
    } else if (word === 'repeat') blocks.push({ kind: 'repeat' })
    else if (word === 'until') {
      if (blocks[blocks.length - 1]?.kind === 'repeat') blocks.pop()
    } else if (word === 'end') {
      const closed = blocks.pop()
      if (closed?.kind === 'function' && !blocks.some(block => block.kind === 'function')) {
        const end = functionStart.index + (token.index ?? 0) + token[0].length
        return bounded.slice(0, end)
      }
    }
  }
  return bounded.split(/\r?\n/).slice(0, maxLines).join('\n')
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
  // Match call syntax only in executable Lua code, then read the literal
  // event name from the original line at the same offset.
  const registrationStart = /\b(RegisterNetEvent|RegisterServerEvent)\s*\(/g
  const registrationBoundary = /\b(?:RegisterNetEvent|RegisterServerEvent)\s*\(/
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    const executableLine = maskLuaStrings(line)
    for (const match of executableLine.matchAll(registrationStart)) {
      const declaration = line.slice(match.index ?? 0).match(/^(RegisterNetEvent|RegisterServerEvent)\s*\(\s*(['"])([^'"]+)\2\s*\)/)
      if (!declaration) continue
      const name = declaration[3]!
      events.push({ name, line: index + 1, registration: declaration[1]! })
      // Keep this event's evidence separate from the next registration,
      // including when multiple declarations share one physical source line.
      const matchEnd = (match.index ?? 0) + match[0].length
      const remainder = line.slice(matchEnd)
      const sameLineBoundary = registrationBoundary.exec(maskLuaStrings(remainder))
      let registrationContext: string
      if (sameLineBoundary?.index !== undefined) {
        registrationContext = remainder.slice(0, sameLineBoundary.index)
      } else {
        let nextRegistration = lines.length
        for (let cursor = index + 1; cursor < Math.min(lines.length, index + 35); cursor++) {
          if (registrationBoundary.test(maskLuaStrings(lines[cursor]!))) {
            nextRegistration = cursor
            break
          }
        }
        registrationContext = [remainder, ...lines.slice(index + 1, nextRegistration)].join('\n')
      }
      const registrationCode = maskLuaStrings(registrationContext)
      const handlerStart = registrationCode.search(/\bAddEventHandler\s*\(/)
      const eventEvidence = handlerStart >= 0
        ? extractLuaHandlerContext(registrationCode, handlerStart)
        : extractLuaHandlerContext(registrationCode, 0)
      const contextCode = eventEvidence
      // FiveM's global event source is only reliable until the handler yields.
      // Flag later source reads; a captured local (for example playerSource)
      // is the expected safe pattern across Wait/await boundaries.
      const yieldPoint = /\b(?:Citizen\s*\.\s*)?Wait\s*\([^)]*\)|\bawait\b/i.exec(contextCode)
      if (yieldPoint && /\bsource\b/i.test(contextCode.slice(yieldPoint.index + yieldPoint[0].length))) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'The handler appears to read the global source after Wait/await; capture source into a local before yielding, then use the captured player ID.',
        })
      }
      // A permission helper's name is not proof of authorization. Require a
      // call inside an if/elseif condition, an explicit server-console/source
      // comparison in a condition, or an assertion that can stop execution.
      const permissionGuard = /\b(?:if|elseif)\s+not\s+(?:IsPlayerAceAllowed|HasPermission|hasPermission|getGroup|IsPlayerBanned|isAdmin|isModerator|isWhitelisted)\s*\([^)]*\)\s+then\s*[\s\S]{0,120}?\breturn\b[\s\S]{0,40}?\bend\b/i.test(eventEvidence)
      const callerGuard = /\b(?:if|elseif)\s+(?:source|src)\s*~=\s*0\s+then\s*[\s\S]{0,120}?\breturn\b[\s\S]{0,40}?\bend\b/i.test(eventEvidence)
      const assertionGuard = /\bassert\s*\(\s*(?:IsPlayerAceAllowed|HasPermission|hasPermission|isAdmin|isModerator|isWhitelisted)\s*\(/i.test(eventEvidence)
      const hasGuard = permissionGuard || callerGuard || assertionGuard
      if (!hasGuard) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'No obvious permission or caller-validation guard appears near this remote event registration; verify authorization inside the server-side handler.',
        })
      }
      if (/\b(?:AddMoney|RemoveMoney|AddItem|RemoveItem|SetJob|GiveWeapon|RemoveWeapon|Bank|Withdraw|Deposit|SetPlayerData)\s*\(/i.test(contextCode)) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'This event context appears to touch economy, inventory, job, weapon, or player state; validate all client-supplied values and derive identity from the server-side source.',
        })
      }
      const mutatesSensitiveState = /\b(?:AddMoney|RemoveMoney|AddItem|RemoveItem|SetJob|GiveWeapon|RemoveWeapon|Bank|Withdraw|Deposit|SetPlayerData|SaveResourceFile|ExecuteCommand)\s*\(/i.test(contextCode)
      const acceptsNumericInput = /\b(?:amount|price|count|quantity|qty|value|cost)\b/i.test(contextCode)
      const hasNumericConversion = /\btonumber\s*\(|type\s*\([^)]*(?:amount|price|count|quantity|qty|value|cost)[^)]*\)\s*==\s*['"]number['"]|math\.clamp\s*\(/i.test(contextCode)
      const hasNumericBounds = /\b(?:amount|price|count|quantity|qty|value|cost)\s*(?:<|>|<=|>=)|(?:<|>|<=|>=)\s*\b(?:amount|price|count|quantity|qty|value|cost)\b|math\.clamp\s*\(/i.test(contextCode)
      const validatesNumericInput = hasNumericConversion && hasNumericBounds
      if (mutatesSensitiveState && acceptsNumericInput && !validatesNumericInput) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'Sensitive event logic references a client-supplied amount, price, count, quantity, or value without an obvious numeric conversion and range check; reject NaN, negative, fractional, and out-of-policy values.',
        })
      }
      // A timer or variable named "cooldown" is not sufficient evidence.
      // Require a per-player key, a time comparison, and a denial path.
      const cooldownTable = '(?:cooldown|rateLimit|rate_limit|lastAction|last[A-Za-z]*Action)'
      const playerKey = '(?:source|src|playerSource)'
      const hasPlayerCooldown = new RegExp('\\b' + cooldownTable + '\\s*\\[\\s*' + playerKey + '\\s*\\]', 'i').test(contextCode)
      const hasClock = new RegExp('(?:GetGameTimer|os\\.time)\\s*\\(', 'i').test(contextCode)
      const hasCooldownDenial = new RegExp(
        '\\bif\\b[\\s\\S]{0,240}\\b' + cooldownTable + '\\s*\\[\\s*' + playerKey +
        '\\s*\\][\\s\\S]{0,240}(?:<|<=)[\\s\\S]{0,100}\\breturn\\b',
        'i',
      ).test(contextCode)
      const hasRateLimit = hasPlayerCooldown && hasClock && hasCooldownDenial
      if (mutatesSensitiveState && !hasRateLimit) {
        findings.push({
          severity: 'review',
          event: name,
          line: index + 1,
          message: 'Sensitive state-changing event has no obvious per-player cooldown guard keyed to the invoking player, backed by a timer comparison and an early denial path; review spam and duplicate-effect protections.',
        })
      }
    }
  }
  return { events, findings }
}


export interface StaticScriptFinding {
  severity: 'review' | 'warning'
  file?: string
  line: number
  rule: string
  message: string
}

export interface RobloxScriptAudit {
  remoteHandlers: Array<{ name: string; line: number; kind: 'RemoteEvent' | 'RemoteFunction' }>
  datastoreCalls: Array<{ method: string; line: number }>
  findings: StaticScriptFinding[]
}

/** Find returns belonging to the outer handler, excluding nested function bodies. */
function hasHandlerLevelReturn(source: string): boolean {
  const tokens = source.match(/[A-Za-z_][\w]*|[^\s]/g) ?? []
  const blocks: Array<{ kind: 'function' | 'if' | 'loop' | 'do' | 'repeat'; sawDo?: boolean }> = []
  let sawHandlerFunction = false
  for (const token of tokens) {
    if (token === 'function') {
      blocks.push({ kind: 'function' })
      sawHandlerFunction = true
    } else if (token === 'if') {
      blocks.push({ kind: 'if' })
    } else if (token === 'for' || token === 'while') {
      blocks.push({ kind: 'loop' })
    } else if (token === 'do') {
      const loop = blocks[blocks.length - 1]
      if (loop?.kind === 'loop' && !loop.sawDo) loop.sawDo = true
      else blocks.push({ kind: 'do' })
    } else if (token === 'repeat') {
      blocks.push({ kind: 'repeat' })
    } else if (token === 'until') {
      if (blocks[blocks.length - 1]?.kind === 'repeat') blocks.pop()
    } else if (token === 'end') {
      const closed = blocks.pop()
      // Stop at the handler's closing end; later unrelated functions must not
      // accidentally satisfy this handler's response check.
      if (closed?.kind === 'function' && sawHandlerFunction && !blocks.some(block => block.kind === 'function')) return false
    } else if (token === 'return' && sawHandlerFunction && blocks.filter(block => block.kind === 'function').length === 1) {
      return true
    }
  }
  return false
}

/** Heuristic Luau security and reliability review. No scripts are executed. */
export function auditRobloxScripts(source: string, file?: string): RobloxScriptAudit {
  const code = maskLuaStrings(stripLuaComments(source))
  const lines = code.split(/\r?\n/)
  const remoteHandlers: RobloxScriptAudit['remoteHandlers'] = []
  const datastoreCalls: RobloxScriptAudit['datastoreCalls'] = []
  const findings: StaticScriptFinding[] = []
  const handlerPattern = /\b(OnServerEvent|OnServerInvoke)\s*[:=]/g
  const handlerMatches = [...code.matchAll(handlerPattern)].map(match => {
    const offset = match.index ?? 0
    return { match, offset, line: code.slice(0, offset).split(/\r?\n/).length }
  })
  const handlerByLine = new Map<number, typeof handlerMatches>()
  for (const item of handlerMatches) {
    const sameLine = handlerByLine.get(item.line) ?? []
    sameLine.push(item)
    handlerByLine.set(item.line, sameLine)
  }
  const add = (line: number, rule: string, message: string, severity: StaticScriptFinding['severity'] = 'review') =>
    findings.push({ severity, file, line, rule, message })
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    const handlers = handlerByLine.get(index + 1) ?? []
    for (const handler of handlers) {
      const kind = handler.match[1] === 'OnServerInvoke' ? 'RemoteFunction' : 'RemoteEvent'
      const beforeHandler = code.slice(Math.max(0, handler.offset - 160), handler.offset)
      const name = beforeHandler.match(/([A-Za-z_][\w.]*)\s*\.\s*$/)?.[1] ?? 'unnamed remote'
      remoteHandlers.push({ name, line: index + 1, kind })
      // Keep evidence local to this handler: a later remote must not satisfy
      // validation or rate-limit checks for an earlier, unrelated callback.
      const next = handlerMatches.find(item => item.offset > handler.offset)
      const contextEnd = Math.min(code.length, next?.offset ?? code.length)
      const context = extractLuaHandlerContext(code.slice(handler.offset, contextEnd), 0)
      if (kind === 'RemoteFunction' && !hasHandlerLevelReturn(context)) {
        add(index + 1, 'roblox.remote-function.response', 'RemoteFunction handler has no obvious return statement in its bounded source context; verify every execution path returns the response expected by the client. This is a heuristic review hint, not proof of a defect.')
      }
      const hasValidation = /\btypeof\s*\(|\btype\s*\(|math\.clamp|math\.floor|math\.max|math\.min|\bIsA\s*\(|\bGetRankInGroup\s*\(|\bassert\s*\(/i.test(context)
      const sensitive = /\b(?:SetAsync|UpdateAsync|IncrementAsync|FireAllClients|Kick|TakeDamage|AddItem|RemoveItem|Coins|Cash|Money|Currency|Purchase|Reward|Admin|Ban|Teleport)\b/i.test(context)
      if (!hasValidation) add(index + 1, 'roblox.remote.validation', 'Remote server handler has no obvious argument/type/range validation nearby; validate every client-supplied value on the server.')
      if (sensitive) add(index + 1, 'roblox.remote.sensitive', 'Remote handler appears to touch persistence, rewards, moderation, movement, or player state; verify server authority, ownership, permissions, and replay/rate limits.')
      const mutatesSensitiveState =
        /\b(?:SetAsync|UpdateAsync|IncrementAsync|TakeDamage|AddItem|RemoveItem|Purchase|Reward|Ban|Teleport|Kick)\s*\(/i.test(context) ||
        /\b(?:Coins|Cash|Money|Currency)(?:\s*\.\s*[A-Za-z_]\w*)+\s*(?:[+\-*/]?=)/i.test(context)
      const acceptsNumericInput = /\b(?:amount|price|count|quantity|qty|value|cost)\b/i.test(context)
      const hasNumericBounds = /math\.clamp|math\.(min|max)\s*\(|[<>]\s*-?\d|\b-?\d+\s*[<>]/i.test(context)
      if (mutatesSensitiveState && acceptsNumericInput && !hasNumericBounds) {
        add(index + 1, 'roblox.remote.numeric-bounds', 'Sensitive remote logic references a numeric value but has no obvious range bound; reject NaN, negative, fractional, and out-of-policy values before applying rewards or state changes.')
      }
      const handlesClientItem = /\b(?:itemId|itemName|toolName|assetId|productId|weaponName)\b/i.test(context) &&
        /\b(?:Purchase|Reward|AddItem|RemoveItem|GiveTool|Clone|SetAsync|UpdateAsync)\b/i.test(context)
      const checksItemAgainstServerData = /\b(?:FindFirstChild|FindFirstChildOfClass|GetChildren|GetDescendants|IsDescendantOf)\s*\(|\b(?:allowedItems|itemCatalog|shopItems|serverItems|whitelist)\s*\[/i.test(context)
      if (handlesClientItem && !checksItemAgainstServerData) {
        add(index + 1, 'roblox.remote.item-validation', 'Remote handler appears to accept a client-selected item or product for a sensitive action without an obvious server-side catalog/existence check; resolve identifiers against server-owned data and enforce allowed quantities/prices.')
      }
      const handlesTargetOwnership = /\b(?:targetUserId|ownerUserId|userId|targetPlayer|owner|character|tool)\b/i.test(context) &&
        /\b(?:Purchase|Reward|AddItem|RemoveItem|GiveTool|TakeDamage|Teleport|SetAsync|UpdateAsync|Destroy|Parent)\b/i.test(context)
      const ownershipGuard = /\b(?:if|elseif)\b[^\n;]{0,240}(?:GetAttribute\s*\(\s*\)|Owner\.Value|ownerUserId|targetUserId)[^\n;]{0,160}(?:==|~=)[^\n;]{0,100}player\.UserId[^\n;]{0,80}\bthen\b|\b(?:if|elseif)\b[^\n;]{0,240}player\.UserId[^\n;]{0,160}(?:==|~=)[^\n;]{0,100}(?:GetAttribute\s*\(\s*\)|Owner\.Value|ownerUserId|targetUserId)[^\n;]{0,80}\bthen\b|\b(?:if|elseif)\b[^\n;]{0,240}(?:CanAccess|IsOwner)\s*\([^)]*\)[^\n;]{0,80}\bthen\b/i.exec(context)
      const ownershipMutation = /\b(?:Destroy|TakeDamage|AddItem|RemoveItem|GiveTool|Purchase|Reward|Teleport|SetAsync|UpdateAsync)\s*\(|\.\s*Parent\s*=/i.exec(context)
      const checksOwnership = Boolean(ownershipGuard && ownershipMutation && ownershipGuard.index < ownershipMutation.index)
      if (handlesTargetOwnership && !checksOwnership) {
        add(index + 1, 'roblox.remote.ownership', 'Remote handler appears to mutate or target another player-owned object without an obvious server-side ownership/permission check; derive identity from the invoking player and verify ownership on the server.')
      }
      const datastoreWrites = (context.match(/\b(?:SetAsync|UpdateAsync|IncrementAsync|RemoveAsync)\s*\(/gi) ?? []).length
      const writesInsideLoop = /\b(?:for\b[\s\S]{0,500}\bdo|while\b[\s\S]{0,500}\bdo)\s*[\s\S]{0,500}\b(?:SetAsync|UpdateAsync|IncrementAsync|RemoveAsync)\s*\(/i.test(context)
      if (datastoreWrites > 1 || writesInsideLoop) {
        add(index + 1, 'roblox.remote.datastore-abuse', 'Remote handler may perform repeated DataStore writes in one request or a loop; coalesce writes, enforce per-player limits, and respect request budgets.')
      }
      // A marker word or clock call alone is not a rate limiter. Require a
      // per-player keyed state entry, a timer, and a comparison that returns
      // before the handler continues.
      const rateLimitTable = '(?:cooldowns?|rateLimits?|lastRequests?|lastActions?)'
      const rateLimitPlayer = '(?:player|player\\.UserId|player\\.userId)'
      const hasPlayerRateLimitState = new RegExp('\\b' + rateLimitTable + '\\s*\\[\\s*' + rateLimitPlayer + '\\s*\\]', 'i').test(context)
      const hasRateLimitClock = /\b(?:os\.clock|tick|time)\s*\(/i.test(context)
      const hasRateLimitDenial = new RegExp(
        '\\bif\\b[^\\n;]{0,240}\\b' + rateLimitTable + '\\s*\\[\\s*' + rateLimitPlayer +
        '\\s*\\][^\\n;]{0,160}(?:<|<=)[^\\n;]{0,100}\\breturn\\b',
        'i',
      ).test(context)
      const hasRateLimit = hasPlayerRateLimitState && hasRateLimitClock && hasRateLimitDenial
      if (mutatesSensitiveState && !hasRateLimit) {
        add(index + 1, 'roblox.remote.rate-limit', 'Sensitive remote handler has no obvious per-player cooldown or rate-limit marker nearby; review spam, replay, and duplicate-action protections.')
      }
    }
    const ds = line.match(/\b(?:\w*[Ss]tore|DataStoreService|OrderedDataStore)\s*[:.]\s*(SetAsync|UpdateAsync|IncrementAsync|GetAsync|RemoveAsync)\s*\(/)
    if (ds) {
      datastoreCalls.push({ method: ds[1]!, line: index + 1 })
      const context = lines.slice(Math.max(0, index - 8), Math.min(lines.length, index + 5)).join('\n')
      if (!/\bpcall\s*\(/.test(context)) add(index + 1, 'roblox.datastore.pcall', 'DataStore operation has no nearby pcall; handle throttling, transient failures, and request budgets.')
    }
    if (/\bloadstring\s*\(/.test(line)) add(index + 1, 'roblox.loadstring', 'loadstring is present; confirm it is intentionally enabled and never evaluates untrusted or user-controlled source.', 'warning')
    if (/\bHttpService\s*[:.]\s*(?:GetAsync|PostAsync|RequestAsync)\s*\(/.test(line)) add(index + 1, 'roblox.http', 'Outbound HTTP request detected; validate remote data, protect secrets, and handle failures/rate limits.', 'warning')
  }
  return { remoteHandlers, datastoreCalls, findings }
}

export interface FiveMNuiAudit {
  callbacks: Array<{ name: string; line: number; responds: boolean }>
  fetchEndpoints: Array<{ name: string; line: number }>
  findings: StaticScriptFinding[]
}

/** Static NUI callback and browser bridge review. It never contacts a FiveM server. */
function hasDirectLuaFunctionCall(source: string, functionName: string): boolean {
  const code = maskLuaStrings(source)
  const tokens = [...code.matchAll(/\b(function|if|for|while|do|repeat|until|end)\b|\b[A-Za-z_][A-Za-z0-9_]*\s*\(/g)]
  const blocks: Array<{ kind: 'function' | 'if' | 'loop' | 'do' | 'repeat'; sawDo?: boolean }> = []
  for (const token of tokens) {
    const value = token[0]!.trim().match(/^[A-Za-z_][A-Za-z0-9_]*/)![0]
    if (value === functionName && blocks.filter(block => block.kind === 'function').length === 1) return true
    if (value === 'function') blocks.push({ kind: 'function' })
    else if (value === 'if') blocks.push({ kind: 'if' })
    else if (value === 'for' || value === 'while') blocks.push({ kind: 'loop' })
    else if (value === 'do') {
      const top = blocks[blocks.length - 1]
      if (top?.kind === 'loop' && !top.sawDo) top.sawDo = true
      else blocks.push({ kind: 'do' })
    } else if (value === 'repeat') blocks.push({ kind: 'repeat' })
    else if (value === 'until') {
      if (blocks[blocks.length - 1]?.kind === 'repeat') blocks.pop()
    } else if (value === 'end') blocks.pop()
  }
  return false
}

export function auditFiveMNui(source: string, file?: string, manifest = ''): FiveMNuiAudit {
  const code = stripLuaComments(source)
  const lines = code.split(/\r?\n/)
  const callbacks: FiveMNuiAudit['callbacks'] = []
  const fetchEndpoints: FiveMNuiAudit['fetchEndpoints'] = []
  const findings: StaticScriptFinding[] = []
  const add = (line: number, rule: string, message: string, severity: StaticScriptFinding['severity'] = 'review') =>
    findings.push({ severity, file, line, rule, message })
  const lineOffsets: number[] = []
  let sourceOffset = 0
  for (const line of lines) {
    lineOffsets.push(sourceOffset)
    sourceOffset += line.length
    if (code[sourceOffset] === '\r' && code[sourceOffset + 1] === '\n') sourceOffset += 2
    else if (code[sourceOffset] === '\n') sourceOffset += 1
  }
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]!
    const callback = line.match(/\bRegisterNUICallback\s*\(\s*(['"])([^'"]+)\1/i)
    if (callback) {
      const callbackOffset = lineOffsets[index]!
      const context = extractLuaHandlerContext(code, callbackOffset, 45)
      // A cb(...) inside a nested helper function does not answer the NUI request.
      const responds = hasDirectLuaFunctionCall(context, 'cb')
      callbacks.push({ name: callback[2]!, line: index + 1, responds })
      if (!responds) add(index + 1, 'fivem.nui.callback-response', 'NUI callback has no obvious cb(...) response nearby; every callback path should reply to avoid a stalled browser request.')
      if (/RegisterNUICallback\s*\(\s*['"](?:save|admin|delete|grant|purchase|money|inventory)/i.test(line)) add(index + 1, 'fivem.nui.sensitive', 'Sensitive NUI callback name detected; enforce server-side authorization and validate data instead of trusting the browser.')
    }
    for (const match of line.matchAll(/(?:fetch|axios\.(?:post|get))\s*\(\s*[`'"]https?:\/\/\$\{GetParentResourceName\(\)\}\/([^'`"?]+)/g)) {
      fetchEndpoints.push({ name: match[1]!, line: index + 1 })
    }
  }
  const manifestCode = stripLuaComments(manifest)
  if (/ui_page\s+['"][^'"]+['"]/i.test(manifestCode) && !/nui_callback_strict_mode\s+['"]true['"]/i.test(manifestCode)) {
    add(1, 'fivem.nui.strict-mode', 'NUI callback strict mode is not explicitly enabled; consider nui_callback_strict_mode true for Legacy compatibility and defense in depth.')
  }
  const registered = new Set(callbacks.map(item => item.name))
  for (const endpoint of fetchEndpoints) {
    if (callbacks.length && !registered.has(endpoint.name)) {
      add(endpoint.line, 'fivem.nui.unmatched-endpoint', 'Browser bridge calls "' + endpoint.name + '" but no matching RegisterNUICallback was found in the scanned Lua source.')
    }
  }
  return { callbacks, fetchEndpoints, findings }
}


export interface FiveMFrameworkEvidence {
  framework: 'QBCore' | 'Qbox' | 'ESX' | 'ox_core' | 'VORP' | 'RSG' | 'standalone'
  confidence: 'high' | 'medium' | 'low'
  evidence: string[]
}

/** Identify common FiveM/RedM frameworks using live Lua and manifest evidence only. */
export function detectFiveMFrameworks(files: Array<{ path: string; source?: string }>): FiveMFrameworkEvidence[] {
  type Framework = Exclude<FiveMFrameworkEvidence['framework'], 'standalone'>
  const definitions: Array<{
    framework: Framework
    dependency: string
    api: RegExp[]
    markers: RegExp[]
    path: RegExp
  }> = [
    { framework: 'Qbox', dependency: 'qbx_core',
      api: [/\bqbx_core\s*:\s*(?:GetCoreObject|GetPlayer|GetPlayerData)\b/i, /\bQBX\.(?:GetPlayer|GetPlayerData|PlayerData)\b/i],
      markers: [/\bqbx_core\b/i, /\bqbox\b/i], path: /(?:^|[/\\])(?:qbx_core|qbox)(?:[/\\]|$)/i },
    { framework: 'QBCore', dependency: 'qb-core',
      api: [/\bQBCore\.(?:Functions|Shared|Config)\b/, /\bQBCore\s*=\s*[^\n]*\bGetCoreObject\b/i],
      markers: [/\bQBCore\b/, /\bqb-core\b/i], path: /(?:^|[/\\])qb-core(?:[/\\]|$)/i },
    { framework: 'ESX', dependency: 'es_extended',
      api: [/\bESX\.(?:GetPlayerFromId|RegisterServerCallback|GetConfig)\b/i],
      markers: [/\bes_extended\b/i, /\bESX\b/], path: /(?:^|[/\\])es_extended(?:[/\\]|$)/i },
    { framework: 'ox_core', dependency: 'ox_core',
      api: [/\box_core\s*:\s*GetPlayer\b/i, /\bOx\.(?:GetPlayer|GetGroup|GetCharacter)\b/],
      markers: [/\box_core\b/i], path: /(?:^|[/\\])ox_core(?:[/\\]|$)/i },
    { framework: 'VORP', dependency: 'vorp_core',
      api: [/\bVORPcore\.(?:getUser|getUserByCharId)\b/i],
      markers: [/\bvorp_core\b/i, /\bVORPcore\b/i, /\bvorp_inventory\b/i],
      path: /(?:^|[/\\])(?:vorp_core|vorp_inventory)(?:[/\\]|$)/i },
    { framework: 'RSG', dependency: 'rsg-core',
      api: [/\bRSGCore\.(?:Functions|Shared)\b/],
      markers: [/\brsg-core\b/i, /\bRSGCore\b/, /\brsg_inventory\b/i],
      path: /(?:^|[/\\])(?:rsg-core|rsg_inventory)(?:[/\\]|$)/i },
  ]
  const results: FiveMFrameworkEvidence[] = []
  const eligible = files.filter(file => /(?:\.lua|fxmanifest\.lua)$/i.test(file.path))
  for (const definition of definitions) {
    const strongEvidence = new Set<string>()
    const markerEvidence = new Set<string>()
    const pathEvidence = new Set<string>()
    const dependencyPattern = new RegExp(
      String.raw`(?:^|\n)\s*dependency\s+['"]${definition.dependency}['"]|\bdependencies\s*\{[^}]*['"]${definition.dependency}['"]`,
      'i',
    )
    for (const file of files) if (definition.path.test(file.path)) pathEvidence.add(file.path)
    for (const file of eligible) {
      const uncommented = stripLuaComments(file.source ?? '')
      const isManifest = /(?:^|[/\\])fxmanifest\.lua$/i.test(file.path)
      const code = maskLuaStrings(uncommented)
      const strongMatch = definition.api.some(pattern => pattern.test(code)) ||
        (isManifest && dependencyPattern.test(uncommented))
      if (strongMatch) strongEvidence.add(file.path)
      else if (definition.markers.some(pattern => pattern.test(code))) markerEvidence.add(file.path)
    }
    const evidence = [...new Set([...strongEvidence, ...markerEvidence, ...pathEvidence])].slice(0, 12)
    if (evidence.length) {
      const confidence: FiveMFrameworkEvidence['confidence'] =
        strongEvidence.size >= 2 ? 'high'
          : strongEvidence.size >= 1 || markerEvidence.size >= 2 ? 'medium'
            : 'low'
      results.push({ framework: definition.framework, confidence, evidence })
    }
  }
  if (!results.length && eligible.some(file => /(?:^|[/\\])fxmanifest\.lua$/i.test(file.path))) {
    results.push({ framework: 'standalone', confidence: 'low', evidence: ['fxmanifest.lua present; no recognized framework markers found'] })
  }
  return results.sort((a, b) => (b.confidence === 'high' ? 2 : b.confidence === 'medium' ? 1 : 0) -
    (a.confidence === 'high' ? 2 : a.confidence === 'medium' ? 1 : 0) || a.framework.localeCompare(b.framework))
}
