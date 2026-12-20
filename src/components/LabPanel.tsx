import { useCallback, useEffect, useRef, useState } from 'react'
import type { EvalSuite, KanbanCard, LabWorkflow, WorkflowNode, WorkflowRun } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Trash } from './icons'
import { Button, ConfirmButton, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string
type SubTab = 'workflows' | 'benchmark' | 'kanban' | 'docs' | 'media'

/** Agent lab: workflows, benchmark/eval, kanban+focus, docs/data, media tools. */
export function LabPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('workflows')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'workflows', label: L('Flujos', 'Workflows') },
    { id: 'benchmark', label: 'Benchmark' },
    { id: 'kanban', label: 'Kanban' },
    { id: 'docs', label: L('Docs y datos', 'Docs & data') },
    { id: 'media', label: 'Media' },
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
        {tab === 'workflows' && <WorkflowsView L={L} />}
        {tab === 'benchmark' && <BenchmarkView L={L} />}
        {tab === 'kanban' && <KanbanView L={L} />}
        {tab === 'docs' && <DocsView L={L} />}
        {tab === 'media' && <MediaView L={L} />}
      </div>
    </div>
  )
}

function WorkflowsView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [workflows, setWorkflows] = useState<LabWorkflow[]>([])
  const [draft, setDraft] = useState<LabWorkflow | null>(null)
  const [input, setInput] = useState('')
  const [run, setRun] = useState<WorkflowRun | null>(null)
  const [history, setHistory] = useState<WorkflowRun[]>([])
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const [list, runs] = await Promise.all([window.abyss.lab.workflows(), window.abyss.lab.workflowRuns()])
    setWorkflows(list)
    setHistory(runs)
    setDraft(prev => prev ?? list[0] ?? null)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const patchNode = (id: string, patch: Partial<WorkflowNode>) =>
    setDraft(d => d ? { ...d, nodes: d.nodes.map(n => n.id === id ? { ...n, ...patch } : n) } : d)

  const execute = async () => {
    if (!draft) return
    setBusy(true)
    const saved = await window.abyss.lab.workflowSave(draft)
    setWorkflows(saved)
    const res = await window.abyss.lab.workflowRun(workspace, draft.id, input)
    setBusy(false)
    if (res.ok && res.run) {
      setRun(res.run)
      setHistory(await window.abyss.lab.workflowRuns())
    } else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[240px] shrink-0 flex-col border-r border-line">
        <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
          {workflows.map(workflow => (
            <button
              key={workflow.id}
              type="button"
              onClick={() => setDraft(structuredClone(workflow))}
              className={cx(
                'mb-0.5 block w-full cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
                draft?.id === workflow.id ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-2 hover:bg-hover',
              )}
            >
              {workflow.name}
              <span className="block text-[10.5px] text-fg-4">{workflow.nodes.length} {L('nodos', 'nodes')}</span>
            </button>
          ))}
        </div>
        <div className="border-t border-line p-2.5">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => setDraft({
              id: Math.random().toString(36).slice(2),
              name: L('Nuevo flujo', 'New workflow'),
              nodes: [{ id: 'n1', kind: 'prompt', label: 'Step 1', text: '' }],
            })}
          >
            {L('Nuevo flujo', 'New workflow')}
          </Button>
          {history.length > 0 && (
            <p className="m-0 pt-2 text-[11px] leading-relaxed text-fg-4">
              {L('Historial', 'History')}: {history.slice(0, 5).map(r => `${r.name} ${r.ok ? '✓' : '✕'}`).join(' · ')}
            </p>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {draft && (
          <>
            <div className="flex gap-1.5">
              <input
                value={draft.name}
                onChange={e => setDraft({ ...draft, name: e.target.value })}
                className={cx(inputCls, 'flex-1')}
                aria-label={L('Nombre del flujo', 'Workflow name')}
              />
              <Button variant="secondary" onClick={async () => setWorkflows(await window.abyss.lab.workflowSave(draft))}>
                {L('Guardar', 'Save')}
              </Button>
              {!draft.id.startsWith('tpl-') && (
                <ConfirmButton
                  label={L('Eliminar', 'Delete')}
                  confirmLabel={L('¿Seguro?', 'Sure?')}
                  onConfirm={async () => { setWorkflows(await window.abyss.lab.workflowDelete(draft.id)); setDraft(null) }}
                >
                  <Trash size={13} />
                </ConfirmButton>
              )}
            </div>
            <div className="flex flex-wrap items-stretch gap-1.5">
              {draft.nodes.map((node, index) => (
                <div key={node.id} className="flex items-stretch gap-1.5">
                  {index > 0 && <span className="self-center text-fg-4">→</span>}
                  <div className="w-56 rounded-xl border border-line-2 bg-panel p-2.5">
                    <div className="flex gap-1">
                      <select
                        value={node.kind}
                        onChange={e => patchNode(node.id, { kind: e.target.value as WorkflowNode['kind'] })}
                        className={cx(inputCls, 'h-7 cursor-pointer text-[11.5px]')}
                        aria-label={L('Tipo de nodo', 'Node kind')}
                      >
                        <option value="prompt">prompt</option>
                        <option value="condition">condition</option>
                        <option value="loop">loop</option>
                      </select>
                      <input
                        value={node.label}
                        onChange={e => patchNode(node.id, { label: e.target.value })}
                        className={cx(inputCls, 'h-7 flex-1 text-[11.5px]')}
                        aria-label={L('Etiqueta', 'Label')}
                      />
                      <button
                        type="button"
                        aria-label={L('Quitar nodo', 'Remove node')}
                        onClick={() => setDraft({ ...draft, nodes: draft.nodes.filter(n => n.id !== node.id) })}
                        className="cursor-pointer border-0 bg-transparent text-fg-4 hover:text-fg"
                      >
                        ×
                      </button>
                    </div>
                    <textarea
                      value={node.text}
                      onChange={e => patchNode(node.id, { text: e.target.value })}
                      rows={3}
                      placeholder={node.kind === 'condition'
                        ? L('regex que debe aparecer para seguir', 'regex that must appear to continue')
                        : node.kind === 'loop'
                          ? L('veces (1-5)', 'times (1-5)')
                          : L('Instrucción para el modelo…', 'Instruction for the model…')}
                      className={cx(areaCls, 'mt-1.5 text-[12px]')}
                    />
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setDraft({
                  ...draft,
                  nodes: [...draft.nodes, {
                    id: Math.random().toString(36).slice(2), kind: 'prompt',
                    label: `Step ${draft.nodes.length + 1}`, text: '',
                  }],
                })}
                className="w-16 cursor-pointer self-stretch rounded-xl border border-dashed border-line-2 bg-transparent text-[18px] text-fg-3 hover:bg-hover hover:text-fg"
              >
                +
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder={L('Entrada del flujo (tema, tarea…)', 'Workflow input (topic, task…)')}
                className={cx(inputCls, 'flex-1')}
              />
              <Button variant="primary" disabled={busy} onClick={() => void execute()}>
                {busy ? <Spinner size={13} /> : null} {L('Ejecutar flujo', 'Run workflow')}
              </Button>
            </div>
            {run && (
              <div className="rounded-xl border border-line p-3">
                <p className="m-0 pb-2 text-[12px] text-fg-3">
                  {run.name} · {(run.ms / 1000).toFixed(1)}s · {run.ok ? '✓' : `✕ ${run.error ?? ''}`}
                </p>
                {run.steps.map((step, i) => (
                  <div key={i} className="border-b border-line/50 py-2">
                    <p className="m-0 font-mono text-[11px] font-semibold text-accent-light">{step.label} ({step.kind})</p>
                    <p className="m-0 whitespace-pre-wrap pt-1 text-[12.5px] leading-relaxed text-fg-2">{step.output}</p>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

interface BenchRow {
  model: string; ms: number; tokensIn: number; tokensOut: number
  passed: number; total: number; error?: string
  outputs: { name: string; pass: boolean; text: string }[]
}

function BenchmarkView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const models = useApp(s => s.models)
  const toast = useApp(s => s.toast)
  const [suites, setSuites] = useState<EvalSuite[]>([])
  const [suite, setSuite] = useState<EvalSuite | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [rows, setRows] = useState<BenchRow[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.abyss.lab.suites().then(list => {
      setSuites(list)
      setSuite(prev => prev ?? list[0] ?? {
        id: '', name: 'My eval suite',
        cases: [{ name: 'capital', prompt: 'What is the capital of France? Answer with just the city.', contains: 'Paris', regex: '' }],
      })
    })
  }, [])

  const run = async () => {
    if (!suite) return
    setBusy(true)
    const saved = await window.abyss.lab.suiteSave(suite)
    setSuites(saved)
    const current = saved.find(s => s.name === suite.name) ?? suite
    const res = await window.abyss.lab.benchmark(workspace, current.id, picked)
    setBusy(false)
    if (res.ok && res.rows) setRows(res.rows as BenchRow[])
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[340px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        <div className="flex gap-1.5">
          <select
            value={suite?.id ?? ''}
            onChange={e => setSuite(structuredClone(suites.find(s => s.id === e.target.value) ?? suite!))}
            className={cx(inputCls, 'flex-1 cursor-pointer')}
            aria-label="Suite"
          >
            {suites.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            {suites.length === 0 && <option value="">{L('Nueva suite', 'New suite')}</option>}
          </select>
          <Button
            variant="secondary"
            onClick={() => setSuite({ id: '', name: 'Eval suite', cases: [{ name: 'case 1', prompt: '', contains: '', regex: '' }] })}
          >
            {L('Nueva', 'New')}
          </Button>
        </div>
        {suite && (
          <>
            <input value={suite.name} onChange={e => setSuite({ ...suite, name: e.target.value })} className={inputCls} aria-label={L('Nombre', 'Name')} />
            {suite.cases.map((testCase, index) => (
              <div key={index} className="rounded-xl border border-line p-2.5">
                <input
                  value={testCase.name}
                  onChange={e => setSuite({ ...suite, cases: suite.cases.map((c, i) => i === index ? { ...c, name: e.target.value } : c) })}
                  className={cx(inputCls, 'w-full')}
                  aria-label={L('Caso', 'Case')}
                />
                <textarea
                  value={testCase.prompt}
                  onChange={e => setSuite({ ...suite, cases: suite.cases.map((c, i) => i === index ? { ...c, prompt: e.target.value } : c) })}
                  rows={2}
                  placeholder="Prompt"
                  className={cx(areaCls, 'mt-1.5')}
                />
                <div className="flex gap-1.5 pt-1.5">
                  <input
                    value={testCase.contains}
                    onChange={e => setSuite({ ...suite, cases: suite.cases.map((c, i) => i === index ? { ...c, contains: e.target.value } : c) })}
                    placeholder={L('debe contener…', 'must contain…')}
                    className={cx(inputCls, 'flex-1')}
                  />
                  <input
                    value={testCase.regex}
                    onChange={e => setSuite({ ...suite, cases: suite.cases.map((c, i) => i === index ? { ...c, regex: e.target.value } : c) })}
                    placeholder="regex"
                    className={cx(inputCls, 'flex-1 font-mono')}
                  />
                </div>
              </div>
            ))}
            <Button
              variant="ghost"
              onClick={() => setSuite({ ...suite, cases: [...suite.cases, { name: `case ${suite.cases.length + 1}`, prompt: '', contains: '', regex: '' }] })}
            >
              + {L('Añadir caso', 'Add case')}
            </Button>
          </>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="flex max-h-32 flex-wrap gap-1 overflow-y-auto">
          {models.slice(0, 60).map(model => (
            <button
              key={model.id}
              type="button"
              onClick={() => setPicked(prev => prev.includes(model.id) ? prev.filter(m => m !== model.id) : [...prev, model.id].slice(-3))}
              className={cx(
                'cursor-pointer rounded-lg border px-2 py-1 text-[11px]',
                picked.includes(model.id) ? 'border-accent bg-accent-soft text-fg' : 'border-line-2 bg-transparent text-fg-3 hover:text-fg',
              )}
            >
              {model.label}
            </button>
          ))}
        </div>
        <div>
          <Button variant="primary" disabled={busy || picked.length < 2 || !suite} onClick={() => void run()}>
            {busy ? <Spinner size={13} /> : null} {L(`Benchmark (${picked.length} modelos)`, `Benchmark (${picked.length} models)`)}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {rows.length > 0 && (
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-line text-fg-4">
                  <th className="py-1.5 pr-2">{L('Modelo', 'Model')}</th>
                  <th className="py-1.5 pr-2">{L('Aciertos', 'Passed')}</th>
                  <th className="py-1.5 pr-2">{L('Tiempo', 'Time')}</th>
                  <th className="py-1.5">Tokens</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(row => (
                  <tr key={row.model} className="border-b border-line/50">
                    <td className="py-1.5 pr-2 font-mono text-[11.5px] text-fg-2">{row.model}</td>
                    <td className="py-1.5 pr-2 text-fg">{row.passed}/{row.total}</td>
                    <td className="py-1.5 pr-2 text-fg-3">{(row.ms / 1000).toFixed(1)}s</td>
                    <td className="py-1.5 text-fg-3">{row.tokensIn}→{row.tokensOut}{row.error ? ` · ${row.error}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {rows.map(row => (
            <div key={`${row.model}-out`} className="pt-3">
              <p className="m-0 font-mono text-[11px] font-semibold text-accent-light">{row.model}</p>
              {row.outputs.map((output, i) => (
                <p key={i} className="m-0 whitespace-pre-wrap py-1 text-[12px] text-fg-3">
                  {output.pass ? '✓' : '✕'} {output.name}: {output.text.slice(0, 400)}
                </p>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function KanbanView({ L }: { L: L }) {
  const [cards, setCards] = useState<KanbanCard[]>([])
  const [title, setTitle] = useState('')
  const [focusId, setFocusId] = useState('')
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [running, setRunning] = useState(false)
  const seedComposer = useApp(s => s.seedComposer)

  useEffect(() => { void window.abyss.lab.kanban().then(setCards) }, [])

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setSecondsLeft(s => {
      if (s <= 1) {
        setRunning(false)
        if (focusId) {
          setCards(prev => {
            const next = prev.map(c => c.id === focusId ? { ...c, minutes: c.minutes + 25 } : c)
            void window.abyss.lab.kanbanSave(next)
            return next
          })
        }
        return 25 * 60
      }
      return s - 1
    }), 1000)
    return () => clearInterval(timer)
  }, [running, focusId])

  const save = (next: KanbanCard[]) => {
    setCards(next)
    void window.abyss.lab.kanbanSave(next)
  }

  const columns: { id: KanbanCard['column']; label: string }[] = [
    { id: 'todo', label: L('Por hacer', 'To do') },
    { id: 'doing', label: L('En curso', 'Doing') },
    { id: 'done', label: L('Hecho', 'Done') },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col p-3">
      <div className="flex items-center gap-2 pb-2">
        <input
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={L('Nueva tarea…', 'New task…')}
          className={cx(inputCls, 'w-64')}
          onKeyDown={e => {
            if (e.key === 'Enter' && title.trim()) {
              save([...cards, { id: Math.random().toString(36).slice(2), title: title.trim(), column: 'todo', minutes: 0, createdAt: Date.now() }])
              setTitle('')
            }
          }}
        />
        <span className="flex-1" />
        <span className="font-mono text-[15px] font-semibold text-fg">
          {String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:{String(secondsLeft % 60).padStart(2, '0')}
        </span>
        <Button variant={running ? 'secondary' : 'primary'} onClick={() => setRunning(!running)}>
          {running ? L('Pausar foco', 'Pause focus') : L('Pomodoro 25m', 'Pomodoro 25m')}
        </Button>
        <Button variant="ghost" onClick={() => { setRunning(false); setSecondsLeft(25 * 60) }}>
          {L('Reiniciar', 'Reset')}
        </Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-2">
        {columns.map(column => (
          <div key={column.id} className="flex min-h-0 flex-col rounded-xl border border-line p-2">
            <p className="m-0 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-4">
              {column.label} · {cards.filter(c => c.column === column.id).length}
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {cards.filter(c => c.column === column.id).map(card => (
                <div key={card.id} className={cx('mb-1.5 rounded-lg border p-2.5', focusId === card.id ? 'border-accent bg-accent-soft' : 'border-line-2')}>
                  <p className="m-0 text-[12.5px] text-fg">{card.title}</p>
                  <p className="m-0 pt-0.5 text-[10.5px] text-fg-4">{card.minutes} min {L('registrados', 'tracked')}</p>
                  <div className="flex flex-wrap gap-1 pt-1.5">
                    {columns.filter(c => c.id !== column.id).map(target => (
                      <button
                        key={target.id}
                        type="button"
                        onClick={() => save(cards.map(c => c.id === card.id ? { ...c, column: target.id } : c))}
                        className="cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[10.5px] text-fg-3 hover:text-fg"
                      >
                        → {target.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setFocusId(card.id)}
                      className="cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[10.5px] text-fg-3 hover:text-fg"
                    >
                      {L('Enfocar', 'Focus')}
                    </button>
                    <button
                      type="button"
                      onClick={() => seedComposer(`${L('Trabaja en esta tarea', 'Work on this task')}: ${card.title}`)}
                      className="cursor-pointer rounded-md border border-line-2 bg-transparent px-1.5 py-0.5 text-[10.5px] text-fg-3 hover:text-fg"
                    >
                      {L('Al agente', 'To agent')}
                    </button>
                    <button
                      type="button"
                      aria-label={L('Eliminar', 'Delete')}
                      onClick={() => save(cards.filter(c => c.id !== card.id))}
                      className="cursor-pointer border-0 bg-transparent px-1 text-fg-4 hover:text-fg"
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DocsView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const [folder, setFolder] = useState('.')
  const [question, setQuestion] = useState('')
  const [csv, setCsv] = useState('')
  const [backups, setBackups] = useState<{ name: string; createdAt: number; files: number }[]>([])
  const [mf, setMf] = useState({ name: 'abyss-model', base: 'llama3.3', system: 'You are Wicked Abyss, a helpful coding assistant.', temperature: '0.7' })

  const refreshBackups = useCallback(async () => setBackups(await window.abyss.lab.backups(workspace)), [workspace])
  useEffect(() => { void refreshBackups() }, [refreshBackups])

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.ok) setOutput(res.text ?? '')
    else if (res.error) toast('error', res.error)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[330px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Generar documentación', 'Generate docs')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {(['readme', 'changelog', 'api', 'architecture'] as const).map(kind => (
              <Button key={kind} variant="secondary" disabled={busy} onClick={() => void run(() => window.abyss.lab.generateDoc(workspace, kind))}>
                {kind}
              </Button>
            ))}
          </div>
          <p className="m-0 pt-1 text-[11px] text-fg-4">{L('Arquitectura incluye diagrama Mermaid.', 'Architecture includes a Mermaid diagram.')}</p>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Chat con documentos', 'Document chat')}</h3>
          <input value={folder} onChange={e => setFolder(e.target.value)} placeholder={L('Carpeta (relativa)', 'Folder (relative)')} className={cx(inputCls, 'w-full font-mono')} />
          <div className="flex gap-1.5 pt-1.5">
            <input value={question} onChange={e => setQuestion(e.target.value)} placeholder={L('Pregunta…', 'Question…')} className={cx(inputCls, 'flex-1')} />
            <Button variant="primary" disabled={busy || !question.trim()} onClick={() => void run(() => window.abyss.lab.askDocs(workspace, folder, question))}>
              {L('Preguntar', 'Ask')}
            </Button>
          </div>
          <div className="flex gap-1.5 pt-1.5">
            <input value={csv} onChange={e => setCsv(e.target.value)} placeholder="data.csv" className={cx(inputCls, 'flex-1 font-mono')} />
            <Button variant="secondary" disabled={!csv.trim()} onClick={() => void run(() => window.abyss.lab.analyzeCsv(workspace, csv))}>
              {L('Analizar CSV', 'Analyze CSV')}
            </Button>
          </div>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Fine-tune / Ollama', 'Fine-tune / Ollama')}</h3>
          <Button
            variant="secondary"
            onClick={async () => {
              const res = await window.abyss.lab.datasetExport()
              toast(res.ok ? 'ok' : 'error', res.ok ? `${res.lines} ${L('conversaciones exportadas', 'conversations exported')}` : res.error || 'Error')
            }}
          >
            {L('Exportar dataset JSONL (chats)', 'Export JSONL dataset (chats)')}
          </Button>
          <div className="flex gap-1.5 pt-2">
            <input value={mf.name} onChange={e => setMf({ ...mf, name: e.target.value })} className={cx(inputCls, 'flex-1 font-mono')} aria-label="Model name" />
            <input value={mf.base} onChange={e => setMf({ ...mf, base: e.target.value })} className={cx(inputCls, 'flex-1 font-mono')} aria-label="Base model" />
            <input value={mf.temperature} onChange={e => setMf({ ...mf, temperature: e.target.value })} className={cx(inputCls, 'w-16')} aria-label="Temperature" />
          </div>
          <textarea value={mf.system} onChange={e => setMf({ ...mf, system: e.target.value })} rows={2} className={cx(areaCls, 'mt-1.5')} aria-label="System prompt" />
          <Button
            variant="secondary"
            className="mt-1.5"
            onClick={async () => {
              const res = await window.abyss.lab.modelfile(workspace, mf.name, mf.base, mf.system, Number(mf.temperature))
              toast(res.ok ? 'ok' : 'error', res.ok ? `Modelfile: ${res.path}` : res.error ?? 'Error')
            }}
          >
            {L('Crear Modelfile', 'Create Modelfile')}
          </Button>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Copias del proyecto', 'Project backups')}</h3>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              const res = await window.abyss.lab.backupCreate(workspace)
              setBusy(false)
              if (res.ok) { toast('ok', `${res.backup?.files} ${L('archivos copiados', 'files backed up')}`); void refreshBackups() }
              else toast('error', res.error ?? 'Error')
            }}
          >
            {L('Crear copia ahora', 'Back up now')}
          </Button>
          {backups.map(backup => (
            <div key={backup.name} className="flex items-center gap-2 border-b border-line/50 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-[11px] text-fg-2">{backup.name}</span>
                <span className="block text-[10.5px] text-fg-4">{backup.files} {L('archivos', 'files')}</span>
              </span>
              <ConfirmButton
                label={L('Restaurar', 'Restore')}
                confirmLabel={L('¿Seguro?', 'Sure?')}
                onConfirm={async () => {
                  const res = await window.abyss.lab.backupRestore(workspace, backup.name)
                  toast(res.ok ? 'ok' : 'error', res.ok ? `${res.restored} ${L('archivos restaurados', 'files restored')}` : res.error ?? 'Error')
                }}
              >
                <span className="text-[11.5px]">{L('Restaurar', 'Restore')}</span>
              </ConfirmButton>
            </div>
          ))}
          <p className="m-0 pt-1 text-[11px] text-fg-4">
            {L('Para copias programadas, crea una tarea programada que pida una copia. Sincronización S3/Drive/Dropbox: usa los conectores del Toolbox.',
              'For scheduled backups, add a scheduled task that asks for one. S3/Drive/Dropbox sync: use Toolbox connectors.')}
          </p>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
        {busy ? '…' : output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}

function MediaView({ L }: { L: L }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [imageName, setImageName] = useState('')
  const [width, setWidth] = useState('800')
  const [format, setFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png')
  const [quality, setQuality] = useState('0.85')
  const [logoText, setLogoText] = useState('A')
  const [objInfo, setObjInfo] = useState('')
  const [sprite, setSprite] = useState({ cols: '4', rows: '4' })

  const loadImage = (file: File, slice = false) => {
    const img = new Image()
    img.onload = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      if (slice) {
        const cols = Math.max(1, Number(sprite.cols) || 4)
        const rows = Math.max(1, Number(sprite.rows) || 4)
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0)
        ctx.strokeStyle = '#7b3ff2'
        ctx.lineWidth = 2
        for (let i = 1; i < cols; i++) {
          ctx.beginPath(); ctx.moveTo((img.width / cols) * i, 0); ctx.lineTo((img.width / cols) * i, img.height); ctx.stroke()
        }
        for (let i = 1; i < rows; i++) {
          ctx.beginPath(); ctx.moveTo(0, (img.height / rows) * i); ctx.lineTo(img.width, (img.height / rows) * i); ctx.stroke()
        }
        setObjInfo(`${img.width}×${img.height} → ${cols * rows} sprites of ${Math.floor(img.width / cols)}×${Math.floor(img.height / rows)}`)
      } else {
        const targetW = Math.min(4096, Math.max(16, Number(width) || img.width))
        canvas.width = targetW
        canvas.height = Math.round((img.height / img.width) * targetW)
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
        setObjInfo(`${img.width}×${img.height} → ${canvas.width}×${canvas.height}`)
      }
      URL.revokeObjectURL(img.src)
    }
    img.src = URL.createObjectURL(file)
    setImageName(file.name)
  }

  const download = (name: string) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const link = document.createElement('a')
    link.download = name
    link.href = canvas.toDataURL(format, Number(quality) || 0.85)
    link.click()
  }

  const makeLogo = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = 512
    canvas.height = 512
    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createLinearGradient(0, 0, 512, 512)
    gradient.addColorStop(0, '#7b3ff2')
    gradient.addColorStop(1, '#2dd4bf')
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.roundRect(32, 32, 448, 448, 96)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 280px Inter, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(logoText.slice(0, 2) || 'A', 256, 268)
    setImageName('logo')
    setObjInfo('512×512 logo/favicon source — download PNG, then resize to 16/32/48/180 as needed.')
  }

  const load3d = async (file: File) => {
    const text = await file.text()
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = 640
    canvas.height = 420
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#0b0b12'
    ctx.fillRect(0, 0, 640, 420)
    if (file.name.toLowerCase().endsWith('.obj')) {
      const verts: [number, number, number][] = []
      const faces: number[][] = []
      for (const line of text.split('\n')) {
        if (line.startsWith('v ')) {
          const [, x, y, z] = line.split(/\s+/)
          verts.push([Number(x), Number(y), Number(z)])
        } else if (line.startsWith('f ')) {
          faces.push(line.split(/\s+/).slice(1).map(part => Number(part.split('/')[0]) - 1))
        }
      }
      const max = Math.max(0.001, ...verts.flatMap(v => v.map(Math.abs)))
      const project = ([x, y, z]: [number, number, number]): [number, number] => {
        const angle = 0.6
        const rx = x * Math.cos(angle) - z * Math.sin(angle)
        const rz = x * Math.sin(angle) + z * Math.cos(angle)
        const scale = 170 / max
        return [320 + rx * scale, 210 - (y - rz * 0.25) * scale]
      }
      ctx.strokeStyle = '#a78bfa'
      ctx.lineWidth = 1
      for (const face of faces.slice(0, 4000)) {
        ctx.beginPath()
        face.forEach((index, i) => {
          const vert = verts[index]
          if (!vert) return
          const [px, py] = project(vert)
          if (i === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        })
        ctx.closePath()
        ctx.stroke()
      }
      setObjInfo(`OBJ: ${verts.length} vertices, ${faces.length} faces (wireframe preview)`)
    } else {
      try {
        const gltf = JSON.parse(text) as { meshes?: unknown[]; nodes?: unknown[]; materials?: unknown[]; animations?: unknown[] }
        ctx.fillStyle = '#e8e6f0'
        ctx.font = '16px monospace'
        ctx.fillText(`glTF: ${gltf.meshes?.length ?? 0} meshes`, 24, 60)
        ctx.fillText(`${gltf.nodes?.length ?? 0} nodes · ${gltf.materials?.length ?? 0} materials · ${gltf.animations?.length ?? 0} animations`, 24, 88)
        setObjInfo('glTF structure summary (binary .glb rendering is not bundled).')
      } catch {
        setObjInfo('Could not parse that 3D file.')
      }
    }
    setImageName(file.name)
  }

  const synth = (kind: 'coin' | 'jump' | 'hit' | 'powerup') => {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const now = ctx.currentTime
    const curves: Record<typeof kind, [number, number, OscillatorType, number]> = {
      coin: [988, 1319, 'square', 0.18],
      jump: [300, 900, 'sine', 0.22],
      hit: [220, 55, 'sawtooth', 0.25],
      powerup: [440, 1760, 'triangle', 0.4],
    }
    const [from, to, type, duration] = curves[kind]
    osc.type = type
    osc.frequency.setValueAtTime(from, now)
    osc.frequency.exponentialRampToValueAtTime(to, now + duration)
    gain.gain.setValueAtTime(0.15, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(now + duration)
  }

  const fileButton = (label: string, accept: string, handler: (file: File) => void) => (
    <label className="cursor-pointer rounded-lg border border-line-2 px-2.5 py-1.5 text-[12px] text-fg-2 hover:bg-hover hover:text-fg">
      {label}
      <input
        type="file"
        accept={accept}
        className="hidden"
        onChange={e => { const file = e.target.files?.[0]; if (file) handler(file) }}
      />
    </label>
  )

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Editor de imagen', 'Image editor')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {fileButton(L('Abrir imagen', 'Open image'), 'image/*', file => loadImage(file))}
            {fileButton(L('Sprite sheet', 'Sprite sheet'), 'image/*', file => loadImage(file, true))}
          </div>
          <div className="flex gap-1.5 pt-2">
            <input value={width} onChange={e => setWidth(e.target.value)} className={cx(inputCls, 'w-20')} aria-label={L('Ancho', 'Width')} />
            <select value={format} onChange={e => setFormat(e.target.value as typeof format)} className={cx(inputCls, 'cursor-pointer')} aria-label={L('Formato', 'Format')}>
              <option value="image/png">PNG</option>
              <option value="image/jpeg">JPEG</option>
              <option value="image/webp">WebP</option>
            </select>
            <input value={quality} onChange={e => setQuality(e.target.value)} className={cx(inputCls, 'w-16')} aria-label={L('Calidad', 'Quality')} />
          </div>
          <div className="flex gap-1.5 pt-1.5">
            <input value={sprite.cols} onChange={e => setSprite({ ...sprite, cols: e.target.value })} className={cx(inputCls, 'w-16')} aria-label="Sprite columns" />
            <input value={sprite.rows} onChange={e => setSprite({ ...sprite, rows: e.target.value })} className={cx(inputCls, 'w-16')} aria-label="Sprite rows" />
            <span className="self-center text-[11px] text-fg-4">sprites cols×rows</span>
          </div>
          <Button variant="primary" className="mt-2" onClick={() => download(`abyss-${imageName || 'image'}.${format.split('/')[1]}`)}>
            {L('Descargar (convertir/comprimir)', 'Download (convert/compress)')}
          </Button>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Logo / favicon', 'Logo / favicon')}</h3>
          <div className="flex gap-1.5">
            <input value={logoText} onChange={e => setLogoText(e.target.value)} maxLength={2} className={cx(inputCls, 'w-16 text-center')} aria-label={L('Letras', 'Letters')} />
            <Button variant="secondary" onClick={makeLogo}>{L('Generar', 'Generate')}</Button>
          </div>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Visor 3D', '3D viewer')}</h3>
          {fileButton(L('Abrir .obj / .gltf', 'Open .obj / .gltf'), '.obj,.gltf', file => void load3d(file))}
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Sintetizador SFX (juegos)', 'SFX synth (games)')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {(['coin', 'jump', 'hit', 'powerup'] as const).map(kind => (
              <Button key={kind} variant="secondary" onClick={() => synth(kind)}>{kind}</Button>
            ))}
          </div>
        </section>
        {objInfo && <p className="m-0 text-[11.5px] leading-relaxed text-fg-4">{objInfo}</p>}
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center overflow-auto bg-[rgba(255,255,255,0.015)] p-3">
        <canvas ref={canvasRef} className="max-h-full max-w-full rounded-lg border border-line" />
      </div>
    </div>
  )
}
