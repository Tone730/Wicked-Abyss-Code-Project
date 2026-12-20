// Harvested from Tone730/WickedCode (wicked/operator/command-policy.ts), adapted
// for Wicked Abyss: risk tiers + approval classification for shell commands.
// Mode is user-controlled (Settings operatorPolicy): off | warn | enforce.
export type CommandRisk = 'read' | 'write' | 'build' | 'network' | 'destructive' | 'privileged'
export type Approval = 'none' | 'per-command' | 'blocked'
export type OperatorPolicyMode = 'off' | 'warn' | 'enforce'

export interface CommandRequest {
  executable: string
  args: string[]
  cwd: string
  workspaceRoot: string
  workspaceScope?: 'workspace' | 'unrestricted'
  purpose: string
}
export interface CommandDecision { allowed: boolean; risk: CommandRisk; approval: Approval; reason: string }

const READ = new Set(['rg','grep','find','ls','dir','cat','type','head','tail','wc','file','stat','pwd','where','which','echo','whoami','hostname','date'])
const NETWORK = new Set(['dig','drill','host','nslookup','whois','curl','wget','ping','ping.exe','traceroute','tracert','mtr','iperf3','speedtest','subfinder','amass','ssh','scp','ftp','telnet','nc','ncat'])
const BUILD = new Set(['bun','cargo','rustc','go','dotnet','npm','pnpm','yarn','cmake','make','ninja','msbuild','uv','pytest','ruff','mypy','playwright','vitest','vite','tsc','eslint','prettier','ffmpeg','ffprobe','magick','blender','winget','choco','scoop','apt','apt-get','dnf','yum','pacman','brew','pip','poetry'])
const PKG = new Set(['bun','npm','pnpm','yarn','winget','choco','scoop','apt','apt-get','dnf','yum','pacman','brew','pip'])
const BLOCKED_EXE = new Set(['diskpart','format.com','shutdown','reg','reg.exe','sc','sc.exe','bcdedit','vssadmin','cipher'])
const GIT_READ = new Set(['status','diff','log','show','branch','rev-parse','ls-files','remote','tag','stash'])
const GIT_OK = new Set([...GIT_READ,'add','commit','checkout','switch','restore','merge','fetch','pull','push','clone','init'])
const DESTRUCTIVE = /(^|\s)(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|del\s+\/s|rmdir\s+\/s|Remove-Item\b[^|]*-Recurse|format\s+[a-z]:|mkfs|dd\s+if=|push\s+--force|push\s+--force-with-lease|reset\s+--hard|clean\s+-[a-z]*f)/i
const CRED = /(^|\s)(--token|--password|--secret|--api-key)(=|\s)/i

const norm = (v: string) => v.replace(/\\/g, '/').replace(/\/$/, '').toLowerCase()
const inside = (root: string, p: string) => { const b = norm(root); const t = norm(p); return t === b || t.startsWith(b + '/') }
const base = (v: string) => v.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? ''
const blocked = (reason: string, risk: CommandRisk = 'privileged'): CommandDecision => ({ allowed: false, risk, approval: 'blocked', reason })
const approve = (risk: CommandRisk, reason: string): CommandDecision => ({ allowed: true, risk, approval: 'per-command', reason })
const ok = (reason: string): CommandDecision => ({ allowed: true, risk: 'read', approval: 'none', reason })

export function evaluateCommand(req: CommandRequest): CommandDecision {
  const exe = base(req.executable)
  if (!exe || !req.purpose.trim()) return blocked('Executable and a human-readable purpose are required.')
  if (BLOCKED_EXE.has(exe)) return blocked('System-control executable blocked by operator policy.')
  const wsOnly = req.workspaceScope !== 'unrestricted'
  if (wsOnly && req.workspaceRoot && !inside(req.workspaceRoot, req.cwd)) return blocked('Working directory must remain inside the selected workspace.', 'destructive')
  const all = req.args.join(' ')
  if (CRED.test(all)) return blocked('Do not pass credentials on command lines; use Settings → Connection.')
  if (DESTRUCTIVE.test(`${exe} ${all}`)) return blocked('Destructive deletion or forced history change blocked by operator policy.', 'destructive')
  if (exe === 'amass' && req.args.some(a => ['-active','-brute','-w','--brute'].includes(a.toLowerCase())))
    return blocked('Active/brute-force Amass enumeration disabled; passive mode only.', 'network')
  if (exe === 'git') {
    const sub = req.args[0]?.toLowerCase() ?? ''
    if (!GIT_OK.has(sub)) return blocked('Git subcommand not in the reviewed operator allowlist.')
    if (['push','pull','fetch','clone'].includes(sub)) return approve('network', 'Git network operation requires approval.')
    if (['add','commit','checkout','switch','restore','merge','init'].includes(sub)) return approve('write', 'Git state change requires approval.')
    return ok('Read-only Git inspection.')
  }
  if (PKG.has(exe)) {
    const sub = req.args[0]?.toLowerCase() ?? ''
    if (['publish','login','logout','config'].includes(sub)) return blocked('Package-manager publish/credential command blocked.')
    if (['--version','-v','--help','-h'].includes(sub)) return ok('Version/help inspection.')
    return approve('build', 'Package install/script requires approval.')
  }
  if (NETWORK.has(exe)) return approve('network', 'Network diagnostic requires approval and an authorized target.')
  if (BUILD.has(exe)) return approve('build', 'Build/test/install command requires approval.')
  if (READ.has(exe)) return ok('Read-only command.')
  if (['mkdir','touch','cp','copy','mv','move','ren','rename','robocopy'].includes(exe)) return approve('write', 'File mutation requires approval.')
  if (['rm','del','rmdir','remove-item'].includes(exe)) return approve('destructive', 'Deletion requires approval.')
  if (['sudo','su','runas','taskkill','kill','stop-process'].includes(exe)) return approve('privileged', 'Privileged/process-control command requires approval.')
  return approve('build', 'Unreviewed executable requires approval.')
}

/** Classify a free-form shell string (first command segment) for approval UX. */
export function classifyShellCommand(command: string, cwd: string, workspaceRoot: string): CommandDecision {
  const first = command.split(/&&|\|\||;|\|/)[0]?.trim() ?? ''
  const tokens = first.match(/"[^"]*"|'[^']*'|\S+/g)?.map(t => t.replace(/^["']|["']$/g, '')) ?? []
  if (!tokens.length) return blocked('Empty command.')
  // PowerShell cmdlets / shell builtins that the argv policy would miss.
  if (DESTRUCTIVE.test(command)) return blocked('Destructive deletion or forced history change blocked by operator policy.', 'destructive')
  if (CRED.test(command)) return blocked('Do not pass credentials on command lines; use Settings → Connection.')
  return evaluateCommand({ executable: tokens[0]!, args: tokens.slice(1), cwd, workspaceRoot, purpose: 'agent shell command', workspaceScope: 'unrestricted' })
}
