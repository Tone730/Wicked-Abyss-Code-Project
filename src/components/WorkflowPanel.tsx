import { useCallback, useEffect, useState } from 'react'
import type { ParallelResult, ProfileInfo, ScheduledTask, TestRunResult } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Trash } from './icons'
import { Button, ConfirmButton, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string
type SubTab = 'parallel' | 'tasks' | 'tests' | 'backup'

/** Workflow panel: parallel model runs, scheduled tasks, tests, backup/profiles. */
export function WorkflowPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('parallel')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'parallel', label: L('Comparar modelos', 'Compare models') },
    { id: 'tasks', label: L('Tareas programadas', 'Scheduled tasks') },
    { id: 'tests', label: 'Tests' },
    { id: 'backup', label: L('Copia y perfiles', 'Backup & profiles') },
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
        {tab === 'parallel' && <ParallelView L={L} />}
        {tab === 'tasks' && <TasksView L={L} />}
        {tab === 'tests' && <TestsView L={L} />}
        {tab === 'backup' && <BackupView L={L} />}
      </div>
    </div>
  )
}

function ParallelView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const models = useApp(s => s.models)
  const settings = useApp(s => s.settings)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [prompt, setPrompt] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [results, setResults] = useState<ParallelResult[]>([])
  const [winner, setWinner] = useState<string>('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (picked.length === 0 && settings?.model) setPicked([settings.model])
  }, [settings, picked.length])

  const toggle = (id: string) =>
    setPicked(prev => prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id].slice(-3))

  const run = async () => {
    setBusy(true)
    setResults([])
    setWinner('')
    const res = await window.abyss.workflow.parallel(workspace, prompt, picked)
    setBusy(false)
    if (res.ok && res.results) setResults(res.results)
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col gap-2 border-r border-line p-3">
        <p className="m-0 text-[12px] leading-relaxed text-fg-3">
          {L('El mismo prompt en 2–3 modelos a la vez. Elige el ganador y sigue en el chat.',
            'The same prompt on 2–3 models at once. Pick the winner and continue in chat.')}
        </p>
        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          rows={5}
          placeholder={L('Prompt para comparar…', 'Prompt to compare…')}
          className={areaCls}
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          {models.slice(0, 80).map(model => (
            <label key={model.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-fg-2 hover:bg-hover">
              <input
                type="checkbox"
                checked={picked.includes(model.id)}
                onChange={() => toggle(model.id)}
                className="accent-[#7b3ff2]"
              />
              <span className="min-w-0 flex-1 truncate">{model.label}</span>
            </label>
          ))}
          {models.length === 0 && (
            <p className="m-0 px-2 text-[12px] text-fg-4">{L('Conecta un modelo primero.', 'Connect a model first.')}</p>
          )}
        </div>
        <Button variant="primary" disabled={busy || picked.length < 2 || !prompt.trim()} onClick={() => void run()}>
          {busy ? <Spinner size={13} /> : null} {L(`Comparar (${picked.length})`, `Compare (${picked.length})`)}
        </Button>
      </div>
      <div className="grid min-w-0 flex-1 grid-cols-3 gap-2 overflow-y-auto p-3">
        {results.map(result => (
          <div
            key={result.model}
            className={cx(
              'flex min-h-0 flex-col rounded-xl border p-3',
              winner === result.model ? 'border-accent bg-accent-soft' : 'border-line',
            )}
          >
            <p className="m-0 truncate font-mono text-[11.5px] font-semibold text-fg">{result.model}</p>
            <p className="m-0 pb-2 text-[11px] text-fg-4">
              {(result.ms / 1000).toFixed(1)}s · {result.tokensIn}→{result.tokensOut} tokens
            </p>
            <div className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-2">
              {result.error ? <span className="text-danger">{result.error}</span> : result.text}
            </div>
            {!result.error && (
              <Button
                variant={winner === result.model ? 'primary' : 'secondary'}
                className="mt-2"
                onClick={() => {
                  setWinner(result.model)
                  seedComposer(`${L('Continúa desde esta respuesta ganadora', 'Continue from this winning answer')} (${result.model}):\n\n${result.text}\n\n`)
                  toast('ok', L('Ganador listo en el compositor.', 'Winner is ready in the composer.'))
                }}
              >
                {L('Elegir ganador', 'Pick winner')}
              </Button>
            )}
          </div>
        ))}
        {results.length === 0 && !busy && (
          <p className="m-0 text-[12.5px] text-fg-4">{L('Los resultados aparecen lado a lado.', 'Results appear side by side.')}</p>
        )}
      </div>
    </div>
  )
}

function TasksView({ L }: { L: L }) {
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const [tasks, setTasks] = useState<ScheduledTask[]>([])
  const [name, setName] = useState('')
  const [cron, setCron] = useState('0 9 * * 1-5')
  const [prompt, setPrompt] = useState('')

  const refresh = useCallback(async () => setTasks(await window.abyss.workflow.tasks()), [])
  useEffect(() => { void refresh() }, [refresh])

  const add = async () => {
    const res = await window.abyss.workflow.taskAdd(name, cron, prompt, settings?.model ?? '')
    if (res.ok && res.tasks) {
      setTasks(res.tasks)
      setName('')
      setPrompt('')
    } else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col gap-2 border-r border-line p-3">
        <div className="flex items-center gap-2">
          <p className="m-0 flex-1 text-[12.5px] text-fg-2">{L('Tareas programadas', 'Scheduled tasks')}</p>
          <Toggle
            checked={settings?.scheduledTasksEnabled ?? false}
            label={L('Tareas programadas', 'Scheduled tasks')}
            onChange={value => void updateSettings({ scheduledTasksEnabled: value })}
          />
        </div>
        <p className="m-0 text-[11.5px] leading-relaxed text-fg-4">
          {L('Apagado por defecto. Cada tarea abre un chat nuevo con las reglas de aprobación normales.',
            'Off by default. Each task opens a fresh chat under the normal approval rules.')}
        </p>
        <input value={name} onChange={e => setName(e.target.value)} placeholder={L('Nombre', 'Name')} className={inputCls} />
        <input value={cron} onChange={e => setCron(e.target.value)} placeholder="0 9 * * 1-5" spellCheck={false} className={cx(inputCls, 'font-mono')} />
        <textarea
          value={prompt}
          onChange={e => setPrompt(e.target.value)}
          rows={4}
          placeholder={L('Prompt que se ejecutará…', 'Prompt to run…')}
          className={areaCls}
        />
        <Button variant="primary" disabled={!prompt.trim()} onClick={() => void add()}>
          {L('Añadir tarea', 'Add task')}
        </Button>
      </div>
      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {tasks.map(task => (
          <div key={task.id} className="mb-2 rounded-xl border border-line p-3">
            <p className="m-0 flex items-center gap-2 text-[13px] font-medium text-fg">
              <span className="min-w-0 flex-1 truncate">{task.name}</span>
              <span className="font-mono text-[11px] text-fg-4">{task.cron}</span>
              <Toggle
                checked={task.enabled}
                label={task.name}
                onChange={async value => setTasks(await window.abyss.workflow.taskUpdate(task.id, { enabled: value }))}
              />
              <ConfirmButton
                label={L('Eliminar', 'Delete')}
                confirmLabel={L('¿Seguro?', 'Sure?')}
                onConfirm={async () => setTasks(await window.abyss.workflow.taskRemove(task.id))}
              >
                <Trash size={13} />
              </ConfirmButton>
            </p>
            <p className="m-0 pt-1 text-[12px] text-fg-3">{task.prompt}</p>
            <p className="m-0 pt-1 text-[11.5px] text-fg-4">
              {L('Próxima', 'Next')}: {task.nextRun ? new Date(task.nextRun).toLocaleString() : '—'}
              {task.lastResult ? ` · ${task.lastResult}` : ''}
            </p>
          </div>
        ))}
        {tasks.length === 0 && <p className="m-0 text-[12.5px] text-fg-4">{L('Sin tareas todavía.', 'No tasks yet.')}</p>}
      </div>
    </div>
  )
}

function TestsView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const seedComposer = useApp(s => s.seedComposer)
  const [detected, setDetected] = useState<{ runner: string; command: string } | null>(null)
  const [result, setResult] = useState<TestRunResult | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { void window.abyss.workflow.testsDetect(workspace).then(setDetected) }, [workspace])

  const run = async () => {
    setBusy(true)
    setResult(await window.abyss.workflow.testsRun(workspace))
    setBusy(false)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 p-3">
      <div className="flex items-center gap-2">
        <span className="text-[12.5px] text-fg-2">
          {detected
            ? `${detected.runner} · ${detected.command}`
            : L('No se detectó vitest, jest ni pytest aquí.', 'No vitest, jest or pytest detected here.')}
        </span>
        <span className="flex-1" />
        {result && (
          <span className="font-mono text-[12px] text-fg-3">
            ✓ {result.passed} · ✕ {result.failed} · exit {result.exitCode ?? '—'}
          </span>
        )}
        <Button variant="primary" disabled={busy || !detected} onClick={() => void run()}>
          {busy ? <Spinner size={13} /> : null} {L('Ejecutar tests', 'Run tests')}
        </Button>
        {result && result.failures.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => seedComposer(
              `${L('Arregla estos tests que fallan', 'Fix these failing tests')} (${result.runner}):\n\n${result.failures.join('\n')}\n\n${result.output.slice(-6000)}`,
            )}
          >
            {L('Enviar fallos al agente', 'Send failures to agent')}
          </Button>
        )}
      </div>
      {result && result.failures.length > 0 && (
        <div className="max-h-28 overflow-y-auto rounded-lg border border-danger/40 px-3 py-2">
          {result.failures.map((failure, i) => (
            <p key={i} className="m-0 truncate font-mono text-[11.5px] text-danger">{failure}</p>
          ))}
        </div>
      )}
      <pre className="m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap rounded-lg border border-line px-3 py-2 font-mono text-[11.5px] leading-relaxed text-fg-3">
        {result?.output ?? L('La salida de los tests aparece aquí.', 'Test output appears here.')}
      </pre>
    </div>
  )
}

function BackupView({ L }: { L: L }) {
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const [password, setPassword] = useState('')
  const [profiles, setProfiles] = useState<ProfileInfo[]>([])
  const [profileName, setProfileName] = useState('')

  const refresh = useCallback(async () => setProfiles(await window.abyss.workflow.profiles()), [])
  useEffect(() => { void refresh() }, [refresh])

  const notifyRows: { label: string; field: 'notifyOnFinish' | 'notifySound' | 'trayEnabled' }[] = [
    { label: L('Avisar al terminar (toast)', 'Notify when finished (toast)'), field: 'notifyOnFinish' },
    { label: L('Sonido al terminar', 'Sound when finished'), field: 'notifySound' },
    { label: L('Icono en bandeja + notificación del sistema', 'Tray icon + OS notification'), field: 'trayEnabled' },
  ]

  return (
    <div className="grid h-full min-h-0 grid-cols-3 gap-3 overflow-y-auto p-3">
      <section className="rounded-xl border border-line p-3">
        <h3 className="m-0 pb-2 text-[13px] font-semibold text-fg">{L('Notificaciones', 'Notifications')}</h3>
        {notifyRows.map(row => (
          <div key={row.field} className="flex items-center gap-2 py-1.5">
            <span className="flex-1 text-[12.5px] text-fg-2">{row.label}</span>
            <Toggle
              checked={settings?.[row.field] ?? false}
              label={row.label}
              onChange={value => void updateSettings({ [row.field]: value })}
            />
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-line p-3">
        <h3 className="m-0 pb-1 text-[13px] font-semibold text-fg">{L('Copia cifrada', 'Encrypted backup')}</h3>
        <p className="m-0 pb-2 text-[11.5px] leading-relaxed text-fg-4">
          {L('Ajustes + claves, cifrados con tu contraseña (AES-256-GCM). Nunca en claro.',
            'Settings + keys, encrypted with your password (AES-256-GCM). Never plaintext.')}
        </p>
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder={L('Contraseña (8+)', 'Password (8+)')}
          className={cx(inputCls, 'w-full')}
        />
        <div className="flex gap-1.5 pt-2">
          <Button
            variant="primary"
            disabled={password.length < 8}
            onClick={async () => {
              const res = await window.abyss.workflow.backupExport(password)
              if (res.ok) toast('ok', L('Copia guardada.', 'Backup saved.'))
              else if (res.error) toast('error', res.error)
            }}
          >
            {L('Exportar', 'Export')}
          </Button>
          <Button
            variant="secondary"
            disabled={!password}
            onClick={async () => {
              const res = await window.abyss.workflow.backupImport(password)
              if (res.ok) toast('ok', L('Copia importada. Reinicia para aplicar todo.', 'Backup imported. Restart to apply everything.'))
              else if (res.error) toast('error', res.error)
            }}
          >
            {L('Importar', 'Import')}
          </Button>
        </div>
      </section>

      <section className="rounded-xl border border-line p-3">
        <h3 className="m-0 pb-2 text-[13px] font-semibold text-fg">{L('Perfiles de ajustes', 'Settings profiles')}</h3>
        <div className="flex gap-1.5 pb-2">
          <input
            value={profileName}
            onChange={e => setProfileName(e.target.value)}
            placeholder={L('Nombre del perfil', 'Profile name')}
            className={cx(inputCls, 'flex-1')}
          />
          <Button
            variant="secondary"
            disabled={!profileName.trim()}
            onClick={async () => {
              const res = await window.abyss.workflow.profileSave(profileName)
              if (res.ok && res.profiles) { setProfiles(res.profiles); setProfileName('') }
              else toast('error', res.error ?? 'Error')
            }}
          >
            {L('Guardar', 'Save')}
          </Button>
        </div>
        {profiles.map(profile => (
          <div key={profile.name} className="flex items-center gap-2 border-b border-line/50 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] text-fg-2">{profile.name}</span>
              <span className="block truncate font-mono text-[10.5px] text-fg-4">{profile.model}</span>
            </span>
            <Button
              variant="ghost"
              onClick={async () => {
                const res = await window.abyss.workflow.profileApply(profile.name)
                toast(res.ok ? 'ok' : 'error', res.ok ? L('Perfil aplicado.', 'Profile applied.') : res.error ?? 'Error')
              }}
            >
              {L('Aplicar', 'Apply')}
            </Button>
            <ConfirmButton
              label={L('Eliminar', 'Delete')}
              confirmLabel={L('¿Seguro?', 'Sure?')}
              onConfirm={async () => setProfiles(await window.abyss.workflow.profileDelete(profile.name))}
            >
              <Trash size={13} />
            </ConfirmButton>
          </div>
        ))}
        {profiles.length === 0 && <p className="m-0 text-[12px] text-fg-4">{L('Sin perfiles todavía.', 'No profiles yet.')}</p>}
      </section>
    </div>
  )
}
