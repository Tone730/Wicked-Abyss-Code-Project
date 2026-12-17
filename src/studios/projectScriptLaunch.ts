export interface ProjectScriptLaunch {
  script: string
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun'
  command: string
  lifecycleHooks: string[]
}

/** Build a conservative package-script command and identify declared pre/post hooks. */
export function createProjectScriptLaunch(
  scriptName: string,
  declaredPackageManager: string | null,
  declaredScripts: readonly string[] = [],
): ProjectScriptLaunch | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/.test(scriptName)) return null

  const rawManager = declaredPackageManager?.split('@')[0]?.trim().toLowerCase() ?? ''
  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(rawManager)) return null
  const packageManager = rawManager as ProjectScriptLaunch['packageManager']
  const command = packageManager === 'npm'
    ? \`npm run \${scriptName}\`
    : packageManager === 'yarn'
      ? \`yarn run \${scriptName}\`
      : \`\${packageManager} run \${scriptName}\`

  // Package managers may invoke these lifecycle scripts as part of the selected run.
  // Detect them from manifest keys before the user authorizes the command.
  const scripts = new Set(declaredScripts.filter(name =>
    typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/.test(name),
  ))
  const lifecycleHooks = [\`pre\${scriptName}\`, \`post\${scriptName}\`].filter(name => scripts.has(name))

  return { script: scriptName, packageManager, command, lifecycleHooks }
}
