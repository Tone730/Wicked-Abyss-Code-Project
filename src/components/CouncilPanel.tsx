import { useCallback, useEffect, useState } from 'react'
import type { ContextInfo, CouncilPreset, CouncilResult } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Trash } from './icons'
import { Button, ConfirmButton, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string

/**
 * Council mode: ask 2–5 models/agents the same question with the full chat
 * context carried over, compare side by side (cost/latency), optional debate
 * rounds, judge consensus, vote a winner into the chat, saved presets.
 * Also shows context portability status for the current chat/model.
 */
export function CouncilPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const chatId = useApp(s => s.chat?.id)
  const settings = useApp(s => s.settings)
  const models = useApp(s => s.models)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [question, setQuestion] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const [judge, setJudge] = useState('')
  const [rounds, setRounds] = useState(0)
  const [result, setResult] = useState<CouncilResult | null>(null)
  const [winner, setWinner] = useState('')
  const [busy, setBusy] = useState(false)
  const [presets, setPresets] = useState<CouncilPreset[]>([])
  const [presetName, setPresetName] = useState('')
  const [context, setContext] = useState<ContextInfo | null>(null)

  const refresh = useCallback(async () => {
    setPresets(await window.abyss.council.presets())
    if (chatId && settings?.model) {
      setContext(await window.abyss.council.contextInfo(chatId, settings.model))
    }
  }, [chatId, settings?.model])
  useEffect(() => { void refresh() }, [refresh])

  useEffect(() => {
    if (picked.length === 0 && settings?.model) setPicked([settings.model])
  }, [settings, picked.length])

  const run = async () => {
    setBusy(true)
    setResult(null)
    setWinner('')
    const res = await window.abyss.council.run({
      chatId, dir: workspace, question, models: picked,
      judgeModel: judge || undefined, debateRounds: rounds,
    })
    setBusy(false)
    if (res.ok && res.result) setResult(res.result)
    else toast('error', res.error ?? 'Error')
  }

  const pct = context ? Math.min(100, Math.round((context.usedTokens / context.windowTokens) * 100)) : 0

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[320px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        {context && (
          <section className="rounded-xl border border-line p-3">
            <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Contexto del chat', 'Chat context')}</h3>
            <div className="h-2 overflow-hidden rounded-full bg-[rgba(255,255,255,0.06)]">
              <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            </div>
            <p className="m-0 pt-1.5 text-[11.5px] leading-relaxed text-fg-3">
              ~{context.usedTokens.toLocaleString()} / {context.windowTokens.toLocaleString()} tokens ({pct}%) ·{' '}
              {context.carriedMessages}/{context.messages} {L('mensajes llevados', 'messages carried')}
              {context.compressed ? ` · ${L('anteriores resumidos', 'older turns summarized')}` : ''}
            </p>
            <p className="m-0 pt-0.5 text-[11.5px] leading-relaxed text-fg-4">
              {context.switched
                ? L(`Cambiaste de ${context.lastModel} a ${context.model}: el nuevo modelo recibe todo el contexto + un resumen de traspaso.`,
                    `You switched from ${context.lastModel} to ${context.model}: the new model gets the full context + a handoff brief.`)
                : L('Al cambiar de modelo, el nuevo recibe todo el chat + resumen de traspaso automáticamente.',
                    'When you switch models, the new one automatically gets the full chat + a handoff brief.')}
            </p>
          </section>
        )}
        <textarea
          value={question}
          onChange={e => setQuestion(e.target.value)}
          rows={4}
          placeholder={L('Pregunta para el consejo (lleva el contexto del chat)…', 'Question for the council (carries chat context)…')}
          className={areaCls}
        />
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-[12px] text-fg-3">
            {L('Debate', 'Debate')}
            <select
              value={rounds}
              onChange={e => setRounds(Number(e.target.value))}
              className={cx(inputCls, 'cursor-pointer')}
              aria-label={L('Rondas de debate', 'Debate rounds')}
            >
              <option value={0}>{L('sin debate', 'none')}</option>
              <option value={1}>1 {L('ronda', 'round')}</option>
              <option value={2}>2 {L('rondas', 'rounds')}</option>
              <option value={3}>3 {L('rondas', 'rounds')}</option>
            </select>
          </label>
          <select
            value={judge}
            onChange={e => setJudge(e.target.value)}
            className={cx(inputCls, 'min-w-0 flex-1 cursor-pointer')}
            aria-label={L('Modelo juez', 'Judge model')}
          >
            <option value="">{L('Juez: modelo principal', 'Judge: main model')}</option>
            {models.slice(0, 120).map(model => (
              <option key={model.id} value={model.id}>{model.label}</option>
            ))}
          </select>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <p className="m-0 pb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-fg-4">
            {L('Miembros (2–5)', 'Members (2–5)')} · {picked.length}
          </p>
          {models.slice(0, 80).map(model => (
            <label key={model.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-[12px] text-fg-2 hover:bg-hover">
              <input
                type="checkbox"
                checked={picked.includes(model.id)}
                onChange={() => setPicked(prev =>
                  prev.includes(model.id) ? prev.filter(m => m !== model.id) : [...prev, model.id].slice(-5))}
                className="accent-[#7b3ff2]"
              />
              <span className="min-w-0 flex-1 truncate">{model.label}</span>
            </label>
          ))}
        </div>
        <Button variant="primary" disabled={busy || picked.length < 2 || !question.trim()} onClick={() => void run()}>
          {busy ? <Spinner size={13} /> : null} {L('Preguntar al consejo', 'Ask the council')}
        </Button>
        <div className="flex gap-1.5">
          <input
            value={presetName}
            onChange={e => setPresetName(e.target.value)}
            placeholder={L('Nombre del preset', 'Preset name')}
            className={cx(inputCls, 'flex-1')}
          />
          <Button
            variant="secondary"
            disabled={!presetName.trim() || picked.length < 2}
            onClick={async () => {
              setPresets(await window.abyss.council.presetSave({
                id: '', name: presetName.trim(), models: picked, judgeModel: judge, debateRounds: rounds,
              }))
              setPresetName('')
            }}
          >
            {L('Guardar', 'Save')}
          </Button>
        </div>
        {presets.map(preset => (
          <div key={preset.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5">
            <button
              type="button"
              onClick={() => { setPicked(preset.models); setJudge(preset.judgeModel); setRounds(preset.debateRounds) }}
              className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent text-left"
            >
              <span className="block truncate text-[12.5px] text-fg-2">{preset.name}</span>
              <span className="block truncate font-mono text-[10px] text-fg-4">{preset.models.join(' · ')}</span>
            </button>
            <ConfirmButton
              label={L('Eliminar', 'Delete')}
              confirmLabel={L('¿Seguro?', 'Sure?')}
              onConfirm={async () => setPresets(await window.abyss.council.presetDelete(preset.id))}
            >
              <Trash size={13} />
            </ConfirmButton>
          </div>
        ))}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
        {result?.consensus && (
          <section className="rounded-xl border border-accent/50 bg-accent-soft p-3">
            <p className="m-0 pb-1 text-[12px] font-semibold text-fg">
              {L('Consenso del juez', 'Judge consensus')} ({result.judgeModel})
            </p>
            <p className="m-0 whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-2">{result.consensus}</p>
            <Button
              variant="primary"
              className="mt-2"
              onClick={() => {
                seedComposer(`${L('Continúa desde el consenso del consejo', 'Continue from the council consensus')}:\n\n${result.consensus}\n\n`)
                toast('ok', L('Consenso listo en el compositor.', 'Consensus ready in the composer.'))
              }}
            >
              {L('Usar consenso en el chat', 'Use consensus in chat')}
            </Button>
          </section>
        )}
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
          {result?.answers.map(answer => (
            <div
              key={answer.model}
              className={cx(
                'flex flex-col rounded-xl border p-3',
                winner === answer.model ? 'border-accent bg-accent-soft' : 'border-line',
              )}
            >
              <p className="m-0 truncate font-mono text-[11.5px] font-semibold text-fg">{answer.model}</p>
              <p className="m-0 pb-2 text-[11px] text-fg-4">
                {(answer.ms / 1000).toFixed(1)}s · {answer.tokensIn}→{answer.tokensOut} tokens
                {answer.cost > 0 ? ` · ~$${answer.cost.toFixed(4)}` : ` · ${L('gratis/local', 'free/local')}`}
              </p>
              <div className="max-h-64 flex-1 overflow-y-auto whitespace-pre-wrap text-[12.5px] leading-relaxed text-fg-2">
                {answer.error ? <span className="text-danger">{answer.error}</span> : answer.text}
              </div>
              {!answer.error && (
                <Button
                  variant={winner === answer.model ? 'primary' : 'secondary'}
                  className="mt-2"
                  onClick={() => {
                    setWinner(answer.model)
                    seedComposer(`${L('Continúa desde la respuesta ganadora del consejo', 'Continue from the winning council answer')} (${answer.model}):\n\n${answer.text}\n\n`)
                    toast('ok', L('Ganador listo en el compositor.', 'Winner ready in the composer.'))
                  }}
                >
                  {L('Votar ganador', 'Vote winner')}
                </Button>
              )}
            </div>
          ))}
        </div>
        {!result && !busy && (
          <p className="m-0 text-[12.5px] leading-relaxed text-fg-4">
            {L(
              'Elige 2–5 modelos, haz una pregunta y compara opiniones lado a lado. El juez fusiona la mejor respuesta y marca acuerdos/desacuerdos. Con debate, los modelos se critican y refinan entre sí.',
              'Pick 2–5 models, ask a question, and compare opinions side by side. The judge merges the best answer and marks agreement/disagreement. With debate on, models critique and refine each other.',
            )}
          </p>
        )}
      </div>
    </div>
  )
}
