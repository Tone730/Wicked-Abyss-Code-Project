import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import hljs from 'highlight.js'
import type { DockerState, ReviewFinding, SecurityFinding, SshConnectionInfo } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Refresh, Trash } from './icons'
import { Button, ConfirmButton, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string
type SubTab = 'editor' | 'review' | 'security' | 'docker' | 'ssh'

/**
 * Editor + code quality panel. The editor is a highlight.js overlay editor
 * (tabs, line numbers, minimap, find/replace, AI ghost autocomplete) built
 * without new dependencies so the Windows bundle stays lean.
 */
export function EditorPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('editor')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'editor', label: L('Editor', 'Editor') },
    { id: 'review', label: L('Revisión IA', 'AI review') },
    { id: 'security', label: L('Seguridad', 'Security') },
    { id: 'docker', label: 'Docker' },
    { id: 'ssh', label: 'SSH' },
  ]
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 px-3 py-1.5">
        {tabs.map(entry => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTab(entry.id)}
            className={cx(
              'cursor-pointer rounded-lg border-0 px-2.5 py-1 text-[12px] font-medium transition-colors',
              tab === entry.id ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab === 'editor' && <EditorView L={L} />}
        {tab === 'review' && <ReviewView L={L} />}
        {tab === 'security' && <SecurityView L={L} />}
        {tab === 'docker' && <DockerView L={L} />}
        {tab === 'ssh' && <SshView L={L} />}
      </div>
    </div>
  )
}

const LANG_BY_EXT: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript',
  py: 'python', rs: 'rust', go: 'go', java: 'java', cs: 'csharp', rb: 'ruby',
  php: 'php', lua: 'lua', json: 'json', md: 'markdown', html: 'xml', css: 'css',
  sh: 'bash', ps1: 'powershell', sql: 'sql', yml: 'yaml', yaml: 'yaml', toml: 'ini',
}

interface OpenFile { path: string; text: string; dirty: boolean }

function EditorView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const models = useApp(s => s.models)
  const toast = useApp(s => s.toast)
  const [files, setFiles] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<OpenFile[]>([])
  const [active, setActive] = useState('')
  const [ghost, setGhost] = useState('')
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const preRef = useRef<HTMLPreElement>(null)
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => { void window.abyss.quality.files(workspace).then(setFiles) }, [workspace])

  const current = open.find(f => f.path === active)

  const openFile = async (path: string) => {
    if (open.some(f => f.path === path)) {
      setActive(path)
      return
    }
    const res = await window.abyss.quality.read(workspace, path)
    if (res.ok && res.text !== undefined) {
      setOpen(prev => [...prev, { path, text: res.text!, dirty: false }])
      setActive(path)
    } else toast('error', res.error ?? 'Error')
  }

  const save = async () => {
    if (!current) return
    const res = await window.abyss.quality.write(workspace, current.path, current.text)
    if (res.ok) {
      setOpen(prev => prev.map(f => f.path === current.path ? { ...f, dirty: false } : f))
      toast('ok', L('Guardado.', 'Saved.'))
    } else toast('error', res.error ?? 'Error')
  }

  const highlighted = useMemo(() => {
    if (!current) return ''
    const ext = current.path.split('.').pop()?.toLowerCase() ?? ''
    const lang = LANG_BY_EXT[ext]
    try {
      const html = lang && hljs.getLanguage(lang)
        ? hljs.highlight(current.text, { language: lang }).value
        : hljs.highlightAuto(current.text).value
      return `${html}\n`
    } catch {
      return `${current.text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}\n`
    }
  }, [current])

  const lines = current ? current.text.split('\n').length : 0

  const requestGhost = (text: string, cursor: number) => {
    if (!settings?.editorAutocompleteEnabled || !current) return
    if (ghostTimer.current) clearTimeout(ghostTimer.current)
    ghostTimer.current = setTimeout(() => {
      void window.abyss.quality.autocomplete(current.path, text.slice(0, cursor), text.slice(cursor))
        .then(res => { if (res.ok && res.text) setGhost(res.text) })
        .catch(() => undefined)
    }, 900)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[230px] shrink-0 flex-col border-r border-line">
        <div className="p-2">
          <input
            value={filter}
            onChange={e => setFilter(e.target.value)}
            placeholder={L('Buscar archivo…', 'Filter files…')}
            className={cx(inputCls, 'w-full')}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
          {files.filter(f => !filter || f.toLowerCase().includes(filter.toLowerCase())).slice(0, 400).map(file => (
            <button
              key={file}
              type="button"
              onClick={() => void openFile(file)}
              className={cx(
                'block w-full cursor-pointer truncate rounded-md border-0 px-2 py-1 text-left font-mono text-[11px]',
                file === active ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
              )}
            >
              {file}
            </button>
          ))}
        </div>
        <div className="border-t border-line p-2.5">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-[11.5px] text-fg-3">{L('Autocompletado IA', 'AI autocomplete')}</span>
            <Toggle
              checked={settings?.editorAutocompleteEnabled ?? false}
              label={L('Autocompletado IA', 'AI autocomplete')}
              onChange={value => void updateSettings({ editorAutocompleteEnabled: value })}
            />
          </div>
          <select
            value={settings?.autocompleteModel ?? ''}
            onChange={e => void updateSettings({ autocompleteModel: e.target.value })}
            className={cx(inputCls, 'mt-1.5 w-full cursor-pointer')}
            aria-label={L('Modelo de autocompletado', 'Autocomplete model')}
          >
            <option value="">{L('Modelo principal', 'Main model')}</option>
            {models.slice(0, 120).map(model => (
              <option key={model.id} value={model.id}>{model.label}</option>
            ))}
          </select>
          <p className="m-0 pt-1 text-[10.5px] text-fg-4">{L('Tab acepta la sugerencia fantasma.', 'Tab accepts the ghost suggestion.')}</p>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 overflow-x-auto px-2 py-1">
          {open.map(file => (
            <span
              key={file.path}
              className={cx(
                'flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px]',
                file.path === active ? 'bg-accent-soft text-fg' : 'text-fg-3 hover:bg-hover',
              )}
            >
              <button type="button" onClick={() => setActive(file.path)} className="cursor-pointer border-0 bg-transparent p-0 font-mono text-[11px] text-inherit">
                {file.path.split('/').pop()}{file.dirty ? ' ●' : ''}
              </button>
              <button
                type="button"
                aria-label={L('Cerrar', 'Close')}
                onClick={() => setOpen(prev => prev.filter(f => f.path !== file.path))}
                className="cursor-pointer border-0 bg-transparent p-0 text-fg-4 hover:text-fg"
              >
                ×
              </button>
            </span>
          ))}
          <span className="flex-1" />
          <input value={find} onChange={e => setFind(e.target.value)} placeholder={L('Buscar', 'Find')} className={cx(inputCls, 'h-7 w-28')} />
          <input value={replace} onChange={e => setReplace(e.target.value)} placeholder={L('Reemplazar', 'Replace')} className={cx(inputCls, 'h-7 w-28')} />
          <Button
            variant="ghost"
            disabled={!current || !find}
            onClick={() => {
              if (!current) return
              const count = current.text.split(find).length - 1
              setOpen(prev => prev.map(f => f.path === current.path
                ? { ...f, text: f.text.split(find).join(replace), dirty: true }
                : f))
              toast('ok', `${count} ${L('reemplazos', 'replacements')}`)
            }}
          >
            {L('Todo', 'All')}
          </Button>
          <Button variant="primary" disabled={!current?.dirty} onClick={() => void save()}>
            {L('Guardar', 'Save')}
          </Button>
        </div>

        {current ? (
          <div className="relative flex min-h-0 flex-1">
            <div
              aria-hidden
              className="w-11 shrink-0 select-none overflow-hidden border-r border-line py-2 pr-2 text-right font-mono text-[11px] leading-[1.55] text-fg-4"
            >
              {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
            </div>
            <div className="relative min-w-0 flex-1">
              <pre
                ref={preRef}
                aria-hidden
                className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre p-2 font-mono text-[12px] leading-[1.55]"
                dangerouslySetInnerHTML={{ __html: highlighted }}
              />
              <textarea
                ref={areaRef}
                value={current.text}
                spellCheck={false}
                onScroll={e => {
                  if (preRef.current) {
                    preRef.current.scrollTop = e.currentTarget.scrollTop
                    preRef.current.scrollLeft = e.currentTarget.scrollLeft
                  }
                }}
                onChange={e => {
                  const text = e.target.value
                  setGhost('')
                  setOpen(prev => prev.map(f => f.path === current.path ? { ...f, text, dirty: true } : f))
                  requestGhost(text, e.currentTarget.selectionStart)
                }}
                onKeyDown={e => {
                  if (e.key === 'Tab' && ghost) {
                    e.preventDefault()
                    const cursor = e.currentTarget.selectionStart
                    const text = current.text.slice(0, cursor) + ghost + current.text.slice(cursor)
                    setOpen(prev => prev.map(f => f.path === current.path ? { ...f, text, dirty: true } : f))
                    setGhost('')
                    requestAnimationFrame(() => {
                      areaRef.current?.setSelectionRange(cursor + ghost.length, cursor + ghost.length)
                    })
                  } else if (e.key === 'Tab') {
                    e.preventDefault()
                    const cursor = e.currentTarget.selectionStart
                    const text = `${current.text.slice(0, cursor)}  ${current.text.slice(cursor)}`
                    setOpen(prev => prev.map(f => f.path === current.path ? { ...f, text, dirty: true } : f))
                    requestAnimationFrame(() => areaRef.current?.setSelectionRange(cursor + 2, cursor + 2))
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                    e.preventDefault()
                    void save()
                  }
                }}
                className="absolute inset-0 resize-none whitespace-pre bg-transparent p-2 font-mono text-[12px] leading-[1.55] text-transparent caret-[#e8e6f0] outline-none selection:bg-[rgba(123,63,242,0.35)]"
              />
              {ghost && (
                <div className="pointer-events-none absolute bottom-2 left-2 max-w-[70%] truncate rounded-lg border border-line-2 bg-panel px-2.5 py-1.5 font-mono text-[11.5px] text-fg-3 opacity-90">
                  ⇥ {ghost.split('\n')[0]}{ghost.includes('\n') ? ' …' : ''}
                </div>
              )}
            </div>
            <div aria-hidden className="w-14 shrink-0 select-none overflow-hidden border-l border-line px-1 py-2 font-mono text-[3px] leading-[1.4] text-fg-4">
              {current.text.slice(0, 12000)}
            </div>
          </div>
        ) : (
          <p className="m-0 p-4 text-[12.5px] text-fg-4">{L('Abre un archivo de la lista.', 'Open a file from the list.')}</p>
        )}
      </div>
    </div>
  )
}

function ReviewView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const seedComposer = useApp(s => s.seedComposer)
  const [findings, setFindings] = useState<ReviewFinding[] | null>(null)
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true)
    const res = await window.abyss.quality.review(workspace)
    setBusy(false)
    if (res.ok && res.findings) setFindings(res.findings)
    else toast('error', res.error ?? 'Error')
  }

  const tone = (severity: ReviewFinding['severity']) =>
    severity === 'high' ? 'text-danger' : severity === 'medium' ? 'text-warning' : 'text-fg-3'

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <div className="flex items-center gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void run()}>
          {busy ? <Spinner size={13} /> : null} {L('Revisar cambios (diff)', 'Review changes (diff)')}
        </Button>
        <span className="text-[12px] text-fg-4">
          {L('Comentarios con severidad sobre tu diff sin confirmar.', 'Severity-tagged comments on your uncommitted diff.')}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {findings?.length === 0 && <p className="m-0 text-[12.5px] text-fg-3">{L('Sin problemas. Diff limpio.', 'No problems found. Clean diff.')}</p>}
        {findings?.map((finding, i) => (
          <div key={i} className="mb-2 rounded-xl border border-line p-3">
            <p className="m-0 text-[13px] font-medium text-fg">
              <span className={cx('font-mono text-[11px] font-semibold uppercase', tone(finding.severity))}>{finding.severity}</span>
              {' '}{finding.title}
            </p>
            <p className="m-0 pt-0.5 font-mono text-[11px] text-fg-4">{finding.file}:{finding.line}</p>
            <p className="m-0 pt-1 text-[12.5px] leading-relaxed text-fg-3">{finding.detail}</p>
            {finding.suggestion && (
              <>
                <pre className="m-0 mt-2 overflow-auto whitespace-pre-wrap rounded-lg border border-line px-3 py-2 font-mono text-[11.5px] text-fg-2">
                  {finding.suggestion}
                </pre>
                <Button
                  variant="secondary"
                  className="mt-2"
                  onClick={() => seedComposer(
                    `${L('Aplica esta corrección de revisión', 'Apply this review fix')} en ${finding.file}:${finding.line} — ${finding.title}\n\n${finding.detail}\n\n${L('Código sugerido', 'Suggested code')}:\n${finding.suggestion}`,
                  )}
                >
                  {L('Aplicar con el agente', 'Apply with agent')}
                </Button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function SecurityView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const seedComposer = useApp(s => s.seedComposer)
  const [findings, setFindings] = useState<SecurityFinding[] | null>(null)
  const [outdated, setOutdated] = useState<{ name: string; current: string; latest: string }[]>([])
  const [busy, setBusy] = useState(false)

  const run = async () => {
    setBusy(true)
    const [scan, old] = await Promise.all([
      window.abyss.quality.securityScan(workspace),
      window.abyss.quality.outdated(workspace),
    ])
    setBusy(false)
    setFindings(scan)
    setOutdated(old)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="flex items-center gap-2">
          <Button variant="primary" disabled={busy} onClick={() => void run()}>
            {busy ? <Spinner size={13} /> : null} {L('Escanear proyecto', 'Scan project')}
          </Button>
          <span className="text-[12px] text-fg-4">
            {L('Secretos, reglas SAST básicas y vulnerabilidades OSV de dependencias.',
              'Secrets, basic SAST rules, and OSV dependency vulnerabilities.')}
          </span>
          {findings && findings.length > 0 && (
            <Button
              variant="secondary"
              onClick={() => seedComposer(
                `${L('Arregla estos hallazgos de seguridad', 'Fix these security findings')}:\n\n${findings.slice(0, 40).map(f => `- [${f.severity}] ${f.title} (${f.file}:${f.line})`).join('\n')}`,
              )}
            >
              {L('Enviar al agente', 'Send to agent')}
            </Button>
          )}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {findings?.length === 0 && <p className="m-0 text-[12.5px] text-fg-3">{L('Sin hallazgos.', 'No findings.')}</p>}
          {findings?.map((finding, i) => (
            <div key={i} className="flex items-baseline gap-2 border-b border-line/50 py-1.5">
              <span className={cx(
                'shrink-0 font-mono text-[10.5px] font-semibold uppercase',
                finding.severity === 'high' ? 'text-danger' : finding.severity === 'medium' ? 'text-warning' : 'text-fg-4',
              )}>
                {finding.severity}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-fg-2">{finding.title}</span>
                <span className="block truncate font-mono text-[10.5px] text-fg-4">
                  {finding.kind} · {finding.file}:{finding.line} · {finding.detail}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="w-[280px] shrink-0 overflow-y-auto border-l border-line p-3">
        <h3 className="m-0 pb-2 text-[13px] font-semibold text-fg">{L('Paquetes desactualizados', 'Outdated packages')}</h3>
        {outdated.map(pkg => (
          <div key={pkg.name} className="flex items-center gap-2 border-b border-line/50 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-mono text-[11.5px] text-fg-2">{pkg.name}</span>
              <span className="block font-mono text-[10.5px] text-fg-4">{pkg.current} → {pkg.latest}</span>
            </span>
            <Button
              variant="ghost"
              onClick={async () => {
                const res = await window.abyss.quality.updatePackage(workspace, pkg.name)
                toast(res.ok ? 'ok' : 'error', res.ok ? `${pkg.name} ${L('actualizado', 'updated')}` : res.error ?? 'Error')
                if (res.ok) setOutdated(prev => prev.filter(p => p.name !== pkg.name))
              }}
            >
              {L('Actualizar', 'Update')}
            </Button>
          </div>
        ))}
        {outdated.length === 0 && (
          <p className="m-0 text-[12px] text-fg-4">{L('Ejecuta el escaneo para comprobar.', 'Run the scan to check.')}</p>
        )}
      </div>
    </div>
  )
}

function DockerView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [state, setState] = useState<DockerState | null>(null)
  const [logs, setLogs] = useState('')

  const refresh = useCallback(async () => setState(await window.abyss.quality.docker(workspace)), [workspace])
  useEffect(() => { void refresh() }, [refresh])

  const act = async (action: 'start' | 'stop' | 'restart' | 'logs', id: string) => {
    const res = await window.abyss.quality.dockerAction(workspace, action, id)
    if (res.ok) {
      if (action === 'logs') setLogs(res.text ?? '')
      else void refresh()
    } else toast('error', res.error ?? 'Error')
  }

  if (state && !state.available) {
    return (
      <p className="m-0 p-4 text-[12.5px] leading-relaxed text-fg-3">
        {L('Docker no está instalado o no está en el PATH. Instala Docker Desktop y vuelve aquí.',
          'Docker is not installed or not on PATH. Install Docker Desktop and come back.')}
      </p>
    )
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <div className="flex items-center gap-2 pb-2">
          <span className="font-mono text-[11.5px] text-fg-4">{state?.version}</span>
          <span className="flex-1" />
          <Button variant="ghost" onClick={() => void refresh()}><Refresh size={13} /> {L('Actualizar', 'Refresh')}</Button>
        </div>
        <h3 className="m-0 pb-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-4">{L('Contenedores', 'Containers')}</h3>
        {state?.containers.map(container => (
          <div key={container.id} className="flex items-center gap-2 border-b border-line/50 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] text-fg-2">{container.name} <span className="text-fg-4">· {container.image}</span></span>
              <span className="block truncate font-mono text-[10.5px] text-fg-4">{container.status} {container.ports}</span>
            </span>
            {(['start', 'stop', 'restart', 'logs'] as const).map(action => (
              <Button key={action} variant="ghost" onClick={() => void act(action, container.id)}>
                {action}
              </Button>
            ))}
          </div>
        ))}
        {state?.containers.length === 0 && <p className="m-0 text-[12px] text-fg-4">{L('Sin contenedores.', 'No containers.')}</p>}
        <h3 className="m-0 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-4">{L('Imágenes', 'Images')}</h3>
        {state?.images.map(image => (
          <p key={image.id} className="m-0 flex justify-between border-b border-line/50 py-1 font-mono text-[11.5px] text-fg-3">
            <span className="truncate">{image.name}</span><span>{image.size}</span>
          </p>
        ))}
        {state && state.compose.length > 0 && (
          <>
            <h3 className="m-0 pb-1 pt-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-fg-4">Compose</h3>
            {state.compose.map(service => (
              <p key={service.name} className="m-0 border-b border-line/50 py-1 font-mono text-[11.5px] text-fg-3">
                {service.service} · {service.state}
              </p>
            ))}
          </>
        )}
      </div>
      {logs && (
        <pre className="m-0 w-[380px] shrink-0 overflow-auto whitespace-pre-wrap border-l border-line px-3 py-2 font-mono text-[11px] leading-relaxed text-fg-3">
          {logs}
        </pre>
      )}
    </div>
  )
}

function SshView({ L }: { L: L }) {
  const toast = useApp(s => s.toast)
  const [list, setList] = useState<SshConnectionInfo[]>([])
  const [selected, setSelected] = useState('')
  const [form, setForm] = useState({ name: '', host: '', user: '', port: '22', keyPath: '', remoteDir: '.' })
  const [command, setCommand] = useState('ls -la')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const next = await window.abyss.quality.sshList()
    setList(next)
    setSelected(prev => prev || next[0]?.id || '')
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const exec = async (cmd: string) => {
    if (!selected) return
    setBusy(true)
    const res = await window.abyss.quality.sshExec(selected, cmd)
    setBusy(false)
    setOutput(res.ok ? res.text ?? '' : res.error ?? 'Error')
  }

  const field = (key: keyof typeof form, placeholder: string, width = 'flex-1') => (
    <input
      value={form[key]}
      onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
      placeholder={placeholder}
      spellCheck={false}
      className={cx(inputCls, width, 'font-mono')}
      aria-label={placeholder}
    />
  )

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col gap-2 border-r border-line p-3">
        <p className="m-0 text-[11.5px] leading-relaxed text-fg-4">
          {L('Usa el ssh/scp del sistema con clave o agente (sin contraseñas guardadas). Conexiones cifradas.',
            'Uses system ssh/scp with key or agent auth (no stored passwords). Connections encrypted.')}
        </p>
        <div className="flex gap-1.5">{field('name', L('Nombre', 'Name'))}{field('host', 'host.example.com')}</div>
        <div className="flex gap-1.5">{field('user', L('usuario', 'user'))}{field('port', '22', 'w-20')}</div>
        {field('keyPath', '~/.ssh/id_ed25519', 'w-full')}
        {field('remoteDir', L('Carpeta remota', 'Remote folder'), 'w-full')}
        <Button
          variant="primary"
          disabled={!form.host || !form.user}
          onClick={async () => {
            const res = await window.abyss.quality.sshSave({ ...form, port: Number(form.port) || 22 })
            if (res.ok && res.list) {
              setList(res.list)
              setSelected(res.list.at(-1)?.id ?? '')
              toast('ok', L('Conexión guardada.', 'Connection saved.'))
            } else toast('error', res.error ?? 'Error')
          }}
        >
          {L('Guardar conexión', 'Save connection')}
        </Button>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.map(conn => (
            <div
              key={conn.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(conn.id)}
              onKeyDown={e => { if (e.key === 'Enter') setSelected(conn.id) }}
              className={cx(
                'mb-1 flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2',
                conn.id === selected ? 'bg-accent-soft' : 'hover:bg-hover',
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-fg">{conn.name}</span>
                <span className="block truncate font-mono text-[10.5px] text-fg-4">{conn.user}@{conn.host}:{conn.port} {conn.remoteDir}</span>
              </span>
              <ConfirmButton
                label={L('Eliminar', 'Delete')}
                confirmLabel={L('¿Seguro?', 'Sure?')}
                onConfirm={async () => setList(await window.abyss.quality.sshRemove(conn.id))}
              >
                <Trash size={13} />
              </ConfirmButton>
            </div>
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="flex gap-1.5">
          <input
            value={command}
            onChange={e => setCommand(e.target.value)}
            spellCheck={false}
            className={cx(inputCls, 'flex-1 font-mono')}
            aria-label={L('Comando remoto', 'Remote command')}
          />
          <Button variant="primary" disabled={busy || !selected} onClick={() => void exec(command)}>
            {busy ? <Spinner size={13} /> : null} {L('Ejecutar', 'Run')}
          </Button>
          <Button
            variant="secondary"
            disabled={busy || !selected}
            onClick={() => {
              const conn = list.find(c => c.id === selected)
              void exec(`ls -la ${conn?.remoteDir ?? '.'}`)
            }}
          >
            {L('Listar carpeta', 'List folder')}
          </Button>
        </div>
        <pre className="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-line px-3 py-2 font-mono text-[11.5px] leading-relaxed text-fg-3">
          {output || L('La salida remota aparece aquí. Para editar: cat archivo, luego pide al agente que lo modifique por SSH.',
            'Remote output appears here. To edit: cat a file, then ask the agent to change it over SSH.')}
        </pre>
      </div>
    </div>
  )
}
