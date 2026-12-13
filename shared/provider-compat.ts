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
