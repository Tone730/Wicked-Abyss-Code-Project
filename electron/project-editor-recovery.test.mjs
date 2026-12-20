import test from 'node:test'
import assert from 'node:assert/strict'
import { parseProjectEditorRecovery } from '../src/studios/projectEditorRecovery.ts'

const serialize = value => JSON.stringify(value)

test('returns null for missing, malformed, or structurally invalid recovery data', () => {
  assert.equal(parseProjectEditorRecovery(null), null)
  assert.equal(parseProjectEditorRecovery('{broken'), null)
  assert.equal(parseProjectEditorRecovery(serialize([])), null)
  assert.equal(parseProjectEditorRecovery(serialize({ tabs: 'not-an-array' })), null)
})

test('restores valid tabs and the active path', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    folder: 'src/components',
    activePath: 'src/App.tsx',
    tabs: [{ path: 'src/App.tsx', content: 'draft', savedContent: 'saved' }],
  }))
  assert.deepEqual(snapshot, {
    folder: 'src/components',
    activePath: 'src/App.tsx',
    tabs: [{ path: 'src/App.tsx', content: 'draft', savedContent: 'saved' }],
  })
})

test('rejects absolute, traversal, empty-segment, and control-character paths', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    folder: '../outside',
    activePath: 'C:\\secrets.txt',
    tabs: [
      { path: '../outside.txt', content: 'x', savedContent: '' },
      { path: '/absolute.txt', content: 'x', savedContent: '' },
      { path: 'C:\\secrets.txt', content: 'x', savedContent: '' },
      { path: 'src//file.ts', content: 'x', savedContent: '' },
      { path: 'src/..\\secret', content: 'x', savedContent: '' },
      { path: 'bad\u0000name', content: 'x', savedContent: '' },
      { path: 'src/good.ts', content: 'safe', savedContent: 'safe' },
    ],
  }))
  assert.equal(snapshot?.folder, '')
  assert.equal(snapshot?.activePath, '')
  assert.deepEqual(snapshot?.tabs.map(tab => tab.path), ['src/good.ts'])
})

test('keeps only the first tab for a duplicated path', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    tabs: [
      { path: 'src/App.tsx', content: 'first', savedContent: 'base' },
      { path: 'src/App.tsx', content: 'stale duplicate', savedContent: 'base' },
    ],
  }))
  assert.deepEqual(snapshot?.tabs, [{ path: 'src/App.tsx', content: 'first', savedContent: 'base' }])
})

test('bounds the restored tab count to twenty', () => {
  const tabs = Array.from({ length: 25 }, (_, index) => ({
    path: `src/file-${index}.ts`, content: String(index), savedContent: '',
  }))
  assert.equal(parseProjectEditorRecovery(serialize({ tabs }))?.tabs.length, 20)
})

test('does not restore a snapshot exceeding the two-million-character budget', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    tabs: [
      { path: 'src/large.ts', content: 'x'.repeat(1_000_001), savedContent: 'y'.repeat(1_000_000) },
      { path: 'src/next.ts', content: 'next', savedContent: '' },
    ],
  }))
  assert.deepEqual(snapshot?.tabs, [])
})

test('clears an active path that does not refer to a restored tab', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    activePath: 'src/missing.ts',
    tabs: [{ path: 'src/kept.ts', content: 'draft', savedContent: '' }],
  }))
  assert.equal(snapshot?.activePath, '')
})

test('preserves root folder and supports Windows-style relative separators', () => {
  const snapshot = parseProjectEditorRecovery(serialize({
    folder: '',
    activePath: 'src\\App.tsx',
    tabs: [{ path: 'src\\App.tsx', content: 'draft', savedContent: '' }],
  }))
  assert.equal(snapshot?.folder, '')
  assert.equal(snapshot?.activePath, 'src\\App.tsx')
})
