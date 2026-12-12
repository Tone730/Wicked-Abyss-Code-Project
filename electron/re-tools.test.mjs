import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverGhidra } from '../shared/re-tools.ts'

test('discovers a Ghidra launcher and headless analyzer in GHIDRA_HOME', () => {
  const existing = new Set(['/opt/ghidra/ghidraRun', '/opt/ghidra/analyzeHeadless'])
  const result = discoverGhidra({
    platform: 'linux',
    home: '/opt/ghidra',
    exists: file => existing.has(file),
  })
  assert.equal(result.installed, true)
  assert.equal(result.home, '/opt/ghidra')
  assert.equal(result.launcher, '/opt/ghidra/ghidraRun')
  assert.equal(result.headlessAnalyzer, '/opt/ghidra/analyzeHeadless')
  assert.match(result.limitations.join(' '), /does not launch Ghidra/)
})

test('discovers Windows batch launchers in PATH entries', () => {
  const existing = new Set(['C:/Tools/Ghidra/ghidraRun.bat', 'C:/Tools/Ghidra/analyzeHeadless.bat'])
  const result = discoverGhidra({
    platform: 'win32',
    pathEntries: ['C:/Tools/Ghidra'],
    exists: file => existing.has(file),
  })
  assert.equal(result.installed, true)
  assert.equal(result.launcher, 'C:/Tools/Ghidra/ghidraRun.bat')
  assert.equal(result.headlessAnalyzer, 'C:/Tools/Ghidra/analyzeHeadless.bat')
})

test('reports a headless-only installation without inventing a launcher', () => {
  const result = discoverGhidra({
    platform: 'linux',
    commonRoots: ['/opt/ghidra-headless'],
    exists: file => file === '/opt/ghidra-headless/analyzeHeadless',
  })
  assert.equal(result.installed, true)
  assert.equal(result.launcher, null)
  assert.equal(result.headlessAnalyzer, '/opt/ghidra-headless/analyzeHeadless')
  assert.equal(result.home, null)
})

test('reports absence and actionable search scope when no installation is found', () => {
  const result = discoverGhidra({
    platform: 'darwin',
    home: '/missing',
    pathEntries: ['/usr/bin'],
    commonRoots: ['/Applications/Ghidra.app/Contents/MacOS'],
    exists: () => false,
  })
  assert.equal(result.installed, false)
  assert.equal(result.launcher, null)
  assert.equal(result.headlessAnalyzer, null)
  assert.match(result.limitations.join(' '), /was not found/)
})

test('deduplicates and trims roots before bounded discovery', () => {
  const checked = []
  const result = discoverGhidra({
    platform: 'linux',
    home: ' /opt/ghidra/ ',
    pathEntries: ['/opt/ghidra', '/other'],
    exists: file => { checked.push(file); return file === '/opt/ghidra/ghidraRun' },
  })
  assert.equal(result.installed, true)
  assert.equal(checked.filter(file => file === '/opt/ghidra/ghidraRun').length, 1)
})
