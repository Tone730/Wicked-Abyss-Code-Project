import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { Chat, CouncilPreset, CouncilResult, StoredMessage } from '../shared/types'
import * as chats from './chats'
import { estimateTokens, fitHistory, modelWindow } from './compact'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import { getApiKey, getSettings, modelReady } from './settings'

/**
 * Context portability + Council mode.
 * The stored chat is the universal representation: every model receives the
 * same conversation, fitted to its own window (older turns auto-summarized,
 * system/rules/tools untouched), plus a handoff brief when the model changes
 * mid-chat so the new model knows what happened, what was decided, which
 * files were touched and what is still open.
 */

function messageText(message: StoredMessage): string {
  return message.content
    .map(block => {
      if (block.type === 'text') return block.text
      if (block.type === 'tool_use') return `[tool ${block.name} ${JSON.stringify(block.input).slice(0, 200)}]`
      if (block.type === 'tool_result') return '[tool result]'
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

export interface ContextInfo {
  model: string
  windowTokens: number
  usedTokens: number
  messages: number
  carriedMessages: number
  compressed: boolean
  lastModel: string
  switched: boolean
}

export function contextInfo(chat: Chat, model: string): ContextInfo {
  const window = modelWindow(model)
  const fitted = fitHistory(chat.messages, window.budgetChars, false)
  const lastAssistant = [...chat.messages].reverse().find(m => m.role === 'assistant' && m.meta?.model)
  const lastModel = lastAssistant?.meta?.model ?? ''
  return {
    model,
    windowTokens: window.windowTokens,
    usedTokens: estimateTokens(chat.messages),
    messages: chat.messages.length,
    carriedMessages: fitted.length,
    compressed: fitted.length < chat.messages.length,
    lastModel,
    switched: Boolean(lastModel && lastModel !== model),
  }
}

/** Heuristic handoff brief: what happened, decisions, files, open tasks. */
export function handoffBrief(chat: Chat, fromModel: string, toModel: string): string {
  const files = new Set<string>()
  const decisions: string[] = []
  const openTasks: string[] = []
  for (const message of chat.messages) {
    for (const block of message.content) {
      if (block.type === 'tool_use') {
        const input = block.input as Record<string, unknown>
        for (const key of ['path', 'file', 'target']) {
          if (typeof input[key] === 'string') files.add(input[key] as string)
        }
      }
    }
    const text = messageText(message)
    for (const line of text.split('\n')) {
      const clean = line.trim()
      if (/^(decided|decision|we will|agreed|chosen|decidimos|decisión)/i.test(clean) && clean.length < 240) {
        decisions.push(clean)
      }
      if (/^(todo|next|pending|still need|falta|pendiente)[:\s]/i.test(clean) && clean.length < 240) {
        openTasks.push(clean)
      }
    }
  }
  const recent = chat.messages.slice(-6)
    .map(m => `${m.role}: ${messageText(m).replace(/\s+/g, ' ').slice(0, 300)}`)
    .join('\n')
  return [
    `<handoff_brief>`,
    `Model switch: ${fromModel || 'previous model'} → ${toModel}. You are continuing the same conversation with full context. Do not restart or re-ask what was already covered.`,
    `Chat: ${chat.title || '(untitled)'} · ${chat.messages.length} messages · workspace ${chat.workspace}`,
    files.size ? `Files touched: ${[...files].slice(0, 30).join(', ')}` : '',
    decisions.length ? `Decisions noted:\n${decisions.slice(-8).map(d => `- ${d}`).join('\n')}` : '',
    openTasks.length ? `Open tasks noted:\n${openTasks.slice(-8).map(t => `- ${t}`).join('\n')}` : '',
    `Most recent turns:\n${recent}`,
    `</handoff_brief>`,
  ].filter(Boolean).join('\n')
}

// ── council mode ─────────────────────────────────────────────────────────────

const PRESETS_FILE = () => userPath('council-presets.json')

export function listCouncilPresets(): CouncilPreset[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(PRESETS_FILE(), 'utf8')) as CouncilPreset[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveCouncilPreset(preset: CouncilPreset): CouncilPreset[] {
  const all = listCouncilPresets().filter(p => p.id !== preset.id && p.name.toLowerCase() !== preset.name.toLowerCase())
  all.push({ ...preset, id: preset.id || randomUUID(), models: preset.models.slice(0, 5) })
  writeFileAtomic(PRESETS_FILE(), JSON.stringify(all, null, 2))
  return all
}

export function deleteCouncilPreset(id: string): CouncilPreset[] {
  const all = listCouncilPresets().filter(p => p.id !== id)
  writeFileAtomic(PRESETS_FILE(), JSON.stringify(all, null, 2))
  return all
}

/** Rough public list prices ($ per 1M tokens in/out) for cost display only. */
const PRICE_HINTS: [RegExp, number, number][] = [
  [/claude.*opus/i, 15, 75],
  [/claude.*sonnet/i, 3, 15],
  [/claude.*haiku/i, 0.8, 4],
  [/gpt-5(?!-mini|-nano)/i, 1.25, 10],
  [/gpt-5-mini/i, 0.25, 2],
  [/gemini.*pro/i, 1.25, 10],
  [/gemini.*flash/i, 0.3, 2.5],
  [/deepseek/i, 0.27, 1.1],
  [/grok/i, 3, 15],
  [/llama|qwen|mistral|gemma|phi|dolphin|hermes/i, 0.1, 0.3],
  [/ollama|lmstudio|llamacpp|local|pollinations/i, 0, 0],
]

export function estimateCost(model: string, tokensIn: number, tokensOut: number): number {
  const hint = PRICE_HINTS.find(([re]) => re.test(model))
  if (!hint) return 0
  return (tokensIn / 1e6) * hint[1] + (tokensOut / 1e6) * hint[2]
}

async function ask(
  model: string, system: string, text: string,
): Promise<{ text: string; tokensIn: number; tokensOut: number; ms: number; error?: string }> {
  const started = Date.now()
  if (!modelReady(model)) {
    return {
      text: '', tokensIn: 0, tokensOut: 0, ms: 0,
      error: tr('Modelo no conectado.', 'Model not connected.'),
    }
  }
  try {
    const result = await streamMessage(getApiKey() ?? '', {
      model, system,
      messages: [{ role: 'user', content: [{ type: 'text', text }] }],
      effort: getSettings().effort,
      maxTokens: 4_000,
    }, AbortSignal.timeout(300_000))
    return {
      text: result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim(),
      tokensIn: result.usage.input,
      tokensOut: result.usage.output,
      ms: Date.now() - started,
    }
  } catch (error) {
    return {
      text: '', tokensIn: 0, tokensOut: 0, ms: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

export async function runCouncil(input: {
  chatId?: string
  question: string
  models: string[]
  judgeModel?: string
  debateRounds?: number
  workspace: string
}): Promise<CouncilResult> {
  const models = [...new Set(input.models.map(m => m.trim()).filter(Boolean))].slice(0, 5)
  if (models.length < 2) throw new Error(tr('El consejo necesita 2–5 modelos.', 'The council needs 2–5 models.'))
  const chat = input.chatId ? chats.load(input.chatId) : null
  const context = chat
    ? `\n\nConversation context (carried in full):\n${chat.messages.slice(-20).map(m => `${m.role}: ${messageText(m).slice(0, 1500)}`).join('\n').slice(0, 30_000)}`
    : ''
  const system = `You are one member of a model council in Wicked Abyss. Workspace: ${input.workspace}. Answer the question directly with your best independent take. No tools in council mode.`
  let answers = await Promise.all(models.map(async model => {
    const result = await ask(model, system, `${input.question}${context}`)
    return {
      model, text: result.text, ms: result.ms,
      tokensIn: result.tokensIn, tokensOut: result.tokensOut,
      cost: estimateCost(model, result.tokensIn, result.tokensOut),
      error: result.error,
    }
  }))

  const rounds = Math.min(3, Math.max(0, input.debateRounds ?? 0))
  for (let round = 0; round < rounds; round++) {
    const others = answers.filter(a => !a.error)
    answers = await Promise.all(answers.map(async answer => {
      if (answer.error) return answer
      const critique = others
        .filter(o => o.model !== answer.model)
        .map(o => `--- ${o.model} ---\n${o.text.slice(0, 3000)}`)
        .join('\n\n')
      const result = await ask(answer.model, system,
        `Question: ${input.question}\n\nYour previous answer:\n${answer.text}\n\nOther council members answered:\n${critique}\n\nCritique where they are wrong, concede where they are right, and give your refined final answer.`)
      return {
        ...answer,
        text: result.text || answer.text,
        ms: answer.ms + result.ms,
        tokensIn: answer.tokensIn + result.tokensIn,
        tokensOut: answer.tokensOut + result.tokensOut,
        cost: answer.cost + estimateCost(answer.model, result.tokensIn, result.tokensOut),
        error: result.error,
      }
    }))
  }

  let consensus = ''
  const judge = input.judgeModel?.trim() || getSettings().model
  const usable = answers.filter(a => !a.error && a.text)
  if (usable.length >= 2 && modelReady(judge)) {
    const judged = await ask(judge,
      'You are the council judge. Merge the best answer from the members. Structure: Consensus answer, Where they agree, Where they disagree (and who is right), Recommended next step.',
      `Question: ${input.question}\n\n${usable.map(a => `--- ${a.model} ---\n${a.text.slice(0, 6000)}`).join('\n\n')}`)
    consensus = judged.text
  }
  return { question: input.question, answers, consensus, judgeModel: judge, debateRounds: rounds }
}
