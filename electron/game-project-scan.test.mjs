import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'

const source = fs.readFileSync(new URL('./tools.ts', import.meta.url), 'utf8')
test('game project inventory does not follow symbolic links', () => {
  assert.match(source, /const files = await fg\(\['\*\*\/\*'\], \{ cwd: root, ignore: IGNORE, dot: true, onlyFiles: true, suppressErrors: true, followSymbolicLinks: false \}\)/)
})

test('FiveM recursive scanners reject workspace roots that resolve through symlinks outside the workspace', () => {
  assert.equal((source.match(/const \[workspaceReal, rootReal\] = await Promise\.all\(\[fs\.promises\.realpath\(ctx\.workspace\), fs\.promises\.realpath\(root\)\]\)/g) || []).length, 3)
  assert.match(source, /Framework scan root resolves outside the current workspace/)
  assert.match(source, /Resource dependency scan root resolves outside the current workspace/)
  assert.match(source, /NUI audit root resolves outside the current workspace/)
})

test('FiveM NUI lifecycle checks mask Lua comments and string literals', () => {
  assert.match(source, /const luaLifecycleCode = isLua \? maskLuaStrings\(stripLuaComments\(source\)\) : ''/)
  assert.match(source, /maskLuaStrings\\(stripLuaComments\\(source\\)\\)/)
  assert.match(source, /const stopHandlers =/)
  assert.match(source, /const handlerCode = luaLifecycleCode.slice/)
  assert.match(source, /onResourceStop/)
})
