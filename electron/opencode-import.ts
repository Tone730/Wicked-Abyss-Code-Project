import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { mergePresets, slug, type PromptPreset } from '../shared/prompt-presets'

/**
 * OpenCode integration: detect + import John's existing OpenCode setup
 * (agents incl. custom prompts, commands, skills, MCP, providers, themes,
 * keybinds, permissions) without ever overwriting existing Wicked Abyss
 * prompts. Round-trip export back to OpenCode format.
 */

export interface OpenCodeImport {
  sources: string[]
  presets: PromptPreset[]
  assignments: Record<string, string>
  mcpServers: { name: string; type: string; command?: string; url?: string; enabled: boolean }[]
  providers: string[]
  models: string[]
  theme: string
  keybinds: Record<string, string>
  permissions: Record<string, unknown>
  skills: { name: string; path: string }[]
  notes: string[]
}

export function openCodeCandidateDirs(home = os.homedir(), workspace?: string): string[] {
  const dirs = [
    path.join(home, '.config', 'opencode'),
    path.join(home, 'AppData', 'Roaming', 'opencode'),
    path.join(home, '.opencode'),
  ]
  if (workspace) dirs.push(path.join(workspace, '.opencode'), workspace)
  return dirs
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    const text = fs.readFileSync(file, 'utf8')
      .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    return JSON.parse(text) as Record<string, unknown>
  } catch { return null }
}

function frontmatter(text: string): { meta: Record<string, string>; body: string } {
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(text)
  if (!match) return { meta: {}, body: text }
  const meta: Record<string, string> = {}
  for (const line of match[1]!.split('\n')) {
    const kv = /^([\w-]+):\s*(.*)$/.exec(line.trim())
    if (kv) meta[kv[1]!] = kv[2]!.replace(/^["']|["']$/g, '')
  }
  return { meta, body: text.slice(match[0].length) }
}

export function parseOpenCodeDir(dir: string, out: OpenCodeImport): void {
  const configFile = ['opencode.json', 'opencode.jsonc', 'config.json']
    .map(f => path.join(dir, f)).find(f => fs.existsSync(f))
  const config = configFile ? readJson(configFile) : null
  if (config) {
    out.sources.push(configFile!)
    const agent = (config.agent ?? {}) as Record<string, Record<string, unknown>>
    for (const [name, def] of Object.entries(agent)) {
      if (typeof def.prompt === 'string' && def.prompt.trim()) {
        out.presets.push({ id: `opencode-${slug(name)}`, name: `OpenCode: ${name}`, category: 'opencode-agent', body: def.prompt })
        if (typeof def.model === 'string') out.assignments[def.model] = `opencode-${slug(name)}`
      }
    }
    const command = (config.command ?? {}) as Record<string, Record<string, unknown>>
    for (const [name, def] of Object.entries(command)) {
      if (typeof def.template === 'string' && def.template.trim()) {
        out.presets.push({ id: `opencode-cmd-${slug(name)}`, name: `OpenCode /${name}`, category: 'opencode-command', body: def.template })
      }
    }
    const mcp = (config.mcp ?? {}) as Record<string, Record<string, unknown>>
    for (const [name, def] of Object.entries(mcp)) {
      out.mcpServers.push({
        name, type: String(def.type ?? 'local'),
        command: Array.isArray(def.command) ? def.command.join(' ') : typeof def.command === 'string' ? def.command : undefined,
        url: typeof def.url === 'string' ? def.url : undefined,
        enabled: def.enabled !== false,
      })
    }
    const provider = (config.provider ?? {}) as Record<string, Record<string, unknown>>
    for (const [id, def] of Object.entries(provider)) {
      out.providers.push(id)
      const models = (def.models ?? {}) as Record<string, unknown>
      for (const model of Object.keys(models)) out.models.push(`${id}/${model}`)
    }
    if (typeof config.model === 'string') out.models.push(config.model)
    if (typeof config.theme === 'string') out.theme = config.theme
    if (config.keybinds && typeof config.keybinds === 'object') {
      for (const [k, v] of Object.entries(config.keybinds as Record<string, unknown>)) {
        if (typeof v === 'string') out.keybinds[k] = v
      }
    }
    if (config.permission && typeof config.permission === 'object') {
      out.permissions = { ...out.permissions, ...(config.permission as Record<string, unknown>) }
    }
    const instructions = config.instructions
    if (Array.isArray(instructions)) {
      for (const file of instructions) {
        if (typeof file !== 'string') continue
        const full = path.isAbsolute(file) ? file : path.join(dir, file)
        if (fs.existsSync(full)) {
          out.presets.push({ id: `opencode-instructions-${slug(path.basename(file))}`, name: `OpenCode instructions: ${path.basename(file)}`, category: 'opencode-agent', body: fs.readFileSync(full, 'utf8') })
        }
      }
    }
  }
  // Markdown agents/commands/skills: agent/*.md, command/*.md, skills/**/SKILL.md
  const scanMd = (sub: string, category: string, prefix: string) => {
    const folder = path.join(dir, sub)
    if (!fs.existsSync(folder)) return
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue
      const { meta, body } = frontmatter(fs.readFileSync(path.join(folder, entry.name), 'utf8'))
      if (!body.trim()) continue
      const name = meta.name || entry.name.replace(/\.md$/, '')
      out.presets.push({ id: `${prefix}-${slug(name)}`, name: `OpenCode: ${name}`, category, body: body.trim() })
      if (meta.model) out.assignments[meta.model] = `${prefix}-${slug(name)}`
      out.sources.push(path.join(folder, entry.name))
    }
  }
  scanMd('agent', 'opencode-agent', 'opencode')
  scanMd('agents', 'opencode-agent', 'opencode')
  scanMd('command', 'opencode-command', 'opencode-cmd')
  scanMd('commands', 'opencode-command', 'opencode-cmd')
  const skillsDir = path.join(dir, 'skills')
  if (fs.existsSync(skillsDir)) {
    const walk = (d: string, depth: number) => {
      if (depth > 3) return
      for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, entry.name)
        if (entry.isDirectory()) walk(full, depth + 1)
        else if (entry.name === 'SKILL.md') out.skills.push({ name: path.basename(d), path: full })
      }
    }
    walk(skillsDir, 0)
  }
}

export function detectOpenCode(workspace?: string, home?: string): OpenCodeImport {
  const out: OpenCodeImport = {
    sources: [], presets: [], assignments: {}, mcpServers: [], providers: [],
    models: [], theme: '', keybinds: {}, permissions: {}, skills: [], notes: [],
  }
  for (const dir of openCodeCandidateDirs(home, workspace)) {
    if (fs.existsSync(dir)) parseOpenCodeDir(dir, out)
  }
  out.providers = [...new Set(out.providers)]
  out.models = [...new Set(out.models)]
  if (out.sources.length === 0) out.notes.push('No OpenCode config found in ~/.config/opencode, AppData/opencode, ~/.opencode, or workspace .opencode/opencode.json')
  return out
}

/** Merge imported presets without overwriting: conflicts get a new id. */
export function planPresetImport(existing: PromptPreset[], imported: PromptPreset[]): { added: PromptPreset[]; skipped: string[] } {
  const byId = new Map(mergePresets(existing).map(p => [p.id, p]))
  const added: PromptPreset[] = []
  const skipped: string[] = []
  for (const preset of imported) {
    const current = byId.get(preset.id)
    if (current && current.body === preset.body) { skipped.push(preset.id); continue }
    let id = preset.id
    let n = 2
    while (byId.has(id)) id = `${preset.id}-imported-${n++}`
    const entry = { ...preset, id, builtin: false }
    added.push(entry)
    byId.set(id, entry)
  }
  return { added, skipped }
}

/** Round-trip export: presets back to OpenCode agent/command config + markdown. */
export function exportToOpenCode(presets: PromptPreset[]): { config: Record<string, unknown>; files: Record<string, string> } {
  const agent: Record<string, unknown> = {}
  const command: Record<string, unknown> = {}
  const files: Record<string, string> = {}
  for (const preset of presets) {
    const key = slug(preset.name.replace(/^OpenCode:?\s*\/?/, ''))
    if (preset.category === 'opencode-command') {
      command[key] = { template: preset.body, description: preset.name }
      files[`command/${key}.md`] = `---\ndescription: ${preset.name}\n---\n${preset.body}\n`
    } else {
      agent[key] = { prompt: preset.body, mode: 'primary', description: preset.name }
      files[`agent/${key}.md`] = `---\ndescription: ${preset.name}\nmode: primary\n---\n${preset.body}\n`
    }
  }
  return { config: { $schema: 'https://opencode.ai/config.json', agent, command }, files }
}
