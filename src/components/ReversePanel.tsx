import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 font-mono text-[12px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface Report {
  file: string; size: number; type: string; md5: string; sha1: string; sha256: string
  entropy: number; entropyBlocks: number[]; summary: string[]
  sections: { name: string; size: number; entropy: number; note: string }[]
  imports: string[]
  strings: { ascii: string[]; unicode: string[]; interesting: string[] }
  packerHints: string[]; hexPreview: string
}
interface LabTool { id: string; name: string; probe: string; launch: string; install: string; note: string }

export function ReversePanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const seedComposer = useApp(s => s.seedComposer)
  const [section, setSection] = useState<'binary' | 'tools' | 'enum'>('binary')
  const [file, setFile] = useState('')
  const [report, setReport] = useState<Report | null>(null)
  const [tools, setTools] = useState<LabTool[]>([])
  const [probe, setProbe] = useState<Record<string, { installed: boolean; version: string }>>({})
  const [checklists, setChecklists] = useState<Record<string, string[]>>({})
  const [done, setDone] = useState<Record<string, boolean>>({})
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanXml, setScanXml] = useState('')

  useEffect(() => {
    void window.abyss.relab.tools().then(rows => setTools(rows as LabTool[]))
    void window.abyss.relab.checklists().then(setChecklists)
  }, [])

  const analyze = async () => {
    setBusy(true)
    const res = await window.abyss.relab.analyze(file)
    setBusy(false)
    if (res.ok) setReport(res.report as Report)
    else setOut(`Error: ${res.error}`)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[190px] shrink-0 flex-col gap-1 border-r border-line p-2">
        <div className="flex items-center justify-between px-1 pb-1">
          <span className="text-[12px] font-semibold text-fg">RE Lab</span>
          <Toggle
            checked={settings?.reToolsEnabled ?? false}
            onChange={v => void updateSettings({ reToolsEnabled: v })}
            label={L('Herramientas lab', 'Lab tools')}
          />
        </div>
        {([
          ['binary', L('Análisis binario', 'Binary analysis')],
          ['tools', L('Herramientas RE', 'RE tools')],
          ['enum', L('Enumeración', 'Enumeration')],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          {L('Solo sistemas tuyos, laboratorio o CTF. Solo escanea sistemas que posees o tienes permiso de probar.',
             'Own systems, lab or CTF only. Only scan systems you own or have permission to test.')}
        </p>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'binary' && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1.5">
              <input value={file} onChange={e => setFile(e.target.value)}
                placeholder={L('Ruta del archivo (exe/dll/elf/apk…)', 'File path (exe/dll/elf/apk…)')}
                className={cx(inputCls, 'flex-1')} />
              <Button variant="primary" disabled={busy || !file} onClick={() => void analyze()}>
                {busy ? <Spinner size={13} /> : null} {L('Analizar', 'Analyze')}
              </Button>
            </div>
            {report && (
              <>
                <section className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">{report.type} · {report.size.toLocaleString()} bytes · entropy {report.entropy}</p>
                  <p className="m-0 break-all pt-1 font-mono text-[11px] leading-relaxed text-fg-3">
                    MD5 {report.md5}<br />SHA1 {report.sha1}<br />SHA256 {report.sha256}
                  </p>
                  {report.summary.map(line => <p key={line} className="m-0 pt-0.5 text-[12px] text-fg-2">{line}</p>)}
                  <div className="flex h-10 items-end gap-[2px] pt-2">
                    {report.entropyBlocks.map((value, i) => (
                      <div key={i} className={cx('flex-1 rounded-sm', value > 7.2 ? 'bg-danger' : 'bg-accent')}
                        style={{ height: `${Math.max(4, (value / 8) * 100)}%` }} />
                    ))}
                  </div>
                  {report.packerHints.map(hint => <p key={hint} className="m-0 pt-1 text-[12px] text-danger">{hint}</p>)}
                  <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                    `${L('Explica este binario y próximos pasos de análisis defensivo', 'Explain this binary and next defensive analysis steps')}:\n${report.file} ${report.type} sha256=${report.sha256}\n${report.summary.join('\n')}\n${report.packerHints.join('\n')}`,
                  )}>{L('Preguntar al agente', 'Ask agent')}</Button>
                </section>
                {report.sections.length > 0 && (
                  <section className="rounded-xl border border-line p-3">
                    <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{L('Secciones', 'Sections')}</h3>
                    {report.sections.map(sec => (
                      <p key={sec.name} className="m-0 font-mono text-[11.5px] text-fg-2">
                        {sec.name} · {sec.size.toLocaleString()}B · entropy {sec.entropy} {sec.note}
                      </p>
                    ))}
                    {report.imports.length > 0 && (
                      <p className="m-0 pt-1 text-[12px] text-fg-3">DLLs: {report.imports.join(', ')}</p>
                    )}
                  </section>
                )}
                <section className="rounded-xl border border-line p-3">
                  <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">
                    {L('Strings interesantes', 'Interesting strings')} ({report.strings.interesting.length})
                  </h3>
                  <pre className="m-0 max-h-40 overflow-y-auto whitespace-pre-wrap font-mono text-[11px] text-fg-2">
                    {report.strings.interesting.join('\n') || '(none)'}
                  </pre>
                </section>
                <section className="rounded-xl border border-line p-3">
                  <h3 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">Hex</h3>
                  <pre className="m-0 overflow-x-auto font-mono text-[11px] leading-relaxed text-fg-2">{report.hexPreview}</pre>
                </section>
              </>
            )}
            {out && section === 'binary' && <pre className="m-0 whitespace-pre-wrap text-[12px] text-danger">{out}</pre>}
          </div>
        )}

        {section === 'tools' && (
          <div className="flex flex-col gap-2">
            <Button variant="primary" disabled={busy} onClick={async () => {
              setBusy(true)
              const rows = await window.abyss.relab.probe()
              setProbe(Object.fromEntries(rows.map(r => [r.id, r])))
              setBusy(false)
            }}>{busy ? <Spinner size={13} /> : null} {L('Detectar instaladas', 'Detect installed')}</Button>
            <div className="grid grid-cols-2 gap-2">
              {tools.map(tool => (
                <div key={tool.id} className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">
                    {tool.name}{' '}
                    {probe[tool.id] && (
                      <span className={probe[tool.id]?.installed ? 'text-[11px] text-ok' : 'text-[11px] text-fg-4'}>
                        {probe[tool.id]?.installed ? L('instalada', 'installed') : L('no instalada', 'not installed')}
                      </span>
                    )}
                  </p>
                  <p className="m-0 py-1 text-[12px] text-fg-3">{tool.note}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={tool.launch}>{tool.launch}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={tool.install}>{tool.install}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'enum' && (
          <div className="flex flex-col gap-3">
            <p className="m-0 text-[12px] leading-relaxed text-fg-3">
              {L(
                'Metodología para tu red/laboratorio: alcance primero, descubrimiento, servicios/versiones, chequeos por servicio (SMB/LDAP/SNMP/DNS/HTTP) y corrección de cada hallazgo. Pega el XML de tu escaneo para ver el árbol de resultados.',
                'Methodology for your network/lab: scope first, discovery, services/versions, per-service checks (SMB/LDAP/SNMP/DNS/HTTP), and a fix for every finding. Paste your scan XML for a results tree.',
              )}
            </p>
            <textarea value={scanXml} onChange={e => setScanXml(e.target.value)} rows={4}
              placeholder="<nmaprun>…</nmaprun>" className={areaCls} />
            <div>
              <Button variant="secondary" disabled={!scanXml} onClick={async () =>
                setOut(await window.abyss.relab.parseScan(scanXml))}>
                {L('Parsear resultados', 'Parse results')}
              </Button>
            </div>
            {out && section === 'enum' && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[12px] text-fg-2">{out}</pre>}
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(checklists).map(([name, items]) => (
                <section key={name} className="rounded-xl border border-line p-3">
                  <h3 className="m-0 pb-1 text-[12.5px] font-semibold capitalize text-fg">{name}</h3>
                  {items.map(item => {
                    const key = `${name}:${item}`
                    return (
                      <label key={key} className="flex cursor-pointer items-start gap-2 py-0.5 text-[12px] text-fg-2">
                        <input type="checkbox" checked={Boolean(done[key])}
                          onChange={() => setDone(prev => ({ ...prev, [key]: !prev[key] }))}
                          className="mt-0.5 accent-[#7b3ff2]" />
                        <span className={done[key] ? 'text-fg-4 line-through' : ''}>{item}</span>
                      </label>
                    )
                  })}
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
