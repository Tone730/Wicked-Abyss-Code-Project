import test from 'node:test'
import assert from 'node:assert/strict'
import { createProjectScriptLaunch } from './projectScriptLaunch.ts'

test('creates a command for each explicitly identified package manager', () => {
  assert.deepEqual(createProjectScriptLaunch('build', 'npm@10.8.0'), {
    script: 'build', packageManager: 'npm', command: 'npm run build', lifecycleHooks: [],
  })
  assert.equal(createProjectScriptLaunch('test:unit', 'pnpm@10.0.0')?.command, 'pnpm run test:unit')
  assert.equal(createProjectScriptLaunch('lint', 'yarn@4.0.0')?.command, 'yarn run lint')
  assert.equal(createProjectScriptLaunch('typecheck', 'bun@1.2.0')?.command, 'bun run typecheck')
})

test('detects declared pre and post hooks for the selected script only', () => {
  const launch = createProjectScriptLaunch('build', 'npm@10', [
    'prebuild', 'build', 'postbuild', 'test', 'pretest:unit', 'posttest:unit',
  ])
  assert.deepEqual(launch?.lifecycleHooks, ['prebuild', 'postbuild'])
  assert.deepEqual(createProjectScriptLaunch('test:unit', 'pnpm@10', [
    'pretest:unit', 'test:unit', 'posttest:unit', 'prebuild',
  ])?.lifecycleHooks, ['pretest:unit', 'posttest:unit'])
})

test('does not report absent hooks and ignores unsafe manifest keys', () => {
  assert.deepEqual(createProjectScriptLaunch('build', 'npm@10', [
    'prebuild && whoami', 'postbuild;whoami', 'pretest',
  ])?.lifecycleHooks, [])
  assert.deepEqual(createProjectScriptLaunch('build', 'npm@10', ['build', 'pretest'])?.lifecycleHooks, [])
})

test('rejects shell metacharacters, whitespace, and overly long script names', () => {
  assert.equal(createProjectScriptLaunch('build && whoami', 'npm@10'), null)
  assert.equal(createProjectScriptLaunch('build;whoami', 'npm@10'), null)
  assert.equal(createProjectScriptLaunch('build test', 'npm@10'), null)
  assert.equal(createProjectScriptLaunch('a'.repeat(81), 'npm@10'), null)
})

test('fails closed when the package manager is missing or ambiguous', () => {
  assert.equal(createProjectScriptLaunch('build', null), null)
  assert.equal(createProjectScriptLaunch('build', 'unknown@1.0.0'), null)
  assert.equal(createProjectScriptLaunch('build', 'npm; pnpm'), null)
})

test('does not execute commands or read package script bodies', () => {
  const result = createProjectScriptLaunch('test:unit', 'pnpm@10.0.0', ['pretest:unit'])
  assert.deepEqual(Object.keys(result ?? {}).sort(), ['command', 'lifecycleHooks', 'packageManager', 'script'])
})
