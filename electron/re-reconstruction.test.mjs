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

test('rejects binary header inspection through an external symlink', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-header-workspace-'))
  const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-header-outside-'))
  try {
    await fs.writeFile(path.join(outside, 'outside.bin'), Buffer.from('MZ'))
    await fs.symlink(path.join(outside, 'outside.bin'), path.join(workspace, 'linked.bin'))
    const tool = findTool('inspect_binary_header')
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
