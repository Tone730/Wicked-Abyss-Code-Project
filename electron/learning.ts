import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Tool } from './tools'
import { userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'
import { streamMessage } from './deepseek'
import { getApiKey } from './settings'
import * as chats from './chats'

/**
 * Self-improving learning system (local-first).
 * Layered memory: episodic, semantic, procedural, project.
 * Auto-extraction with confidence + source, dedupe/consolidation,
 * skill acquisition, reflection, retrieval with source tracing.
 * Wicked730 hooks: learning events can be exported (toggleable) so the
 * Wicked730 pipeline learns from chats/tool results/feedback.
 */

export type MemoryLayer = 'episodic' | 'semantic' | 'procedural' | 'project'

export interface MemoryItem {
  id: string
  layer: MemoryLayer
  text: string
  confidence: number
  source: string
  project: string
  createdAt: number
  updatedAt: number
  uses: number
  archived: boolean
}

export interface SkillItem {
  id: string
  name: string
  description: string
  instructions: string
  uses: number
  rating: number
  createdAt: number
}

export interface LearningState {
  memories: MemoryItem[]
  skills: SkillItem[]
  reflections: { id: string; at: number; text: string }[]
  audit: { at: number; action: string }[]
  stats: { tasks: number; successes: number; consolidated: number }
}

const EMPTY: LearningState = {
  memories: [], skills: [], reflections: [], audit: [],
  stats: { tasks: 0, successes: 0, consolidated: 0 },
}

function stateFile() { return userPath('learning.json') }

export function loadLearning(): LearningState {
  try {
    return { ...EMPTY, ...(JSON.parse(fs.readFileSync(stateFile(), 'utf8')) as LearningState) }
  } catch {
    return structuredClone(EMPTY)
  }
}

export function saveLearning(state: LearningState): LearningState {
  writeFileAtomic(stateFile(), JSON.stringify(state, null, 2))
  return state
}

const SENSITIVE = /(password|api[_-]?key|secret|token|ssn|credit card|private key)/i

export function addMemory(input: {
  layer: MemoryLayer; text: string; confidence?: number; source?: string; project?: string
}): { ok: boolean; reason?: string; item?: MemoryItem } {
  const settings = getSettings()
  if (!settings.learningEnabled) return { ok: false, reason: 'Learning is off.' }
  if (SENSITIVE.test(input.text)) return { ok: false, reason: 'Sensitive-looking content excluded.' }
  const state = loadLearning()
  const normalized = input.text.trim().toLowerCase()
  const existing = state.memories.find(m => m.text.trim().toLowerCase() === normalized && !m.archived)
  if (existing) {
    existing.confidence = Math.min(1, existing.confidence + 0.1)
    existing.updatedAt = Date.now()
    saveLearning(state)
    return { ok: true, item: existing, reason: 'Reinforced existing memory (dedupe).' }
  }
  const item: MemoryItem = {
    id: randomUUID(),
    layer: input.layer,
    text: input.text.trim().slice(0, 2000),
    confidence: input.confidence ?? 0.7,
    source: input.source ?? 'manual',
    project: input.project ?? '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    uses: 0,
    archived: false,
  }
  if (settings.learningApprovalRequired && item.confidence < 0.9) {
    item.archived = true
    item.source += ' (pending approval)'
  }
  state.memories.push(item)
  state.audit.push({ at: Date.now(), action: `memory added [${item.layer}] ${item.text.slice(0, 80)}` })
  saveLearning(state)
  exportLearningEvent('memory', item)
  return { ok: true, item }
}

export function searchMemories(query: string, limit = 12): MemoryItem[] {
  const state = loadLearning()
  const terms = query.toLowerCase().split(/\W+/).filter(t => t.length > 2)
  const scored = state.memories
    .filter(m => !m.archived)
    .map(memory => {
      const text = memory.text.toLowerCase()
      const hits = terms.filter(term => text.includes(term)).length
      return { memory, score: hits * memory.confidence + memory.uses * 0.01 }
    })
    .filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
  for (const row of scored) row.memory.uses += 1
  if (scored.length) saveLearning(state)
  return scored.map(row => row.memory)
}

export function consolidate(): string {
  const state = loadLearning()
  const seen = new Map<string, MemoryItem>()
  let merged = 0
  for (const memory of state.memories) {
    const key = memory.text.trim().toLowerCase().slice(0, 120)
    const existing = seen.get(key)
    if (existing && !memory.archived) {
      existing.confidence = Math.min(1, Math.max(existing.confidence, memory.confidence) + 0.05)
      memory.archived = true
      merged += 1
    } else if (!memory.archived) {
      seen.set(key, memory)
    }
  }
  const staleBefore = Date.now() - 180 * 86_400_000
  let archived = 0
  for (const memory of state.memories) {
    if (!memory.archived && memory.updatedAt < staleBefore && memory.uses === 0 && memory.confidence < 0.5) {
      memory.archived = true
      archived += 1
    }
  }
  state.stats.consolidated += merged + archived
  state.audit.push({ at: Date.now(), action: `consolidation merged=${merged} archived=${archived}` })
  saveLearning(state)
  return `Consolidated: ${merged} duplicates merged, ${archived} stale memories archived. Active: ${state.memories.filter(m => !m.archived).length}.`
}

export async function extractFromChat(chatId: string): Promise<string> {
  const chat = chats.load(chatId)
  if (!chat) return 'Chat not found.'
  const transcript = chat.messages.slice(-30).map(message => {
    const text = message.content
      .filter(b => b.type === 'text')
      .map(b => (b as { text: string }).text)
      .join(' ')
    return `${message.role}: ${text.slice(0, 800)}`
  }).join('\n').slice(0, 16000)
  const result = await streamMessage(getApiKey() ?? '', {
    model: getSettings().model,
    system: 'Extract durable memories as JSON array only: [{"layer":"episodic|semantic|procedural|project","text":"...","confidence":0.0-1.0}]. Only facts/preferences/decisions/workflows worth keeping. No secrets.',
    messages: [{ role: 'user', content: [{ type: 'text', text: transcript }] }],
    effort: getSettings().effort, maxTokens: 2000,
  }, AbortSignal.timeout(120_000))
  const text = result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('')
  const match = text.match(/\[[\s\S]*\]/)
  if (!match) return 'Model returned no extractable memories.'
  const items = JSON.parse(match[0]) as { layer: MemoryLayer; text: string; confidence?: number }[]
  let added = 0
  for (const item of items.slice(0, 20)) {
    const res = addMemory({
      layer: item.layer, text: item.text, confidence: item.confidence,
      source: `chat:${chat.title || chatId}`, project: chat.workspace,
    })
    if (res.ok) added += 1
  }
  return `Extracted ${added} memories from "${chat.title}".`
}

export function projectProfile(workspace: string): string {
  const lines: string[] = []
  const pkgPath = path.join(workspace, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        name?: string; dependencies?: Record<string, string>; scripts?: Record<string, string>
      }
      lines.push(`Project: ${pkg.name ?? path.basename(workspace)}`)
      lines.push(`Stack: ${Object.keys(pkg.dependencies ?? {}).slice(0, 20).join(', ')}`)
      lines.push(`Scripts: ${Object.keys(pkg.scripts ?? {}).join(', ')}`)
    } catch { /* ignore */ }
  }
  const extCounts = new Map<string, number>()
  const walk = (dir: string, depth: number) => {
    if (depth > 3) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else {
        const ext = path.extname(entry.name)
        if (ext) extCounts.set(ext, (extCounts.get(ext) ?? 0) + 1)
      }
    }
  }
  walk(workspace, 0)
  lines.push(`File types: ${[...extCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([e, n]) => `${e}×${n}`).join(', ')}`)
  const memories = searchMemories(path.basename(workspace), 8)
  if (memories.length) {
    lines.push(`Project memories:\n${memories.map(m => `- [${m.layer}] ${m.text} (source: ${m.source})`).join('\n')}`)
  }
  return lines.join('\n')
}

/** Wicked730 learning hook: append events for the Wicked730 pipeline. */
export function exportLearningEvent(kind: string, payload: unknown): void {
  const settings = getSettings()
  if (!settings.wicked730LearningEnabled) return
  try {
    const dir = settings.wicked730DataDir || userPath('wicked730-learning')
    fs.mkdirSync(dir, { recursive: true })
    fs.appendFileSync(
      path.join(dir, 'events.jsonl'),
      `${JSON.stringify({ at: new Date().toISOString(), kind, payload })}\n`,
    )
  } catch { /* never break the app for learning export */ }
}

export function growthMetrics(): string {
  const state = loadLearning()
  const active = state.memories.filter(m => !m.archived)
  const byLayer = (layer: MemoryLayer) => active.filter(m => m.layer === layer).length
  return [
    `Memories: ${active.length} active (episodic ${byLayer('episodic')}, semantic ${byLayer('semantic')}, procedural ${byLayer('procedural')}, project ${byLayer('project')})`,
    `Skills learned: ${state.skills.length}`,
    `Reflections: ${state.reflections.length}`,
    `Consolidated/archived: ${state.stats.consolidated}`,
    `Task success: ${state.stats.tasks ? `${Math.round((state.stats.successes / state.stats.tasks) * 100)}% (${state.stats.successes}/${state.stats.tasks})` : 'no data yet'}`,
  ].join('\n')
}

const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

export const LEARNING_TOOLS: Tool[] = [
  {
    schema: {
      name: 'memory_search',
      description: 'Search layered long-term memory (episodic/semantic/procedural/project) with source tracing.',
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
    kind: 'read', paths: () => [],
    run: async input => {
      const rows = searchMemories(str(input, 'query'))
      return {
        text: rows.length
          ? rows.map(m => `[${m.layer}] ${m.text} (confidence ${m.confidence.toFixed(2)}, source: ${m.source})`).join('\n')
          : 'No memories matched.',
      }
    },
  },
  {
    schema: {
      name: 'memory_add',
      description: 'Save a durable memory (fact/preference/decision/workflow) to the learning system.',
      input_schema: {
        type: 'object',
        properties: {
          layer: { type: 'string', enum: ['episodic', 'semantic', 'procedural', 'project'] },
          text: { type: 'string' },
        },
        required: ['layer', 'text'],
      },
    },
    kind: 'write', paths: () => [],
    run: async input => {
      const res = addMemory({
        layer: str(input, 'layer') as MemoryLayer,
        text: str(input, 'text'), source: 'agent',
      })
      return { text: res.ok ? `Saved (${res.reason ?? 'new'}).` : `Not saved: ${res.reason}` }
    },
  },
]
