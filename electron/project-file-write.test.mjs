import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { atomicWriteProjectFile } from './project-file-write.ts'

async function withTempFile(run) {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wicked-project-write-'))
  const target = path.join(directory, 'project.txt')
  try {
    await fs.promises.writeFile(target, 'before', 'utf8')
    await run({ directory, target })
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true })
  }
}

test('atomically replaces an existing project file with the complete draft', async () => {
  await withTempFile(async ({ target }) => {
    const size = await atomicWriteProjectFile(target, 'after\ncomplete')
    assert.equal(await fs.promises.readFile(target, 'utf8'), 'after\ncomplete')
    assert.equal(size, Buffer.byteLength('after\ncomplete', 'utf8'))
  })
})

test('writes UTF-8 content and reports its byte length', async () => {
  await withTempFile(async ({ target }) => {
    const content = 'Wicked AI — café 🔥'
    assert.equal(await atomicWriteProjectFile(target, content), Buffer.byteLength(content, 'utf8'))
    assert.equal(await fs.promises.readFile(target, 'utf8'), content)
  })
})

test('does not leave temporary files after a successful replacement', async () => {
  await withTempFile(async ({ directory, target }) => {
    await atomicWriteProjectFile(target, 'done')
    const names = await fs.promises.readdir(directory)
    assert.deepEqual(names, ['project.txt'])
  })
})

test('preserves the existing file permission bits on POSIX systems', async () => {
  if (process.platform === 'win32') return
  await withTempFile(async ({ target }) => {
    await fs.promises.chmod(target, 0o640)
    await atomicWriteProjectFile(target, 'permission-safe')
    assert.equal((await fs.promises.stat(target)).mode & 0o777, 0o640)
  })
})

test('leaves the original file intact when the target cannot be statted', async () => {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'wicked-project-write-'))
  const missing = path.join(directory, 'missing.txt')
  try {
    await assert.rejects(() => atomicWriteProjectFile(missing, 'replacement'))
    assert.deepEqual(await fs.promises.readdir(directory), [])
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true })
  }
})
