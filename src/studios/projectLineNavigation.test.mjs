import test from 'node:test'
import assert from 'node:assert/strict'
import { getProjectLinePosition } from './projectLineNavigation.ts'

test('resolves one-based line offsets for LF content', () => {
  assert.deepEqual(getProjectLinePosition('first\nsecond\nthird', 2), {
    line: 2, offset: 6, totalLines: 3,
  })
})

test('resolves offsets for CRLF content without losing carriage returns', () => {
  assert.deepEqual(getProjectLinePosition('first\r\nsecond\r\nthird', 3), {
    line: 3, offset: 15, totalLines: 3,
  })
})

test('empty content has one addressable line at offset zero', () => {
  assert.deepEqual(getProjectLinePosition('', 1), {
    line: 1, offset: 0, totalLines: 1,
  })
})

test('clamps requests beyond the final line and normalizes invalid line numbers', () => {
  assert.deepEqual(getProjectLinePosition('a\nb', 99), {
    line: 2, offset: 2, totalLines: 2,
  })
  assert.deepEqual(getProjectLinePosition('a\nb', Number.NaN), {
    line: 1, offset: 0, totalLines: 2,
  })
})
