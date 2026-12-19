import test from 'node:test'
import assert from 'node:assert/strict'
import { COMMUNITY_MODEL_CANDIDATES, searchCommunityModels } from '../shared/model-discovery.ts'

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
