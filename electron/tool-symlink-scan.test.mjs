import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('./tools.ts', import.meta.url), 'utf8')

test('recursive glob and grep scans never follow symbolic links', () => {
  assert.match(source, /fg\(str\(input, 'pattern'\), \{[^}]*followSymbolicLinks: false[^}]*\}\)/s)
  assert.match(source, /fg\(str\(input, 'glob', false\) \|\| '\*\*\/\*\*', \{[^}]*followSymbolicLinks: false[^}]*\}\)/s)
})
