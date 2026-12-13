import type { ContentBlock } from './types'

export interface CompatibleWireMessage {
  role: 'user' | 'assistant'
  content: ContentBlock[]
}

export interface CompatibleTool {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface CompatibleRequest {
  model: string
  system: string
  messages: CompatibleWireMessage[]
  tools?: CompatibleTool[]
  maxTokens: number
  temperature?: number
}

export interface CompatibleChatRequest {
  model: string
  stream: true
  stream_options: { include_usage: true }
  max_tokens: number
  messages: Array<Record<string, unknown>>
  tools?: Array<Record<string, unknown>>
  temperature?: number
}

export interface CompatibleChatResponse {
  choices?: Array<{
    finish_reason?: string | null
    message?: {
      content?: string | Array<{ type?: string; text?: string }>
      tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: string } }>
    }
  }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

function textOf(blocks: ContentBlock[]): string {
  return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text).join('')
}

function contentParts(blocks: Array<Extract<ContentBlock, { type: 'text' | 'image' }>>): Array<Record<string, unknown>> {
  return blocks.flatMap(block => block.type === 'text'
    ? [{ type: 'text', text: block.text }]
    : [imagePart(block)])
}

/** Validate an OpenAI-compatible endpoint without permitting credential or non-HTTP URL tricks. */
export function normalizeCompatibleBaseUrl(input: string): string {
  let url: URL
  try {
    url = new URL(input.trim())
  } catch {
    throw new Error('Enter a valid provider base URL.')
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1'
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new Error('Provider URLs must use HTTPS; HTTP is allowed only for localhost.')
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error('Provider URL must not contain credentials, query parameters, or a fragment.')
  }
  return url.toString().replace(/\/+$/u, '')
}

function imagePart(block: Extract<ContentBlock, { type: 'image' }>): Record<string, unknown> {
  const source = block.source
  return {
    type: 'image_url',
    image_url: { url: `data:${source.media_type};base64,${source.data}` },
  }
}

/** Convert the app's provider-neutral conversation into Chat Completions wire format. */
export function toCompatibleChatRequest(request: CompatibleRequest): CompatibleChatRequest {
  const messages: Array<Record<string, unknown>> = [{ role: 'system', content: request.system }]
  for (const message of request.messages) {
    const toolResults = message.content.filter((block): block is Extract<ContentBlock, { type: 'tool_result' }> => block.type === 'tool_result')
    const regular = message.content.filter(block => block.type !== 'tool_result' && block.type !== 'thinking')
    if (message.role === 'user' && toolResults.length) {
      for (const result of toolResults) {
        const parts = contentParts(result.content)
        messages.push({ role: 'tool', tool_call_id: result.tool_use_id, content: parts.length === 1 && parts[0]?.type === 'text' ? parts[0].text : parts })
      }
    }
    if (!regular.length) continue
    if (message.role === 'assistant') {
      const calls = regular.filter((block): block is Extract<ContentBlock, { type: 'tool_use' }> => block.type === 'tool_use')
      const content = textOf(regular)
      messages.push({
        role: 'assistant',
        ...(content ? { content } : {}),
        ...(calls.length ? { tool_calls: calls.map(call => ({
          id: call.id,
          type: 'function',
          function: { name: call.name, arguments: JSON.stringify(call.input) },
        })) } : {}),
      })
      continue
    }
    const parts = contentParts(regular.filter((block): block is Extract<ContentBlock, { type: 'text' | 'image' }> => block.type === 'text' || block.type === 'image'))
    messages.push({ role: 'user', content: parts.length === 1 && parts[0]?.type === 'text' ? parts[0].text : parts })
  }

  return {
    model: request.model,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: request.maxTokens,
    messages,
    ...(request.tools?.length ? {
      tools: request.tools.map(tool => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
      })),
    } : {}),
    ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
  }
}

/** Normalize a completed Chat Completions response into the app's content-block model. */
export function fromCompatibleChatResponse(response: CompatibleChatResponse): {
  content: ContentBlock[]
  stopReason: string
  usage: { input: number; output: number }
} {
  const choice = response.choices?.[0]
  const content: ContentBlock[] = []
  const raw = choice?.message?.content
  const text = typeof raw === 'string' ? raw
    : Array.isArray(raw) ? raw.filter(part => part.type === 'text').map(part => part.text ?? '').join('')
      : ''
  if (text) content.push({ type: 'text', text })
  for (const call of choice?.message?.tool_calls ?? []) {
    if (!call.id || !call.function?.name) continue
    let input: Record<string, unknown> = {}
    try {
      const parsed: unknown = JSON.parse(call.function.arguments ?? '{}')
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) input = parsed as Record<string, unknown>
    } catch {
      input = { __invalid_json: call.function.arguments ?? '' }
    }
    content.push({ type: 'tool_use', id: call.id, name: call.function.name, input })
  }
  const finish = choice?.finish_reason
  return {
    content,
    stopReason: finish === 'tool_calls' ? 'tool_use' : finish === 'length' ? 'max_tokens' : finish ?? 'end_turn',
    usage: {
      input: response.usage?.prompt_tokens ?? 0,
      output: response.usage?.completion_tokens ?? 0,
    },
  }
}

export interface CompatibleStreamChunk {
  choices?: Array<{
    delta?: {
      content?: string | Array<{ type?: string; text?: string }>
      tool_calls?: Array<{
        index: number
        id?: string
        function?: { name?: string; arguments?: string }
      }>
    }
    finish_reason?: string | null
  }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}

export async function consumeCompatibleChatStream(
  stream: ReadableStream<Uint8Array>,
  onTextDelta?: (delta: string) => void,
): Promise<ReturnType<typeof fromCompatibleChatResponse>> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let stopped = false
  let text = ''
  let finishReason: string | null = null
  let usage: CompatibleStreamChunk['usage']
  const calls = new Map<number, { id: string; name: string; arguments: string }>()

  const processFrame = (frame: string) => {
    const data = frame.split(/\\r?\\n/u)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart())
      .join('\\n')
    if (!data || data === '[DONE]') {
      if (data === '[DONE]') stopped = true
      return
    }
    let chunk: CompatibleStreamChunk
    try {
      chunk = JSON.parse(data) as CompatibleStreamChunk
    } catch {
      throw new Error('Provider returned malformed streaming data.')
    }
    if (chunk.usage) usage = chunk.usage
    const choice = chunk.choices?.[0]
    if (choice?.finish_reason) finishReason = choice.finish_reason
    const content = choice?.delta?.content
    const delta = typeof content === 'string' ? content
      : Array.isArray(content) ? content.filter(part => part.type === 'text').map(part => part.text ?? '').join('')
        : ''
    if (delta) {
      text += delta
      onTextDelta?.(delta)
    }
    for (const part of choice?.delta?.tool_calls ?? []) {
      const existing = calls.get(part.index) ?? { id: '', name: '', arguments: '' }
      if (part.id) existing.id = part.id
      if (part.function?.name) existing.name += part.function.name
      if (part.function?.arguments) existing.arguments += part.function.arguments
      calls.set(part.index, existing)
    }
  }

  try {
    while (!stopped) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let boundary: number
      while ((boundary = buffer.search(/\\r?\\n\\r?\\n/u)) !== -1) {
        const frame = buffer.slice(0, boundary)
        const separator = buffer.slice(boundary).match(/^\\r?\\n\\r?\\n/u)?.[0] ?? '\\n\\n'
        buffer = buffer.slice(boundary + separator.length)
        processFrame(frame)
        if (stopped) break
      }
    }
    buffer += decoder.decode()
    if (!stopped && buffer.trim()) processFrame(buffer)
  } finally {
    reader.releaseLock()
  }

  const content: ContentBlock[] = []
  if (text) content.push({ type: 'text', text })
  for (const [, call] of [...calls.entries()].sort((a, b) => a[0] - b[0])) {
    if (!call.id || !call.name) continue
    let input: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(call.arguments || '{}')
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Tool arguments must be an object.')
      input = parsed as Record<string, unknown>
    } catch {
      input = { __invalid_json: call.arguments }
    }
    content.push({ type: 'tool_use', id: call.id, name: call.name, input })
  }
  return {
    content,
    stopReason: finishReason === 'tool_calls' ? 'tool_use' : finishReason === 'length' ? 'max_tokens' : finishReason ?? 'end_turn',
    usage: { input: usage?.prompt_tokens ?? 0, output: usage?.completion_tokens ?? 0 },
  }
}
