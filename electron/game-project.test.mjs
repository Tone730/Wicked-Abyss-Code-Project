import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { findTool, runTool } from './tools.ts'

async function invoke(name, input, workspace) {
  const tool = findTool(name)
  assert.ok(tool, `tool ${name} is registered`)
  return runTool(tool, input, { workspace, signal: new AbortController().signal, onOutput() {} })
}

test('game project scaffolds pass their matching manifest validators', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-game-validation-'))
  try {
    for (const engine of ['roblox', 'fivem', 'redm']) {
      const scaffold = await invoke('scaffold_game_project', {
        engine, path: `./${engine}-starter`, name: `Test ${engine}`, include_nui: engine === 'fivem',
      }, workspace)
      assert.equal(scaffold.isError, undefined, scaffold.text)
      const validation = await invoke('validate_game_project', { path: `./${engine}-starter` }, workspace)
      assert.equal(validation.isError, undefined, validation.text)
      assert.match(validation.text, /passed these basic checks/)
    }
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
})

test('game project validator reports missing manifest references and wrong engine targets', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-game-invalid-'))
  try {
    const root = path.join(workspace, 'resource')
    await fs.mkdir(root)
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client.lua'\nserver_script 'missing.lua'\n")
    await fs.writeFile(path.join(root, 'client.lua'), 'print("ok")')
    const result = await invoke('validate_game_project', { path: './resource', engine: 'redm' }, workspace)
    assert.match(result.text, /expected rdr3/)
    assert.match(result.text, /missing.lua/)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
})

test('game project validator rejects manifest paths escaping the project root', async () => {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-game-path-'))
  try {
    const root = path.join(workspace, 'resource')
    await fs.mkdir(root)
    await fs.writeFile(path.join(root, 'fxmanifest.lua'), "fx_version 'cerulean'\ngame 'gta5'\nclient_script '../outside.lua'\n")
    const result = await invoke('validate_game_project', { path: './resource' }, workspace)
    assert.match(result.text, /Path escapes project folder/)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
})
