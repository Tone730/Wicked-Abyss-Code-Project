import { useCallback, useEffect, useRef, useState } from 'react'
import type { CodebaseHit, CodebaseStatus, DevScript, DevServerState } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Refresh, Search, Stop } from './icons'
import { Button, Spinner, Toggle, cx } from './ui'

/** Dev panel: codebase semantic index + dev server manager + preview console. */
export function DevPanel() {
  const es = useLanguage() === 'es'
  const L = (spanish: string, english: string) => (es ? spanish : english)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const seedComposer = useApp(s => s.seedComposer)
  const browserOpen = useApp(s => s.browserOpen)
  const toggleBrowser = useApp(s => s.toggleBrowser)

  const [status, setStatus] = useState<CodebaseStatus | null>(null)
  const [indexing, setIndexing] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<CodebaseHit[]>([])
  const [searching, setSearching] = useState(false)
  const [scripts, setScripts] = useState<DevScript[]>([])
  const [server, setServer] = useState<DevServerState | null>(null)
  const [consoleText, setConsoleText] = useState('')
  const logBox = useRef<HTMLPreElement>(null)

  const refresh = useCallback(async () => {
    const [nextStatus, nextScripts, nextServer] = await Promise.all([
      window.abyss.codebase.status(workspace),
      window.abyss.dev.scripts(workspace),
      window.abyss.dev.state(),
    ])
    setStatus(nextStatus)
    setScripts(nextScripts)
    setServer(nextServer)
  }, [workspace])

  useEffect(() => { void refresh() }, [refresh])
  useEffect(() => window.abyss.dev.onState(setServer), [])
  useEffect(() => {
    const box = logBox.current
    if (box) box.scrollTop = box.scrollHeight
  }, [server?.logs.length])

  const index = async () => {
    setIndexing(true)
    const result = await window.abyss.codebase.index(workspace)
    setIndexing(false)
    if (result.ok && result.status) {
      setStatus(result.status)
      toast('ok', L('Código indexado.', 'Codebase indexed.'))
    } else toast('error', result.error ?? 'Error')
  }

  const search = async () => {
    if (!query.trim()) return
    setSearching(true)
    try {
      setHits(await window.abyss.codebase.search(workspace, query.trim()))
    } catch (error) {
      toast('error', error instanceof Error ? error.message : String(error))
    }
    setSearching(false)
    void refresh()
  }

  const start = async (script: string) => {
    const result = await window.abyss.dev.start(workspace, script)
    if (result.ok && result.state) setServer(result.state)
    else toast('error', result.error ?? 'Error')
  }

  const preview = async () => {
    const result = await window.abyss.dev.preview()
    if (result.ok) {
      if (!browserOpen) toggleBrowser()
    } else toast('error', result.error ?? 'Error')
  }

  const readConsole = async () => setConsoleText(await window.abyss.dev.context(false))

  const sendToAgent = async () => {
    const text = await window.abyss.dev.context(false)
    seedComposer(`${L('Revisa el servidor dev y la consola de la vista previa, y arregla los errores:', 'Check the dev server and preview console, and fix the errors:')}\n\n${text}`)
    toast('ok', L('Contexto listo en el chat.', 'Context ready in the composer.'))
  }

  if (!settings) return null
  const inputCls = 'h-8 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

  return (
    <div className="flex h-full min-h-0">
      {/* Codebase index */}
      <div className="flex w-[46%] min-w-0 flex-col border-r border-line">
        <div className="flex items-center gap-2 px-3 py-2">
          <p className="m-0 flex-1 text-[12.5px] font-semibold text-fg">{L('Índice de código', 'Codebase index')}</p>
          <Toggle
            checked={settings.codebaseEnabled}
            label={L('Índice de código', 'Codebase index')}
            onChange={value => void updateSettings({ codebaseEnabled: value })}
          />
        </div>
        <div className="px-3 text-[12px] leading-relaxed text-fg-3">
          {status?.indexed
            ? `${status.files} ${L('archivos', 'files')} · ${status.chunks} chunks · ${status.backend} (${status.model})`
            : L('Sin indexar. Usa Ollama si está en marcha; si no, un embedder local.', 'Not indexed yet. Uses Ollama when running, otherwise a built-in local embedder.')}
        </div>
        <div className="flex items-center gap-2 px-3 py-2">
          <input
            defaultValue={settings.embeddingModel}
            placeholder="nomic-embed-text"
            title={L('Modelo de embeddings (Ollama, o transformers:<id>)', 'Embedding model (Ollama, or transformers:<id>)')}
            spellCheck={false}
            onBlur={e => void updateSettings({ embeddingModel: e.target.value.trim() })}
            className={cx(inputCls, 'font-mono')}
          />
          <Button variant="secondary" disabled={indexing || !settings.codebaseEnabled} onClick={() => void index()}>
            {indexing ? <Spinner size={13} /> : <Refresh size={13} />} {L('Indexar', 'Index')}
          </Button>
        </div>
        <form
          className="flex items-center gap-2 px-3 pb-2"
          onSubmit={e => { e.preventDefault(); void search() }}
        >
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={L('Buscar por significado… o usa @codebase en el chat', 'Search by meaning… or use @codebase in chat')}
            className={inputCls}
          />
          <Button variant="secondary" type="submit" disabled={searching}>
            {searching ? <Spinner size={13} /> : <Search size={13} />}
          </Button>
        </form>
        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
          {hits.map((hit, i) => (
            <div key={`${hit.path}-${hit.startLine}-${i}`} className="mb-2 rounded-lg border border-line bg-[rgba(255,255,255,0.015)] p-2">
              <p className="m-0 font-mono text-[11.5px] text-accent-light">
                {hit.path}:{hit.startLine}-{hit.endLine} <span className="text-fg-4">({hit.score})</span>
              </p>
              <pre className="m-0 mt-1 max-h-24 overflow-hidden whitespace-pre-wrap font-mono text-[11px] leading-snug text-fg-3">{hit.snippet.slice(0, 700)}</pre>
            </div>
          ))}
        </div>
      </div>

      {/* Dev server + preview */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-3 py-2">
          <p className="m-0 flex-1 text-[12.5px] font-semibold text-fg">{L('Servidor dev', 'Dev server')}</p>
          {server?.running && (
            <span className="font-mono text-[11.5px] text-fg-3">{server.url ?? server.command}</span>
          )}
          <Toggle
            checked={settings.devServerEnabled}
            label={L('Servidor dev', 'Dev server')}
            onChange={value => void updateSettings({ devServerEnabled: value })}
          />
        </div>
        {!settings.devServerEnabled ? (
          <p className="m-0 px-3 text-[12.5px] leading-relaxed text-fg-3">
            {L('Desactivado. Al activarlo puedes arrancar los scripts de package.json y ver la vista previa en localhost con su consola.',
              'Off. Turn it on to start package.json scripts and preview localhost with its console.')}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2">
              {scripts.length === 0 && <span className="text-[12.5px] text-fg-4">{L('Sin scripts en package.json.', 'No package.json scripts.')}</span>}
              {scripts.slice(0, 10).map(script => (
                <button
                  key={script.name}
                  type="button"
                  title={script.detail}
                  onClick={() => void start(script.name)}
                  className={cx(
                    'cursor-pointer rounded-lg border px-2 py-1 font-mono text-[11.5px] transition-colors',
                    server?.running && server.script === script.name
                      ? 'border-[rgba(123,63,242,0.6)] bg-accent-soft text-fg'
                      : 'border-line-2 bg-transparent text-fg-2 hover:bg-hover hover:text-fg',
                  )}
                >
                  {script.name}{script.web ? ' ●' : ''}
                </button>
              ))}
              <span className="flex-1" />
              {server?.running && (
                <Button variant="danger" onClick={async () => setServer(await window.abyss.dev.stop())}>
                  <Stop size={12} /> {L('Parar', 'Stop')}
                </Button>
              )}
              <Button variant="secondary" disabled={!server?.url} onClick={() => void preview()}>
                {L('Vista previa', 'Preview')}
              </Button>
              <Button variant="ghost" onClick={() => void readConsole()}>{L('Consola', 'Console')}</Button>
              <Button variant="ghost" onClick={() => void sendToAgent()}>{L('Enviar al agente', 'Send to agent')}</Button>
            </div>
            <pre
              ref={logBox}
              className="m-0 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap px-3 pb-2 font-mono text-[11.5px] leading-relaxed text-fg-3"
            >
              {(server?.logs ?? []).join('\n') || L('Arranca un script para ver sus logs aquí.', 'Start a script to see its logs here.')}
            </pre>
            {consoleText && (
              <pre className="m-0 max-h-[38%] overflow-y-auto whitespace-pre-wrap border-t border-line px-3 py-2 font-mono text-[11.5px] leading-relaxed text-fg-2">
                {consoleText}
              </pre>
            )}
          </>
        )}
      </div>
    </div>
  )
}
