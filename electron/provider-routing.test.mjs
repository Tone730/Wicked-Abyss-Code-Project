import test from 'node:test'
import assert from 'node:assert/strict'
import { routeModels } from '../shared/provider-routing.ts'
const models = [
  { provider: 'local', modelId: 'local-code', features: ['text', 'tools'], contextTokens: 32000, configured: true, source: 'local-runtime' },
  { provider: 'openai', modelId: 'remote-vision', features: ['text', 'vision', 'tools'], contextTokens: 128000, configured: true, source: 'provider-metadata', estimatedInputCostPerMillion: 2, estimatedOutputCostPerMillion: 8 },
  { provider: 'anthropic', modelId: 'unconfigured', features: ['text', 'tools'], configured: false, source: 'user-config' },
]
test('router excludes models missing required modalities and unconfigured providers', () => {
  assert.deepEqual(routeModels(models, { required: ['vision'] }).map(x => x.model.modelId), ['remote-vision'])
})
test('router supports local-only privacy and local-first preference', () => {
  assert.deepEqual(routeModels(models, { required: ['text'], privacy: 'local-only' }).map(x => x.model.provider), ['local'])
  assert.equal(routeModels(models, { required: ['text'], privacy: 'prefer-local' })[0].model.provider, 'local')
})
test('router filters context windows and cost policy without guessing unknown prices', () => {
  assert.deepEqual(routeModels(models, { required: ['text'], minimumContextTokens: 64000 }).map(x => x.model.modelId), ['remote-vision'])
  assert.deepEqual(routeModels(models, { required: ['text'], budget: 'free-only' }).map(x => x.model.modelId), ['local-code'])
})
test('router ranks latency preference but never overrides hard capability requirements', () => {
  const result = routeModels([{ ...models[0], latencyClass: 'fast' }, { ...models[1], latencyClass: 'deep' }], { required: ['vision'], latency: 'prefer-fast' })
  assert.deepEqual(result.map(x => x.model.modelId), ['remote-vision'])
})

test('local-only and free-only require a verified local runtime, not just a local endpoint label', () => {
  const unverified = { ...models[0], source: 'user-config' }
  assert.deepEqual(routeModels([unverified], { required: ['text'], privacy: 'local-only' }), [])
  assert.deepEqual(routeModels([unverified], { required: ['text'], budget: 'free-only' }), [])
  assert.match(routeModels([unverified], { required: ['text'] })[0].reasons.join(' '), /not been verified/)
})
