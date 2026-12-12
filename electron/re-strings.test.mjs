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
