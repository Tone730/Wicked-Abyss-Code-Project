import type { ContentBlock, StoredMessage, TextBlock, ToolResultBlock } from '../shared/types'
import { isLocal, contextLimit } from './local'

/** How much of the context the next request may use, and how long the answer may be. */
const WINDOW_HINTS: [RegExp, number][] = [
  [/gemini/i, 1_000_000],
  [/claude/i, 200_000],
  [/gpt-5|gpt-4\.1/i, 400_000],
  [/gpt-4o|o3|o4/i, 128_000],
  [/deepseek/i, 128_000],
  [/llama|qwen|mistral|gemma|phi|dolphin|hermes|grok/i, 128_000],
  [/jamba/i, 256_000],
]

export function modelWindow(model: string): { maxTokens: number; budgetChars: number; windowTokens: number } {
  // Local servers (Ollama/LM Studio/llama.cpp/…) default to small contexts
  // (often 4k-8k) regardless of the model's trained window. Assume 8k so
  // fitPayload compacts instead of the server rejecting a fresh chat.
  if (/^(ollama|lmstudio|vllm|llamacpp|localai|jan|koboldcpp)\//.test(model)) {
    const ctx = 8_192
    const maxTokens = 1_024
    return { maxTokens, budgetChars: (ctx - maxTokens - 512) * 3, windowTokens: ctx }
  }
  if (!isLocal(model)) {
    const windowTokens = WINDOW_HINTS.find(([re]) => re.test(model))?.[1] ?? 128_000
    const budgetTokens = Math.max(8_000, windowTokens - 8_000)
    return { maxTokens: 64_000, budgetChars: budgetTokens * 3, windowTokens }
  }
  const ctx = contextLimit()
  const maxTokens = Math.max(1024, Math.min(8192, Math.floor(ctx * 0.2)))
  const promptTokens = Math.max(2048, ctx - maxTokens - 768)
  return { maxTokens, budgetChars: promptTokens * 3, windowTokens: ctx }
}

/** Rough token estimate (~3 chars/token for code-heavy text). */
export function estimateTokens(messages: StoredMessage[]): number {
  return Math.ceil(weight(messages) / 3)
}

function piece(block: ContentBlock): string {
  if (block.type === 'text') return block.text
  if (block.type === 'tool_use') return `${block.name} ${JSON.stringify(block.input)}`
  if (block.type === 'tool_result') {
    return (block as ToolResultBlock).content.filter((part): part is TextBlock => part.type === 'text').map(part => part.text).join('\n')
  }
  if (block.type === 'image') return '[imagen]'
  return ''
}

function weight(messages: StoredMessage[]): number {
  let chars = 0
  for (const message of messages) {
    for (const block of message.content) chars += piece(block).length
  }
  return chars
}

function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, max)}\n…`
}

/** Shorten one message without touching the copy saved in the chat. */
function clipped(message: StoredMessage, max: number): StoredMessage {
  return {
    ...message,
    content: message.content.map(block => {
      if (block.type === 'text') return { ...block, text: clip(block.text, max) }
      if (block.type === 'tool_use') {
        const input: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(block.input)) input[key] = typeof value === 'string' ? clip(value, max) : value
        return { ...block, input }
      }
      if (block.type === 'tool_result') {
        return {
          ...block,
          content: block.content.map(part => part.type === 'text' ? { ...part, text: clip(part.text, max) } : part),
        }
      }
      return block
    }),
  }
}

function summaryOf(messages: StoredMessage[]): string {
  const lines: string[] = []
  for (const message of messages) {
    const text = message.content.map(piece).join(' ').replace(/\s+/g, ' ').trim()
    if (!text) continue
    lines.push(`${message.role}: ${text.slice(0, 420)}`)
  }
  return lines.join('\n').slice(0, 5000)
}

/**
 * What the model actually receives. The chat on screen stays complete.
 * Older turns become one short note once they no longer fit.
 */
export function fitHistory(messages: StoredMessage[], budgetChars: number, tight: boolean): StoredMessage[] {
  const budget = tight ? Math.min(budgetChars, 14_000) : budgetChars
  const each = tight ? 1_500 : 8_000
  let head = 0
  while (head < messages.length - 2 && weight(messages.slice(head)) > budget) head++
  while (head > 0 && messages[head]?.content.some(block => block.type === 'tool_result')) head--
  const tail = messages.slice(head).map(message => clipped(message, each))
  if (head <= 0) return tail
  const note: StoredMessage = {
    role: 'user',
    content: [{
      type: 'text',
      text: `<contexto_compactado>\nResumen de lo anterior de esta conversación, para seguir sin perder el hilo. No lo menciones.\n${summaryOf(messages.slice(0, head))}\n</contexto_compactado>`,
    }],
  }
  return [note, ...tail]
}

// ── per-model request fitting ───────────────────────────────────────────────
// Root cause of "conversation too long" on a fresh "hi" with a small local
// model: the full system prompt (~3.9k tokens) plus all 180 tool schemas
// (~19k tokens) were sent unchanged regardless of model context, and the
// tight retry only trimmed history. fitPayload scales system + tools +
// history + output reserve to the model's window before sending.

const LOCAL_PROVIDER_PREFIXES = ['ollama/', 'lmstudio/', 'vllm/', 'llamacpp/', 'localai/', 'jan/', 'koboldcpp/']
export function isSmallLocalModel(model: string): boolean {
  return isLocal(model) || LOCAL_PROVIDER_PREFIXES.some(p => model.startsWith(p))
}

const CORE_TOOLS = [
  'read_file', 'write_file', 'edit_file', 'list_dir', 'glob', 'grep', 'find_file',
  'run_command', 'command_output', 'stop_command', 'web_search', 'web_fetch',
  'open_in_browser', 'remember', 'list_knowledge', 'git_status', 'git_diff',
  'file_info', 'dir_tree', 'search_replace_files', 'http_request', 'memory_search',
  'vault_search', 'codebase_index', 'semantic_search',
]
const ESSENTIAL_TOOLS = CORE_TOOLS.slice(0, 12)

/** Conservative token estimate (tool JSON tokenizes denser than prose). */
export function estimateTextTokens(text: string): number {
  return Math.ceil(text.length / 2.5)
}

interface SchemaLike { name: string; description?: string; input_schema?: unknown }

function shrinkTools<T extends SchemaLike>(tools: T[], names: string[], descCap: number): T[] {
  const wanted = new Set(names)
  const seen = new Set<string>()
  return tools
    .filter(t => wanted.has(t.name) && !seen.has(t.name) && (seen.add(t.name), true))
    .map(t => (t.description && t.description.length > descCap
      ? { ...t, description: `${t.description.slice(0, descCap)}…` }
      : t))
}

function compactSystem(system: string, capChars: number): string {
  if (system.length <= capChars) return system
  const head = Math.floor(capChars * 0.75)
  const tail = capChars - head - 80
  return `${system.slice(0, head)}\n…[compact prompt for small-context model; core tools only]…\n${system.slice(-Math.max(0, tail))}`
}

export interface FittedPayload<T extends SchemaLike> {
  system: string
  tools: T[]
  messages: StoredMessage[]
  maxTokens: number
  estimatedTokens: number
  compacted: boolean
}

export function fitPayload<T extends SchemaLike>(input: {
  system: string
  tools: T[]
  messages: StoredMessage[]
  windowTokens: number
  maxTokens: number
  tight?: boolean
}): FittedPayload<T> {
  const { windowTokens } = input
  let maxTokens = input.maxTokens
  if (windowTokens <= 32_768) maxTokens = Math.min(maxTokens, Math.max(512, Math.floor(windowTokens * 0.2)))
  if (input.tight) maxTokens = Math.max(256, Math.floor(maxTokens / 2))
  const margin = 512
  const promptBudget = Math.max(1_024, windowTokens - maxTokens - margin)

  let system = input.system
  let tools = input.tools
  let compacted = false
  const overhead = () => estimateTextTokens(system) + estimateTextTokens(JSON.stringify(tools))
  const historyTokens = () => estimateTokens(input.messages)

  if (input.tight || overhead() + historyTokens() > promptBudget) {
    compacted = true
    const essential = windowTokens <= 8_192
    tools = shrinkTools(tools, essential ? ESSENTIAL_TOOLS : CORE_TOOLS, essential ? 110 : 220)
    const systemCap = essential ? 1_800 : windowTokens <= 16_384 ? 4_000 : 8_000
    system = compactSystem(system, systemCap)
  }
  // Still too big (tiny window): drop tools entirely rather than hard-error;
  // a plain chat reply beats "conversation too long" on a fresh "hi".
  if (overhead() > promptBudget - 256) {
    tools = []
    system = compactSystem(system, Math.max(600, (promptBudget - 512) * 2))
    compacted = true
  }
  const historyBudgetChars = Math.max(600, (promptBudget - overhead()) * 3)
  const messages = fitHistory(input.messages, historyBudgetChars, Boolean(input.tight))
  const estimatedTokens = overhead() + estimateTokens(messages) + maxTokens + margin
  return { system, tools, messages, maxTokens, estimatedTokens, compacted }
}
