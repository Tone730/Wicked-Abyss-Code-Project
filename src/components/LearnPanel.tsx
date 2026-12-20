import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface MemoryItem {
  id: string; layer: string; text: string; confidence: number
  source: string; project: string; createdAt: number; uses: number; archived: boolean
}
interface LearningState {
  memories: MemoryItem[]
  skills: { id: string; name: string; description: string; instructions: string; uses: number; rating: number }[]
  reflections: { id: string; at: number; text: string }[]
  audit: { at: number; action: string }[]
}

export function LearnPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const chatId = useApp(s => s.chat?.id)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [state, setState] = useState<LearningState | null>(null)
  const [metrics, setMetrics] = useState('')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MemoryItem[] | null>(null)
  const [newText, setNewText] = useState('')
  const [layer, setLayer] = useState('semantic')
  const [reflection, setReflection] = useState('')
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setState(await window.abyss.learning.state() as LearningState)
    setMetrics(await window.abyss.learning.metrics())
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const save = async (next: LearningState) => {
    setState(next)
    await window.abyss.learning.save(next)
    setMetrics(await window.abyss.learning.metrics())
  }

  if (!state) return <p className="p-3 text-[12.5px] text-fg-3">{L('Cargando…', 'Loading…')}</p>
  const active = state.memories.filter(m => !m.archived)
  const shown = results ?? active.slice(-30).reverse()

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-[12.5px] font-semibold text-fg">{L('Aprendizaje', 'Learning')}</h3>
          <Toggle checked={settings?.learningEnabled ?? true}
            onChange={v => void updateSettings({ learningEnabled: v })}
            label={L('Aprendizaje', 'Learning')} />
        </div>
        <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{metrics}</pre>
        <label className="flex items-center justify-between text-[12px] text-fg-2">
          {L('Aprobación para memorias', 'Approval-required memories')}
          <Toggle checked={settings?.learningApprovalRequired ?? false}
            onChange={v => void updateSettings({ learningApprovalRequired: v })}
            label={L('Aprobación', 'Approval')} />
        </label>
        <label className="flex items-center justify-between text-[12px] text-fg-2">
          {L('Alimentar Wicked730', 'Feed Wicked730 learning')}
          <Toggle checked={settings?.wicked730LearningEnabled ?? false}
            onChange={v => void updateSettings({ wicked730LearningEnabled: v })}
            label="Wicked730" />
        </label>
        <input
          defaultValue={settings?.wicked730DataDir ?? ''}
          onBlur={e => void updateSettings({ wicked730DataDir: e.target.value.trim() })}
          placeholder={L('Carpeta datos Wicked730 (opcional)', 'Wicked730 data dir (optional)')}
          className={inputCls}
        />
        <div className="flex flex-wrap gap-1.5">
          <Button variant="primary" disabled={busy || !chatId} onClick={async () => {
            setBusy(true)
            const res = await window.abyss.learning.extract(chatId ?? '')
            setBusy(false)
            setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
            void refresh()
          }}>{busy ? <Spinner size={13} /> : null} {L('Aprender de este chat', 'Learn from this chat')}</Button>
          <Button variant="secondary" onClick={async () => {
            setOut(await window.abyss.learning.consolidate())
            void refresh()
          }}>{L('Consolidar', 'Consolidate')}</Button>
          <Button variant="secondary" onClick={async () =>
            setOut(await window.abyss.learning.project(workspace))}>
            {L('Perfil del proyecto', 'Project profile')}
          </Button>
          <Button variant="secondary" onClick={() => {
            const a = document.createElement('a')
            a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }))
            a.download = 'abysscode-memory.json'
            a.click()
          }}>{L('Exportar memoria', 'Export memory')}</Button>
        </div>
        {out && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{out}</pre>}
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Reflexión post-tarea', 'Post-task reflection')}</h3>
          <textarea value={reflection} onChange={e => setReflection(e.target.value)} rows={3}
            placeholder={L('Qué funcionó, qué falló, qué cambiar…', 'What worked, what failed, what to change…')}
            className={areaCls} />
          <Button variant="secondary" className="mt-1.5" disabled={!reflection.trim()} onClick={() => {
            void save({
              ...state,
              reflections: [...state.reflections, { id: crypto.randomUUID(), at: Date.now(), text: reflection.trim() }],
            })
            setReflection('')
          }}>{L('Guardar reflexión', 'Save reflection')}</Button>
        </section>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        <div className="flex gap-1.5">
          <input value={query} onChange={e => setQuery(e.target.value)}
            placeholder={L('Buscar memoria (¿por qué sabes esto?)', 'Search memory (why do you know this?)')}
            className={cx(inputCls, 'flex-1')} />
          <Button variant="primary" disabled={!query.trim()} onClick={async () =>
            setResults(await window.abyss.learning.search(query) as MemoryItem[])}>
            {L('Buscar', 'Search')}
          </Button>
          {results && (
            <Button variant="secondary" onClick={() => setResults(null)}>{L('Ver todo', 'Show all')}</Button>
          )}
        </div>
        <div className="flex gap-1.5">
          <select value={layer} onChange={e => setLayer(e.target.value)}
            className={cx(inputCls, 'cursor-pointer')} aria-label={L('Capa', 'Layer')}>
            {['episodic', 'semantic', 'procedural', 'project'].map(name => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
          <input value={newText} onChange={e => setNewText(e.target.value)}
            placeholder={L('Enseñar algo…', 'Teach something…')} className={cx(inputCls, 'flex-1')} />
          <Button variant="secondary" disabled={!newText.trim()} onClick={async () => {
            const res = await window.abyss.learning.add({ layer, text: newText.trim(), source: 'manual' })
            toast(res.ok ? 'ok' : 'error', res.ok ? L('Aprendido.', 'Learned.') : res.reason ?? 'Error')
            setNewText('')
            void refresh()
          }}>{L('Enseñar', 'Teach')}</Button>
        </div>
        {shown.map(memory => (
          <div key={memory.id} className="rounded-xl border border-line p-3">
            <p className="m-0 text-[12.5px] leading-relaxed text-fg-2">
              <span className="font-mono text-[10.5px] uppercase text-accent">{memory.layer}</span>{' '}
              {memory.text}
            </p>
            <p className="m-0 pt-1 text-[11px] text-fg-4">
              {L('confianza', 'confidence')} {memory.confidence.toFixed(2)} · {L('fuente', 'source')}: {memory.source}
              {' '}· {new Date(memory.createdAt).toLocaleDateString()} · {memory.uses} {L('usos', 'uses')}
            </p>
            <div className="flex gap-1.5 pt-1.5">
              <Button variant="secondary" onClick={() => void save({
                ...state,
                memories: state.memories.map(m => (m.id === memory.id ? { ...m, archived: true } : m)),
              })}>{L('Olvidar', 'Forget')}</Button>
              <Button variant="secondary" onClick={() => seedComposer(
                `${L('Convierte esta memoria en una skill/plugin reutilizable', 'Turn this memory into a reusable skill/plugin')}:\n${memory.text}`,
              )}>{L('Crear skill', 'Make skill')}</Button>
            </div>
          </div>
        ))}
        {state.skills.length > 0 && (
          <section className="rounded-xl border border-line p-3">
            <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Skills aprendidas', 'Learned skills')}</h3>
            {state.skills.map(skill => (
              <p key={skill.id} className="m-0 py-0.5 text-[12.5px] text-fg-2">
                <b className="text-fg">{skill.name}</b> — {skill.description} ({skill.uses} {L('usos', 'uses')}, ★{skill.rating})
              </p>
            ))}
          </section>
        )}
        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer text-[12.5px] font-semibold text-fg">
            {L('Registro de auditoría', 'Audit log')}
          </summary>
          {state.audit.slice(-20).reverse().map((row, i) => (
            <p key={i} className="m-0 py-0.5 font-mono text-[11px] text-fg-3">
              {new Date(row.at).toLocaleString()} — {row.action}
            </p>
          ))}
        </details>
      </div>
    </div>
  )
}
