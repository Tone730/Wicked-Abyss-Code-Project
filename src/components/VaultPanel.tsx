import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

export function VaultPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const chatId = useApp(s => s.chat?.id)
  const seedComposer = useApp(s => s.seedComposer)
  const [vaults, setVaults] = useState<string[]>([])
  const [current, setCurrent] = useState('')
  const [out, setOut] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ file: string; title: string; snippet: string }[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [kind, setKind] = useState('clip')
  const [importDir, setImportDir] = useState('')
  const [importKind, setImportKind] = useState('markdown')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const res = await window.abyss.vault.detect()
    setVaults(res.vaults)
    setCurrent(res.current)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    try { setOut(await fn()) } catch (error) {
      setOut(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
    setBusy(false)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        <h3 className="m-0 text-[12.5px] font-semibold text-fg">Obsidian Vault</h3>
        <p className="m-0 break-all font-mono text-[11px] leading-relaxed text-fg-3">{current}</p>
        {vaults.map(vault => (
          <button key={vault} type="button"
            onClick={async () => {
              await updateSettings({ obsidianVaultPath: vault })
              void refresh()
            }}
            className={cx('cursor-pointer truncate rounded-lg border px-2.5 py-1.5 text-left font-mono text-[11px]',
              vault === current ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-transparent text-fg-3 hover:bg-hover')}
            title={vault}>
            {vault}
          </button>
        ))}
        <input
          defaultValue={settings?.obsidianVaultPath ?? ''}
          onBlur={async e => {
            await updateSettings({ obsidianVaultPath: e.target.value.trim() })
            void refresh()
          }}
          placeholder={L('Ruta manual del vault', 'Manual vault path')}
          className={inputCls}
        />
        <div className="flex flex-wrap gap-1.5">
          <Button variant="primary" disabled={busy} onClick={() => void run(async () => {
            const root = await window.abyss.vault.ensure()
            void refresh()
            return `${L('Vault listo', 'Vault ready')}: ${root}`
          })}>{busy ? <Spinner size={13} /> : null} {L('Crear/reparar', 'Create/repair')}</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.vault.health())}>
            {L('Salud', 'Health check')}
          </Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.vault.digest())}>
            {L('Resumen semanal', 'Weekly digest')}
          </Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.vault.backup())}>
            {L('Respaldo', 'Backup snapshot')}
          </Button>
          <Button variant="secondary" disabled={!chatId} onClick={() => void run(() =>
            window.abyss.vault.ingestChat(chatId ?? ''))}>
            {L('Guardar este chat', 'Save this chat')}
          </Button>
          <Button variant="secondary" onClick={() => void run(async () => {
            const rows = await window.abyss.vault.templates() as { name: string; file: string }[]
            return rows.map(r => `${r.name} — ${r.file}`).join('\n')
          })}>{L('Plantillas', 'Templates')}</Button>
        </div>
        <p className="m-0 text-[11px] leading-relaxed text-fg-4">
          {L('Funciona con o sin Obsidian abierto: Markdown directo, sin bloqueo. Sync opcional: Git/Syncthing/Obsidian Sync.',
             'Works with or without Obsidian running: direct Markdown, no lock-in. Optional sync: Git/Syncthing/Obsidian Sync.')}
        </p>
        {out && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{out}</pre>}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        <div className="flex gap-1.5">
          <input value={query} onChange={e => setQuery(e.target.value)}
            placeholder={L('Pregunta a tu vault (RAG)…', 'Ask your vault (RAG)…')}
            className={cx(inputCls, 'flex-1')} />
          <Button variant="primary" disabled={!query.trim()} onClick={async () =>
            setResults(await window.abyss.vault.search(query) as typeof results)}>
            {L('Buscar', 'Search')}
          </Button>
          <Button variant="secondary" disabled={!results.length} onClick={() => seedComposer(
            `${L('Responde usando estas notas del vault, citando [[enlaces]]', 'Answer using these vault notes, citing [[links]]')}:\n${results.map(r => `[[${r.title}]] ${r.snippet}`).join('\n')}\n\n${L('Pregunta', 'Question')}: ${query}`,
          )}>{L('Responder con agente', 'Answer with agent')}</Button>
        </div>
        {results.map(result => (
          <div key={result.file} className="rounded-xl border border-line p-3">
            <p className="m-0 text-[12.5px] font-semibold text-fg">[[{result.title}]]
              <span className="pl-2 font-mono text-[10.5px] font-normal text-fg-4">{result.file}</span>
            </p>
            <p className="m-0 pt-1 text-[12px] leading-relaxed text-fg-2">{result.snippet}</p>
          </div>
        ))}
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
            {L('Ingesta universal (todo al vault)', 'Universal ingestion (everything into the vault)')}
          </h3>
          <div className="flex gap-1.5">
            <select value={kind} onChange={e => setKind(e.target.value)}
              className={cx(inputCls, 'cursor-pointer')} aria-label={L('Tipo', 'Kind')}>
              {['clip', 'research', 'report', 'snippet', 'project', 'daily'].map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <input value={title} onChange={e => setTitle(e.target.value)}
              placeholder={L('Título', 'Title')} className={cx(inputCls, 'flex-1')} />
          </div>
          <textarea value={body} onChange={e => setBody(e.target.value)} rows={4}
            placeholder={L('Contenido (investigación, clip web, snippet, reporte…)…',
              'Content (research, web clip, snippet, report…)…')}
            className={cx(areaCls, 'mt-1.5')} />
          <div className="flex gap-1.5 pt-2">
            <Button variant="primary" disabled={!title.trim() || !body.trim()} onClick={() => void run(() =>
              window.abyss.vault.ingest(kind, title.trim(), body))}>
              {L('Guardar en vault', 'Save to vault')}
            </Button>
            <Button variant="secondary" disabled={!body.trim()} onClick={() => void run(() =>
              window.abyss.vault.daily(body.trim()))}>
              {L('Nota diaria', 'Daily note')}
            </Button>
            <Button variant="secondary" onClick={() => seedComposer(L(
              'Construye algo parecido a mis builds anteriores: busca en el vault (vault_search) y reutiliza plantillas/snippets.',
              'Build like before: search the vault (vault_search) for similar past builds and reuse templates/snippets.',
            ))}>{L('Construir como antes', 'Build like before')}</Button>
          </div>
        </section>
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
            {L('Importar (Notion/Evernote/Keep/Markdown)', 'Import (Notion/Evernote/Keep/Markdown)')}
          </h3>
          <div className="flex gap-1.5">
            <input value={importDir} onChange={e => setImportDir(e.target.value)}
              placeholder={L('Carpeta exportada', 'Exported folder')} className={cx(inputCls, 'flex-1')} />
            <select value={importKind} onChange={e => setImportKind(e.target.value)}
              className={cx(inputCls, 'cursor-pointer')} aria-label={L('Origen', 'Source')}>
              {['markdown', 'notion', 'evernote', 'onenote', 'keep'].map(name => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <Button variant="secondary" disabled={!importDir.trim()} onClick={() => void run(() =>
              window.abyss.vault.importFolder(importDir.trim(), importKind))}>
              {L('Importar', 'Import')}
            </Button>
          </div>
          <div className="flex gap-1.5 pt-2">
            <input value={query} onChange={e => setQuery(e.target.value)}
              placeholder="tag:abysscode · folder:Chats" className={cx(inputCls, 'flex-1 font-mono')} />
            <Button variant="secondary" onClick={() => void run(() =>
              window.abyss.vault.dataview(query))}>
              Dataview
            </Button>
          </div>
        </section>
      </div>
    </div>
  )
}
