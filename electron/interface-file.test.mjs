import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveInterfaceFilePath } from './interface-file.ts'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-interface-'))
  const ui = path.join(root, 'dist')
  const outside = path.join(root, 'outside')
  fs.mkdirSync(ui)
  fs.mkdirSync(outside)
  fs.writeFileSync(path.join(ui, 'index.html'), 'app')
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret')
  return { root, ui, outside }
}

test('resolves the app root to index.html', () => {
  const f = fixture()
  try { assert.equal(resolveInterfaceFilePath(f.ui, '/'), path.join(f.ui, 'index.html')) }
  finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('resolves ordinary assets inside the app root', () => {
  const f = fixture()
  try { assert.equal(resolveInterfaceFilePath(f.ui, '/index.html'), path.join(f.ui, 'index.html')) }
  finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects URL traversal outside the app root', () => {
  const f = fixture()
  try { assert.equal(resolveInterfaceFilePath(f.ui, '/../outside/secret.txt'), null) }
  finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects malformed percent encoding', () => {
  const f = fixture()
  try { assert.equal(resolveInterfaceFilePath(f.ui, '/%E0%A4%A'), null) }
  finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects an asset symlink that resolves outside the app root', t => {
  const f = fixture()
  try {
    const link = path.join(f.ui, 'secret.txt')
    try { fs.symlinkSync(path.join(f.outside, 'secret.txt'), link, 'file') }
    catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(error?.code)) {
        t.skip('Symlink creation is unavailable in this environment')
        return
      }
      throw error
    }
    assert.equal(resolveInterfaceFilePath(f.ui, '/secret.txt'), null)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})
