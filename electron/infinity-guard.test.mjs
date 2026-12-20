import assert from 'node:assert'
import test from 'node:test'
import { InfinityLoopGuard, effectiveMaxSteps, toolCallSignature } from './infinity-guard.ts'

test('third identical tool call blocked, different calls pass', () => {
  const g = new InfinityLoopGuard(true, 3)
  assert.equal(g.check('read_file', { path: 'a.txt' }), null)
  assert.equal(g.check('read_file', { path: 'a.txt' }), null)
  assert.match(g.check('read_file', { path: 'a.txt' }), /Infinity loop guard/)
  assert.equal(g.check('read_file', { path: 'b.txt' }), null)
  assert.equal(g.check('write_file', { path: 'a.txt' }), null)
  assert.equal(g.blockedCount, 1)
})

test('signature stable across key order; disabled guard never blocks', () => {
  assert.equal(toolCallSignature('x', { a: 1, b: 2 }), toolCallSignature('x', { b: 2, a: 1 }))
  const off = new InfinityLoopGuard(false, 3)
  for (let i = 0; i < 5; i++) assert.equal(off.check('x', {}), null)
})

test('infinite continuation step budget', () => {
  assert.equal(effectiveMaxSteps({ infiniteContinuation: false, infiniteMaxSteps: 0 }, 80), 80)
  assert.equal(effectiveMaxSteps({ infiniteContinuation: true, infiniteMaxSteps: 0 }, 80), Number.POSITIVE_INFINITY)
  assert.equal(effectiveMaxSteps({ infiniteContinuation: true, infiniteMaxSteps: 500 }, 80), 500)
})
