import test from 'node:test'
import assert from 'node:assert/strict'
import { fromCompatibleChatResponse, normalizeCompatibleBaseUrl, toCompatibleChatRequest } from '../shared/provider-compat.ts'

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
  assert.equal((request.messages[2] as any).tool_calls[0].function.arguments, '{"path":"src"}')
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
