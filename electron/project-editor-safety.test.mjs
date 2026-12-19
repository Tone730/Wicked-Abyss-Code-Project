import test from 'node:test'
import assert from 'node:assert/strict'
import { hasExternalProjectFileChange } from '../src/studios/projectEditorSafety.ts'

test('unchanged disk content can be saved over with the editor draft', () => {
  assert.equal(hasExternalProjectFileChange('original', 'original', 'draft'), false)
})

test('a disk version already equal to the draft is not a conflict', () => {
  assert.equal(hasExternalProjectFileChange('draft', 'original', 'draft'), false)
})

test('external edits are detected instead of silently overwritten', () => {
  assert.equal(hasExternalProjectFileChange('external edit', 'original', 'my draft'), true)
})

test('identical saved and draft content cannot produce an external-edit conflict', () => {
  assert.equal(hasExternalProjectFileChange('external edit', 'same', 'same'), true)
})
