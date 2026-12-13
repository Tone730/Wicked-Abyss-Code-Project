import { streamCompatibleChat } from './provider-compat'
import type { CompatibleRequest } from '../shared/provider-compat'

export const XAI_API_BASE_URL = 'https://api.x.ai/v1'
export const DEFAULT_XAI_MODEL = 'grok-4.7'

export interface XaiTransportOptions {
  apiKey: string
  request: CompatibleRequest
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onTextDelta?: (delta: string) => void
}

/**
 * xAI's Chat Completions endpoint is OpenAI-compatible. This adapter pins the
 * official xAI origin so user input cannot redirect credentials to another host.
 * It intentionally does not claim to expose the separate Responses API features.
 */
export function streamXaiChat(options: XaiTransportOptions) {
  if (!options.apiKey.trim()) throw new Error('An xAI API key is required.')
  if (!/^[a-zA-Z0-9._-]{1,200}$/u.test(options.request.model)) throw new Error('Enter a valid Grok model identifier.')
  return streamCompatibleChat({
    baseUrl: XAI_API_BASE_URL,
    apiKey: options.apiKey,
    request: options.request,
    signal: options.signal,
    fetchImpl: options.fetchImpl,
    onTextDelta: options.onTextDelta,
  })
}
