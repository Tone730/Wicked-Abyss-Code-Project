// Run: node --experimental-strip-types electron/providers.test.mjs
import assert from 'node:assert'
import { parseModelId, providerCatalog, providerModelInfo, PROVIDERS } from './providers.ts'
import { toOpenAiMessages } from './openai-translate.ts'

// Provider prefix parsing (wire model may itself contain slashes)
assert.equal(parseModelId('openrouter/anthropic/claude-sonnet-4.5').provider.id, 'openrouter')
assert.equal(parseModelId('openrouter/anthropic/claude-sonnet-4.5').wireModel, 'anthropic/claude-sonnet-4.5')
assert.equal(parseModelId('deepseek-flash').provider, null)
assert.equal(parseModelId('local/AbyssCode-30B-Albitrated').provider, null)

// Catalog is large, unique, and includes keyless + uncensored entries
const catalog = providerCatalog()
assert.ok(catalog.length >= 50, `catalog has ${catalog.length} models`)
assert.equal(new Set(catalog.map(m => m.id)).size, catalog.length)
assert.ok(catalog.some(m => m.id === 'ollama/dolphin3'))
assert.ok(catalog.some(m => /abliterated/i.test(m.id)))
assert.ok(PROVIDERS.filter(p => p.keyless).length >= 7)
assert.equal(providerModelInfo('openai/gpt-5').vision, true)

// Anthropic blocks -> OpenAI messages translation
const body = toOpenAiMessages({
  model: 'x', system: 'sys', effort: 'high', maxTokens: 100,
  messages: [
    { role: 'user', content: [{ type: 'text', text: 'hi' }] },
    { role: 'assistant', content: [
      { type: 'text', text: 'checking' },
      { type: 'tool_use', id: 'call_1', name: 'read_file', input: { path: 'a.txt' } },
    ] },
    { role: 'user', content: [
      { type: 'tool_result', tool_use_id: 'call_1', content: [{ type: 'text', text: 'contents' }] },
    ] },
  ],
  tools: [{ name: 'read_file', description: 'Read', input_schema: { type: 'object' } }],
}, 'gpt-5')
assert.equal(body.model, 'gpt-5')
assert.equal(body.messages[0].role, 'system')
assert.equal(body.messages[2].tool_calls[0].function.name, 'read_file')
assert.equal(body.messages[3].role, 'tool')
assert.equal(body.messages[3].tool_call_id, 'call_1')
assert.equal(body.tools[0].function.parameters.type, 'object')

console.log('providers.test.mjs: all assertions passed')
