import test from 'node:test'
import assert from 'node:assert/strict'
import { consumeCompatibleChatStream, fromCompatibleChatResponse, normalizeCompatibleBaseUrl, toCompatibleChatRequest } from '../shared/provider-compat.ts'
import { streamCompatibleChat } from './provider-compat.ts'

test('compatible endpoint URL validation rejects insecure remote URLs and embedded secrets', () => {
  assert.equal(normalizeCompatibleBaseUrl('https://api.example.test/v1/'), 'https://api.example.test/v1')
  assert.equal(normalizeCompatibleBaseUrl('http://localhost:1234/v1'), 'http://localhost:1234/v1')
  assert.throws(() => normalizeCompatibleBaseUrl('http://api.example.test/v1'), /HTTPS/)
  assert.throws(() => normalizeCompatibleBaseUrl('https://user:pass@example.test/v1'), /credentials/)
  assert.throws(() => normalizeCompatibleBaseUrl('https://example.test/v1?key=secret'), /credentials/)
})

test('provider-neutral messages map text, images, assistant tool calls and tool results', () => {
  const request = toCompatibleChatRequest({
    model: 'local-test',
    system: 'Be helpful',
    maxTokens: 500,
    messages: [
      { role: 'user', content: [{ type: 'text', text: 'Inspect this' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVsbG8=' } }] },
      { role: 'assistant', content: [{ type: 'text', text: 'Working' }, { type: 'tool_use', id: 'call-1', name: 'inspect', input: { path: 'src' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call-1', content: [{ type: 'text', text: 'Found files' }] }] },
    ],
    tools: [{ name: 'inspect', description: 'Inspect files', input_schema: { type: 'object' } }],
  })
  assert.equal(request.messages[0]?.role, 'system')
  assert.equal(request.messages[1]?.role, 'user')
  assert.match(JSON.stringify(request.messages[1]), /data:image\/png;base64,aGVsbG8=/)
  assert.equal(request.messages[2].tool_calls[0].function.arguments, '{"path":"src"}')
  assert.deepEqual(request.messages[3], { role: 'tool', tool_call_id: 'call-1', content: 'Found files' })
  assert.equal(request.tools?.[0]?.type, 'function')
})

test('provider response maps tool calls, usage and finish reasons', () => {
  const result = fromCompatibleChatResponse({
    choices: [{ finish_reason: 'tool_calls', message: {
      content: 'Next step',
      tool_calls: [{ id: 'call-2', function: { name: 'search', arguments: '{"query":"docs"}' } }],
    } }],
    usage: { prompt_tokens: 20, completion_tokens: 7 },
  })
  assert.deepEqual(result.content, [
    { type: 'text', text: 'Next step' },
    { type: 'tool_use', id: 'call-2', name: 'search', input: { query: 'docs' } },
  ])
  assert.equal(result.stopReason, 'tool_use')
  assert.deepEqual(result.usage, { input: 20, output: 7 })
})

test('malformed tool arguments are surfaced as invalid JSON rather than executed', () => {
  const result = fromCompatibleChatResponse({
    choices: [{ message: { tool_calls: [{ id: 'x', function: { name: 'danger', arguments: '{bad' } }] } }],
  })
  assert.deepEqual(result.content[0], { type: 'tool_use', id: 'x', name: 'danger', input: { __invalid_json: '{bad' } })
})

test('stream parser handles split SSE frames, text deltas, tool argument fragments, usage, and DONE', async () => {
  const frames = [
    'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"lo","tool_calls":[{"index":0,"id":"call-3","function":{"name":"lookup","arguments":"{\\"q\\""}}]}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":":\\"docs\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":9,"completion_tokens":4}}\n\n',
    'data: [DONE]\n\n',
  ]
  const bytes = new TextEncoder().encode(frames.join(''))
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 19))
      controller.enqueue(bytes.slice(19, 83))
      controller.enqueue(bytes.slice(83))
      controller.close()
    },
  })
  const deltas = []
  const result = await consumeCompatibleChatStream(stream, delta => deltas.push(delta))
  assert.deepEqual(deltas, ['Hel', 'lo'])
  assert.deepEqual(result.content, [
    { type: 'text', text: 'Hello' },
    { type: 'tool_use', id: 'call-3', name: 'lookup', input: { q: 'docs' } },
  ])
  assert.equal(result.stopReason, 'tool_use')
  assert.deepEqual(result.usage, { input: 9, output: 4 })
})

test('HTTP transport posts a compatible streaming request and forwards abort signal', async () => {
  let captured
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'))
      controller.close()
    },
  })
  const controller = new AbortController()
  const result = await streamCompatibleChat({
    baseUrl: 'https://provider.example.test/v1/',
    apiKey: 'secret-token',
    signal: controller.signal,
    request: { model: 'test-model', system: 'Be safe', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }], maxTokens: 50 },
    fetchImpl: async (url, init) => {
      captured = { url, init }
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    },
  })
  assert.equal(captured.url, 'https://provider.example.test/v1/chat/completions')
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.authorization, 'Bearer secret-token')
  assert.equal(captured.init.signal, controller.signal)
  assert.equal(captured.init.redirect, 'error')
  assert.equal(JSON.parse(captured.init.body).model, 'test-model')
  assert.deepEqual(result.content, [{ type: 'text', text: 'ok' }])
})

test('HTTP transport redacts credentials from provider error bodies', async () => {
  await assert.rejects(
    streamCompatibleChat({
      baseUrl: 'https://provider.example.test/v1',
      apiKey: 'do-not-leak-this-token',
      request: { model: 'test-model', system: '', messages: [], maxTokens: 10 },
      fetchImpl: async () => new Response('invalid token do-not-leak-this-token', { status: 401 }),
    }),
    error => {
      assert.match(error.message, /\[redacted\]/)
      assert.doesNotMatch(error.message, /do-not-leak-this-token/)
      return true
    },
  )
})
