import assert from 'node:assert/strict'
import test from 'node:test'
import { inspectGameProjectManifest } from '../shared/game-project.ts'

test('parses Roblox Rojo mappings and validates the DataModel root', () => {
  const result = inspectGameProjectManifest('auto', {
    rojo: JSON.stringify({
      tree: {
        $className: 'DataModel',
        ReplicatedStorage: { Shared: { $path: 'src/shared' } },
        ServerScriptService: { Server: { $path: 'src/server' } },
      },
    }),
  })
  assert.equal(result.engine, 'roblox')
  assert.deepEqual(result.references.sort(), ['src/server', 'src/shared'])
  assert.deepEqual(result.issues, [])
})

test('reports invalid Rojo JSON and missing source mappings', () => {
  const malformed = inspectGameProjectManifest('roblox', { rojo: '{not json' })
  assert.ok(malformed.issues.some(issue => issue.includes('Invalid Rojo JSON')))
  const empty = inspectGameProjectManifest('roblox', { rojo: JSON.stringify({ tree: { $className: 'DataModel' } }) })
  assert.ok(empty.issues.some(issue => issue.includes('no $path source mappings')))
})

test('auto-detects FiveM and collects script, NUI, file, and data-file references', () => {
  const result = inspectGameProjectManifest('auto', {
    cfx: "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client.lua'\nserver_scripts { 'server.lua', 'server/*.lua' }\nui_page 'html/index.html'\nfiles { 'html/index.html', 'html/*.css' }\ndata_file 'HANDLING_FILE' 'data/handling.meta'\n",
  })
  assert.equal(result.engine, 'fivem')
  for (const reference of ['client.lua', 'server.lua', 'server/*.lua', 'html/index.html', 'html/*.css', 'data/handling.meta']) {
    assert.ok(result.references.includes(reference), `includes ${reference}`)
  }
  assert.deepEqual(result.issues, [])
})

test('auto-detects RedM and reports a mismatched GTA V target', () => {
  const redm = inspectGameProjectManifest('auto', {
    cfx: "fx_version 'cerulean'\ngame 'rdr3'\nclient_script 'client.lua'\n",
  })
  assert.equal(redm.engine, 'redm')
  assert.deepEqual(redm.issues, [])
  const mismatch = inspectGameProjectManifest('redm', {
    cfx: "fx_version 'cerulean'\ngame 'gta5'\n",
  })
  assert.ok(mismatch.issues.some(issue => issue.includes('expected rdr3')))
})

test('reports missing manifests and unknown project types', () => {
  assert.ok(inspectGameProjectManifest('roblox', {}).issues.includes('Missing default.project.json.'))
  assert.ok(inspectGameProjectManifest('fivem', {}).issues.includes('Missing fxmanifest.lua.'))
  assert.equal(inspectGameProjectManifest('auto', {}).engine, 'unknown')
})
