import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 font-mono text-[12px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface Agent { id: string; name: string; kind: string; install: string; run: string; site: string; note: string }

function hsl(h: number, s: number, l: number): string {
  return `hsl(${Math.round(((h % 360) + 360) % 360)} ${s}% ${l}%)`
}

export function DesignPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [section, setSection] = useState<'design' | 'agents' | 'dev'>('design')
  const [hue, setHue] = useState(262)
  const [angle, setAngle] = useState(135)
  const [shadow, setShadow] = useState(24)
  const [radius, setRadius] = useState(16)
  const [iconQuery, setIconQuery] = useState('rocket')
  const [icons, setIcons] = useState<string[]>([])
  const [fonts, setFonts] = useState<{ heading: string; body: string; css: string }[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [tokens, setTokens] = useState('')
  const [svgIn, setSvgIn] = useState('')
  const [devOut, setDevOut] = useState('')
  const [gqlUrl, setGqlUrl] = useState('https://countries.trevorblades.com/')
  const [gqlQuery, setGqlQuery] = useState('{ countries { code name } }')
  const [wsUrl, setWsUrl] = useState('wss://echo.websocket.org')
  const [host, setHost] = useState('')
  const [uptimeUrl, setUptimeUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void window.abyss.design.fonts().then(setFonts)
    void window.abyss.design.agents().then(rows => setAgents(rows as Agent[]))
  }, [])

  const palette = useMemo(() => [
    hsl(hue, 85, 62), hsl(hue + 40, 85, 60), hsl(hue + 160, 75, 55),
    hsl(hue, 30, 92), hsl(hue, 25, 14), hsl(hue + 300, 80, 65),
  ], [hue])

  const copy = useCallback(async (text: string) => {
    await navigator.clipboard.writeText(text)
    toast('ok', L('Copiado.', 'Copied.'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast, es])

  const runDev = async (fn: () => Promise<string>) => {
    setBusy(true)
    try { setDevOut(await fn()) } catch (error) {
      setDevOut(error instanceof Error ? error.message : String(error))
    }
    setBusy(false)
  }

  const optimizeSvg = () => {
    const out = svgIn
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\s+/g, ' ')
      .replace(/>\s+</g, '><')
      .replace(/\s(id|class|data-name)="[^"]*"/g, '')
      .trim()
    setDevOut(`${out}\n\n(${svgIn.length} → ${out.length} bytes)`)
  }

  const mockup = () => {
    const canvas = document.createElement('canvas')
    canvas.width = 900; canvas.height = 640
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const grad = ctx.createLinearGradient(0, 0, 900, 640)
    grad.addColorStop(0, palette[0] ?? '#7b3ff2'); grad.addColorStop(1, palette[5] ?? '#ff3fa4')
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 900, 640)
    ctx.fillStyle = '#101018'
    ctx.beginPath(); ctx.roundRect(300, 40, 300, 560, 44); ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath(); ctx.roundRect(314, 54, 272, 532, 34); ctx.fill()
    ctx.fillStyle = '#101018'; ctx.font = 'bold 26px system-ui'
    ctx.fillText('Your app', 344, 130)
    ctx.font = '16px system-ui'; ctx.fillStyle = '#555'
    ctx.fillText('Device mockup — drop a', 344, 166)
    ctx.fillText('screenshot in Studio tools', 344, 190)
    const a = document.createElement('a')
    a.href = canvas.toDataURL('image/png'); a.download = 'mockup.png'; a.click()
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[150px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['design', L('Diseño', 'Design')],
          ['agents', L('Agentes', 'Agents')],
          ['dev', 'Dev tools'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={cx(
              'cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover',
            )}
          >
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          Figma/shadcn/stock: {L('conectores en Toolbox', 'connectors in Toolbox')} (Figma, Unsplash, Pexels, Pixabay presets).
        </p>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'design' && (
          <div className="grid grid-cols-2 gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Paleta', 'Palette')}</h3>
              <input type="range" min={0} max={360} value={hue} onChange={e => setHue(Number(e.target.value))} className="w-full accent-[#7b3ff2]" aria-label="Hue" />
              <div className="flex gap-1.5 pt-2">
                {palette.map(color => (
                  <button key={color} type="button" title={color} onClick={() => void copy(color)}
                    className="h-12 flex-1 cursor-pointer rounded-lg border border-line" style={{ background: color }} />
                ))}
              </div>
              <Button variant="secondary" className="mt-2" onClick={() => void copy(palette.map((c, i) => `--color-${i + 1}: ${c};`).join('\n'))}>
                {L('Copiar CSS vars', 'Copy CSS vars')}
              </Button>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">Gradient / shadow / radius</h3>
              <div className="h-16 rounded-lg border border-line"
                style={{ background: `linear-gradient(${angle}deg, ${palette[0]}, ${palette[5]})`, borderRadius: radius, boxShadow: `0 ${shadow / 2}px ${shadow}px rgba(0,0,0,0.35)` }} />
              {([['Angle', angle, setAngle, 360], ['Shadow', shadow, setShadow, 80], ['Radius', radius, setRadius, 48]] as const).map(([label, value, setter, max]) => (
                <label key={label} className="flex items-center gap-2 pt-1.5 text-[11.5px] text-fg-3">
                  <span className="w-14">{label}</span>
                  <input type="range" min={0} max={max} value={value} onChange={e => setter(Number(e.target.value))} className="flex-1 accent-[#7b3ff2]" />
                  <span className="w-8 font-mono">{value}</span>
                </label>
              ))}
              <Button variant="secondary" className="mt-2" onClick={() => void copy(
                `background: linear-gradient(${angle}deg, ${palette[0]}, ${palette[5]});\nborder-radius: ${radius}px;\nbox-shadow: 0 ${shadow / 2}px ${shadow}px rgba(0,0,0,0.35);`,
              )}>{L('Copiar CSS', 'Copy CSS')}</Button>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Iconos (Iconify, sin clave)', 'Icons (Iconify, keyless)')}</h3>
              <div className="flex gap-1.5">
                <input value={iconQuery} onChange={e => setIconQuery(e.target.value)} className={cx(inputCls, 'flex-1')} />
                <Button variant="primary" onClick={() => void runDev(async () => {
                  const res = await window.abyss.design.icons(iconQuery)
                  setIcons(res.icons)
                  return `${res.icons.length} icons`
                })}>{L('Buscar', 'Search')}</Button>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                {icons.slice(0, 32).map(name => (
                  <button key={name} type="button" title={name}
                    onClick={() => void copy(`https://api.iconify.design/${name.replace(':', '/')}.svg`)}
                    className="cursor-pointer rounded-lg border border-line bg-white p-1.5">
                    <img src={`https://api.iconify.design/${name.replace(':', '/')}.svg`} alt={name} width={22} height={22} />
                  </button>
                ))}
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">Google Fonts {L('pares', 'pairs')}</h3>
              <div className="max-h-44 overflow-y-auto">
                {fonts.map(pair => (
                  <button key={pair.heading + pair.body} type="button" onClick={() => void copy(pair.css)}
                    className="block w-full cursor-pointer border-0 bg-transparent px-1 py-1 text-left text-[12.5px] text-fg-2 hover:bg-hover">
                    <b>{pair.heading}</b> + {pair.body}
                  </button>
                ))}
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">{L('Tokens del proyecto', 'Project design tokens')}</h3>
              <Button variant="secondary" onClick={() => void runDev(async () => {
                const res = await window.abyss.design.tokens(workspace)
                const text = `Files: ${res.files.join(', ') || '(none)'}\n${Object.entries(res.tokens).map(([k, v]) => `${k}: ${v}`).join('\n')}`
                setTokens(text)
                return text
              })}>{L('Extraer tokens', 'Extract tokens')}</Button>
              {tokens && <pre className="m-0 max-h-32 overflow-y-auto whitespace-pre-wrap pt-2 font-mono text-[11px] text-fg-3">{tokens}</pre>}
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">SVG / mockup / screenshot→code</h3>
              <textarea value={svgIn} onChange={e => setSvgIn(e.target.value)} rows={3} placeholder="<svg …>" className={areaCls} />
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button variant="secondary" onClick={optimizeSvg}>{L('Optimizar SVG', 'Optimize SVG')}</Button>
                <Button variant="secondary" onClick={mockup}>{L('Mockup de teléfono', 'Phone mockup')}</Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Adjunta una captura y pídeme: recrea esta UI como código (screenshot-to-code) con el modelo de visión.',
                  'Attach a screenshot and ask: recreate this UI as code (screenshot-to-code) with the vision model.',
                ))}>Screenshot→code</Button>
              </div>
            </section>
          </div>
        )}

        {section === 'agents' && (
          <div className="grid grid-cols-2 gap-2">
            {agents.map(agent => (
              <div key={agent.id} className="rounded-xl border border-line p-3">
                <p className="m-0 text-[13px] font-semibold text-fg">{agent.name} <span className="text-[11px] font-normal text-fg-4">[{agent.kind}]</span></p>
                <p className="m-0 py-1 text-[12px] text-fg-3">{agent.note}</p>
                <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={agent.install}>install: {agent.install}</p>
                <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={agent.run}>run: {agent.run}</p>
                <div className="flex gap-1.5 pt-2">
                  <Button variant="secondary" onClick={() => void copy(agent.install)}>{L('Copiar install', 'Copy install')}</Button>
                  <Button variant="secondary" onClick={() => seedComposer(
                    `${L('Instala y prueba', 'Install and try')} ${agent.name} (${agent.site}) ${L('en este proyecto', 'in this project')}: ${agent.install}`,
                  )}>{L('Pedir al agente', 'Ask agent')}</Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {section === 'dev' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">GraphQL</h3>
              <input value={gqlUrl} onChange={e => setGqlUrl(e.target.value)} className={cx(inputCls, 'w-full')} />
              <textarea value={gqlQuery} onChange={e => setGqlQuery(e.target.value)} rows={3} className={cx(areaCls, 'mt-1.5')} />
              <Button variant="primary" className="mt-2" disabled={busy} onClick={() => void runDev(async () => {
                const res = await window.abyss.design.graphql({ url: gqlUrl, query: gqlQuery })
                return res.ok ? `${res.status} · ${res.ms}ms\n${res.body}` : `Error: ${res.error}`
              })}>{L('Ejecutar', 'Run')}</Button>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">WebSocket / MQTT</h3>
              <div className="flex gap-1.5">
                <input value={wsUrl} onChange={e => setWsUrl(e.target.value)} className={cx(inputCls, 'flex-1')} />
                <Button variant="secondary" disabled={busy} onClick={() => void runDev(async () =>
                  (await window.abyss.design.ws(wsUrl, 'abysscode ping')).join('\n'))}>WS test</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void runDev(async () =>
                  (await window.abyss.design.mqtt('broker.hivemq.com', 1883, 'abysscode/test')).join('\n'))}>MQTT probe</Button>
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">SSL / headers / uptime / ports</h3>
              <div className="flex flex-wrap gap-1.5">
                <input value={host} onChange={e => setHost(e.target.value)} placeholder="example.com" className={cx(inputCls, 'w-52')} />
                <Button variant="secondary" disabled={busy || !host} onClick={() => void runDev(async () => {
                  const res = await window.abyss.design.ssl(host)
                  return res.ok ? JSON.stringify(res.info, null, 2) : `Error: ${res.error}`
                })}>SSL</Button>
                <Button variant="secondary" disabled={busy || !host} onClick={() => void runDev(async () => {
                  const res = await window.abyss.design.headers(host.startsWith('http') ? host : `https://${host}`)
                  return res.ok ? JSON.stringify(res.result, null, 2) : `Error: ${res.error}`
                })}>{L('Cabeceras', 'Headers')}</Button>
                <Button variant="secondary" disabled={busy} onClick={() => void runDev(async () => {
                  const rows = await window.abyss.design.ports(host || '127.0.0.1',
                    [22, 80, 443, 3000, 5173, 5432, 6379, 8080, 11434])
                  return rows.map(r => `${r.port}: ${r.open ? 'open' : 'closed'}`).join('\n')
                })}>{L('Puertos (tu máquina/LAN)', 'Ports (your machine/LAN)')}</Button>
              </div>
              <div className="flex gap-1.5 pt-2">
                <input value={uptimeUrl} onChange={e => setUptimeUrl(e.target.value)} placeholder="https://your-site.com" className={cx(inputCls, 'flex-1')} />
                <Button variant="secondary" disabled={busy || !uptimeUrl} onClick={() => void runDev(async () => {
                  const res = await window.abyss.design.uptime(uptimeUrl)
                  return `${res.up ? 'UP' : 'DOWN'} · ${res.status} · ${res.ms}ms${res.error ? ` · ${res.error}` : ''}`
                })}>Uptime</Button>
              </div>
              <p className="m-0 pt-2 text-[11px] text-fg-4">
                {L('Cron: usa Tareas programadas en Workflow. Fondo de imagen: preset remove.bg en Toolbox.',
                   'Cron: use Scheduled tasks in Workflow. Background removal: remove.bg preset in Toolbox.')}
              </p>
            </section>
            {devOut && (
              <pre className="m-0 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[11.5px] leading-relaxed text-fg-2">{devOut}</pre>
            )}
          </div>
        )}
        {section === 'design' && devOut && (
          <pre className="m-0 mt-3 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[11.5px] text-fg-2">{devOut}</pre>
        )}
      </div>
    </div>
  )
}
