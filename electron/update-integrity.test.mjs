import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { isTrustedInstallerUrl, readBoundedResponse, verifySha256Digest } from './update-integrity.ts'

const payload = Buffer.from('Wicked AI update integrity fixture')
const digest = `sha256:${createHash('sha256').update(payload).digest('hex')}`

test('accepts only HTTPS GitHub release asset hosts', () => {
  assert.equal(isTrustedInstallerUrl('https://github.com/Tone730/repo/releases/download/v1/app.exe'), true)
  assert.equal(isTrustedInstallerUrl('https://release-assets.githubusercontent.com/asset'), true)
  assert.equal(isTrustedInstallerUrl('https://objects.githubusercontent.com/asset'), true)
  assert.equal(isTrustedInstallerUrl('http://github.com/app.exe'), false)
  assert.equal(isTrustedInstallerUrl('https://evil.example/app.exe'), false)
  assert.equal(isTrustedInstallerUrl('https://github.com.evil.example/app.exe'), false)
  assert.equal(isTrustedInstallerUrl('https://user:pass@github.com/app.exe'), false)
  assert.equal(isTrustedInstallerUrl('https://github.com:8443/app.exe'), false)
  assert.equal(isTrustedInstallerUrl('not a URL'), false)
})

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

test('parses build metadata with a UTF-8 BOM', async () => {
  const { parseBuildCommit } = await import('./update-integrity.ts')
  assert.equal(parseBuildCommit(String.fromCharCode(0xfeff) + '{"commit":"abc123"}'), 'abc123')
})

test('parses build metadata without a BOM and fails closed on invalid JSON', async () => {
  const { parseBuildCommit } = await import('./update-integrity.ts')
  assert.equal(parseBuildCommit('{"commit":" def456 "}'), 'def456')
  assert.equal(parseBuildCommit('not json'), '')
})

test('extracts the first commit message line', async () => {
  const { firstCommitMessageLine } = await import('./update-integrity.ts')
  assert.equal(firstCommitMessageLine(['Fix updater', 'More detail', ''].join('\n')), 'Fix updater')
})

test('accepts Windows installer asset filenames and rejects malformed names', async () => {
  const { isInstallerAssetName } = await import('./update-integrity.ts')
  assert.equal(isInstallerAssetName('Wicked-AI-Setup-1.0.0.exe'), true)
  assert.equal(isInstallerAssetName('setup.EXE'), true)
  assert.equal(isInstallerAssetName('../setup.exe'), false)
  assert.equal(isInstallerAssetName('setup.exe?download=1'), false)
  assert.equal(isInstallerAssetName('.exe'), false)
})
