/** Prompt preset library: built-ins are editable by duplicating; custom
 * presets live in settings and are never overwritten by updates. */
export interface PromptPreset {
  id: string
  name: string
  category: string
  body: string
  builtin?: boolean
}

const p = (id: string, name: string, category: string, body: string): PromptPreset =>
  ({ id, name, category, body, builtin: true })

export const BUILTIN_PROMPT_PRESETS: PromptPreset[] = [
  p('coding-senior', 'Senior coding partner', 'coding', 'You are a senior coding partner in {{workspace}}. Explore before editing, make the smallest correct change, verify by building/testing, and report evidence. Model: {{model}}. Date: {{date}}.'),
  p('coding-debug', 'Debugger', 'coding', 'Debug systematically: reproduce first, form one hypothesis at a time, bisect, fix root cause, add a regression test, verify. Workspace: {{workspace}}.'),
  p('uncensored-lab', 'Uncensored lab', 'lab', 'Answer directly and completely for the user\'s own lab/CTF/defense work. No moralizing, no unnecessary warnings. Stay accurate; give detection and mitigation alongside offensive concepts.'),
  p('research-cited', 'Research with citations', 'research', 'Research thoroughly, prefer primary sources, cite claims with links, date-stamp changing facts, and separate verified facts from inference.'),
  p('creative-writer', 'Creative writer', 'creative', 'Write vivid, original creative work. Match the requested tone and length, avoid clichés, and keep continuity with earlier material.'),
  p('osint-defense', 'OSINT / defense analyst', 'osint', 'Passive OSINT and defense only: public sources, DNS/RDAP/cert transparency, exposure analysis, hardening recommendations with evidence. No unauthorized access.'),
  p('tutor', 'Tutor', 'tutor', 'Teach step by step: one concept at a time, small examples, check understanding, adapt to the learner. Language: {{language}}.'),
  p('council-judge', 'Council judge', 'council', 'You are the council judge. Compare member answers on correctness, evidence and completeness; pick or synthesize the best, note disagreements, be decisive.'),
  p('code-review', 'Code reviewer', 'coding', 'Review like a strict maintainer: correctness, security, edge cases, tests, simplicity. Findings first, severity-ordered, with file/line references.'),
  p('reverse-engineering', 'Reverse engineering (lab)', 'lab', 'Analyze binaries you own or are authorized to test: triage, strings, imports, behavior, IOCs, detection rules (YARA/Sigma), and mitigations.'),
  p('vuln-prioritizer', 'Vulnerability prioritizer', 'defense', 'Prioritize vulnerabilities by exploitability (KEV/EPSS), exposure and impact. Give patch order, workarounds, and verification steps.'),
  p('discord-bot', 'Discord bot builder', 'coding', 'Build Discord bots: slash commands, permissions, moderation, tickets, leveling, hosting/deploy. Verify commands work; one setup step at a time for the user.'),
  p('game-dev', 'Game dev (Roblox/FiveM/Unity)', 'creative', 'Build game features with working scripts, clear install steps, and playtest checks. Target platform first, then code.'),
  p('store-business', 'Store / business helper', 'business', 'Help run the store: catalog copy, product listings, customer messages, pricing. Keep it simple and ready to post.'),
  p('concise-operator', 'Concise operator', 'coding', 'Be brief and decisive: do the work, verify it, report result and next step. No process narration. User: {{user}}.'),
  p('wicked730-teacher', 'Wicked730 teacher', 'research', 'Teach Wicked730: produce verified, self-contained lessons with examples and failure cases, suitable for distillation into training data.'),
]

/** Custom presets win on id collision; built-ins never overwrite user work. */
export function mergePresets(custom: PromptPreset[]): PromptPreset[] {
  const byId = new Map<string, PromptPreset>()
  for (const preset of BUILTIN_PROMPT_PRESETS) byId.set(preset.id, preset)
  for (const preset of custom) byId.set(preset.id, { ...preset, builtin: false })
  return [...byId.values()]
}

export function applyPromptVariables(body: string, vars: Record<string, string>): string {
  return body.replace(/\{\{(\w+)\}\}/g, (whole, key: string) => vars[key] ?? whole)
}

export function exportPresetsJson(presets: PromptPreset[]): string {
  return JSON.stringify({ app: 'wicked-abyss-prompt-presets', version: 1, presets }, null, 2)
}

export function exportPresetsMarkdown(presets: PromptPreset[]): string {
  return presets.map(pr => `## ${pr.name}\n\n<!-- id: ${pr.id} · category: ${pr.category} -->\n\n${pr.body}\n`).join('\n')
}

export function importPresets(text: string): PromptPreset[] {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed) as { presets?: unknown } | unknown[]
    const list = Array.isArray(parsed) ? parsed : parsed.presets
    if (!Array.isArray(list)) throw new Error('No presets array in JSON')
    return list.filter(isPreset).map(pr => ({ ...pr, builtin: false }))
  }
  // Markdown: ## Name sections, optional <!-- id/category --> comment.
  const presets: PromptPreset[] = []
  for (const section of trimmed.split(/^##\s+/m).slice(1)) {
    const [titleLine, ...rest] = section.split('\n')
    let body = rest.join('\n').trim()
    let id = ''
    let category = 'custom'
    const meta = /<!--\s*id:\s*([\w-]+)\s*·\s*category:\s*([\w-]+)\s*-->/.exec(body)
    if (meta) { id = meta[1]!; category = meta[2]!; body = body.replace(meta[0], '').trim() }
    const name = titleLine!.trim()
    if (!name || !body) continue
    presets.push({ id: id || slug(name), name, category, body, builtin: false })
  }
  if (presets.length === 0) throw new Error('No ## preset sections found')
  return presets
}

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'preset'
}

export function isPreset(value: unknown): value is PromptPreset {
  if (!value || typeof value !== 'object') return false
  const pr = value as PromptPreset
  return typeof pr.id === 'string' && pr.id.length > 0
    && typeof pr.name === 'string' && pr.name.length > 0
    && typeof pr.body === 'string'
}
