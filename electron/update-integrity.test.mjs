import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { readBoundedResponse, verifySha256Digest } from './update-integrity.ts'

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

test('reads a bounded response and preserves exact bytes', async () => {
  const response = new Response(payload)
  assert.deepEqual(await readBoundedResponse(response, payload.length), payload)
})

test('rejects a declared content length over the limit', async () => {
  const response = new Response(payload, { headers: { 'content-length': '1000' } })
  await assert.rejects(readBoundedResponse(response, 10), /exceeds the allowed size/)
})

test('rejects a streamed body that exceeds the limit without buffering it all', async () => {
  const response = new Response(new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(8))
      controller.enqueue(new Uint8Array(8))
      controller.close()
    },
  }))
  await assert.rejects(readBoundedResponse(response, 10), /exceeds the allowed size/)
})

test('rejects empty response bodies', async () => {
  await assert.rejects(readBoundedResponse(new Response(new Uint8Array()), 10), /empty/)
})
