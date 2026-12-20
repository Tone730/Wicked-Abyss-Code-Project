import type { ContentBlock, Effort } from '../shared/types'

/** Shared model-wire types, used by both the Anthropic and OpenAI clients. */

export class ApiError extends Error {
  /** Server-provided Retry-After backoff, when the lane sent one. */
  retryAfterMs?: number | null
  constructor(message: string, readonly code: string, readonly status?: number) {
    super(message)
  }

  get retryable(): boolean {
    return this.code === 'RATE_LIMIT' || this.code === 'SERVER' || this.code === 'NETWORK'
  }
}

export interface WireMessage {
  role: 'user' | 'assistant'
  content: ContentBlock[]
}

export interface ToolSchema {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

export interface MessageRequest {
  model: string
  system: string
  messages: WireMessage[]
  tools?: ToolSchema[]
  effort: Effort
  maxTokens: number
}

export interface StreamHandlers {
  onBlockStart?(index: number, block: ContentBlock): void
  onDelta?(index: number, text: string): void
}

export interface MessageResult {
  content: ContentBlock[]
  stopReason: 'end_turn' | 'tool_use' | 'max_tokens' | 'stop_sequence' | string
  usage: { input: number; output: number }
}
