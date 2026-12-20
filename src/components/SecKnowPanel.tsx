import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 font-mono text-[12px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface Topic { id: string; title: string; attack: string; concept: string; detection: string; mitigation: string }
interface Preset { id: string; name: string; launch: string; install: string; note: string }

function transform(op: string, input: string): string {
  try {
    switch (op) {
      case 'b64-encode': return btoa(unescape(encodeURIComponent(input)))
      case 'b64-decode': return decodeURIComponent(escape(atob(input.trim())))
      case 'hex-encode': return [...new TextEncoder().encode(input)].map(b => b.toString(16).padStart(2, '0')).join('')
      case 'hex-decode': {
        const clean = input.replace(/[^0-9a-f]/gi, '')
        const bytes = new Uint8Array(clean.length / 2)
        for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
        return new TextDecoder().decode(bytes)
      }
      case 'url-encode': return encodeURIComponent(input)
      case 'url-decode': return decodeURIComponent(input)
      case 'rot13': return input.replace(/[a-z]/gi, c => {
        const base = c <= 'Z' ? 65 : 97
        return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base)
      })
      case 'reverse': return [...input].reverse().join('')
      case 'json': return JSON.stringify(JSON.parse(input), null, 2)
      case 'jwt': {
        const parts = input.trim().split('.')
        return parts.slice(0, 2).map(part =>
          JSON.stringify(JSON.parse(decodeURIComponent(escape(atob(part.replace(/-/g, '+').replace(/_/g, '/'))))), null, 2),
        ).join('\n')
      }
      default: return input
    }
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`
  }
}

export function SecKnowPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const seedComposer = useApp(s => s.seedComposer)
  const [section, setSection] = useState<'topics' | 'detect' | 'transform' | 'lab'>('topics')
  const [topics, setTopics] = useState<Topic[]>([])
  const [hardening, setHardening] = useState<Record<string, string[]>>({})
  const [presets, setPresets] = useState<Preset[]>([])
  const [probe, setProbe] = useState<Record<string, boolean>>({})
  const [open, setOpen] = useState('')
  const [hash, setHash] = useState('')
  const [hashOut, setHashOut] = useState('')
  const [ruleOut, setRuleOut] = useState('')
  const [sigmaTitle, setSigmaTitle] = useState('')
  const [sigmaProcess, setSigmaProcess] = useState('powershell.exe')
  const [sigmaContains, setSigmaContains] = useState('')
  const [yaraName, setYaraName] = useState('')
  const [yaraStrings, setYaraStrings] = useState('')
  const [txIn, setTxIn] = useState('')
  const [txOut, setTxOut] = useState('')

  useEffect(() => {
    void window.abyss.seck.topics().then(rows => setTopics(rows as Topic[]))
    void window.abyss.seck.hardening().then(setHardening)
    void window.abyss.seck.presets().then(rows => setPresets(rows as Preset[]))
  }, [])

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[190px] shrink-0 flex-col gap-1 border-r border-line p-2">
        <div className="flex items-center justify-between px-1 pb-1">
          <span className="text-[12px] font-semibold text-fg">SecKnow</span>
          <Toggle
            checked={settings?.secKnowledgeEnabled ?? false}
            onChange={v => void updateSettings({ secKnowledgeEnabled: v })}
            label={L('Conocimiento', 'Knowledge')}
          />
        </div>
        {([
          ['topics', L('Conceptos', 'Concepts')],
          ['detect', L('Detección', 'Detection')],
          ['transform', L('Transformar', 'Transforms')],
          ['lab', L('Presets lab', 'Lab presets')],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          {L('Educativo/defensivo: conceptos, detección y mitigación (ATT&CK). Sin generación de payloads ni evasión.',
             'Educational/defensive: concepts, detection, mitigation (ATT&CK). No payload generation or evasion.')}
        </p>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'topics' && (
          <div className="flex flex-col gap-2">
            {topics.map(topic => (
              <section key={topic.id} className="rounded-xl border border-line p-3">
                <button type="button" onClick={() => setOpen(open === topic.id ? '' : topic.id)}
                  className="w-full cursor-pointer border-0 bg-transparent text-left">
                  <span className="block text-[13px] font-semibold text-fg">{topic.title}</span>
                  <span className="block text-[11px] text-fg-4">{topic.attack}</span>
                </button>
                {open === topic.id && (
                  <div className="pt-2">
                    <p className="m-0 text-[12.5px] leading-relaxed text-fg-2">{topic.concept}</p>
                    <p className="m-0 pt-2 text-[12.5px] leading-relaxed text-fg-2">
                      <b>{L('Detección', 'Detection')}:</b> {topic.detection}
                    </p>
                    <p className="m-0 pt-1 text-[12.5px] leading-relaxed text-fg-2">
                      <b>{L('Mitigación', 'Mitigation')}:</b> {topic.mitigation}
                    </p>
                    <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                      `${L('Enséñame a fondo', 'Teach me in depth')}: ${topic.title} (${topic.attack}). ${L('Concepto, detección en mis sistemas y mitigación paso a paso.', 'Concept, detection on my systems, and step-by-step mitigation.')}`,
                    )}>{L('Profundizar con agente', 'Go deeper with agent')}</Button>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        {section === 'detect' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">Sigma {L('asistente', 'assistant')}</h3>
              <div className="flex flex-wrap gap-1.5">
                <input value={sigmaTitle} onChange={e => setSigmaTitle(e.target.value)}
                  placeholder={L('Título de la regla', 'Rule title')} className={cx(inputCls, 'w-56')} />
                <input value={sigmaProcess} onChange={e => setSigmaProcess(e.target.value)}
                  placeholder="powershell.exe" className={cx(inputCls, 'w-44')} />
                <input value={sigmaContains} onChange={e => setSigmaContains(e.target.value)}
                  placeholder={L('Línea de comando contiene…', 'Command line contains…')} className={cx(inputCls, 'w-52')} />
                <Button variant="primary" onClick={async () =>
                  setRuleOut(await window.abyss.seck.sigma(sigmaTitle, sigmaProcess, sigmaContains))}>
                  {L('Generar Sigma', 'Generate Sigma')}
                </Button>
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">YARA {L('asistente', 'assistant')}</h3>
              <input value={yaraName} onChange={e => setYaraName(e.target.value)}
                placeholder={L('Nombre de la regla', 'Rule name')} className={cx(inputCls, 'w-64')} />
              <textarea value={yaraStrings} onChange={e => setYaraStrings(e.target.value)} rows={3}
                placeholder={L('Un string por línea (de tu análisis)', 'One string per line (from your analysis)')}
                className={cx(areaCls, 'mt-1.5')} />
              <Button variant="primary" className="mt-2" onClick={async () =>
                setRuleOut(await window.abyss.seck.yara(yaraName, yaraStrings.split('\n')))}>
                {L('Generar YARA', 'Generate YARA')}
              </Button>
            </section>
            {ruleOut && <pre className="m-0 overflow-x-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[11.5px] leading-relaxed text-fg-2">{ruleOut}</pre>}
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(hardening).map(([name, items]) => (
                <section key={name} className="rounded-xl border border-line p-3">
                  <h3 className="m-0 pb-1 text-[12.5px] font-semibold capitalize text-fg">
                    {L('Endurecer', 'Harden')} {name}
                  </h3>
                  {items.map(item => (
                    <p key={item} className="m-0 py-0.5 text-[12px] leading-relaxed text-fg-2">• {item}</p>
                  ))}
                </section>
              ))}
            </div>
          </div>
        )}

        {section === 'transform' && (
          <div className="flex flex-col gap-2">
            <textarea value={txIn} onChange={e => setTxIn(e.target.value)} rows={5}
              placeholder={L('Datos a transformar (decodificar/analizar)…', 'Data to transform (decode/analyze)…')}
              className={areaCls} />
            <div className="flex flex-wrap gap-1.5">
              {[
                ['b64-decode', 'Base64 decode'], ['b64-encode', 'Base64 encode'],
                ['hex-decode', 'Hex decode'], ['hex-encode', 'Hex encode'],
                ['url-decode', 'URL decode'], ['url-encode', 'URL encode'],
                ['rot13', 'ROT13'], ['reverse', 'Reverse'], ['json', 'JSON pretty'], ['jwt', 'JWT decode'],
              ].map(([op, label]) => (
                <Button key={op} variant="secondary" onClick={() => setTxOut(transform(op ?? '', txIn))}>
                  {label}
                </Button>
              ))}
            </div>
            {txOut && <pre className="m-0 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[12px] leading-relaxed text-fg-2">{txOut}</pre>}
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Identificador de hash', 'Hash identifier')}</h3>
              <div className="flex gap-1.5">
                <input value={hash} onChange={e => setHash(e.target.value)}
                  placeholder="5d41402abc4b2a76b9719d911017c592" className={cx(inputCls, 'flex-1 font-mono')} />
                <Button variant="primary" disabled={!hash.trim()} onClick={async () =>
                  setHashOut(await window.abyss.seck.hash(hash))}>
                  {L('Identificar', 'Identify')}
                </Button>
              </div>
              {hashOut && <p className="m-0 pt-2 text-[12.5px] text-fg-2">{hashOut}</p>}
            </section>
          </div>
        )}

        {section === 'lab' && (
          <div className="flex flex-col gap-2">
            <Button variant="primary" onClick={async () => {
              const rows = await window.abyss.seck.probe()
              setProbe(Object.fromEntries(rows.map(r => [r.id, r.installed])))
            }}>{L('Detectar instaladas', 'Detect installed')}</Button>
            <div className="grid grid-cols-2 gap-2">
              {presets.map(preset => (
                <div key={preset.id} className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">
                    {preset.name}
                    {preset.id in probe && (
                      <span className={probe[preset.id] ? 'pl-2 text-[11px] text-ok' : 'pl-2 text-[11px] text-fg-4'}>
                        {probe[preset.id] ? L('instalada', 'installed') : L('no instalada', 'not installed')}
                      </span>
                    )}
                  </p>
                  <p className="m-0 py-1 text-[12px] text-fg-3">{preset.note}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={preset.launch}>{preset.launch}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={preset.install}>{preset.install}</p>
                </div>
              ))}
            </div>
            <p className="m-0 text-[11.5px] text-fg-4">
              {L('Solo laboratorio/CTF y sistemas tuyos o con permiso.',
                 'Lab/CTF and your own or permitted systems only.')}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
