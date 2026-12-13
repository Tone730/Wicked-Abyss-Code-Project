import test from 'node:test'
import assert from 'node:assert/strict'
import { COMMUNITY_MODEL_CANDIDATES, searchCommunityModels } from '../shared/model-discovery.ts'
import { validateModelEvaluationRecord } from '../shared/model-evaluation.ts'

test('community model candidates remain discovery-only and carry provenance cautions', () => {
  assert.ok(COMMUNITY_MODEL_CANDIDATES.length >= 4)
  for (const candidate of COMMUNITY_MODEL_CANDIDATES) {
    assert.equal(candidate.status, 'discovery-only')
    assert.match(candidate.id, /^community\/[a-z0-9-]+$/)
    assert.match(candidate.repository, /^https:\/\/huggingface\.co\//)
    assert.ok(candidate.baseFamily.length > 0)
    assert.ok(candidate.notes.length > 0)
    assert.ok(candidate.licenseHint.length > 0)
    assert.ok(candidate.runtimeNotes.length > 0)
    assert.match(candidate.sourceCheckedAt, /^\d{4}-\d{2}-\d{2}$/)
  }
})

test('community model discovery filters by family, style, model name, and metadata', () => {
  assert.ok(searchCommunityModels('qwen').length >= 3)
  assert.equal(searchCommunityModels('deepseek').length, 1)
  assert.ok(searchCommunityModels('abliterated').length >= 2)
  assert.equal(searchCommunityModels('ds4-specific').length, 1)
  assert.deepEqual(searchCommunityModels('no-such-model'), [])
  assert.equal(searchCommunityModels(' ').length, COMMUNITY_MODEL_CANDIDATES.length)
})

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
