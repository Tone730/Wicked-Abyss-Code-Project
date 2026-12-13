import test from 'node:test'
import assert from 'node:assert/strict'
import { discoverGhidra, discoverIda, discoverReverseEngineeringTools } from '../shared/re-tools.ts'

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


test('discovers IDA GUI and batch executables in IDA_HOME without launching them', () => {
  const existing = new Set(['C:/Program Files/IDA Pro/ida64.exe', 'C:/Program Files/IDA Pro/idat64.exe'])
  const result = discoverIda({ platform: 'win32', home: 'C:/Program Files/IDA Pro', exists: file => existing.has(file) })
  assert.equal(result.installed, true)
  assert.equal(result.home, 'C:/Program Files/IDA Pro')
  assert.equal(result.guiExecutable, 'C:/Program Files/IDA Pro/ida64.exe')
  assert.equal(result.batchExecutable, 'C:/Program Files/IDA Pro/idat64.exe')
  assert.match(result.limitations.join(' '), /does not launch IDA/)
  assert.match(result.limitations.join(' '), /does not bundle or redistribute IDA Pro/)
})

test('discovers Unix IDA executable from PATH and reports GUI-only installations', () => {
  const result = discoverIda({ platform: 'linux', pathEntries: ['/opt/ida'], exists: file => file === '/opt/ida/ida' })
  assert.equal(result.installed, true)
  assert.equal(result.guiExecutable, '/opt/ida/ida')
  assert.equal(result.batchExecutable, null)
})

test('reports absent IDA and does not infer a license or decompiler from executable presence', () => {
  const result = discoverIda({ platform: 'darwin', home: '/missing/ida', exists: () => false })
  assert.equal(result.installed, false)
  assert.equal(result.guiExecutable, null)
  assert.match(result.limitations.join(' '), /IDA was not found/)
})


test('discovers the five additional reverse-engineering tools without launching them', () => {
  const existing = new Set([
    'C:/Tools/dnSpyEx/dnSpy.exe',
    'C:/Tools/Detect It Easy/die.exe',
    'C:/Tools/x64dbg/x64dbg.exe',
    'C:/Tools/System Informer/SystemInformer.exe',
    'C:/Tools/Binary Ninja/binaryninja.exe',
  ])
  const reports = discoverReverseEngineeringTools({
    platform: 'win32',
    roots: {
      dnspyex: 'C:/Tools/dnSpyEx',
      'detect-it-easy': 'C:/Tools/Detect It Easy',
      x64dbg: 'C:/Tools/x64dbg',
      'system-informer': 'C:/Tools/System Informer',
      'binary-ninja': 'C:/Tools/Binary Ninja',
    },
    exists: file => existing.has(file),
  })
  assert.equal(reports.length, 5)
  assert.ok(reports.every(report => report.installed && report.executable))
  assert.deepEqual(reports.map(report => report.id), ['dnspyex', 'detect-it-easy', 'x64dbg', 'system-informer', 'binary-ninja'])
  assert.ok(reports.every(report => report.limitations.some(item => /never launches/i.test(item))))
})

test('reports missing tools and actionable environment-variable hints', () => {
  const reports = discoverReverseEngineeringTools({ platform: 'linux', exists: () => false })
  assert.ok(reports.every(report => !report.installed && report.executable === null))
  assert.match(reports.find(report => report.id === 'dnspyex').limitations.join(' '), /DNSPYEX_HOME/)
  assert.match(reports.find(report => report.id === 'binary-ninja').limitations.join(' '), /BINARYNINJA_HOME/)
})

test('deduplicates search roots and selects the first matching executable', () => {
  const checked = []
  const reports = discoverReverseEngineeringTools({
    platform: 'linux',
    roots: { 'detect-it-easy': '/opt/die/' },
    commonRoots: ['/opt/die', '/other'],
    pathEntries: ['/opt/die'],
    exists: file => { checked.push(file); return file === '/opt/die/die' },
  })
  const report = reports.find(item => item.id === 'detect-it-easy')
  assert.equal(report.installed, true)
  assert.equal(report.executable, '/opt/die/die')
  assert.equal(checked.filter(file => file === '/opt/die/die').length, 1)
})
