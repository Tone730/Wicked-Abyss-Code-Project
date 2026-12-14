import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('./tools.ts', import.meta.url), 'utf8')
test('game project inventory does not follow symbolic links', () => {
  assert.match(source, /const files = await fg\(\['\*\*\/\*'\], \{ cwd: root, ignore: IGNORE, dot: true, onlyFiles: true, suppressErrors: true, followSymbolicLinks: false \}\)/)
})
