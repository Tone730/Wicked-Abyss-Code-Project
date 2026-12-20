import type { ContentBlock } from '../shared/types'
import type { MessageRequest } from './wire'

/** Pure Anthropic-blocks -> OpenAI Chat Completions translation (unit-tested). */

export type Json = Record<string, any>

/** Anthropic blocks -> OpenAI messages (tool results become role:"tool"). */
export function toOpenAiMessages(req: MessageRequest, wireModel: string): Json {
  const messages: Json[] = []
  if (req.system) messages.push({ role: 'system', content: req.system })
  for (const message of req.messages) {
    if (message.role === 'assistant') {
      const text = message.content
        .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
        .map(b => b.text).join('')
      const toolCalls = message.content
        .filter((b): b is Extract<ContentBlock, { type: 'tool_use' }> => b.type === 'tool_use')
        .map(b => ({
          id: b.id,
          type: 'function',
          function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) },
        }))
      messages.push({
        role: 'assistant',
        content: text || null,
        ...toolCalls.length ? { tool_calls: toolCalls } : {},
      })
      continue
    }
    // user: tool results first (each its own message), then text/images
    for (const block of message.content) {
      if (block.type !== 'tool_result') continue
      const text = block.content
        .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
        .map(b => b.text).join('\n')
      messages.push({ role: 'tool', tool_call_id: block.tool_use_id, content: text || '(no output)' })
    }
    const parts: Json[] = []
    for (const block of message.content) {
      if (block.type === 'text' && block.text) parts.push({ type: 'text', text: block.text })
      else if (block.type === 'image') {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${block.source.media_type};base64,${block.source.data}` },
        })
      }
    }
    if (parts.length === 1 && parts[0]!.type === 'text') {
      messages.push({ role: 'user', content: parts[0]!.text })
    } else if (parts.length > 0) {
      messages.push({ role: 'user', content: parts })
    }
  }
  return {
    model: wireModel,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: req.maxTokens,
    ...req.tools && req.tools.length > 0 ? {
      tools: req.tools.map(t => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.input_schema },
      })),
    } : {},
  }
}

