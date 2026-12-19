import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { readContainedProjectFile } from './contained-project-file.ts'

async function fixture(run) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-contained-file-'))
  const root = path.join(base, 'project')
  const outside = path.join(base, 'outside')
  await fs.mkdir(root)
  await fs.mkdir(outside)
  try { await run({ root, outside }) } finally { await fs.rm(base, { recursive: true, force: true }) }
}

test('reads a regular project file', async () => fixture(async ({ root }) => {
  await fs.writeFile(path.join(root, 'project.json'), '{"schemaVersion":1}')
  assert.equal(await readContainedProjectFile(root, 'project.json'), '{"schemaVersion":1}')
}))

test('rejects a project file symlink escaping the project root', async t => fixture(async ({ root, outside }) => {
  await fs.writeFile(path.join(outside, 'project.json'), '{"external":true}')
  try { await fs.symlink(path.join(outside, 'project.json'), path.join(root, 'project.json'), 'file') }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error?.code)) return t.skip('File symlinks are unavailable in this environment')
    throw error
  }
  assert.equal(await readContainedProjectFile(root, 'project.json'), null)
}))

test('rejects missing and directory targets', async () => fixture(async ({ root }) => {
  assert.equal(await readContainedProjectFile(root, 'missing.json'), null)
  await fs.mkdir(path.join(root, 'directory'))
  assert.equal(await readContainedProjectFile(root, 'directory'), null)
}))
