import type { ContentBlock, ToolResultBlock, ToolUseBlock } from '../shared/types'

export const XAI_RESPONSES_URL = 'https://api.x.ai/v1/responses'

export interface XaiResponsesMessage {
  role: 'user' | 'assistant'
  content: ContentBlock[]
  /** Exact output items from the preceding xAI response, including reasoning items. */
  providerOutputItems?: Record<string, unknown>[]
}

export interface XaiResponsesRequest {
  model: string
  system: string
  messages: XaiResponsesMessage[]
  tools?: Array<{ name: string; description: string; input_schema: Record<string, unknown> }>
  maxTokens: number
  /** Provider-hosted search tools are opt-in because they may incur usage charges. */
  webSearch?: boolean
  xSearch?: boolean
}

export interface XaiResponsesWireRequest {
  model: string
  instructions: string
  input: Array<Record<string, unknown>>
  stream: true
  max_output_tokens: number
  tools?: Array<Record<string, unknown>>
}

export interface XaiResponsesResult {
  content: ContentBlock[]
  stopReason: string
  usage: { input: number; output: number }
  /** Must be persisted and replayed verbatim to preserve xAI reasoning/tool context. */
  providerOutputItems: Record<string, unknown>[]
}

function textBlocks(blocks: ContentBlock[]): string {
  return blocks.filter((block): block is Extract<ContentBlock, { type: 'text' }> => block.type === 'text')
    .map(block => block.text).join('')
}

function inputImage(block: Extract<ContentBlock, { type: 'image' }>): Record<string, unknown> {
  return { type: 'input_image', image_url: `data:${block.source.media_type};base64,${block.source.data}` }
}

function functionOutput(block: ToolResultBlock): Record<string, unknown> {
  const text = block.content.map(part => part.type === 'text' ? part.text : '[image tool output]').join('\n')
  return { type: 'function_call_output', call_id: block.tool_use_id, output: text }
}

/** Convert app messages to the xAI Responses input format. Existing xAI output items are replayed unchanged. */
export function toXaiResponsesRequest(request: XaiResponsesRequest): XaiResponsesWireRequest {
  const input: Array<Record<string, unknown>> = []
  for (const message of request.messages) {
    if (message.role === 'assistant' && message.providerOutputItems?.length) {
      input.push(...message.providerOutputItems)
      continue
    }
    const results = message.content.filter((block): block is ToolResultBlock => block.type === 'tool_result')
    if (message.role === 'user') input.push(...results.map(functionOutput))
    const regular = message.content.filter(block => block.type !== 'tool_result' && block.type !== 'thinking')
    if (!regular.length) continue
    if (message.role === 'assistant') {
      const calls = regular.filter((block): block is ToolUseBlock => block.type === 'tool_use')
      const text = textBlocks(regular)
      if (text) input.push({ role: 'assistant', content: [{ type: 'output_text', text }] })
      for (const call of calls) {
        input.push({ type: 'function_call', call_id: call.id, name: call.name, arguments: JSON.stringify(call.input) })
      }
      continue
    }
    const content = regular.flatMap(block => {
      if (block.type === 'text') return [{ type: 'input_text', text: block.text }]
      if (block.type === 'image') return [inputImage(block)]
      return []
    })
    if (content.length) input.push({ role: 'user', content })
  }

  const tools: Array<Record<string, unknown>> = (request.tools ?? []).map(tool => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.input_schema,
  }))
  if (request.webSearch) tools.push({ type: 'web_search' })
  if (request.xSearch) tools.push({ type: 'x_search' })

  return {
    model: request.model,
    instructions: request.system,
    input,
    stream: true,
    max_output_tokens: request.maxTokens,
    ...(tools.length ? { tools } : {}),
  }
}

function parseObject(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

/** Extract only provider-supplied HTTPS citations; never infer or invent source URLs. */
export function formatXaiUrlCitations(outputItems: Record<string, unknown>[]): string {
  const citations = new Map<string, string>()
  for (const item of outputItems) {
    if (item.type !== 'message' || !Array.isArray(item.content)) continue
    for (const rawContent of item.content) {
      const content = parseObject(rawContent)
      if (!Array.isArray(content?.annotations)) continue
      for (const rawAnnotation of content.annotations) {
        const annotation = parseObject(rawAnnotation)
        if (annotation?.type !== 'url_citation' || typeof annotation.url !== 'string') continue
        let url: URL
        try { url = new URL(annotation.url) } catch { continue }
        if (url.protocol !== 'https:') continue
        const href = url.toString().replaceAll('(', '%28').replaceAll(')', '%29').replaceAll(' ', '%20')
        const rawTitle = typeof annotation.title === 'string' ? annotation.title : url.hostname
        const title = rawTitle.replace(/[\[\]\\\r\n]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 180) || url.hostname
        if (!citations.has(href)) citations.set(href, title)
        if (citations.size >= 12) break
      }
      if (citations.size >= 12) break
    }
    if (citations.size >= 12) break
  }
  if (citations.size === 0) return ''
  return '\n\nSources\n' + [...citations].map(([url, title]) => `- [${title}](${url})`).join('\n')
}

/** Consume xAI Responses SSE. Raw output items are returned for exact follow-up context replay. */
export async function consumeXaiResponsesStream(
  stream: ReadableStream<Uint8Array>,
  onTextDelta?: (delta: string) => void,
): Promise<XaiResponsesResult> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let done = false
  let text = ''
  let status = 'completed'
  let usage = { input: 0, output: 0 }
  const outputItems = new Map<number, Record<string, unknown>>()
  const toolArguments = new Map<number, string>()
  const toolBlocks = new Map<number, ToolUseBlock>()

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/u)
    const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
    if (!data || data === '[DONE]') return
    let event: Record<string, unknown>
    try { event = JSON.parse(data) as Record<string, unknown> }
    catch { throw new Error('xAI returned malformed Responses streaming data.') }
    const type = typeof event.type === 'string' ? event.type : ''
    if (type === 'response.output_text.delta' && typeof event.delta === 'string') {
      text += event.delta
      onTextDelta?.(event.delta)
    } else if (type === 'response.output_item.added' || type === 'response.output_item.done') {
      const item = parseObject(event.item)
      if (item && typeof event.output_index === 'number') {
        const index = event.output_index
        outputItems.set(index, item)
        if (item.type === 'function_call' && typeof item.call_id === 'string' && typeof item.name === 'string') {
          const args = typeof item.arguments === 'string' ? item.arguments : toolArguments.get(index) ?? '{}'
          toolArguments.set(index, args)
          let parsed: Record<string, unknown>
          try { parsed = parseObject(JSON.parse(args)) ?? { __invalid_json: args } }
          catch { parsed = { __invalid_json: args } }
          toolBlocks.set(index, { type: 'tool_use', id: item.call_id, name: item.name, input: parsed })
        }
      }
    } else if (type === 'response.function_call_arguments.delta' && typeof event.delta === 'string' && typeof event.output_index === 'number') {
      const index = event.output_index
      toolArguments.set(index, (toolArguments.get(index) ?? '') + event.delta)
    } else if (type === 'response.completed' || type === 'response.incomplete') {
      const response = parseObject(event.response)
      if (response) {
        status = type === 'response.completed' ? 'completed' : 'incomplete'
        const responseUsage = parseObject(response.usage)
        usage = {
          input: typeof responseUsage?.input_tokens === 'number' ? responseUsage.input_tokens : 0,
          output: typeof responseUsage?.output_tokens === 'number' ? responseUsage.output_tokens : 0,
        }
        if (Array.isArray(response.output)) {
          response.output.forEach((raw, index) => {
            const item = parseObject(raw)
            if (!item) return
            outputItems.set(index, item)
            if (item.type === 'function_call' && typeof item.call_id === 'string' && typeof item.name === 'string') {
              const args = typeof item.arguments === 'string' ? item.arguments : toolArguments.get(index) ?? '{}'
              toolArguments.set(index, args)
              let parsed: Record<string, unknown>
              try { parsed = parseObject(JSON.parse(args)) ?? { __invalid_json: args } }
              catch { parsed = { __invalid_json: args } }
              toolBlocks.set(index, { type: 'tool_use', id: item.call_id, name: item.name, input: parsed })
            }
          })
        }
      }
      done = true
    } else if (type === 'response.failed' || type === 'error') {
      const response = parseObject(event.response)
      const error = parseObject(event.error) ?? parseObject(response?.error)
      const message = typeof error?.message === 'string' ? error.message : 'xAI Responses request failed.'
      throw new Error(message)
    }
  }

  try {
    while (!done) {
      const chunk = await reader.read()
      if (chunk.done) break
      buffer += decoder.decode(chunk.value, { stream: true })
      let boundary: number
      while ((boundary = buffer.search(/\r?\n\r?\n/u)) !== -1) {
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/u)?.[0] ?? '\n\n'
        processFrame(buffer.slice(0, boundary))
        buffer = buffer.slice(boundary + separator.length)
        if (done) break
      }
    }
    buffer += decoder.decode()
    if (!done && buffer.trim()) processFrame(buffer)
  } finally {
    reader.releaseLock()
  }

  const orderedOutputItems = [...outputItems.entries()].sort((a, b) => a[0] - b[0]).map(([, item]) => item)
  const citations = formatXaiUrlCitations(orderedOutputItems)
  const content: ContentBlock[] = []
  if (text || citations) content.push({ type: 'text', text: text + citations })
  for (const [index, block] of [...toolBlocks.entries()].sort((a, b) => a[0] - b[0])) {
    const args = toolArguments.get(index)
    if (args !== undefined) {
      try { block.input = parseObject(JSON.parse(args)) ?? { __invalid_json: args } }
      catch { block.input = { __invalid_json: args } }
    }
    content.push(block)
  }
  return {
    content,
    stopReason: status === 'incomplete' ? 'max_tokens' : toolBlocks.size ? 'tool_use' : 'end_turn',
    usage,
    providerOutputItems: orderedOutputItems,
  }
}

export interface XaiResponsesTransportOptions {
  apiKey: string
  request: XaiResponsesRequest
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onTextDelta?: (delta: string) => void
}

/** Fixed-origin xAI Responses transport; redirects are rejected to protect the bearer credential. */
export async function streamXaiResponses(options: XaiResponsesTransportOptions): Promise<XaiResponsesResult> {
  if (!options.apiKey.trim()) throw new Error('An xAI API key is required.')
  if (!/^[a-zA-Z0-9._-]{1,200}$/u.test(options.request.model)) throw new Error('Enter a valid Grok model identifier.')
  const fetchImpl = options.fetchImpl ?? fetch
  const response = await fetchImpl(XAI_RESPONSES_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'text/event-stream',
      authorization: `Bearer ${options.apiKey.trim()}`,
    },
    body: JSON.stringify(toXaiResponsesRequest(options.request)),
    signal: options.signal,
    redirect: 'error',
  })
  if (!response.ok) {
    let detail = ''
    try { detail = (await response.text()).slice(0, 1200).replaceAll(options.apiKey, '[redacted]') } catch { /* empty error body */ }
    throw new Error(`xAI Responses request failed (${response.status}).${detail ? ` ${detail}` : ''}`)
  }
  if (!response.body) throw new Error('xAI Responses response did not include a streaming body.')
  try {
    return await consumeXaiResponsesStream(response.body, options.onTextDelta)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(message.replaceAll(options.apiKey, '[redacted]'))
  }
}
