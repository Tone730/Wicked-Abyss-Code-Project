import { EventSourceParserStream } from 'eventsource-parser/stream'
import type { EventSourceMessage } from 'eventsource-parser'
import type { ContentBlock } from '../shared/types'
import { tr } from './i18n'
import type { Provider } from './providers'
import { ApiError, type MessageRequest, type MessageResult, type StreamHandlers } from './wire'
import { toOpenAiMessages, type Json } from './openai-translate'
import { parseRetryAfter } from './pool'

/**
 * OpenAI Chat Completions client: translates Wicked Abyss's Anthropic-shaped
 * blocks/tools to the OpenAI wire and back, streaming included. This is what
 * lets OpenAI, OpenRouter, Groq, Together, Mistral, xAI, Gemini, Kimi,
 * Ollama, LM Studio and vLLM models run the same agent loop.
 */

function friendlyOpenAi(provider: Provider, status: number, raw: string): ApiError {
  let detail = ''
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } }
    detail = parsed.error?.message ?? ''
  } catch {
    detail = raw.slice(0, 200)
  }
  if (status === 401 || status === 403) {
    return new ApiError(tr(
      `La clave de ${provider.label} no es válida. Revísala en Ajustes → Conexión.`,
      `The ${provider.label} API key is not valid. Check it in Settings → Connection.`,
    ), 'AUTH', status)
  }
  if (status === 402) return new ApiError(tr(`Tu cuenta de ${provider.label} no tiene saldo suficiente.`, `Your ${provider.label} account does not have enough balance.`), 'QUOTA', status)
  if (status === 429) return new ApiError(tr('Demasiadas peticiones seguidas. Espera un momento y vuelve a intentarlo.', 'Too many requests in a row. Wait a moment and try again.'), 'RATE_LIMIT', status)
  if (status >= 500) return new ApiError(tr('El servidor del modelo está saturado o caído. Vuelve a intentarlo en un rato.', 'The model server is overloaded or down. Try again in a while.'), 'SERVER', status)
  if (/context|too long|maximum.*tokens/i.test(detail)) {
    return new ApiError(tr('La conversación es demasiado larga para el modelo. Empieza un chat nuevo.', 'The conversation is too long for the model. Start a new chat.'), 'CONTEXT', status)
  }
  const suffix = detail ? `: ${detail}` : ''
  return new ApiError(tr(`El modelo rechazó la petición (${status})${suffix}`, `The model rejected the request (${status})${suffix}`), 'INVALID_REQUEST', status)
}

const STOP_MAP: Record<string, string> = {
  stop: 'end_turn',
  tool_calls: 'tool_use',
  function_call: 'tool_use',
  length: 'max_tokens',
  content_filter: 'stop_sequence',
}

export async function streamOpenAi(
  provider: Provider,
  apiKey: string,
  wireModel: string,
  req: MessageRequest,
  signal: AbortSignal,
  handlers: StreamHandlers = {},
): Promise<MessageResult> {
  let res: Response
  try {
    res = await fetch(`${provider.baseUrl.replace(/\/+$/u, '')}/chat/completions`, {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        'content-type': 'application/json',
        'accept': 'text/event-stream',
        ...apiKey ? { authorization: `Bearer ${apiKey}` } : {},
        ...provider.id === 'openrouter' ? { 'x-title': 'Wicked Abyss' } : {},
      },
      body: JSON.stringify((() => {
        const body = toOpenAiMessages(req, wireModel)
        if (provider.id === 'venice' || provider.id === 'abliteration') delete body.stream_options
        // Jamba caps max_tokens at 4096.
        if (provider.id === 'ai21' && typeof body.max_tokens === 'number') body.max_tokens = Math.min(body.max_tokens, 4096)
        return body
      })()),
    })
  } catch (error) {
    if (signal.aborted) throw new ApiError(tr('Cancelado', 'Cancelled'), 'ABORTED')
    const message = error instanceof Error ? error.message : String(error)
    throw new ApiError(tr(
      provider.keyless
        ? `No se pudo conectar con ${provider.label} (${message}). ¿Está en marcha el servidor local?`
        : `No se pudo conectar con ${provider.label} (${message}). Revisa tu conexión a internet.`,
      provider.keyless
        ? `Could not reach ${provider.label} (${message}). Is the local server running?`
        : `Could not reach ${provider.label} (${message}). Check your internet connection.`,
    ), 'NETWORK')
  }
  if (!res.ok || !res.body) {
    const error = friendlyOpenAi(provider, res.status, await res.text().catch(() => ''))
    error.retryAfterMs = parseRetryAfter(res.headers.get('retry-after'))
    throw error
  }

  const blocks: ContentBlock[] = []
  const toolBlocks = new Map<number, number>() // openai tool index -> block index
  const toolJson = new Map<number, string>()
  let textIndex = -1
  let thinkingIndex = -1
  let stopReason = ''
  const usage = { input: 0, output: 0 }

  const ensureText = (): number => {
    if (textIndex < 0) {
      textIndex = blocks.length
      blocks.push({ type: 'text', text: '' })
      handlers.onBlockStart?.(textIndex, { type: 'text', text: '' })
    }
    return textIndex
  }
  const ensureThinking = (): number => {
    if (thinkingIndex < 0) {
      thinkingIndex = blocks.length
      blocks.push({ type: 'thinking', thinking: '' })
      handlers.onBlockStart?.(thinkingIndex, { type: 'thinking', thinking: '' })
    }
    return thinkingIndex
  }

  try {
    const events = res.body
      .pipeThrough(new TextDecoderStream())
      .pipeThrough(new EventSourceParserStream()) as unknown as AsyncIterable<EventSourceMessage>
    for await (const frame of events) {
      if (!frame.data || frame.data === '[DONE]') continue
      let event: Json
      try {
        event = JSON.parse(frame.data) as Json
      } catch {
        continue
      }
      if (event.error) {
        const err = new ApiError(
          String(event.error.message || tr('El modelo devolvió un error.', 'The model returned an error.')),
          'STREAM',
        ) as ApiError & { started?: boolean }
        err.started = blocks.length > 0
        throw err
      }
      if (event.usage) {
        usage.input = event.usage.prompt_tokens ?? usage.input
        usage.output = event.usage.completion_tokens ?? usage.output
      }
      const choice = event.choices?.[0]
      if (!choice) continue
      if (choice.finish_reason) stopReason = STOP_MAP[choice.finish_reason] ?? choice.finish_reason
      const delta = choice.delta ?? {}
      const reasoning = delta.reasoning_content ?? delta.reasoning
      if (typeof reasoning === 'string' && reasoning) {
        const index = ensureThinking()
        const block = blocks[index] as Extract<ContentBlock, { type: 'thinking' }>
        block.thinking += reasoning
        handlers.onDelta?.(index, reasoning)
      }
      if (typeof delta.content === 'string' && delta.content) {
        const index = ensureText()
        const block = blocks[index] as Extract<ContentBlock, { type: 'text' }>
        block.text += delta.content
        handlers.onDelta?.(index, delta.content)
      }
      for (const call of delta.tool_calls ?? []) {
        const toolIndex = typeof call.index === 'number' ? call.index : toolBlocks.size
        let index = toolBlocks.get(toolIndex)
        if (index === undefined) {
          index = blocks.length
          toolBlocks.set(toolIndex, index)
          blocks.push({
            type: 'tool_use',
            id: call.id || `call_${toolIndex}`,
            name: call.function?.name ?? '',
            input: {},
          })
          handlers.onBlockStart?.(index, structuredClone(blocks[index]!))
        }
        const block = blocks[index] as Extract<ContentBlock, { type: 'tool_use' }>
        if (call.id) block.id = call.id
        if (call.function?.name) block.name = call.function.name
        const args = call.function?.arguments
        if (typeof args === 'string' && args) {
          toolJson.set(index, (toolJson.get(index) ?? '') + args)
          handlers.onDelta?.(index, args)
        }
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (signal.aborted) throw new ApiError(tr('Cancelado', 'Cancelled'), 'ABORTED')
    const err = new ApiError(
      tr('La respuesta del modelo se cortó antes de terminar.', 'The model answer was cut off before it finished.'),
      'NETWORK',
    ) as ApiError & { started?: boolean }
    err.started = blocks.length > 0
    throw err
  }

  for (const [index, json] of toolJson) {
    const block = blocks[index] as Extract<ContentBlock, { type: 'tool_use' }>
    try {
      const parsed = json.trim() ? JSON.parse(json) : {}
      block.input = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      block.input = { __invalid_json: json }
    }
  }
  if (!stopReason) stopReason = blocks.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn'
  return { content: blocks, stopReason, usage }
}

/** Model ids a provider key can use (GET /models), for connection checks. */
export async function listProviderModels(provider: Provider, apiKey: string): Promise<string[]> {
  const res = await fetch(`${provider.baseUrl.replace(/\/+$/u, '')}/models`, {
    redirect: 'error',
    headers: { accept: 'application/json', ...apiKey ? { authorization: `Bearer ${apiKey}` } : {} },
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw friendlyOpenAi(provider, res.status, await res.text().catch(() => ''))
  const json = (await res.json()) as { data?: { id?: unknown }[] }
  return (json.data ?? []).map(m => m.id).filter((id): id is string => typeof id === 'string')
}
