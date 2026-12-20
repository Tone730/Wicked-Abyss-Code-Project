import dns from 'node:dns/promises'
import type { Tool } from './tools'

/**
 * OSINT (public data only) + keyless public APIs as agent tools.
 * No private-data aggregation, no breach dumps: every source here is a
 * public API or public record about a domain/IP/username the user names.
 */

const P = { type: 'string' }
const N = { type: 'number' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const res = await fetch(url, {
    headers: { 'user-agent': 'WickedAbyss/1.0 (desktop app)', accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`)
  return res.json()
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { 'user-agent': 'WickedAbyss/1.0 (desktop app)' },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).hostname}`)
  return res.text()
}

const pretty = (value: unknown, max = 20_000) => JSON.stringify(value, null, 2).slice(0, max)
const cleanDomain = (raw: string) => raw.trim().replace(/^https?:\/\//, '').split('/')[0]!.toLowerCase()

// ── OSINT ────────────────────────────────────────────────────────────────────

export const dnsDohTool: Tool = {
  schema: schema('dns_doh',
    'DNS lookup over HTTPS (Cloudflare DoH): A, AAAA, MX, TXT, NS, CNAME, SOA, CAA, SRV, PTR. Public records only.',
    { name: P, type: P }, ['name']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const name = cleanDomain(String(input.name ?? ''))
    const type = String(input.type ?? 'A').toUpperCase()
    const data = await getJson(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}`, {
      accept: 'application/dns-json',
    }) as { Answer?: { name: string; type: number; TTL: number; data: string }[]; Status: number }
    if (!data.Answer?.length) return { text: `No ${type} records for ${name} (status ${data.Status}).` }
    return { text: data.Answer.map(a => `${a.name} ${type} ${a.data} (TTL ${a.TTL})`).join('\n') }
  },
}

export const rdapTool: Tool = {
  schema: schema('rdap_lookup',
    'WHOIS/RDAP for a domain or IP: registrar, creation/expiry dates, status, nameservers (public registry data).',
    { query: P }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const query = cleanDomain(String(input.query ?? ''))
    const isIp = /^[\d.]+$/.test(query) || query.includes(':')
    const data = await getJson(`https://rdap.org/${isIp ? 'ip' : 'domain'}/${encodeURIComponent(query)}`) as Record<string, unknown>
    const events = (data.events as { eventAction: string; eventDate: string }[] | undefined) ?? []
    const entities = (data.entities as { roles?: string[]; vcardArray?: unknown[] }[] | undefined) ?? []
    const registrar = entities.find(e => e.roles?.includes('registrar'))
    const lines = [
      `Name: ${data.ldhName ?? data.name ?? query}`,
      `Status: ${((data.status as string[]) ?? []).join(', ') || '-'}`,
      ...events.map(e => `${e.eventAction}: ${e.eventDate}`),
      `Nameservers: ${((data.nameservers as { ldhName: string }[]) ?? []).map(n => n.ldhName).join(', ') || '-'}`,
      registrar ? `Registrar entity: ${pretty(registrar.vcardArray, 600)}` : '',
    ].filter(Boolean)
    return { text: lines.join('\n') }
  },
}

export const ipAsnTool: Tool = {
  schema: schema('ip_intel',
    'IP geolocation + ISP/ASN lookup via ip-api (keyless). Leave ip empty for your own public IP.',
    { ip: P }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const ip = String(input.ip ?? '').trim()
    const data = await getJson(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,message,country,regionName,city,zip,lat,lon,timezone,isp,org,as,asname,reverse,mobile,proxy,hosting,query`)
    return { text: pretty(data) }
  },
}

export const crtshTool: Tool = {
  schema: schema('cert_transparency',
    'Certificate transparency search (crt.sh): subdomains and certificates issued for a domain — public logs.',
    { domain: P }, ['domain']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const domain = cleanDomain(String(input.domain ?? ''))
    const data = await getJson(`https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`) as
      { name_value: string; issuer_name: string; not_before: string; not_after: string }[]
    const names = [...new Set(data.flatMap(c => c.name_value.split('\n')))].sort()
    const recent = data.slice(0, 10).map(c => `${c.name_value.split('\n')[0]} · ${c.issuer_name} · ${c.not_before} → ${c.not_after}`)
    return {
      text: `${names.length} unique names for ${domain}:\n${names.slice(0, 200).join('\n')}\n\nRecent certificates:\n${recent.join('\n')}`.slice(0, 24_000),
    }
  },
}

export const waybackTool: Tool = {
  schema: schema('wayback_lookup',
    'Wayback Machine: is a URL archived, first/last snapshot, snapshot count.',
    { url: P }, ['url']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const url = String(input.url ?? '').trim()
    const available = await getJson(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`) as {
      archived_snapshots?: { closest?: { url: string; timestamp: string; status: string } }
    }
    const cdx = await getText(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=text&fl=timestamp,original,statuscode&collapse=timestamp:8&limit=20`)
    return {
      text: [
        available.archived_snapshots?.closest
          ? `Closest snapshot: ${available.archived_snapshots.closest.url} (${available.archived_snapshots.closest.timestamp}, HTTP ${available.archived_snapshots.closest.status})`
          : 'No snapshot available.',
        cdx.trim() ? `\nSample snapshots (by day):\n${cdx.trim()}` : '',
      ].join('\n'),
    }
  },
}

export const profileLookupTool: Tool = {
  schema: schema('profile_lookup',
    'Public GitHub or GitLab profile + top repositories for a username (official public APIs).',
    { service: { type: 'string', enum: ['github', 'gitlab'] }, username: P }, ['username']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const username = String(input.username ?? '').trim()
    if (String(input.service ?? 'github') === 'gitlab') {
      const users = await getJson(`https://gitlab.com/api/v4/users?username=${encodeURIComponent(username)}`) as Record<string, unknown>[]
      if (!users.length) return { text: `No GitLab user "${username}".`, isError: true }
      const user = users[0]!
      const projects = await getJson(`https://gitlab.com/api/v4/users/${user.id}/projects?per_page=10&order_by=last_activity_at`) as Record<string, unknown>[]
      return {
        text: pretty({
          name: user.name, username: user.username, bio: user.bio, location: user.location,
          followers: user.followers, created: user.created_at, url: user.web_url,
          projects: projects.map(p => ({ name: p.path_with_namespace, stars: p.star_count, url: p.web_url })),
        }),
      }
    }
    const user = await getJson(`https://api.github.com/users/${encodeURIComponent(username)}`) as Record<string, unknown>
    const repos = await getJson(`https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=stars&per_page=10`) as Record<string, unknown>[]
    return {
      text: pretty({
        name: user.name, login: user.login, bio: user.bio, company: user.company, location: user.location,
        followers: user.followers, following: user.following, publicRepos: user.public_repos,
        created: user.created_at, url: user.html_url,
        topRepos: repos.map(r => ({ name: r.full_name, stars: r.stargazers_count, language: r.language, url: r.html_url })),
      }),
    }
  },
}

export const fingerprintTool: Tool = {
  schema: schema('tech_fingerprint',
    'Fingerprint a public website from its headers/HTML: server, framework hints, security headers present/missing.',
    { url: P }, ['url']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    let url = String(input.url ?? '').trim()
    if (!/^https?:\/\//.test(url)) url = `https://${url}`
    const res = await fetch(url, {
      headers: { 'user-agent': 'WickedAbyss/1.0 (desktop app)' },
      signal: AbortSignal.timeout(30_000), redirect: 'follow',
    })
    const html = (await res.text()).slice(0, 200_000)
    const headers = Object.fromEntries(res.headers.entries())
    const hints: string[] = []
    const check = (label: string, pattern: RegExp, haystack: string) => { if (pattern.test(haystack)) hints.push(label) }
    check('WordPress', /wp-content|wp-includes/, html)
    check('Next.js', /__NEXT_DATA__|\/_next\//, html)
    check('Nuxt', /__NUXT__|\/_nuxt\//, html)
    check('React', /data-reactroot|react-dom/, html)
    check('Vue', /data-v-[a-f0-9]{8}|vue(\.min)?\.js/, html)
    check('Angular', /ng-version/, html)
    check('Shopify', /cdn\.shopify\.com/, html)
    check('Cloudflare', /cloudflare/i, headers.server ?? '')
    check('nginx', /nginx/i, headers.server ?? '')
    check('Apache', /apache/i, headers.server ?? '')
    check('PHP', /php/i, headers['x-powered-by'] ?? '')
    check('ASP.NET', /asp\.net/i, headers['x-powered-by'] ?? '')
    const generator = /<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i.exec(html)?.[1]
    const security = ['strict-transport-security', 'content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy']
    return {
      text: [
        `${url} → HTTP ${res.status} (final: ${res.url})`,
        `Server: ${headers.server ?? '-'} · Powered by: ${headers['x-powered-by'] ?? '-'}`,
        generator ? `Generator: ${generator}` : '',
        `Detected: ${hints.join(', ') || 'nothing conclusive'}`,
        `Security headers present: ${security.filter(h => headers[h]).join(', ') || 'none'}`,
        `Security headers missing: ${security.filter(h => !headers[h]).join(', ') || 'none'}`,
      ].filter(Boolean).join('\n'),
    }
  },
}

export const emailCheckTool: Tool = {
  schema: schema('email_check',
    'Validate an email format and check the domain can receive mail (MX records, SPF/DMARC presence). No sending, no breach data.',
    { email: P }, ['email']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const email = String(input.email ?? '').trim()
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
    if (!valid) return { text: `"${email}" is not a valid email format.`, isError: true }
    const domain = email.split('@')[1]!.toLowerCase()
    const [mx, spf, dmarc] = await Promise.all([
      dns.resolveMx(domain).catch(() => []),
      dns.resolveTxt(domain).then(rows => rows.map(r => r.join('')).find(t => t.startsWith('v=spf1'))).catch(() => undefined),
      dns.resolveTxt(`_dmarc.${domain}`).then(rows => rows.map(r => r.join('')).find(t => t.startsWith('v=DMARC1'))).catch(() => undefined),
    ])
    const disposable = /^(mailinator|tempmail|10minutemail|guerrillamail|yopmail|throwaway|fakeinbox)\./.test(domain)
    return {
      text: [
        `${email}: format OK${disposable ? ' (disposable-looking domain)' : ''}`,
        `MX: ${mx.length ? mx.sort((a, b) => a.priority - b.priority).map(m => `${m.priority} ${m.exchange}`).join(', ') : 'none — domain cannot receive mail'}`,
        `SPF: ${spf ?? 'missing'}`,
        `DMARC: ${dmarc ?? 'missing'}`,
      ].join('\n'),
    }
  },
}

export const phoneFormatTool: Tool = {
  schema: schema('phone_format',
    'Parse/format a phone number: country from dialing code, E.164 form, length sanity. Offline heuristics, no carrier database.',
    { number: P }, ['number']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const raw = String(input.number ?? '').trim()
    const digits = raw.replace(/[^\d+]/g, '')
    const codes: [string, string][] = [
      ['+1', 'US/Canada'], ['+34', 'Spain'], ['+52', 'Mexico'], ['+54', 'Argentina'], ['+55', 'Brazil'],
      ['+56', 'Chile'], ['+57', 'Colombia'], ['+51', 'Peru'], ['+58', 'Venezuela'], ['+44', 'UK'],
      ['+33', 'France'], ['+49', 'Germany'], ['+39', 'Italy'], ['+351', 'Portugal'], ['+91', 'India'],
      ['+81', 'Japan'], ['+86', 'China'], ['+82', 'South Korea'], ['+61', 'Australia'], ['+7', 'Russia/Kazakhstan'],
    ]
    const match = codes.sort((a, b) => b[0].length - a[0].length).find(([code]) => digits.startsWith(code))
    const national = match ? digits.slice(match[0].length) : digits.replace(/^\+/, '')
    return {
      text: [
        `Input: ${raw}`,
        `E.164-ish: ${digits.startsWith('+') ? digits : `+${digits}`}`,
        `Country: ${match ? `${match[1]} (${match[0]})` : 'unknown dialing code'}`,
        `National number: ${national} (${national.length} digits${national.length >= 7 && national.length <= 12 ? ', plausible length' : ', unusual length'})`,
      ].join('\n'),
    }
  },
}

// ── keyless APIs ─────────────────────────────────────────────────────────────

export const weatherTool: Tool = {
  schema: schema('weather',
    'Current weather + 3-day forecast for a place (Open-Meteo, keyless).',
    { place: P }, ['place']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const place = String(input.place ?? '').trim()
    const geo = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1`) as {
      results?: { name: string; country: string; latitude: number; longitude: number }[]
    }
    const hit = geo.results?.[0]
    if (!hit) return { text: `Place "${place}" not found.`, isError: true }
    const data = await getJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=3&timezone=auto',
    ) as { current: Record<string, unknown>; daily: Record<string, unknown[]> }
    return { text: `${hit.name}, ${hit.country}\nNow: ${pretty(data.current, 600)}\nDaily: ${pretty(data.daily, 1200)}` }
  },
}

export const fxTool: Tool = {
  schema: schema('exchange_rates',
    'Currency conversion (keyless rates). Example: amount=100, from=USD, to=EUR.',
    { amount: N, from: P, to: P }, ['from', 'to']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const from = String(input.from).toUpperCase()
    const to = String(input.to).toUpperCase()
    const amount = Number(input.amount ?? 1)
    const data = await getJson(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`) as {
      rates?: Record<string, number>; time_last_update_utc?: string
    }
    const rate = data.rates?.[to]
    if (!rate) return { text: `No rate ${from}→${to}.`, isError: true }
    return { text: `${amount} ${from} = ${(amount * rate).toFixed(4)} ${to} (rate ${rate}, updated ${data.time_last_update_utc ?? '-'})` }
  },
}

export const cryptoTool: Tool = {
  schema: schema('crypto_prices',
    'Crypto prices via CoinGecko free API. ids like "bitcoin,ethereum,solana".',
    { ids: P, currency: P }, ['ids']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const ids = String(input.ids).toLowerCase().replace(/\s+/g, '')
    const currency = String(input.currency ?? 'usd').toLowerCase()
    const data = await getJson(
      `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=${encodeURIComponent(currency)}&include_24hr_change=true&include_market_cap=true`,
    )
    return { text: pretty(data) }
  },
}

export const qrTool: Tool = {
  schema: schema('qr_code',
    'QR code image URL for any text/URL (api.qrserver.com, keyless). Returns a ready-to-embed image link.',
    { text: P, size: N }, ['text']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const size = Math.min(1000, Math.max(64, Number(input.size ?? 320)))
    const url = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(String(input.text ?? ''))}`
    return { text: `QR image: ${url}\nMarkdown: ![QR](${url})` }
  },
}

export const unfurlTool: Tool = {
  schema: schema('url_unfurl',
    'URL metadata: title, description, Open Graph image, favicon, final URL after redirects.',
    { url: P }, ['url']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    let url = String(input.url ?? '').trim()
    if (!/^https?:\/\//.test(url)) url = `https://${url}`
    const res = await fetch(url, {
      headers: { 'user-agent': 'WickedAbyss/1.0 (desktop app)' },
      signal: AbortSignal.timeout(30_000), redirect: 'follow',
    })
    const html = (await res.text()).slice(0, 300_000)
    const meta = (name: string) =>
      new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)`, 'i').exec(html)?.[1]
      ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${name}["']`, 'i').exec(html)?.[1]
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim()
    return {
      text: pretty({
        url: res.url, status: res.status, title,
        description: meta('description') ?? meta('og:description'),
        ogTitle: meta('og:title'), ogImage: meta('og:image'), ogType: meta('og:type'),
        siteName: meta('og:site_name'),
        favicon: `${new URL(res.url).origin}/favicon.ico`,
      }),
    }
  },
}

export const rssTool: Tool = {
  schema: schema('rss_read',
    'Read an RSS/Atom feed: latest entries with titles, links and dates.',
    { url: P, limit: N }, ['url']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const xml = await getText(String(input.url ?? ''))
    const limit = Math.min(30, Math.max(1, Number(input.limit ?? 10)))
    const items = [...xml.matchAll(/<(?:item|entry)[\s>]([\s\S]*?)<\/(?:item|entry)>/g)].slice(0, limit)
    const pick = (block: string, tag: string) =>
      new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`).exec(block)?.[1]?.trim()
    const link = (block: string) =>
      pick(block, 'link') ?? /<link[^>]+href=["']([^"']+)/.exec(block)?.[1] ?? ''
    if (!items.length) return { text: 'No feed entries found (is that an RSS/Atom URL?).', isError: true }
    return {
      text: items.map(([, block]) => `- ${pick(block!, 'title') ?? '(untitled)'}\n  ${link(block!)}\n  ${pick(block!, 'pubDate') ?? pick(block!, 'updated') ?? ''}`).join('\n'),
    }
  },
}

export const wikipediaTool: Tool = {
  schema: schema('wikipedia',
    'Wikipedia search + summary (keyless). lang like en/es.',
    { query: P, lang: P }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const lang = String(input.lang ?? 'en').slice(0, 5)
    const query = String(input.query ?? '')
    const search = await getJson(
      `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=5`,
    ) as { query?: { search?: { title: string }[] } }
    const title = search.query?.search?.[0]?.title
    if (!title) return { text: `Nothing on Wikipedia for "${query}".`, isError: true }
    const summary = await getJson(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`) as {
      title: string; extract: string; content_urls?: { desktop?: { page: string } }
    }
    const others = (search.query?.search ?? []).slice(1).map(s => s.title).join(', ')
    return { text: `# ${summary.title}\n${summary.extract}\n${summary.content_urls?.desktop?.page ?? ''}${others ? `\nAlso: ${others}` : ''}` }
  },
}

export const dictionaryTool: Tool = {
  schema: schema('dictionary',
    'English dictionary definitions (dictionaryapi.dev, keyless).',
    { word: P }, ['word']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const word = String(input.word ?? '').trim()
    const data = await getJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`) as {
      phonetic?: string
      meanings: { partOfSpeech: string; definitions: { definition: string; example?: string }[] }[]
    }[]
    const entry = data[0]
    if (!entry) return { text: `No definition for "${word}".`, isError: true }
    return {
      text: [
        `${word} ${entry.phonetic ?? ''}`,
        ...entry.meanings.flatMap(m => [
          `\n${m.partOfSpeech}:`,
          ...m.definitions.slice(0, 3).map(d => `  - ${d.definition}${d.example ? ` ("${d.example}")` : ''}`),
        ]),
      ].join('\n'),
    }
  },
}

export const translateTool: Tool = {
  schema: schema('translate_text',
    'Translate text via a public LibreTranslate instance (keyless; quality varies). source/target language codes, source=auto allowed.',
    { text: P, source: P, target: P }, ['text', 'target']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const res = await fetch('https://libretranslate.com/translate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        q: String(input.text ?? ''),
        source: String(input.source ?? 'auto'),
        target: String(input.target ?? 'en'),
        format: 'text',
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) throw new Error(`LibreTranslate HTTP ${res.status} (public instance may need a key now; try the model itself instead)`)
    const data = await res.json() as { translatedText: string; detectedLanguage?: { language: string } }
    return { text: `${data.translatedText}${data.detectedLanguage ? `\n(detected: ${data.detectedLanguage.language})` : ''}` }
  },
}

export const geocodeTool: Tool = {
  schema: schema('geocode',
    'Geocode a place name to coordinates, or reverse-geocode "lat,lon" (Nominatim/OpenStreetMap, keyless).',
    { query: P }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const query = String(input.query ?? '').trim()
    const coords = /^(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)$/.exec(query)
    if (coords) {
      const data = await getJson(`https://nominatim.openstreetmap.org/reverse?lat=${coords[1]}&lon=${coords[2]}&format=json`)
      return { text: pretty(data, 4000) }
    }
    const data = await getJson(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`) as
      { display_name: string; lat: string; lon: string; type: string }[]
    if (!data.length) return { text: `No place found for "${query}".`, isError: true }
    return { text: data.map(d => `${d.display_name}\n  ${d.lat}, ${d.lon} (${d.type})`).join('\n') }
  },
}

export const holidaysTool: Tool = {
  schema: schema('holidays',
    'Public holidays for a country/year (Nager.Date, keyless). Country code like US, ES, MX.',
    { country: P, year: N }, ['country']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const country = String(input.country).toUpperCase()
    const year = Number(input.year ?? new Date().getFullYear())
    const data = await getJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/${encodeURIComponent(country)}`) as
      { date: string; localName: string; name: string }[]
    return { text: data.map(h => `${h.date} · ${h.localName} (${h.name})`).join('\n') }
  },
}

export const fakerTool: Tool = {
  schema: schema('random_data',
    'Random test data: fake people (randomuser.me) plus UUIDs/passwords/numbers generated locally.',
    { count: N }),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const count = Math.min(20, Math.max(1, Number(input.count ?? 5)))
    const data = await getJson(`https://randomuser.me/api/?results=${count}&inc=name,email,login,location,phone`) as {
      results: Record<string, unknown>[]
    }
    return { text: pretty(data.results, 16_000) }
  },
}

let publicApisCache: { at: number; text: string } | null = null

export const publicApisTool: Tool = {
  schema: schema('public_apis_search',
    'Search the public-apis directory (hundreds of free/keyless APIs) by keyword, so new integrations can be discovered.',
    { query: P }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(input) {
    const query = String(input.query ?? '').toLowerCase()
    if (!publicApisCache || Date.now() - publicApisCache.at > 24 * 3600_000) {
      publicApisCache = {
        at: Date.now(),
        text: await getText('https://raw.githubusercontent.com/public-apis/public-apis/master/README.md'),
      }
    }
    const rows = publicApisCache.text.split('\n')
      .filter(line => line.startsWith('| [') && line.toLowerCase().includes(query))
      .slice(0, 40)
      .map(line => line.split('|').slice(1, 5).map(cell => cell.trim()).join(' · '))
    return { text: rows.length ? rows.join('\n') : `No public APIs match "${query}".` }
  },
}

export const INTEL_TOOLS: Tool[] = [
  dnsDohTool, rdapTool, ipAsnTool, crtshTool, waybackTool, profileLookupTool,
  fingerprintTool, emailCheckTool, phoneFormatTool,
  weatherTool, fxTool, cryptoTool, qrTool, unfurlTool, rssTool, wikipediaTool,
  dictionaryTool, translateTool, geocodeTool, holidaysTool, fakerTool, publicApisTool,
]
