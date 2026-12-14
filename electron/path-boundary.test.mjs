import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { isPathInside } from './path-boundary.ts'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-path-boundary-'))
  const workspace = path.join(root, 'workspace')
  const outside = path.join(root, 'outside')
  fs.mkdirSync(workspace)
  fs.mkdirSync(outside)
  fs.writeFileSync(path.join(workspace, 'inside.txt'), 'inside')
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret')
  return { root, workspace, outside }
}

function symlinkOrSkip(t, target, link, type) {
  try {
    fs.symlinkSync(target, link, type)
    return true
  } catch (error) {
    if (['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL'].includes(error.code)) {
      t.skip('Symlink creation is unavailable in this environment')
      return false
    }
    throw error
  }
}

test('accepts ordinary files and not-yet-created descendants inside workspace', () => {
  const f = fixture()
  try {
    assert.equal(isPathInside(path.join(f.workspace, 'inside.txt'), f.workspace), true)
    assert.equal(isPathInside(path.join(f.workspace, 'new', 'output.txt'), f.workspace), true)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects ordinary paths outside workspace', () => {
  const f = fixture()
  try { assert.equal(isPathInside(path.join(f.outside, 'secret.txt'), f.workspace), false) }
  finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects a file symlink from workspace to an outside file', t => {
  const f = fixture()
  try {
    const link = path.join(f.workspace, 'linked-secret.txt')
    if (!symlinkOrSkip(t, path.join(f.outside, 'secret.txt'), link, 'file')) return
    assert.equal(isPathInside(link, f.workspace), false)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects a not-yet-created file below a symlinked outside directory', t => {
  const f = fixture()
  try {
    const link = path.join(f.workspace, 'outside-link')
    if (!symlinkOrSkip(t, f.outside, link, 'dir')) return
    assert.equal(isPathInside(path.join(link, 'new-file.txt'), f.workspace), false)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('accepts a symlink whose target remains inside workspace', t => {
  const f = fixture()
  try {
    const link = path.join(f.workspace, 'inside-link')
    if (!symlinkOrSkip(t, path.join(f.workspace, 'inside.txt'), link, 'file')) return
    assert.equal(isPathInside(link, f.workspace), true)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('rejects dangling symlinks instead of treating them as missing destinations', t => {
  const f = fixture()
  try {
    const link = path.join(f.workspace, 'dangling')
    if (!symlinkOrSkip(t, path.join(f.outside, 'not-created.txt'), link, 'file')) return
    assert.equal(isPathInside(link, f.workspace), false)
  } finally { fs.rmSync(f.root, { recursive: true, force: true }) }
})

test('supports a not-yet-created workspace root while resolving both paths canonically', () => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-missing-workspace-'))
  try {
    const root = path.join(parent, 'absent')
    assert.equal(isPathInside(path.join(root, 'file.txt'), root), true)
  } finally { fs.rmSync(parent, { recursive: true, force: true }) }
})
