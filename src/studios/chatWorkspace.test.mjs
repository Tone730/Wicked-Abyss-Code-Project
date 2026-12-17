import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveChatWorkspace } from './chatWorkspace.ts'

test('active chat workspace takes precedence over global workspace preferences', () => {
  assert.equal(resolveChatWorkspace('/projects/alpha', '/projects/default', '/home/user'), '/projects/alpha')
})

test('settings workspace is used only when chat workspace is missing', () => {
  assert.equal(resolveChatWorkspace('', '/projects/default', '/home/user'), '/projects/default')
})

test('default workspace is the final fallback', () => {
  assert.equal(resolveChatWorkspace(null, null, '/home/user'), '/home/user')
})
