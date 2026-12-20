import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface Finding {
  id: string; package: string; version: string; summary: string
  epss: number | null; kev: boolean; accepted: boolean; note: string
}
interface Detail {
  id: string; summary: string; published: string; cvss: number | null
  severity: string; vector: string; cwes: string[]
  epss: number | null; epssPercentile: number | null
  kev: boolean; kevDue: string; references: string[]; plainEnglish: string
}

export function VulnPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [section, setSection] = useState<'dashboard' | 'cve' | 'watch'>('dashboard')
  const [findings, setFindings] = useState<Finding[] | null>(null)
  const [query, setQuery] = useState('')
  const [detail, setDetail] = useState<Detail | null>(null)
  const [results, setResults] = useState<{ id: string; summary: string; published: string }[]>([])
  const [watch, setWatch] = useState<string[]>([])
  const [watchInput, setWatchInput] = useState('')
  const [watchOut, setWatchOut] = useState('')
  const [scanners, setScanners] = useState<{ id: string; name: string; launch: string; install: string; note: string }[]>([])
  const [probe, setProbe] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    void window.abyss.vuln.watchlist().then(setWatch)
    void window.abyss.vuln.scanners().then(rows => setScanners(rows as typeof scanners))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const runDashboard = async () => {
    setBusy(true); setError('')
    const res = await window.abyss.vuln.dashboard(workspace)
    setBusy(false)
    if (res.ok) setFindings(res.findings as Finding[])
    else setError(res.error ?? 'Error')
  }

  const lookup = async (id: string) => {
    setBusy(true); setError('')
    const res = await window.abyss.vuln.cve(id)
    setBusy(false)
    if (res.ok) setDetail(res.detail as Detail)
    else setError(res.error ?? 'Error')
  }

  const search = async () => {
    if (/^CVE-\d+-\d+$/i.test(query.trim())) { await lookup(query.trim()); return }
    setBusy(true); setError('')
    const res = await window.abyss.vuln.search(query)
    setBusy(false)
    if (res.ok) setResults(res.results as typeof results)
    else setError(res.error ?? 'Error')
  }

  const download = (name: string, text: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    a.download = name
    a.click()
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[190px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['dashboard', L('Panel del proyecto', 'Project dashboard')],
          ['cve', L('Buscar CVE', 'CVE search')],
          ['watch', L('Vigilancia', 'Watchlist')],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
        <p className="m-0 px-1 pt-2 text-[10.5px] leading-relaxed text-fg-4">
          NVD · EPSS · CISA KEV · OSV. {L('Defensivo: parchear tus sistemas.', 'Defensive: patch your systems.')}
        </p>
        <label className="px-1 pt-2 text-[11px] text-fg-3">
          NVD API key {L('(opcional, más límite)', '(optional, higher limits)')}
          <input
            type="password"
            defaultValue={settings?.nvdApiKey ?? ''}
            onBlur={e => void updateSettings({ nvdApiKey: e.target.value.trim() })}
            className={cx(inputCls, 'mt-1 w-full')}
          />
        </label>
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {error && <p className="m-0 pb-2 text-[12.5px] text-danger">{error}</p>}

        {section === 'dashboard' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              <Button variant="primary" disabled={busy} onClick={() => void runDashboard()}>
                {busy ? <Spinner size={13} /> : null} {L('Escanear dependencias', 'Scan dependencies')}
              </Button>
              <Button variant="secondary" onClick={async () =>
                download('sbom.cyclonedx.json', await window.abyss.vuln.sbom(workspace, 'cyclonedx'))}>
                SBOM CycloneDX
              </Button>
              <Button variant="secondary" onClick={async () =>
                download('sbom.spdx.json', await window.abyss.vuln.sbom(workspace, 'spdx'))}>
                SBOM SPDX
              </Button>
              <Button variant="secondary" onClick={async () => {
                const rows = await window.abyss.vuln.probeScanners()
                setProbe(Object.fromEntries(rows.map(r => [r.id, r.installed])))
              }}>{L('Detectar escáneres', 'Detect scanners')}</Button>
            </div>
            {findings !== null && findings.length === 0 && (
              <p className="m-0 text-[12.5px] text-ok">{L('Sin vulnerabilidades conocidas en dependencias (OSV).', 'No known vulnerabilities in dependencies (OSV).')}</p>
            )}
            {findings?.map(finding => (
              <div key={`${finding.id}-${finding.package}`}
                className={cx('rounded-xl border p-3', finding.kev ? 'border-danger' : 'border-line', finding.accepted && 'opacity-60')}>
                <p className="m-0 text-[13px] font-semibold text-fg">
                  {finding.kev && <span className="text-danger">[KEV] </span>}
                  {finding.id} · {finding.package}@{finding.version}
                  <span className="pl-2 text-[11.5px] font-normal text-fg-4">
                    EPSS {finding.epss !== null ? `${(finding.epss * 100).toFixed(1)}%` : 'n/a'}
                  </span>
                </p>
                <p className="m-0 py-1 text-[12.5px] leading-relaxed text-fg-2">{finding.summary}</p>
                <div className="flex gap-1.5">
                  <Button variant="secondary" onClick={() => seedComposer(
                    `${L('Actualiza', 'Upgrade')} ${finding.package} ${L('para corregir', 'to fix')} ${finding.id} ${L('en este proyecto y verifica que nada se rompa', 'in this project and verify nothing breaks')}.`,
                  )}>{L('Corregir con agente', 'Fix with agent')}</Button>
                  {finding.accepted ? (
                    <Button variant="secondary" onClick={async () => {
                      await window.abyss.vuln.accept(finding.id, null)
                      void runDashboard()
                    }}>{L('Quitar aceptación', 'Un-accept')} ({finding.note})</Button>
                  ) : (
                    <Button variant="secondary" onClick={async () => {
                      await window.abyss.vuln.accept(finding.id, L('riesgo aceptado', 'accepted risk'))
                      void runDashboard()
                    }}>{L('Aceptar riesgo', 'Accept risk')}</Button>
                  )}
                </div>
              </div>
            ))}
            <div className="grid grid-cols-2 gap-2 pt-2">
              {scanners.map(scanner => (
                <div key={scanner.id} className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">
                    {scanner.name}
                    {scanner.id in probe && (
                      <span className={probe[scanner.id] ? 'pl-2 text-[11px] text-ok' : 'pl-2 text-[11px] text-fg-4'}>
                        {probe[scanner.id] ? L('instalado', 'installed') : L('no instalado', 'not installed')}
                      </span>
                    )}
                  </p>
                  <p className="m-0 py-1 text-[12px] text-fg-3">{scanner.note}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={scanner.launch}>{scanner.launch}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4" title={scanner.install}>{scanner.install}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'cve' && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1.5">
              <input value={query} onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void search() }}
                placeholder="CVE-2024-3094  ·  xz utils  ·  wordpress"
                className={cx(inputCls, 'flex-1')} />
              <Button variant="primary" disabled={busy || !query.trim()} onClick={() => void search()}>
                {busy ? <Spinner size={13} /> : null} {L('Buscar', 'Search')}
              </Button>
            </div>
            {results.map(result => (
              <button key={result.id} type="button" onClick={() => void lookup(result.id)}
                className="cursor-pointer rounded-xl border border-line bg-transparent p-3 text-left hover:bg-hover">
                <span className="block text-[13px] font-semibold text-fg">{result.id}</span>
                <span className="block pt-0.5 text-[12px] leading-relaxed text-fg-3">{result.summary}</span>
              </button>
            ))}
            {detail && (
              <section className="rounded-xl border border-line p-3">
                <p className="m-0 text-[14px] font-semibold text-fg">
                  {detail.id} {detail.kev && <span className="text-danger">[CISA KEV — {L('explotado activamente', 'actively exploited')}]</span>}
                </p>
                <p className="m-0 pt-1 text-[12.5px] font-medium text-fg-2">{detail.plainEnglish}</p>
                <p className="m-0 pt-1 text-[12.5px] leading-relaxed text-fg-2">{detail.summary}</p>
                <p className="m-0 pt-2 font-mono text-[11.5px] leading-relaxed text-fg-3">
                  {detail.vector}<br />
                  CWE: {detail.cwes.join(', ') || '?'} · EPSS: {detail.epss !== null ? `${(detail.epss * 100).toFixed(2)}%` : 'n/a'}
                  {detail.kevDue ? ` · KEV due ${detail.kevDue}` : ''} · {detail.published.slice(0, 10)}
                </p>
                <p className="m-0 break-all pt-1 text-[11.5px] leading-relaxed text-fg-4">
                  {detail.references.join('\n')}
                </p>
                <Button variant="secondary" className="mt-2" onClick={() => seedComposer(
                  `${L('Plan de parcheo para', 'Patch plan for')} ${detail.id}: ${detail.summary.slice(0, 400)}`,
                )}>{L('Plan con agente', 'Plan with agent')}</Button>
              </section>
            )}
          </div>
        )}

        {section === 'watch' && (
          <div className="flex flex-col gap-2">
            <div className="flex gap-1.5">
              <input value={watchInput} onChange={e => setWatchInput(e.target.value)}
                placeholder={L('Producto/proveedor/palabra clave', 'Vendor/product/keyword')}
                className={cx(inputCls, 'flex-1')} />
              <Button variant="secondary" disabled={!watchInput.trim()} onClick={async () => {
                setWatch(await window.abyss.vuln.watchlistSave([...watch, watchInput.trim()]))
                setWatchInput('')
              }}>{L('Añadir', 'Add')}</Button>
              <Button variant="primary" disabled={busy || !watch.length} onClick={async () => {
                setBusy(true)
                const rows = await window.abyss.vuln.watchlistCheck() as {
                  keyword: string; recent: { id: string; summary: string }[]
                }[]
                setBusy(false)
                setWatchOut(rows.map(row =>
                  `## ${row.keyword}\n${row.recent.map(r => `${r.id}: ${r.summary}`).join('\n') || '(none)'}`,
                ).join('\n\n'))
                toast('ok', L('Vigilancia actualizada.', 'Watchlist checked.'))
              }}>{busy ? <Spinner size={13} /> : null} {L('Comprobar ahora', 'Check now')}</Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {watch.map(item => (
                <button key={item} type="button" title={L('Quitar', 'Remove')}
                  onClick={async () => setWatch(await window.abyss.vuln.watchlistSave(watch.filter(w => w !== item)))}
                  className="cursor-pointer rounded-full border border-line-2 bg-transparent px-2.5 py-1 text-[12px] text-fg-2 hover:bg-hover">
                  {item} ×
                </button>
              ))}
            </div>
            <p className="m-0 text-[11.5px] text-fg-4">
              {L('Programa comprobaciones automáticas con Tareas programadas (Workflow).',
                 'Schedule automatic checks with Scheduled tasks (Workflow tab).')}
            </p>
            {watchOut && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{watchOut}</pre>}
          </div>
        )}
      </div>
    </div>
  )
}
