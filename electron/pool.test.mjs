import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TokenBucket, parseRetryAfter, LanePool, TtlCache, responseCacheKey, LANE_LIMITS } from './pool.ts'
import { providerById, providerCatalog } from './providers.ts'
import { badgesForModel, planModelSync } from '../shared/model-sync.ts'

test('token bucket paces and refills', () => {
  const b = new TokenBucket({ capacity: 2, refillPerMs: 2 / 60_000, note: '' }, 0)
  assert.equal(b.tryTake(0), true)
  assert.equal(b.tryTake(0), true)
  assert.equal(b.tryTake(0), false)
  assert.ok(b.waitMs(0) > 0)
  assert.equal(b.tryTake(30_000), true)
})

test('parseRetryAfter seconds, date, junk, cap', () => {
  assert.equal(parseRetryAfter('30', 0), 30_000)
  assert.equal(parseRetryAfter(null), null)
  assert.equal(parseRetryAfter('junk'), null)
  assert.equal(parseRetryAfter('99999', 0), 30 * 60_000)
})

test('lane pool cooldown honors Retry-After and order sinks cooling + horde last', () => {
  const pool = new LanePool()
  pool.recordFailure('kilo/kilo-auto/free', 60_000, 0)
  assert.equal(pool.coolingDown('kilo/kilo-auto/free', 1000), true)
  assert.equal(pool.tryAcquire('kilo/kilo-auto/free', 1000), false)
  const order = pool.order(['aihorde/koboldcpp/gemma-4-12B-it', 'kilo/kilo-auto/free', 'ovh/gpt-oss-120b'], 1000)
  assert.equal(order[0], 'ovh/gpt-oss-120b')
  assert.equal(order[order.length - 1], 'kilo/kilo-auto/free')
  pool.recordSuccess('kilo/kilo-auto/free')
  assert.equal(pool.coolingDown('kilo/kilo-auto/free', 1000), false)
})

test('OVH pacing is per-model, others per-provider', () => {
  const pool = new LanePool()
  assert.notEqual(pool.laneKey('ovh/a'), pool.laneKey('ovh/b'))
  assert.equal(pool.laneKey('kilo/a'), pool.laneKey('kilo/b'))
  assert.equal(LANE_LIMITS.ovh.capacity, 2)
})

test('ttl cache expires and evicts', () => {
  const c = new TtlCache(1000, 2)
  c.set('a', 1, 0); c.set('b', 2, 0); c.set('c', 3, 0)
  assert.equal(c.get('a', 0), undefined)
  assert.equal(c.get('c', 500), 3)
  assert.equal(c.get('c', 2000), undefined)
  assert.notEqual(responseCacheKey('ovh/x', 'hi'), responseCacheKey('ovh/x', 'bye'))
})

test('new lanes in catalog with honest badges', () => {
  for (const id of ['aihorde', 'nebius', 'vercel', 'hanzo', 'infercom', 'regolo']) {
    assert.ok(providerById(id), id)
    assert.ok(providerById(id).models.length >= 3, id)
  }
  assert.equal(providerById('aihorde').keyless, true)
  assert.match(providerById('nebius').label, /possible card hold/)
  assert.match(providerById('vercel').label, /payment method required/)
  assert.ok(badgesForModel('aihorde/koboldcpp/x').includes('No-key'))
  assert.ok(badgesForModel('aihorde/koboldcpp/x').some(b => /volunteer/.test(b)))
  assert.equal(planModelSync('aihorde/koboldcpp/x').requirement, 'ready-keyless')
  assert.equal(planModelSync('nebius/openai/gpt-oss-120b').requirement, 'needs-key')
  const ids = providerCatalog().map(m => m.id)
  assert.equal(new Set(ids).size, ids.length, 'catalog ids unique')
  assert.ok(ids.includes('aihorde/koboldcpp/gemma-4-12B-it'))
})
