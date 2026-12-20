import fs from 'node:fs'
import path from 'node:path'
import type { UsageData } from '../shared/types'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import type { Tool } from './tools'

/**
 * Lo que el usuario le enseña a Wicked Abyss y lo que lleva usado.
 * Dos JSON pequeños en su carpeta de datos, como en demon-gpt: no toca la interfaz.
 */

interface KnowledgeEntry {
  id: number
  instruction: string
  response: string
  category: string
  created: string
}

interface ModelStats {
  messages: number
  tokens_in: number
  tokens_out: number
  est_cost_usd: number
}

interface Stats {
  total_messages: number
  total_tokens_in: number
  total_tokens_out: number
  avg_response_ms: number
  knowledge_added: number
  tool_calls: number
  created: string
  last_used: string | null
  by_model: Record<string, ModelStats>
}

/** Rough public list prices, USD per 1M tokens [in, out]. Estimates only. */
const PRICES: [RegExp, [number, number]][] = [
  [/^local\/|^(ollama|lmstudio|vllm|llamacpp|localai|jan|koboldcpp|pollinations|custom)\//, [0, 0]],
  [/gpt-5-mini/, [0.25, 2]],
  [/gpt-5/, [1.25, 10]],
  [/gpt-4\.1/, [2, 8]],
  [/\bo3\b/, [2, 8]],
  [/claude.*opus/, [15, 75]],
  [/claude.*haiku/, [1, 5]],
  [/claude/, [3, 15]],
  [/gemini.*flash/, [0.3, 2.5]],
  [/gemini/, [1.25, 10]],
  [/grok/, [3, 15]],
  [/deepseek/, [0.14, 0.28]],
  [/cerebras|llama-3\.3-70b/, [0.85, 1.2]],
  [/sonar-deep-research/, [2, 8]],
  [/sonar-pro/, [3, 15]],
  [/sonar/, [1, 1]],
  [/command-a/, [2.5, 10]],
  [/mistral-large|codestral|devstral/, [2, 6]],
  [/qwen3-coder/, [0.3, 1.2]],
  [/kimi/, [0.6, 2.5]],
]

export function estimateCostUsd(model: string, tokensIn: number, tokensOut: number): number {
  const found = PRICES.find(([pattern]) => pattern.test(model))
  const [priceIn, priceOut] = found ? found[1] : [0.5, 1.5]
  return (tokensIn * priceIn + tokensOut * priceOut) / 1_000_000
}

const KNOWLEDGE_MAX = 4000

function knowledgeFile(): string {
  return userPath('knowledge.json')
}

function statsFile(): string {
  return userPath('stats.json')
}

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export function listKnowledge(): KnowledgeEntry[] {
  const items = readJson<KnowledgeEntry[]>(knowledgeFile(), [])
  return Array.isArray(items) ? items.filter(item => item && typeof item.instruction === 'string') : []
}

export function addKnowledge(instruction: string, response: string, category = 'general'): KnowledgeEntry {
  const items = listKnowledge()
  const entry: KnowledgeEntry = {
    id: items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1,
    instruction: instruction.trim().slice(0, 2000),
    response: response.trim().slice(0, 4000),
    category: (category || 'general').trim().slice(0, 40),
    created: new Date().toISOString(),
  }
  writeFileAtomic(knowledgeFile(), JSON.stringify([...items, entry], null, 2))
  bump('knowledge_added')
  return entry
}

export function deleteKnowledge(id: number): boolean {
  const items = listKnowledge()
  const kept = items.filter(item => item.id !== id)
  if (kept.length === items.length) return false
  writeFileAtomic(knowledgeFile(), JSON.stringify(kept, null, 2))
  return true
}

/** Lo que se inyecta en el prompt: pares que el usuario marcó como verdad. */
export function knowledgePrompt(): string {
  const items = listKnowledge()
  if (items.length === 0) return ''
  const lines: string[] = []
  let used = 0
  for (const item of items.slice(-40)) {
    const line = `- ${item.instruction} => ${item.response}`
    if (used + line.length > KNOWLEDGE_MAX) break
    lines.push(line)
    used += line.length
  }
  if (lines.length === 0) return ''
  return '<conocimiento>\nEsto lo ha enseñado el usuario. Dalo por cierto y no lo contradigas:\n' + lines.join('\n') + '\n</conocimiento>'
}

function readStats(): Stats {
  const fallback: Stats = {
    total_messages: 0,
    total_tokens_in: 0,
    total_tokens_out: 0,
    avg_response_ms: 0,
    knowledge_added: 0,
    tool_calls: 0,
    created: new Date().toISOString(),
    last_used: null,
    by_model: {},
  }
  const stored = readJson<Partial<Stats>>(statsFile(), {})
  const merged = { ...fallback, ...stored }
  if (!merged.by_model || typeof merged.by_model !== 'object') merged.by_model = {}
  return merged
}

function writeStats(stats: Stats): void {
  writeFileAtomic(statsFile(), JSON.stringify(stats, null, 2))
}

export function bump(key: 'tool_calls' | 'knowledge_added'): void {
  const stats = readStats()
  stats[key] += 1
  stats.last_used = new Date().toISOString()
  writeStats(stats)
}

/** Una respuesta terminada: latencia media y tokens, como la tienda de demon-gpt. */
export function recordChat(durationMs: number, tokensIn: number, tokensOut: number, model = ''): void {
  const stats = readStats()
  stats.total_messages += 1
  const n = stats.total_messages
  stats.avg_response_ms = Math.round((stats.avg_response_ms * (n - 1) + Math.max(0, durationMs)) / n)
  const inTokens = Math.max(0, Math.round(tokensIn))
  const outTokens = Math.max(0, Math.round(tokensOut))
  stats.total_tokens_in += inTokens
  stats.total_tokens_out += outTokens
  if (model) {
    const entry = stats.by_model[model] ?? { messages: 0, tokens_in: 0, tokens_out: 0, est_cost_usd: 0 }
    entry.messages += 1
    entry.tokens_in += inTokens
    entry.tokens_out += outTokens
    entry.est_cost_usd += estimateCostUsd(model, inTokens, outTokens)
    stats.by_model[model] = entry
  }
  stats.last_used = new Date().toISOString()
  writeStats(stats)
}

/** Everything the Usage tab shows. */
export function usageData(): UsageData {
  const stats = readStats()
  const byModel = Object.entries(stats.by_model)
    .map(([model, entry]) => ({
      model,
      messages: entry.messages,
      tokensIn: entry.tokens_in,
      tokensOut: entry.tokens_out,
      estCostUsd: entry.est_cost_usd,
    }))
    .sort((a, b) => b.estCostUsd - a.estCostUsd || b.tokensIn + b.tokensOut - (a.tokensIn + a.tokensOut))
  return {
    totalMessages: stats.total_messages,
    totalTokensIn: stats.total_tokens_in,
    totalTokensOut: stats.total_tokens_out,
    avgResponseMs: stats.avg_response_ms,
    toolCalls: stats.tool_calls,
    knowledgeEntries: listKnowledge().length,
    estCostUsd: byModel.reduce((sum, entry) => sum + entry.estCostUsd, 0),
    byModel,
    created: stats.created,
    lastUsed: stats.last_used,
  }
}

export function resetStats(): UsageData {
  const stats = readStats()
  writeStats({
    ...stats,
    total_messages: 0,
    total_tokens_in: 0,
    total_tokens_out: 0,
    avg_response_ms: 0,
    tool_calls: 0,
    by_model: {},
    created: new Date().toISOString(),
    last_used: null,
  })
  return usageData()
}

export function statsText(): string {
  const stats = readStats()
  const usage = usageData()
  const minutes = Math.round(stats.avg_response_ms / 100) / 10
  const lines = [
    tr('Mensajes', 'Messages') + `: ${stats.total_messages}`,
    tr('Tokens de entrada', 'Input tokens') + `: ${stats.total_tokens_in}`,
    tr('Tokens de salida', 'Output tokens') + `: ${stats.total_tokens_out}`,
    tr('Coste estimado', 'Estimated cost') + `: $${usage.estCostUsd.toFixed(4)}`,
    tr('Latencia media', 'Average latency') + `: ${minutes} s`,
    tr('Llamadas a herramientas', 'Tool calls') + `: ${stats.tool_calls}`,
    tr('Entradas de conocimiento', 'Knowledge entries') + `: ${listKnowledge().length}`,
    tr('Último uso', 'Last used') + `: ${stats.last_used ?? tr('nunca', 'never')}`,
  ]
  if (usage.byModel.length > 0) {
    lines.push(tr('Por modelo:', 'By model:'))
    for (const entry of usage.byModel.slice(0, 10)) {
      lines.push(`- ${entry.model}: ${entry.messages} msg, ${entry.tokensIn}+${entry.tokensOut} tokens, ~$${entry.estCostUsd.toFixed(4)}`)
    }
  }
  return lines.join('\n')
}

export const remember: Tool = {
  kind: 'write',
  schema: {
    name: 'remember',
    description:
      'Teach Wicked Abyss a fact, a rule or a preferred answer that must hold from now on. It is stored locally and added to every future prompt. ' +
      'Use it when the user says "remember", corrects you, or gives a convention for the project.',
    input_schema: {
      type: 'object',
      properties: {
        instruction: { type: 'string', description: 'The question, situation or rule, e.g. "Which port does the API use?".' },
        response: { type: 'string', description: 'What must be answered or done.' },
        category: { type: 'string', description: 'Optional group, e.g. "project", "style", "commands".' },
      },
      required: ['instruction', 'response'],
    },
  },
  paths: () => [],
  async run(input) {
    const instruction = String(input.instruction ?? '').trim()
    const response = String(input.response ?? '').trim()
    if (!instruction || !response) {
      return { text: tr('Faltan instruction o response.', 'instruction or response is missing.'), isError: true }
    }
    const entry = addKnowledge(instruction, response, String(input.category ?? 'general'))
    return { text: tr(`Guardado (#${entry.id}). Se aplicará en los próximos mensajes.`, `Saved (#${entry.id}). It applies from the next message on.`) }
  },
}

export const forget: Tool = {
  kind: 'write',
  schema: {
    name: 'forget',
    description: 'Delete one learned entry by its id. Use list_knowledge first to see the ids.',
    input_schema: {
      type: 'object',
      properties: { id: { type: 'number', description: 'Entry id to delete.' } },
      required: ['id'],
    },
  },
  paths: () => [],
  async run(input) {
    const id = Number(input.id)
    if (!Number.isFinite(id)) return { text: tr('El id debe ser un número.', 'The id must be a number.'), isError: true }
    const ok = deleteKnowledge(id)
    return {
      text: ok
        ? tr(`Entrada #${id} borrada.`, `Entry #${id} deleted.`)
        : tr(`No hay ninguna entrada con id ${id}.`, `There is no entry with id ${id}.`),
      ...ok ? {} : { isError: true },
    }
  },
}

export const listKnowledgeTool: Tool = {
  kind: 'read',
  schema: {
    name: 'list_knowledge',
    description: 'List what Wicked Abyss has been taught (id, category, question and answer).',
    input_schema: { type: 'object', properties: {} },
  },
  paths: () => [],
  async run() {
    const items = listKnowledge()
    if (items.length === 0) return { text: tr('No hay nada enseñado todavía.', 'Nothing has been taught yet.') }
    return {
      text: items.map(item => `#${item.id} [${item.category}] ${item.instruction} => ${item.response}`).join('\n'),
    }
  },
}

export const usageStats: Tool = {
  kind: 'read',
  schema: {
    name: 'usage_stats',
    description: 'Usage numbers for this machine: messages, tokens, average latency, tool calls and last use.',
    input_schema: { type: 'object', properties: {} },
  },
  paths: () => [],
  async run() {
    return { text: statsText() }
  },
}

/**
 * Lo enseñado, en formato de entrenamiento (una conversación por línea), para
 * ajustar un modelo aparte con finetune.py como en demon-gpt.
 */
export const exportTraining: Tool = {
  kind: 'write',
  schema: {
    name: 'export_training',
    description:
      'Export everything taught with remember as a JSONL dataset (one question/answer conversation per line), ready for fine-tuning. ' +
      'Writes to the workspace, training.jsonl by default.',
    input_schema: {
      type: 'object',
      properties: { output: { type: 'string', description: 'File to write, relative to the workspace. Defaults to training.jsonl.' } },
    },
  },
  paths: (input, ws) => [path.resolve(ws, String(input.output ?? 'training.jsonl'))],
  async run(input, ctx) {
    const items = listKnowledge()
    if (items.length === 0) return { text: tr('No hay nada enseñado para exportar.', 'There is nothing taught to export.'), isError: true }
    const lines = items.map(item => JSON.stringify({
      messages: [
        { role: 'user', content: item.instruction },
        { role: 'assistant', content: item.response },
      ],
    }))
    const file = path.resolve(ctx.workspace, String(input.output ?? 'training.jsonl'))
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, `${lines.join('\n')}\n`, 'utf8')
    return { text: tr(`${items.length} pares escritos en ${file}.`, `${items.length} pairs written to ${file}.`) }
  },
}
