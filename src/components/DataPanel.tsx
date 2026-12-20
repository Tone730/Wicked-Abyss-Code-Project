import { useCallback, useEffect, useMemo, useState } from 'react'
import type {
  ApiClientState, ApiRequestDef, ApiResponse, DbConnectionInfo, DbKind,
  DbQueryResult, DbTable, EnvEntry,
} from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Eye, Refresh, Trash } from './icons'
import { Button, ConfirmButton, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 font-mono text-[12px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type SubTab = 'db' | 'api' | 'utils' | 'env'

/** Data panel: database manager, API client, offline dev utilities, .env manager. */
export function DataPanel() {
  const es = useLanguage() === 'es'
  const L = (spanish: string, english: string) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('db')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'db', label: L('Bases de datos', 'Databases') },
    { id: 'api', label: 'API client' },
    { id: 'utils', label: L('Utilidades', 'Utilities') },
    { id: 'env', label: '.env' },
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
        {tab === 'db' && <DbView L={L} />}
        {tab === 'api' && <ApiView L={L} />}
        {tab === 'utils' && <UtilsView L={L} />}
        {tab === 'env' && <EnvView L={L} />}
      </div>
    </div>
  )
}

type L = (spanish: string, english: string) => string

// ── Databases ────────────────────────────────────────────────────────────────

function DbView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const [list, setList] = useState<DbConnectionInfo[]>([])
  const [selected, setSelected] = useState<string>('')
  const [tables, setTables] = useState<DbTable[]>([])
  const [query, setQuery] = useState('SELECT 1')
  const [result, setResult] = useState<DbQueryResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [kind, setKind] = useState<DbKind>('sqlite')
  const [target, setTarget] = useState('')

  const refresh = useCallback(async () => {
    const next = await window.abyss.data.dbList()
    setList(next)
    setSelected(prev => prev || next[0]?.id || '')
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const loadSchema = useCallback(async (id: string) => {
    if (!id) return
    const res = await window.abyss.data.dbSchema(workspace, id)
    if (res.ok && res.tables) setTables(res.tables)
    else toast('error', res.error ?? 'Error')
  }, [workspace, toast])

  useEffect(() => { if (selected) void loadSchema(selected) }, [selected, loadSchema])

  const add = async () => {
    const res = await window.abyss.data.dbAdd(name, kind, target)
    if (res.ok && res.list) {
      setList(res.list)
      setSelected(res.list.at(-1)?.id ?? '')
      setName('')
      setTarget('')
    } else toast('error', res.error ?? 'Error')
  }

  const run = async () => {
    if (!selected) return
    setBusy(true)
    const res = await window.abyss.data.dbQuery(workspace, selected, query)
    setBusy(false)
    if (res.ok && res.result) setResult(res.result)
    else toast('error', res.error ?? 'Error')
  }

  const conn = list.find(c => c.id === selected)
  const placeholders: Record<DbKind, string> = {
    sqlite: './app.db',
    postgres: 'postgres://user:pass@localhost:5432/db',
    mysql: 'mysql://user:pass@localhost:3306/db',
    redis: 'redis://:pass@localhost:6379/0',
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col border-r border-line">
        <div className="flex items-center gap-2 px-3 py-1">
          <p className="m-0 flex-1 text-[12px] text-fg-3">
            {L('Escritura en bases de datos (global)', 'Database writes (global)')}
          </p>
          <Toggle
            checked={settings?.dbWritesEnabled ?? false}
            label={L('Escritura en bases de datos', 'Database writes')}
            onChange={value => void updateSettings({ dbWritesEnabled: value })}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2">
          {list.map(entry => (
            <div
              key={entry.id}
              role="button"
              tabIndex={0}
              onClick={() => setSelected(entry.id)}
              onKeyDown={e => { if (e.key === 'Enter') setSelected(entry.id) }}
              className={cx(
                'mb-1 cursor-pointer rounded-lg px-2.5 py-2',
                entry.id === selected ? 'bg-accent-soft' : 'hover:bg-hover',
              )}
            >
              <p className="m-0 flex items-center gap-2 text-[12.5px] font-medium text-fg">
                <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                <span className="rounded bg-[rgba(255,255,255,0.06)] px-1 font-mono text-[10.5px] text-fg-3">{entry.kind}</span>
                <ConfirmButton
                  label={L('Eliminar conexión', 'Delete connection')}
                  confirmLabel={L('¿Seguro?', 'Sure?')}
                  onConfirm={async () => { setList(await window.abyss.data.dbRemove(entry.id)); setSelected('') }}
                >
                  <Trash size={13} />
                </ConfirmButton>
              </p>
              <p className="m-0 truncate font-mono text-[11px] text-fg-4">{entry.detail}</p>
              <label className="mt-1 flex items-center gap-2 text-[11.5px] text-fg-3" onClick={e => e.stopPropagation()}>
                <Toggle
                  checked={entry.writeEnabled}
                  label={L('Permitir escritura', 'Allow writes')}
                  onChange={async value => setList(await window.abyss.data.dbSetWrite(entry.id, value))}
                />
                {L('Permitir escritura', 'Allow writes')}
              </label>
            </div>
          ))}
          {list.length === 0 && (
            <p className="m-0 px-2 py-3 text-[12.5px] leading-relaxed text-fg-4">
              {L('Sin conexiones. SQLite es integrado; Postgres/MySQL usan driver puro JS si está instalado o su CLI; Redis es nativo.',
                'No connections yet. SQLite is built in; Postgres/MySQL use a pure-JS driver when installed or their CLI; Redis is native.')}
            </p>
          )}
          {conn && tables.length > 0 && (
            <div className="px-2 pb-3">
              <p className="m-0 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
                {L('Esquema', 'Schema')} · {conn.name}
              </p>
              {tables.map(table => (
                <div key={table.name} className="mb-1.5">
                  <p className="m-0 font-mono text-[11.5px] text-accent-light">{table.name} <span className="text-fg-4">({table.kind})</span></p>
                  <p className="m-0 pl-2 font-mono text-[11px] leading-snug text-fg-3">{table.columns.join(', ')}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1.5 border-t border-line p-2.5">
          <div className="flex gap-1.5">
            <input value={name} onChange={e => setName(e.target.value)} placeholder={L('Nombre', 'Name')} className={cx(inputCls, 'flex-1')} />
            <select
              value={kind}
              onChange={e => setKind(e.target.value as DbKind)}
              className={cx(inputCls, 'cursor-pointer')}
              aria-label={L('Tipo', 'Kind')}
            >
              <option value="sqlite">SQLite</option>
              <option value="postgres">Postgres</option>
              <option value="mysql">MySQL</option>
              <option value="redis">Redis</option>
            </select>
          </div>
          <input
            value={target}
            onChange={e => setTarget(e.target.value)}
            placeholder={placeholders[kind]}
            spellCheck={false}
            className={cx(inputCls, 'font-mono')}
          />
          <Button variant="secondary" disabled={!name.trim() || !target.trim()} onClick={() => void add()}>
            {L('Añadir conexión (cifrada)', 'Add connection (encrypted)')}
          </Button>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-3">
        <textarea
          value={query}
          onChange={e => setQuery(e.target.value)}
          rows={4}
          spellCheck={false}
          placeholder={conn?.kind === 'redis' ? 'GET mykey' : 'SELECT * FROM users LIMIT 20'}
          className={areaCls}
        />
        <div className="flex items-center gap-2 py-2">
          <Button variant="primary" disabled={busy || !selected} onClick={() => void run()}>
            {busy ? <Spinner size={13} /> : null} {L('Ejecutar', 'Run')}
          </Button>
          <Button variant="ghost" disabled={!selected} onClick={() => void loadSchema(selected)}>
            <Refresh size={13} /> {L('Esquema', 'Schema')}
          </Button>
          {result && <span className="text-[12px] text-fg-3">{result.message} · {result.rowCount} {L('filas', 'rows')}</span>}
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-line">
          {result && result.columns.length > 0 ? (
            <table className="w-full border-collapse text-left font-mono text-[11.5px]">
              <thead>
                <tr>{result.columns.map(col => (
                  <th key={col} className="sticky top-0 border-b border-line bg-panel px-2 py-1.5 font-semibold text-fg-2">{col}</th>
                ))}</tr>
              </thead>
              <tbody>
                {result.rows.map((row, i) => (
                  <tr key={i} className="border-b border-line/50">
                    {result.columns.map(col => (
                      <td key={col} className="max-w-[320px] truncate px-2 py-1 text-fg-3">{row[col] ?? 'NULL'}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="m-0 px-3 py-4 text-[12.5px] text-fg-4">
              {L('Solo lectura por defecto. La escritura necesita los dos interruptores.',
                'Read-only by default. Writes need both toggles on.')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ── API client ───────────────────────────────────────────────────────────────

const blankRequest = (): ApiRequestDef => ({
  id: Math.random().toString(36).slice(2), name: 'Request', method: 'GET', url: 'https://',
  headers: '', body: '', auth: 'none', authValue: '', authHeader: 'x-api-key',
})

function ApiView({ L }: { L: L }) {
  const toast = useApp(s => s.toast)
  const [state, setState] = useState<ApiClientState>({ collections: [], env: [] })
  const [request, setRequest] = useState<ApiRequestDef>(blankRequest())
  const [response, setResponse] = useState<ApiResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [envText, setEnvText] = useState('')

  useEffect(() => {
    void window.abyss.data.apiState().then(next => {
      setState(next)
      setEnvText(next.env.map(e => `${e.name}=${e.value}`).join('\n'))
    })
  }, [])

  const save = async (next: ApiClientState) => setState(await window.abyss.data.apiSave(next))

  const saveRequest = async () => {
    const collections = state.collections.length
      ? state.collections.map((c, i) => i === 0
        ? { ...c, requests: [...c.requests.filter(r => r.id !== request.id), request] }
        : c)
      : [{ id: 'default', name: 'Default', requests: [request] }]
    await save({ ...state, collections })
    toast('ok', L('Petición guardada.', 'Request saved.'))
  }

  const saveEnv = async () => {
    const env = envText.split(/\r?\n/).map(line => {
      const at = line.indexOf('=')
      return at > 0 ? { name: line.slice(0, at).trim(), value: line.slice(at + 1) } : null
    }).filter((e): e is { name: string; value: string } => Boolean(e?.name))
    const next = await window.abyss.data.apiSave({ ...state, env })
    setState(next)
    setEnvText(next.env.map(e => `${e.name}=${e.value}`).join('\n'))
    toast('ok', L('Variables guardadas (cifradas).', 'Variables saved (encrypted).'))
  }

  const run = async () => {
    setBusy(true)
    const res = await window.abyss.data.apiRun(request)
    setBusy(false)
    if (res.ok && res.response) setResponse(res.response)
    else toast('error', res.error ?? 'Error')
  }

  const patch = (part: Partial<ApiRequestDef>) => setRequest(prev => ({ ...prev, ...part }))

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[240px] shrink-0 flex-col border-r border-line">
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          <p className="m-0 px-1 pb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
            {L('Colecciones', 'Collections')}
          </p>
          {state.collections.flatMap(c => c.requests.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRequest(r)}
              className={cx(
                'mb-0.5 flex w-full cursor-pointer items-center gap-2 rounded-lg border-0 px-2 py-1.5 text-left text-[12.5px]',
                r.id === request.id ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-2 hover:bg-hover',
              )}
            >
              <span className="font-mono text-[10.5px] font-semibold text-accent-light">{r.method}</span>
              <span className="min-w-0 flex-1 truncate">{r.name}</span>
            </button>
          )))}
          {state.collections.length === 0 && (
            <p className="m-0 px-1 text-[12px] text-fg-4">{L('Guarda una petición para crear la colección.', 'Save a request to create a collection.')}</p>
          )}
        </div>
        <div className="border-t border-line p-2.5">
          <p className="m-0 pb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
            {L('Variables {{VAR}}', 'Variables {{VAR}}')}
          </p>
          <textarea
            value={envText}
            onChange={e => setEnvText(e.target.value)}
            rows={3}
            spellCheck={false}
            placeholder={'BASE=https://api.example.com\nTOKEN=••••••••'}
            className={areaCls}
          />
          <Button variant="secondary" className="mt-1.5 w-full" onClick={() => void saveEnv()}>
            {L('Guardar variables', 'Save variables')}
          </Button>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        <div className="flex gap-1.5">
          <input value={request.name} onChange={e => patch({ name: e.target.value })} className={cx(inputCls, 'w-36')} aria-label={L('Nombre', 'Name')} />
          <select value={request.method} onChange={e => patch({ method: e.target.value })} className={cx(inputCls, 'cursor-pointer font-mono')} aria-label={L('Método', 'Method')}>
            {['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'].map(m => <option key={m}>{m}</option>)}
          </select>
          <input
            value={request.url}
            onChange={e => patch({ url: e.target.value })}
            placeholder="https://api.example.com/v1/users"
            spellCheck={false}
            className={cx(inputCls, 'flex-1 font-mono')}
          />
          <Button variant="primary" disabled={busy} onClick={() => void run()}>
            {busy ? <Spinner size={13} /> : null} {L('Enviar', 'Send')}
          </Button>
          <Button variant="secondary" onClick={() => void saveRequest()}>{L('Guardar', 'Save')}</Button>
        </div>
        <div className="flex gap-1.5">
          <select value={request.auth} onChange={e => patch({ auth: e.target.value as ApiRequestDef['auth'] })} className={cx(inputCls, 'cursor-pointer')} aria-label="Auth">
            <option value="none">{L('Sin auth', 'No auth')}</option>
            <option value="bearer">Bearer</option>
            <option value="basic">Basic</option>
            <option value="api-key">API key</option>
          </select>
          {request.auth === 'api-key' && (
            <input value={request.authHeader} onChange={e => patch({ authHeader: e.target.value })} className={cx(inputCls, 'w-32 font-mono')} aria-label="Header" />
          )}
          {request.auth !== 'none' && (
            <input
              value={request.authValue}
              onChange={e => patch({ authValue: e.target.value })}
              placeholder={request.auth === 'basic' ? 'user:pass' : '{{TOKEN}}'}
              spellCheck={false}
              className={cx(inputCls, 'flex-1 font-mono')}
            />
          )}
        </div>
        <div className="grid min-h-[110px] grid-cols-2 gap-2">
          <textarea
            value={request.headers}
            onChange={e => patch({ headers: e.target.value })}
            placeholder={'Content-Type: application/json\nAccept: application/json'}
            spellCheck={false}
            className={areaCls}
            aria-label="Headers"
          />
          <textarea
            value={request.body}
            onChange={e => patch({ body: e.target.value })}
            placeholder={'{\n  "hello": "world"\n}'}
            spellCheck={false}
            className={areaCls}
            aria-label="Body"
          />
        </div>
        {response && (
          <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-line">
            <p className="m-0 border-b border-line px-3 py-1.5 font-mono text-[12px] text-fg-2">
              HTTP {response.status} {response.statusText} · {response.ms} ms
            </p>
            <pre className="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-3 py-2 font-mono text-[11.5px] leading-relaxed text-fg-3">
              {response.body}
            </pre>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Offline utilities ────────────────────────────────────────────────────────

function cronNext(expr: string, count = 5): string[] {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) return ['Use 5 fields: minute hour day month weekday']
  const match = (field: string, value: number, min: number, max: number): boolean => {
    return field.split(',').some(part => {
      const [range, stepRaw] = part.split('/')
      const step = stepRaw ? Number(stepRaw) : 1
      if (!step || step < 1) return false
      let lo = min
      let hi = max
      if (range !== '*') {
        const [a, b] = range!.split('-').map(Number)
        lo = a!
        hi = b ?? a!
      }
      return value >= lo && value <= hi && (value - lo) % step === 0
    })
  }
  const out: string[] = []
  const date = new Date()
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() + 1)
  for (let i = 0; i < 60 * 24 * 366 && out.length < count; i++) {
    if (
      match(parts[0]!, date.getMinutes(), 0, 59)
      && match(parts[1]!, date.getHours(), 0, 23)
      && match(parts[2]!, date.getDate(), 1, 31)
      && match(parts[3]!, date.getMonth() + 1, 1, 12)
      && match(parts[4]!, date.getDay(), 0, 6)
    ) out.push(date.toLocaleString())
    date.setMinutes(date.getMinutes() + 1)
  }
  return out.length ? out : ['No run found in the next year']
}

function UtilsView({ L }: { L: L }) {
  const [tool, setTool] = useState<'regex' | 'json' | 'jwt' | 'cron' | 'codec'>('regex')
  const [input, setInput] = useState('')
  const [extra, setExtra] = useState('')
  const [output, setOutput] = useState('')

  const tools = [
    { id: 'regex' as const, label: 'Regex' },
    { id: 'json' as const, label: 'JSON' },
    { id: 'jwt' as const, label: 'JWT' },
    { id: 'cron' as const, label: 'Cron' },
    { id: 'codec' as const, label: L('Hash / codificar', 'Hash / encode') },
  ]

  const run = async () => {
    try {
      if (tool === 'regex') {
        const flags = extra.trim() || 'g'
        const re = new RegExp(input, flags.includes('g') ? flags : `${flags}g`)
        const sample = output || ''
        const matches = [...sample.matchAll(re)]
        setOutput(matches.length
          ? matches.slice(0, 100).map((m, i) => `#${i + 1} "${m[0]}" @${m.index}${m.length > 1 ? ` groups: ${m.slice(1).join(', ')}` : ''}`).join('\n')
          : L('Sin coincidencias. Escribe el texto de prueba en el cuadro de abajo.', 'No matches. Put the test text in the box below.'))
        return
      }
      if (tool === 'json') {
        setOutput(JSON.stringify(JSON.parse(input), null, 2))
        return
      }
      if (tool === 'jwt') {
        const [header, payload] = input.trim().split('.')
        const decode = (part: string) => JSON.stringify(JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))), null, 2)
        setOutput(`Header:\n${decode(header!)}\n\nPayload:\n${decode(payload!)}`)
        return
      }
      if (tool === 'cron') {
        setOutput(cronNext(input).join('\n'))
        return
      }
      const bytes = new TextEncoder().encode(input)
      const digest = async (algo: string) =>
        [...new Uint8Array(await crypto.subtle.digest(algo, bytes))].map(b => b.toString(16).padStart(2, '0')).join('')
      setOutput([
        `SHA-256: ${await digest('SHA-256')}`,
        `SHA-1: ${await digest('SHA-1')}`,
        `Base64: ${btoa(String.fromCharCode(...bytes.slice(0, 4096)))}`,
        `URL: ${encodeURIComponent(input)}`,
        `Hex: ${[...bytes.slice(0, 512)].map(b => b.toString(16).padStart(2, '0')).join(' ')}`,
        `UUID: ${crypto.randomUUID()}`,
        `Now: ${new Date().toISOString()} (${Date.now()})`,
      ].join('\n'))
    } catch (error) {
      setOutput(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const placeholders: Record<typeof tool, string> = {
    regex: '\\b\\w+@\\w+\\.\\w+\\b',
    json: '{"paste": "json here"}',
    jwt: 'eyJhbGciOi…',
    cron: '*/15 9-17 * * 1-5',
    codec: L('Texto para hashear / codificar…', 'Text to hash / encode…'),
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <div className="flex items-center gap-1.5">
        {tools.map(entry => (
          <button
            key={entry.id}
            type="button"
            onClick={() => { setTool(entry.id); setOutput('') }}
            className={cx(
              'cursor-pointer rounded-lg border-0 px-2.5 py-1 text-[12px] font-medium',
              tool === entry.id ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
            )}
          >
            {entry.label}
          </button>
        ))}
        <span className="flex-1" />
        <span className="text-[11.5px] text-fg-4">{L('Todo offline, en tu PC.', 'All offline, on your PC.')}</span>
      </div>
      <div className="flex gap-1.5">
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder={placeholders[tool]}
          spellCheck={false}
          className={cx(inputCls, 'flex-1 font-mono')}
        />
        {tool === 'regex' && (
          <input value={extra} onChange={e => setExtra(e.target.value)} placeholder="gi" className={cx(inputCls, 'w-16 font-mono')} aria-label="Flags" />
        )}
        <Button variant="primary" onClick={() => void run()}>{L('Ejecutar', 'Run')}</Button>
      </div>
      <textarea
        value={output}
        onChange={e => setOutput(e.target.value)}
        placeholder={tool === 'regex'
          ? L('Texto de prueba aquí; el resultado lo reemplaza…', 'Test text here; results replace it…')
          : L('Resultado…', 'Result…')}
        spellCheck={false}
        className={cx(areaCls, 'flex-1')}
      />
      {tool === 'cron' && (
        <div className="flex flex-wrap gap-1.5">
          {[
            ['*/5 * * * *', L('cada 5 min', 'every 5 min')],
            ['0 * * * *', L('cada hora', 'hourly')],
            ['0 9 * * 1-5', L('laborables 9:00', 'weekdays 9:00')],
            ['0 0 * * 0', L('domingos medianoche', 'Sundays midnight')],
            ['30 3 1 * *', L('día 1, 3:30', 'monthly 1st 3:30')],
          ].map(([expr, label]) => (
            <button
              key={expr}
              type="button"
              onClick={() => { setInput(expr!); setOutput(cronNext(expr!).join('\n')) }}
              className="cursor-pointer rounded-lg border border-line-2 bg-transparent px-2 py-1 font-mono text-[11.5px] text-fg-2 hover:bg-hover hover:text-fg"
            >
              {expr} · {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

// ── .env manager ─────────────────────────────────────────────────────────────

function EnvView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [files, setFiles] = useState<string[]>([])
  const [file, setFile] = useState('.env')
  const [entries, setEntries] = useState<EnvEntry[]>([])
  const [revealed, setRevealed] = useState<Record<string, string>>({})
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [newKey, setNewKey] = useState('')
  const [newValue, setNewValue] = useState('')

  const refresh = useCallback(async () => {
    const next = await window.abyss.data.envFiles(workspace)
    setFiles(next)
    const chosen = next.includes(file) ? file : next[0] ?? '.env'
    setFile(chosen)
    setEntries(await window.abyss.data.envRead(workspace, chosen))
    setRevealed({})
  }, [workspace, file])

  useEffect(() => { void refresh() }, [refresh])

  const pick = async (name: string) => {
    setFile(name)
    setEntries(await window.abyss.data.envRead(workspace, name))
    setRevealed({})
  }

  const set = async (key: string, value: string | null) => {
    const res = await window.abyss.data.envSet(workspace, file, key, value)
    if (res.ok && res.entries) {
      setEntries(res.entries)
      setDrafts(d => ({ ...d, [key]: '' }))
      void refresh()
    } else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0 flex-col p-3">
      <div className="flex items-center gap-1.5 pb-2">
        {(files.length ? files : ['.env']).map(name => (
          <button
            key={name}
            type="button"
            onClick={() => void pick(name)}
            className={cx(
              'cursor-pointer rounded-lg border-0 px-2.5 py-1 font-mono text-[12px]',
              name === file ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-3 hover:bg-hover hover:text-fg',
            )}
          >
            {name}
          </button>
        ))}
        <span className="flex-1" />
        <span className="text-[11.5px] text-fg-4">{L('Valores ocultos; revelar es uno a uno.', 'Values masked; reveal is one at a time.')}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {entries.map(entry => (
          <div key={entry.key} className="flex items-center gap-2 border-b border-line/50 py-1.5">
            <span className="w-52 shrink-0 truncate font-mono text-[12px] text-fg-2">{entry.key}</span>
            <span className="w-40 shrink-0 truncate font-mono text-[12px] text-fg-4">
              {revealed[entry.key] ?? entry.masked}
            </span>
            <button
              type="button"
              aria-label={L('Revelar', 'Reveal')}
              onClick={async () => {
                const value = await window.abyss.data.envReveal(workspace, file, entry.key)
                setRevealed(r => ({ ...r, [entry.key]: value }))
              }}
              className="cursor-pointer border-0 bg-transparent p-1 text-fg-3 hover:text-fg"
            >
              <Eye size={14} />
            </button>
            <input
              value={drafts[entry.key] ?? ''}
              onChange={e => setDrafts(d => ({ ...d, [entry.key]: e.target.value }))}
              placeholder={L('Nuevo valor…', 'New value…')}
              spellCheck={false}
              className={cx(inputCls, 'flex-1 font-mono')}
            />
            <Button variant="secondary" disabled={!(drafts[entry.key] ?? '')} onClick={() => void set(entry.key, drafts[entry.key]!)}>
              {L('Guardar', 'Save')}
            </Button>
            <ConfirmButton label={L('Eliminar', 'Delete')} confirmLabel={L('¿Seguro?', 'Sure?')} onConfirm={() => void set(entry.key, null)}>
              <Trash size={13} />
            </ConfirmButton>
          </div>
        ))}
        {entries.length === 0 && (
          <p className="m-0 py-4 text-[12.5px] text-fg-4">{L('Este archivo no tiene variables todavía.', 'This file has no variables yet.')}</p>
        )}
      </div>
      <div className="flex gap-1.5 border-t border-line pt-2.5">
        <input value={newKey} onChange={e => setNewKey(e.target.value)} placeholder="NEW_KEY" spellCheck={false} className={cx(inputCls, 'w-52 font-mono')} />
        <input value={newValue} onChange={e => setNewValue(e.target.value)} placeholder={L('Valor', 'Value')} spellCheck={false} className={cx(inputCls, 'flex-1 font-mono')} />
        <Button
          variant="primary"
          disabled={!newKey.trim()}
          onClick={async () => { await set(newKey.trim(), newValue); setNewKey(''); setNewValue('') }}
        >
          {L('Añadir', 'Add')}
        </Button>
      </div>
    </div>
  )
}
