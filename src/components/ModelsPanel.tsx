import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { Button, Spinner } from './ui'

type L = (spanish: string, english: string) => string

interface HfModel {
  id: string; downloads: number; likes: number; pipeline: string; gguf: boolean; updated: string
}
interface Instant {
  name: string; kind: string; detail: string; limits: string; privacy: string
}
interface Card {
  name: string; family: string; strengths: string; limits: string; settings: string; run: string
}

export function ModelsPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const [query, setQuery] = useState('abliterated')
  const [models, setModels] = useState<HfModel[]>([])
  const [cards, setCards] = useState<Card[]>([])
  const [instant, setInstant] = useState<Instant[]>([])
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    setCards(await window.abyss.modelhub.cards() as Card[])
    setInstant(await window.abyss.instant.options() as Instant[])
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    try { setOut(await fn()) } catch (error) {
      setOut(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
    setBusy(false)
  }

  const search = async () => {
    setBusy(true)
    try {
      setModels(await window.abyss.modelhub.hfSearch(query) as HfModel[])
    } catch (error) {
      setOut(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
    setBusy(false)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[430px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        <h3 className="m-0 text-[13px] font-semibold text-fg">
          {L('Modelos uncensored / abliterated', 'Uncensored / abliterated models')}
        </h3>
        <div className="flex gap-1.5">
          <input value={query} onChange={event => setQuery(event.target.value)}
            placeholder="abliterated | uncensored | dolphin | hermes"
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-2 py-1.5 text-[12.5px] text-fg outline-none" />
          <Button variant="primary" disabled={busy} onClick={() => void search()}>
            {busy ? <Spinner size={13} /> : null} {L('Buscar en HF', 'Search HF')}
          </Button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {['abliterated', 'uncensored', 'dolphin', 'hermes', 'mythomax'].map(term => (
            <Button key={term} variant="secondary" onClick={() => setQuery(term)}>{term}</Button>
          ))}
          <Button variant="secondary" onClick={() => void run(() => window.abyss.modelhub.abliterationGuide())}>
            {L('Guía abliteration', 'Abliteration guide')}
          </Button>
        </div>
        {models.map(model => (
          <button key={model.id} type="button"
            onClick={() => void run(() => window.abyss.modelhub.hfFiles(model.id))}
            className="cursor-pointer rounded-xl border border-line bg-transparent p-2.5 text-left hover:bg-hover">
            <span className="block break-all text-[12.5px] font-semibold text-fg">{model.id}</span>
            <span className="block text-[12px] text-fg-2">
              ↓{model.downloads.toLocaleString()} · ♥{model.likes} · {model.pipeline}
              {model.gguf ? ' · GGUF' : ''} · {model.updated}
            </span>
          </button>
        ))}
        {out && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{out}</pre>}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
          {L('Fichas de modelos', 'Model cards')}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {cards.map(card => (
            <section key={card.name} className="rounded-xl border border-line p-3">
              <h4 className="m-0 text-[12.5px] font-semibold text-fg">{card.name}</h4>
              <p className="m-0 pt-0.5 text-[12px] text-fg-2">{card.family}</p>
              <p className="m-0 pt-1 text-[12px] leading-relaxed text-fg-2">
                <strong>{L('Fuerte en', 'Strengths')}:</strong> {card.strengths}<br />
                <strong>{L('Límites', 'Limits')}:</strong> {card.limits}<br />
                <strong>Settings:</strong> {card.settings}<br />
                <strong>{L('Ejecutar', 'Run')}:</strong> {card.run}
              </p>
            </section>
          ))}
        </div>
        <h3 className="m-0 pb-1 pt-4 text-[12.5px] font-semibold text-fg">
          {L('Instantáneos / gratis / sin instalar', 'Instant / free / no-install')}
        </h3>
        <Button variant="secondary" onClick={() => void run(() => window.abyss.instant.health())}>
          {L('Verificar endpoints keyless', 'Verify keyless endpoints')}
        </Button>
        <div className="grid grid-cols-2 gap-2 pt-2">
          {instant.map(option => (
            <section key={option.name} className="rounded-xl border border-line p-3">
              <h4 className="m-0 text-[12.5px] font-semibold text-fg">
                {option.name} <span className="text-[11px] text-fg-2">[{option.kind}]</span>
              </h4>
              <p className="m-0 pt-1 text-[12px] leading-relaxed text-fg-2">
                {option.detail}<br />
                <strong>{L('Límites', 'Limits')}:</strong> {option.limits}<br />
                <strong>{L('Privacidad', 'Privacy')}:</strong> {option.privacy}
              </p>
            </section>
          ))}
        </div>
        <h3 className="m-0 pb-1 pt-4 text-[12.5px] font-semibold text-fg">
          {L('Foundry: Wicked730 (nuestro modelo)', 'Foundry: Wicked730 (our model)')}
        </h3>
        <p className="m-0 pb-2 text-[12px] leading-relaxed text-fg-2">
          {L('Uncensored + abliterated, convive con todos los demás modelos. Genera configs de entrenamiento, Modelfile y model card:',
            'Uncensored + abliterated, coexists with every other model. Generate training configs, Modelfile and model card:')}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.config('unsloth', ''))}>Unsloth</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.config('axolotl', ''))}>Axolotl</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.config('llama-factory', ''))}>LLaMA-Factory</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.modelfile(''))}>Modelfile</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.modelCard('0.1', ''))}>Model card</Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.foundry.compute(30))}>
            {L('Cómputo 30B', 'Compute 30B')}
          </Button>
        </div>
        <p className="pt-3 text-[12px] leading-relaxed text-fg-2">
          {L('Compara candidatos en Council; prueba rápida: selecciona el modelo en el picker y pregunta. Proveedores uncensored-friendly: Venice, Abliteration.ai, Featherless (claves cifradas).',
            'Compare candidates in Council; quick test: pick the model in the picker and ask. Uncensored-friendly providers: Venice, Abliteration.ai, Featherless (encrypted keys).')}
        </p>
      </div>
    </div>
  )
}
