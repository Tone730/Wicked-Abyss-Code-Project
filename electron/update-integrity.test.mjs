import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { verifySha256Digest } from './update-integrity.ts'

const payload = Buffer.from('Wicked AI update integrity fixture')
const digest = `sha256:${createHash('sha256').update(payload).digest('hex')}`

test('accepts the exact SHA-256 digest for installer bytes', () => {
  assert.equal(verifySha256Digest(payload, digest), true)
})

test('rejects a digest for different installer bytes', () => {
  assert.equal(verifySha256Digest(Buffer.from('tampered installer'), digest), false)
})

test('rejects missing or malformed release digests', () => {
  assert.equal(verifySha256Digest(payload, null), false)
  assert.equal(verifySha256Digest(payload, 'sha1:abcd'), false)
  assert.equal(verifySha256Digest(payload, 'sha256:1234'), false)
})
