import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeProjectInventory, formatProjectInventory } from '../shared/project-inventory.ts'

test('maps project structure, languages, manifests, tests, and package scripts', () => {
  const report = analyzeProjectInventory({
    files: [
      'README.md', 'package.json', 'src/main.ts', 'src/App.tsx',
      'src/components/Card.tsx', 'tests/app.test.ts', '.github/workflows/ci.yml',
      'pyproject.toml', 'tools/analyze.py', 'assets/logo.png',
    ],
    packageJson: {
      name: 'sample-app', packageManager: 'pnpm@10',
      scripts: { build: 'vite build', test: 'vitest' },
      dependencies: { react: '^19' }, devDependencies: { vite: '^7', vitest: '^3' },
    },
  })
  assert.equal(report.fileCount, 10)
  assert.ok(report.languages.some(item => item.name === 'TypeScript/React'))
  assert.ok(report.languages.some(item => item.name === 'Python'))
  assert.ok(report.manifests.includes('package.json'))
  assert.ok(report.testCandidates.includes('tests/app.test.ts'))
  assert.ok(report.automation.includes('.github/workflows/ci.yml'))
  assert.deepEqual(report.package?.scripts, ['build', 'test'])
  const markdown = formatProjectInventory(report)
  assert.match(markdown, /No commands, builds, tests, network requests/)
  assert.match(markdown, /Scripts: build, test/)
  assert.doesNotMatch(markdown, /vite build|vitest/)
  assert.match(markdown, /Environment files, credentials, source contents/)
})

test('does not infer package details when no package manifest data is supplied', () => {
  const report = analyzeProjectInventory({ files: ['src/main.rs', 'Cargo.toml'] })
  assert.equal(report.package, null)
  assert.ok(report.manifests.includes('Cargo.toml'))
})

test('infers a single root package manager from its lockfile when package.json omits it', () => {
  const report = analyzeProjectInventory({
    files: ['package.json', 'pnpm-lock.yaml', 'src/main.ts'],
    packageJson: { name: 'lockfile-app', scripts: { test: 'vitest' } },
  })
  assert.equal(report.package?.packageManager, 'pnpm')
})

test('does not guess when multiple root package-manager lockfiles conflict', () => {
  const report = analyzeProjectInventory({
    files: ['package.json', 'pnpm-lock.yaml', 'package-lock.json'],
    packageJson: { name: 'ambiguous-app' },
  })
  assert.equal(report.package?.packageManager, null)
  assert.ok(report.warnings.some(warning => warning.includes('Multiple package-manager lockfiles')))
})

test('does not infer package manager from nested lockfiles belonging to another package', () => {
  const report = analyzeProjectInventory({
    files: ['package.json', 'examples/demo/yarn.lock'],
    packageJson: { name: 'root-app' },
  })
  assert.equal(report.package?.packageManager, null)
})
