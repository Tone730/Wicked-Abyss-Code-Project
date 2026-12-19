import test from 'node:test'
import assert from 'node:assert/strict'
import { inspectZipArchive } from './archive-inspection.ts'\nimport { previewZipEntry } from './archive-preview.ts'\n\nfunction crc32(data) {\n  let crc = 0xffffffff\n  for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0) }\n  return (crc ^ 0xffffffff) >>> 0\n}

function zip(name = 'hello.txt', body = 'hello') {
  const filename = Buffer.from(name)
  const content = Buffer.from(body)
  const crc = crc32(content)
  const local = Buffer.alloc(30 + filename.length)
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4)
  local.writeUInt32LE(0, 6); local.writeUInt16LE(0, 8)
  local.writeUInt32LE(crc, 14); local.writeUInt32LE(content.length, 18); local.writeUInt32LE(content.length, 22)
  local.writeUInt16LE(filename.length, 26); filename.copy(local, 30)
  const central = Buffer.alloc(46 + filename.length)
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6)
  central.writeUInt32LE(0, 8); central.writeUInt16LE(0, 10); central.writeUInt16LE(0, 12)
  central.writeUInt32LE(crc, 16); central.writeUInt32LE(content.length, 20); central.writeUInt32LE(content.length, 24)
  central.writeUInt16LE(filename.length, 28); filename.copy(central, 46); central.writeUInt32LE(0, 42)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(local.length + content.length, 16)
  return Buffer.concat([local, content, central, eocd])
}

test('inspects ZIP entry names and sizes without extracting', () => {
  const result = inspectZipArchive(zip())
  assert.equal(result.entries.length, 1)
  assert.equal(result.entries[0].name, 'hello.txt')
  assert.equal(result.entries[0].uncompressedSize, 5)
  assert.equal(result.warnings.length, 0)
})
test('flags traversal paths', () => {
  const result = inspectZipArchive(zip('../outside.txt'))
  assert.equal(result.entries[0].unsafePath, true)
  assert.ok(result.warnings.some(w => w.includes('Unsafe path')))
})
test('rejects invalid and truncated ZIP data', () => {
  assert.throws(() => inspectZipArchive(Buffer.from('not a zip')), /too small|end-of-central/)
  const broken = zip(); broken[broken.length - 22] = 0
  assert.throws(() => inspectZipArchive(broken), /end-of-central/)
})

test('previews a stored entry in memory and verifies its CRC', () => {
  const result = previewZipEntry(zip(), 'hello.txt')
  assert.equal(result.text, 'hello')
  assert.equal(result.bytes, 5)
  assert.equal(result.truncated, false)
})
test('refuses traversal entries and corrupted payloads', () => {
  assert.throws(() => previewZipEntry(zip('../outside.txt'), '../outside.txt'), /unsafe paths/)
  const broken = zip()
  broken[31] = 'H'.charCodeAt(0)
  assert.throws(() => previewZipEntry(broken, 'hello.txt'), /CRC|size/)
})
test('requires an exact entry name', () => {
  assert.throws(() => previewZipEntry(zip(), 'HELLO.txt'), /not found/)
})
