import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverRobloxToolchain } from '../shared/roblox-toolchain.ts'

test('discovers a pinned Roblox toolchain across configured and PATH roots', () => {
  const existing = new Set([
    'C:/Tools/Rokit/rokit.exe',
    'C:/Tools/Rojo/rojo.exe',
    'C:/Tools/Luau/luau-lsp.exe',
    'C:/Tools/Selene/selene.exe',
  ])
  const reports = discoverRobloxToolchain({
    platform: 'win32',
    roots: { rokit: 'C:/Tools/Rokit' },
    pathEntries: ['C:/Tools/Rojo', 'C:/Tools/Luau', 'C:/Tools/Selene'],
    exists: file => existing.has(file),
  })
  assert.equal(reports.length, 12)
  assert.deepEqual(reports.filter(item => item.installed).map(item => item.id), ['rojo', 'rokit', 'selene', 'luau-lsp'])
  assert.ok(reports.filter(item => item.installed).every(item => item.limitations.some(note => /never launches/i.test(note))))
})

test('reports absent tools and environment variable hints without executing anything', () => {
  const reports = discoverRobloxToolchain({ platform: 'linux', exists: () => false })
  assert.ok(reports.every(item => !item.installed && item.executable === null))
  assert.match(reports.find(item => item.id === 'rojo').limitations.join(' '), /ROJO_HOME/)
  assert.match(reports.find(item => item.id === 'pesde').limitations.join(' '), /PESDE_HOME/)
})

test('deduplicates roots and returns the first discovered executable', () => {
  const checked = []
  const reports = discoverRobloxToolchain({
    platform: 'linux',
    roots: { rojo: '/opt/rojo/' },
    commonRoots: ['/opt/rojo', '/other'],
    pathEntries: ['/opt/rojo'],
    exists: file => { checked.push(file); return file === '/opt/rojo/rojo' },
  })
  const rojo = reports.find(item => item.id === 'rojo')
  assert.equal(rojo.installed, true)
  assert.equal(rojo.executable, '/opt/rojo/rojo')
  assert.equal(checked.filter(file => file === '/opt/rojo/rojo').length, 1)
})
