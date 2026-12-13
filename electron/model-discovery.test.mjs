import test from 'node:test'
import assert from 'node:assert/strict'
import { COMMUNITY_MODEL_CANDIDATES, searchCommunityModels } from '../shared/model-discovery.ts'

test('community model candidates remain separate from installable models', () => {
  assert.ok(COMMUNITY_MODEL_CANDIDATES.length >= 4)
  for (const candidate of COMMUNITY_MODEL_CANDIDATES) {
    assert.equal(candidate.status, 'discovery-only')
    assert.match(candidate.id, /^community\/[a-z0-9-]+$/)
    assert.match(candidate.repository, /^https:\/\/huggingface\.co\//)
    assert.ok(candidate.baseFamily.length > 0)
    assert.ok(candidate.notes.length > 0)
  }
})

test('community model discovery filters by family, style, and model name', () => {
  assert.ok(searchCommunityModels('qwen').length >= 3)
  assert.equal(searchCommunityModels('deepseek').length, 1)
  assert.ok(searchCommunityModels('abliterated').length >= 2)
  assert.deepEqual(searchCommunityModels('no-such-model'), [])
  assert.equal(searchCommunityModels(' ').length, COMMUNITY_MODEL_CANDIDATES.length)
})
