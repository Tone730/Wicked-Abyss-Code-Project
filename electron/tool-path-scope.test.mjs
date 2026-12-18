import assert from 'node:assert/strict'
import test from 'node:test'
import { pathsRequireOutsideApproval } from './tool-path-scope.ts'

const inside = (candidate, root) => candidate.startsWith(root + '/') || candidate === root

test('paths fully inside workspace do not require outside approval', () => {
  assert.equal(pathsRequireOutsideApproval(() => ['/work/project/a.ts'], '/work/project', inside), false)
})

test('any path outside workspace requires approval', () => {
  assert.equal(pathsRequireOutsideApproval(() => ['/work/project/a.ts', '/tmp/secret'], '/work/project', inside), true)
})

test('path resolution failures fail closed and require approval', () => {
  assert.equal(pathsRequireOutsideApproval(() => { throw new Error('unresolvable path') }, '/work/project', inside), true)
})
