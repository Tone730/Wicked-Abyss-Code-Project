// Run: node --experimental-strip-types electron/providers.test.mjs
import assert from 'node:assert'
import { effectiveProvider, parseModelId, providerById, providerCatalog, providerModelInfo, PROVIDERS } from './providers.ts'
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

// Round: Cerebras, SambaNova, NVIDIA, DeepInfra, Hyperbolic, Novita,
// Perplexity, Cohere, Cloudflare, Hugging Face, GitHub Models
for (const id of ['cerebras', 'sambanova', 'nvidia', 'deepinfra', 'hyperbolic', 'novita', 'perplexity', 'cohere', 'cloudflare', 'huggingface', 'github']) {
  const provider = providerById(id)
  assert.ok(provider, `missing provider ${id}`)
  assert.equal(provider.wire, 'openai')
  assert.ok(provider.models.length >= 3, `${id} needs starter models`)
  assert.ok(catalog.some(m => m.id.startsWith(`${id}/`)), `${id} models in catalog`)
}
// Wire ids may contain slashes (GitHub Models, Cloudflare @cf/...)
assert.equal(parseModelId('github/openai/gpt-5').wireModel, 'openai/gpt-5')
assert.equal(parseModelId('cloudflare/@cf/meta/llama-3.3-70b-instruct-fp8-fast').provider.id, 'cloudflare')
// Cloudflare account id substitution + custom endpoint override
const cf = effectiveProvider(providerById('cloudflare'), { cloudflareAccountId: 'abc123' })
assert.equal(cf.baseUrl, 'https://api.cloudflare.com/client/v4/accounts/abc123/ai/v1')
const custom = effectiveProvider(providerById('custom'), { customBaseUrl: 'http://localhost:1234/v1' })
assert.equal(custom.baseUrl, 'http://localhost:1234/v1')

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

// Round: Azure, Bedrock, Vertex, AI21, Reka, Upstage, MiniMax, StepFun
for (const id of ['azure', 'bedrock', 'vertex', 'ai21', 'reka', 'upstage', 'minimax', 'stepfun']) {
  const provider = providerById(id)
  assert.ok(provider, `missing provider ${id}`)
  assert.equal(provider.wire, 'openai')
  assert.ok(provider.models.length >= 2, `${id} needs starter models`)
}
assert.equal(
  effectiveProvider(providerById('azure'), { azureEndpoint: 'https://res.openai.azure.com' }).baseUrl,
  'https://res.openai.azure.com/openai/v1',
)
assert.equal(
  effectiveProvider(providerById('bedrock'), { bedrockRegion: 'eu-west-1' }).baseUrl,
  'https://bedrock-runtime.eu-west-1.amazonaws.com/openai/v1',
)
assert.equal(
  effectiveProvider(providerById('vertex'), { vertexProject: 'p1', vertexLocation: 'us-central1' }).baseUrl,
  'https://aiplatform.googleapis.com/v1/projects/p1/locations/us-central1/endpoints/openapi',
)

console.log('providers.test.mjs: all assertions passed')

// Perfection pass: keyless Kilo/JarvisClaw + honest not-free/retired labels
for (const id of ['kilo', 'jarvisclaw', 'ovh', 'pollinations']) {
  assert.equal(providerById(id)?.keyless, true, `${id} keyless`)
}
assert.match(providerById('sambanova').label, /not free/i)
assert.match(providerById('github').label, /retired/i)
assert.match(providerById('mistral').label, /no free tier/i)
assert.equal(parseModelId('kilo/kilo-auto/free').wireModel, 'kilo-auto/free')
console.log('perfection-pass assertions passed')
