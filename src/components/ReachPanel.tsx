import { useCallback, useEffect, useRef, useState } from 'react'
import type { RouterRule } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string
type SubTab = 'router' | 'research' | 'learn' | 'more'

/** Reach: smart router/offline, research+meeting, learning, crypto/a11y/collab. */
export function ReachPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [tab, setTab] = useState<SubTab>('router')
  const tabs: { id: SubTab; label: string }[] = [
    { id: 'router', label: L('Router inteligente', 'Smart router') },
    { id: 'research', label: L('Investigación', 'Research') },
    { id: 'learn', label: L('Aprender', 'Learn') },
    { id: 'more', label: L('Más', 'More') },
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
        {tab === 'router' && <RouterView L={L} />}
        {tab === 'research' && <ResearchView L={L} />}
        {tab === 'learn' && <LearnView L={L} />}
        {tab === 'more' && <MoreView L={L} />}
      </div>
    </div>
  )
}

function RouterView({ L }: { L: L }) {
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const models = useApp(s => s.models)
  const [rules, setRules] = useState<RouterRule[]>([])
  const [testPrompt, setTestPrompt] = useState('')
  const [route, setRoute] = useState('')
  const [cache, setCache] = useState(0)
  const [queue, setQueue] = useState<{ id: string; prompt: string; at: number }[]>([])
  const [queueText, setQueueText] = useState('')

  const refresh = useCallback(async () => {
    const [ruleList, stats, queued] = await Promise.all([
      window.abyss.reach.routerRules(),
      window.abyss.reach.cacheStats(),
      window.abyss.reach.queue(),
    ])
    setRules(ruleList)
    setCache(stats.entries)
    setQueue(queued)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const save = (next: RouterRule[]) => {
    setRules(next)
    void window.abyss.reach.routerSave(next)
  }

  const toggles: { label: string; field: 'routerEnabled' | 'offlineMode'; hint: string }[] = [
    {
      label: L('Router inteligente', 'Smart router'), field: 'routerEnabled',
      hint: L('Elige modelo por reglas/tarea/coste. Apagado por defecto.', 'Picks a model by rules/task/cost. Off by default.'),
    },
    {
      label: L('Modo offline', 'Offline mode'), field: 'offlineMode',
      hint: L('Solo modelos locales; encola prompts para la nube.', 'Local models only; queue cloud prompts for later.'),
    },
  ]

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[380px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        {toggles.map(row => (
          <div key={row.field}>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-[12.5px] font-medium text-fg">{row.label}</span>
              <Toggle
                checked={settings?.[row.field] ?? false}
                label={row.label}
                onChange={value => void updateSettings({ [row.field]: value })}
              />
            </div>
            <p className="m-0 pt-0.5 text-[11px] text-fg-4">{row.hint}</p>
          </div>
        ))}
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Reglas de enrutado', 'Routing rules')}</h3>
          {rules.map(rule => (
            <div key={rule.id} className="mb-1.5 rounded-xl border border-line p-2.5">
              <div className="flex items-center gap-2">
                <input
                  value={rule.name}
                  onChange={e => save(rules.map(r => r.id === rule.id ? { ...r, name: e.target.value } : r))}
                  className={cx(inputCls, 'flex-1')}
                  aria-label={L('Nombre de regla', 'Rule name')}
                />
                <Toggle
                  checked={rule.enabled}
                  label={rule.name}
                  onChange={value => save(rules.map(r => r.id === rule.id ? { ...r, enabled: value } : r))}
                />
              </div>
              <input
                value={rule.pattern}
                onChange={e => save(rules.map(r => r.id === rule.id ? { ...r, pattern: e.target.value } : r))}
                placeholder="regex"
                spellCheck={false}
                className={cx(inputCls, 'mt-1.5 w-full font-mono')}
                aria-label="Pattern"
              />
              <select
                value={rule.model}
                onChange={e => save(rules.map(r => r.id === rule.id ? { ...r, model: e.target.value } : r))}
                className={cx(inputCls, 'mt-1.5 w-full cursor-pointer')}
                aria-label={L('Modelo destino', 'Target model')}
              >
                <option value="">{L('— elige modelo —', '— pick a model —')}</option>
                {models.slice(0, 120).map(model => (
                  <option key={model.id} value={model.id}>{model.label}</option>
                ))}
              </select>
            </div>
          ))}
          <Button
            variant="ghost"
            onClick={() => save([...rules, {
              id: Math.random().toString(36).slice(2), name: 'Rule', pattern: '', model: '', enabled: true,
            }])}
          >
            + {L('Añadir regla', 'Add rule')}
          </Button>
        </section>
        <section>
          <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Caché semántica', 'Semantic cache')}</h3>
          <p className="m-0 text-[11.5px] text-fg-4">
            {cache} {L('respuestas guardadas para ahorrar tokens en preguntas repetidas.', 'saved answers to save tokens on repeated questions.')}
          </p>
          <Button variant="ghost" onClick={async () => setCache((await window.abyss.reach.cacheClear()).entries)}>
            {L('Vaciar caché', 'Clear cache')}
          </Button>
        </section>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Probar enrutado', 'Test routing')}</h3>
          <div className="flex gap-1.5">
            <input
              value={testPrompt}
              onChange={e => setTestPrompt(e.target.value)}
              placeholder={L('Escribe un prompt…', 'Type a prompt…')}
              className={cx(inputCls, 'flex-1')}
            />
            <Button
              variant="primary"
              onClick={async () => {
                const result = await window.abyss.reach.route(testPrompt)
                setRoute(`${result.model} — ${result.reason}`)
              }}
            >
              {L('Enrutar', 'Route')}
            </Button>
          </div>
          {route && <p className="m-0 pt-2 font-mono text-[12px] text-accent-light">{route}</p>}
        </section>
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Cola offline', 'Offline queue')} · {queue.length}</h3>
          <div className="flex gap-1.5">
            <input
              value={queueText}
              onChange={e => setQueueText(e.target.value)}
              placeholder={L('Prompt para cuando vuelva la conexión…', 'Prompt for when you are back online…')}
              className={cx(inputCls, 'flex-1')}
            />
            <Button
              variant="secondary"
              disabled={!queueText.trim()}
              onClick={async () => { setQueue(await window.abyss.reach.queueAdd(queueText)); setQueueText('') }}
            >
              {L('Encolar', 'Queue')}
            </Button>
            <Button variant="ghost" onClick={async () => setQueue(await window.abyss.reach.queueClear())}>
              {L('Vaciar', 'Clear')}
            </Button>
          </div>
          {queue.map(item => (
            <p key={item.id} className="m-0 border-b border-line/50 py-1.5 text-[12px] text-fg-3">
              {item.prompt} <span className="text-fg-4">· {new Date(item.at).toLocaleString()}</span>
            </p>
          ))}
        </section>
      </div>
    </div>
  )
}

function ResearchView({ L }: { L: L }) {
  const toast = useApp(s => s.toast)
  const [topic, setTopic] = useState('')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState(false)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (res.ok) setOutput(res.text ?? '')
    else toast('error', res.error ?? 'Error')
  }

  const toggleRecording = async () => {
    if (recording) {
      recorderRef.current?.stop()
      setRecording(false)
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = e => chunksRef.current.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop())
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' })
        void blob.arrayBuffer().then(async buffer => {
          const bytes = new Uint8Array(buffer)
          let binary = ''
          bytes.forEach(byte => { binary += String.fromCharCode(byte) })
          await run(() => window.abyss.reach.meeting(btoa(binary), blob.type))
        })
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
    } catch {
      toast('error', L('Sin acceso al micrófono.', 'No microphone access.'))
    }
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col gap-3 border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Modo investigación', 'Research mode')}</h3>
          <input
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder={L('Tema a investigar…', 'Topic to research…')}
            className={cx(inputCls, 'w-full')}
          />
          <div className="flex gap-1.5 pt-1.5">
            <Button variant="primary" disabled={busy || !topic.trim()} onClick={() => void run(() => window.abyss.reach.research(topic))}>
              {busy ? <Spinner size={13} /> : null} {L('Investigar con citas', 'Research with citations')}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => window.abyss.reach.news())}>
              {L('Noticias', 'News')}
            </Button>
          </div>
          <p className="m-0 pt-1 text-[11px] text-fg-4">
            {L('Fuentes: Wikipedia + RSS de noticias, síntesis con citas [1][2].',
              'Sources: Wikipedia + news RSS, synthesized with [1][2] citations.')}
          </p>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Notas de reunión', 'Meeting notes')}</h3>
          <Button variant={recording ? 'primary' : 'secondary'} onClick={() => void toggleRecording()}>
            {recording ? L('■ Detener y resumir', '■ Stop & summarize') : L('● Grabar reunión', '● Record meeting')}
          </Button>
          <p className="m-0 pt-1 text-[11px] leading-relaxed text-fg-4">
            {L('Transcribe con tu Whisper configurado y resume: decisiones y acciones.',
              'Transcribes with your configured Whisper and summarizes: decisions and action items.')}
          </p>
        </section>
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Grabación de pantalla', 'Screen recording')}</h3>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
                const recorder = new MediaRecorder(stream)
                const chunks: Blob[] = []
                recorder.ondataavailable = e => chunks.push(e.data)
                recorder.onstop = () => {
                  stream.getTracks().forEach(track => track.stop())
                  const blob = new Blob(chunks, { type: 'video/webm' })
                  const link = document.createElement('a')
                  link.href = URL.createObjectURL(blob)
                  link.download = 'abysscode-demo.webm'
                  link.click()
                }
                recorder.start()
                toast('ok', L('Grabando… detén el compartir pantalla para guardar el vídeo. Activa TTS para narración IA.',
                  'Recording… stop sharing to save the video. Enable TTS for AI narration.'))
              } catch {
                toast('error', L('Grabación cancelada.', 'Recording cancelled.'))
              }
            }}
          >
            {L('Grabar demo/tutorial', 'Record demo/tutorial')}
          </Button>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 text-[12.5px] leading-relaxed text-fg-2">
        {busy ? '…' : output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}

function LearnView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const toast = useApp(s => s.toast)
  const seedComposer = useApp(s => s.seedComposer)
  const [topic, setTopic] = useState('')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)

  const generate = async (kind: 'tutorial' | 'quiz' | 'interview' | 'socratic') => {
    if (kind === 'socratic') {
      seedComposer(`${L('Actúa como tutor socrático sobre', 'Act as a Socratic tutor about')} ${topic || L('este proyecto', 'this project')}: ${L('hazme una pregunta cada vez y guíame para descubrir cómo funciona.', 'ask me one question at a time and guide me to discover how it works.')}`)
      toast('ok', L('Tutor listo en el compositor.', 'Tutor ready in the composer.'))
      return
    }
    setBusy(true)
    const res = await window.abyss.reach.learning(workspace, kind, topic)
    setBusy(false)
    if (res.ok) setOutput(res.text ?? '')
    else toast('error', res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[300px] shrink-0 flex-col gap-2 border-r border-line p-3">
        <h3 className="m-0 text-[12.5px] font-semibold text-fg">{L('Centro de aprendizaje', 'Learning center')}</h3>
        <input
          value={topic}
          onChange={e => setTopic(e.target.value)}
          placeholder={L('Tema (vacío = este proyecto)', 'Topic (empty = this project)')}
          className={inputCls}
        />
        {([
          ['tutorial', L('Tutorial práctico', 'Hands-on tutorial')],
          ['quiz', L('Quiz (10 preguntas)', 'Quiz (10 questions)')],
          ['interview', L('Preparar entrevista', 'Interview prep')],
          ['socratic', L('Tutor socrático / rubber-duck', 'Socratic / rubber-duck tutor')],
        ] as const).map(([kind, label]) => (
          <Button key={kind} variant="secondary" disabled={busy} onClick={() => void generate(kind)}>
            {label}
          </Button>
        ))}
        <p className="m-0 pt-1 text-[11px] leading-relaxed text-fg-4">
          {L('Generado desde los archivos reales de tu proyecto abierto.',
            'Generated from the real files of your open project.')}
        </p>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 text-[12.5px] leading-relaxed text-fg-2">
        {busy ? '…' : output || L('El material aparece aquí.', 'Material appears here.')}
      </pre>
    </div>
  )
}

function MoreView({ L }: { L: L }) {
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const chat = useApp(s => s.chat)
  const [output, setOutput] = useState('')
  const [address, setAddress] = useState('')
  const [abi, setAbi] = useState({ types: 'address,uint256', values: '', data: '' })
  const [collab, setCollab] = useState<{ running: boolean; url: string; comments: { at: number; name: string; text: string }[] }>({
    running: false, url: '', comments: [],
  })

  const refreshCollab = useCallback(async () => setCollab(await window.abyss.reach.collabState()), [])
  useEffect(() => { void refreshCollab() }, [refreshCollab])

  const run = async (fn: () => Promise<{ ok: boolean; text?: string; error?: string }>) => {
    const res = await fn()
    if (res.ok) setOutput(res.text ?? '')
    else toast('error', res.error ?? 'Error')
  }

  const a11yToggles: { label: string; field: 'highContrast' | 'dyslexiaFont' }[] = [
    { label: L('Tema de alto contraste', 'High-contrast theme'), field: 'highContrast' },
    { label: L('Fuente amigable con dislexia', 'Dyslexia-friendly font'), field: 'dyslexiaFont' },
  ]

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[360px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-3">
        <section>
          <h3 className="m-0 pb-1.5 text-[12.5px] font-semibold text-fg">{L('Accesibilidad', 'Accessibility')}</h3>
          {a11yToggles.map(row => (
            <div key={row.field} className="flex items-center gap-2 py-1">
              <span className="flex-1 text-[12.5px] text-fg-2">{row.label}</span>
              <Toggle
                checked={settings?.[row.field] ?? false}
                label={row.label}
                onChange={value => void updateSettings({ [row.field]: value })}
              />
            </div>
          ))}
          <p className="m-0 py-1 text-[11px] leading-relaxed text-fg-4">
            {L('Atajos: Ctrl+K paleta · Ctrl+N nuevo chat · Ctrl+H historial · Ctrl+B navegador · Ctrl+` panel · Ctrl+, ajustes. Navegación completa por teclado con foco visible.',
              'Shortcuts: Ctrl+K palette · Ctrl+N new chat · Ctrl+H history · Ctrl+B browser · Ctrl+` panel · Ctrl+, settings. Full keyboard navigation with visible focus.')}
          </p>
          <Button variant="secondary" onClick={async () => setOutput(await window.abyss.reach.a11yAudit(workspace))}>
            {L('Auditar etiquetas del código', 'Audit code labels')}
          </Button>
        </section>
        <section>
          <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Cripto dev (solo lectura)', 'Crypto dev (read-only)')}</h3>
          <div className="flex gap-1.5">
            <input value={address} onChange={e => setAddress(e.target.value)} placeholder="0x…" spellCheck={false} className={cx(inputCls, 'flex-1 font-mono')} />
            <Button variant="secondary" onClick={() => void run(() => window.abyss.reach.wallet(address))}>
              {L('Saldo + gas', 'Balance + gas')}
            </Button>
          </div>
          <input value={abi.types} onChange={e => setAbi({ ...abi, types: e.target.value })} className={cx(inputCls, 'mt-1.5 w-full font-mono')} aria-label="ABI types" />
          <input value={abi.values} onChange={e => setAbi({ ...abi, values: e.target.value })} placeholder={L('valores separados por coma', 'comma-separated values')} className={cx(inputCls, 'mt-1.5 w-full font-mono')} aria-label="ABI values" />
          <input value={abi.data} onChange={e => setAbi({ ...abi, data: e.target.value })} placeholder="0x data" className={cx(inputCls, 'mt-1.5 w-full font-mono')} aria-label="ABI data" />
          <div className="flex gap-1.5 pt-1.5">
            <Button variant="ghost" onClick={() => void run(() => window.abyss.reach.abi('encode', abi.types, abi.values, ''))}>
              ABI encode
            </Button>
            <Button variant="ghost" onClick={() => void run(() => window.abyss.reach.abi('decode', abi.types, '', abi.data))}>
              ABI decode
            </Button>
          </div>
          <p className="m-0 pt-1 text-[11px] text-fg-4">
            {L('Sin claves privadas, sin firmar, sin trading. Fuente de contratos: preset Etherscan en Toolbox.',
              'No private keys, no signing, no trading. Contract source: Etherscan preset in Toolbox.')}
          </p>
        </section>
        <section>
          <div className="flex items-center gap-2 pb-1">
            <h3 className="m-0 flex-1 text-[12.5px] font-semibold text-fg">{L('Sesión colaborativa (LAN)', 'Collaborative session (LAN)')}</h3>
            <Toggle
              checked={settings?.collabEnabled ?? false}
              label={L('Sesión colaborativa', 'Collaborative session')}
              onChange={async value => {
                await updateSettings({ collabEnabled: value })
                if (value) {
                  const snapshot = (chat?.messages ?? [])
                    .map(m => `${m.role}: ${m.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n')}`)
                    .join('\n\n')
                    .slice(0, 20000) || L('Sesión vacía', 'Empty session')
                  await window.abyss.reach.collabStart(snapshot)
                  setTimeout(() => void refreshCollab(), 300)
                } else {
                  setCollab(await window.abyss.reach.collabStop())
                }
              }}
            />
          </div>
          <p className="m-0 text-[11px] leading-relaxed text-fg-4">
            {L('Apagado por defecto. Invitados en tu Wi-Fi pueden ver la sesión y comentar con el enlace con token.',
              'Off by default. Guests on your Wi-Fi can view the session and comment via the token link.')}
          </p>
          {collab.running && <p className="m-0 break-all pt-1 font-mono text-[11px] text-accent-light">{collab.url}</p>}
          <Button variant="ghost" onClick={() => void refreshCollab()}>{L('Ver comentarios', 'View comments')}</Button>
          {collab.comments.map((comment, i) => (
            <p key={i} className="m-0 border-b border-line/50 py-1 text-[12px] text-fg-3">
              <b className="text-fg-2">{comment.name}</b>: {comment.text}
            </p>
          ))}
        </section>
        <section>
          <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('GPU en la nube + casa inteligente', 'Cloud GPU + smart home')}</h3>
          <p className="m-0 text-[11.5px] leading-relaxed text-fg-4">
            {L('Presets RunPod, Vast.ai, Lambda y Home Assistant en el panel Toolbox (con tus claves, cifradas).',
              'RunPod, Vast.ai, Lambda and Home Assistant presets live in the Toolbox panel (your keys, encrypted).')}
          </p>
        </section>
      </div>
      <pre className="m-0 min-w-0 flex-1 overflow-auto whitespace-pre-wrap px-4 py-3 font-mono text-[11.5px] leading-relaxed text-fg-2">
        {output || L('El resultado aparece aquí.', 'Output appears here.')}
      </pre>
    </div>
  )
}
