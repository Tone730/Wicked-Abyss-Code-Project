import assert from 'node:assert/strict'
import test from 'node:test'
import { extractBinaryStrings } from '../shared/re-strings.ts'

test('extracts printable ASCII strings with byte offsets', () => {
  const bytes = Buffer.from([0, ...Buffer.from('Wicked Abyss'), 0, 1])
  const report = extractBinaryStrings(bytes)
  assert.ok(report.strings.some(item => item.encoding === 'ascii' && item.value === 'Wicked Abyss' && item.offset === 1))
})

test('extracts UTF-16LE and UTF-16BE strings', () => {
  const le = Buffer.from('Wicked', 'utf16le')
  const be = Buffer.from([0, 87, 0, 105, 0, 99, 0, 107, 0, 101, 0, 100])
  const report = extractBinaryStrings(Buffer.concat([le, Buffer.from([0, 0]), be]))
  assert.ok(report.strings.some(item => item.encoding === 'utf16le' && item.value === 'Wicked'))
  assert.ok(report.strings.some(item => item.encoding === 'utf16be' && item.value === 'Wicked'))
})

test('enforces minimum length and result caps', () => {
  const report = extractBinaryStrings(Buffer.from('one\0two\0three\0four'), { minLength: 3, maxResults: 2 })
  assert.equal(report.strings.length, 2)
  assert.equal(report.truncated, true)
})

test('handles empty and non-printable input', () => {
  assert.deepEqual(extractBinaryStrings(Buffer.alloc(0)).strings, [])
  assert.deepEqual(extractBinaryStrings(Buffer.from([0, 1, 2, 3])).strings, [])
})

test('rejects string extraction through a symlink outside the workspace', async () => {
  const fs = await import('node:fs/promises')
  const os = await import('node:os')
  const path = await import('node:path')
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-strings-workspace-'))
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-strings-outside-'))
  try {
    await fs.writeFile(path.join(outside, 'secret.bin'), Buffer.from('private string data'))
    await fs.symlink(path.join(outside, 'secret.bin'), path.join(workspace, 'linked.bin'))
    const { findTool, runTool } = await import('./tools.ts')
    const tool = findTool('inspect_binary_strings')
    assert.ok(tool)
    const result = await runTool(tool, { path: 'linked.bin' }, {
      workspace, signal: new AbortController().signal, onOutput() {},
    })
    assert.equal(result.isError, true)
    assert.match(result.text, /external symlink targets are not allowed/)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
    await fs.rm(outside, { recursive: true, force: true })
  }
})


test('normalizes non-finite and out-of-range extraction options', () => {
  const bytes = Buffer.from('first printable string\\0second printable string')
  const nanLimit = extractBinaryStrings(bytes, { minLength: Number.NaN, maxResults: Number.NaN })
  assert.equal(nanLimit.strings.length, 2)
  assert.equal(nanLimit.truncated, false)
  const zeroLimit = extractBinaryStrings(bytes, { maxResults: 0 })
  assert.equal(zeroLimit.strings.length, 1)
  assert.equal(zeroLimit.truncated, true)
  const hugeLimit = extractBinaryStrings(bytes, { maxResults: Number.POSITIVE_INFINITY })
  assert.equal(hugeLimit.strings.length, 2)
})
