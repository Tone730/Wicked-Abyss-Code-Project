import type { ContentBlock } from './types'
export interface GeminiRequest { model: string; system: string; messages: Array<{ role: 'user' | 'assistant'; content: ContentBlock[] }>; tools?: Array<{ name: string; description: string; input_schema: Record<string, unknown> }>; maxTokens: number }
export interface GeminiResult { content: ContentBlock[]; stopReason: string; usage: { input: number; output: number } }
type Part = Record<string, unknown>
type Chunk = { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thoughtSignature?: string; functionCall?: { name?: string; args?: unknown } }> }; finishReason?: string }>; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }

export function toGeminiRequest(request: GeminiRequest): Record<string, unknown> {
  const contents: Array<{ role: 'user' | 'model'; parts: Part[] }> = []
  for (const message of request.messages) {
    const parts: Part[] = []
    for (const block of message.content) {
      if (block.type === 'text' && block.text) parts.push({ text: block.text })
      else if (block.type === 'image') parts.push({ inlineData: { mimeType: block.source.media_type, data: block.source.data } })
      else if (block.type === 'tool_use') parts.push({ functionCall: { name: block.name, args: block.input }, ...(block.providerSignature ? { thoughtSignature: block.providerSignature } : {}) })
      else if (block.type === 'tool_result') {
        const prior = request.messages.flatMap(m => m.content).find((item): item is Extract<ContentBlock, { type: 'tool_use' }> => item.type === 'tool_use' && item.id === block.tool_use_id)
        if (prior) {
          const responseText = block.content.filter((item): item is Extract<ContentBlock, { type: 'text' }> => item.type === 'text').map(item => item.text).join('\n')
          parts.push({ functionResponse: { name: prior.name, response: { content: responseText, isError: Boolean(block.is_error) } } })
        }
      }
    }
    if (!parts.length) continue
    const role = message.role === 'assistant' ? 'model' : 'user'
    const previous = contents.at(-1)
    if (previous?.role === role) previous.parts.push(...parts)
    else contents.push({ role, parts })
  }
  while (contents[0]?.role === 'model') contents.shift()
  return {
    contents,
    systemInstruction: { parts: [{ text: request.system }] },
    generationConfig: { maxOutputTokens: request.maxTokens },
    ...(request.tools?.length ? { tools: [{ functionDeclarations: request.tools.map(tool => ({ name: tool.name, description: tool.description, parameters: tool.input_schema })) }] } : {}),
  }
}

/** Consume Gemini's alt=sse stream, preserving part order and opaque thought signatures. */
export async function consumeGeminiStream(stream: ReadableStream<Uint8Array>, onTextDelta?: (delta: string) => void): Promise<GeminiResult> {
  const reader = stream.getReader(), decoder = new TextDecoder()
  let buffer = '', finishReason = 'end_turn', input = 0, output = 0, stopped = false, callIndex = 0
  const content: ContentBlock[] = []
  let hasToolCalls = false
  const processFrame = (frame: string) => {
    const data = frame.split(/\r?\n/u).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')
    if (!data || data === '[DONE]') { if (data === '[DONE]') stopped = true; return }
    let chunk: Chunk
    try { chunk = JSON.parse(data) as Chunk } catch { throw new Error('Gemini returned malformed streaming data.') }
    input = chunk.usageMetadata?.promptTokenCount ?? input
    output = chunk.usageMetadata?.candidatesTokenCount ?? output
    const candidate = chunk.candidates?.[0]
    if (candidate?.finishReason) finishReason = candidate.finishReason === 'STOP' ? 'end_turn' : candidate.finishReason === 'MAX_TOKENS' ? 'max_tokens' : candidate.finishReason.toLowerCase()
    for (const part of candidate?.content?.parts ?? []) {
      if (typeof part.text === 'string' && part.text) {
        const previous = content.at(-1)
        if (previous?.type === 'text') previous.text += part.text
        else content.push({ type: 'text', text: part.text })
        onTextDelta?.(part.text)
      }
      if (part.functionCall?.name) {
        hasToolCalls = true
        const args = part.functionCall.args && typeof part.functionCall.args === 'object' && !Array.isArray(part.functionCall.args)
          ? part.functionCall.args as Record<string, unknown>
          : typeof part.functionCall.args === 'string'
            ? (() => { try { const parsed: unknown = JSON.parse(part.functionCall!.args as string); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : { __invalid_json: part.functionCall!.args as string } } catch { return { __invalid_json: part.functionCall!.args as string } } })()
            : {}
        content.push({ type: 'tool_use', id: 'gemini-call-' + Date.now() + '-' + callIndex++, name: part.functionCall.name, input: args, ...(part.thoughtSignature ? { providerSignature: part.thoughtSignature } : {}) })
      }
    }
  }
  try {
    while (!stopped) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let match: RegExpExecArray | null
      while ((match = /\r?\n\r?\n/u.exec(buffer))) {
        const frame = buffer.slice(0, match.index)
        buffer = buffer.slice(match.index + match[0].length)
        processFrame(frame)
        if (stopped) break
      }
    }
    buffer += decoder.decode()
    if (!stopped && buffer.trim()) processFrame(buffer)
  } finally { reader.releaseLock() }
  return { content, stopReason: hasToolCalls ? 'tool_use' : finishReason, usage: { input, output } }
}
