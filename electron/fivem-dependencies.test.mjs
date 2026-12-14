import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeFiveMResourceGraph } from '../shared/fivem-dependencies.ts'

test('resolves declared dependencies and provider aliases', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'resources/[core]/qb-core', manifest: "fx_version 'cerulean'\nprovide 'qb-core-legacy'\n" },
    { path: 'resources/[jobs]/police', manifest: "dependency 'qb-core'\ndependencies { 'qb-core-legacy', 'ox_lib' }\n" },
    { path: 'resources/[lib]/ox_lib', manifest: "fx_version 'cerulean'\n" },
  ])
  assert.equal(graph.resources.length, 3)
  assert.equal(graph.edges.length, 3)
  assert.deepEqual(graph.missingDependencies, [])
  assert.deepEqual(graph.ambiguousDependencies, [])
  assert.deepEqual(graph.duplicateNames, [])
  assert.deepEqual(graph.cycles, [])
})

test('reports missing dependencies and ignores Lua comments', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'resources/shop', manifest: "-- dependency 'commented-out'\ndependency 'inventory'\n" },
  ])
  assert.deepEqual(graph.missingDependencies, [{ resource: 'shop', dependency: 'inventory' }])
  assert.equal(graph.resources[0]?.dependencies.includes('commented-out'), false)
})

test('reports ambiguous dependencies instead of silently choosing duplicate resources', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'one/shared', manifest: "fx_version 'cerulean'\n" },
    { path: 'two/shared', manifest: "fx_version 'cerulean'\n" },
    { path: 'shop', manifest: "dependency 'shared'\n" },
  ])
  assert.deepEqual(graph.duplicateNames, ['shared'])
  assert.deepEqual(graph.ambiguousDependencies, [{ resource: 'shop', dependency: 'shared', candidates: ['one/shared', 'two/shared'] }])
  assert.deepEqual(graph.edges, [])
  assert.deepEqual(graph.cycles, [])
})

test('detects cycles by resource identity despite unrelated duplicate names', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'one/duplicate', manifest: "fx_version 'cerulean'\n" },
    { path: 'two/duplicate', manifest: "fx_version 'cerulean'\n" },
    { path: 'a', manifest: "dependency 'b'\n" },
    { path: 'b', manifest: "dependency 'a'\n" },
  ])
  assert.deepEqual(graph.duplicateNames, ['duplicate'])
  assert.equal(graph.cycles.length, 1)
  assert.deepEqual(graph.cycles[0], ['a', 'b', 'a'])
})


test('reports self-dependencies and ambiguous provider aliases without inventing edges', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'resources/core', manifest: ["provide 'shared-api'", "dependency 'core'"].join(String.fromCharCode(10)) },
    { path: 'resources/legacy', manifest: "provide 'shared-api'" },
    { path: 'resources/consumer', manifest: "dependency 'shared-api'" },
  ])
  assert.deepEqual(graph.missingDependencies, [])
  assert.deepEqual(graph.ambiguousDependencies, [{
    resource: 'consumer',
    dependency: 'shared-api',
    candidates: ['resources/core', 'resources/legacy'],
  }])
  assert.deepEqual(graph.cycles, [['core', 'core']])
  assert.deepEqual(graph.edges, [{ from: 'core', to: 'core', dependency: 'core' }])
})

test('caps the number of analyzed resources', () => {
  const graph = analyzeFiveMResourceGraph([
    { path: 'a', manifest: '' },
    { path: 'b', manifest: '' },
    { path: 'c', manifest: '' },
  ], 2)
  assert.equal(graph.resources.length, 2)
  assert.equal(graph.capped, true)
})

test('ignores dependency and provider text inside Lua long-bracket strings', () => {
  const graph = analyzeFiveMResourceGraph([
    {
      path: 'resources/core',
      manifest: [
        "description [=[",
        "dependency 'ghost-resource'",
        "dependencies { 'ghost-library' }",
        "provide 'ghost-alias'",
        "]=]",
        "provide 'core-legacy'",
      ].join(String.fromCharCode(10)),
    },
    {
      path: 'resources/app',
      manifest: [
        "dependency 'core'",
        "dependency 'core-legacy'",
      ].join(String.fromCharCode(10)),
    },
  ])
  assert.deepEqual(graph.resources.find(resource => resource.name === 'core')?.provides, ['core-legacy'])
  assert.deepEqual(graph.resources.find(resource => resource.name === 'core')?.dependencies, [])
  assert.deepEqual(graph.resources.find(resource => resource.name === 'app')?.dependencies, ['core', 'core-legacy'])
  assert.deepEqual(graph.missingDependencies, [])
  assert.deepEqual(graph.edges, [
    { from: 'app', to: 'core', dependency: 'core' },
    { from: 'app', to: 'core', dependency: 'core-legacy' },
  ])
})

test('does not interpret directive-looking text inside ordinary Lua strings', () => {
  const graph = analyzeFiveMResourceGraph([
    {
      path: 'resources/core',
      manifest: [
        'description "documentation says dependency \'ghost\'"',
        'description "also provide \'ghost-alias\'"',
        'description "dependencies { \'ghost-library\' }"',
        "provide('core-api')",
      ].join(String.fromCharCode(10)),
    },
    { path: 'resources/app', manifest: "dependency('core-api')" },
  ])
  assert.deepEqual(graph.resources.find(resource => resource.name === 'core')?.provides, ['core-api'])
  assert.deepEqual(graph.resources.find(resource => resource.name === 'core')?.dependencies, [])
  assert.deepEqual(graph.missingDependencies, [])
  assert.deepEqual(graph.edges, [{ from: 'app', to: 'core', dependency: 'core-api' }])
})
