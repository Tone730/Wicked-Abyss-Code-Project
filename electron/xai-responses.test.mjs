import test from 'node:test'
import assert from 'node:assert/strict'
import {
  consumeXaiResponsesStream,
  streamXaiResponses,
  toXaiResponsesRequest,
  XAI_RESPONSES_URL,
} from './xai-responses.ts'

function streamOf(source) {
  const bytes = new TextEncoder().encode(source)
  return new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close() } })
}

test('maps text, image, tool results, and functions to Responses input', () => {
  const request = toXaiResponsesRequest({
    model: 'grok-4.7',
    system: 'Be precise',
    maxTokens: 300,
    messages: [
      { role: 'user', content: [
        { type: 'text', text: 'inspect this' },
        { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aGVsbG8=' } },
      ] },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'call_1', name: 'inspect', input: { path: 'src' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_1', content: [{ type: 'text', text: 'done' }] }] },
    ],
    tools: [{ name: 'inspect', description: 'Inspect files', input_schema: { type: 'object' } }],
  })
  assert.equal(request.instructions, 'Be precise')
  assert.equal(request.input[0].role, 'user')
  assert.equal(request.input[0].content[1].type, 'input_image')
  assert.equal(request.input[1].type, 'function_call')
  assert.equal(request.input[2].type, 'function_call_output')
  assert.equal(request.tools[0].type, 'function')
  assert.equal(request.stream, true)
})

test('provider-hosted web and X search are opt-in', () => {
  const base = { model: 'grok-4.7', system: '', messages: [], maxTokens: 100 }
  assert.equal(toXaiResponsesRequest(base).tools, undefined)
  const enabled = toXaiResponsesRequest({ ...base, webSearch: true, xSearch: true })
  assert.deepEqual(enabled.tools, [{ type: 'web_search' }, { type: 'x_search' }])
})

test('replays prior xAI output items verbatim to preserve provider reasoning context', () => {
  const reasoning = { type: 'reasoning', id: 'rs_1', summary: [{ type: 'summary_text', text: 'summary' }] }
  const functionCall = { type: 'function_call', call_id: 'call_1', name: 'inspect', arguments: '{}' }
  const request = toXaiResponsesRequest({
    model: 'grok-4.7', system: '', maxTokens: 100,
    messages: [{ role: 'assistant', content: [], providerOutputItems: [reasoning, functionCall] }],
  })
  assert.deepEqual(request.input, [reasoning, functionCall])
})

test('parses streamed text, function calls, usage, and raw output items', async () => {
  const frames = [
    { type: 'response.output_text.delta', delta: 'Grok ' },
    { type: 'response.output_text.delta', delta: 'ready' },
    { type: 'response.output_item.done', output_index: 0, item: { type: 'function_call', call_id: 'call_42', name: 'inspect', arguments: '{"path":"src"}' } },
    { type: 'response.completed', response: { output: [{ type: 'function_call', call_id: 'call_42', name: 'inspect', arguments: '{"path":"src"}' }], usage: { input_tokens: 12, output_tokens: 7 } } },
  ].map(event => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join('')
  const deltas = []
  const result = await consumeXaiResponsesStream(streamOf(frames), delta => deltas.push(delta))
  assert.equal(deltas.join(''), 'Grok ready')
  assert.equal(result.content[0].text, 'Grok ready')
  assert.deepEqual(result.content[1], { type: 'tool_use', id: 'call_42', name: 'inspect', input: { path: 'src' } })
  assert.deepEqual(result.usage, { input: 12, output: 7 })
  assert.equal(result.stopReason, 'tool_use')
  assert.equal(result.providerOutputItems.length, 1)
})

test('pins requests to xAI Responses endpoint and rejects redirects', async () => {
  let captured
  const body = `data: ${JSON.stringify({ type: 'response.completed', response: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'ok' }] }], usage: { input_tokens: 1, output_tokens: 1 } }})}\n\n`
  const result = await streamXaiResponses({
    apiKey: 'xai-test-secret',
    request: { model: 'grok-4.7', system: 'system', messages: [], maxTokens: 64 },
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init }
      return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    },
  })
  assert.equal(captured.url, XAI_RESPONSES_URL)
  assert.equal(captured.init.headers.authorization, 'Bearer xai-test-secret')
  assert.equal(captured.init.redirect, 'error')
  assert.equal(JSON.parse(captured.init.body).model, 'grok-4.7')
  assert.equal(result.usage.input, 1)
})

test('redacts API credentials from HTTP error details', async () => {
  await assert.rejects(() => streamXaiResponses({
    apiKey: 'xai-sensitive-token',
    request: { model: 'grok-4.7', system: '', messages: [], maxTokens: 32 },
    fetchImpl: async () => new Response('xai-sensitive-token rejected', { status: 401 }),
  }), error => {
    assert.ok(error.message.includes('[redacted]'))
    assert.doesNotMatch(error.message, /xai-sensitive-token/u)
    return true
  })
})

test('rejects malformed model IDs before contacting xAI', async () => {
  await assert.rejects(() => streamXaiResponses({
    apiKey: 'xai-test-secret',
    request: { model: '../attacker', system: '', messages: [], maxTokens: 32 },
    fetchImpl: async () => { throw new Error('network should not be called') },
  }), /valid Grok model/u)
})

test('redacts credentials echoed inside streaming error events', async () => {
  const body = `data: ${JSON.stringify({ type: 'response.failed', error: { message: 'invalid xai-stream-secret' } })}\n\n`
  await assert.rejects(() => streamXaiResponses({
    apiKey: 'xai-stream-secret',
    request: { model: 'grok-4.7', system: '', messages: [], maxTokens: 32 },
    fetchImpl: async () => new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }),
  }), error => {
    assert.ok(error.message.includes('[redacted]'))
    assert.doesNotMatch(error.message, /xai-stream-secret/u)
    return true
  })
})

test('keeps stored response items immediately before their matching function outputs', () => {
  const rawOutput = [
    { type: 'reasoning', id: 'rs_roundtrip', summary: [] },
    { type: 'function_call', call_id: 'call_roundtrip', name: 'inspect', arguments: '{"path":"src"}' },
  ]
  const persistedAssistant = JSON.parse(JSON.stringify({
    role: 'assistant',
    content: [{ type: 'tool_use', id: 'call_roundtrip', name: 'inspect', input: { path: 'src' } }],
    providerOutputItems: rawOutput,
  }))
  const request = toXaiResponsesRequest({
    model: 'grok-4.7', system: '', maxTokens: 100,
    messages: [
      persistedAssistant,
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'call_roundtrip', content: [{ type: 'text', text: 'inspection complete' }] }] },
    ],
  })
  assert.deepEqual(request.input, [
    ...rawOutput,
    { type: 'function_call_output', call_id: 'call_roundtrip', output: 'inspection complete' },
  ])
})

test('provider-hosted web and X search are disabled unless explicitly enabled', () => {
  const base = { model: 'grok-4.7', system: '', messages: [], maxTokens: 64 }
  const disabled = toXaiResponsesRequest(base)
  assert.deepEqual(disabled.tools, undefined)
  const enabled = toXaiResponsesRequest({ ...base, webSearch: true, xSearch: true })
  assert.deepEqual(enabled.tools, [
    { type: 'web_search' },
    { type: 'x_search' },
  ])
})

test('surfaces only provider-supplied HTTPS URL citations in the final answer', async () => {
  const delta = { type: 'response.output_text.delta', delta: 'The answer.' }
  const completed = {
    type: 'response.completed',
    response: {
      output: [{
        type: 'message',
        content: [{
          type: 'output_text',
          text: 'The answer.',
          annotations: [
            { type: 'url_citation', url: 'https://docs.example.com/page', title: 'Official docs' },
            { type: 'url_citation', url: 'https://docs.example.com/page', title: 'Duplicate' },
            { type: 'url_citation', url: 'javascript:alert(1)', title: 'Unsafe' },
            { type: 'url_citation', url: 'https://news.example.com/story?q=a(b)', title: 'News [source]' },
          ],
        }],
      }],
      usage: { input_tokens: 2, output_tokens: 3 },
    },
  }
  const body = `data: ${JSON.stringify(delta)}\n\ndata: ${JSON.stringify(completed)}\n\n`
  const result = await consumeXaiResponsesStream(streamOf(body))
  const answer = result.content.find(block => block.type === 'text')?.text ?? ''
  assert.ok(answer.includes('The answer.\n\nSources'))
  assert.ok(answer.includes('[Official docs](https://docs.example.com/page)'))
  assert.ok(answer.includes('https://news.example.com/story?q=a%28b%29'))
  assert.doesNotMatch(answer, /javascript:/u)
  assert.doesNotMatch(answer, /Duplicate/u)
})

test('does not add a sources section when the response has no URL citation annotations', async () => {
  const delta = { type: 'response.output_text.delta', delta: 'Plain answer.' }
  const completed = {
    type: 'response.completed',
    response: { output: [{ type: 'message', content: [{ type: 'output_text', text: 'Plain answer.' }] }] },
  }
  const body = `data: ${JSON.stringify(delta)}\n\ndata: ${JSON.stringify(completed)}\n\n`
  const result = await consumeXaiResponsesStream(streamOf(body))
  assert.equal(result.content.find(block => block.type === 'text')?.text, 'Plain answer.')
})
