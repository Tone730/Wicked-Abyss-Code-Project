import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import type {
  AgentEvent,
  ApprovalDecision,
  AttachmentMeta,
  Chat,
  ChatNotice,
  ContentBlock,
  Settings,
  SendInput,
  StoredMessage,
  TextBlock,
  ToolResultBlock,
  ToolRunMeta,
  ToolUseBlock,
  VerifierStep,
} from '../shared/types'
import { fitHistory, modelWindow } from './compact'
import * as chats from './chats'
import { startTaskProgress, advanceTaskProgress, finishTaskProgress } from '../shared/agent-progress'
import { runAgentWorkflow, type WorkflowTask } from '../shared/agent-workflow'
import { ApiError, streamAnthropicMessage, streamMessage, type MessageRequest, type MessageResult, type StreamHandlers, type WireMessage } from './deepseek'
import { streamCompatibleChat } from './provider-compat'
import { streamGemini } from './gemini-provider'
import { streamXaiResponses } from './xai-responses'
import { DEFAULT_XAI_MODEL } from './xai-provider'
import { getProviderCredential } from './provider-credentials'
import { tr } from './i18n'
import { isLocal } from './local'
import { supportsVision } from './models'
import { activePlugins, pick, type Plugin } from './plugins'
import { subagentPrompt, systemPrompt, TITLE_SYSTEM } from './prompts'
import { askedToRepeat, cutLoop, looping } from './repeat'
import { parseReviewerVerdict } from './reviewer-verdict'
import { reviewerReadRequiresApproval } from './reviewer-paths'
import { pathsRequireOutsideApproval } from './tool-path-scope'
import { shouldPersistChatGrant } from './approval-scope'
import { getApiKey, getSettings, workspaceOf } from './settings'
import { bump, recordChat } from './store'
import { findTool, isInside, runTool, TOOLS, type Tool, type ToolKind } from './tools'

type Emit = (event: AgentEvent) => void

/** Resolve the model actually sent to the active provider; provider-specific model IDs must also drive context sizing and chat metadata. */
function activeModelId(settings: Settings): string {
  switch (settings.providerMode) {
    case 'openai-compatible': return settings.compatibleModel ?? 'gpt-4o-mini'
    case 'anthropic': return settings.anthropicModel ?? 'claude-sonnet-4-5'
    case 'gemini': return settings.geminiModel ?? 'gemini-2.5-flash'
    case 'xai': return settings.xaiModel ?? 'grok-4.7'
    default: return settings.model
  }
}

async function streamAgentProvider(apiKey: string, req: MessageRequest, signal: AbortSignal, handlers: StreamHandlers = {}): Promise<MessageResult> {
  const settings = getSettings()
  if (settings.providerMode === 'gemini') {
    const credential = getProviderCredential('gemini')
    if (!credential) throw new ApiError('Connect Gemini in Settings → Connection.', 'AUTH')
    let textStarted = false
    return streamGemini({ apiKey: credential, signal, request: { model: settings.geminiModel ?? 'gemini-2.5-flash', system: req.system, messages: req.messages, tools: req.tools, maxTokens: req.maxTokens }, onTextDelta(delta) { if (!textStarted) { textStarted = true; handlers.onBlockStart?.(0, { type: 'text', text: '' }) } handlers.onDelta?.(0, delta) } })
  }
  if (settings.providerMode === 'anthropic') {
    const credential = getProviderCredential('anthropic')
    if (!credential) throw new ApiError('Connect Anthropic in Settings → Connection.', 'AUTH')
    return streamAnthropicMessage(credential, { ...req, model: settings.anthropicModel ?? 'claude-sonnet-4-5' }, signal, handlers)
  }
  if (settings.providerMode !== 'openai-compatible' && settings.providerMode !== 'xai') return streamMessage(apiKey, req, signal, handlers)
  const isXai = settings.providerMode === 'xai'
  const credential = getProviderCredential(isXai ? 'xai' : 'openai-compatible')
  if (!credential) throw new ApiError(isXai ? 'Connect xAI Grok in Settings → Connection.' : 'Connect an OpenAI-compatible provider in Settings → Connection.', 'AUTH')
  let textStarted = false
  if (isXai) {
    const result = await streamXaiResponses({
      apiKey: credential,
      signal,
      request: {
        model: settings.xaiModel ?? DEFAULT_XAI_MODEL,
        system: req.system,
        messages: req.messages,
        tools: req.tools,
        maxTokens: req.maxTokens,
        webSearch: settings.xaiWebSearch === true,
        xSearch: settings.xaiXSearch === true,
      },
      onTextDelta(delta) {
        if (!textStarted) {
          textStarted = true
          handlers.onBlockStart?.(0, { type: 'text', text: '' })
        }
        handlers.onDelta?.(0, delta)
      },
    })
    return result
  }
  return streamCompatibleChat({
    baseUrl: settings.compatibleBaseUrl ?? 'https://api.openai.com/v1',
    apiKey: credential,
    signal,
    request: {
      model: settings.compatibleModel ?? 'gpt-4o-mini',
      system: req.system,
      messages: req.messages,
      tools: req.tools,
      maxTokens: req.maxTokens,
    },
    onTextDelta(delta) {
      if (!textStarted) {
        textStarted = true
        handlers.onBlockStart?.(0, { type: 'text', text: '' })
      }
      handlers.onDelta?.(0, delta)
    },
  })
}

const MAX_STEPS = 80
const MAX_SUBAGENT_STEPS = 30
const MAX_SUBAGENT_TOOL_CALLS = 60
const MAX_FIX_ROUNDS = 2

interface Run {
  controller: AbortController
  approvals: Map<string, (decision: ApprovalDecision) => void>
}

const runs = new Map<string, Run>()
/** Tool kinds the user allowed for the rest of a chat ("Permitir siempre en este chat"). */
const chatAllow = new Map<string, Set<ToolKind>>()
const pendingApprovals = new Map<string, { chatId: string; resolve: (decision: ApprovalDecision) => void }>()

export function isBusy(chatId: string): boolean {
  return runs.has(chatId)
}

export function stop(chatId: string): void {
  const run = runs.get(chatId)
  if (!run) return
  run.controller.abort()
  for (const resolve of run.approvals.values()) resolve('deny')
}

export function stopAll(): void {
  for (const id of runs.keys()) stop(id)
}

export function approve(requestId: string, decision: ApprovalDecision): void {
  pendingApprovals.get(requestId)?.resolve(decision)
}

// ── helpers ─────────────────────────────────────────────────────────────────

function addNotice(chat: Chat, emit: Emit, notice: ChatNotice): void {
  chat.notices.push(notice)
  emit({ type: 'notice', chatId: chat.id, notice })
}

function pushMessage(chat: Chat, emit: Emit, message: StoredMessage): void {
  chat.messages.push(message)
  emit({ type: 'message', chatId: chat.id, index: chat.messages.length - 1, message })
  chats.save(chat)
}

/** Short human description of a tool call, for the verifier step list and briefs. */
export function describeTool(name: string, input: Record<string, unknown>): string {
  const s = (key: string) => (typeof input[key] === 'string' ? (input[key] as string) : '')
  switch (name) {
    case 'run_command': return s('command').split('\n')[0]!.slice(0, 160)
    case 'grep': return `"${s('pattern')}"${s('path') ? ` en ${s('path')}` : ''}`
    case 'glob': return s('pattern')
    case 'web_search':
    case 'find_ui':
    case 'find_web_refs': return s('query')
    case 'read_ui': return `${s('author')}/${s('slug')}`
    case 'read_skill': return s('name')
    case 'read_web_kit': return 'page'
    case 'build_page': return s('title') || s('output')
    case 'web_fetch':
    case 'open_in_browser': return s('url')
    case 'command_output':
    case 'stop_command': return s('id')
    default: return s('path') || '.'
  }
}

/**
 * Stored messages → request messages: interface metadata is dropped,
 * consecutive messages of the same role are merged, tool results go first in
 * their user turn, and reasoning from a different model is not replayed.
 */
function toWire(messages: StoredMessage[], model: string): WireMessage[] {
  const out: WireMessage[] = []
  for (const message of messages) {
    let content = message.content.filter(block => {
      if (block.type === 'text') return block.text.trim().length > 0
      if (block.type === 'thinking') return message.meta?.model === model && block.thinking.length > 0
      return true
    })
    if (message.role === 'assistant' && content.every(b => b.type === 'thinking')) content = []
    if (content.length === 0 && !message.providerOutputItems?.length) continue
    const last = out.at(-1)
    if (last && last.role === message.role) {
      last.content.push(...content)
      if (message.providerOutputItems?.length) {
        last.providerOutputItems = [...(last.providerOutputItems ?? []), ...message.providerOutputItems]
      }
    } else {
      out.push({
        role: message.role,
        content: [...content],
        ...(message.providerOutputItems?.length ? { providerOutputItems: [...message.providerOutputItems] } : {}),
      })
    }
  }
  for (const message of out) {
    if (message.role !== 'user') continue
    const results = message.content.filter(b => b.type === 'tool_result')
    if (results.length > 0) message.content = [...results, ...message.content.filter(b => b.type !== 'tool_result')]
  }
  // The conversation must not start with the assistant.
  while (out[0]?.role === 'assistant') out.shift()
  return out
}

function lastText(message: StoredMessage | undefined): string {
  return (message?.content ?? []).filter((b): b is TextBlock => b.type === 'text').map(b => b.text).join('\n').trim()
}

function buildUserMessage(input: SendInput): StoredMessage {
  const content: ContentBlock[] = []
  const attachments: AttachmentMeta[] = []
  const text = input.text.trim()
  content.push({ type: 'text', text: text || tr('(Mira los archivos adjuntos.)', '(See the attached files.)') })
  for (const file of input.attachments) {
    attachments.push({ name: file.name, kind: file.kind, size: file.size })
    if (file.kind === 'image') {
      content.push({ type: 'image', source: { type: 'base64', media_type: file.mediaType ?? 'image/png', data: file.data } })
    } else {
      content.push({ type: 'text', text: `<archivo nombre="${file.name.replace(/"/g, "'")}">\n${file.data}\n</archivo>` })
    }
  }
  return {
    role: 'user',
    content,
    meta: { kind: input.kind ?? 'normal', ...input.label ? { label: input.label } : {}, ...attachments.length ? { attachments } : {} },
  }
}

/** Close any tool call left without a result (crash or stop mid-step) so the history stays valid. */
function repairHistory(chat: Chat): void {
  const last = chat.messages.at(-1)
  if (last?.role !== 'assistant') return
  const uses = last.content.filter((b): b is ToolUseBlock => b.type === 'tool_use')
  if (uses.length === 0) return
  chat.messages.push({
    role: 'user',
    content: uses.map(use => ({ type: 'tool_result', tool_use_id: use.id, content: [{ type: 'text', text: tr('Cancelado.', 'Cancelled.') }], is_error: true })),
  })
}

// ── permissions ─────────────────────────────────────────────────────────────

/** Why a call needs the user's approval (a code the interface translates), or null when it may run. */
function approvalReason(tool: Tool, input: Record<string, unknown>, settings: Settings, workspace: string, allowed: Set<ToolKind>): string | null {
  if (tool.kind === 'control' || settings.access === 'full' || allowed.has(tool.kind)) return null
  const outside = pathsRequireOutsideApproval(() => tool.paths(input, workspace), workspace, isInside)
  if (tool.kind === 'read') return outside ? 'read-outside' : null
  if (tool.kind === 'write') {
    if (settings.access === 'auto-edit' && !outside) return null
    return outside ? 'write-outside' : 'write'
  }
  return input.visible === true ? 'exec-window' : 'exec'
}

async function requestApproval(chat: Chat, run: Run, emit: Emit, use: ToolUseBlock, reason: string): Promise<ApprovalDecision> {
  if (run.controller.signal.aborted) return 'deny'
  const requestId = randomUUID()
  const decision = await new Promise<ApprovalDecision>(resolve => {
    run.approvals.set(requestId, resolve)
    pendingApprovals.set(requestId, { chatId: chat.id, resolve })
    emit({ type: 'approval', chatId: chat.id, requestId, toolUseId: use.id, name: use.name, input: use.input, reason })
  })
  run.approvals.delete(requestId)
  pendingApprovals.delete(requestId)
  emit({ type: 'approval-done', chatId: chat.id, requestId })
  return decision
}

/** Execute one tool call with permission checks; returns its result block. */
async function executeTool(
  chat: Chat,
  run: Run,
  emit: Emit,
  use: ToolUseBlock,
  allowedKinds: (kind: ToolKind) => boolean,
  forceExecApproval = false,
): Promise<{ block: ToolResultBlock; meta: ToolRunMeta; kind?: ToolKind }> {
  const result = (text: string, meta: ToolRunMeta, kind?: ToolKind) => ({
    block: { type: 'tool_result' as const, tool_use_id: use.id, content: [{ type: 'text' as const, text }], ...meta.status === 'ok' ? {} : { is_error: true } },
    meta,
    kind,
  })
  const tool = findTool(use.name)
  const cancelledText = tr('Cancelado por el usuario.', 'Cancelled by the user.')
  if (!tool || !allowedKinds(tool.kind)) {
    return result(tr(`La herramienta "${use.name}" no está disponible aquí.`, `The "${use.name}" tool is not available here.`), { status: 'error', durationMs: 0 })
  }
  if (run.controller.signal.aborted) return result(cancelledText, { status: 'cancelled', durationMs: 0 }, tool.kind)

  const settings = getSettings()
  const allowed = chatAllow.get(chat.id) ?? new Set<ToolKind>()
  // Subagents may inspect freely, but every shell/exec action requires a fresh user decision.
  // Do not let full-access mode or a prior chat-wide grant silently authorize reviewer execution.
  const reviewerReadOutside = forceExecApproval && tool.kind === 'read'
    ? reviewerReadRequiresApproval(chat.workspace, tool.paths(use.input, chat.workspace))
    : false
  const reason = forceExecApproval && tool.kind === 'exec'
    ? (use.input.visible === true ? 'exec-window' : 'exec')
    : reviewerReadOutside
      ? 'read-outside'
      : approvalReason(tool, use.input, settings, chat.workspace, allowed)
  if (reason) {
    const decision = await requestApproval(chat, run, emit, use, reason)
    if (decision === 'deny') {
      const cancelled = run.controller.signal.aborted
      return result(
        cancelled
          ? cancelledText
          : tr(
            'El usuario rechazó esta acción. No la repitas igual; pregunta qué prefiere o busca otra forma.',
            'The user denied this action. Do not repeat it as is; ask what they prefer or find another way.',
          ),
        { status: cancelled ? 'cancelled' : 'denied', durationMs: 0 },
        tool.kind,
      )
    }
    if (shouldPersistChatGrant(decision, forceExecApproval)) {
      allowed.add(tool.kind)
      chatAllow.set(chat.id, allowed)
    }
  }

  // A user may approve at the same moment the run is cancelled. Re-check here
  // so a late approval can never start a command or other tool after cancellation.
  if (run.controller.signal.aborted) {
    return result(cancelledText, { status: 'cancelled', durationMs: 0 }, tool.kind)
  }

  emit({ type: 'tool-start', chatId: chat.id, toolUseId: use.id })
  const started = Date.now()
  let buffered = ''
  let flushTimer: NodeJS.Timeout | null = null
  const flush = () => {
    flushTimer = null
    if (!buffered) return
    emit({ type: 'tool-output', chatId: chat.id, toolUseId: use.id, chunk: buffered })
    buffered = ''
  }
  const res = await runTool(tool, use.input, {
    workspace: chat.workspace,
    signal: run.controller.signal,
    onOutput(chunk) {
      buffered += chunk
      flushTimer ??= setTimeout(flush, 80)
    },
  })
  if (flushTimer) clearTimeout(flushTimer)
  flush()
  const status: ToolRunMeta['status'] = run.controller.signal.aborted ? 'cancelled' : res.isError ? 'error' : 'ok'
  if (status === 'ok') bump('tool_calls')
  const meta = { status, durationMs: Date.now() - started }
  emit({ type: 'tool-end', chatId: chat.id, toolUseId: use.id, meta })
  return result(res.text, meta, tool.kind)
}

// ── model calls ─────────────────────────────────────────────────────────────

async function callModel(chat: Chat, run: Run, emit: Emit, apiKey: string, system: string, tools: Tool[], tight = false): Promise<MessageResult> {
  const settings = getSettings()
  const modelId = activeModelId(settings)
  const window = modelWindow(modelId)
  const partial: ContentBlock[] = []
  emit({ type: 'stream-start', chatId: chat.id })
  try {
    return await streamAgentProvider(apiKey, {
      model: modelId,
      system,
      messages: toWire(fitHistory(chat.messages, window.budgetChars, tight), modelId),
      tools: tools.map(t => t.schema),
      effort: settings.effort,
      maxTokens: window.maxTokens,
    }, run.controller.signal, {
      onBlockStart(index, block) {
        partial[index] = structuredClone(block)
        emit({ type: 'stream-block', chatId: chat.id, index, block })
      },
      onDelta(index, text) {
        const block = partial[index]
        if (block?.type === 'text') block.text += text
        else if (block?.type === 'thinking') block.thinking += text
        emit({ type: 'stream-delta', chatId: chat.id, index, text })
      },
    })
  } catch (error) {
    // Keep whatever text arrived before a stop or a dropped connection.
    const kept = partial.filter((b): b is TextBlock => b?.type === 'text' && b.text.trim().length > 0)
    if (kept.length > 0) {
      emit({ type: 'stream-end', chatId: chat.id })
      pushMessage(chat, emit, { role: 'assistant', content: kept, meta: { model: modelId, stopped: true } })
    }
    throw error
  } finally {
    emit({ type: 'stream-end', chatId: chat.id })
  }
}

interface SubagentOutcome {
  verdict: 'ok' | 'fix' | 'error'
  report: string
  steps: VerifierStep[]
}

/** Run a subagent plugin (e.g. the Verificador) over what the main agent did since `turnStart`. */
async function runSubagent(plugin: Plugin, chat: Chat, run: Run, emit: Emit, apiKey: string, turnStart: number): Promise<SubagentOutcome> {
  const spec = plugin.subagent!
  const settings = getSettings()
  const name = pick(spec.name)
  const canRun = spec.tools === 'all'
  const tools = TOOLS.filter(t => t.kind === 'read' || (canRun && t.kind === 'exec'))
  const allowedKinds = (kind: ToolKind) => kind === 'read' || (canRun && kind === 'exec')
  const steps: VerifierStep[] = []
  let toolCalls = 0
  const status = () => emit({ type: 'verifier', chatId: chat.id, status: 'running', name, steps: [...steps] })
  status()

  // The subagent works on a separate scratch conversation; only its report reaches the chat.
  const scratch: Chat = { ...chat, messages: [{ role: 'user', content: [{ type: 'text', text: brief(chat, turnStart) }] }] }
  const system = subagentPrompt({ name, instructions: pick(spec.instructions), workspace: chat.workspace, access: settings.access, canRun, language: settings.language })
  const silent: Emit = event => {
    // Approvals still reach the interface; streaming of the scratch conversation does not.
    if (event.type === 'approval' || event.type === 'approval-done') emit(event)
  }

  for (let step = 0; step < MAX_SUBAGENT_STEPS; step++) {
    const modelId = activeModelId(settings)
    const window = modelWindow(modelId)
    const result = await streamAgentProvider(apiKey, {
      model: modelId,
      system,
      messages: toWire(fitHistory(scratch.messages, window.budgetChars, false), modelId),
      tools: tools.map(t => t.schema),
      effort: settings.effort === 'max' ? 'max' : 'high',
      maxTokens: Math.min(window.maxTokens, 8_000),
    }, run.controller.signal)
    scratch.messages.push({ role: 'assistant', content: result.content, meta: { model: modelId }, ...(result.providerOutputItems?.length ? { providerOutputItems: result.providerOutputItems } : {}) })
    const uses = result.content.filter((b): b is ToolUseBlock => b.type === 'tool_use')
    if (uses.length === 0 || result.stopReason !== 'tool_use') {
      return parseReviewerVerdict(lastText(scratch.messages.at(-1)), steps, tr('El subagente no dio un veredicto válido al final del informe.', 'The subagent did not provide a valid verdict at the end of its report.'))
    }
    const results: ToolResultBlock[] = []
    for (const use of uses) {
      if (run.controller.signal.aborted) throw new ApiError(tr('Cancelado', 'Cancelled'), 'ABORTED')
      if (toolCalls >= MAX_SUBAGENT_TOOL_CALLS) {
        return {
          verdict: 'error',
          report: tr(
            `La revisión alcanzó el límite de ${MAX_SUBAGENT_TOOL_CALLS} llamadas a herramientas.`,
            `The review reached its limit of ${MAX_SUBAGENT_TOOL_CALLS} tool calls.`,
          ),
          steps,
        }
      }
      toolCalls++
      steps.push({ tool: use.name, summary: describeTool(use.name, use.input) })
      status()
      const { block } = await executeTool(scratch, run, silent, use, allowedKinds, true)
      if (run.controller.signal.aborted) throw new ApiError(tr('Cancelado', 'Cancelled'), 'ABORTED')
      results.push(block)
    }
    scratch.messages.push({ role: 'user', content: results })
  }
  return {
    verdict: 'error',
    report: tr('El subagente no terminó la revisión en el número de pasos permitido.', 'The subagent did not finish the review within the allowed number of steps.'),
    steps,
  }
}

/** What the subagent needs to know: the request and everything the agent did for it. */
function brief(chat: Chat, turnStart: number): string {
  const request = chat.messages[turnStart]
  // The first text block is the user's actual prompt. File text blocks are
  // added below with explicit per-file and aggregate limits; including them
  // through lastText() here would bypass those limits and duplicate content.
  const requestText = request?.content.find((block): block is TextBlock => block.type === 'text')?.text.trim()
  const lines: string[] = ['# Petición del usuario', requestText || '(sin texto)']
  const files = request?.meta?.attachments?.map(a => a.name) ?? []
  if (files.length) lines.push(`Archivos adjuntos: ${files.join(', ')}`)
  // Include text attachment contents, not just their filenames, so reviewers can
  // verify changes against the actual supplied source. Keep each excerpt bounded.
  const attachedText = request?.content
    .filter((block): block is TextBlock => block.type === 'text')
    .slice(1) ?? []
  // Bound the aggregate attachment context as well as each individual excerpt.
  // Large batches of individually small files must not crowd out the actual review.
  const MAX_ATTACHMENT_REVIEW_CHARS = 12_000
  let remainingAttachmentChars = MAX_ATTACHMENT_REVIEW_CHARS
  for (const [index, block] of attachedText.entries()) {
    if (remainingAttachmentChars <= 0) {
      lines.push('', `[Se omitieron ${attachedText.length - index} adjuntos de texto adicionales por el límite de contexto.] `)
      break
    }
    const excerpt = block.text.slice(0, Math.min(4_000, remainingAttachmentChars))
    lines.push('', `## Contenido del adjunto de texto ${index + 1}`, excerpt)
    remainingAttachmentChars -= excerpt.length
    if (excerpt.length < block.text.length) {
      lines.push('[Contenido truncado para mantener breve el informe de revisión.]')
    }
  }
  lines.push('', '# Lo que hizo el agente principal')
  for (const message of chat.messages.slice(turnStart + 1)) {
    for (const block of message.content) {
      if (block.type === 'text' && message.role === 'assistant' && block.text.trim()) {
        lines.push(`Agente: ${block.text.trim().slice(0, 4_000)}`)
      } else if (block.type === 'tool_use') {
        const input = JSON.stringify(block.input)
        lines.push(`→ ${block.name}: ${input.length > 1_500 ? `${input.slice(0, 1_500)}…` : input}`)
      } else if (block.type === 'tool_result') {
        const out = block.content.map(c => (c.type === 'text' ? c.text : '[imagen]')).join('\n')
        lines.push(`  ${block.is_error ? 'ERROR' : 'resultado'}: ${out.length > 2_000 ? `${out.slice(0, 2_000)}…` : out}`)
      } else if (block.type === 'text' && message.meta?.kind === 'verifier') {
        lines.push(`(Revisión anterior) ${block.text.slice(0, 2_000)}`)
      }
    }
  }
  lines.push('', `Carpeta de trabajo: ${chat.workspace}`, 'Revisa este trabajo ahora.')
  const report = lines.join('\n')
  const MAX_REVIEW_BRIEF_CHARS = 48_000
  if (report.length <= MAX_REVIEW_BRIEF_CHARS) return report

  // Preserve the initial request and the latest actions/instructions when a
  // long tool session would otherwise create an oversized reviewer prompt.
  const headChars = 34_000
  const tailChars = MAX_REVIEW_BRIEF_CHARS - headChars
  return [
    report.slice(0, headChars),
    '\n\n[Se omitió parte del historial intermedio para limitar el tamaño de la revisión.]\n\n',
    report.slice(-tailChars),
  ].join('')
}

async function makeTitle(chat: Chat, emit: Emit, apiKey: string): Promise<void> {
  const first = lastText(chat.messages.find(m => m.role === 'user'))
  const fallback = first.replace(/\s+/g, ' ').slice(0, 48) || tr('Nuevo chat', 'New chat')
  let title = fallback
  try {
    const titleResult = await streamAgentProvider(apiKey, { model: getSettings().model, system: TITLE_SYSTEM, messages: [{ role: 'user', content: [{ type: 'text', text: first.slice(0, 1_500) }] }], effort: 'off', maxTokens: 60 }, AbortSignal.timeout(20_000))
    const generated = titleResult.content.filter((b): b is TextBlock => b.type === 'text').map(b => b.text).join('').trim()
    const clean = generated.replace(/^["'«]|["'».]$/g, '').split('\n')[0]!.trim()
    if (clean && clean.length <= 80) title = clean
  } catch {
    // keep the fallback title
  }
  chat.title = title
  chats.save(chat)
  emit({ type: 'title', chatId: chat.id, title })
}

// ── entry point ─────────────────────────────────────────────────────────────

export async function send(chatId: string, input: SendInput, emit: Emit): Promise<void> {
  if (runs.has(chatId)) throw new Error(tr('Este chat ya está trabajando.', 'This chat is already working.'))
  const chat = chats.load(chatId)
  if (!chat) throw new Error(tr('No se encontró el chat.', 'Chat not found.'))
  const settings = getSettings()
  const apiKey = (settings.providerMode === 'openai-compatible' ? getProviderCredential('openai-compatible') : settings.providerMode === 'anthropic' ? getProviderCredential('anthropic') : settings.providerMode === 'gemini' ? getProviderCredential('gemini') : settings.providerMode === 'xai' ? getProviderCredential('xai') : getApiKey()) ?? ''

  if (!chats.isSaved(chat.id)) chat.workspace = workspaceOf(settings)
  fs.mkdirSync(chat.workspace, { recursive: true })

  repairHistory(chat)
  const turnStart = chat.messages.length
  pushMessage(chat, emit, buildUserMessage(input))

  if (!apiKey && !isLocal(settings.model)) {
    addNotice(chat, emit, {
      type: 'error',
      afterIndex: turnStart,
      message: tr('Conecta Wicked AI en Ajustes → Conexión para empezar a usarlo.', 'Connect Wicked AI in Settings → Connection to start using it.'),
    })
    chats.save(chat)
    return
  }
  if (input.attachments.some(a => a.kind === 'image') && settings.providerMode !== 'openai-compatible' && settings.providerMode !== 'anthropic' && settings.providerMode !== 'gemini' && settings.providerMode !== 'xai' && !supportsVision(settings.model)) {
    addNotice(chat, emit, {
      type: 'error',
      afterIndex: turnStart,
      message: tr(
        'Este modelo no puede ver imágenes. Cambia a Wicked AI V4.1 Flash en el selector de modelo.',
        'This model cannot see images. Switch to Wicked AI V4.1 Flash in the model picker.',
      ),
    })
    chats.save(chat)
    return
  }

  const run: Run = { controller: new AbortController(), approvals: new Map() }
  runs.set(chat.id, run)
  emit({ type: 'busy', chatId: chat.id, busy: true })
  const needsTitle = !chat.title
  chat.taskProgress = startTaskProgress()
  chats.save(chat)
  emit({ type: 'task-progress', chatId: chat.id, progress: chat.taskProgress })

  try {
    const plugins = activePlugins()
    const subagents = plugins.filter(p => p.type === 'subagent' && p.subagent)
    const web = /p[aá]gina|sitio|landing|portfolio|portafolio|website|\bweb\b|html|interfaz/i.test(input.text)
    let fixRounds = 0
    let changed = false
    let tight = false
    let stepLimitReached = false
    for (let step = 0; ; step++) {
      if (step >= MAX_STEPS) {
        stepLimitReached = true
        addNotice(chat, emit, {
          type: 'error',
          afterIndex: chat.messages.length - 1,
          message: tr(
            `Wicked AI se detuvo tras ${MAX_STEPS} pasos seguidos. Escribe "continúa" si quieres que siga.`,
            `Wicked AI stopped after ${MAX_STEPS} steps in a row. Type "continue" if you want it to keep going.`,
          ),
        })
        break
      }
      const system = systemPrompt({ workspace: chat.workspace, access: getSettings().access, language: getSettings().language, mode: chat.mode, plugins, web })
      let result: MessageResult
      const startedAt = Date.now()
      try {
        result = await callModel(chat, run, emit, apiKey, system, TOOLS, tight)
        tight = false
      } catch (error) {
        // The history still did not fit. Compact harder and retry this step, without telling the user to start over.
        if (error instanceof ApiError && error.code === 'CONTEXT' && !tight) {
          tight = true
          step--
          continue
        }
        throw error
      }
      recordChat(Date.now() - startedAt, result.usage.input, result.usage.output)
      // El modelo local a veces se queda repitiendo el mismo bloque. Se corta,
      // salvo que el usuario haya pedido repetir algo a propósito.
      if (!askedToRepeat(input.text)) {
        for (const block of result.content) {
          if (block.type !== 'text') continue
          const repeated = looping(block.text)
          if (!repeated) continue
          block.text = cutLoop(block.text, repeated).trimEnd()
        }
      }
      pushMessage(chat, emit, { role: 'assistant', content: result.content, meta: { model: activeModelId(getSettings()) }, ...(result.providerOutputItems?.length ? { providerOutputItems: result.providerOutputItems } : {}) })
      if (chat.taskProgress) {
        const checkpointText = result.content
          .filter((block): block is TextBlock => block.type === 'text')
          .map(block => block.text.trim())
          .filter(Boolean)
          .join(' ')
        const toolNames = result.content.filter((block): block is ToolUseBlock => block.type === 'tool_use').map(block => block.name)
        chat.taskProgress = advanceTaskProgress(
          chat.taskProgress,
          toolNames.length ? `Requested tools: ${toolNames.join(', ')}.` : checkpointText,
        )
        chats.save(chat)
        emit({ type: 'task-progress', chatId: chat.id, progress: chat.taskProgress })
      }

      const uses = result.content.filter((b): b is ToolUseBlock => b.type === 'tool_use')
      if (uses.length > 0 && result.stopReason === 'tool_use') {
        const completed = new Map<string, Awaited<ReturnType<typeof executeTool>>>()
        const workflowTasks: WorkflowTask[] = []
        let barrier: string[] = []
        let pendingReads: string[] = []

        // Read-only calls may run together. Every mutation waits for all earlier
        // reads and mutations; later reads wait for that mutation. This preserves
        // read-after-write and write ordering while keeping safe reads concurrent.
        uses.forEach((use, index) => {
          const id = `tool-${index}`
          const tool = findTool(use.name)
          const isReadOnly = tool?.kind === 'read'
          const dependsOn = [...new Set(isReadOnly ? barrier : [...barrier, ...pendingReads])]
          workflowTasks.push({
            id,
            dependsOn,
            async run() {
              const execution = await executeTool(chat, run, emit, use, () => true)
              completed.set(id, execution)
              return execution.meta
            },
          })
          if (isReadOnly) {
            pendingReads.push(id)
          } else {
            barrier = [id]
            pendingReads = []
          }
        })

        const workflow = await runAgentWorkflow(workflowTasks, {
          concurrency: 4,
          signal: run.controller.signal,
        })
        const results: ToolResultBlock[] = []
        uses.forEach((use, index) => {
          const id = `tool-${index}`
          const execution = completed.get(id)
          const taskStatus = workflow.tasks[id]
          const meta: ToolRunMeta = execution?.meta ?? {
            status: taskStatus === 'cancelled' ? 'cancelled' : 'error',
            durationMs: 0,
          }
          const block: ToolResultBlock = execution?.block ?? {
            type: 'tool_result',
            tool_use_id: use.id,
            content: [{
              type: 'text',
              text: workflow.errors[id] ?? (taskStatus === 'cancelled'
                ? tr('Cancelado por el usuario.', 'Cancelled by the user.')
                : tr('La tarea de herramienta no produjo un resultado.', 'The tool task did not produce a result.')),
            }],
            is_error: true,
          }
          chat.toolMeta[use.id] = meta
          if (meta.status === 'ok' && (execution?.kind === 'write' || execution?.kind === 'exec')) changed = true
          results.push(block)
        })
        pushMessage(chat, emit, { role: 'user', content: results })
        if (run.controller.signal.aborted) break
        continue
      }

      if (result.stopReason === 'max_tokens') {
        addNotice(chat, emit, {
          type: 'error',
          afterIndex: chat.messages.length - 1,
          message: tr('La respuesta se cortó por longitud. Escribe "continúa" para seguir.', 'The answer was cut off for length. Type "continue" to keep going.'),
        })
      }

      // The turn is finished: let subagents review it before handing it over.
      let needsFix = false
      for (const plugin of subagents) {
        if (plugin.subagent!.trigger !== 'always' && !changed) continue
        let outcome: SubagentOutcome
        try {
          outcome = await runSubagent(plugin, chat, run, emit, apiKey, turnStart)
        } catch (error) {
          // A reviewer outage is a failed review, not a failed user task or an
          // implicit approval. Preserve cancellation semantics for Stop.
          if (run.controller.signal.aborted) throw error
          const detail = error instanceof Error ? error.message : String(error)
          outcome = {
            verdict: 'error',
            report: tr(
              `La revisión no pudo completarse: ${detail}`,
              `The review could not be completed: ${detail}`,
            ),
            steps: [],
          }
        }
        addNotice(chat, emit, {
          type: 'verifier',
          afterIndex: chat.messages.length - 1,
          name: pick(plugin.subagent!.name),
          verdict: outcome.verdict,
          report: outcome.report,
          steps: outcome.steps,
        })
        if (outcome.verdict === 'fix' && fixRounds < MAX_FIX_ROUNDS) {
          needsFix = true
          pushMessage(chat, emit, {
            role: 'user',
            content: [{
              type: 'text',
              text: tr(
                `<revision subagente="${pick(plugin.subagent!.name)}">\nEl subagente ${pick(plugin.subagent!.name)} revisó tu trabajo y encontró problemas. Corrígelos, vuelve a comprobarlo y después resume al usuario qué arreglaste.\n\n${outcome.report}\n</revision>`,
                `<review subagent="${pick(plugin.subagent!.name)}">\nThe ${pick(plugin.subagent!.name)} subagent reviewed your work and found problems. Fix them, check again, and then tell the user what you fixed.\n\n${outcome.report}\n</review>`,
              ),
            }],
            meta: { kind: 'verifier' },
          })
          break
        }
      }
      if (!needsFix) break
      fixRounds++
      changed = false
    }
    if (chat.taskProgress) {
      chat.taskProgress = finishTaskProgress(
        chat.taskProgress,
        run.controller.signal.aborted || stepLimitReached ? 'paused' : 'completed',
        stepLimitReached ? 'Step limit reached; continue in this conversation to resume from preserved history.' : undefined,
      )
      chats.save(chat)
      emit({ type: 'task-progress', chatId: chat.id, progress: chat.taskProgress })
    }
  } catch (error) {
    const aborted = run.controller.signal.aborted || (error instanceof ApiError && error.code === 'ABORTED')
    if (chat.taskProgress) {
      chat.taskProgress = finishTaskProgress(chat.taskProgress, aborted ? 'paused' : 'failed')
      chats.save(chat)
      emit({ type: 'task-progress', chatId: chat.id, progress: chat.taskProgress })
    }
    if (!aborted) {
      const message = error instanceof Error ? error.message : String(error)
      addNotice(chat, emit, { type: 'error', afterIndex: chat.messages.length - 1, message })
    }
  } finally {
    repairHistory(chat)
    runs.delete(chat.id)
    chats.save(chat)
    emit({ type: 'busy', chatId: chat.id, busy: false })
  }

  if (needsTitle && chat.messages.some(m => m.role === 'assistant')) {
    void makeTitle(chat, emit, apiKey)
  }
}
