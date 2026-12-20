// Simulated small-context fresh chat: "hi" must fit 4k/8k/32k windows with
// the real system-prompt size and all real tool schemas.
import assert from 'node:assert/strict'
import test from 'node:test'
import { fitPayload, modelWindow, isSmallLocalModel } from './compact.ts'
import { TOOLS } from './tools.ts'

const system = 'You are Wicked Abyss. '.repeat(520) // ~11.7k chars, real prompt size
const tools = TOOLS.map(t => t.schema)
const messages = [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]

for (const windowTokens of [4_096, 8_192, 16_384, 32_768]) {
  test(`fresh "hi" fits a ${windowTokens}-token window`, () => {
    const fitted = fitPayload({ system, tools, messages, windowTokens, maxTokens: 64_000 })
    assert.ok(fitted.estimatedTokens <= windowTokens,
      `estimated ${fitted.estimatedTokens} > window ${windowTokens}`)
    assert.equal(fitted.messages.at(-1).content[0].text, 'hi')
    if (windowTokens <= 8_192) assert.ok(fitted.tools.length <= 12, 'core tools only')
    if (windowTokens <= 32_768) assert.ok(fitted.compacted, 'compacted for small local')
  })
}

test('tight retry shrinks further instead of hard error', () => {
  const fitted = fitPayload({ system, tools, messages, windowTokens: 128_000, maxTokens: 64_000, tight: true })
  assert.ok(fitted.compacted && fitted.tools.length <= 25 && fitted.maxTokens <= 32_000)
})

test('local providers get small windows, cloud keeps large', () => {
  assert.equal(modelWindow('ollama/qwen3-4b-abliterated').windowTokens, 8_192)
  assert.equal(modelWindow('lmstudio/qwen3-4b').windowTokens, 8_192)
  assert.ok(modelWindow('local/Qwen3-4B-Instruct-2507-abliterated-Q4_K_M').windowTokens <= 32_768)
  assert.ok(modelWindow('ovh/gpt-oss-120b').windowTokens >= 128_000)
  assert.ok(isSmallLocalModel('ollama/wicked730'))
})
