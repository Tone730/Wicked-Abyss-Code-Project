import assert from 'node:assert/strict'
import test from 'node:test'
import {
  inspectBinaryHeader,
  inspectPeDirectories,
  inspectElfMetadata,
  inspectMachOMetadata,
} from '../shared/re-binary.ts'

function makeElf64({ endian = 'little', sectionOffset = 64, sectionCount = 1 } = {}) {
  const bytes = Buffer.alloc(128)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, endian === 'little' ? 1 : 2, 1])
  const write16 = endian === 'little' ? 'writeUInt16LE' : 'writeUInt16BE'
  const write32 = endian === 'little' ? 'writeUInt32LE' : 'writeUInt32BE'
  const write64 = endian === 'little' ? 'writeBigUInt64LE' : 'writeBigUInt64BE'
  bytes[write16](16, 2)
  bytes[write16](18, 62)
  bytes[write32](20, 1)
  bytes[write64](40, BigInt(sectionOffset))
  bytes[write16](52, 64)
  bytes[write16](58, 64)
  bytes[write16](60, sectionCount)
  bytes[write16](62, 0)
  return bytes
}

function makeMachO64() {
  const bytes = Buffer.alloc(32)
  bytes.writeUInt32BE(0xfeedfacf, 0)
  bytes.writeInt32BE(0x01000007, 4)
  bytes.writeUInt32BE(2, 12)
  bytes.writeUInt32BE(0, 16)
  bytes.writeUInt32BE(0, 20)
  return bytes
}

test('identifies ELF byte order and architecture from a bounded header', () => {
  for (const endian of ['little', 'big']) {
    const report = inspectBinaryHeader(makeElf64({ endian }))
    assert.equal(report.format, 'ELF')
    assert.equal(report.architecture, 'x86-64')
    assert.equal(report.bitness, 64)
    assert.equal(report.endian, endian)
    assert.equal(report.fileType, 'executable')
  }
})

test('identifies a thin Mach-O header and its CPU architecture', () => {
  const report = inspectBinaryHeader(makeMachO64())
  assert.equal(report.format, 'Mach-O')
  assert.equal(report.architecture, 'x86-64')
  assert.equal(report.bitness, 64)
  assert.equal(report.fileType, 'executable')
})

test('recognizes truncated executable signatures without throwing', () => {
  const samples = [
    Buffer.from([0x7f, 0x45, 0x4c, 0x46]),
    Buffer.from([0x4d, 0x5a]),
    Buffer.from([0xcf, 0xfa, 0xed, 0xfe]),
  ]
  for (const sample of samples) {
    for (let length = 0; length <= sample.length; length++) {
      assert.doesNotThrow(() => inspectBinaryHeader(sample.subarray(0, length)))
      assert.doesNotThrow(() => inspectPeDirectories(sample.subarray(0, length)))
      assert.doesNotThrow(() => inspectElfMetadata(sample.subarray(0, length)))
      assert.doesNotThrow(() => inspectMachOMetadata(sample.subarray(0, length)))
    }
  }
})

test('rejects malformed ELF section offsets and oversized tables safely', () => {
  const bytes = makeElf64({ sectionOffset: 0xffffffffffffffffn, sectionCount: 1 })
  const report = inspectElfMetadata(bytes)
  assert.equal(report.isElf, true)
  assert.ok(report.issues.length > 0)
  assert.equal(report.sections.length, 0)
})

test('does not interpret arbitrary DOS data as a valid PE directory table', () => {
  const bytes = Buffer.alloc(128)
  bytes.write('MZ', 0, 'ascii')
  bytes.writeUInt32LE(0xfffffff0, 0x3c)
  const report = inspectPeDirectories(bytes)
  assert.equal(report.isPe, false)
  assert.deepEqual(report.imports, [])
  assert.deepEqual(report.exports, [])
})

test('bounds reported metadata counts for large caller limits', () => {
  const bytes = makeMachO64()
  bytes.writeUInt32BE(0xffffffff, 16)
  bytes.writeUInt32BE(0xffffffff, 20)
  const report = inspectMachOMetadata(bytes, 1000000)
  assert.equal(report.isMachO, true)
  assert.ok(report.issues.length <= 32)
})


test('normalizes invalid caller-supplied metadata scan limits', () => {
  const mach = makeMachO64()
  assert.doesNotThrow(() => inspectMachOMetadata(mach, -100))
  assert.doesNotThrow(() => inspectMachOMetadata(mach, Number.POSITIVE_INFINITY))
  assert.doesNotThrow(() => inspectElfMetadata(makeElf64(), Number.NaN))
  assert.doesNotThrow(() => inspectPeDirectories(Buffer.alloc(128), Number.MAX_SAFE_INTEGER))
})

function makeMachOWithDylib(name = '/usr/lib/libSystem.B.dylib') {
  const encoded = Buffer.from(name + '\\0', 'utf8')
  const commandSize = Math.ceil((24 + encoded.length) / 8) * 8
  const bytes = Buffer.alloc(32 + commandSize)
  bytes.writeUInt32BE(0xfeedfacf, 0)
  bytes.writeInt32BE(0x01000007, 4)
  bytes.writeUInt32BE(2, 12)
  bytes.writeUInt32BE(1, 16)
  bytes.writeUInt32BE(commandSize, 20)
  bytes.writeUInt32BE(0x0c, 32)
  bytes.writeUInt32BE(commandSize, 36)
  bytes.writeUInt32BE(24, 40)
  encoded.copy(bytes, 56)
  return bytes
}

test('extracts linked dylib names from bounded Mach-O load commands', () => {
  const report = inspectMachOMetadata(makeMachOWithDylib())
  assert.equal(report.isMachO, true)
  assert.deepEqual(report.dylibs, ['/usr/lib/libSystem.B.dylib'])
  assert.ok(report.commands.includes('LC_LOAD_DYLIB'))
})

test('rejects malformed Mach-O dylib command name offsets without throwing', () => {
  const bytes = makeMachOWithDylib()
  bytes.writeUInt32BE(0xffffffff, 40)
  const report = inspectMachOMetadata(bytes)
  assert.equal(report.isMachO, true)
  assert.deepEqual(report.dylibs, [])
  assert.ok(report.issues.some(issue => issue.includes('name offset')))
})

function makeMachOWithRpath(value = '@executable_path/Frameworks') {
  const encoded = Buffer.concat([Buffer.from(value, 'utf8'), Buffer.from([0])])
  const commandSize = Math.ceil((12 + encoded.length) / 8) * 8
  const bytes = Buffer.alloc(32 + commandSize)
  bytes.writeUInt32BE(0xfeedfacf, 0)
  bytes.writeInt32BE(0x01000007, 4)
  bytes.writeUInt32BE(2, 12)
  bytes.writeUInt32BE(1, 16)
  bytes.writeUInt32BE(commandSize, 20)
  bytes.writeUInt32BE(0x8000001c, 32)
  bytes.writeUInt32BE(commandSize, 36)
  bytes.writeUInt32BE(12, 40)
  encoded.copy(bytes, 44)
  return bytes
}

test('extracts Mach-O LC_RPATH runtime search paths', () => {
  const report = inspectMachOMetadata(makeMachOWithRpath())
  assert.deepEqual(report.rpaths, ['@executable_path/Frameworks'])
  assert.ok(report.commands.includes('LC_RPATH'))
})

test('rejects malformed Mach-O LC_RPATH offsets', () => {
  const bytes = makeMachOWithRpath()
  bytes.writeUInt32BE(0xffffffff, 40)
  const report = inspectMachOMetadata(bytes)
  assert.deepEqual(report.rpaths, [])
  assert.ok(report.issues.some(issue => issue.includes('LC_RPATH path offset')))
})
