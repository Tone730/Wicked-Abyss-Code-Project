import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { findTool, runTool } from './tools.ts'

test('builds a static reconstruction dossier with hash, observations, and limitations', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-reconstruction-'))
  try {
    const bytes = Buffer.from('MZ' + '\\0'.repeat(60) + 'Readable application marker')
    await fs.writeFile(path.join(workspace, 'sample.bin'), bytes)
    const tool = findTool('build_reconstruction_dossier')
    assert.ok(tool)
    const result = await runTool(tool, { path: 'sample.bin', max_strings: 20 }, {
      workspace, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /Reverse-engineering reconstruction dossier/)
    assert.match(result.text, /SHA-256:/)
    assert.match(result.text, /Readable application marker/)
    assert.match(result.text, /does not decompile into original source|Original comments/)
    assert.equal((await fs.readFile(path.join(workspace, 'sample.bin'))).equals(bytes), true)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
})

test('rejects reconstruction analysis through an external symlink', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-reconstruction-workspace-'))
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-reconstruction-outside-'))
  try {
    await fs.writeFile(path.join(outside, 'outside.bin'), Buffer.from('outside data'))
    await fs.symlink(path.join(outside, 'outside.bin'), path.join(workspace, 'linked.bin'))
    const tool = findTool('build_reconstruction_dossier')
    assert.ok(tool)
    const result = await runTool(tool, { path: 'linked.bin' }, {
      workspace, signal: new AbortController().signal, onOutput() {},
    })
    assert.equal(result.isError, true)
    assert.match(result.text, /external symlink targets/)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
    await fs.rm(outside, { recursive: true, force: true })
  }
})

function makeUniversalMachO() {
  const makeSlice = (cpuType, library, uuidSeed) => {
    const name = Buffer.from(library + '\\0')
    const dylibSize = 24 + name.length
    const dylibCommandSize = (dylibSize + 3) & ~3
    const uuidCommandSize = 24
    const slice = Buffer.alloc(32 + dylibCommandSize + uuidCommandSize)
    slice.writeUInt32LE(0xfeedfacf, 0)
    slice.writeUInt32LE(cpuType, 4)
    slice.writeUInt32LE(0, 8)
    slice.writeUInt32LE(2, 12)
    slice.writeUInt32LE(2, 16)
    slice.writeUInt32LE(dylibCommandSize + uuidCommandSize, 20)
    slice.writeUInt32LE(0xc, 32)
    slice.writeUInt32LE(dylibCommandSize, 36)
    slice.writeUInt32LE(24, 40)
    name.copy(slice, 56)
    const uuidAt = 32 + dylibCommandSize
    slice.writeUInt32LE(0x1b, uuidAt)
    slice.writeUInt32LE(uuidCommandSize, uuidAt + 4)
    for (let i = 0; i < 16; i++) slice[uuidAt + 8 + i] = (uuidSeed + i) & 0xff
    return slice
  }
  const slices = [
    { cpu: 0x01000007, bytes: makeSlice(0x01000007, '@rpath/libx86.dylib', 1) },
    { cpu: 0x0100000c, bytes: makeSlice(0x0100000c, '@rpath/libarm.dylib', 33) },
  ]
  const tableSize = 8 + slices.length * 20
  const offsets = [tableSize, tableSize + slices[0].bytes.length]
  const output = Buffer.alloc(tableSize + slices.reduce((sum, item) => sum + item.bytes.length, 0))
  output.writeUInt32BE(0xcafebabe, 0)
  output.writeUInt32BE(slices.length, 4)
  slices.forEach((item, index) => {
    const at = 8 + index * 20
    output.writeUInt32BE(item.cpu, at)
    output.writeUInt32BE(0, at + 4)
    output.writeUInt32BE(offsets[index], at + 8)
    output.writeUInt32BE(item.bytes.length, at + 12)
    output.writeUInt32BE(0, at + 16)
    item.bytes.copy(output, offsets[index])
  })
  return output
}

test('includes per-architecture universal Mach-O metadata in reconstruction dossiers', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-reconstruction-fat-'))
  try {
    await fs.writeFile(path.join(workspace, 'universal.bin'), makeUniversalMachO())
    const tool = findTool('build_reconstruction_dossier')
    assert.ok(tool)
    const result = await runTool(tool, { path: 'universal.bin' }, {
      workspace, signal: new AbortController().signal, onOutput() {},
    })
    assert.match(result.text, /universal\/fat with 2 parsed architecture slices/)
    assert.match(result.text, /Architecture slice: x86-64/)
    assert.match(result.text, /Architecture slice: ARM64/)
    assert.match(result.text, /x86-64 linked dylibs: @rpath\/libx86\.dylib/)
    assert.match(result.text, /ARM64 linked dylibs: @rpath\/libarm\.dylib/)
    assert.match(result.text, /x86-64 UUID:/)
    assert.match(result.text, /ARM64 UUID:/)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
})
