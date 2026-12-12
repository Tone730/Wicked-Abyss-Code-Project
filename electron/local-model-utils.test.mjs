import test from 'node:test'
import assert from 'node:assert/strict'
import { isCandidateModelFile, isUsableModelFile, localModelFileName, localStartupFailureKind } from './local-model-utils.ts'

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

test('startup diagnostics classify common llama.cpp failures conservatively', () => {
  assert.equal(localStartupFailureKind('CUDA error: failed to allocate memory'), 'memory')
  assert.equal(localStartupFailureKind('illegal instruction'), 'hardware')
  assert.equal(localStartupFailureKind('CPU requires AVX instructions'), 'hardware')
  assert.equal(localStartupFailureKind('saved file: avx-notes.txt'), 'unknown')
  assert.equal(localStartupFailureKind('avx flag appeared in a log filename'), 'unknown')
  assert.equal(localStartupFailureKind('error: unknown argument --new-flag'), 'option')
  assert.equal(localStartupFailureKind('failed to load model: invalid GGUF header'), 'model')
  assert.equal(localStartupFailureKind('server stopped unexpectedly'), 'unknown')
})
