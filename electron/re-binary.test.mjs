import assert from 'node:assert/strict'
import test from 'node:test'
import {
  inspectBinaryHeader,
  inspectPeDirectories,
  inspectPeSecurityPosture,
  inspectElfMetadata,
  inspectMachOMetadata,
  inspectDotNetMetadata,
} from '../shared/re-binary.ts'

function makeElf64({ endian = 'little', sectionOffset = 64, sectionCount = 1 } = {}) {
  const bytes = Buffer.alloc(128)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, endian === 'little' ? 1 : 2, 1])
  const write16 = endian === 'little' ? 'writeUInt16LE' : 'writeUInt16BE'
  const write32 = endian === 'little' ? 'writeUInt32LE' : 'writeUInt32BE'
  const write64 = endian === 'little' ? 'writeBigUInt64LE' : 'writeBigUInt64BE'
  bytes[write16](2, 16)
  bytes[write16](62, 18)
  bytes[write32](1, 20)
  bytes[write64](BigInt(sectionOffset), 40)
  bytes[write16](64, 52)
  bytes[write16](64, 58)
  bytes[write16](sectionCount, 60)
  bytes[write16](0, 62)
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

function makeElf64WithGnuNotes() {
  const bytes = Buffer.alloc(768)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  bytes.writeUInt16LE(1, 16)
  bytes.writeUInt16LE(62, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeBigUInt64LE(64n, 40)
  bytes.writeUInt16LE(64, 52)
  bytes.writeUInt16LE(64, 58)
  bytes.writeUInt16LE(3, 60)
  bytes.writeUInt16LE(1, 62)
  const names = Buffer.from('\0.shstrtab\0.note.gnu.build-id\0')
  names.copy(bytes, 256)
  const section = 128
  bytes.writeUInt32LE(1, section) // .shstrtab
  bytes.writeUInt32LE(3, section + 4)
  bytes.writeBigUInt64LE(256n, section + 24)
  bytes.writeBigUInt64LE(BigInt(names.length), section + 32)
  const noteSection = 192
  bytes.writeUInt32LE(11, noteSection) // .note.gnu.build-id
  bytes.writeUInt32LE(7, noteSection + 4) // SHT_NOTE
  bytes.writeBigUInt64LE(320n, noteSection + 24)
  bytes.writeBigUInt64LE(68n, noteSection + 32)
  // GNU build-id note: 4-byte owner, 20-byte identifier.
  bytes.writeUInt32LE(4, 320)
  bytes.writeUInt32LE(20, 324)
  bytes.writeUInt32LE(3, 328)
  bytes.write('GNU\0', 332, 'ascii')
  Buffer.from('00112233445566778899aabbccddeeff00112233', 'hex').copy(bytes, 336)
  // GNU ABI tag note: Linux 6.8.1.
  bytes.writeUInt32LE(4, 356)
  bytes.writeUInt32LE(16, 360)
  bytes.writeUInt32LE(1, 364)
  bytes.write('GNU\0', 368, 'ascii')
  bytes.writeUInt32LE(0, 372)
  bytes.writeUInt32LE(6, 376)
  bytes.writeUInt32LE(8, 380)
  bytes.writeUInt32LE(1, 384)
  return bytes
}

test('extracts GNU ELF build ID and ABI tag from bounded SHT_NOTE metadata', () => {
  const report = inspectElfMetadata(makeElf64WithGnuNotes())
  assert.deepEqual(report.buildIds, ['00112233445566778899aabbccddeeff00112233'])
  assert.deepEqual(report.abiTags, [{ os: 'Linux', major: 6, minor: 8, patch: 1 }])
  assert.deepEqual(report.issues, [])
})

test('extracts GNU build IDs from PT_NOTE program headers and deduplicates SHT_NOTE', () => {
  const bytes = makeElf64WithGnuNotes()
  bytes.writeBigUInt64LE(64n, 32) // e_phoff
  bytes.writeUInt16LE(56, 54) // e_phentsize
  bytes.writeUInt16LE(1, 56) // e_phnum
  bytes.writeUInt32LE(4, 64) // PT_NOTE
  bytes.writeBigUInt64LE(320n, 72) // p_offset
  bytes.writeBigUInt64LE(68n, 96) // p_filesz
  const report = inspectElfMetadata(bytes)
  assert.deepEqual(report.buildIds, ['00112233445566778899aabbccddeeff00112233'])
  assert.deepEqual(report.abiTags, [{ os: 'Linux', major: 6, minor: 8, patch: 1 }])
  assert.deepEqual(report.issues, [])
})

test('rejects truncated ELF note records without reading beyond the section', () => {
  const bytes = makeElf64WithGnuNotes()
  bytes.writeUInt32LE(0xffffffff, 320)
  const report = inspectElfMetadata(bytes)
  assert.ok(report.issues.some(issue => issue.includes('malformed or out-of-range note')))
  assert.deepEqual(report.buildIds, [])
})

function makeElf64WithDynamicMetadata() {
  const bytes = Buffer.alloc(1024)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  bytes.writeUInt16LE(3, 16)
  bytes.writeUInt16LE(62, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeBigUInt64LE(64n, 40)
  bytes.writeUInt16LE(64, 52)
  bytes.writeUInt16LE(64, 58)
  bytes.writeUInt16LE(3, 60)
  bytes.writeUInt16LE(0, 62)
  const strings = Buffer.from('\0libexample.so\0$ORIGIN/lib\0$ORIGIN/alt\0')
  strings.copy(bytes, 256)
  const dynamic = [
    [1, 1],
    [14, 1],
    [15, 15],
    [29, 27],
    [0, 0],
  ]
  dynamic.forEach(([tag, value], index) => {
    bytes.writeBigUInt64LE(BigInt(tag), 320 + index * 16)
    bytes.writeBigUInt64LE(BigInt(value), 328 + index * 16)
  })
  // SHT_STRTAB
  bytes.writeUInt32LE(3, 128 + 4)
  bytes.writeBigUInt64LE(256n, 128 + 24)
  bytes.writeBigUInt64LE(BigInt(strings.length), 128 + 32)
  // SHT_DYNAMIC, linked to the string table above.
  bytes.writeUInt32LE(6, 192 + 4)
  bytes.writeBigUInt64LE(320n, 192 + 24)
  bytes.writeBigUInt64LE(BigInt(dynamic.length * 16), 192 + 32)
  bytes.writeUInt32LE(1, 192 + 40)
  bytes.writeBigUInt64LE(16n, 192 + 56)
  return bytes
}

function makeElf64WithExtendedSectionNumbering() {
  const bytes = Buffer.alloc(512)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  bytes.writeUInt16LE(1, 16)
  bytes.writeUInt16LE(62, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeBigUInt64LE(128n, 40)
  bytes.writeUInt16LE(64, 52)
  bytes.writeUInt16LE(64, 58)
  bytes.writeUInt16LE(0, 60) // e_shnum: extended value is in section header zero.
  bytes.writeUInt16LE(0xffff, 62) // e_shstrndx: extended value is in sh_link.
  // Section header zero carries the real section count and string-table index.
  bytes.writeBigUInt64LE(2n, 128 + 32) // sh_size
  bytes.writeUInt32LE(1, 128 + 40) // sh_link
  const names = Buffer.from('\0.shstrtab\0')
  names.copy(bytes, 320)
  const section = 128 + 64
  bytes.writeUInt32LE(1, section) // sh_name
  bytes.writeUInt32LE(3, section + 4) // SHT_STRTAB
  bytes.writeBigUInt64LE(320n, section + 24)
  bytes.writeBigUInt64LE(BigInt(names.length), section + 32)
  return bytes
}

function makeElf32WithExtendedSectionNumbering() {
  const bytes = Buffer.alloc(384)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1])
  bytes.writeUInt16LE(1, 16)
  bytes.writeUInt16LE(3, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeUInt32LE(128, 32)
  bytes.writeUInt16LE(52, 40)
  bytes.writeUInt16LE(40, 46)
  bytes.writeUInt16LE(0, 48)
  bytes.writeUInt16LE(0xffff, 50)
  // ELF32 section header zero: sh_size is the real count, sh_link the name table.
  bytes.writeUInt32LE(2, 128 + 20)
  bytes.writeUInt32LE(1, 128 + 24)
  const names = Buffer.concat([Buffer.from([0]), Buffer.from('.shstrtab'), Buffer.from([0])])
  names.copy(bytes, 256)
  const section = 168
  bytes.writeUInt32LE(1, section)
  bytes.writeUInt32LE(3, section + 4)
  bytes.writeUInt32LE(256, section + 16)
  bytes.writeUInt32LE(names.length, section + 20)
  return bytes
}

function makeSectionlessElf32WithExtendedProgramCount() {
  const bytes = Buffer.alloc(1024)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1])
  bytes.writeUInt16LE(3, 16)
  bytes.writeUInt16LE(3, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeUInt32LE(52, 28)
  bytes.writeUInt32LE(128, 32)
  bytes.writeUInt16LE(52, 40)
  bytes.writeUInt16LE(32, 42)
  bytes.writeUInt16LE(0xffff, 44) // PN_XNUM: true count is in section header zero.
  bytes.writeUInt16LE(40, 46)
  bytes.writeUInt16LE(0, 48)
  bytes.writeUInt16LE(0, 50)
  // Section header zero stores sh_info = 2 program headers.
  bytes.writeUInt32LE(2, 128 + 28)
  // PT_LOAD maps the complete file at 0x8048000.
  bytes.writeUInt32LE(1, 52)
  bytes.writeUInt32LE(0, 56)
  bytes.writeUInt32LE(0x8048000, 60)
  bytes.writeUInt32LE(0, 64)
  bytes.writeUInt32LE(1024, 68)
  bytes.writeUInt32LE(1024, 72)
  // PT_DYNAMIC maps the dynamic table.
  bytes.writeUInt32LE(2, 84)
  bytes.writeUInt32LE(0x180, 88)
  bytes.writeUInt32LE(0x8048180, 92)
  bytes.writeUInt32LE(0, 96)
  bytes.writeUInt32LE(40, 100)
  bytes.writeUInt32LE(40, 104)
  const strings = Buffer.concat([Buffer.from([0]), Buffer.from('libelf32-extended.so'), Buffer.from([0])])
  strings.copy(bytes, 0x200)
  const dynamic = [[5, 0x8048200], [10, strings.length], [1, 1], [0, 0]]
  dynamic.forEach(([tag, value], index) => {
    bytes.writeUInt32LE(tag, 0x180 + index * 8)
    bytes.writeUInt32LE(value, 0x184 + index * 8)
  })
  return bytes
}

test('resolves ELF32 extended section count and section-name string-table index', () => {
  const report = inspectElfMetadata(makeElf32WithExtendedSectionNumbering())
  assert.deepEqual(report.sections, ['.shstrtab'])
  assert.deepEqual(report.issues, [])
})

test('resolves ELF32 PN_XNUM and recovers dependencies from sectionless program headers', () => {
  const report = inspectElfMetadata(makeSectionlessElf32WithExtendedProgramCount())
  assert.deepEqual(report.dependencies, ['libelf32-extended.so'])
  assert.equal(report.sections.length, 0)
  assert.ok(report.limitations.some(item => item.includes('Section headers were unavailable')))
  assert.deepEqual(report.issues, [])
})

test('rejects an extended ELF program-header count when the table exceeds the input', () => {
  const bytes = makeSectionlessElf32WithExtendedProgramCount()
  bytes.writeUInt32LE(0xffffffff, 128 + 28)
  const report = inspectElfMetadata(bytes)
  assert.ok(report.issues.some(issue => issue.includes('program-header table is unavailable or outside the bounded input')))
})

test('resolves ELF extended section count and section-name string-table index', () => {
  const report = inspectElfMetadata(makeElf64WithExtendedSectionNumbering())
  assert.deepEqual(report.sections, ['.shstrtab'])
  assert.deepEqual(report.issues, [])
})

test('extracts ELF DT_NEEDED, SONAME, RPATH, and RUNPATH metadata', () => {
  const report = inspectElfMetadata(makeElf64WithDynamicMetadata())
  assert.deepEqual(report.dependencies, ['libexample.so'])
  assert.equal(report.soname, 'libexample.so')
  assert.deepEqual(report.rpaths, ['$ORIGIN/lib'])
  assert.deepEqual(report.runpaths, ['$ORIGIN/alt'])
  assert.deepEqual(report.issues, [])
})

function makeSectionlessElf64() {
  const bytes = Buffer.alloc(1024)
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1])
  bytes.writeUInt16LE(3, 16)
  bytes.writeUInt16LE(62, 18)
  bytes.writeUInt32LE(1, 20)
  bytes.writeBigUInt64LE(64n, 32)
  bytes.writeUInt16LE(64, 52)
  bytes.writeUInt16LE(56, 54)
  bytes.writeUInt16LE(2, 56)
  bytes.writeUInt16LE(0, 60)
  // PT_LOAD maps the file-backed virtual-address range.
  bytes.writeUInt32LE(1, 64)
  bytes.writeBigUInt64LE(0n, 72)
  bytes.writeBigUInt64LE(0x400000n, 80)
  bytes.writeBigUInt64LE(1024n, 96)
  // PT_DYNAMIC contains tags referring to the mapped dynamic string table.
  bytes.writeUInt32LE(2, 120)
  bytes.writeBigUInt64LE(0x180n, 128)
  bytes.writeBigUInt64LE(0x400180n, 136)
  bytes.writeBigUInt64LE(80n, 152)
  const strings = Buffer.from('\0libsectionless.so\0$ORIGIN/runtime\0')
  strings.copy(bytes, 0x200)
  const dynamic = [
    [5, 0x400200],
    [10, strings.length],
    [1, 1],
    [29, 19],
    [0, 0],
  ]
  dynamic.forEach(([tag, value], index) => {
    bytes.writeBigInt64LE(BigInt(tag), 0x180 + index * 16)
    bytes.writeBigUInt64LE(BigInt(value), 0x188 + index * 16)
  })
  return bytes
}

test('recovers ELF dependencies and RUNPATH when section headers are absent', () => {
  const report = inspectElfMetadata(makeSectionlessElf64())
  assert.deepEqual(report.dependencies, ['libsectionless.so'])
  assert.deepEqual(report.runpaths, ['$ORIGIN/runtime'])
  assert.equal(report.soname, null)
  assert.equal(report.sections.length, 0)
  assert.ok(report.limitations.some(item => item.includes('Section headers were unavailable')))
  assert.deepEqual(report.issues, [])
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

function makeMachOWithBuildMetadata() {
  const bytes = Buffer.alloc(32 + 24 + 32)
  bytes.writeUInt32BE(0xfeedfacf, 0)
  bytes.writeInt32BE(0x01000007, 4)
  bytes.writeUInt32BE(2, 12)
  bytes.writeUInt32BE(2, 16)
  bytes.writeUInt32BE(56, 20)
  // LC_UUID
  bytes.writeUInt32BE(0x1b, 32)
  bytes.writeUInt32BE(24, 36)
  Buffer.from('00112233445566778899aabbccddeeff', 'hex').copy(bytes, 40)
  // LC_BUILD_VERSION: macOS 13.2, SDK 14.0, one linker tool.
  bytes.writeUInt32BE(0x32, 56)
  bytes.writeUInt32BE(32, 60)
  bytes.writeUInt32BE(1, 64)
  bytes.writeUInt32BE((13 << 16) | (2 << 8), 68)
  bytes.writeUInt32BE(14 << 16, 72)
  bytes.writeUInt32BE(1, 76)
  bytes.writeUInt32BE(3, 80)
  bytes.writeUInt32BE((100 << 16) | (1 << 8), 84)
  return bytes
}

test('extracts Mach-O UUID and build-version deployment metadata', () => {
  const report = inspectMachOMetadata(makeMachOWithBuildMetadata())
  assert.equal(report.uuid, '00112233-4455-6677-8899-aabbccddeeff')
  assert.deepEqual(report.buildVersion, {
    platform: 1, minOS: '13.2.0', sdk: '14.0.0',
    tools: [{ tool: 3, version: '100.1.0' }],
  })
  assert.deepEqual(report.issues, [])
})

test('extracts legacy Mach-O minimum deployment target when build-version metadata is absent', () => {
  const bytes = Buffer.alloc(32 + 16)
  bytes.writeUInt32BE(0xfeedfacf, 0)
  bytes.writeInt32BE(0x01000007, 4)
  bytes.writeUInt32BE(1, 16)
  bytes.writeUInt32BE(16, 20)
  bytes.writeUInt32BE(0x24, 32) // LC_VERSION_MIN_MACOSX
  bytes.writeUInt32BE(16, 36)
  bytes.writeUInt32BE((10 << 16) | (15 << 8) | 7, 40)
  bytes.writeUInt32BE((11 << 16), 44)
  const report = inspectMachOMetadata(bytes)
  assert.deepEqual(report.buildVersion, {
    platform: 1, minOS: '10.15.7', sdk: 'not recorded', tools: [],
  })
  assert.deepEqual(report.issues, [])
})

test('does not let a legacy Mach-O minimum target overwrite LC_BUILD_VERSION', () => {
  const bytes = makeMachOWithBuildMetadata()
  const report = inspectMachOMetadata(bytes)
  assert.equal(report.buildVersion.minOS, '13.2.0')
})

test('reports truncated Mach-O build-version tool arrays', () => {
  const bytes = makeMachOWithBuildMetadata()
  bytes.writeUInt32BE(2, 76)
  const report = inspectMachOMetadata(bytes)
  assert.ok(report.issues.some(issue => issue.includes('tool list is truncated')))
})

function makeMachOWithDylib(name = '/usr/lib/libSystem.B.dylib') {
  const encoded = Buffer.from(name + '\0', 'utf8')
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

function makePeWithImports({ ordinal = false, is64 = false } = {}) {
  const pe = 0x80
  const optionalSize = is64 ? 240 : 224
  const sectionTable = pe + 24 + optionalSize
  const raw = 0x200
  const bytes = Buffer.alloc(0x600)
  bytes.write('MZ', 0, 'ascii')
  bytes.writeUInt32LE(pe, 0x3c)
  bytes.set([0x50, 0x45, 0, 0], pe)
  bytes.writeUInt16LE(is64 ? 0x8664 : 0x014c, pe + 4)
  bytes.writeUInt16LE(1, pe + 6)
  bytes.writeUInt16LE(optionalSize, pe + 20)
  const optional = pe + 24
  bytes.writeUInt16LE(is64 ? 0x20b : 0x10b, optional)
  bytes.writeUInt32LE(16, optional + (is64 ? 108 : 92))
  const directory = optional + (is64 ? 112 : 96) + 8
  bytes.writeUInt32LE(0x1000, directory)
  bytes.writeUInt32LE(40, directory + 4)
  bytes.write('.rdata', sectionTable, 'ascii')
  bytes.writeUInt32LE(0x400, sectionTable + 8)
  bytes.writeUInt32LE(0x1000, sectionTable + 12)
  bytes.writeUInt32LE(0x400, sectionTable + 16)
  bytes.writeUInt32LE(raw, sectionTable + 20)
  // Import descriptor: OriginalFirstThunk, DLL name RVA, and FirstThunk.
  bytes.writeUInt32LE(0x1040, raw)
  bytes.writeUInt32LE(0x1080, raw + 12)
  bytes.writeUInt32LE(0x1060, raw + 16)
  bytes.writeUInt32LE(0, raw + 20)
  const width = is64 ? 8 : 4
  const writeThunk = (offset, value) => is64 ? bytes.writeBigUInt64LE(BigInt(value), offset) : bytes.writeUInt32LE(Number(value), offset)
  writeThunk(raw + 0x40, ordinal ? (is64 ? 0x8000000000000007n : 0x80000007n) : 0x1090)
  writeThunk(raw + 0x40 + width, 0)
  writeThunk(raw + 0x60, ordinal ? (is64 ? 0x8000000000000007n : 0x80000007n) : 0x1090)
  writeThunk(raw + 0x60 + width, 0)
  bytes.write('KERNEL32.dll', raw + 0x80, 'ascii')
  bytes.writeUInt16LE(0, raw + 0x90)
  if (!ordinal) bytes.write('CreateFileW', raw + 0x92, 'ascii')
  return bytes
}

function makePeWithResources() {
  const bytes = makePeWithImports()
  const pe = bytes.readUInt32LE(0x3c)
  const optional = pe + 24
  const directory = optional + 96 + 2 * 8
  bytes.writeUInt32LE(0x1100, directory)
  bytes.writeUInt32LE(0x100, directory + 4)
  const base = 0x300 // RVA 0x1100 maps to raw offset 0x300.
  // Type -> name -> language -> IMAGE_RESOURCE_DATA_ENTRY.
  bytes.writeUInt16LE(1, base + 14)
  bytes.writeUInt32LE(24, base + 16) // RT_MANIFEST
  bytes.writeUInt32LE(0x80000020, base + 20)
  bytes.writeUInt16LE(1, base + 0x20 + 14)
  bytes.writeUInt32LE(1, base + 0x20 + 16)
  bytes.writeUInt32LE(0x80000040, base + 0x20 + 20)
  bytes.writeUInt16LE(1, base + 0x40 + 14)
  bytes.writeUInt32LE(1033, base + 0x40 + 16)
  bytes.writeUInt32LE(0x60, base + 0x40 + 20)
  bytes.writeUInt32LE(0x1180, base + 0x60)
  bytes.writeUInt32LE(12, base + 0x64)
  bytes.writeUInt32LE(65001, base + 0x68)
  bytes.write('<assembly/>', 0x380, 'ascii')
  return bytes
}

test('parses bounded PE resource type, name, language, and payload metadata', () => {
  const report = inspectPeDirectories(makePeWithResources())
  assert.equal(report.resources.length, 1)
  assert.deepEqual(report.resources[0], {
    type: 'MANIFEST', name: '1', language: 1033, dataRva: 0x1180, size: 12, codePage: 65001,
  })
  assert.deepEqual(report.issues, [])
})

test('rejects PE resource directory cycles and payloads outside file bounds', () => {
  const cyclic = makePeWithResources()
  const pe = cyclic.readUInt32LE(0x3c)
  const directory = pe + 24 + 96 + 2 * 8
  const base = 0x300
  cyclic.writeUInt32LE(0x80000000, base + 20)
  const cycleReport = inspectPeDirectories(cyclic)
  assert.ok(cycleReport.issues.some(issue => issue.includes('cycle or repeated directory')))

  const outOfRange = makePeWithResources()
  outOfRange.writeUInt32LE(0x1fff, base + 0x60)
  outOfRange.writeUInt32LE(0x200, base + 0x64)
  const rangeReport = inspectPeDirectories(outOfRange)
  assert.ok(rangeReport.issues.some(issue => issue.includes('Resource payload range')))
})


test('extracts named imported PE functions alongside their DLLs', () => {
  const report = inspectPeDirectories(makePeWithImports())
  assert.deepEqual(report.imports, ['KERNEL32.dll'])
  assert.deepEqual(report.importedFunctions, [{ library: 'KERNEL32.dll', name: 'CreateFileW' }])
})

test('rejects ambiguous PE RVA mappings from overlapping section virtual ranges', () => {
  const bytes = makePeWithImports()
  const pe = 0x80, optionalSize = 224, sectionTable = pe + 24 + optionalSize
  bytes.writeUInt16LE(2, pe + 6)
  bytes.copy(bytes, sectionTable + 40, sectionTable, sectionTable + 40)
  const report = inspectPeDirectories(bytes)
  assert.deepEqual(report.imports, [])
  assert.ok(report.issues.some(issue => issue.includes('overlapping virtual-address ranges')))
})

function makePeWithCodeView({ format = 'RSDS', malformed = false } = {}) {
  const bytes = makePeWithImports()
  const pe = 0x80, optional = pe + 24, raw = 0x200
  const directory = optional + 96 + 6 * 8
  bytes.writeUInt32LE(0x1180, directory)
  bytes.writeUInt32LE(28, directory + 4)
  const entry = raw + 0x180, data = raw + 0x1c0
  bytes.writeUInt32LE(0x12345678, entry + 4)
  bytes.writeUInt32LE(2, entry + 12)
  const record = format === 'RSDS'
    ? Buffer.concat([Buffer.from('RSDS'), Buffer.from('00112233445566778899aabbccddeeff', 'hex'), Buffer.from([1, 0, 0, 0]), Buffer.from('C:\\build\\sample.pdb\0')])
    : Buffer.concat([Buffer.from('NB10'), Buffer.alloc(4), Buffer.from([0x78, 0x56, 0x34, 0x12]), Buffer.from([2, 0, 0, 0]), Buffer.from('legacy.pdb\0')])
  bytes.writeUInt32LE(malformed ? 8 : record.length, entry + 16)
  bytes.writeUInt32LE(0x11c0, entry + 20)
  bytes.writeUInt32LE(data, entry + 24)
  record.copy(bytes, data)
  return bytes
}

test('extracts RSDS CodeView GUID, age, PDB path, and timestamp', () => {
  const report = inspectPeDirectories(makePeWithCodeView())
  assert.deepEqual(report.codeView, [{
    format: 'RSDS', guid: '00112233-4455-6677-8899-aabbccddeeff',
    age: 1, pdbPath: 'C:\\build\\sample.pdb', timestamp: 0x12345678,
  }])
  assert.deepEqual(report.issues, [])
})

test('extracts legacy NB10 CodeView PDB records', () => {
  const report = inspectPeDirectories(makePeWithCodeView({ format: 'NB10' }))
  assert.deepEqual(report.codeView, [{
    format: 'NB10', age: 2, pdbPath: 'legacy.pdb', timestamp: 0x12345678,
  }])
})

test('reports truncated CodeView records safely', () => {
  const report = inspectPeDirectories(makePeWithCodeView({ malformed: true }))
  assert.ok(report.issues.some(issue => issue.includes('CodeView record is truncated')))
})

function makePeWithTls({ is64 = false, truncatedCallbacks = false } = {}) {
  const bytes = makePeWithImports({ is64 })
  const pe = 0x80, optional = pe + 24, raw = 0x200
  const imageBase = is64 ? 0x140000000n : 0x400000n
  if (is64) bytes.writeBigUInt64LE(imageBase, optional + 24)
  else bytes.writeUInt32LE(Number(imageBase), optional + 28)
  const directory = optional + (is64 ? 112 : 96) + 9 * 8
  bytes.writeUInt32LE(0x1180, directory)
  bytes.writeUInt32LE(is64 ? 40 : 24, directory + 4)
  const writeVa = (offset, value) => is64
    ? bytes.writeBigUInt64LE(BigInt(value), offset)
    : bytes.writeUInt32LE(Number(value), offset)
  const width = is64 ? 8 : 4
  const tlsAt = raw + 0x180
  writeVa(tlsAt, imageBase + 0x1100n)
  writeVa(tlsAt + width, imageBase + 0x1120n)
  writeVa(tlsAt + width * 2, imageBase + 0x1170n)
  writeVa(tlsAt + width * 3, imageBase + 0x11d0n)
  bytes.writeUInt32LE(12, tlsAt + width * 4)
  bytes.writeUInt32LE(0x400000, tlsAt + width * 4 + 4)
  writeVa(raw + 0x1d0, imageBase + 0x1200n)
  if (!truncatedCallbacks) writeVa(raw + 0x1d0 + width, 0n)
  else return bytes.subarray(0, raw + 0x1d0 + width)
  return bytes
}

test('extracts PE TLS template and callback RVAs for PE32', () => {
  const report = inspectPeDirectories(makePeWithTls())
  assert.deepEqual(report.tls, {
    rawDataSize: 0x20, zeroFillSize: 12, characteristics: 0x400000, callbackRvas: [0x1200],
  })
  assert.deepEqual(report.issues, [])
})

test('extracts PE32+ TLS callbacks with 64-bit VA conversion', () => {
  const report = inspectPeDirectories(makePeWithTls({ is64: true }))
  assert.deepEqual(report.tls, {
    rawDataSize: 0x20, zeroFillSize: 12, characteristics: 0x400000, callbackRvas: [0x1200],
  })
})

test('reports malformed PE TLS callback arrays without throwing', () => {
  const report = inspectPeDirectories(makePeWithTls({ truncatedCallbacks: true }))
  assert.ok(report.issues.some(issue => issue.includes('TLS callback array is truncated')))
})

function makePeWithBoundImports({ malformedName = false } = {}) {
  const bytes = makePeWithImports()
  const pe = 0x80, optional = pe + 24, raw = 0x200
  const directory = optional + 96 + 11 * 8
  bytes.writeUInt32LE(0x1180, directory)
  bytes.writeUInt32LE(64, directory + 4)
  // Descriptor + one forwarder reference + terminating descriptor.
  bytes.writeUInt32LE(0x12345678, raw + 0x180)
  bytes.writeUInt16LE(malformedName ? 0xffff : 24, raw + 0x184)
  bytes.writeUInt16LE(1, raw + 0x186)
  bytes.writeUInt32LE(0x87654321, raw + 0x188)
  bytes.writeUInt16LE(40, raw + 0x18c)
  bytes.writeUInt16LE(0, raw + 0x18e)
  bytes.writeUInt32LE(0, raw + 0x190)
  bytes.writeUInt16LE(0, raw + 0x194)
  bytes.writeUInt16LE(0, raw + 0x196)
  bytes.write('KERNELBASE.dll\0', raw + 0x198, 'ascii')
  bytes.write('API-MS-WIN-CORE.dll\0', raw + 0x1a8, 'ascii')
  return bytes
}

test('reports declared PE mitigation flags and writable-executable sections', () => {
  const bytes = makePeWithImports()
  const pe = 0x80, optional = pe + 24, section = optional + 224
  bytes.writeUInt16LE(3, optional + 68)
  bytes.writeUInt16LE(0x4160, optional + 70) // ASLR, DEP, high-entropy ASLR, CFG
  bytes.writeUInt32LE(0xe0000020, section + 36) // readable, writable, executable code section
  const report = inspectPeSecurityPosture(bytes)
  assert.equal(report.isPe, true)
  assert.equal(report.subsystem, 'Windows console')
  assert.equal(report.mitigations.find(item => item.name === 'ASLR / dynamic base')?.enabled, true)
  assert.equal(report.mitigations.find(item => item.name === 'DEP / NX compatibility')?.enabled, true)
  assert.equal(report.mitigations.find(item => item.name === 'Control Flow Guard')?.enabled, true)
  assert.deepEqual(report.writableExecutableSections, ['.rdata'])
  assert.equal(report.authenticode.status, 'not-present')
  assert.ok(report.limitations.some(item => item.includes('not verified')))
})

test('inspects bounded PE Authenticode certificate-table records without claiming trust', () => {
  const bytes = makePeWithImports()
  const pe = 0x80, optional = pe + 24
  const directory = optional + 96
  bytes.writeUInt32LE(16, optional + 92)
  bytes.writeUInt32LE(0x580, directory + 4 * 8)
  bytes.writeUInt32LE(16, directory + 4 * 8 + 4)
  bytes.writeUInt32LE(16, 0x580)
  bytes.writeUInt16LE(0x0200, 0x584)
  bytes.writeUInt16LE(2, 0x586)
  const report = inspectPeSecurityPosture(bytes)
  assert.equal(report.authenticode.status, 'present')
  assert.equal(report.authenticode.offset, 0x580)
  assert.deepEqual(report.authenticode.records, [{ length: 16, revision: 0x0200, type: 2 }])
  assert.ok(report.limitations.some(item => item.includes('signature trust')))
})

test('rejects malformed PE Authenticode certificate-table ranges and records', () => {
  const bytes = makePeWithImports()
  const pe = 0x80, optional = pe + 24, directory = optional + 96
  bytes.writeUInt32LE(16, optional + 92)
  bytes.writeUInt32LE(0x5f8, directory + 4 * 8)
  bytes.writeUInt32LE(16, directory + 4 * 8 + 4)
  assert.equal(inspectPeSecurityPosture(bytes).authenticode.status, 'invalid')
  bytes.writeUInt32LE(0x580, directory + 4 * 8)
  bytes.writeUInt32LE(16, 0x580)
  assert.equal(inspectPeSecurityPosture(bytes).authenticode.status, 'invalid')
})

test('reports PE image identity and computes its non-cryptographic checksum', () => {
  const bytes = makePeWithImports()
  const pe = bytes.readUInt32LE(0x3c)
  const report = inspectPeSecurityPosture(bytes)
  assert.equal(report.imageIdentity?.machine, 'x86')
  assert.equal(report.imageIdentity?.timestamp, 0)
  assert.equal(report.imageIdentity?.linkerVersion, '0.0')
  assert.ok((report.imageIdentity?.checksum.calculated ?? 0) > 0)
  assert.equal(report.imageIdentity?.checksum.matches, false)
  bytes.writeUInt32LE(report.imageIdentity.checksum.calculated, pe + 24 + 64)
  const checked = inspectPeSecurityPosture(bytes)
  assert.equal(checked.imageIdentity?.checksum.matches, true)
})

test('identifies PE32+ machine type and documents checksum limitations', () => {
  const report = inspectPeSecurityPosture(makePeWithImports({ is64: true }))
  assert.equal(report.imageIdentity?.machine, 'x86-64')
  assert.ok(report.limitations.some(item => item.includes('non-cryptographic loader checksum')))
})

test('handles truncated and non-PE inputs in PE security posture inspection', () => {
  assert.equal(inspectPeSecurityPosture(Buffer.from('not a PE')).isPe, false)
  const bytes = Buffer.alloc(80)
  bytes.write('MZ', 0)
  bytes.writeUInt32LE(0x70, 0x3c)
  assert.equal(inspectPeSecurityPosture(bytes).isPe, false)
})

test('extracts PE bound-import timestamps and forwarded module references', () => {
  const report = inspectPeDirectories(makePeWithBoundImports())
  assert.deepEqual(report.boundImports, [{
    library: 'KERNELBASE.dll',
    timestamp: 0x12345678,
    forwarders: [{ library: 'API-MS-WIN-CORE.dll', timestamp: 0x87654321 }],
  }])
  assert.deepEqual(report.issues, [])
})

test('reports malformed PE bound-import module-name offsets safely', () => {
  const report = inspectPeDirectories(makePeWithBoundImports({ malformedName: true }))
  assert.deepEqual(report.boundImports, [])
  assert.ok(report.issues.some(issue => issue.includes('invalid module-name offset')))
})

function makePeWithDelayImports({ is64 = false, rvaBased = true } = {}) {
  const bytes = makePeWithImports({ is64 })
  const pe = 0x80, optional = pe + 24
  const directory = optional + (is64 ? 112 : 96) + 13 * 8
  const raw = 0x200
  bytes.writeUInt32LE(0x10c0, directory)
  bytes.writeUInt32LE(64, directory + 4)
  // RVA-based ImgDelayDescr; a zero descriptor terminates the table.
  bytes.writeUInt32LE(rvaBased ? 1 : 0, raw + 0xc0)
  bytes.writeUInt32LE(0x1080, raw + 0xc4)
  bytes.writeUInt32LE(0x1140, raw + 0xcc)
  bytes.writeUInt32LE(0x1120, raw + 0xd0)
  if (is64) {
    bytes.writeBigUInt64LE(0x1090n, raw + 0x120)
    bytes.writeBigUInt64LE(0n, raw + 0x128)
  } else {
    bytes.writeUInt32LE(0x1090, raw + 0x120)
    bytes.writeUInt32LE(0, raw + 0x124)
  }
  return bytes
}

test('extracts RVA-based PE delay-load DLL and function requirements', () => {
  const report = inspectPeDirectories(makePeWithDelayImports())
  assert.deepEqual(report.delayImports, ['KERNEL32.dll'])
  assert.deepEqual(report.delayImportedFunctions, [{ library: 'KERNEL32.dll', name: 'CreateFileW' }])
})

test('extracts delay-load imports from PE32+ thunk tables', () => {
  const report = inspectPeDirectories(makePeWithDelayImports({ is64: true }))
  assert.deepEqual(report.delayImportedFunctions, [{ library: 'KERNEL32.dll', name: 'CreateFileW' }])
})

test('reports unsupported VA-based delay-import descriptors without guessing', () => {
  const report = inspectPeDirectories(makePeWithDelayImports({ rvaBased: false }))
  assert.deepEqual(report.delayImports, [])
  assert.ok(report.issues.some(issue => issue.includes('VA-based delay-import descriptor')))
})

test('reports ordinal-only PE imports without inventing function names', () => {
  const report = inspectPeDirectories(makePeWithImports({ ordinal: true }))
  assert.deepEqual(report.importedFunctions, [{ library: 'KERNEL32.dll', name: 'ordinal #7', ordinal: 7 }])
})

test('extracts imported function names from PE32+ thunk tables', () => {
  const report = inspectPeDirectories(makePeWithImports({ is64: true }))
  assert.deepEqual(report.importedFunctions, [{ library: 'KERNEL32.dll', name: 'CreateFileW' }])
})

function makePeWithExports() {
  const pe = 0x80, optionalSize = 240
  const sectionTable = pe + 24 + optionalSize, raw = 0x200
  const bytes = Buffer.alloc(0x600)
  bytes.write('MZ', 0, 'ascii')
  bytes.writeUInt32LE(pe, 0x3c)
  bytes.set([0x50, 0x45, 0, 0], pe)
  bytes.writeUInt16LE(0x8664, pe + 4)
  bytes.writeUInt16LE(1, pe + 6)
  bytes.writeUInt16LE(optionalSize, pe + 20)
  const optional = pe + 24
  bytes.writeUInt16LE(0x20b, optional)
  bytes.writeUInt32LE(16, optional + 108)
  const directory = optional + 112
  bytes.writeUInt32LE(0x1000, directory)
  bytes.writeUInt32LE(0x100, directory + 4)
  bytes.write('.rdata', sectionTable, 'ascii')
  bytes.writeUInt32LE(0x400, sectionTable + 8)
  bytes.writeUInt32LE(0x1000, sectionTable + 12)
  bytes.writeUInt32LE(0x400, sectionTable + 16)
  bytes.writeUInt32LE(raw, sectionTable + 20)
  bytes.writeUInt32LE(5, raw + 16)
  bytes.writeUInt32LE(2, raw + 20)
  bytes.writeUInt32LE(1, raw + 24)
  bytes.writeUInt32LE(0x1040, raw + 28)
  bytes.writeUInt32LE(0x1050, raw + 32)
  bytes.writeUInt32LE(0x1060, raw + 36)
  bytes.writeUInt32LE(0x2000, raw + 0x40)
  bytes.writeUInt32LE(0x1080, raw + 0x44)
  bytes.writeUInt32LE(0x1070, raw + 0x50)
  bytes.writeUInt16LE(1, raw + 0x60)
  bytes.write('ForwardedFn', raw + 0x70, 'ascii')
  bytes.write('OTHERDLL.TargetFn', raw + 0x80, 'ascii')
  return bytes
}

test('maps PE exports to ordinals and RVAs and detects forwarded exports', () => {
  const report = inspectPeDirectories(makePeWithExports())
  assert.deepEqual(report.exports, ['ForwardedFn'])
  assert.deepEqual(report.exportedFunctions, [
    { name: null, ordinal: 5, rva: 0x2000 },
    { name: 'ForwardedFn', ordinal: 6, rva: 0x1080, forwardedTo: 'OTHERDLL.TargetFn' },
  ])
  assert.deepEqual(report.issues, [])
})

test('rejects malformed PE export ordinal indexes without throwing', () => {
  const bytes = makePeWithExports()
  bytes.writeUInt16LE(0xffff, 0x260)
  const report = inspectPeDirectories(bytes)
  assert.equal(report.exportedFunctions.length, 2)
  assert.ok(report.issues.some(issue => issue.includes('invalid name or function index')))
})

function makeFatMachO({ wide = false, little = false, overlap = false, truncated = false, mismatch = false, misaligned = false, reserved = false } = {}) {
  const stride = wide ? 32 : 20
  const firstOffset = 8 + stride * 2
  const secondOffset = overlap ? firstOffset + 8 : firstOffset + 32
  const total = truncated ? firstOffset + 4 : secondOffset + 32
  const bytes = Buffer.alloc(total)
  const write32 = little ? 'writeUInt32LE' : 'writeUInt32BE'
  const write64 = little ? 'writeBigUInt64LE' : 'writeBigUInt64BE'
  bytes.writeUInt32BE(wide ? (little ? 0xbfbafeca : 0xcafebabf) : (little ? 0xbebafeca : 0xcafebabe), 0)
  bytes[write32](2, 4)
  const entries = [
    { cpu: 0x01000007, offset: firstOffset, size: 32 },
    { cpu: 0x0100000c, offset: secondOffset, size: 32 },
  ]
  entries.forEach((entry, index) => {
    const at = 8 + index * stride
    bytes[write32](entry.cpu, at)
    if (wide) {
      bytes[write64](BigInt(entry.offset), at + 8)
      bytes[write64](BigInt(entry.size), at + 16)
      bytes[write32](misaligned ? 6 : 0, at + 24)
      bytes[write32](reserved ? 1 : 0, at + 28)
    } else {
      bytes[write32](entry.offset, at + 8)
      bytes[write32](entry.size, at + 12)
      bytes[write32](misaligned ? 6 : 0, at + 16)
    }
  })
  for (const [index, offset] of [firstOffset, secondOffset].entries()) {
    if (offset + 32 > bytes.length) continue
    bytes.writeUInt32BE(0xfeedfacf, offset)
    const thinCpu = mismatch && index === 1 ? entries[0].cpu : entries[index].cpu
    bytes.writeUInt32BE(thinCpu, offset + 4)
    bytes.writeUInt32BE(2, offset + 12)
  }
  return bytes
}

test('parses universal Mach-O architecture slices and their thin metadata', () => {
  const report = inspectMachOMetadata(makeFatMachO())
  assert.equal(report.isMachO, true)
  assert.equal(report.fileType, 'universal/fat Mach-O container')
  assert.deepEqual(report.slices.map(slice => slice.architecture), ['x86-64', 'ARM64'])
  assert.ok(report.slices.every(slice => slice.metadata.isMachO && slice.metadata.fileType === 'executable'))
  assert.deepEqual(report.issues, [])
})

test('parses 64-bit little-endian fat Mach-O architecture entries', () => {
  const report = inspectMachOMetadata(makeFatMachO({ wide: true, little: true }))
  assert.deepEqual(report.slices.map(slice => slice.architecture), ['x86-64', 'ARM64'])
  assert.deepEqual(report.issues, [])
})

test('rejects universal Mach-O slices whose thin CPU type disagrees with the fat architecture table', () => {
  const report = inspectMachOMetadata(makeFatMachO({ mismatch: true }))
  assert.equal(report.slices.length, 1)
  assert.ok(report.issues.some(issue => issue.includes('CPU type does not match')))
})

test('validates universal Mach-O slice alignment and fat_arch_64 reserved fields', () => {
  const misaligned = inspectMachOMetadata(makeFatMachO({ misaligned: true }))
  assert.equal(misaligned.slices.length, 0)
  assert.ok(misaligned.issues.some(issue => issue.includes('declared alignment')))
  const reserved = inspectMachOMetadata(makeFatMachO({ wide: true, reserved: true }))
  assert.equal(reserved.slices.length, 0)
  assert.ok(reserved.issues.some(issue => issue.includes('nonzero reserved field')))
})

test('rejects truncated, out-of-range, and overlapping universal Mach-O slices', () => {
  const truncated = inspectMachOMetadata(makeFatMachO({ truncated: true }))
  assert.ok(truncated.issues.some(issue => issue.includes('outside available file data')))
  const overlap = inspectMachOMetadata(makeFatMachO({ overlap: true }))
  assert.ok(overlap.issues.some(issue => issue.includes('overlaps another architecture slice')))
})


function makeManagedPe({ invalidMetadata = false, badStream = false, badTables = false, badSignature = false } = {}) {
  const bytes = Buffer.alloc(0x1000)
  const pe = 0x80, optionalSize = 224, optional = pe + 24
  const section = optional + optionalSize, raw = 0x200
  bytes.write('MZ', 0, 'ascii')
  bytes.writeUInt32LE(pe, 0x3c)
  bytes.write('PE\0\0', pe, 'binary')
  bytes.writeUInt16LE(0x014c, pe + 4)
  bytes.writeUInt16LE(1, pe + 6)
  bytes.writeUInt16LE(optionalSize, pe + 20)
  bytes.writeUInt16LE(0x10b, optional)
  bytes.writeUInt32LE(0x200, optional + 60)
  bytes.writeUInt32LE(16, optional + 92)
  bytes.writeUInt32LE(0x1000, optional + 96 + 14 * 8)
  bytes.writeUInt32LE(0x48, optional + 96 + 14 * 8 + 4)
  bytes.write('.text', section, 'ascii')
  bytes.writeUInt32LE(0x800, section + 8)
  bytes.writeUInt32LE(0x1000, section + 12)
  bytes.writeUInt32LE(0x800, section + 16)
  bytes.writeUInt32LE(raw, section + 20)
  // IMAGE_COR20_HEADER
  bytes.writeUInt32LE(0x48, raw)
  bytes.writeUInt16LE(2, raw + 4)
  bytes.writeUInt16LE(5, raw + 6)
  bytes.writeUInt32LE(invalidMetadata ? 0x9000 : 0x1100, raw + 8)
  bytes.writeUInt32LE(0x300, raw + 12)
  bytes.writeUInt32LE(1, raw + 16)
  bytes.writeUInt32LE(0x06000001, raw + 20)
  if (invalidMetadata) return bytes
  const root = raw + 0x100
  bytes.writeUInt32LE(0x424a5342, root)
  bytes.writeUInt16LE(1, root + 4)
  bytes.writeUInt16LE(1, root + 6)
  bytes.writeUInt32LE(0, root + 8)
  const version = Buffer.from('v4.0.30319\0\0')
  bytes.writeUInt32LE(version.length, root + 12)
  version.copy(bytes, root + 16)
  let cursor = root + 16 + Math.ceil(version.length / 4) * 4
  bytes.writeUInt16LE(0, cursor)
  bytes.writeUInt16LE(3, cursor + 2)
  cursor += 4
  const stream = (name, offset, size) => {
    bytes.writeUInt32LE(offset, cursor)
    bytes.writeUInt32LE(size, cursor + 4)
    bytes.write(name + '\0', cursor + 8, 'ascii')
    cursor += 8 + Math.ceil((name.length + 1) / 4) * 4
  }
  stream('#~', badStream ? 0x2ff : 0x80, 288)
  stream('#Strings', 0x200, 96)
  stream('#Blob', 0x260, 16)
  Buffer.from([0, 3, 0, 0, 1, 4, 0, 1, 1, 8, 5, 0, 1, 1, 0x1d, 8]).copy(bytes, root + 0x260)
  const tables = root + 0x80
  bytes.writeUInt32LE(0, tables)
  bytes[tables + 4] = 2
  bytes[tables + 5] = 0
  bytes[tables + 6] = 0
  bytes.writeBigUInt64LE((1n << 0n) | (1n << 2n) | (1n << 4n) | (1n << 6n) | (1n << 32n) | (1n << 35n), tables + 8)
  bytes.writeBigUInt64LE(0n, tables + 16)
  ;[1, 3, 3, 7, 1, 2].forEach((count, index) => bytes.writeUInt32LE(count, tables + 24 + index * 4))
  if (badTables) bytes.writeUInt32LE(0xffffffff, tables + 44)
  const strings = Buffer.from('\0Example\0Demo\0Main\0Run\0Worker\0DemoAssembly\0System.Runtime\0mscorlib\0counter\0displayName\0enabled\0', 'binary')
  strings.copy(bytes, root + 0x200)
  let row = tables + 48
  // Module: generation, name, and three GUID heap indexes.
  bytes.writeUInt16LE(0, row)
  bytes.writeUInt16LE(1, row + 2)
  row += 10
  // TypeDef rows: flags, name, namespace, extends, field-list, method-list.
  for (const [nameIndex, methodList, fieldList] of [[1, 1, 1], [14, 3, 2], [23, 5, 4]]) {
    bytes.writeUInt32LE(0x00100001, row)
    bytes.writeUInt16LE(nameIndex, row + 4)
    bytes.writeUInt16LE(9, row + 6)
    bytes.writeUInt16LE(0, row + 8)
    bytes.writeUInt16LE(fieldList, row + 10)
    bytes.writeUInt16LE(methodList, row + 12)
    row += 14
  }
  // Field rows: flags, name, and signature blob index.
  for (const name of ['counter', 'displayName', 'enabled']) {
    bytes.writeUInt16LE(1, row)
    bytes.writeUInt16LE(strings.indexOf(Buffer.from(name + '\0', 'binary')), row + 2)
    bytes.writeUInt16LE(0, row + 4)
    row += 6
  }
  // MethodDef rows: RVA, implementation flags, method flags, name, signature, params.
  for (let index = 0; index < 7; index++) {
    bytes.writeUInt32LE(0x2000 + index * 0x10, row)
    bytes.writeUInt16LE(0, row + 4)
    bytes.writeUInt16LE(6, row + 6)
    bytes.writeUInt16LE([14, 19, 23][index % 3], row + 8)
    bytes.writeUInt16LE(badSignature && index === 0 ? 0xffff : (index === 1 ? 5 : (index === 2 ? 10 : 1)), row + 10)
    bytes.writeUInt16LE(1, row + 12)
    row += 14
  }
  const stringIndex = value => strings.indexOf(Buffer.from(value + '\0', 'binary'))
  // Assembly identity row: hash algorithm, version, flags, public key, name, culture.
  bytes.writeUInt32LE(0x8004, row)
  ;[1, 2, 3, 4].forEach((value, index) => bytes.writeUInt16LE(value, row + 4 + index * 2))
  bytes.writeUInt32LE(0, row + 12)
  bytes.writeUInt16LE(0, row + 16)
  bytes.writeUInt16LE(stringIndex('DemoAssembly'), row + 18)
  bytes.writeUInt16LE(0, row + 20)
  row += 22
  for (const [name, major] of [['System.Runtime', 8], ['mscorlib', 4]]) {
    ;[major, 0, 0, 0].forEach((value, index) => bytes.writeUInt16LE(value, row + index * 2))
    bytes.writeUInt32LE(0, row + 8)
    bytes.writeUInt16LE(0, row + 12)
    bytes.writeUInt16LE(stringIndex(name), row + 14)
    bytes.writeUInt16LE(0, row + 16)
    bytes.writeUInt16LE(0, row + 18)
    row += 20
  }
  return bytes
}

test('inspects CLR metadata root, streams, and managed table row counts without loading code', () => {
  const report = inspectDotNetMetadata(makeManagedPe())
  assert.equal(report.isManaged, true)
  assert.equal(report.runtimeVersion, '2.5')
  assert.equal(report.metadataVersion, 'v4.0.30319')
  assert.equal(report.entryPointToken, 0x06000001)
  assert.equal(report.clrFlags, 1)
  assert.equal(report.metadataFlags, 0)
  assert.deepEqual(report.streams.map(stream => stream.name), ['#~', '#Strings', '#Blob'])
  assert.deepEqual(report.tableRowCounts, [
    { table: 'Module', index: 0, rows: 1 },
    { table: 'TypeDef', index: 2, rows: 3 },
    { table: 'Field', index: 4, rows: 3 },
    { table: 'MethodDef', index: 6, rows: 7 },
    { table: 'Assembly', index: 32, rows: 1 },
    { table: 'AssemblyRef', index: 35, rows: 2 },
  ])
  assert.deepEqual(report.typeDefinitions.map(item => item.name), ['Example', 'Main', 'Worker'])
  assert.deepEqual(report.fieldDefinitions.map(item => item.name), ['counter', 'displayName', 'enabled'])
  assert.deepEqual(report.fieldDefinitions.map(item => item.token), [0x04000001, 0x04000002, 0x04000003])
  assert.deepEqual(report.fieldDefinitions.map(item => item.declaringType), ['Demo.Example', 'Demo.Main', 'Demo.Worker'])
  assert.deepEqual(report.typeDefinitions.map(item => item.token), [0x02000001, 0x02000002, 0x02000003])
  assert.deepEqual(report.typeDefinitions.map(item => item.namespace), ['Demo', 'Demo', 'Demo'])
  assert.deepEqual(report.methodDefinitions.map(item => item.name), ['Main', 'Run', 'Worker', 'Main', 'Run', 'Worker', 'Main'])
  assert.deepEqual(report.methodDefinitions.map(item => item.token), [0x06000001, 0x06000002, 0x06000003, 0x06000004, 0x06000005, 0x06000006, 0x06000007])
  assert.deepEqual(report.methodDefinitions.map(item => item.declaringType), ['Demo.Example', 'Demo.Example', 'Demo.Main', 'Demo.Main', 'Demo.Worker', 'Demo.Worker', 'Demo.Worker'])
  assert.equal(report.methodDefinitions[0].rva, 0x2000)
  assert.deepEqual(report.methodDefinitions[0].signature, { callingConvention: 'default', genericParameterCount: 0, parameterCount: 0, returnType: 'void', parameterTypes: [], complete: true })
  assert.deepEqual(report.methodDefinitions[1].signature, { callingConvention: 'default', genericParameterCount: 0, parameterCount: 1, returnType: 'void', parameterTypes: ['int32'], complete: true })
  assert.deepEqual(report.methodDefinitions[2].signature?.parameterTypes, ['int32[]'])
  assert.deepEqual(report.assemblyIdentity, { name: 'DemoAssembly', version: '1.2.3.4', culture: '', flags: 0, hashAlgorithm: 0x8004, publicKeyBlobIndex: 0 })
  assert.deepEqual(report.assemblyReferences.map(item => [item.name, item.version]), [['System.Runtime', '8.0.0.0'], ['mscorlib', '4.0.0.0']])
  assert.equal(report.issues.length, 0)
  assert.match(report.limitations.join(' '), /other metadata tables/)
})

test('rejects invalid CLR metadata RVAs and stream ranges without throwing', () => {
  const invalid = inspectDotNetMetadata(makeManagedPe({ invalidMetadata: true }))
  assert.equal(invalid.isManaged, true)
  assert.ok(invalid.issues.some(issue => issue.includes('does not map unambiguously')))
  const badStream = inspectDotNetMetadata(makeManagedPe({ badStream: true }))
  assert.equal(badStream.isManaged, true)
  assert.ok(badStream.issues.some(issue => issue.includes('exceeds metadata-root bounds')))
})

test('rejects CLR table row counts that exceed the metadata stream bounds', () => {
  const report = inspectDotNetMetadata(makeManagedPe({ badTables: true }))
  assert.equal(report.isManaged, true)
  assert.ok(report.issues.some(issue => issue.includes('AssemblyRef rows exceed the tables-stream bounds')))
})

test('does not classify a native PE without a CLR data directory as managed', () => {
  const bytes = makeManagedPe()
  bytes.writeUInt32LE(0, 0x80 + 24 + 96 + 14 * 8)
  bytes.writeUInt32LE(0, 0x80 + 24 + 96 + 14 * 8 + 4)
  const report = inspectDotNetMetadata(bytes)
  assert.equal(report.isManaged, false)
  assert.deepEqual(report.issues, [])
})


test('handles invalid CLR method signature blob indexes without throwing', () => {
  const report = inspectDotNetMetadata(makeManagedPe({ badSignature: true }))
  assert.equal(report.isManaged, true)
  assert.equal(report.methodDefinitions[0].signature, null)
  assert.equal(report.methodDefinitions[1].signature?.parameterTypes[0], 'int32')
})
