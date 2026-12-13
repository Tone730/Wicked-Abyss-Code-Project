import test from 'node:test'
import assert from 'node:assert/strict'
import { streamXaiChat, XAI_API_BASE_URL, DEFAULT_XAI_MODEL } from './xai-provider.ts'

test('pins Grok requests to official xAI API origin with bearer auth', async () => {
  let captured
  const chunks = 'data: {"choices":[{"delta":{"content":"Grok ready"}}]}\n\n' + 'data: [DONE]\n\n'
  const result = await streamXaiChat({
    apiKey: 'xai-test-key-123456789',
    request: { model: DEFAULT_XAI_MODEL, system: 'system', messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }], maxTokens: 80 },
    fetchImpl: async (url, init) => {
      captured = { url: String(url), init }
      return new Response(chunks, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    },
  })
  assert.equal(captured.url, XAI_API_BASE_URL + '/chat/completions')
  assert.equal(captured.init.headers.authorization, 'Bearer xai-test-key-123456789')
  assert.equal(JSON.parse(captured.init.body).model, 'grok-4.7')
  assert.equal(result.content[0].text, 'Grok ready')
})

test('rejects invalid Grok model identifiers before network access', async () => {
  await assert.rejects(async () => streamXaiChat({
    apiKey: 'xai-test-key-123456789',
    request: { model: '../other-host', system: '', messages: [], maxTokens: 32 },
    fetchImpl: async () => { throw new Error('network should not be called') },
  }), /valid Grok model/u)
})
