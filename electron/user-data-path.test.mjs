import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { selectUserDataPath } from './user-data-path.ts'

test('uses legacy profile when branded profile does not exist', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-profile-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const legacy = path.join(root, 'AbyssCode')
  const branded = path.join(root, 'Wicked AI')
  fs.mkdirSync(legacy)
  fs.writeFileSync(path.join(legacy, 'chats.json'), 'preserve')
  assert.equal(selectUserDataPath(legacy, branded), legacy)
  assert.equal(fs.readFileSync(path.join(legacy, 'chats.json'), 'utf8'), 'preserve')
})

test('uses legacy profile when branded profile exists but is empty', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-profile-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const legacy = path.join(root, 'AbyssCode')
  const branded = path.join(root, 'Wicked AI')
  fs.mkdirSync(legacy)
  fs.mkdirSync(branded)
  assert.equal(selectUserDataPath(legacy, branded), legacy)
})

test('keeps a non-empty branded profile and does not overwrite either profile', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-profile-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const legacy = path.join(root, 'AbyssCode')
  const branded = path.join(root, 'Wicked AI')
  fs.mkdirSync(legacy)
  fs.mkdirSync(branded)
  fs.writeFileSync(path.join(legacy, 'old-chat.json'), 'old')
  fs.writeFileSync(path.join(branded, 'new-chat.json'), 'new')
  assert.equal(selectUserDataPath(legacy, branded), branded)
  assert.equal(fs.readFileSync(path.join(legacy, 'old-chat.json'), 'utf8'), 'old')
  assert.equal(fs.readFileSync(path.join(branded, 'new-chat.json'), 'utf8'), 'new')
})

test('uses branded profile if legacy profile is missing or not a directory', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-profile-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const branded = path.join(root, 'Wicked AI')
  fs.mkdirSync(branded)
  assert.equal(selectUserDataPath(path.join(root, 'missing'), branded), branded)
  const legacyFile = path.join(root, 'AbyssCode')
  fs.writeFileSync(legacyFile, 'not a directory')
  assert.equal(selectUserDataPath(legacyFile, branded), branded)
})

test('does not mistake a branded file for an empty profile directory', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-profile-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const legacy = path.join(root, 'AbyssCode')
  const branded = path.join(root, 'Wicked AI')
  fs.mkdirSync(legacy)
  fs.writeFileSync(branded, 'leave untouched')
  assert.equal(selectUserDataPath(legacy, branded), branded)
  assert.equal(fs.readFileSync(branded, 'utf8'), 'leave untouched')
})
