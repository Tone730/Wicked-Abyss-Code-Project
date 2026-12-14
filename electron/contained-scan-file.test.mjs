import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { resolveContainedScanFile } from './contained-scan-file.ts'

test('resolves regular files within a scan root', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-scan-'))
  try {
    await fs.writeFile(path.join(root, 'source.txt'), 'safe')
    const result = await resolveContainedScanFile(root, 'source.txt')
    assert.ok(result)
    assert.equal(await fs.readFile(result.path, 'utf8'), 'safe')
    assert.equal(result.size, 4)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})

test('rejects scan results whose symlink target escapes the scan root', async t => {
  const parent = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-scan-'))
  const root = path.join(parent, 'root')
  const outside = path.join(parent, 'outside.txt')
  await fs.mkdir(root)
  await fs.writeFile(outside, 'private')
  try {
    try {
      await fs.symlink(outside, path.join(root, 'external.txt'))
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error.code)) {
        t.skip('symlink creation is unavailable on this platform')
        return
      }
      throw error
    }
    assert.equal(await resolveContainedScanFile(root, 'external.txt'), null)
  } finally {
    await fs.rm(parent, { recursive: true, force: true })
  }
})

test('rejects missing files and directories', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-scan-'))
  try {
    await fs.mkdir(path.join(root, 'folder'))
    assert.equal(await resolveContainedScanFile(root, 'missing.txt'), null)
    assert.equal(await resolveContainedScanFile(root, 'folder'), null)
  } finally {
    await fs.rm(root, { recursive: true, force: true })
  }
})
