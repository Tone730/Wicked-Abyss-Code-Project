import { useCallback, useEffect, useState } from 'react'
import type { MockRequest, Notebook, NotebookCell } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, ConfirmButton, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 font-mono text-[12px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string
type SubTab = 'companion' | 'notebook' | 'quality' | 'ops' | 'release'

/** Studio: mobile companion, notebook, web quality/i18n, logs/env/mock/load, releases. */
export function StudioPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('companion')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'companion', label: L('Móvil', 'Companion') },
    { id: 'notebook', label: 'Notebook' },
    { id: 'quality', label: L('Calidad web', 'Web quality') },
    { id: 'ops', label: L('Logs y servidores', 'Logs & servers') },
    { id: 'release', label: L('Publicar', 'Release') },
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
        {tab === 'companion' && <CompanionView L={L} />}
        {tab === 'notebook' && <NotebookView L={L} />}
        {tab === 'quality' && <QualityView L={L} />}
        {tab === 'ops' && <OpsView L={L} />}
        {tab === 'release' && <ReleaseView L={L} />}
      </div>
    </div>
  )
}

function CompanionView({ L }: { L: L }) {
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const [state, setState] = useState<{ running: boolean; url: string; qr: string }>({ running: false, url: '', qr: '' })

  useEffect(() => { void window.abyss.studio.companionState().then(setState) }, [])

  const toggle = async (value: boolean) => {
    await updateSettings({ companionEnabled: value })
    setState(value ? await window.abyss.studio.companionStart() : await window.abyss.studio.companionStop())
    if (value) setTimeout(() => void window.abyss.studio.companionState().then(setState), 300)
  }

  return (
    <div className="flex h-full items-start gap-4 overflow-y-auto p-4">
      <div className="max-w-md">
        <div className="flex items-center gap-2">
          <h3 className="m-0 flex-1 text-[14px] font-semibold text-fg">{L('Compañero móvil (LAN)', 'Mobile companion (LAN)')}</h3>
          <Toggle
            checked={settings?.companionEnabled ?? false}
            label={L('Compañero móvil', 'Mobile companion')}
            onChange={value => void toggle(value)}
          />
        </div>
        <p className="m-0 pt-2 text-[12.5px] leading-relaxed text-fg-3">
          {L(
            'Apagado por defecto. Al activarlo, escanea el QR con tu teléfono (misma Wi-Fi) para enviar prompts y aprobar acciones del agente desde el móvil. El enlace lleva un token secreto; apágalo cuando no lo uses.',
            'Off by default. Turn it on and scan the QR with your phone (same Wi-Fi) to send prompts and approve agent actions from mobile. The link carries a secret token; turn it off when not in use.',
          )}
        </p>
        {state.running && (
          <p className="m-0 break-all pt-3 font-mono text-[11.5px] text-accent-light">{state.url}</p>
        )}
      </div>
      {state.running && state.qr && (
        <img src={state.qr} alt="Companion QR code" width={220} height={220} className="rounded-xl border border-line bg-white p-2" />
      )}
    </div>
  )
}

function NotebookView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [notebook, setNotebook] = useState<Notebook>({ cells: [] })
  const [busyId, setBusyId] = useState('')

  useEffect(() => { void window.abyss.studio.notebook().then(setNotebook) }, [])

  const save = (next: Notebook) => {
    setNotebook(next)
    void window.abyss.studio.notebookSave(next)
  }

  const patch = (id: string, part: Partial<NotebookCell>) =>
    save({ cells: notebook.cells.map(c => c.id === id ? { ...c, ...part } : c) })

  const run = async (cell: NotebookCell) => {
    setBusyId(cell.id)
    const res = await window.abyss.studio.notebookRun(workspace, cell)
    setBusyId('')
    if (res.ok) patch(cell.id, { output: res.output ?? '' })
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0 flex-col p-3">
      <div className="flex gap-1.5 pb-2">
        {(['code', 'markdown', 'ai'] as const).map(kind => (
          <Button
            key={kind}
            variant="secondary"
            onClick={() => save({ cells: [...notebook.cells, { id: Math.random().toString(36).slice(2), kind, source: '', output: '' }] })}
          >
            + {kind}
          </Button>
        ))}
        <span className="flex-1" />
        <Button
          variant="ghost"
          onClick={async () => {
            const res = await window.abyss.studio.notebookExport(notebook)
            if (res.ok) toast('ok', `Exported: ${res.path}`)
            else if (res.error) toast('error', res.error)
          }}
        >
          {L('Exportar .ipynb', 'Export .ipynb')}
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {notebook.cells.map(cell => (
          <div key={cell.id} className="mb-2 rounded-xl border border-line p-2.5">
            <div className="flex items-center gap-2 pb-1.5">
              <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-accent-light">
                {cell.kind}
              </span>
              <span className="flex-1" />
              {cell.kind !== 'markdown' && (
                <Button variant="primary" disabled={busyId === cell.id} onClick={() => void run(cell)}>
                  {busyId === cell.id ? <Spinner size={12} /> : null} {L('Ejecutar', 'Run')}
                </Button>
              )}
              <button
                type="button"
                aria-label={L('Eliminar celda', 'Delete cell')}
                onClick={() => save({ cells: notebook.cells.filter(c => c.id !== cell.id) })}
                className="cursor-pointer border-0 bg-transparent text-fg-4 hover:text-fg"
              >
                ×
              </button>
            </div>
            <textarea
              value={cell.source}
              onChange={e => patch(cell.id, { source: e.target.value })}
              rows={cell.kind === 'markdown' ? 2 : 4}
              spellCheck={false}
              placeholder={cell.kind === 'ai'
                ? L('Pregunta para la IA…', 'Question for the AI…')
                : cell.kind === 'code'
                  ? 'console.log("hi")  // or Python: print("hi")'
                  : '# Markdown'}
              className={areaCls}
            />
            {cell.output && (
              <pre className="m-0 mt-1.5 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-line px-3 py-2 font-mono text-[11.5px] leading-relaxed text-fg-2">
                {cell.output}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function QualityView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [url, setUrl] = useState('https://')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const [locale, setLocale] = useState('')
  const [lang, setLang] = useState('es')
  const [localeName, setLocaleName] = useState('es.json')

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.ok) setOutput(res.text ?? '')
    else toast('error', res.error ?? 'Error')
    return res
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[330px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Calidad web', 'Web quality')}</h3>
          <input value={url} onChange={e => setUrl(e.target.value)} spellCheck={false} className={cx(inputCls, 'w-full font-mono')} />
          <div className="flex gap-1.5 pt-1.5">
            <Button variant="primary" disabled={busy} onClick={() => void run(() => window.abyss.studio.webQuality(url))}>
              {busy ? <Spinner size={13} /> : null} Lighthouse + a11y/SEO
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => window.abyss.studio.bundle(workspace))}>
              {L('Tamaño bundle', 'Bundle size')}
            </Button>
          </div>
          <p className="m-0 pt-1 text-[11px] text-fg-4">
            {L('Lighthouse se usa vía CLI si está disponible (no va incluido: es pesado).',
              'Lighthouse runs via CLI when available (not bundled — it is heavy).')}
          </p>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Ayudante i18n', 'i18n helper')}</h3>
          <Button
            variant="secondary"
            onClick={async () => setLocale(await window.abyss.studio.extractStrings(workspace))}
          >
            {L('Extraer textos de la UI', 'Extract UI strings')}
          </Button>
          <textarea
            value={locale}
            onChange={e => setLocale(e.target.value)}
            rows={7}
            spellCheck={false}
            placeholder={'{\n  "string_1": "Hello"\n}'}
            className={cx(areaCls, 'mt-1.5')}
          />
          <div className="flex gap-1.5 pt-1.5">
            <input value={lang} onChange={e => setLang(e.target.value)} className={cx(inputCls, 'w-16')} aria-label={L('Idioma destino', 'Target language')} />
            <Button
              variant="primary"
              disabled={busy || !locale.trim()}
              onClick={async () => {
                const res = await run(() => window.abyss.studio.translateLocale(locale, lang))
                if (res.ok && res.text) setLocale(res.text)
              }}
            >
              {L('Traducir con IA', 'Translate with AI')}
            </Button>
          </div>
          <div className="flex gap-1.5 pt-1.5">
            <input value={localeName} onChange={e => setLocaleName(e.target.value)} className={cx(inputCls, 'flex-1 font-mono')} aria-label={L('Archivo locale', 'Locale file')} />
            <Button
              variant="secondary"
              disabled={!locale.trim()}
              onClick={async () => {
                const res = await window.abyss.studio.writeLocale(workspace, localeName, locale)
                toast(res.ok ? 'ok' : 'error', res.ok ? `Saved: ${res.path}` : res.error ?? 'Error')
              }}
            >
              {L('Guardar', 'Save')}
            </Button>
          </div>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
        {busy ? '…' : output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}

function OpsView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const [output, setOutput] = useState('')
  const [logFile, setLogFile] = useState('app.log')
  const [logFilter, setLogFilter] = useState('')
  const [doctor, setDoctor] = useState<{ name: string; version: string; hint: string }[]>([])
  const [mock, setMock] = useState<{ running: boolean; url: string; requests: MockRequest[] }>({ running: false, url: '', requests: [] })
  const [route, setRoute] = useState({ method: 'GET', path: '/api/hello', status: '200', body: '{"hello":"world"}' })
  const [replayTarget, setReplayTarget] = useState('http://localhost:3000')
  const [load, setLoad] = useState({ url: 'http://localhost:3000', concurrency: '5', seconds: '5' })
  const [busy, setBusy] = useState(false)

  const refreshMock = useCallback(async () => setMock(await window.abyss.studio.mockState()), [])
  useEffect(() => { void refreshMock() }, [refreshMock])

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.ok) setOutput(res.text ?? '')
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[350px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Visor de logs', 'Log viewer')}</h3>
          <div className="flex gap-1.5">
            <input value={logFile} onChange={e => setLogFile(e.target.value)} className={cx(inputCls, 'flex-1 font-mono')} aria-label={L('Archivo de log', 'Log file')} />
            <input value={logFilter} onChange={e => setLogFilter(e.target.value)} placeholder={L('filtrar…', 'filter…')} className={cx(inputCls, 'w-24')} />
          </div>
          <div className="flex gap-1.5 pt-1.5">
            <Button variant="secondary" onClick={() => void run(() => window.abyss.studio.tailLog(workspace, logFile, logFilter))}>
              {L('Ver últimas líneas', 'Tail')}
            </Button>
            <Button variant="ghost" disabled={!output} onClick={() => void run(() => window.abyss.studio.explainError(output))}>
              {L('Explicar este error', 'Explain this error')}
            </Button>
          </div>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Doctor de entorno', 'Environment doctor')}</h3>
          <Button variant="secondary" onClick={async () => setDoctor(await window.abyss.studio.envDoctor())}>
            {L('Detectar SDKs y runtimes', 'Detect SDKs & runtimes')}
          </Button>
          {doctor.map(tool => (
            <p key={tool.name} className="m-0 flex justify-between gap-2 border-b border-line/50 py-1 text-[11.5px]">
              <span className="text-fg-2">{tool.name}</span>
              <span className={tool.version ? 'truncate font-mono text-fg-3' : 'text-fg-4'}>
                {tool.version || `${L('no instalado', 'not installed')} · ${tool.hint}`}
              </span>
            </p>
          ))}
        </section>
        <section>
          <div className="flex items-center gap-2 pb-1.5">
            <h3 className="m-0 flex-1 text-[12.5px] font-semibold text-fg">{L('Mock API + webhooks', 'Mock API + webhooks')}</h3>
            <Toggle
              checked={settings?.mockServerEnabled ?? false}
              label={L('Servidor mock', 'Mock server')}
              onChange={async value => {
                await updateSettings({ mockServerEnabled: value })
                if (value) {
                  await window.abyss.studio.mockStart([{
                    method: route.method, path: route.path,
                    status: Number(route.status) || 200, body: route.body,
                  }])
                  setTimeout(() => void refreshMock(), 300)
                } else {
                  setMock(await window.abyss.studio.mockStop())
                }
              }}
            />
          </div>
          <div className="flex gap-1.5">
            <input value={route.method} onChange={e => setRoute({ ...route, method: e.target.value })} className={cx(inputCls, 'w-20 font-mono')} aria-label="Method" />
            <input value={route.path} onChange={e => setRoute({ ...route, path: e.target.value })} className={cx(inputCls, 'flex-1 font-mono')} aria-label="Path" />
            <input value={route.status} onChange={e => setRoute({ ...route, status: e.target.value })} className={cx(inputCls, 'w-16')} aria-label="Status" />
          </div>
          <textarea value={route.body} onChange={e => setRoute({ ...route, body: e.target.value })} rows={2} spellCheck={false} className={cx(areaCls, 'mt-1.5')} aria-label="Response body" />
          {mock.running && <p className="m-0 pt-1 font-mono text-[11px] text-accent-light">{mock.url}{route.path}</p>}
          <div className="flex gap-1.5 pt-1.5">
            <input value={replayTarget} onChange={e => setReplayTarget(e.target.value)} className={cx(inputCls, 'flex-1 font-mono')} aria-label={L('Destino replay', 'Replay target')} />
            <Button variant="ghost" onClick={() => void refreshMock()}>{L('Actualizar', 'Refresh')}</Button>
          </div>
          {mock.requests.slice(0, 8).map((request, i) => (
            <div key={i} className="flex items-center gap-2 border-b border-line/50 py-1">
              <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-fg-3">
                {request.method} {request.path} {request.body.slice(0, 40)}
              </span>
              <Button variant="ghost" onClick={() => void run(() => window.abyss.studio.mockReplay(request, replayTarget))}>
                Replay
              </Button>
            </div>
          ))}
        </section>
        <section>
          <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Prueba de carga (tus sitios)', 'Load test (your sites)')}</h3>
          <input value={load.url} onChange={e => setLoad({ ...load, url: e.target.value })} className={cx(inputCls, 'w-full font-mono')} aria-label="URL" />
          <div className="flex gap-1.5 pt-1.5">
            <input value={load.concurrency} onChange={e => setLoad({ ...load, concurrency: e.target.value })} className={cx(inputCls, 'w-20')} aria-label={L('Concurrencia (máx 50)', 'Concurrency (max 50)')} />
            <input value={load.seconds} onChange={e => setLoad({ ...load, seconds: e.target.value })} className={cx(inputCls, 'w-20')} aria-label={L('Segundos (máx 30)', 'Seconds (max 30)')} />
            <Button
              variant="primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                const res = await window.abyss.studio.loadTest(load.url, Number(load.concurrency), Number(load.seconds))
                setBusy(false)
                if (res.ok && res.result) {
                  const r = res.result
                  const max = Math.max(1, ...r.buckets)
                  setOutput([
                    `${r.total} requests · ${r.ok} ok · ${r.failed} failed`,
                    `avg ${r.avgMs} ms · p95 ${r.p95Ms} ms`,
                    '',
                    ...r.buckets.map((count, i) => `${String(i).padStart(2, '0')}s ${'█'.repeat(Math.round((count / max) * 40))} ${count}`),
                  ].join('\n'))
                } else toast('error', res.error ?? 'Error')
              }}
            >
              {busy ? <Spinner size={13} /> : null} {L('Ejecutar', 'Run')}
            </Button>
          </div>
          <p className="m-0 pt-1 text-[11px] text-fg-4">{L('Límites: 50 concurrentes, 30 s. Solo sitios tuyos.', 'Caps: 50 concurrent, 30 s. Your own sites only.')}</p>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
        {output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}

function ReleaseView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [notes, setNotes] = useState('')
  const [tag, setTag] = useState('v1.0.0')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.ok) setOutput(res.text ?? L('Hecho.', 'Done.'))
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[330px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Versión', 'Version')}</h3>
          <div className="flex gap-1.5">
            {(['patch', 'minor', 'major'] as const).map(part => (
              <Button
                key={part}
                variant="secondary"
                onClick={async () => {
                  const res = await window.abyss.studio.bumpVersion(workspace, part)
                  toast(res.ok ? 'ok' : 'error', res.ok ? `version → ${res.version}` : res.error ?? 'Error')
                  if (res.ok) setTag(`v${res.version}`)
                }}
              >
                {part}
              </Button>
            ))}
          </div>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Release de GitHub', 'GitHub release')}</h3>
          <Button variant="secondary" onClick={async () => setNotes(await window.abyss.studio.releaseNotes(workspace))}>
            {L('Cargar commits recientes', 'Load recent commits')}
          </Button>
          <textarea value={notes} onChange={e => setNotes(e.target.value)} rows={6} className={cx(areaCls, 'mt-1.5')} aria-label={L('Notas', 'Notes')} />
          <div className="flex gap-1.5 pt-1.5">
            <input value={tag} onChange={e => setTag(e.target.value)} className={cx(inputCls, 'w-28 font-mono')} aria-label="Tag" />
            <ConfirmButton
              label={L('Crear release', 'Create release')}
              confirmLabel={L('¿Seguro?', 'Sure?')}
              onConfirm={() => void run(() => window.abyss.studio.githubRelease(workspace, tag, notes))}
            >
              <span className="px-1 text-[12px] font-medium">{L('Crear release', 'Create release')}</span>
            </ConfirmButton>
          </div>
        </section>
        <section>
          <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Publicar paquete', 'Publish package')}</h3>
          <p className="m-0 pb-1.5 text-[11px] text-fg-4">
            {L('Acciones explícitas con confirmación; usa tus credenciales de cada registro.',
              'Explicit actions with confirmation; uses your registry credentials.')}
          </p>
          <div className="flex gap-1.5">
            {(['npm', 'pypi', 'crates'] as const).map(registry => (
              <ConfirmButton
                key={registry}
                label={`${L('Publicar en', 'Publish to')} ${registry}`}
                confirmLabel={L('¿Seguro?', 'Sure?')}
                onConfirm={() => void run(() => window.abyss.studio.publish(workspace, registry))}
              >
                <span className="px-1 text-[12px] font-medium">{registry}</span>
              </ConfirmButton>
            ))}
          </div>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
        {busy ? '…' : output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}
