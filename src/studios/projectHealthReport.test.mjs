import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectHealthReport } from './projectHealthReport.ts'

const inventory = {
  fileCount: 1, directories: [], extensions: [{ extension: '.ts', count: 1 }],
  languages: [{ name: 'TypeScript', count: 1 }], manifests: ['package.json'],
  entrypointCandidates: [], testCandidates: [], documentation: [], automation: [],
  frameworks: [], readiness: [], package: null, warnings: [],
}

const base = {
  projectName: 'Sample Project', files: 12, directories: 3,
  totalBytes: 2 * 1024 * 1024, truncated: false, packageJsonStatus: 'read',
  unreadable: 0, skippedLinks: 0, largeFiles: [],
  ignoredFolders: ['node_modules', 'dist'], inventory,
}

test('report records scan completeness, scope, exclusions, and privacy boundary', () => {
  const report = createProjectHealthReport(base, '2026-12-17T12:00:00.000Z')
  assert.match(report, /Scan complete: yes/)
  assert.match(report, /12 files, 3 folders, 2.0 MB/)
  assert.match(report, /absolute workspace path is intentionally omitted/)
  assert.match(report, /node_modules/)
  assert.match(report, /dist/)
  assert.doesNotMatch(report, /C:\\\\Users|\\/home\\//)
})

test('partial scans and unreadable or linked entries are explicitly disclosed', () => {
  const report = createProjectHealthReport({
    ...base, truncated: true, unreadable: 2, skippedLinks: 4,
    largeFiles: [{ path: 'assets/archive.bin', size: 3 * 1024 * 1024 }],
  }, 'fixed-time')
  assert.match(report, /Scan complete: no/)
  assert.match(report, /Unreadable entries: 2/)
  assert.match(report, /Skipped symbolic links: 4/)
  assert.match(report, /assets\/archive\.bin — 3\.0 MB/)
})

test('project name and timestamp cannot inject additional report lines', () => {
  const report = createProjectHealthReport({ ...base, projectName: 'Alpha\\n- Fake status: passed' }, 'time\\n- Fake scan: complete')
  assert.match(report, /Project: Alpha - Fake status: passed/)
  assert.match(report, /Generated: time - Fake scan: complete/)
})
