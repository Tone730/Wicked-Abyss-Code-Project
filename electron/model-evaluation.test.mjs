import test from 'node:test'
import assert from 'node:assert/strict'
import { validateModelEvaluationRecord } from '../shared/model-evaluation.ts'

test('evaluation record accepts reproducible metadata and measured metrics', () => {
  const result = validateModelEvaluationRecord({
    modelId: 'local/test-model',
    revision: 'abc123',
    quantization: 'Q4_K_M',
    runtime: 'llama.cpp 1.2',
    hardware: 'CPU: x64; RAM: 32GB',
    promptSetId: 'wicked-general',
    promptSetVersion: '1',
    sampling: { temperature: 0.2, topP: 0.9, maxTokens: 512 },
    startedAt: '2026-12-13T12:00:00Z',
    metrics: { timeToFirstTokenMs: 450, tokensPerSecond: 18.5, peakMemoryMb: 12000, errorRate: 0 },
    scores: { coding: 82, reasoning: 76, toolCalling: 90 },
  })
  assert.deepEqual(result, { ok: true, errors: [] })
})

test('evaluation record rejects missing provenance and invalid metric or score values', () => {
  const result = validateModelEvaluationRecord({
    modelId: 'model',
    revision: '',
    quantization: 'Q4',
    runtime: 'runtime',
    hardware: 'hardware',
    promptSetId: 'set',
    promptSetVersion: '1',
    sampling: { temperature: -1, topP: 2, maxTokens: 0 },
    startedAt: 'not-a-date',
    metrics: { tokensPerSecond: -2 },
    scores: { coding: 101 },
  })
  assert.equal(result.ok, false)
  assert.ok(result.errors.length >= 5)
})

test('evaluation record rejects malformed top-level values', () => {
  assert.deepEqual(validateModelEvaluationRecord(null), { ok: false, errors: ['record must be an object'] })
  assert.equal(validateModelEvaluationRecord({}).ok, false)
})
