import test from 'node:test'
import assert from 'node:assert/strict'
import { isPlausibleModelSize, LOCAL_MODEL_LIBRARY, installedLibraryModels, modelMemoryFit, estimatedInferenceMemoryGb } from '../shared/model-library.ts'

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

test('expanded keyless uncensored catalogue has valid GGUF download identities', () => {
  const expected = [
    ['local/Qwen3-4B-Instruct-2507-heretic-Q4_K_M', 'Qwen3-4B-Instruct-2507-heretic-Q4_K_M.gguf', 'bartowski/p-e-w_Qwen3-4B-Instruct-2507-heretic-GGUF'],
    ['local/Qwen3.5-9B-RANA-abliterated-Q4_K_M', 'Qwen3.5-9B-RANA-abliterated-Q4_K_M.gguf', 'abliterant/Qwen3.5-9B-RANA-abliterated-GGUF'],
    ['local/qwen3-14b-abliterated-Q4_K_M', 'qwen3-14b-abliterated-Q4_K_M.gguf', 'RootMonsteR/Qwen3-14B-Abliterated-GGUF'],
  ]
  for (const [id, fileName, repository] of expected) {
    const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === id)
    assert.ok(model, `missing catalogue entry: ${id}`)
    assert.equal(model.fileName, fileName)
    assert.equal(model.repository, `https://huggingface.co/${repository}`)
    assert.equal(model.license, 'Apache-2.0')
    assert.ok(model.approximateDownloadGb > 0)
    assert.ok(model.minimumMemoryGb > 0)
  }
})

test('additional coding and general-purpose models map to verified upstream GGUF files', () => {
  const expected = [
    ['local/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M', 'Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf', 'bartowski/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF', 'Apache-2.0'],
    ['local/meta-llama-3.1-8b-instruct-abliterated.Q4_K_M', 'meta-llama-3.1-8b-instruct-abliterated.Q4_K_M.gguf', 'mlabonne/Meta-Llama-3.1-8B-Instruct-abliterated-GGUF', 'Llama 3.1 Community License'],
    ['local/Huihui-Qwen3.5-9B-abliterated.Q4_K_M', 'Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf', 'mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF', 'Apache-2.0'],
  ]
  for (const [id, fileName, repository, license] of expected) {
    const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === id)
    assert.ok(model, `missing catalogue entry: ${id}`)
    assert.equal(model.fileName, fileName)
    assert.equal(model.repository, `https://huggingface.co/${repository}`)
    assert.equal(model.license, license)
    assert.ok(model.approximateDownloadGb > 0)
    assert.ok(model.minimumMemoryGb > 0)
  }
})

test('NeuralDaredevil and Gemma 4 entries point to published Q4_K_M GGUF files', () => {
  const expected = [
    ['local/NeuralDaredevil-8B-abliterated-Q4_K_M', 'NeuralDaredevil-8B-abliterated-Q4_K_M.gguf', 'bartowski/NeuralDaredevil-8B-abliterated-GGUF', 'Other (see model card)'],
    ['local/gemma-4-12B-it-uncensored-Q4_K_M', 'gemma-4-12B-it-uncensored-Q4_K_M.gguf', 'TrevorJS/gemma-4-12B-it-uncensored-GGUF', 'Apache-2.0'],
  ]
  for (const [id, fileName, repository, license] of expected) {
    const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === id)
    assert.ok(model, `missing catalogue entry: ${id}`)
    assert.equal(model.fileName, fileName)
    assert.equal(model.id, `local/${fileName.slice(0, -5)}`)
    assert.equal(model.repository, `https://huggingface.co/${repository}`)
    assert.equal(model.license, license)
    assert.ok(model.approximateDownloadGb > 0)
    assert.ok(model.minimumMemoryGb > 0)
  }
})

test('compact Gemma 4 uncensored GGUF has a verified direct download identity', () => {
  const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === 'local/gemma-4-E4B-it-uncensored-Q4_K_M')
  assert.ok(model)
  assert.equal(model.fileName, 'gemma-4-E4B-it-uncensored-Q4_K_M.gguf')
  assert.equal(model.id, `local/${model.fileName.slice(0, -5)}`)
  assert.equal(model.repository, 'https://huggingface.co/TrevorJS/gemma-4-E4B-it-uncensored-GGUF')
  assert.equal(model.license, 'Apache-2.0')
  assert.equal(model.approximateDownloadGb, 5.34)
  assert.equal(model.vision, false)
})

test('larger Gemma 4 MoE model has exact GGUF download metadata', () => {
  const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === 'local/gemma-4-26B-A4B-it-uncensored-Q4_K_M')
  assert.ok(model)
  assert.equal(model.fileName, 'gemma-4-26B-A4B-it-uncensored-Q4_K_M.gguf')
  assert.equal(model.id, `local/${model.fileName.slice(0, -5)}`)
  assert.equal(model.repository, 'https://huggingface.co/TrevorJS/gemma-4-26B-A4B-it-uncensored-GGUF')
  assert.equal(model.license, 'Apache-2.0')
  assert.equal(model.approximateDownloadGb, 16.8)
  assert.equal(model.minimumMemoryGb, 21)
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


test('hardware fit reserves memory for Windows and the graphics driver', () => {
  const model = LOCAL_MODEL_LIBRARY[1]
  assert.equal(estimatedInferenceMemoryGb(8, null), 4)
  assert.equal(estimatedInferenceMemoryGb(16, null), 12)
  assert.equal(estimatedInferenceMemoryGb(4, 8), 4.5)
  assert.equal(estimatedInferenceMemoryGb(0, null), 0)
  assert.equal(modelMemoryFit(model, 8, null), 'tight')
  assert.equal(modelMemoryFit(model, 16, null), 'comfortable')
  assert.equal(modelMemoryFit(model, 8, 8), 'comfortable')
  assert.equal(modelMemoryFit(model, 0, null), 'tight')
})

import { isSupportedRuntimeAsset, runtimeBackendLabel } from '../shared/local-runtime.ts'

test('runtime installer accepts only the selected official Windows x64 package family', () => {
  const cases = [
    ['cpu', 'llama-b13171-bin-win-cpu-x64.zip', true],
    ['vulkan', 'llama-b13171-bin-win-vulkan-x64.zip', true],
    ['cuda124', 'llama-b13171-bin-win-cuda-12.4-x64.zip', true],
    ['cuda135', 'llama-b13171-bin-win-cuda-13.5-x64.zip', true],
    ['cuda124', 'llama-b13171-bin-win-cuda-13.5-x64.zip', false],
    ['vulkan', 'llama-b13171-bin-win-cpu-x64.zip', false],
    ['cpu', 'untrusted-runtime.zip', false],
  ]
  for (const [backend, asset, expected] of cases) assert.equal(isSupportedRuntimeAsset(backend, asset), expected)
  assert.deepEqual(['cpu', 'vulkan', 'cuda124', 'cuda135'].map(value => runtimeBackendLabel(value)), ['CPU', 'Vulkan', 'CUDA 12.4', 'CUDA 13.5'])
})


test('new compact Qwen and Spark backups have exact published GGUF identities', () => {
  const expected = [
    ['local/Qwen3.5-0.8B-abliterated-Q4_K_M', 'Qwen3.5-0.8B-abliterated-Q4_K_M.gguf', 'xdchinza/Qwen3.5-0.8B-abliterated-GGUF', 0.517],
    ['local/Spark-X2.6-4B-abliterated-FIT-BALANCED-3G-Q4_K_M', 'Spark-X2.6-4B-abliterated-FIT-BALANCED-3G-Q4_K_M.gguf', 'SC117/Spark-X2.6-4B-abliterated-FIT-GGUF', 2.7],
  ]
  for (const [id, fileName, repository, size] of expected) {
    const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === id)
    assert.ok(model, `missing catalogue entry: ${id}`)
    assert.equal(model.fileName, fileName)
    assert.equal(model.id, `local/${fileName.slice(0, -5)}`)
    assert.equal(model.repository, `https://huggingface.co/${repository}`)
    assert.equal(model.license, 'Apache-2.0')
    assert.equal(model.approximateDownloadGb, size)
    assert.ok(model.minimumMemoryGb > 0)
  }
})
