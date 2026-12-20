import {
  consumeCompatibleChatStream,
  normalizeCompatibleBaseUrl,
  toCompatibleChatRequest,
  type CompatibleRequest,
} from '../shared/provider-compat'

export interface CompatibleTransportOptions {
  baseUrl: string
  apiKey?: string | null
  request: CompatibleRequest
  signal?: AbortSignal
  fetchImpl?: typeof fetch
  onTextDelta?: (delta: string) => void
}

/** Sends one OpenAI-compatible streaming chat request. No credentials are persisted here. */
export async function streamCompatibleChat(options: CompatibleTransportOptions) {
  const baseUrl = normalizeCompatibleBaseUrl(options.baseUrl)
  const endpoint = baseUrl.endsWith('/chat/completions')
    ? baseUrl
    : `${baseUrl}/chat/completions`
  const fetchImpl = options.fetchImpl ?? fetch
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'text/event-stream',
  }
  if (options.apiKey?.trim()) headers.authorization = `Bearer ${options.apiKey.trim()}`

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(toCompatibleChatRequest(options.request)),
    signal: options.signal,
    // Never forward the provider credential to a redirect target.
    redirect: 'error',
  })
  if (!response.ok) {
    let detail = ''
    try {
      detail = (await response.text()).slice(0, 1200)
      if (options.apiKey) detail = detail.replaceAll(options.apiKey, '[redacted]')
    } catch {
      detail = ''
    }
    throw new Error(`Provider request failed (${response.status}).${detail ? ` ${detail}` : ''}`)
  }
  if (!response.body) throw new Error('Provider response did not include a streaming body.')
  return consumeCompatibleChatStream(response.body, options.onTextDelta)
}
