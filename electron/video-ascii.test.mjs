import assert from 'node:assert/strict'
import test from 'node:test'
import { videoFrameToAscii } from '../shared/video-ascii.ts'

test('maps dark pixels to dense characters and bright pixels to light characters', () => {
  assert.equal(videoFrameToAscii(new Uint8Array([0, 127, 255]), 3, 1, '@ .'), '@ .')
})

test('preserves frame dimensions and line boundaries', () => {
  assert.equal(videoFrameToAscii(new Uint8Array([0, 255, 255, 0]), 2, 2, '#.'), '#.\n.#')
})

test('rejects malformed dimensions, byte counts, and ramps', () => {
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 0, 1))
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 2, 1))
  assert.throws(() => videoFrameToAscii(new Uint8Array([0]), 1, 1, 'x'))
})
