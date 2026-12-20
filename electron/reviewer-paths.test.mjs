import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { reviewerReadRequiresApproval } from './reviewer-paths.ts'

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-reviewer-paths-'))
  const workspace = path.join(root, 'workspace')
  const outside = path.join(root, 'outside')
  fs.mkdirSync(workspace)
  fs.mkdirSync(outside)
  const insideFile = path.join(workspace, 'source.ts')
  const outsideFile = path.join(outside, 'secret.txt')
  fs.writeFileSync(insideFile, 'safe')
  fs.writeFileSync(outsideFile, 'private')
  return { root, workspace, outside, insideFile, outsideFile }
}

test('allows a canonical file inside the reviewer workspace', () => {
  const f = fixture()
  try {
    assert.equal(reviewerReadRequiresApproval(f.workspace, [f.insideFile]), false)
  } finally {
    fs.rmSync(f.root, { recursive: true, force: true })
  }
})

test('requires approval for a canonical path outside the workspace', () => {
  const f = fixture()
  try {
    assert.equal(reviewerReadRequiresApproval(f.workspace, [f.outsideFile]), true)
  } finally {
    fs.rmSync(f.root, { recursive: true, force: true })
  }
})

test('fails closed when a requested path does not exist', () => {
  const f = fixture()
  try {
    assert.equal(reviewerReadRequiresApproval(f.workspace, [path.join(f.workspace, 'missing.txt')]), true)
  } finally {
    fs.rmSync(f.root, { recursive: true, force: true })
  }
})

test('detects a symlink inside the workspace that targets outside it', t => {
  const f = fixture()
  try {
    const link = path.join(f.workspace, 'linked-secret.txt')
    try {
      fs.symlinkSync(f.outsideFile, link, 'file')
    } catch (error) {
      if (['EPERM', 'EACCES', 'ENOTSUP'].includes(error?.code)) {
        t.skip('Symlink creation is unavailable in this environment')
        return
      }
      throw error
    }
    assert.equal(reviewerReadRequiresApproval(f.workspace, [link]), true)
  } finally {
    fs.rmSync(f.root, { recursive: true, force: true })
  }
})

test('fails closed when the workspace itself cannot be resolved', () => {
  assert.equal(reviewerReadRequiresApproval(path.join(os.tmpdir(), 'wicked-no-such-workspace'), []), true)
})
