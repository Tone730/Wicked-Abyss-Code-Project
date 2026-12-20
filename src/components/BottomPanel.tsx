import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import type { Checkpoint, CheckpointFile, GitStatus } from '@shared/types'
import { useT } from '../i18n'
import { useApp, type PanelTab } from '../store'
import { CheckCircle, Close, GitBranch, PanelBottom, Refresh } from './icons'
import { DevPanel } from './DevPanel'
import { DataPanel } from './DataPanel'
import { WorkflowPanel } from './WorkflowPanel'
import { ToolboxPanel } from './ToolboxPanel'
import { EditorPanel } from './EditorPanel'
import { LabPanel } from './LabPanel'
import { StudioPanel } from './StudioPanel'
import { ReachPanel } from './ReachPanel'
import { CouncilPanel } from './CouncilPanel'
import { DesignPanel } from './DesignPanel'
import { NetworkPanel } from './NetworkPanel'
import { ReversePanel } from './ReversePanel'
import { VulnPanel } from './VulnPanel'
import { SecKnowPanel } from './SecKnowPanel'
import { CreatorPanel } from './CreatorPanel'
import { SystemPanel } from './SystemPanel'
import { LifePanel } from './LifePanel'
import { DxPanel } from './DxPanel'
import { LearnPanel } from './LearnPanel'
import { VaultPanel } from './VaultPanel'
import { StartPanel } from './StartPanel'
import { ModelsPanel } from './ModelsPanel'
import { Button, ConfirmButton, Spinner, cx } from './ui'

/** Bottom panel: terminal, git, and agent-change review (checkpoints). */
export function BottomPanel() {
  const t = useT()
  const tab = useApp(s => s.panelTab)
  const setPanelTab = useApp(s => s.setPanelTab)
  const togglePanel = useApp(s => s.togglePanel)
  const tabs: { id: PanelTab; label: string }[] = [
    { id: 'terminal', label: t('panel.terminal') },
    { id: 'git', label: t('panel.git') },
    { id: 'changes', label: t('panel.changes') },
    { id: 'dev', label: t('panel.dev') },
    { id: 'data', label: t('panel.data') },
    { id: 'workflow', label: t('panel.workflow') },
    { id: 'toolbox', label: t('panel.toolbox') },
    { id: 'editor', label: t('panel.editor') },
    { id: 'lab', label: t('panel.lab') },
    { id: 'studio', label: t('panel.studio') },
    { id: 'reach', label: t('panel.reach') },
    { id: 'council', label: t('panel.council') },
    { id: 'design', label: t('panel.design') },
    { id: 'network', label: t('panel.network') },
    { id: 'reverse', label: t('panel.reverse') },
    { id: 'vuln', label: t('panel.vuln') },
    { id: 'seck', label: t('panel.seck') },
    { id: 'creator', label: t('panel.creator') },
    { id: 'system', label: t('panel.system') },
    { id: 'life', label: t('panel.life') },
    { id: 'dx', label: t('panel.dx') },
    { id: 'learn', label: t('panel.learn') },
    { id: 'vault', label: t('panel.vault') },
    { id: 'start', label: t('panel.start') },
    { id: 'models', label: t('panel.models') },
  ]
  return (
    <section className="flex h-[320px] shrink-0 flex-col overflow-hidden rounded-2xl bg-primary">
      <header className="flex items-center gap-1 border-b border-line px-3 py-1.5">
        <PanelBottom size={15} className="mr-1 text-fg-4" />
        {tabs.map(entry => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setPanelTab(entry.id)}
            className={cx(
              'cursor-pointer rounded-lg border-0 px-2.5 py-1 text-[12.5px] font-medium transition-colors',
              tab === entry.id ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
            )}
          >
            {entry.label}
          </button>
        ))}
        <span className="flex-1" />
        <button
          type="button"
          aria-label={t('common.close')}
          onClick={() => togglePanel()}
          className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent text-fg-3 hover:bg-hover hover:text-fg"
        >
          <Close size={15} />
        </button>
      </header>
      <div className="min-h-0 flex-1">
        {tab === 'terminal' && <TerminalView />}
        {tab === 'git' && <GitPanel />}
        {tab === 'changes' && <ChangesPanel />}
        {tab === 'dev' && <DevPanel />}
        {tab === 'data' && <DataPanel />}
        {tab === 'workflow' && <WorkflowPanel />}
        {tab === 'toolbox' && <ToolboxPanel />}
        {tab === 'editor' && <EditorPanel />}
        {tab === 'lab' && <LabPanel />}
        {tab === 'studio' && <StudioPanel />}
        {tab === 'reach' && <ReachPanel />}
        {tab === 'council' && <CouncilPanel />}
        {tab === 'design' && <DesignPanel />}
        {tab === 'network' && <NetworkPanel />}
        {tab === 'reverse' && <ReversePanel />}
        {tab === 'vuln' && <VulnPanel />}
        {tab === 'seck' && <SecKnowPanel />}
        {tab === 'creator' && <CreatorPanel />}
        {tab === 'system' && <SystemPanel />}
        {tab === 'life' && <LifePanel />}
        {tab === 'dx' && <DxPanel />}
        {tab === 'learn' && <LearnPanel />}
        {tab === 'vault' && <VaultPanel />}
        {tab === 'start' && <StartPanel />}
        {tab === 'models' && <ModelsPanel />}
      </div>
    </section>
  )
}

// ── Terminal ────────────────────────────────────────────────────────────────

function TerminalView() {
  const t = useT()
  const enabled = useApp(s => s.settings?.terminalEnabled ?? false)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const updateSettings = useApp(s => s.updateSettings)
  const host = useRef<HTMLDivElement>(null)
  const [session, setSession] = useState(0)
  const [exited, setExited] = useState(false)

  useEffect(() => {
    if (!enabled || !host.current) return
    let disposed = false
    let id: string | null = null
    const term = new Terminal({
      fontFamily: 'var(--font-mono), Consolas, monospace',
      fontSize: 13,
      cursorBlink: true,
      convertEol: true,
      theme: { background: '#0b0b10', foreground: '#e6e6f0', cursor: '#b597ff' },
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(host.current)
    fit.fit()
    const resize = new ResizeObserver(() => fit.fit())
    resize.observe(host.current)
    const offData = window.abyss.terminal.onData(payload => {
      if (payload.id === id) term.write(payload.chunk)
    })
    const offExit = window.abyss.terminal.onExit(payload => {
      if (payload.id === id) {
        term.write(`\r\n[${t('panel.terminal_exited')}]\r\n`)
        setExited(true)
      }
    })
    const input = term.onData(data => {
      if (id) void window.abyss.terminal.input(id, data)
    })
    void window.abyss.terminal.start(workspace).then(result => {
      if (disposed) {
        if (result.id) void window.abyss.terminal.kill(result.id)
        return
      }
      if (result.ok && result.id) {
        id = result.id
        setExited(false)
        term.focus()
      } else {
        term.write(`[${t('panel.terminal_failed')}]\r\n`)
      }
    })
    return () => {
      disposed = true
      resize.disconnect()
      offData()
      offExit()
      input.dispose()
      if (id) void window.abyss.terminal.kill(id)
      term.dispose()
    }
    // Restart only on explicit session bump / enable toggle, not workspace edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, session])

  if (!enabled) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="m-0 max-w-[440px] text-[13.5px] text-fg-2">{t('panel.terminal_off')}</p>
        <p className="m-0 max-w-[440px] text-[12.5px] text-fg-4">{t('panel.terminal_note')}</p>
        <Button variant="primary" onClick={() => void updateSettings({ terminalEnabled: true })}>
          {t('panel.terminal_enable')}
        </Button>
      </div>
    )
  }

  return (
    <div className="relative h-full">
      <div ref={host} className="h-full px-2 py-1" />
      {exited && (
        <button
          type="button"
          onClick={() => setSession(s => s + 1)}
          className="absolute bottom-3 right-3 flex cursor-pointer items-center gap-1.5 rounded-lg border border-line-2 bg-elevated px-2.5 py-1.5 text-[12.5px] text-fg hover:border-line-strong"
        >
          <Refresh size={13} /> {t('panel.terminal_restart')}
        </button>
      )}
    </div>
  )
}

// ── Git ─────────────────────────────────────────────────────────────────────

function GitPanel() {
  const t = useT()
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [status, setStatus] = useState<GitStatus | null>(null)
  const [diff, setDiff] = useState<{ file: string; text: string } | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setStatus(await window.abyss.git.status(workspace))
  }, [workspace])

  useEffect(() => { void refresh() }, [refresh])

  const run = async (action: () => Promise<{ ok: boolean; out: string }>) => {
    setBusy(true)
    try {
      const result = await action()
      if (!result.ok) toast('error', result.out.split('\n')[0] || t('panel.git_failed'))
      else if (result.out) toast('ok', result.out.split('\n')[0]!)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  if (!status) {
    return (
      <div className="flex items-center gap-2 px-4 py-6 text-[13px] text-fg-3">
        <Spinner size={15} /> {t('panel.git_loading')}
      </div>
    )
  }

  if (!status.isRepo) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
        <GitBranch size={22} className="text-fg-4" />
        <p className="m-0 max-w-[440px] text-[13.5px] text-fg-2">{t('panel.git_not_repo')}</p>
        <Button variant="primary" disabled={busy} onClick={() => void run(() => window.abyss.git.init(workspace))}>
          git init
        </Button>
      </div>
    )
  }

  const stagedCount = status.entries.filter(e => e.staged).length

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[340px] shrink-0 flex-col border-r border-line">
        <div className="flex items-center gap-2 px-3 py-2 text-[12.5px] text-fg-2">
          <GitBranch size={14} className="text-accent-light" />
          <span className="font-mono">{status.branch || '—'}</span>
          {status.ahead > 0 && <span className="text-fg-4">↑{status.ahead}</span>}
          {status.behind > 0 && <span className="text-fg-4">↓{status.behind}</span>}
          <span className="flex-1" />
          <button type="button" aria-label={t('panel.refresh')} onClick={() => void refresh()} className="cursor-pointer border-0 bg-transparent p-1 text-fg-3 hover:text-fg">
            <Refresh size={14} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5">
          {status.entries.length === 0 ? (
            <p className="m-0 flex items-center gap-1.5 px-2 py-3 text-[13px] text-fg-3">
              <CheckCircle size={14} className="text-[#3fb950]" /> {t('panel.git_clean')}
            </p>
          ) : (
            status.entries.map(entry => (
              <div key={entry.path} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-hover">
                <span className={cx('w-6 shrink-0 font-mono text-[11px]', entry.untracked ? 'text-fg-4' : entry.staged ? 'text-[#3fb950]' : 'text-[#d98a06]')}>
                  {entry.code.trim() || '·'}
                </span>
                <button
                  type="button"
                  onClick={() => void window.abyss.git.diff(workspace, entry.path, entry.staged && !entry.unstaged).then(text => setDiff({ file: entry.path, text }))}
                  className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left font-mono text-[12px] text-fg-2 hover:text-fg"
                >
                  {entry.path}
                </button>
                {entry.staged && !entry.unstaged ? (
                  <button type="button" disabled={busy} onClick={() => void run(() => window.abyss.git.unstage(workspace, entry.path))} className="shrink-0 cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[11px] text-fg-3 hover:text-fg">
                    {t('panel.git_unstage')}
                  </button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => void run(() => window.abyss.git.stage(workspace, entry.path))} className="shrink-0 cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[11px] text-fg-3 hover:text-fg">
                    {t('panel.git_stage')}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
        <div className="flex flex-col gap-2 border-t border-line p-3">
          <input
            value={message}
            onChange={e => setMessage(e.target.value)}
            placeholder={t('panel.git_message')}
            className="h-9 rounded-lg border border-line-2 bg-canvas px-3 text-[13px] text-fg outline-none placeholder:text-fg-4 focus:border-accent-ring"
          />
          <div className="flex gap-2">
            <Button disabled={busy || status.entries.length === 0} onClick={() => void run(() => window.abyss.git.stageAll(workspace))}>
              {t('panel.git_stage_all')}
            </Button>
            <Button
              variant="primary"
              disabled={busy || stagedCount === 0 || !message.trim()}
              onClick={() => void run(async () => {
                const result = await window.abyss.git.commit(workspace, message)
                if (result.ok) setMessage('')
                return result
              })}
            >
              {t('panel.git_commit')}
            </Button>
            <span className="flex-1" />
            <Button disabled={busy} onClick={() => void run(() => window.abyss.git.pull(workspace))}>{t('panel.git_pull')}</Button>
            <Button disabled={busy} onClick={() => void run(() => window.abyss.git.push(workspace))}>{t('panel.git_push')}</Button>
          </div>
        </div>
      </div>
      <div className="min-w-0 flex-1 overflow-auto p-3">
        {diff ? (
          <>
            <p className="m-0 mb-2 truncate font-mono text-[12px] text-fg-3">{diff.file}</p>
            <DiffText text={diff.text} />
          </>
        ) : (
          <p className="m-0 px-1 py-2 text-[13px] text-fg-4">{t('panel.git_pick_file')}</p>
        )}
      </div>
    </div>
  )
}

function DiffText({ text }: { text: string }) {
  return (
    <pre className="m-0 whitespace-pre-wrap break-all font-mono text-[12px] leading-[1.55]">
      {text.split('\n').map((line, i) => (
        <span
          key={i}
          className={cx(
            'block',
            line.startsWith('+') && !line.startsWith('+++') ? 'bg-[rgba(63,185,80,0.12)] text-[#9fe3b8]'
              : line.startsWith('-') && !line.startsWith('---') ? 'bg-[rgba(255,92,108,0.12)] text-[#ff9aa8]'
                : line.startsWith('@@') ? 'text-accent-light' : 'text-fg-3',
          )}
        >
          {line || ' '}
        </span>
      ))}
    </pre>
  )
}

// ── Changes (checkpoints) ───────────────────────────────────────────────────

function ChangesPanel() {
  const t = useT()
  const chatId = useApp(s => s.chat?.id ?? '')
  const toast = useApp(s => s.toast)
  const [checkpoints, setCheckpoints] = useState<Checkpoint[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const [files, setFiles] = useState<CheckpointFile[]>([])

  const refresh = useCallback(async () => {
    if (!chatId) {
      setCheckpoints([])
      return
    }
    setCheckpoints(await window.abyss.checkpoints.list(chatId))
  }, [chatId])

  useEffect(() => { void refresh() }, [refresh])

  const open = async (id: string) => {
    if (openId === id) {
      setOpenId(null)
      return
    }
    setOpenId(id)
    setFiles(await window.abyss.checkpoints.diff(chatId, id))
  }

  const restore = async (id: string, file?: string) => {
    const result = await window.abyss.checkpoints.restore(chatId, id, file)
    if (!result.ok) toast('error', result.error ?? t('panel.changes_failed'))
    else toast('ok', t('panel.changes_restored'))
    if (file && openId === id) setFiles(await window.abyss.checkpoints.diff(chatId, id))
    await refresh()
  }

  const dismiss = async (id: string) => {
    await window.abyss.checkpoints.dismiss(chatId, id)
    if (openId === id) setOpenId(null)
    await refresh()
  }

  return (
    <div className="h-full overflow-y-auto p-3">
      <div className="mb-2 flex items-center gap-2">
        <p className="m-0 flex-1 text-[12.5px] text-fg-3">{t('panel.changes_desc')}</p>
        <button type="button" aria-label={t('panel.refresh')} onClick={() => void refresh()} className="cursor-pointer border-0 bg-transparent p-1 text-fg-3 hover:text-fg">
          <Refresh size={14} />
        </button>
      </div>
      {checkpoints.length === 0 ? (
        <p className="m-0 px-1 py-3 text-[13px] text-fg-3">{t('panel.changes_empty')}</p>
      ) : (
        checkpoints.map(cp => (
          <div key={cp.id} className="mb-2 rounded-xl border border-line bg-[rgba(255,255,255,0.015)]">
            <div className="flex items-center gap-2 px-3 py-2">
              <button type="button" onClick={() => void open(cp.id)} className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-[13px] text-fg-2 hover:text-fg">
                <span className="font-mono text-[12px]">{cp.tool}</span>
                <span className="text-fg-4"> · {cp.files.map(f => f.path.split(/[\\/]/).pop()).join(', ')}</span>
                <span className="text-fg-4"> · {new Date(cp.createdAt).toLocaleTimeString()}</span>
              </button>
              <Button onClick={() => void dismiss(cp.id)}>{t('panel.changes_accept')}</Button>
              <ConfirmButton
                label={t('panel.changes_reject')}
                confirmLabel={t('common.sure')}
                className="h-8 border border-line-2 px-2.5 text-[12.5px]"
                onConfirm={() => void restore(cp.id)}
              >
                {t('panel.changes_reject')}
              </ConfirmButton>
            </div>
            {openId === cp.id && (
              <div className="border-t border-line px-3 py-2">
                {files.map(file => (
                  <div key={file.path} className="mb-3 last:mb-1">
                    <div className="mb-1 flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-fg-3">{file.path}</span>
                      <button
                        type="button"
                        onClick={() => void restore(cp.id, file.path)}
                        className="shrink-0 cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[11px] text-fg-3 hover:text-fg"
                      >
                        {t('panel.changes_restore_file')}
                      </button>
                    </div>
                    {file.binary ? (
                      <p className="m-0 text-[12.5px] text-fg-4">{t('panel.changes_binary')}</p>
                    ) : (
                      <LineDiff before={file.before} after={file.after} />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  )
}

/** Small LCS line diff; falls back to a note for very large files. */
function LineDiff({ before, after }: { before: string | null; after: string | null }) {
  const t = useT()
  const rows = useMemo(() => {
    const a = (before ?? '').split('\n')
    const b = (after ?? '').split('\n')
    if (a.length > 1_500 || b.length > 1_500) return null
    const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!)
      }
    }
    const out: { kind: 'same' | 'add' | 'del'; text: string }[] = []
    let i = 0
    let j = 0
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { out.push({ kind: 'same', text: a[i]! }); i++; j++ }
      else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) { out.push({ kind: 'del', text: a[i]! }); i++ }
      else { out.push({ kind: 'add', text: b[j]! }); j++ }
    }
    while (i < a.length) out.push({ kind: 'del', text: a[i++]! })
    while (j < b.length) out.push({ kind: 'add', text: b[j++]! })
    return out
  }, [before, after])

  if (!rows) return <p className="m-0 text-[12.5px] text-fg-4">{t('panel.changes_too_big')}</p>
  const changed = rows.filter(r => r.kind !== 'same').length
  if (changed === 0) return <p className="m-0 text-[12.5px] text-fg-4">{t('panel.changes_no_diff')}</p>
  return (
    <pre className="m-0 max-h-[220px] overflow-auto whitespace-pre-wrap break-all rounded-lg bg-canvas p-2 font-mono text-[12px] leading-[1.55]">
      {rows.map((row, i) => (
        <span
          key={i}
          className={cx(
            'block',
            row.kind === 'add' ? 'bg-[rgba(63,185,80,0.12)] text-[#9fe3b8]'
              : row.kind === 'del' ? 'bg-[rgba(255,92,108,0.12)] text-[#ff9aa8]' : 'text-fg-4',
          )}
        >
          {row.kind === 'add' ? '+ ' : row.kind === 'del' ? '- ' : '  '}{row.text || ' '}
        </span>
      ))}
    </pre>
  )
}
