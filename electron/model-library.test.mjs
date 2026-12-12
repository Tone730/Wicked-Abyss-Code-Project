import test from 'node:test'
import assert from 'node:assert/strict'
import { isPlausibleModelSize, LOCAL_MODEL_LIBRARY, installedLibraryModels, modelMemoryFit } from '../shared/model-library.ts'

test('local model library entries have unique safe GGUF identities', () => {
  const ids = LOCAL_MODEL_LIBRARY.map(model => model.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const model of LOCAL_MODEL_LIBRARY) {
    assert.match(model.id, /^local\/[A-Za-z0-9._-]+$/)
    assert.equal(model.id, `local/${model.fileName.replace(/\.gguf$/i, '')}`)
    assert.match(model.repository, /^https:\/\/huggingface\.co\//)
    assert.ok(model.approximateDownloadGb > 0)
    assert.ok(model.minimumMemoryGb > 0)
  }
})

test('installed library filter returns only models present on disk', () => {
  const first = LOCAL_MODEL_LIBRARY[0]
  assert.deepEqual(installedLibraryModels([first.id]), [first])
  assert.deepEqual(installedLibraryModels([]), [])
})

test('download size validation rejects truncated files and accepts plausible model weights', () => {
  const model = LOCAL_MODEL_LIBRARY[0]
  assert.equal(isPlausibleModelSize(model, 1024), false)
  assert.equal(isPlausibleModelSize(model, Math.floor(model.approximateDownloadGb * 1024 ** 3)), true)
  assert.equal(isPlausibleModelSize(model, Number.NaN), false)
})


test('hardware fit uses system RAM plus conservative usable GPU memory', () => {
  const model = LOCAL_MODEL_LIBRARY[1]
  assert.equal(modelMemoryFit(model, 8, null), 'comfortable')
  assert.equal(modelMemoryFit(model, 4, 8), 'comfortable')
  assert.equal(modelMemoryFit(model, 4, null), 'tight')
  assert.equal(modelMemoryFit(model, 0, null), 'tight')
})
