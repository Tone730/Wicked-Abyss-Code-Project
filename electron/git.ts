import { execFile } from 'node:child_process'
import type { GitFileEntry, GitStatus } from '../shared/types'

/**
 * Git panel backend: plain `git` CLI in the chat workspace.
 * No force-push, no history rewriting — only status/diff/stage/commit/pull/push.
 */

function git(cwd: string, args: string[], timeoutMs = 30_000): Promise<{ ok: boolean; out: string }> {
  return new Promise(resolve => {
    execFile('git', args, { cwd, timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const out = `${stdout}${stderr ? `\n${stderr}` : ''}`.trim()
      resolve({ ok: !error, out })
    })
  })
}

export async function gitStatus(cwd: string): Promise<GitStatus> {
  const probe = await git(cwd, ['rev-parse', '--is-inside-work-tree'])
  if (!probe.ok) return { isRepo: false, branch: '', ahead: 0, behind: 0, entries: [] }
  const res = await git(cwd, ['status', '--porcelain=v1', '-b'])
  if (!res.ok) return { isRepo: true, branch: '', ahead: 0, behind: 0, entries: [], error: res.out }
  const lines = res.out.split('\n').filter(Boolean)
  let branch = ''
  let ahead = 0
  let behind = 0
  const entries: GitFileEntry[] = []
  for (const line of lines) {
    if (line.startsWith('## ')) {
      const header = line.slice(3)
      branch = header.split('...')[0]?.trim() ?? ''
      ahead = Number(/ahead (\d+)/.exec(header)?.[1] ?? 0)
      behind = Number(/behind (\d+)/.exec(header)?.[1] ?? 0)
      continue
    }
    const code = line.slice(0, 2)
    let file = line.slice(3)
    if (file.includes(' -> ')) file = file.split(' -> ')[1]!
    file = file.replace(/^"|"$/g, '')
    entries.push({
      path: file,
      code,
      staged: code[0] !== ' ' && code[0] !== '?',
      unstaged: code[1] !== ' ',
      untracked: code === '??',
    })
  }
  return { isRepo: true, branch, ahead, behind, entries }
}

export async function gitDiff(cwd: string, file: string, staged: boolean): Promise<string> {
  const args = staged ? ['diff', '--cached', '--', file] : ['diff', '--', file]
  const res = await git(cwd, args)
  if (res.ok && res.out) return res.out
  // Untracked files have no diff; show them as all-added.
  const untracked = await git(cwd, ['diff', '--no-index', '--', '/dev/null', file])
  return untracked.out || res.out
}

export async function gitStage(cwd: string, file: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['add', '--', file])
}

export async function gitUnstage(cwd: string, file: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['restore', '--staged', '--', file])
}

export async function gitStageAll(cwd: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['add', '-A'])
}

export async function gitCommit(cwd: string, message: string): Promise<{ ok: boolean; out: string }> {
  if (!message.trim()) return { ok: false, out: 'Empty commit message.' }
  return git(cwd, ['commit', '-m', message.trim()])
}

export async function gitPush(cwd: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['push'], 120_000)
}

export async function gitPull(cwd: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['pull', '--ff-only'], 120_000)
}

export async function gitInit(cwd: string): Promise<{ ok: boolean; out: string }> {
  return git(cwd, ['init'])
}
