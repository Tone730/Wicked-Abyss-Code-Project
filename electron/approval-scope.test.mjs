import assert from 'node:assert/strict'
import test from 'node:test'
import { shouldPersistChatGrant } from './approval-scope.ts'

test('ordinary chat approval may persist a chat-wide grant', () => {
  assert.equal(shouldPersistChatGrant('allow-chat', false), true)
})

test('reviewer approval never becomes a chat-wide grant', () => {
  assert.equal(shouldPersistChatGrant('allow-chat', true), false)
})

test('one-time and denied decisions never persist a chat-wide grant', () => {
  assert.equal(shouldPersistChatGrant('allow-once', false), false)
  assert.equal(shouldPersistChatGrant('deny', false), false)
  assert.equal(shouldPersistChatGrant('allow-once', true), false)
})
