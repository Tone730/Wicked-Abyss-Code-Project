import assert from 'node:assert/strict'
import test from 'node:test'
import { stripReplyArtifacts } from './artifacts.ts'

test('strips [@odix] leak, keeps intentional name from user prompt', () => {
  assert.equal(stripReplyArtifacts("[@odix] hey lewis. what's up?"), "hey lewis. what's up?")
})
test('strips think blocks and special tokens', () => {
  assert.equal(stripReplyArtifacts('<think>secret plan</think>Hello<|im_end|>'), 'Hello')
  assert.equal(stripReplyArtifacts('[INST] hi [/INST]'), 'hi')
})
test('leaves normal text and code untouched', () => {
  const code = 'Use arr[@index] and a < b in code.\n```js\nconst x = "[@not-a-token]"\n```'
  // [@index] is mid-line, not a line-start control marker: preserved.
  assert.equal(stripReplyArtifacts(code), code)
  assert.equal(stripReplyArtifacts('hey lewis. what\'s up?'), 'hey lewis. what\'s up?')
})
