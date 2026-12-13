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
  assert.match(formatProjectInventory(report), /No commands, builds, tests, network requests/)
})

test('does not infer package details when no package manifest data is supplied', () => {
  const report = analyzeProjectInventory({ files: ['src/main.rs', 'Cargo.toml'] })
  assert.equal(report.package, null)
  assert.ok(report.manifests.includes('Cargo.toml'))
})
