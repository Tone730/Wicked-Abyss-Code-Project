import assert from 'node:assert/strict'
import test from 'node:test'
import { buildDeepSeekRequestBody } from '../shared/deepseek-request.ts'

function request(effort) {
  return {
    model: 'deepseek-flash',
    system: 'test',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
    effort,
    maxTokens: 2048,
  }
}

test('DeepSeek Anthropic Messages requests enable thinking and preserve max effort', () => {
  const body = JSON.parse(buildDeepSeekRequestBody(request('max'), { local: false, nativeAnthropic: true }))
  assert.deepEqual(body.thinking, { type: 'enabled' })
  assert.deepEqual(body.output_config, { effort: 'max' })
  assert.equal(body.model, 'deepseek-flash')
})

test('DeepSeek requests explicitly disable thinking when effort is off', () => {
  const body = JSON.parse(buildDeepSeekRequestBody(request('off'), { local: false, nativeAnthropic: true }))
  assert.deepEqual(body.thinking, { type: 'disabled' })
  assert.equal('output_config' in body, false)
})

test('local llama.cpp requests leave thinking controls to the model chat template', () => {
  const body = JSON.parse(buildDeepSeekRequestBody(request('max'), { local: true, model: 'local/test.gguf' }))
  assert.equal(body.model, 'local/test.gguf')
  assert.equal('thinking' in body, false)
  assert.equal('output_config' in body, false)
})
