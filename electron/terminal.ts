import { spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'

/**
 * Bottom-panel terminal sessions.
 *
 * No native PTY (node-pty build risk): the shell runs over pipes and xterm.js
 * renders its output. Line-based shells (PowerShell, cmd, bash, zsh) work
 * well; full-screen TUIs (vim, top, htop) will not behave correctly.
 */

interface Session {
  child: ChildProcess
}

const sessions = new Map<string, Session>()
let counter = 0
let onData: ((id: string, chunk: string) => void) | null = null
let onExit: ((id: string, code: number | null) => void) | null = null

export function setTerminalHandlers(
  data: (id: string, chunk: string) => void,
  exit: (id: string, code: number | null) => void,
): void {
  onData = data
  onExit = exit
}

function shellCommand(): { command: string; args: string[] } {
  if (process.platform === 'win32') {
    // PowerShell reads commands from stdin line by line; cmd is the fallback.
    return { command: 'powershell.exe', args: ['-NoLogo', '-NoProfile'] }
  }
  const shell = process.env.SHELL || '/bin/bash'
  return { command: shell, args: ['-i'] }
}

export function startTerminal(cwd: string): { id: string; shell: string } {
  const { command, args } = shellCommand()
  const dir = cwd && fs.existsSync(cwd) ? cwd : process.cwd()
  const child = spawn(command, args, {
    cwd: dir,
    env: { ...process.env, TERM: 'xterm-256color', FORCE_COLOR: '1' },
    windowsHide: true,
  })
  const id = `term-${++counter}`
  sessions.set(id, { child })
  child.stdout?.on('data', (chunk: Buffer) => onData?.(id, chunk.toString('utf8')))
  child.stderr?.on('data', (chunk: Buffer) => onData?.(id, chunk.toString('utf8')))
  child.on('error', error => {
    onData?.(id, `\r\n[${error.message}]\r\n`)
  })
  child.on('exit', code => {
    sessions.delete(id)
    onExit?.(id, code)
  })
  return { id, shell: command }
}

export function writeTerminal(id: string, data: string): void {
  sessions.get(id)?.child.stdin?.write(data)
}

export function killTerminal(id: string): void {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  try {
    session.child.stdin?.end()
    session.child.kill()
  } catch {
    // already gone
  }
}

export function killAllTerminals(): void {
  for (const id of [...sessions.keys()]) killTerminal(id)
}
