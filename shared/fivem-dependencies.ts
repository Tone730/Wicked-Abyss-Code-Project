import { stripLuaComments } from './game-project'

export interface FiveMResourceInput {
  path: string
  manifest: string
}

export interface FiveMResourceNode {
  name: string
  path: string
  provides: string[]
  dependencies: string[]
}

export interface FiveMResourceGraph {
  resources: FiveMResourceNode[]
  edges: Array<{ from: string; to: string; dependency: string }>
  missingDependencies: Array<{ resource: string; dependency: string }>
  ambiguousDependencies: Array<{ resource: string; dependency: string; candidates: string[] }>
  duplicateNames: string[]
  cycles: string[][]
  capped: boolean
}

const resourceName = (value: string) => value.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? value

/**
 * Hide Lua long-bracket strings while preserving offsets and line breaks.
 * Short quoted strings remain intact because manifest directives use them
 * for their literal dependency and provider names.
 */
type ManifestToken = { kind: 'identifier' | 'string' | 'symbol'; value: string }

/** Tokenize the small Lua manifest grammar needed for dependency declarations. */
function tokenizeManifest(source: string): ManifestToken[] {
  const tokens: ManifestToken[] = []
  for (let index = 0; index < source.length;) {
    const char = source[index]!
    if (/\\s/.test(char)) { index++; continue }
    if (char === "'" || char === '"') {
      const quote = char
      let value = ''
      index++
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\\\' && index + 1 < source.length) {
          value += source[index + 1]!
          index += 2
        } else {
          value += source[index]!
          index++
        }
      }
      if (source[index] === quote) index++
      tokens.push({ kind: 'string', value })
      continue
    }
    if (/[A-Za-z_]/.test(char)) {
      const start = index++
      while (index < source.length && /[A-Za-z0-9_]/.test(source[index]!)) index++
      tokens.push({ kind: 'identifier', value: source.slice(start, index) })
      continue
    }
    tokens.push({ kind: 'symbol', value: char })
    index++
  }
  return tokens
}

function maskLuaLongBracketStrings(source: string): string {
  const chars = source.split('')
  let quote: "'" | '"' | null = null
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!
    if (quote) {
      if (char === '\\') i++
      else if (char === quote) quote = null
      continue
    }
    if (char === "'" || char === '"') {
      quote = char
      continue
    }
    if (char !== '[') continue
    const opener = source.slice(i).match(/^\[(=*)\[/)
    if (!opener) continue
    const closing = ']' + opener[1] + ']'
    const contentStart = i + opener[0].length
    const closeAt = source.indexOf(closing, contentStart)
    const end = closeAt < 0 ? source.length : closeAt + closing.length
    for (let offset = i; offset < end; offset++) {
      if (chars[offset] !== '\n' && chars[offset] !== '\r') chars[offset] = ' '
    }
    i = end - 1
  }
  return chars.join('')
}

/** Build a static dependency graph from a bounded set of local fxmanifest files. */
export function analyzeFiveMResourceGraph(
  inputs: FiveMResourceInput[],
  maxResources = 500,
): FiveMResourceGraph {
  const capped = inputs.length > maxResources
  const selected = inputs.slice(0, Math.max(0, maxResources))
  const resources: FiveMResourceNode[] = selected.map(input => {
    const code = maskLuaLongBracketStrings(stripLuaComments(input.manifest))
    const dependencies = new Set<string>()
    const provides = new Set<string>()
    const tokens = tokenizeManifest(code)
    for (let index = 0; index < tokens.length; index++) {
      const token = tokens[index]!
      if (token.kind !== 'identifier') continue
      const target = token.value.toLowerCase()
      if (target !== 'dependency' && target !== 'dependencies' && target !== 'provide') continue
      let valueIndex = index + 1
      if (tokens[valueIndex]?.value === '(') valueIndex++
      if (target === 'dependencies') {
        if (tokens[valueIndex]?.value !== '{') continue
        for (valueIndex++; valueIndex < tokens.length && tokens[valueIndex]?.value !== '}'; valueIndex++) {
          const item = tokens[valueIndex]!
          if (item.kind === 'string' && item.value.length > 0) dependencies.add(item.value)
        }
        continue
      }
      const value = tokens[valueIndex]
      if (value?.kind !== 'string' || value.value.length === 0) continue
      if (target === 'dependency') dependencies.add(value.value)
      else provides.add(value.value)
    }
    return {
      name: resourceName(input.path),
      path: input.path.replace(/\\/g, '/'),
      provides: [...provides].sort(),
      dependencies: [...dependencies].sort(),
    }
  }).sort((a, b) => a.path.localeCompare(b.path))

  const byName = new Map<string, FiveMResourceNode[]>()
  const providers = new Map<string, Map<string, FiveMResourceNode>>()
  const register = (key: string, resource: FiveMResourceNode) => {
    const candidates = providers.get(key) ?? new Map<string, FiveMResourceNode>()
    candidates.set(resource.path, resource)
    providers.set(key, candidates)
  }
  for (const resource of resources) {
    const matches = byName.get(resource.name) ?? []
    matches.push(resource)
    byName.set(resource.name, matches)
    register(resource.name, resource)
    for (const alias of resource.provides) register(alias, resource)
  }
  const duplicateNames = [...byName.entries()].filter(([, matches]) => matches.length > 1).map(([name]) => name).sort()
  const edges: FiveMResourceGraph['edges'] = []
  const missingDependencies: FiveMResourceGraph['missingDependencies'] = []
  const ambiguousDependencies: FiveMResourceGraph['ambiguousDependencies'] = []
  const internalEdges: Array<{ from: string; to: string }> = []
  for (const resource of resources) {
    for (const dependency of resource.dependencies) {
      const candidates = [...(providers.get(dependency)?.values() ?? [])]
      if (!candidates.length) missingDependencies.push({ resource: resource.name, dependency })
      else if (candidates.length > 1) ambiguousDependencies.push({ resource: resource.name, dependency, candidates: candidates.map(candidate => candidate.path).sort() })
      else {
        const target = candidates[0]!
        edges.push({ from: resource.name, to: target.name, dependency })
        internalEdges.push({ from: resource.path, to: target.path })
      }
    }
  }
  const adjacency = new Map<string, string[]>()
  const byPath = new Map(resources.map(resource => [resource.path, resource]))
  for (const resource of resources) adjacency.set(resource.path, [])
  for (const edge of internalEdges) adjacency.get(edge.from)?.push(edge.to)
  const state = new Map<string, 0 | 1 | 2>()
  const stack: string[] = []
  const cycles: string[][] = []
  const cycleKeys = new Set<string>()
  const visit = (key: string) => {
    state.set(key, 1)
    stack.push(key)
    for (const next of adjacency.get(key) ?? []) {
      if (state.get(next) === 1) {
        const start = stack.lastIndexOf(next)
        const cycle = [...stack.slice(start), next]
        const body = cycle.slice(0, -1)
        const rotations = body.map((_, i) => [...body.slice(i), ...body.slice(0, i)].join(' -> '))
        const canonical = rotations.sort()[0]!
        if (!cycleKeys.has(canonical)) {
          cycleKeys.add(canonical)
          cycles.push(cycle.map(item => byPath.get(item)?.name ?? item))
        }
      } else if (!state.has(next)) visit(next)
    }
    stack.pop()
    state.set(key, 2)
  }
  for (const key of [...adjacency.keys()].sort()) if (!state.has(key)) visit(key)

  return {
    resources,
    edges: edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.dependency.localeCompare(b.dependency)),
    missingDependencies: missingDependencies.sort((a, b) => a.resource.localeCompare(b.resource) || a.dependency.localeCompare(b.dependency)),
    ambiguousDependencies: ambiguousDependencies.sort((a, b) => a.resource.localeCompare(b.resource) || a.dependency.localeCompare(b.dependency)),
    duplicateNames,
    cycles,
    capped,
  }
}
