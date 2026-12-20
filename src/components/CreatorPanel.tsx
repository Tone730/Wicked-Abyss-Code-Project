import { useEffect, useRef, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface Preset { id: string; name: string; note: string; docs: string }
interface Contact { id: string; name: string; email: string; company: string; stage: string; notes: string; value: number }

const NOTES = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88, 523.25]

export function CreatorPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [section, setSection] = useState<'media' | 'business' | 'presets'>('media')
  const [presets, setPresets] = useState<Preset[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [contact, setContact] = useState<Contact>({ id: '', name: '', email: '', company: '', stage: 'lead', notes: '', value: 0 })
  const [text, setText] = useState('')
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [thumbTitle, setThumbTitle] = useState('MY VIDEO')
  const [shader, setShader] = useState('void main(){ vec2 uv=gl_FragCoord.xy/u_res; gl_FragColor=vec4(uv.x,uv.y,0.6+0.4*sin(u_time),1.0); }')
  const shaderRef = useRef<HTMLCanvasElement>(null)
  const [macroName, setMacroName] = useState('')
  const [macroSteps, setMacroSteps] = useState('open https://example.com\nwait 1000\nclick 500 300\ntype hello\nkey Enter')

  useEffect(() => {
    void window.abyss.creator.presets().then(rows => setPresets(rows as Preset[]))
    void window.abyss.creator.contacts().then(rows => setContacts(rows as Contact[]))
  }, [])

  const ai = async (system: string, prompt: string) => {
    setBusy(true)
    const res = await window.abyss.creator.ai(system, prompt)
    setBusy(false)
    setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
  }

  const playNote = (freq: number) => {
    const ctx = new AudioContext()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = freq
    osc.type = 'triangle'
    gain.gain.setValueAtTime(0.25, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.8)
  }

  const thumbnail = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 1280; canvas.height = 720
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const grad = ctx.createLinearGradient(0, 0, 1280, 720)
    grad.addColorStop(0, '#1a0533'); grad.addColorStop(1, '#7b3ff2')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 1280, 720)
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 110px system-ui'
    ctx.textAlign = 'center'
    const words = thumbTitle.toUpperCase().split(' ')
    words.forEach((word, i) => ctx.fillText(word, 640, 300 + i * 120))
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png'); a.download = 'thumbnail.png'; a.click()
  }

  const runShader = () => {
    const canvas = shaderRef.current
    if (!canvas) return
    const gl = canvas.getContext('webgl')
    if (!gl) { setOut('WebGL unavailable'); return }
    const vs = 'attribute vec2 p; void main(){ gl_Position=vec4(p,0.0,1.0); }'
    const fs = `precision mediump float; uniform vec2 u_res; uniform float u_time; ${shader}`
    const compile = (type: number, source: string) => {
      const sh = gl.createShader(type)
      if (!sh) return null
      gl.shaderSource(sh, source); gl.compileShader(sh)
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        setOut(gl.getShaderInfoLog(sh) ?? 'shader error')
        return null
      }
      return sh
    }
    const program = gl.createProgram()
    const vsh = compile(gl.VERTEX_SHADER, vs)
    const fsh = compile(gl.FRAGMENT_SHADER, fs)
    if (!program || !vsh || !fsh) return
    gl.attachShader(program, vsh); gl.attachShader(program, fsh)
    gl.linkProgram(program); gl.useProgram(program)
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(program, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    gl.uniform2f(gl.getUniformLocation(program, 'u_res'), canvas.width, canvas.height)
    const start = performance.now()
    const frame = () => {
      gl.uniform1f(gl.getUniformLocation(program, 'u_time'), (performance.now() - start) / 1000)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      if (performance.now() - start < 10_000) requestAnimationFrame(frame)
    }
    frame()
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[170px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['media', L('Media', 'Media studio')],
          ['business', L('Negocio', 'Business')],
          ['presets', 'Presets'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          {L('Voz en tiempo real: dictado + TTS en el compositor; wake-word y ElevenLabs/XTTS/Piper en Presets.',
             'Real-time voice: dictation + TTS in the composer; wake-word and ElevenLabs/XTTS/Piper in Presets.')}
        </p>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'media' && (
          <div className="grid grid-cols-2 gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">MIDI {L('teclado/sintetizador', 'keyboard/synth')}</h3>
              <div className="flex gap-1">
                {NOTES.map((freq, i) => (
                  <button key={freq} type="button" onClick={() => playNote(freq)}
                    className="h-20 flex-1 cursor-pointer rounded-b-lg border border-line-2 bg-white text-[11px] text-black hover:bg-accent-soft">
                    {['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C'][i]}
                  </button>
                ))}
              </div>
              <p className="m-0 pt-2 text-[11.5px] text-fg-4">
                {L('Audio: recorta/mezcla con ffmpeg vía agente; stems con Demucs (Presets). Video: subtítulos automáticos con Whisper + agente.',
                   'Audio: trim/mix via ffmpeg through the agent; stems with Demucs (Presets). Video: auto-captions with Whisper + agent.')}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Recorta este video y genera subtítulos SRT con Whisper: dime qué archivo usar.',
                  'Trim this video and generate SRT captions with Whisper: ask me which file.',
                ))}>{L('Video + subtítulos', 'Video + captions')}</Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Crea una escena Three.js interactiva en un HTML y ábrela en el navegador integrado.',
                  'Build an interactive Three.js scene in one HTML file and open it in the built-in browser.',
                ))}>Three.js {L('escena', 'scene')}</Button>
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Miniatura', 'Thumbnail')} 1280×720</h3>
              <div className="flex gap-1.5">
                <input value={thumbTitle} onChange={e => setThumbTitle(e.target.value)} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" onClick={thumbnail}>{L('Generar PNG', 'Generate PNG')}</Button>
              </div>
              <h3 className="m-0 pb-2 pt-4 text-[12.5px] font-semibold text-fg">GLSL shader</h3>
              <textarea value={shader} onChange={e => setShader(e.target.value)} rows={3}
                className={cx(areaCls, 'font-mono text-[11.5px]')} />
              <Button variant="secondary" className="mt-1.5" onClick={runShader}>{L('Vista previa', 'Live preview')}</Button>
              <canvas ref={shaderRef} width={320} height={180} className="mt-2 block rounded-lg border border-line" />
            </section>
            <section className="col-span-2 rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
                {L('Macro (grabar/editar/reproducir pasos)', 'Macro (record/edit/replay steps)')}
              </h3>
              <div className="flex gap-1.5">
                <input value={macroName} onChange={e => setMacroName(e.target.value)}
                  placeholder={L('Nombre de la macro', 'Macro name')} className={cx(inputCls, 'w-56')} />
                <Button variant="secondary" disabled={!macroName.trim()} onClick={async () => {
                  const steps = macroSteps.split('\n').filter(Boolean).map(line => {
                    const [type = 'wait', ...rest] = line.trim().split(/\s+/)
                    return { type, value: rest.join(' ') }
                  })
                  await window.abyss.creator.macroSave({ id: '', name: macroName.trim(), steps })
                  toast('ok', L('Macro guardada.', 'Macro saved.'))
                }}>{L('Guardar macro', 'Save macro')}</Button>
                <Button variant="primary" onClick={() => seedComposer(
                  `${L('Ejecuta esta macro con las herramientas de pantalla (click/type/key), paso a paso y confirmando cada pantalla', 'Run this macro with the screen tools (click/type/key), step by step, verifying each screen')}:\n${macroSteps}`,
                )}>{L('Reproducir con agente', 'Replay with agent')}</Button>
              </div>
              <textarea value={macroSteps} onChange={e => setMacroSteps(e.target.value)} rows={4}
                className={cx(areaCls, 'mt-1.5 font-mono text-[11.5px]')} />
            </section>
          </div>
        )}

        {section === 'business' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
                {L('Escritura: gramática, contratos, flashcards', 'Writing: grammar, contracts, flashcards')}
              </h3>
              <textarea value={text} onChange={e => setText(e.target.value)} rows={4}
                placeholder={L('Texto o tema…', 'Text or topic…')} className={areaCls} />
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button variant="primary" disabled={busy || !text.trim()} onClick={async () => {
                  setBusy(true)
                  setOut(await window.abyss.creator.grammar(text))
                  setBusy(false)
                }}>{busy ? <Spinner size={13} /> : null} LanguageTool</Button>
                <Button variant="secondary" disabled={busy || !text.trim()} onClick={() => void ai(
                  'You draft clear template legal documents with placeholders. Add a not-a-lawyer disclaimer.',
                  `Draft a template for: ${text}`,
                )}>{L('Contrato/ToS/privacidad', 'Contract/ToS/privacy')}</Button>
                <Button variant="secondary" disabled={busy || !text.trim()} onClick={() => void ai(
                  'Create flashcards as TSV: front<TAB>back, one per line, no header. Anki-importable.',
                  `Topic: ${text}\nMake 20 flashcards.`,
                )}>Flashcards (Anki TSV)</Button>
                <Button variant="secondary" disabled={!out} onClick={() => {
                  const a = document.createElement('a')
                  a.href = URL.createObjectURL(new Blob([out], { type: 'text/plain' }))
                  a.download = 'abysscode-export.txt'
                  a.click()
                }}>{L('Descargar resultado', 'Download result')}</Button>
              </div>
              {out && <pre className="m-0 mt-2 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line p-3 text-[12px] leading-relaxed text-fg-2">{out}</pre>}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">CRM-lite + {L('factura', 'invoice')}</h3>
              <div className="flex flex-wrap gap-1.5">
                <input value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })}
                  placeholder={L('Nombre', 'Name')} className={cx(inputCls, 'w-44')} />
                <input value={contact.email} onChange={e => setContact({ ...contact, email: e.target.value })}
                  placeholder="email" className={cx(inputCls, 'w-52')} />
                <input value={contact.company} onChange={e => setContact({ ...contact, company: e.target.value })}
                  placeholder={L('Empresa', 'Company')} className={cx(inputCls, 'w-44')} />
                <select value={contact.stage} onChange={e => setContact({ ...contact, stage: e.target.value })}
                  className={cx(inputCls, 'cursor-pointer')} aria-label="Stage">
                  {['lead', 'qualified', 'proposal', 'won', 'lost'].map(stage => (
                    <option key={stage} value={stage}>{stage}</option>
                  ))}
                </select>
                <Button variant="primary" disabled={!contact.name.trim()} onClick={async () => {
                  setContacts(await window.abyss.creator.contactSave(contact) as Contact[])
                  setContact({ id: '', name: '', email: '', company: '', stage: 'lead', notes: '', value: 0 })
                }}>{L('Guardar contacto', 'Save contact')}</Button>
                <Button variant="secondary" onClick={async () => {
                  const html = await window.abyss.creator.invoice({
                    from: 'Siramadas House of Accessories', to: contact.name || 'Customer',
                    number: `INV-${Date.now().toString().slice(-6)}`,
                    items: [{ description: 'Product/service', qty: 1, price: 100 }],
                    taxRate: 0, notes: 'Thank you!',
                  })
                  const a = document.createElement('a')
                  a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
                  a.download = 'invoice.html'
                  a.click()
                }}>{L('Factura HTML', 'Invoice HTML')}</Button>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2">
                {contacts.map(row => (
                  <div key={row.id} className="rounded-lg border border-line p-2.5">
                    <p className="m-0 text-[12.5px] font-semibold text-fg">{row.name}</p>
                    <p className="m-0 text-[11.5px] text-fg-3">{row.company} · {row.stage}</p>
                    <p className="m-0 truncate text-[11.5px] text-fg-4">{row.email}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {section === 'presets' && (
          <div className="grid grid-cols-2 gap-2">
            {presets.map(preset => (
              <div key={preset.id} className="rounded-xl border border-line p-3">
                <p className="m-0 text-[13px] font-semibold text-fg">{preset.name}</p>
                <p className="m-0 py-1 text-[12px] leading-relaxed text-fg-3">{preset.note}</p>
                <p className="m-0 truncate font-mono text-[11px] text-fg-4">{preset.docs}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
