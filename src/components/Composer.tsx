import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import type { OutgoingAttachment, PluginCommand } from '@shared/types'
import { useT } from '../i18n'
import { useLogo } from '../logos'
import { useApp, useLive } from '../store'
import { recognizeOnce, startRecording, stopSpeaking, type Recording } from '../voice'
import { formatBytes, MAX_IMAGE_BYTES, MAX_TEXT_BYTES, readAttachment } from './attachments'
import { AccessPicker, ModelPicker } from './Pickers'
import { ArrowUp, Close, CodeFile, Mic, Paperclip, Stop, Volume, VolumeOff, WidgetAdd } from './icons'
import { IconButton, Tooltip, cx } from './ui'

export interface ComposerHandle {
  addFiles(files: File[]): void
  focus(): void
}

interface SlashItem extends PluginCommand {
  plugin: string
}

export const Composer = forwardRef<ComposerHandle>(function Composer(_props, ref) {
  const t = useT()
  const { mark } = useLogo()
  const chat = useApp(s => s.chat)
  const live = useLive(chat?.id)
  const settings = useApp(s => s.settings)
  const models = useApp(s => s.models)
  const plugins = useApp(s => s.plugins)
  const seed = useApp(s => s.composerSeed)
  const send = useApp(s => s.send)
  const queues = useApp(s => s.queues)
  const queuePaused = useApp(s => s.queuePaused)
  const queueRemove = useApp(s => s.queueRemove)
  const queueMove = useApp(s => s.queueMove)
  const queueSendNow = useApp(s => s.queueSendNow)
  const queueResume = useApp(s => s.queueResume)
  const seedComposer = useApp(s => s.seedComposer)
  const sendQuickPrompt = useApp(s => s.sendQuickPrompt)
  const stop = useApp(s => s.stop)
  const toast = useApp(s => s.toast)
  const openSettings = useApp(s => s.openSettings)

  const [text, setText] = useState('')
  const [files, setFiles] = useState<OutgoingAttachment[]>([])
  const [slashIndex, setSlashIndex] = useState(0)
  const [mention, setMention] = useState<{ query: string; start: number } | null>(null)
  const [mentionIndex, setMentionIndex] = useState(0)
  const [workspaceFiles, setWorkspaceFiles] = useState<string[]>([])
  const [voiceState, setVoiceState] = useState<'idle' | 'listening' | 'recording' | 'transcribing'>('idle')
  const [codebaseContext, setCodebaseContext] = useState(false)
  const textarea = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const recording = useRef<Recording | null>(null)
  const filesFor = useRef<string>('')

  const busy = live.busy
  const vision = models.find(m => m.id === settings?.model)?.vision ?? false

  // Grow with the text, up to a limit.
  useEffect(() => {
    const el = textarea.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`
  }, [text])

  useEffect(() => {
    if (!seed) return
    setText(seed.text)
    requestAnimationFrame(() => {
      const el = textarea.current
      if (!el) return
      el.focus()
      el.setSelectionRange(seed.text.length, seed.text.length)
    })
  }, [seed])

  useEffect(() => { textarea.current?.focus() }, [chat?.id])

  const addFiles = async (list: File[]) => {
    const results = await Promise.all(list.slice(0, 10).map(readAttachment))
    const ok: OutgoingAttachment[] = []
    for (const result of results) {
      if ('data' in result) {
        ok.push(result)
      } else if (result.kind === 'too-big') {
        const max = /\.(png|jpe?g|gif|webp|bmp)$/i.test(result.name) ? MAX_IMAGE_BYTES : MAX_TEXT_BYTES
        toast('error', t('composer.too_big', { name: result.name, max: formatBytes(max) }))
      } else {
        toast('error', t('composer.unsupported', { name: result.name }))
      }
    }
    if (ok.some(f => f.kind === 'image') && !vision) toast('info', t('composer.no_vision'))
    setFiles(prev => [...prev, ...ok].slice(0, 10))
  }

  useImperativeHandle(ref, () => ({
    addFiles: list => void addFiles(list),
    focus: () => textarea.current?.focus(),
  }))

  // Plugin commands shown when the message starts with "/".
  const slash = useMemo<SlashItem[] | null>(() => {
    if (!text.startsWith('/') || text.includes('\n') || text.includes(' ')) return null
    const query = text.slice(1).toLowerCase()
    return plugins
      .filter(p => p.enabled)
      .flatMap(p => p.commands.map(c => ({ ...c, plugin: p.name })))
      .filter(c => c.name.includes(query))
  }, [text, plugins])

  useEffect(() => setSlashIndex(0), [slash?.length])

  // @file mentions: typing "@" lists workspace files; picking one attaches it.
  const mentionMatches = useMemo<string[]>(() => {
    if (!mention) return []
    const q = mention.query.toLowerCase()
    const special = 'codebase'.startsWith(q) || q.startsWith('codebase') ? ['@codebase'] : []
    const scored = workspaceFiles
      .map(file => {
        const lower = file.toLowerCase()
        const base = lower.split('/').pop() ?? lower
        const score = !q ? 1 : base.startsWith(q) ? 0 : lower.includes(q) ? 1 : -1
        return { file, score }
      })
      .filter(entry => entry.score >= 0)
      .sort((a, b) => a.score - b.score || a.file.length - b.file.length)
    return [...special, ...scored.slice(0, 12).map(entry => entry.file)]
  }, [mention, workspaceFiles])

  useEffect(() => setMentionIndex(0), [mention?.query])

  const refreshMention = (value: string, cursor: number) => {
    const before = value.slice(0, cursor)
    const match = /(^|\s)@([^\s@]*)$/.exec(before)
    if (!match) {
      setMention(null)
      return
    }
    setMention({ query: match[2]!, start: cursor - match[2]!.length - 1 })
    const workspace = chat?.workspace ?? settings?.workspace ?? ''
    if (workspace && filesFor.current !== workspace) {
      filesFor.current = workspace
      void window.abyss.workspace.files(workspace).then(setWorkspaceFiles).catch(() => setWorkspaceFiles([]))
    }
  }

  const pickMention = async (rel: string) => {
    if (!mention) return
    const workspace = chat?.workspace ?? settings?.workspace ?? ''
    if (rel === '@codebase') {
      setCodebaseContext(true)
      const cursor = textarea.current?.selectionStart ?? text.length
      const next = `${text.slice(0, mention.start)}@codebase ${text.slice(cursor)}`
      setText(next)
      setMention(null)
      requestAnimationFrame(() => {
        const el = textarea.current
        if (!el) return
        el.focus()
        const pos = mention.start + '@codebase '.length
        el.setSelectionRange(pos, pos)
      })
      return
    }
    const result = await window.abyss.workspace.readFile(workspace, rel)
    if (!result.ok || result.data === undefined) {
      toast('error', result.error ?? t('composer.mention_failed'))
      setMention(null)
      return
    }
    setFiles(prev => [...prev, { name: result.name ?? rel, kind: 'text' as const, data: result.data!, size: result.size ?? result.data!.length }].slice(0, 10))
    const cursor = textarea.current?.selectionStart ?? text.length
    const next = `${text.slice(0, mention.start)}@${rel} ${text.slice(cursor)}`
    setText(next)
    setMention(null)
    requestAnimationFrame(() => {
      const el = textarea.current
      if (!el) return
      el.focus()
      const pos = mention.start + rel.length + 2
      el.setSelectionRange(pos, pos)
    })
  }

  const appendTranscript = (transcript: string) => {
    const clean = transcript.trim()
    if (!clean) return
    setText(prev => (prev.trim() ? `${prev.replace(/\s*$/, ' ')}${clean}` : clean))
    requestAnimationFrame(() => textarea.current?.focus())
  }

  const toggleVoice = async () => {
    if (voiceState === 'recording' && recording.current) {
      setVoiceState('transcribing')
      try {
        const { base64, mimeType } = await recording.current.stop()
        recording.current = null
        const result = await window.abyss.voice.transcribe(base64, mimeType)
        if (result.ok && result.text) appendTranscript(result.text)
        else toast('error', result.error ?? t('composer.voice_failed'))
      } catch {
        toast('error', t('composer.voice_failed'))
      }
      setVoiceState('idle')
      return
    }
    if (voiceState !== 'idle') return
    setVoiceState('listening')
    const transcript = await recognizeOnce(settings?.language === 'es' ? 'es-ES' : 'en-US')
    if (transcript) {
      appendTranscript(transcript)
      setVoiceState('idle')
      return
    }
    // No Web Speech service (usual in Electron): record and use Whisper.
    try {
      recording.current = await startRecording()
      setVoiceState('recording')
    } catch {
      setVoiceState('idle')
      toast('error', t('composer.voice_denied'))
    }
  }

  const ensureConnected = (): boolean => {
    if (settings?.ready) return true
    toast('info', t('composer.not_connected'))
    openSettings('connection')
    return false
  }

  const submit = async () => {
    // Busy no longer blocks typing/sending: store queues it one-by-one.
    const body = text.trim()
    if (!body && files.length === 0) return
    if (!ensureConnected()) return
    if (files.some(f => f.kind === 'image') && !vision) {
      toast('error', t('composer.no_vision'))
      return
    }
    let attachments = files
    if (codebaseContext || /(^|\s)@codebase\b/.test(body)) {
      const workspace = chat?.workspace ?? settings?.workspace ?? ''
      const result = await window.abyss.codebase.context(workspace, body.replace(/@codebase/g, '').trim())
      if (result.ok && result.text) {
        attachments = [...files, { name: 'codebase-context.md', kind: 'text' as const, data: result.text, size: result.text.length }]
      } else {
        toast('error', result.error ?? t('composer.codebase_failed'))
        return
      }
    }
    const ok = await send({ text: body, attachments })
    if (ok) {
      setText('')
      setFiles([])
      setCodebaseContext(false)
    }
  }

  const runCommand = async (command: SlashItem) => {
    if (!ensureConnected()) return
    setText('')
    await send({ text: command.prompt, attachments: [], kind: 'quick', label: `/${command.name}` })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention && mentionMatches.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIndex(i => (i + 1) % mentionMatches.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIndex(i => (i - 1 + mentionMatches.length) % mentionMatches.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); void pickMention(mentionMatches[mentionIndex]!); return }
      if (e.key === 'Escape') { setMention(null); return }
    }
    if (slash && slash.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlashIndex(i => (i + 1) % slash.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSlashIndex(i => (i - 1 + slash.length) % slash.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); void runCommand(slash[slashIndex]!); return }
    }
    if (e.key === 'Escape' && slash) { setText(''); return }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }

  const onPaste = (e: React.ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData.files)
    if (pasted.length > 0) {
      e.preventDefault()
      void addFiles(pasted)
    }
  }

  const canSend = text.trim().length > 0 || files.length > 0
  const queued = chat ? queues[chat.id] ?? [] : []
  const paused = chat ? Boolean(queuePaused[chat.id]) : false

  return (
    <div className="relative">
      {mention && mentionMatches.length > 0 && (
        <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-xl border border-line-2 bg-elevated p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.6)]">
          <p className="m-0 flex items-center gap-1.5 px-2.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
            <CodeFile size={12} /> {t('composer.mention')}
          </p>
          {mentionMatches.map((file, i) => (
            <button
              key={file}
              type="button"
              onMouseEnter={() => setMentionIndex(i)}
              onClick={() => void pickMention(file)}
              className={cx('flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-2.5 py-2 text-left', i === mentionIndex ? 'bg-accent-soft' : 'bg-transparent')}
            >
              <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg-2">
                {file === '@codebase' ? `@codebase — ${t('composer.codebase')}` : file}
              </span>
            </button>
          ))}
        </div>
      )}
      {slash && (
        <div className="absolute bottom-full left-0 right-0 mb-2 overflow-hidden rounded-xl border border-line-2 bg-elevated p-1.5 shadow-[0_18px_50px_rgba(0,0,0,0.6)]">
          <p className="m-0 flex items-center gap-1.5 px-2.5 pb-1.5 pt-1 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
            <WidgetAdd size={12} /> {t('composer.commands')}
          </p>
          {slash.length === 0 ? (
            <p className="m-0 px-2.5 py-2 text-[12.5px] text-fg-3">{t('composer.no_commands')}</p>
          ) : (
            slash.map((command, i) => (
              <button
                key={`${command.plugin}/${command.name}`}
                type="button"
                onMouseEnter={() => setSlashIndex(i)}
                onClick={() => void runCommand(command)}
                className={cx('flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-2.5 py-2 text-left', i === slashIndex ? 'bg-accent-soft' : 'bg-transparent')}
              >
                <span className="font-mono text-[13px] text-accent-light">/{command.name}</span>
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-2">{command.description}</span>
                <span className="shrink-0 text-[11px] text-fg-4">{command.plugin}</span>
              </button>
            ))
          )}
        </div>
      )}

      {chat && queued.length > 0 && (
        <div className="mb-2 flex flex-col gap-1.5">
          {paused && (
            <button type="button" onClick={() => queueResume(chat.id)} className="self-start cursor-pointer rounded-lg border border-line-2 bg-panel px-2.5 py-1 text-[12px] text-fg-2">
              ▶ Queue paused — resume ({queued.length})
            </button>
          )}
          {queued.map((q, i) => (
            <div key={q.id} className="flex items-center gap-2 rounded-xl border border-line-2 bg-panel px-3 py-1.5 text-[12.5px] text-fg-2">
              <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-accent-light">#{i + 1} {q.status}</span>
              <span className="min-w-0 flex-1 truncate">{q.input.label ?? q.input.text}{q.input.attachments.length ? ` · ${q.input.attachments.length} file(s)` : ''}</span>
              <button type="button" title="Edit" className="cursor-pointer border-0 bg-transparent text-fg-3" onClick={() => { seedComposer(q.input.text); queueRemove(chat.id, q.id) }}>✎</button>
              <button type="button" title="Move up" className="cursor-pointer border-0 bg-transparent text-fg-3" onClick={() => queueMove(chat.id, q.id, -1)}>↑</button>
              <button type="button" title="Move down" className="cursor-pointer border-0 bg-transparent text-fg-3" onClick={() => queueMove(chat.id, q.id, 1)}>↓</button>
              <button type="button" title="Send now (interrupts current)" className="cursor-pointer border-0 bg-transparent text-accent-light" onClick={() => queueSendNow(chat.id, q.id)}>Send now</button>
              <button type="button" title="Remove" className="cursor-pointer border-0 bg-transparent text-fg-3" onClick={() => queueRemove(chat.id, q.id)}>✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="abyss-border rounded-2xl bg-elevated shadow-[0_20px_60px_rgba(0,0,0,0.55)] transition-shadow focus-within:shadow-[0_0_0_1px_rgba(123,63,242,0.35),0_20px_60px_rgba(0,0,0,0.55)]">
        {codebaseContext && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            <span className="flex h-8 items-center gap-2 rounded-xl border border-[rgba(123,63,242,0.45)] bg-accent-soft px-2.5 font-mono text-[12px] text-accent-light">
              @codebase
              <button
                type="button"
                aria-label={t('common.delete')}
                onClick={() => setCodebaseContext(false)}
                className="cursor-pointer border-0 bg-transparent p-0 text-fg-3 hover:text-fg"
              >
                <Close size={11} />
              </button>
            </span>
          </div>
        )}
        {files.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-3">
            {files.map((file, i) => (
              <div key={`${file.name}-${i}`} className="group relative flex h-12 items-center gap-2 rounded-xl border border-line-2 bg-panel pr-3 pl-1.5">
                {file.kind === 'image' ? (
                  <img src={`data:${file.mediaType};base64,${file.data}`} alt="" className="h-9 w-9 rounded-lg object-cover" />
                ) : (
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-soft text-accent-light"><CodeFile size={17} /></span>
                )}
                <span className="flex max-w-[160px] flex-col">
                  <span className="truncate text-[12.5px] text-fg">{file.name}</span>
                  <span className="text-[11px] text-fg-4">{formatBytes(file.size)}</span>
                </span>
                <button
                  type="button"
                  aria-label={t('common.delete')}
                  onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))}
                  className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 cursor-pointer items-center justify-center rounded-full border border-line-strong bg-panel p-0 text-fg-2 group-hover:flex"
                >
                  <Close size={11} />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textarea}
          value={text}
          onChange={e => {
            setText(e.target.value)
            refreshMention(e.target.value, e.target.selectionStart ?? e.target.value.length)
          }}
          onClick={e => refreshMention(text, e.currentTarget.selectionStart ?? text.length)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          rows={1}
          placeholder={chat?.mode === 'build-plugin' ? t('composer.placeholder_build') : t('composer.placeholder')}
          className="block max-h-[240px] min-h-[52px] w-full resize-none border-0 bg-transparent px-4 pt-3.5 pb-1 text-[14.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4"
        />

        <div className="flex flex-wrap items-center gap-1 px-2 pb-2 pt-1">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={e => {
              void addFiles(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <IconButton label={t('composer.attach')} onClick={() => fileInput.current?.click()}>
            <Paperclip size={18} />
          </IconButton>
          <Tooltip label={voiceState === 'recording' ? t('composer.voice_stop') : t('composer.voice')}>
            <button
              type="button"
              aria-label={t('composer.voice')}
              disabled={voiceState === 'listening' || voiceState === 'transcribing'}
              onClick={() => void toggleVoice()}
              className={cx(
                'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 p-0 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                voiceState === 'recording' ? 'bg-[rgba(255,92,108,0.18)] text-danger' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
              )}
            >
              <Mic size={18} className={voiceState === 'recording' || voiceState === 'listening' ? 'animate-pulse' : ''} />
            </button>
          </Tooltip>
          <Tooltip label={settings?.ttsEnabled ? t('composer.tts_off') : t('composer.tts_on')}>
            <button
              type="button"
              aria-label={t('composer.tts_on')}
              onClick={() => {
                if (settings?.ttsEnabled) stopSpeaking()
                void useApp.getState().updateSettings({ ttsEnabled: !settings?.ttsEnabled })
              }}
              className={cx(
                'inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 p-0 transition-colors',
                settings?.ttsEnabled ? 'bg-accent-soft text-accent-light' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
              )}
            >
              {settings?.ttsEnabled ? <Volume size={18} /> : <VolumeOff size={18} />}
            </button>
          </Tooltip>
          <Tooltip label={t('composer.abyss_tooltip')}>
            <button
              type="button"
              onClick={() => { if (ensureConnected()) void sendQuickPrompt() }}
              className="group inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[rgba(123,63,242,0.45)] bg-[linear-gradient(135deg,rgba(123,63,242,0.28),rgba(123,63,242,0.08))] px-2.5 text-[12.5px] font-semibold text-white transition-all hover:border-[rgba(141,87,255,0.8)] hover:shadow-[0_0_18px_rgba(123,63,242,0.45)] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <img src={mark} alt="" className="h-4 w-4 object-contain" draggable={false} />
              {t('composer.abyss')}
            </button>
          </Tooltip>
          <AccessPicker />
          <div className="min-w-2 flex-1" />
          <ModelPicker />
          {busy && (
            <Tooltip label={t('composer.stop')}>
              <button
                type="button"
                aria-label={t('composer.stop')}
                onClick={stop}
                className="ml-1 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-line-strong bg-panel p-0 text-fg transition-colors hover:bg-[#23232c]"
              >
                <Stop size={16} />
              </button>
            </Tooltip>
          )}
          {(
            <Tooltip label={busy ? 'Queue message' : t('composer.send')}>
              <button
                type="button"
                aria-label={t('composer.send')}
                disabled={!canSend}
                onClick={() => void submit()}
                className={cx(
                  'ml-1 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border-0 p-0 transition-all',
                  canSend ? 'bg-accent text-white shadow-[0_6px_20px_rgba(123,63,242,0.45)] hover:bg-accent-hover' : 'cursor-not-allowed bg-[rgba(255,255,255,0.06)] text-fg-4',
                )}
              >
                <ArrowUp size={18} />
              </button>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  )
})
