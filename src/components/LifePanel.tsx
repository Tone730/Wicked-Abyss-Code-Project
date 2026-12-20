import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface LifeData {
  events: { id: string; title: string; date: string; time: string }[]
  tasks: { id: string; title: string; done: boolean; due: string }[]
  notes: { id: string; title: string; body: string; updatedAt: number }[]
  habits: { id: string; name: string; days: string[] }[]
  journal: { id: string; date: string; body: string }[]
  goals: { id: string; title: string; progress: number }[]
  contacts: { id: string; name: string; email: string; phone: string }[]
}

const today = () => new Date().toISOString().slice(0, 10)

export function LifePanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const seedComposer = useApp(s => s.seedComposer)
  const [section, setSection] = useState<'today' | 'docs' | 'board'>('today')
  const [data, setData] = useState<LifeData | null>(null)
  const [taskTitle, setTaskTitle] = useState('')
  const [eventTitle, setEventTitle] = useState('')
  const [habitName, setHabitName] = useState('')
  const [journal, setJournal] = useState('')
  const [goalTitle, setGoalTitle] = useState('')
  const [csv, setCsv] = useState('name,amount\nExample,100')
  const [slides, setSlides] = useState('# Title\n- point one\n- point two\n---\n# Next slide\n- more')
  const [mind, setMind] = useState('Center\n  Branch A\n    Leaf 1\n  Branch B\n    Leaf 2')
  const [pdfFile, setPdfFile] = useState('')
  const [out, setOut] = useState('')
  const [presets, setPresets] = useState<{ id: string; name: string; note: string; docs: string }[]>([])
  const boardRef = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)

  useEffect(() => {
    void window.abyss.life.load().then(rows => setData(rows as LifeData))
    void window.abyss.life.presets().then(rows => setPresets(rows as typeof presets))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (next: LifeData) => {
    setData(next)
    await window.abyss.life.save(next)
  }

  if (!data) return <p className="p-3 text-[12.5px] text-fg-3">{L('Cargando…', 'Loading…')}</p>

  const csvRows = csv.trim().split('\n').map(row => row.split(','))

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[170px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['today', L('Hoy', 'Today')],
          ['docs', L('Documentos', 'Documents')],
          ['board', L('Pizarra', 'Whiteboard')],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          {L('Correo IMAP: conector en Toolbox con tus credenciales cifradas.',
             'IMAP email: Toolbox connector with your encrypted credentials.')}
        </p>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'today' && (
          <div className="grid grid-cols-2 gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Tareas', 'Tasks')}</h3>
              <div className="flex gap-1.5">
                <input value={taskTitle} onChange={e => setTaskTitle(e.target.value)}
                  placeholder={L('Nueva tarea', 'New task')} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" disabled={!taskTitle.trim()} onClick={() => {
                  void save({ ...data, tasks: [...data.tasks, { id: crypto.randomUUID(), title: taskTitle.trim(), done: false, due: today() }] })
                  setTaskTitle('')
                }}>+</Button>
              </div>
              {data.tasks.map(task => (
                <label key={task.id} className="flex cursor-pointer items-center gap-2 py-1 text-[12.5px] text-fg-2">
                  <input type="checkbox" checked={task.done} className="accent-[#7b3ff2]"
                    onChange={() => void save({
                      ...data,
                      tasks: data.tasks.map(t => (t.id === task.id ? { ...t, done: !t.done } : t)),
                    })} />
                  <span className={task.done ? 'text-fg-4 line-through' : ''}>{task.title}</span>
                </label>
              ))}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Calendario', 'Calendar')}</h3>
              <div className="flex gap-1.5">
                <input value={eventTitle} onChange={e => setEventTitle(e.target.value)}
                  placeholder={L('Evento de hoy', "Today's event")} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" disabled={!eventTitle.trim()} onClick={() => {
                  void save({ ...data, events: [...data.events, { id: crypto.randomUUID(), title: eventTitle.trim(), date: today(), time: '' }] })
                  setEventTitle('')
                }}>+</Button>
              </div>
              {data.events.slice(-8).map(event => (
                <p key={event.id} className="m-0 py-1 text-[12.5px] text-fg-2">
                  <span className="font-mono text-[11px] text-fg-4">{event.date}</span> {event.title}
                </p>
              ))}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Hábitos', 'Habits')}</h3>
              <div className="flex gap-1.5">
                <input value={habitName} onChange={e => setHabitName(e.target.value)}
                  placeholder={L('Nuevo hábito', 'New habit')} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" disabled={!habitName.trim()} onClick={() => {
                  void save({ ...data, habits: [...data.habits, { id: crypto.randomUUID(), name: habitName.trim(), days: [] }] })
                  setHabitName('')
                }}>+</Button>
              </div>
              {data.habits.map(habit => {
                const doneToday = habit.days.includes(today())
                return (
                  <div key={habit.id} className="flex items-center gap-2 py-1">
                    <span className="flex-1 text-[12.5px] text-fg-2">{habit.name}</span>
                    <span className="font-mono text-[11px] text-fg-4">{habit.days.length}d</span>
                    <Button variant={doneToday ? 'primary' : 'secondary'} onClick={() => void save({
                      ...data,
                      habits: data.habits.map(h => h.id === habit.id
                        ? { ...h, days: doneToday ? h.days.filter(d => d !== today()) : [...h.days, today()] }
                        : h),
                    })}>{doneToday ? '✓' : L('Hoy', 'Today')}</Button>
                  </div>
                )
              })}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Metas', 'Goals')}</h3>
              <div className="flex gap-1.5">
                <input value={goalTitle} onChange={e => setGoalTitle(e.target.value)}
                  placeholder={L('Nueva meta', 'New goal')} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" disabled={!goalTitle.trim()} onClick={() => {
                  void save({ ...data, goals: [...data.goals, { id: crypto.randomUUID(), title: goalTitle.trim(), progress: 0 }] })
                  setGoalTitle('')
                }}>+</Button>
              </div>
              {data.goals.map(goal => (
                <div key={goal.id} className="py-1">
                  <p className="m-0 text-[12.5px] text-fg-2">{goal.title} · {goal.progress}%</p>
                  <input type="range" min={0} max={100} value={goal.progress} className="w-full accent-[#7b3ff2]"
                    aria-label={goal.title}
                    onChange={e => void save({
                      ...data,
                      goals: data.goals.map(g => (g.id === goal.id ? { ...g, progress: Number(e.target.value) } : g)),
                    })} />
                </div>
              ))}
            </section>
            <section className="col-span-2 rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Diario', 'Journal')}</h3>
              <textarea value={journal} onChange={e => setJournal(e.target.value)} rows={3}
                placeholder={L('Escribe tu día…', 'Write your day…')} className={areaCls} />
              <div className="flex gap-1.5 pt-2">
                <Button variant="primary" disabled={!journal.trim()} onClick={() => {
                  void save({ ...data, journal: [...data.journal, { id: crypto.randomUUID(), date: today(), body: journal.trim() }] })
                  setJournal('')
                }}>{L('Guardar entrada', 'Save entry')}</Button>
                <Button variant="secondary" disabled={!journal.trim()} onClick={() => seedComposer(
                  `${L('Reflexiona conmigo sobre esta entrada de diario, con cariño y sin juzgar', 'Reflect with me on this journal entry, warmly and without judgment')}:\n${journal}`,
                )}>{L('Reflexión IA', 'AI reflection')}</Button>
              </div>
              {data.journal.slice(-3).reverse().map(entry => (
                <p key={entry.id} className="m-0 pt-2 text-[12.5px] leading-relaxed text-fg-2">
                  <span className="font-mono text-[11px] text-fg-4">{entry.date}</span> {entry.body}
                </p>
              ))}
            </section>
          </div>
        )}

        {section === 'docs' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">PDF {L('herramientas', 'toolkit')}</h3>
              <div className="flex flex-wrap gap-1.5">
                <input value={pdfFile} onChange={e => setPdfFile(e.target.value)}
                  placeholder={L('Ruta del PDF', 'PDF path')} className={cx(inputCls, 'w-80')} />
                <Button variant="secondary" disabled={!pdfFile} onClick={async () => {
                  const res = await window.abyss.life.pdfInfo(pdfFile)
                  setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
                }}>{L('Info', 'Info')}</Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Une/divide/rota/firma este PDF con qpdf o pypdf y dime el resultado: ',
                  'Merge/split/rotate/sign this PDF with qpdf or pypdf and report back: ',
                ) + pdfFile)}>{L('Operar con agente', 'Operate with agent')}</Button>
              </div>
              {out && <pre className="m-0 pt-2 whitespace-pre-wrap text-[12px] text-fg-2">{out}</pre>}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Hoja de cálculo (CSV)', 'Spreadsheet (CSV)')}</h3>
              <textarea value={csv} onChange={e => setCsv(e.target.value)} rows={4}
                className={cx(areaCls, 'font-mono text-[11.5px]')} />
              <table className="mt-2 w-full border-collapse text-[12px]">
                <tbody>
                  {csvRows.map((row, i) => (
                    <tr key={i}>
                      {row.map((cell, j) => (
                        <td key={j} className={cx('border border-line px-2 py-1', i === 0 ? 'font-semibold text-fg' : 'text-fg-2')}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                `${L('Analiza esta hoja y crea un XLSX con gráficos', 'Analyze this sheet and create an XLSX with charts')}:\n${csv}`,
              )}>{L('Analizar + XLSX', 'Analyze + XLSX')}</Button>
            </section>
            <div className="grid grid-cols-2 gap-3">
              <section className="rounded-xl border border-line p-3">
                <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Presentación', 'Presentation')}</h3>
                <textarea value={slides} onChange={e => setSlides(e.target.value)} rows={5} className={areaCls} />
                <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                  `${L('Convierte esto en una presentación HTML bonita y ábrela', 'Turn this into a beautiful HTML presentation and open it')}:\n${slides}`,
                )}>{L('Generar slides', 'Generate slides')}</Button>
              </section>
              <section className="rounded-xl border border-line p-3">
                <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Mapa mental', 'Mind map')}</h3>
                <textarea value={mind} onChange={e => setMind(e.target.value)} rows={5}
                  className={cx(areaCls, 'font-mono text-[11.5px]')} />
                <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                  `${L('Dibuja este mapa mental como Mermaid mindmap', 'Render this as a Mermaid mindmap')}:\n${mind}`,
                )}>{L('Dibujar', 'Render')}</Button>
              </section>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {presets.map(preset => (
                <div key={preset.id} className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">{preset.name}</p>
                  <p className="m-0 py-1 text-[12px] text-fg-3">{preset.note}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4">{preset.docs}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'board' && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1.5">
              <Button variant="secondary" onClick={() => {
                const canvas = boardRef.current
                const ctx = canvas?.getContext('2d')
                if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height)
              }}>{L('Limpiar', 'Clear')}</Button>
              <Button variant="secondary" onClick={() => {
                const canvas = boardRef.current
                if (!canvas) return
                const a = document.createElement('a')
                a.href = canvas.toDataURL('image/png')
                a.download = 'whiteboard.png'
                a.click()
              }}>{L('Exportar PNG', 'Export PNG')}</Button>
            </div>
            <canvas
              ref={boardRef}
              width={900}
              height={420}
              className="w-full cursor-crosshair rounded-xl border border-line bg-white"
              onMouseDown={e => {
                drawing.current = true
                const ctx = boardRef.current?.getContext('2d')
                if (ctx) { ctx.beginPath(); ctx.moveTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY) }
              }}
              onMouseMove={e => {
                if (!drawing.current) return
                const ctx = boardRef.current?.getContext('2d')
                if (!ctx) return
                ctx.strokeStyle = '#1a0533'
                ctx.lineWidth = 3
                ctx.lineCap = 'round'
                ctx.lineTo(e.nativeEvent.offsetX, e.nativeEvent.offsetY)
                ctx.stroke()
              }}
              onMouseUp={() => { drawing.current = false }}
              onMouseLeave={() => { drawing.current = false }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
