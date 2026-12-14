import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { readGameProjectManifest } from './game-project-manifest.ts'

async function withTempDirs(run) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-manifest-'))
  const project = path.join(base, 'project')
  const outside = path.join(base, 'outside')
  await fs.mkdir(project)
  await fs.mkdir(outside)
  try { await run({ base, project, outside }) } finally { await fs.rm(base, { recursive: true, force: true }) }
}

test('reads a regular project manifest', async () => withTempDirs(async ({ project }) => {
  await fs.writeFile(path.join(project, 'fxmanifest.lua'), "fx_version 'cerulean'\\ngame 'gta5'\\n")
  assert.match(await readGameProjectManifest(project), /game 'gta5'/)
}))

test('rejects a manifest symlink that points outside the project', async t => withTempDirs(async ({ project, outside }) => {
  const external = path.join(outside, 'fxmanifest.lua')
  await fs.writeFile(external, "game 'rdr3'\\n")
  try { await fs.symlink(external, path.join(project, 'fxmanifest.lua'), 'file') }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error?.code)) return t.skip('File symlinks are unavailable in this environment')
    throw error
  }
  assert.equal(await readGameProjectManifest(project), '')
}))

test('allows an in-project manifest symlink', async t => withTempDirs(async ({ project }) => {
  const actual = path.join(project, 'manifest.lua')
  await fs.writeFile(actual, "game 'gta5'\\n")
  try { await fs.symlink(actual, path.join(project, 'fxmanifest.lua'), 'file') }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error?.code)) return t.skip('File symlinks are unavailable in this environment')
    throw error
  }
  assert.match(await readGameProjectManifest(project), /game 'gta5'/)
}))

test('returns empty text for a missing manifest', async () => withTempDirs(async ({ project }) => {
  assert.equal(await readGameProjectManifest(project), '')
}))


test('rejects an external Roblox project manifest symlink', async t => withTempDirs(async ({ project, outside }) => {
  const external = path.join(outside, 'default.project.json')
  await fs.writeFile(external, '{"name":"External"}')
  try { await fs.symlink(external, path.join(project, 'default.project.json'), 'file') }
  catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'ENOSYS'].includes(error?.code)) return t.skip('File symlinks are unavailable in this environment')
    throw error
  }
  assert.equal(await readGameProjectManifest(project, 'default.project.json'), '')
}))

test('reads an in-project Roblox project manifest', async () => withTempDirs(async ({ project }) => {
  const manifest = path.join(project, 'default.project.json')
  await fs.writeFile(manifest, '{"name":"Local"}')
  assert.equal(await readGameProjectManifest(project, 'default.project.json'), '{"name":"Local"}')
}))
