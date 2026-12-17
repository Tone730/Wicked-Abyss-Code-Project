export interface ProjectScriptLaunch {
  script: string
  packageManager: 'npm' | 'pnpm' | 'yarn' | 'bun'
  command: string
}

/** Build a conservative package-script command without executing it. */
export function createProjectScriptLaunch(
  scriptName: string,
  declaredPackageManager: string | null,
): ProjectScriptLaunch | null {
  if (!/^[A-Za-z0-9][A-Za-z0-9:_-]{0,79}$/.test(scriptName)) return null

  const rawManager = declaredPackageManager?.split('@')[0]?.trim().toLowerCase() ?? ''
  if (!['npm', 'pnpm', 'yarn', 'bun'].includes(rawManager)) return null
  const packageManager = rawManager as ProjectScriptLaunch['packageManager']
  const command = packageManager === 'npm'
    ? `npm run ${scriptName}`
    : packageManager === 'yarn'
      ? `yarn run ${scriptName}`
      : `${packageManager} run ${scriptName}`

  return { script: scriptName, packageManager, command }
}
