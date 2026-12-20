import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

const SHORTCUTS: [string, string][] = [
  ['Ctrl+K', 'Command palette'],
  ['Ctrl+Enter', 'Send message'],
  ['Ctrl+B', 'Toggle bottom panel'],
  ['Ctrl+,', 'Settings'],
  ['Ctrl+N', 'New chat'],
  ['Esc', 'Stop generation / close'],
  ['@file', 'Mention a file'],
  ['@codebase', 'Semantic codebase context'],
  ['/', 'Plugin commands'],
]

export function DxPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [section, setSection] = useState<'models' | 'market' | 'app'>('models')
  const [models, setModels] = useState<{ name: string; size: number }[]>([])
  const [pullName, setPullName] = useState('')
  const [gpu, setGpu] = useState('')
  const [paramsB, setParamsB] = useState(8)
  const [quant, setQuant] = useState('Q4_K_M')
  const [vram, setVram] = useState('')
  const [templates, setTemplates] = useState<{ id: string; name: string; command: string; note: string }[]>([])
  const [pluginQuery, setPluginQuery] = useState('')
  const [pluginResults, setPluginResults] = useState<{ name: string; description: string; stars: number; url: string }[]>([])
  const [theme, setTheme] = useState({ name: 'My theme', accent: '#7b3ff2', bg: '#0d0d14', surface: '#171724', text: '#f2f2f8' })
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [tourStep, setTourStep] = useState(0)

  useEffect(() => {
    void window.abyss.dx.templates().then(rows => setTemplates(rows as typeof templates))
    void window.abyss.dx.gpu().then(setGpu)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tour = [
    L('1. Elige un modelo arriba (gratis/local/nube).', '1. Pick a model at the top (free/local/cloud).'),
    L('2. Escribe y usa @file o @codebase para contexto.', '2. Type and use @file or @codebase for context.'),
    L('3. Abre paneles abajo: Terminal, Git, Council, Network…', '3. Open panels below: Terminal, Git, Council, Network…'),
    L('4. Ctrl+K abre la paleta de comandos.', '4. Ctrl+K opens the command palette.'),
    L('5. Ajustes → Plugins/Conectores para extender.', '5. Settings → Plugins/Connectors to extend.'),
  ]

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[170px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['models', L('Modelos', 'Model manager')],
          ['market', 'Marketplace'],
          ['app', L('App', 'App polish')],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'models' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">GPU</h3>
              <p className="m-0 font-mono text-[12px] text-fg-2">{gpu || '…'}</p>
              <div className="flex flex-wrap items-center gap-2 pt-2 text-[12px] text-fg-3">
                {L('Estimador VRAM', 'VRAM estimator')}
                <input type="number" value={paramsB} min={1} max={405}
                  onChange={e => setParamsB(Number(e.target.value))}
                  className={cx(inputCls, 'w-20')} aria-label="Params B" /> B
                <select value={quant} onChange={e => setQuant(e.target.value)}
                  className={cx(inputCls, 'cursor-pointer')} aria-label="Quant">
                  {['Q4_K_M', 'Q5_K_M', 'Q8_0', 'F16'].map(q => <option key={q} value={q}>{q}</option>)}
                </select>
                <Button variant="secondary" onClick={async () =>
                  setVram(await window.abyss.dx.vram(paramsB, quant))}>
                  {L('Estimar', 'Estimate')}
                </Button>
                <span>{vram}</span>
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">Ollama</h3>
              <div className="flex gap-1.5">
                <Button variant="secondary" disabled={busy} onClick={async () => {
                  setBusy(true)
                  const res = await window.abyss.dx.ollamaModels()
                  setBusy(false)
                  if (res.ok) setModels(res.models as typeof models)
                  else setOut(`Error: ${res.error}`)
                }}>{busy ? <Spinner size={13} /> : null} {L('Modelos instalados', 'Installed models')}</Button>
                <input value={pullName} onChange={e => setPullName(e.target.value)}
                  placeholder="qwen3-coder" className={cx(inputCls, 'w-52')} />
                <Button variant="primary" disabled={busy || !pullName.trim()} onClick={async () => {
                  setBusy(true)
                  const res = await window.abyss.dx.ollamaPull(pullName.trim())
                  setBusy(false)
                  setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
                }}>{L('Descargar (pull)', 'Pull')}</Button>
              </div>
              {models.map(model => (
                <p key={model.name} className="m-0 py-1 font-mono text-[12px] text-fg-2">
                  {model.name} · {(model.size / 1e9).toFixed(1)} GB
                </p>
              ))}
              {out && <p className="m-0 pt-2 text-[12.5px] text-fg-2">{out}</p>}
            </section>
          </div>
        )}

        {section === 'market' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
                {L('Plugins/conectores en GitHub', 'Plugins/connectors on GitHub')}
              </h3>
              <div className="flex gap-1.5">
                <input value={pluginQuery} onChange={e => setPluginQuery(e.target.value)}
                  placeholder={L('Buscar…', 'Search…')} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" disabled={busy || !pluginQuery.trim()} onClick={async () => {
                  setBusy(true)
                  const res = await window.abyss.dx.pluginSearch(pluginQuery)
                  setBusy(false)
                  if (res.ok) setPluginResults(res.results as typeof pluginResults)
                  else setOut(`Error: ${res.error}`)
                }}>{busy ? <Spinner size={13} /> : null} {L('Buscar', 'Search')}</Button>
              </div>
              {pluginResults.map(result => (
                <div key={result.url} className="flex items-center gap-2 py-1.5">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 truncate text-[12.5px] font-semibold text-fg">
                      {result.name} <span className="font-normal text-fg-4">★ {result.stars}</span>
                    </p>
                    <p className="m-0 truncate text-[12px] text-fg-3">{result.description}</p>
                  </div>
                  <Button variant="secondary" onClick={() => seedComposer(
                    `${L('Instala y configura', 'Install and configure')} ${result.url} ${L('como plugin/conector MCP en Wicked Abyss', 'as an Wicked Abyss plugin/MCP connector')}.`,
                  )}>{L('Instalar con agente', 'Install with agent')}</Button>
                </div>
              ))}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Plantillas de proyecto', 'Project templates')}</h3>
              <div className="grid grid-cols-2 gap-2">
                {templates.map(template => (
                  <div key={template.id} className="rounded-lg border border-line p-2.5">
                    <p className="m-0 text-[12.5px] font-semibold text-fg">{template.name}</p>
                    <p className="m-0 py-0.5 text-[11.5px] text-fg-3">{template.note}</p>
                    <p className="m-0 truncate font-mono text-[10.5px] text-fg-4" title={template.command}>{template.command}</p>
                    <Button variant="secondary" className="mt-1.5" onClick={() => seedComposer(
                      `${L('Crea este proyecto y personalízalo conmigo', 'Scaffold this project and customize it with me')}: ${template.name}\n${template.command}`,
                    )}>{L('Crear', 'Scaffold')}</Button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {section === 'app' && (
          <div className="grid grid-cols-2 gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Tour rápido', 'Quick tour')}</h3>
              <p className="m-0 min-h-10 text-[13px] leading-relaxed text-fg-2">{tour[tourStep]}</p>
              <div className="flex gap-1.5 pt-2">
                <Button variant="secondary" disabled={tourStep === 0}
                  onClick={() => setTourStep(tourStep - 1)}>{L('Atrás', 'Back')}</Button>
                <Button variant="primary" disabled={tourStep >= tour.length - 1}
                  onClick={() => setTourStep(tourStep + 1)}>{L('Siguiente', 'Next')}</Button>
              </div>
              <h3 className="m-0 pb-1 pt-4 text-[12.5px] font-semibold text-fg">{L('Atajos', 'Shortcuts')}</h3>
              {SHORTCUTS.map(([keys, label]) => (
                <p key={keys} className="m-0 py-0.5 text-[12px] text-fg-2">
                  <span className="font-mono text-fg">{keys}</span> — {label}
                </p>
              ))}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Constructor de temas', 'Theme builder')}</h3>
              <div className="flex flex-wrap gap-2">
                {(['accent', 'bg', 'surface', 'text'] as const).map(key => (
                  <label key={key} className="flex items-center gap-1.5 text-[12px] text-fg-3">
                    {key}
                    <input type="color" value={theme[key]}
                      onChange={e => setTheme({ ...theme, [key]: e.target.value })}
                      className="h-8 w-10 cursor-pointer rounded border border-line-2 bg-transparent" />
                  </label>
                ))}
              </div>
              <div className="mt-2 rounded-xl p-3" style={{ background: theme.bg, color: theme.text }}>
                <div className="rounded-lg p-3" style={{ background: theme.surface }}>
                  <p className="m-0 text-[13px] font-semibold">{theme.name}</p>
                  <button type="button" className="mt-2 rounded-lg border-0 px-3 py-1.5 text-[12px] font-semibold text-white"
                    style={{ background: theme.accent }}>
                    Wicked Abyss
                  </button>
                </div>
              </div>
              <div className="flex gap-1.5 pt-2">
                <input value={theme.name} onChange={e => setTheme({ ...theme, name: e.target.value })}
                  className={cx(inputCls, 'w-44')} />
                <Button variant="primary" onClick={async () => {
                  await window.abyss.dx.themeSave(theme)
                  toast('ok', L('Tema guardado.', 'Theme saved.'))
                }}>{L('Guardar tema', 'Save theme')}</Button>
                <Button variant="secondary" onClick={async () => {
                  await navigator.clipboard.writeText(JSON.stringify(theme, null, 2))
                  toast('ok', L('Tema copiado (JSON para compartir).', 'Theme copied (JSON to share).'))
                }}>{L('Compartir', 'Share')}</Button>
              </div>
            </section>
            <section className="col-span-2 rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Actualizaciones y telemetría', 'Updates & telemetry')}</h3>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
                  {L('Canal', 'Channel')}
                  <select value={settings?.updateChannel ?? 'stable'}
                    onChange={e => void updateSettings({ updateChannel: e.target.value })}
                    className={cx(inputCls, 'cursor-pointer')} aria-label={L('Canal de actualización', 'Update channel')}>
                    <option value="stable">stable</option>
                    <option value="beta">beta</option>
                    <option value="nightly">nightly</option>
                  </select>
                </label>
                <label className="flex items-center gap-2 text-[12.5px] text-fg-2">
                  {L('Telemetría (opt-in)', 'Telemetry (opt-in)')}
                  <Toggle checked={settings?.telemetryEnabled ?? false}
                    onChange={v => void updateSettings({ telemetryEnabled: v })}
                    label={L('Telemetría', 'Telemetry')} />
                </label>
                <Button variant="secondary" onClick={async () =>
                  setOut(await window.abyss.dx.crashLog())}>
                  {L('Registro de fallos', 'Crash log')}
                </Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Migra este proyecto de framework, genera tests y docstrings, y escribe la descripción del PR.',
                  'Migrate this project framework, generate tests and docstrings, and write the PR description.',
                ))}>{L('Asistentes IA dev', 'AI dev assists')}</Button>
              </div>
              {out && <pre className="m-0 mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap text-[11.5px] text-fg-2">{out}</pre>}
              <p className="m-0 pt-2 text-[11.5px] text-fg-4">
                {L('Live-share: sesiones colaborativas LAN en la pestaña Reach.',
                   'Live-share: LAN collaborative sessions in the Reach tab.')}
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
