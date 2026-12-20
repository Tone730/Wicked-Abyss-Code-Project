import { useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

const ACTIONS: { id: string; label: [string, string]; placeholder: string; group: string }[] = [
  { id: 'dns', label: ['Registros DNS completos', 'Full DNS records'], placeholder: 'example.com', group: 'DNS' },
  { id: 'propagation', label: ['Propagación DNS', 'DNS propagation'], placeholder: 'example.com', group: 'DNS' },
  { id: 'dnssec', label: ['Estado DNSSEC', 'DNSSEC status'], placeholder: 'example.com', group: 'DNS' },
  { id: 'subdomains', label: ['Subdominios (crt.sh + comunes)', 'Subdomains (crt.sh + common)'], placeholder: 'example.com', group: 'DNS' },
  { id: 'typosquat', label: ['Variantes typosquat', 'Typosquat variants'], placeholder: 'example.com', group: 'DNS' },
  { id: 'resolvers', label: ['Benchmark de resolvers', 'Resolver benchmark'], placeholder: '', group: 'DNS' },
  { id: 'email', label: ['Salud de correo (MX/SPF/DKIM/DMARC)', 'Email health (MX/SPF/DKIM/DMARC)'], placeholder: 'example.com', group: 'Email' },
  { id: 'email-format', label: ['Validar email + desechable', 'Email format + disposable'], placeholder: 'you@example.com', group: 'Email' },
  { id: 'ip', label: ['IP: geo + ISP/ASN + reverso', 'IP: geo + ISP/ASN + reverse'], placeholder: '8.8.8.8', group: 'IP / ISP' },
  { id: 'asn', label: ['Info ASN/BGP (RIPEstat)', 'ASN/BGP info (RIPEstat)'], placeholder: 'AS15169', group: 'IP / ISP' },
  { id: 'blocklist', label: ['Listas negras (DNSBL)', 'Blocklists (DNSBL)'], placeholder: '1.2.3.4', group: 'IP / ISP' },
  { id: 'subnet', label: ['Calculadora de subred', 'Subnet calculator'], placeholder: '192.168.1.0/24', group: 'IP / ISP' },
  { id: 'ipv6', label: ['IPv6 expandir/comprimir', 'IPv6 expand/compress'], placeholder: '2001:db8::1', group: 'IP / ISP' },
  { id: 'mac', label: ['Fabricante MAC', 'MAC vendor'], placeholder: '00:1A:2B:3C:4D:5E', group: 'IP / ISP' },
  { id: 'public-ip', label: ['Mi IP pública + ISP', 'My public IP + ISP'], placeholder: '', group: 'IP / ISP' },
  { id: 'speed', label: ['Test de velocidad', 'Internet speed test'], placeholder: '', group: 'Connection' },
  { id: 'ping', label: ['Ping', 'Ping'], placeholder: 'example.com', group: 'Connection' },
  { id: 'traceroute', label: ['Traceroute', 'Traceroute'], placeholder: 'example.com', group: 'Connection' },
  { id: 'site', label: ['Intel del sitio (CDN/WAF/robots/sitemap)', 'Site intel (CDN/WAF/robots/sitemap)'], placeholder: 'example.com', group: 'Website' },
  { id: 'wayback', label: ['Wayback CDX', 'Wayback CDX explorer'], placeholder: 'example.com', group: 'Website' },
  { id: 'commoncrawl', label: ['Common Crawl', 'Common Crawl search'], placeholder: 'example.com', group: 'Website' },
]

export function NetworkPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const [action, setAction] = useState('dns')
  const [value, setValue] = useState('')
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const current = ACTIONS.find(a => a.id === action)
  const groups = [...new Set(ACTIONS.map(a => a.group))]

  const run = async () => {
    setBusy(true)
    const res = await window.abyss.network.run(action, value)
    setBusy(false)
    setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[280px] shrink-0 flex-col gap-1 overflow-y-auto border-r border-line p-3">
        <div className="flex items-center justify-between pb-1">
          <h3 className="m-0 text-[12.5px] font-semibold text-fg">Network Intelligence</h3>
          <Toggle
            checked={settings?.networkToolsEnabled ?? false}
            onChange={v => void updateSettings({ networkToolsEnabled: v })}
            label={L('Herramientas de red', 'Network tools')}
          />
        </div>
        <p className="m-0 pb-2 text-[11px] leading-relaxed text-fg-4">
          {L(
            'Datos públicos y diagnósticos para dominios/IP tuyos o públicos. Presets con tu clave en Toolbox: Shodan, Censys, GreyNoise, VirusTotal, urlscan.io, AbuseIPDB, SecurityTrails.',
            'Public data and diagnostics for domains/IPs you own or that are public. Keyed presets in Toolbox: Shodan, Censys, GreyNoise, VirusTotal, urlscan.io, AbuseIPDB, SecurityTrails.',
          )}
        </p>
        {groups.map(group => (
          <div key={group}>
            <p className="m-0 px-1 pb-0.5 pt-2 text-[10.5px] font-medium uppercase tracking-[0.06em] text-fg-4">{group}</p>
            {ACTIONS.filter(a => a.group === group).map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAction(item.id)}
                className={cx(
                  'block w-full cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
                  action === item.id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover',
                )}
              >
                {es ? item.label[0] : item.label[1]}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
        <div className="flex gap-1.5">
          <input
            value={value}
            onChange={e => setValue(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') void run() }}
            placeholder={current?.placeholder || L('(sin entrada)', '(no input needed)')}
            className={cx(inputCls, 'flex-1')}
          />
          <Button variant="primary" disabled={busy} onClick={() => void run()}>
            {busy ? <Spinner size={13} /> : null} {L('Ejecutar', 'Run')}
          </Button>
        </div>
        <pre className="m-0 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[12px] leading-relaxed text-fg-2">
          {out || L(
            'Elige una herramienta, escribe un dominio/IP y ejecuta. El agente también puede usar dns_lookup, domain_intel, ip_intel y site_intel.',
            'Pick a tool, enter a domain/IP, and run. The agent can also use dns_lookup, domain_intel, ip_intel and site_intel.',
          )}
        </pre>
      </div>
    </div>
  )
}
