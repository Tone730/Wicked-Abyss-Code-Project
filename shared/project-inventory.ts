export interface ProjectInventoryInput {
  files: string[]
  packageJson?: unknown
}

export interface ProjectInventory {
  fileCount: number
  directories: string[]
  extensions: Array<{ extension: string; count: number }>
  languages: Array<{ name: string; count: number }>
  manifests: string[]
  entrypointCandidates: string[]
  testCandidates: string[]
  documentation: string[]
  automation: string[]
  frameworks: string[]
  readiness: Array<{ name: string; status: 'available' | 'missing' | 'unknown'; evidence: string }>
  package: {
    name: string | null
    packageManager: string | null
    packageManagerConflict: boolean
    scripts: string[]
    dependencies: string[]
    devDependencies: string[]
  } | null
  warnings: string[]
}

const LANGUAGE_BY_EXTENSION: Record<string, string> = {
  '.ts': 'TypeScript', '.tsx': 'TypeScript/React', '.js': 'JavaScript', '.jsx': 'JavaScript/React',
  '.mjs': 'JavaScript', '.cjs': 'JavaScript', '.py': 'Python', '.rs': 'Rust', '.go': 'Go',
  '.java': 'Java', '.kt': 'Kotlin', '.cs': 'C#', '.cpp': 'C++', '.cc': 'C++', '.c': 'C',
  '.h': 'C/C++ headers', '.hpp': 'C++ headers', '.html': 'HTML', '.css': 'CSS', '.scss': 'SCSS',
  '.vue': 'Vue', '.svelte': 'Svelte', '.php': 'PHP', '.rb': 'Ruby', '.swift': 'Swift',
  '.lua': 'Lua', '.sh': 'Shell', '.ps1': 'PowerShell', '.bat': 'Batch', '.sql': 'SQL',
  '.md': 'Markdown', '.json': 'JSON', '.yaml': 'YAML', '.yml': 'YAML', '.toml': 'TOML',
  '.xml': 'XML', '.glsl': 'GLSL', '.vert': 'GLSL', '.frag': 'GLSL',
}

const MANIFEST_NAMES = new Set([
  'package.json', 'pnpm-lock.yaml', 'yarn.lock', 'package-lock.json', 'bun.lockb', 'bun.lock',
  'pyproject.toml', 'requirements.txt', 'Pipfile', 'poetry.lock', 'Cargo.toml', 'Cargo.lock',
  'go.mod', 'go.sum', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'composer.json',
  'Gemfile', 'Gemfile.lock', 'pubspec.yaml', 'mix.exs', 'deno.json', 'deno.jsonc',
  'Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', 'Makefile', 'CMakeLists.txt',
  ' *.sln', ' *.csproj',
])

function unique(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b))
}

export function analyzeProjectInventory(input: ProjectInventoryInput): ProjectInventory {
  const files = unique(input.files.filter(file => typeof file === 'string' && file.length > 0))
  const extensionCounts = new Map<string, number>()
  const languageCounts = new Map<string, number>()
  const directories = new Set<string>()
  const manifests: string[] = []
  const entrypointCandidates: string[] = []
  const testCandidates: string[] = []
  const documentation: string[] = []
  const automation: string[] = []

  for (const file of files) {
    const base = file.split('/').pop() ?? file
    const extension = /\.[^.]+$/.exec(base)?.[0].toLowerCase() ?? '[no extension]'
    extensionCounts.set(extension, (extensionCounts.get(extension) ?? 0) + 1)
    const language = LANGUAGE_BY_EXTENSION[extension]
    if (language) languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1)
    const segments = file.split('/')
    for (let i = 1; i < segments.length; i++) directories.add(segments.slice(0, i).join('/'))
    if (MANIFEST_NAMES.has(base) || /\.(sln|csproj)$/i.test(base)) manifests.push(file)
    if (/^(README|CONTRIBUTING|ARCHITECTURE|CHANGELOG)(\.|$)/i.test(base) || /\.(md|mdx|rst|adoc)$/i.test(base)) documentation.push(file)
    if (/^\.github\/workflows\//.test(file) || /(^|\/)(Dockerfile|Makefile|justfile|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml)$/i.test(file) || /(^|\/)\.circleci\/config\.yml$/i.test(file)) automation.push(file)
    if (/^(src\/)?(main|index|app|server|cli|program)\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cs)$/i.test(file) ||
        /(^|\/)(main|index|app|server|cli|program)\.(ts|tsx|js|jsx|mjs|cjs|py|rs|go|java|cs)$/i.test(file)) entrypointCandidates.push(file)
    if (/(^|\/)(__tests__|tests?|spec)\//i.test(file) || /\.(test|spec)\.[^.]+$/i.test(file)) testCandidates.push(file)
  }

  const rootLockfileManagers = new Set<string>()
  if (files.includes('pnpm-lock.yaml')) rootLockfileManagers.add('pnpm')
  if (files.includes('yarn.lock')) rootLockfileManagers.add('yarn')
  if (files.includes('package-lock.json')) rootLockfileManagers.add('npm')
  if (files.includes('bun.lock') || files.includes('bun.lockb')) rootLockfileManagers.add('bun')

  const pkg = input.packageJson
  const declaredManagerRaw = pkg && typeof pkg === 'object' && !Array.isArray(pkg) && typeof (pkg as Record<string, unknown>).packageManager === 'string'
    ? String((pkg as Record<string, unknown>).packageManager).split('@')[0]?.trim().toLowerCase() ?? ''
    : ''
  const lockfileManagerConflict = rootLockfileManagers.size > 1
  const declaredLockfileMismatch = rootLockfileManagers.size === 1 && Boolean(declaredManagerRaw) && !rootLockfileManagers.has(declaredManagerRaw)
  const packageManagerConflict = lockfileManagerConflict || declaredLockfileMismatch

  let packageInfo: ProjectInventory['package'] = null
  if (pkg && typeof pkg === 'object' && !Array.isArray(pkg)) {
    const record = pkg as Record<string, unknown>
    const scripts = record.scripts && typeof record.scripts === 'object' && !Array.isArray(record.scripts)
      ? Object.keys(record.scripts as Record<string, unknown>).sort() : []
    const dependencies = record.dependencies && typeof record.dependencies === 'object' && !Array.isArray(record.dependencies)
      ? Object.keys(record.dependencies as Record<string, unknown>).sort() : []
    const devDependencies = record.devDependencies && typeof record.devDependencies === 'object' && !Array.isArray(record.devDependencies)
      ? Object.keys(record.devDependencies as Record<string, unknown>).sort() : []
    packageInfo = {
      name: typeof record.name === 'string' ? record.name : null,
      packageManager: packageManagerConflict ? null : typeof record.packageManager === 'string' ? record.packageManager : rootLockfileManagers.size === 1 ? [...rootLockfileManagers][0]! : null,
      packageManagerConflict,
      scripts, dependencies, devDependencies,
    }
  }

  const dependencyNames = new Set([...(packageInfo?.dependencies ?? []), ...(packageInfo?.devDependencies ?? [])])
  const frameworkSignals: Array<[string, string[]]> = [
    ['React', ['react']], ['Next.js', ['next']], ['Vite', ['vite']], ['Electron', ['electron']],
    ['Vue', ['vue']], ['Nuxt', ['nuxt']], ['Svelte', ['svelte']], ['SvelteKit', ['@sveltejs/kit']],
    ['Angular', ['@angular/core']], ['Express', ['express']], ['Fastify', ['fastify']],
    ['NestJS', ['@nestjs/core']], ['Astro', ['astro']], ['Remix', ['@remix-run/react']],
  ]
  const frameworks = frameworkSignals.filter(([, packages]) => packages.some(name => dependencyNames.has(name))).map(([name]) => name)
  const hasCi = automation.some(file => file.startsWith('.github/workflows/') ||
    /(^|\/)(\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml)$/i.test(file) ||
    /(^|\/)\.circleci\/config\.yml$/i.test(file))
  const hasScript = (pattern: RegExp) => Boolean(packageInfo?.scripts.some(name => pattern.test(name)))
  const readiness: ProjectInventory['readiness'] = [
    { name: 'Build script', status: packageInfo ? (hasScript(/^build(:|$)/i) ? 'available' : 'missing') : 'unknown', evidence: packageInfo ? (hasScript(/^build(:|$)/i) ? 'A build script name is declared in package.json.' : 'No build script name was found in package.json.') : 'No readable Node package metadata was available.' },
    { name: 'Test script', status: packageInfo ? (hasScript(/^(test|check)(:|$)/i) ? 'available' : 'missing') : 'unknown', evidence: packageInfo ? (hasScript(/^(test|check)(:|$)/i) ? 'A test/check script name is declared in package.json.' : 'No test/check script name was found in package.json.') : 'No readable Node package metadata was available.' },
    { name: 'Lint script', status: packageInfo ? (hasScript(/^lint(:|$)/i) ? 'available' : 'missing') : 'unknown', evidence: packageInfo ? (hasScript(/^lint(:|$)/i) ? 'A lint script name is declared in package.json.' : 'No lint script name was found in package.json.') : 'No readable Node package metadata was available.' },
    { name: 'Type-check script', status: packageInfo ? (hasScript(/^(typecheck|type-check|check-types)(:|$)/i) ? 'available' : 'missing') : 'unknown', evidence: packageInfo ? (hasScript(/^(typecheck|type-check|check-types)(:|$)/i) ? 'A type-check script name is declared in package.json.' : 'No type-check script name was found in package.json.') : 'No readable Node package metadata was available.' },
    { name: 'CI workflow', status: hasCi ? 'available' : 'missing', evidence: hasCi ? 'A recognized CI workflow/configuration file was found.' : 'No recognized CI workflow/configuration file was found in the scanned files.' },
  ]

  const warnings: string[] = []
  if (lockfileManagerConflict) warnings.push('Multiple package-manager lockfiles were found at the project root; script execution is disabled until the conflict is resolved.')
  if (declaredLockfileMismatch) warnings.push('The package.json packageManager field conflicts with the root lockfile; script execution is disabled until they agree.')
  if (!files.length) warnings.push('No eligible files were found; confirm the selected workspace root.')
  if (!manifests.length) warnings.push('No recognized dependency or build manifest was found.')
  if (!testCandidates.length) warnings.push('No test files were identified by filename or directory convention; tests may still exist in other forms.')
  if (!entrypointCandidates.length) warnings.push('No conventional entry point was identified; inspect framework-specific configuration.')
  if (files.length >= 20_000) warnings.push('Inventory reached the 20,000-file safety cap; counts may be incomplete.')

  return {
    fileCount: files.length,
    directories: [...directories].sort((a, b) => a.localeCompare(b)),
    extensions: [...extensionCounts].map(([extension, count]) => ({ extension, count })).sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension)),
    languages: [...languageCounts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    manifests: unique(manifests), entrypointCandidates: unique(entrypointCandidates),
    testCandidates: unique(testCandidates), documentation: unique(documentation), automation: unique(automation),
    frameworks, readiness, package: packageInfo, warnings,
  }
}

export function formatProjectInventory(report: ProjectInventory): string {
  const lines = [
    '# Wicked AI — Project Inventory',
    '',
    '> Read-only structural inventory. Counts and candidate paths are evidence, not proof that a component is active or runnable.',
    '',
    '## Overview',
    '',
    '- Eligible files: ' + report.fileCount,
    '- Directories: ' + report.directories.length,
    '- Languages detected: ' + (report.languages.map(item => item.name).join(', ') || 'none'),
    '',
    '## Languages and file types',
    '',
    ...(report.languages.length ? report.languages.map(item => '- ' + item.name + ': ' + item.count) : ['- No recognized source-language extensions.']),
    '',
    '## Project and build manifests',
    '',
    ...(report.manifests.length ? report.manifests.map(file => '- ' + file) : ['- None detected.']),
    '',
    '## Entrypoint candidates',
    '',
    ...(report.entrypointCandidates.length ? report.entrypointCandidates.map(file => '- ' + file) : ['- None detected.']),
    '',
    '## Tests',
    '',
    ...(report.testCandidates.length ? report.testCandidates.map(file => '- ' + file) : ['- No conventional test paths detected.']),
    '',
    '## Documentation',
    '',
    ...(report.documentation.length ? report.documentation.map(file => '- ' + file) : ['- None detected.']),
    '',
    '## Automation and CI',
    '',
    ...(report.automation.length ? report.automation.map(file => '- ' + file) : ['- None detected.']),
    '',
  ]
  lines.push('## Detected frameworks and tools', '', ...(report.frameworks.length ? report.frameworks.map(name => '- ' + name) : ['- No supported framework dependency was identified.']), '', '## Build readiness signals', '', ...report.readiness.map(item => '- ' + item.name + ': ' + item.status.toUpperCase() + ' — ' + item.evidence), '')
  if (report.package) {
    lines.push('## Node package metadata', '', '- Name: ' + (report.package.name ?? 'not declared'),
      '- Package manager: ' + (report.package.packageManager ?? 'not declared'),
      '- Package-manager lockfile conflict: ' + (report.package.packageManagerConflict ? 'yes — script execution blocked' : 'no detected conflict'),
      '- Scripts: ' + (report.package.scripts.join(', ') || 'none declared'),
      '- Runtime dependencies: ' + report.package.dependencies.length,
      '- Development dependencies: ' + report.package.devDependencies.length, '')
  }
  lines.push('## Warnings and interpretation', '', ...(report.warnings.length ? report.warnings.map(item => '- ' + item) : ['- No inventory warnings.']),
    '', '## Privacy and scope', '',
    '- This report uses relative file paths, file extensions, and selected non-secret package metadata only.',
    '- Environment files, credentials, source contents, lockfile contents, and binary payloads are not read or copied.',
    '- Dependency names are listed, but versions and vulnerability status are not assessed.',
    '- No commands, builds, tests, network requests, or project modifications are performed.', '')
  return lines.join('\n')
}
