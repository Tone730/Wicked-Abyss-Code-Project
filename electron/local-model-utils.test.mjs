import test from 'node:test'
import assert from 'node:assert/strict'
import { isCandidateModelFile, isUsableModelFile, localModelFileName } from './local-model-utils.ts'

test('model discovery accepts regular GGUF files and excludes auxiliary or non-files', () => {
  assert.equal(isCandidateModelFile('assistant.gguf', true), true)
  assert.equal(isCandidateModelFile('mmproj-model.gguf', true), false)
  assert.equal(isCandidateModelFile('model.imatrix.gguf', true), false)
  assert.equal(isCandidateModelFile('notes.txt', true), false)
  assert.equal(isCandidateModelFile('folder.gguf', false), false)
})

test('model file validation rejects empty, negative, unsafe and non-finite sizes', () => {
  assert.equal(isUsableModelFile(1), true)
  assert.equal(isUsableModelFile(0), false)
  assert.equal(isUsableModelFile(-1), false)
  assert.equal(isUsableModelFile(Number.POSITIVE_INFINITY), false)
  assert.equal(isUsableModelFile(1.5), false)
})

test('local model IDs map to a single GGUF filename', () => {
  assert.equal(localModelFileName('local/assistant-7b'), 'assistant-7b.gguf')
  assert.equal(localModelFileName('local/folder\\model'), null)
  assert.equal(localModelFileName('local/../secret'), null)
  assert.equal(localModelFileName('local/'), null)
  assert.equal(localModelFileName('remote/model'), null)
  assert.equal(localModelFileName('local/model.gguf'), null)
})
