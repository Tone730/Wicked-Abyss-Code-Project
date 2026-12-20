import dns from 'node:dns/promises'
import { execFile } from 'node:child_process'
import type { Tool } from './tools'

/**
 * Network Intelligence: DNS/ISP/IP/website diagnostics from public data.
 * Legitimate diagnostics for domains/IPs Rafael owns or that are public.
 * Keyed presets (Shodan, Censys, VirusTotal…) live in the connector catalog
 * and use Rafael's own keys, encrypted like providers.
 */

const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

const RESOLVERS: Record<string, string> = {
  cloudflare: 'https://cloudflare-dns.com/dns-query',
  google: 'https://dns.google/resolve',
  quad9: 'https://dns.quad9.net:5053/dns-query',
  adguard: 'https://dns.adguard-dns.com/resolve',
}

interface DohAnswer { name: string; type: number; TTL: number; data: string }
interface DohResponse { Status: number; AD?: boolean; Answer?: DohAnswer[]; Authority?: DohAnswer[] }

async function doh(name: string, type: string, resolver = 'cloudflare'): Promise<DohResponse> {
  const base = RESOLVERS[resolver] ?? RESOLVERS.cloudflare
  const url = `${base}?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`
  const res = await fetch(url, {
    headers: { accept: 'application/dns-json' },
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`DoH ${resolver} ${res.status}`)
  return res.json() as Promise<DohResponse>
}

const RECORD_TYPES = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'SOA', 'CNAME', 'SRV', 'CAA', 'PTR']

export async function dnsLookup(domain: string, types?: string[], resolver = 'cloudflare'): Promise<string> {
  const wanted = (types?.length ? types : RECORD_TYPES).filter(t => RECORD_TYPES.includes(t.toUpperCase()))
  const lines: string[] = []
  for (const type of wanted) {
    try {
      const res = await doh(domain, type, resolver)
      const answers = res.Answer ?? []
      lines.push(`${type}: ${answers.length ? answers.map(a => `${a.data} (TTL ${a.TTL})`).join(' | ') : '(none)'}`)
    } catch (error) {
      lines.push(`${type}: error ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return lines.join('\n')
}

export async function dnsPropagation(domain: string, type = 'A'): Promise<string> {
  const rows = await Promise.all(Object.keys(RESOLVERS).map(async resolver => {
    const started = Date.now()
    try {
      const res = await doh(domain, type, resolver)
      const values = (res.Answer ?? []).map(a => a.data).join(', ') || '(none)'
      return `${resolver}: ${values} (${Date.now() - started}ms)`
    } catch (error) {
      return `${resolver}: error ${error instanceof Error ? error.message : String(error)}`
    }
  }))
  const unique = new Set(rows.map(r => r.split(': ')[1]?.split(' (')[0]))
  return `${rows.join('\n')}\n${unique.size <= 1 ? 'Propagated: all resolvers agree.' : `Not fully propagated: ${unique.size} different answers.`}`
}

export async function dnssecCheck(domain: string): Promise<string> {
  const [ds, dnskey, a] = await Promise.all([
    doh(domain, 'DS').catch(() => null),
    doh(domain, 'DNSKEY').catch(() => null),
    doh(domain, 'A').catch(() => null),
  ])
  return [
    `DS record at parent: ${ds?.Answer?.length ? 'present' : 'missing'}`,
    `DNSKEY in zone: ${dnskey?.Answer?.length ? 'present' : 'missing'}`,
    `Authenticated Data (AD) flag: ${a?.AD ? 'set — resolver validated DNSSEC' : 'not set'}`,
    ds?.Answer?.length && dnskey?.Answer?.length
      ? 'Verdict: DNSSEC appears configured.'
      : 'Verdict: DNSSEC not fully configured (needs DS at registrar + DNSKEY in zone).',
  ].join('\n')
}

export async function emailHealth(domain: string): Promise<string> {
  const [mx, txt, dmarc, dkim] = await Promise.all([
    doh(domain, 'MX').catch(() => null),
    doh(domain, 'TXT').catch(() => null),
    doh(`_dmarc.${domain}`, 'TXT').catch(() => null),
    doh(`default._domainkey.${domain}`, 'TXT').catch(() => null),
  ])
  const spf = (txt?.Answer ?? []).map(a => a.data).find(d => d.includes('v=spf1'))
  const dmarcRecord = (dmarc?.Answer ?? []).map(a => a.data).find(d => d.includes('v=DMARC1'))
  const lines = [
    `MX: ${mx?.Answer?.length ? mx.Answer.map(a => a.data).join(' | ') : 'MISSING — domain cannot receive mail'}`,
    `SPF: ${spf ?? 'MISSING — add a v=spf1 TXT record or mail may land in spam'}`,
    `DMARC: ${dmarcRecord ?? 'MISSING — add _dmarc TXT (start with p=none, then quarantine/reject)'}`,
    `DKIM (default selector): ${dkim?.Answer?.length ? 'present' : 'not found at default._domainkey (selector may differ — check your mail provider)'}`,
  ]
  const score = [mx?.Answer?.length, spf, dmarcRecord, dkim?.Answer?.length].filter(Boolean).length
  lines.push(`Deliverability: ${score}/4 checks pass.`)
  return lines.join('\n')
}

const COMMON_SUBS = [
  'www', 'mail', 'api', 'app', 'dev', 'staging', 'test', 'admin', 'blog', 'shop',
  'cdn', 'static', 'assets', 'docs', 'support', 'portal', 'vpn', 'remote', 'ftp',
  'smtp', 'pop', 'imap', 'webmail', 'ns1', 'ns2', 'mx', 'git', 'ci', 'jenkins',
  'grafana', 'kibana', 'db', 'mysql', 'postgres', 'redis', 'mongo', 'elastic',
  'auth', 'login', 'sso', 'beta', 'alpha', 'demo', 'sandbox', 'internal', 'intranet',
]

export async function subdomainDiscovery(domain: string): Promise<string> {
  const found = new Set<string>()
  try {
    const res = await fetch(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`, {
      signal: AbortSignal.timeout(45_000),
    })
    if (res.ok) {
      const rows = await res.json() as { name_value?: string }[]
      for (const row of rows.slice(0, 2000)) {
        for (const name of (row.name_value ?? '').split('\n')) {
          const clean = name.trim().replace(/^\*\./, '').toLowerCase()
          if (clean.endsWith(domain)) found.add(clean)
        }
      }
    }
  } catch { /* crt.sh can be slow; wordlist below still runs */ }
  const resolved: string[] = []
  await Promise.all(COMMON_SUBS.map(async sub => {
    const host = `${sub}.${domain}`
    try {
      const res = await doh(host, 'A')
      if (res.Answer?.length) resolved.push(`${host} → ${res.Answer.map(a => a.data).join(', ')}`)
    } catch { /* not present */ }
  }))
  return [
    `Certificate transparency (crt.sh): ${found.size} names`,
    ...[...found].sort().slice(0, 120),
    '',
    `Common subdomains that resolve: ${resolved.length}`,
    ...resolved.sort(),
  ].join('\n')
}

export function typosquats(domain: string): string[] {
  const [name = '', ...rest] = domain.split('.')
  const tld = rest.join('.') || 'com'
  const variants = new Set<string>()
  for (let i = 0; i < name.length; i++) {
    variants.add(`${name.slice(0, i)}${name.slice(i + 1)}.${tld}`)
    if (i < name.length - 1) {
      variants.add(`${name.slice(0, i)}${name[i + 1]}${name[i]}${name.slice(i + 2)}.${tld}`)
    }
    variants.add(`${name.slice(0, i)}${name[i]}${name.slice(i)}.${tld}`)
  }
  for (const suffix of ['-login', '-secure', '-support', '-verify', '-app', 'online', 'official', '-official']) {
    variants.add(`${name}${suffix}.${tld}`)
  }
  for (const alt of ['com', 'net', 'org', 'io', 'co', 'xyz', 'top', 'site']) {
    if (alt !== tld) variants.add(`${name}.${alt}`)
  }
  variants.delete(domain)
  return [...variants].slice(0, 80)
}

export async function typosquatCheck(domain: string): Promise<string> {
  const variants = typosquats(domain)
  const rows = await Promise.all(variants.slice(0, 40).map(async variant => {
    try {
      const res = await doh(variant, 'A')
      return `${variant}: ${res.Answer?.length ? `REGISTERED/resolves → ${res.Answer[0]?.data}` : 'no A record'}`
    } catch {
      return `${variant}: unknown`
    }
  }))
  return `Typosquat variants of ${domain} (first 40 checked):\n${rows.join('\n')}`
}

export async function resolverBenchmark(): Promise<string> {
  const rows = await Promise.all(Object.keys(RESOLVERS).map(async resolver => {
    const times: number[] = []
    for (let i = 0; i < 3; i++) {
      const started = Date.now()
      try { await doh('example.com', 'A', resolver); times.push(Date.now() - started) } catch { times.push(-1) }
    }
    const ok = times.filter(t => t >= 0)
    return `${resolver}: ${ok.length ? `avg ${Math.round(ok.reduce((a, b) => a + b, 0) / ok.length)}ms` : 'unreachable'} (${times.join(', ')}ms)`
  }))
  return rows.join('\n')
}

export async function ipIntel(ip: string): Promise<string> {
  const [geo, ripe] = await Promise.all([
    fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, { signal: AbortSignal.timeout(20_000) })
      .then(r => r.json() as Promise<Record<string, unknown>>).catch(() => ({} as never)),
    fetch(`https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}`, { signal: AbortSignal.timeout(20_000) })
      .then(r => r.json() as Promise<{ data?: { asns?: string[]; prefix?: string } }>).catch(() => ({} as never)),
  ])
  let reverse = ''
  try { reverse = (await dns.reverse(ip)).join(', ') } catch { reverse = '(no PTR)' }
  return [
    `IP: ${ip}`,
    `Reverse DNS: ${reverse}`,
    `Location: ${geo.city ?? '?'}, ${geo.region ?? '?'}, ${geo.country_name ?? '?'}`,
    `ISP/org: ${geo.org ?? '?'}`,
    `ASN: ${geo.asn ?? (ripe.data?.asns ?? []).join(', ') ?? '?'}`,
    `Prefix: ${ripe.data?.prefix ?? '?'}`,
    `Timezone: ${geo.timezone ?? '?'}`,
  ].join('\n')
}

export async function asnInfo(asn: string): Promise<string> {
  const clean = asn.replace(/^AS/i, '')
  const [overview, prefixes] = await Promise.all([
    fetch(`https://stat.ripe.net/data/as-overview/data.json?resource=AS${clean}`, { signal: AbortSignal.timeout(20_000) })
      .then(r => r.json() as Promise<{ data?: { holder?: string; announced?: boolean } }>).catch(() => ({} as never)),
    fetch(`https://stat.ripe.net/data/announced-prefixes/data.json?resource=AS${clean}`, { signal: AbortSignal.timeout(20_000) })
      .then(r => r.json() as Promise<{ data?: { prefixes?: { prefix: string }[] } }>).catch(() => ({} as never)),
  ])
  const list = prefixes.data?.prefixes ?? []
  return [
    `AS${clean} — ${overview.data?.holder ?? 'unknown holder'}`,
    `Announced: ${overview.data?.announced ? 'yes' : 'no'}`,
    `Prefixes: ${list.length}`,
    ...list.slice(0, 40).map(p => `  ${p.prefix}`),
  ].join('\n')
}

const DNSBLS = [
  'zen.spamhaus.org', 'bl.spamcop.net', 'b.barracudacentral.org',
  'dnsbl.sorbs.net', 'psbl.surriel.com', 'ubl.unsubscore.com',
]

export async function blocklistCheck(ip: string): Promise<string> {
  const parts = ip.split('.')
  if (parts.length !== 4) return 'Blocklist check needs an IPv4 address.'
  const reversed = [...parts].reverse().join('.')
  const rows = await Promise.all(DNSBLS.map(async zone => {
    try {
      const res = await doh(`${reversed}.${zone}`, 'A')
      return `${zone}: ${res.Answer?.length ? `LISTED (${res.Answer.map(a => a.data).join(', ')})` : 'clean'}`
    } catch {
      return `${zone}: unknown`
    }
  }))
  return rows.join('\n')
}

export function subnetCalc(cidr: string): string {
  const [ip = '', bitsRaw = '24'] = cidr.split('/')
  const bits = Math.min(32, Math.max(0, Number(bitsRaw) || 24))
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some(p => Number.isNaN(p) || p < 0 || p > 255)) {
    return 'Use IPv4 CIDR like 192.168.1.0/24'
  }
  const value = parts.reduce((acc, p) => acc * 256 + p, 0)
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0
  const network = (value & mask) >>> 0
  const broadcast = (network | (~mask >>> 0)) >>> 0
  const fmt = (n: number) => [24, 16, 8, 0].map(shift => (n >>> shift) & 0xff).join('.')
  const hosts = bits >= 31 ? (bits === 32 ? 1 : 2) : 2 ** (32 - bits) - 2
  return [
    `Network: ${fmt(network)}/${bits}`,
    `Netmask: ${fmt(mask)}`,
    `Broadcast: ${fmt(broadcast)}`,
    `First host: ${bits >= 31 ? fmt(network) : fmt(network + 1)}`,
    `Last host: ${bits >= 31 ? fmt(broadcast) : fmt(broadcast - 1)}`,
    `Usable hosts: ${hosts.toLocaleString()}`,
  ].join('\n')
}

export function ipv6Forms(address: string): string {
  const clean = address.trim().toLowerCase()
  let groups: string[]
  if (clean.includes('::')) {
    const [left = '', right = ''] = clean.split('::')
    const leftParts = left ? left.split(':') : []
    const rightParts = right ? right.split(':') : []
    const missing = 8 - leftParts.length - rightParts.length
    groups = [...leftParts, ...Array(Math.max(0, missing)).fill('0'), ...rightParts]
  } else {
    groups = clean.split(':')
  }
  if (groups.length !== 8 || groups.some(g => !/^[0-9a-f]{1,4}$/.test(g))) {
    return 'Invalid IPv6 address.'
  }
  const expanded = groups.map(g => g.padStart(4, '0')).join(':')
  let compressed = expanded.replace(/(^|:)0{4}(:0{4})+/g, '::').replace(/:{3,}/, '::')
  compressed = compressed.replace(/(^|:)0+([0-9a-f])/g, '$1$2')
  return `Expanded: ${expanded}\nCompressed: ${compressed}`
}

export async function macVendor(mac: string): Promise<string> {
  const res = await fetch(`https://api.macvendors.com/${encodeURIComponent(mac)}`, {
    signal: AbortSignal.timeout(20_000),
  })
  if (res.status === 404) return 'Vendor not found for that MAC prefix.'
  if (!res.ok) throw new Error(`macvendors ${res.status}`)
  return `${mac} → ${await res.text()}`
}

export async function publicIpInfo(): Promise<string> {
  const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(20_000) })
  const data = await res.json() as Record<string, unknown>
  return [
    `Public IP: ${data.ip ?? '?'}`,
    `ISP: ${data.org ?? '?'}`,
    `Location: ${data.city ?? '?'}, ${data.region ?? '?'}, ${data.country_name ?? '?'}`,
    `ASN: ${data.asn ?? '?'}`,
    `Timezone: ${data.timezone ?? '?'}`,
  ].join('\n')
}

export async function speedTest(): Promise<string> {
  const sizes = [1_000_000, 5_000_000]
  const lines: string[] = []
  for (const size of sizes) {
    const started = Date.now()
    const res = await fetch(`https://speed.cloudflare.com/__down?bytes=${size}`, {
      signal: AbortSignal.timeout(60_000),
    })
    const buf = await res.arrayBuffer()
    const seconds = (Date.now() - started) / 1000
    lines.push(`Download ${(size / 1e6).toFixed(0)}MB: ${((buf.byteLength * 8) / seconds / 1e6).toFixed(1)} Mbps (${seconds.toFixed(2)}s)`)
  }
  const payload = new Uint8Array(1_000_000)
  const started = Date.now()
  await fetch('https://speed.cloudflare.com/__up', {
    method: 'POST', body: payload, signal: AbortSignal.timeout(60_000),
  }).catch(() => null)
  const seconds = (Date.now() - started) / 1000
  lines.push(`Upload 1MB: ${((payload.byteLength * 8) / Math.max(seconds, 0.01) / 1e6).toFixed(1)} Mbps (${seconds.toFixed(2)}s)`)
  return lines.join('\n')
}

function runPing(args: string[]): Promise<string> {
  return new Promise(resolve => {
    execFile(process.platform === 'win32' ? 'ping' : 'ping', args, { timeout: 30_000 }, (error, stdout) => {
      resolve((stdout || error?.message || '').slice(0, 6000))
    })
  })
}

export function pingHost(host: string): Promise<string> {
  return runPing(process.platform === 'win32' ? ['-n', '4', host] : ['-c', '4', host])
}

export function tracerouteHost(host: string): Promise<string> {
  return new Promise(resolve => {
    const cmd = process.platform === 'win32' ? 'tracert' : 'traceroute'
    const args = process.platform === 'win32' ? ['-d', '-h', '20', host] : ['-n', '-m', '20', host]
    execFile(cmd, args, { timeout: 90_000 }, (error, stdout) => {
      resolve((stdout || error?.message || 'traceroute unavailable').slice(0, 8000))
    })
  })
}

export async function siteIntel(url: string): Promise<string> {
  const target = url.startsWith('http') ? url : `https://${url}`
  const host = new URL(target).hostname
  const res = await fetch(target, { redirect: 'follow', signal: AbortSignal.timeout(30_000) })
  const headers = res.headers
  const hints: string[] = []
  const server = headers.get('server') ?? ''
  if (/cloudflare/i.test(server) || headers.get('cf-ray')) hints.push('CDN/WAF: Cloudflare')
  if (headers.get('x-vercel-id')) hints.push('Hosting: Vercel')
  if (headers.get('x-nf-request-id')) hints.push('Hosting: Netlify')
  if (/nginx/i.test(server)) hints.push('Server: nginx')
  if (/apache/i.test(server)) hints.push('Server: Apache')
  if (/microsoft-iis/i.test(server)) hints.push('Server: IIS')
  if (headers.get('x-powered-by')) hints.push(`X-Powered-By: ${headers.get('x-powered-by')}`)
  const [robots, sitemap] = await Promise.all([
    fetch(`https://${host}/robots.txt`, { signal: AbortSignal.timeout(15_000) })
      .then(async r => (r.ok ? (await r.text()).slice(0, 1500) : `(robots.txt ${r.status})`))
      .catch(() => '(robots.txt unreachable)'),
    fetch(`https://${host}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) })
      .then(async r => {
        if (!r.ok) return `(sitemap.xml ${r.status})`
        const text = await r.text()
        return `sitemap.xml: ${(text.match(/<url>/g) ?? []).length} URLs, ${(text.match(/<sitemap>/g) ?? []).length} sub-sitemaps`
      })
      .catch(() => '(sitemap unreachable)'),
  ])
  return [
    `${target} → ${res.status} (final: ${res.url})`,
    `Server: ${server || '(hidden)'}`,
    ...hints,
    '',
    sitemap,
    '',
    'robots.txt:',
    robots,
  ].join('\n')
}

export async function waybackCdx(domain: string): Promise<string> {
  const res = await fetch(
    `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&limit=50&collapse=timestamp:8`,
    { signal: AbortSignal.timeout(45_000) },
  )
  if (!res.ok) throw new Error(`Wayback CDX ${res.status}`)
  const rows = await res.json() as string[][]
  if (rows.length <= 1) return `No snapshots for ${domain}.`
  return rows.slice(1).map(r => `${r[1]} ${r[2]} [${r[4]}]`).join('\n')
}

export async function commonCrawl(domain: string): Promise<string> {
  const indexRes = await fetch('https://index.commoncrawl.org/collinfo.json', { signal: AbortSignal.timeout(30_000) })
  const indexes = await indexRes.json() as { id: string; 'cdx-api': string }[]
  const latest = indexes[0]
  if (!latest) return 'Common Crawl index unavailable.'
  const res = await fetch(
    `${latest['cdx-api']}?url=${encodeURIComponent(domain)}&output=json&limit=30`,
    { signal: AbortSignal.timeout(45_000) },
  )
  if (!res.ok) return `Common Crawl ${latest.id}: no captures (${res.status}).`
  const text = await res.text()
  const rows = text.trim().split('\n').filter(Boolean).slice(0, 30).map(line => {
    try {
      const row = JSON.parse(line) as { timestamp?: string; url?: string; status?: string }
      return `${row.timestamp ?? ''} ${row.url ?? ''} [${row.status ?? ''}]`
    } catch { return line.slice(0, 200) }
  })
  return `Common Crawl ${latest.id}:\n${rows.join('\n') || '(no captures)'}`
}

const DISPOSABLE = new Set([
  'mailinator.com', 'tempmail.com', '10minutemail.com', 'guerrillamail.com',
  'yopmail.com', 'throwaway.email', 'sharklasers.com', 'getnada.com',
])

export async function emailFormatCheck(email: string): Promise<string> {
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
  const domain = email.split('@')[1] ?? ''
  const lines = [`Format: ${valid ? 'valid' : 'invalid'}`, `Domain: ${domain}`]
  if (domain) {
    lines.push(`Disposable domain: ${DISPOSABLE.has(domain.toLowerCase()) ? 'YES (known throwaway)' : 'not in known list'}`)
    lines.push(await emailHealth(domain))
  }
  return lines.join('\n')
}

export const NETWORK_TOOLS: Tool[] = [
  {
    schema: {
      name: 'dns_lookup',
      description: 'Full DNS record lookup (A/AAAA/MX/TXT/NS/SOA/CNAME/SRV/CAA/PTR) via DNS-over-HTTPS with resolver choice.',
      input_schema: {
        type: 'object',
        properties: {
          domain: { type: 'string' },
          types: { type: 'array', items: { type: 'string' } },
          resolver: { type: 'string', enum: ['cloudflare', 'google', 'quad9', 'adguard'] },
        },
        required: ['domain'],
      },
    },
    kind: 'read', paths: () => [],
    run: async input => ({
      text: await dnsLookup(str(input, 'domain'), input.types as string[] | undefined, str(input, 'resolver') || 'cloudflare'),
    }),
  },
  {
    schema: {
      name: 'domain_intel',
      description: 'Domain health: email deliverability (MX/SPF/DKIM/DMARC), DNSSEC, propagation, subdomains, typosquats. Public data only.',
      input_schema: {
        type: 'object',
        properties: {
          domain: { type: 'string' },
          check: { type: 'string', enum: ['email', 'dnssec', 'propagation', 'subdomains', 'typosquat', 'all'] },
        },
        required: ['domain'],
      },
    },
    kind: 'read', paths: () => [],
    run: async input => {
      const domain = str(input, 'domain')
      const check = str(input, 'check') || 'all'
      const parts: string[] = []
      if (check === 'email' || check === 'all') parts.push(`## Email health\n${await emailHealth(domain)}`)
      if (check === 'dnssec' || check === 'all') parts.push(`## DNSSEC\n${await dnssecCheck(domain)}`)
      if (check === 'propagation' || check === 'all') parts.push(`## Propagation\n${await dnsPropagation(domain)}`)
      if (check === 'subdomains') parts.push(await subdomainDiscovery(domain))
      if (check === 'typosquat') parts.push(await typosquatCheck(domain))
      return { text: parts.join('\n\n') }
    },
  },
  {
    schema: {
      name: 'ip_intel',
      description: 'IP geolocation, ISP/ASN (RIPEstat), reverse DNS, blocklist status. Public data only.',
      input_schema: { type: 'object', properties: { ip: { type: 'string' } }, required: ['ip'] },
    },
    kind: 'read', paths: () => [],
    run: async input => ({
      text: `${await ipIntel(str(input, 'ip'))}\n\nBlocklists:\n${await blocklistCheck(str(input, 'ip'))}`,
    }),
  },
  {
    schema: {
      name: 'site_intel',
      description: 'Website/hosting intel: server/CDN/WAF hints, robots.txt, sitemap, Wayback CDX, Common Crawl.',
      input_schema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
    },
    kind: 'read', paths: () => [],
    run: async input => ({ text: await siteIntel(str(input, 'url')) }),
  },
]
