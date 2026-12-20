import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import type { Tool } from './tools'
import { userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'

/**
 * Vulnerability intelligence for Rafael's own systems/projects (defensive).
 * Official APIs: NVD, CVE.org, FIRST EPSS, CISA KEV, OSV, GitHub Advisory.
 * Reference/remediation only — no exploit weaponization.
 */
const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

export interface CveDetail {
  id: string
  summary: string
  published: string
  cvss: number | null
  severity: string
  vector: string
  cwes: string[]
  epss: number | null
  epssPercentile: number | null
  kev: boolean
  kevDue: string
  references: string[]
  plainEnglish: string
}

function severityOf(score: number | null): string {
  if (score === null) return 'unknown'
  if (score >= 9) return 'critical'
  if (score >= 7) return 'high'
  if (score >= 4) return 'medium'
  if (score > 0) return 'low'
  return 'none'
}

export function explainCvss(vector: string, score: number | null): string {
  const parts: string[] = []
  if (/AV:N/.test(vector)) parts.push('attackable over the network')
  if (/AV:A/.test(vector)) parts.push('needs adjacent-network access')
  if (/AV:L/.test(vector)) parts.push('needs local access')
  if (/AV:P/.test(vector)) parts.push('needs physical access')
  if (/AC:L/.test(vector)) parts.push('easy to exploit')
  if (/AC:H/.test(vector)) parts.push('hard to exploit')
  if (/PR:N/.test(vector)) parts.push('no account needed')
  if (/PR:L/.test(vector)) parts.push('needs a low-privilege account')
  if (/PR:H/.test(vector)) parts.push('needs admin')
  if (/UI:N/.test(vector)) parts.push('no user interaction')
  if (/UI:R/.test(vector)) parts.push('needs a user to click/open something')
  if (/C:H/.test(vector)) parts.push('can leak sensitive data')
  if (/I:H/.test(vector)) parts.push('can modify data/system')
  if (/A:H/.test(vector)) parts.push('can take the system down')
  return `CVSS ${score ?? '?'} (${severityOf(score)}): ${parts.join(', ') || 'see vector'}.`
}

let kevCache: { at: number; ids: Map<string, string> } | null = null

export async function kevCatalog(): Promise<Map<string, string>> {
  if (kevCache && Date.now() - kevCache.at < 12 * 3600_000) return kevCache.ids
  const res = await fetch(
    'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json',
    { signal: AbortSignal.timeout(45_000) },
  )
  if (!res.ok) throw new Error(`CISA KEV ${res.status}`)
  const data = await res.json() as { vulnerabilities?: { cveID: string; dueDate?: string }[] }
  const ids = new Map<string, string>()
  for (const vuln of data.vulnerabilities ?? []) ids.set(vuln.cveID, vuln.dueDate ?? '')
  kevCache = { at: Date.now(), ids }
  return ids
}

export async function epssScores(cves: string[]): Promise<Map<string, { epss: number; percentile: number }>> {
  const out = new Map<string, { epss: number; percentile: number }>()
  const ids = cves.filter(id => /^CVE-\d+-\d+$/i.test(id)).slice(0, 100)
  if (!ids.length) return out
  const res = await fetch(
    `https://api.first.org/data/v1/epss?cve=${ids.map(id => id.toUpperCase()).join(',')}`,
    { signal: AbortSignal.timeout(30_000) },
  )
  if (!res.ok) return out
  const data = await res.json() as { data?: { cve: string; epss: string; percentile: string }[] }
  for (const row of data.data ?? []) {
    out.set(row.cve, { epss: Number(row.epss), percentile: Number(row.percentile) })
  }
  return out
}

export async function cveDetail(id: string): Promise<CveDetail> {
  const clean = id.trim().toUpperCase()
  const headers: Record<string, string> = {}
  const nvdKey = getSettings().nvdApiKey
  if (nvdKey) headers.apiKey = nvdKey
  const [nvd, epss, kev] = await Promise.all([
    fetch(`https://services.nvd.nist.gov/rest/json/cves/2.0?cveId=${encodeURIComponent(clean)}`, {
      headers, signal: AbortSignal.timeout(45_000),
    }).then(r => (r.ok ? r.json() as Promise<unknown> : null)).catch(() => null),
    epssScores([clean]),
    kevCatalog().catch(() => new Map<string, string>()),
  ])
  const vuln = (nvd as { vulnerabilities?: { cve: Record<string, unknown> }[] } | null)
    ?.vulnerabilities?.[0]?.cve
  const descriptions = (vuln?.descriptions as { lang: string; value: string }[] | undefined) ?? []
  const summary = descriptions.find(d => d.lang === 'en')?.value ?? 'Not found in NVD (try CVE.org).'
  const metrics = vuln?.metrics as Record<string, { cvssData: { baseScore: number; vectorString: string } }[]> | undefined
  const metric = metrics?.cvssMetricV31?.[0] ?? metrics?.cvssMetricV30?.[0] ?? metrics?.cvssMetricV2?.[0]
  const weaknesses = (vuln?.weaknesses as { description: { value: string }[] }[] | undefined) ?? []
  const references = ((vuln?.references as { url: string }[] | undefined) ?? []).map(r => r.url).slice(0, 12)
  const score = metric?.cvssData.baseScore ?? null
  const vector = metric?.cvssData.vectorString ?? ''
  const epssRow = epss.get(clean)
  return {
    id: clean,
    summary,
    published: String(vuln?.published ?? ''),
    cvss: score,
    severity: severityOf(score),
    vector,
    cwes: [...new Set(weaknesses.flatMap(w => w.description.map(d => d.value)))],
    epss: epssRow?.epss ?? null,
    epssPercentile: epssRow?.percentile ?? null,
    kev: kev.has(clean),
    kevDue: kev.get(clean) ?? '',
    references,
    plainEnglish: explainCvss(vector, score),
  }
}

export async function cveSearch(keyword: string): Promise<{ id: string; summary: string; published: string }[]> {
  const headers: Record<string, string> = {}
  const nvdKey = getSettings().nvdApiKey
  if (nvdKey) headers.apiKey = nvdKey
  const res = await fetch(
    `https://services.nvd.nist.gov/rest/json/cves/2.0?keywordSearch=${encodeURIComponent(keyword)}&resultsPerPage=25`,
    { headers, signal: AbortSignal.timeout(45_000) },
  )
  if (!res.ok) throw new Error(`NVD ${res.status} (rate limit? add an NVD API key in the Vuln tab)`)
  const data = await res.json() as {
    vulnerabilities?: { cve: { id: string; published?: string; descriptions?: { lang: string; value: string }[] } }[]
  }
  return (data.vulnerabilities ?? []).map(row => ({
    id: row.cve.id,
    summary: row.cve.descriptions?.find(d => d.lang === 'en')?.value.slice(0, 300) ?? '',
    published: row.cve.published ?? '',
  }))
}

export interface VulnFinding {
  id: string
  package: string
  version: string
  summary: string
  severity: string
  fixed: string
  epss: number | null
  kev: boolean
  accepted: boolean
  note: string
}

function acceptedFile() { return userPath('vuln-accepted.json') }

export function loadAccepted(): Record<string, string> {
  try { return JSON.parse(fs.readFileSync(acceptedFile(), 'utf8')) as Record<string, string> } catch { return {} }
}

export function setAccepted(id: string, note: string | null): Record<string, string> {
  const all = loadAccepted()
  if (note === null) delete all[id]
  else all[id] = note
  writeFileAtomic(acceptedFile(), JSON.stringify(all, null, 2))
  return all
}

export function projectDependencies(workspace: string): { name: string; version: string; ecosystem: string }[] {
  const deps: { name: string; version: string; ecosystem: string }[] = []
  const pkgPath = path.join(workspace, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>; devDependencies?: Record<string, string>
      }
      for (const [name, version] of Object.entries({ ...pkg.dependencies, ...pkg.devDependencies })) {
        deps.push({ name, version: version.replace(/^[\^~>=<\s]+/, ''), ecosystem: 'npm' })
      }
    } catch { /* ignore */ }
  }
  const reqPath = path.join(workspace, 'requirements.txt')
  if (fs.existsSync(reqPath)) {
    for (const line of fs.readFileSync(reqPath, 'utf8').split('\n')) {
      const match = line.trim().match(/^([A-Za-z0-9_.-]+)==([^\s;]+)/)
      if (match) deps.push({ name: match[1] ?? '', version: match[2] ?? '', ecosystem: 'PyPI' })
    }
  }
  const cargoPath = path.join(workspace, 'Cargo.toml')
  if (fs.existsSync(cargoPath)) {
    const text = fs.readFileSync(cargoPath, 'utf8')
    for (const match of text.matchAll(/^([A-Za-z0-9_-]+)\s*=\s*"([^"]+)"/gm)) {
      deps.push({ name: match[1] ?? '', version: (match[2] ?? '').replace(/^[\^~>=<\s]+/, ''), ecosystem: 'crates.io' })
    }
  }
  return deps
}

export async function vulnDashboard(workspace: string): Promise<VulnFinding[]> {
  const deps = projectDependencies(workspace).slice(0, 200)
  if (!deps.length) return []
  const res = await fetch('https://api.osv.dev/v1/querybatch', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      queries: deps.map(dep => ({
        package: { name: dep.name, ecosystem: dep.ecosystem },
        version: dep.version,
      })),
    }),
    signal: AbortSignal.timeout(60_000),
  })
  if (!res.ok) throw new Error(`OSV ${res.status}`)
  const data = await res.json() as { results?: { vulns?: { id: string; summary?: string; aliases?: string[] }[] }[] }
  const findings: VulnFinding[] = []
  const accepted = loadAccepted()
  ;(data.results ?? []).forEach((result, index) => {
    const dep = deps[index]
    if (!dep) return
    for (const vuln of result.vulns ?? []) {
      const cve = vuln.aliases?.find(a => a.startsWith('CVE-')) ?? vuln.id
      findings.push({
        id: cve, package: dep.name, version: dep.version,
        summary: vuln.summary ?? vuln.id, severity: 'unknown', fixed: '',
        epss: null, kev: false,
        accepted: cve in accepted, note: accepted[cve] ?? '',
      })
    }
  })
  const [epss, kev] = await Promise.all([
    epssScores(findings.map(f => f.id)).catch(() => new Map()),
    kevCatalog().catch(() => new Map<string, string>()),
  ])
  for (const finding of findings) {
    finding.epss = epss.get(finding.id)?.epss ?? null
    finding.kev = kev.has(finding.id)
  }
  return findings.sort((a, b) =>
    Number(b.kev) - Number(a.kev) || (b.epss ?? 0) - (a.epss ?? 0))
}

export function sbom(workspace: string, format: 'cyclonedx' | 'spdx'): string {
  const deps = projectDependencies(workspace)
  if (format === 'cyclonedx') {
    return JSON.stringify({
      bomFormat: 'CycloneDX', specVersion: '1.5', version: 1,
      metadata: { timestamp: new Date().toISOString(), tools: [{ name: 'Wicked Abyss' }] },
      components: deps.map(dep => ({
        type: 'library', name: dep.name, version: dep.version,
        purl: `pkg:${dep.ecosystem.toLowerCase()}/${dep.name}@${dep.version}`,
      })),
    }, null, 2)
  }
  return JSON.stringify({
    spdxVersion: 'SPDX-2.3', dataLicense: 'CC0-1.0', SPDXID: 'SPDXRef-DOCUMENT',
    name: path.basename(workspace),
    creationInfo: { created: new Date().toISOString(), creators: ['Tool: Wicked Abyss'] },
    packages: deps.map((dep, i) => ({
      name: dep.name, versionInfo: dep.version, SPDXID: `SPDXRef-Package-${i}`,
      downloadLocation: 'NOASSERTION',
    })),
  }, null, 2)
}

export interface ScannerPreset { id: string; name: string; probe: string; launch: string; install: string; note: string }

export const SCANNERS: ScannerPreset[] = [
  { id: 'nuclei', name: 'Nuclei', probe: 'nuclei', launch: 'nuclei -u https://<own-site> -severity critical,high', install: 'https://github.com/projectdiscovery/nuclei/releases', note: 'Template scanner; safe severities by default, own targets.' },
  { id: 'trivy', name: 'Trivy', probe: 'trivy', launch: 'trivy fs .', install: 'https://trivy.dev', note: 'Filesystem/container/IaC vulnerabilities.' },
  { id: 'grype', name: 'Grype', probe: 'grype', launch: 'grype dir:.', install: 'https://github.com/anchore/grype/releases', note: 'SBOM/image vulnerability scanner.' },
  { id: 'zap', name: 'OWASP ZAP', probe: 'zap.sh', launch: 'zap.sh -cmd -quickurl https://<own-site>', install: 'https://www.zaproxy.org', note: 'Web app scanner, own sites.' },
  { id: 'checkov', name: 'Checkov', probe: 'checkov', launch: 'checkov -d .', install: 'pip install checkov', note: 'IaC policy scanner.' },
  { id: 'tfsec', name: 'tfsec', probe: 'tfsec', launch: 'tfsec .', install: 'https://github.com/aquasecurity/tfsec/releases', note: 'Terraform security scanner.' },
  { id: 'searchsploit', name: 'searchsploit (reference)', probe: 'searchsploit', launch: 'searchsploit <product>', install: 'https://www.exploit-db.com/searchsploit', note: 'Exploit-DB reference lookup for patching priority.' },
]

export function probeScanners(): Promise<{ id: string; installed: boolean }[]> {
  return Promise.all(SCANNERS.map(scanner => new Promise<{ id: string; installed: boolean }>(resolve => {
    execFile(scanner.probe, ['--version'], { timeout: 8_000, shell: process.platform === 'win32' }, (error, stdout, stderr) => {
      resolve({ id: scanner.id, installed: !error || `${stdout}${stderr}`.trim().length > 0 })
    })
  })))
}

function watchFile() { return userPath('vuln-watchlist.json') }

export function loadWatchlist(): string[] {
  try { return JSON.parse(fs.readFileSync(watchFile(), 'utf8')) as string[] } catch { return [] }
}

export function saveWatchlist(items: string[]): string[] {
  const clean = [...new Set(items.map(i => i.trim()).filter(Boolean))].slice(0, 50)
  writeFileAtomic(watchFile(), JSON.stringify(clean, null, 2))
  return clean
}

export async function watchlistCheck(): Promise<{ keyword: string; recent: { id: string; summary: string; published: string }[] }[]> {
  const items = loadWatchlist()
  const out: { keyword: string; recent: { id: string; summary: string; published: string }[] }[] = []
  for (const keyword of items.slice(0, 10)) {
    try {
      const results = await cveSearch(keyword)
      out.push({ keyword, recent: results.slice(0, 5) })
    } catch {
      out.push({ keyword, recent: [] })
    }
  }
  return out
}

export const VULN_TOOLS: Tool[] = [
  {
    schema: {
      name: 'cve_lookup',
      description: 'Look up a CVE: CVSS plain-English, CWE, EPSS probability, CISA KEV status, references. Defensive patching guidance.',
      input_schema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
    kind: 'read', paths: () => [],
    run: async input => {
      const detail = await cveDetail(str(input, 'id'))
      return {
        text: [
          `${detail.id} — ${detail.plainEnglish}`,
          detail.summary,
          `CWE: ${detail.cwes.join(', ') || '?'}`,
          `EPSS: ${detail.epss !== null ? `${(detail.epss * 100).toFixed(2)}% exploitation probability (percentile ${((detail.epssPercentile ?? 0) * 100).toFixed(1)})` : 'n/a'}`,
          `CISA KEV: ${detail.kev ? `YES — known exploited, federal due date ${detail.kevDue}. Patch first.` : 'not listed'}`,
          `References:\n${detail.references.join('\n')}`,
        ].join('\n'),
      }
    },
  },
  {
    schema: {
      name: 'vuln_dashboard',
      description: 'Check project dependencies against OSV + EPSS + CISA KEV, severity/KEV sorted with fix priority.',
      input_schema: { type: 'object', properties: {} },
    },
    kind: 'read', paths: () => [],
    run: async (_input, ctx) => {
      const findings = await vulnDashboard(ctx.workspace)
      if (!findings.length) return { text: 'No known vulnerabilities in project dependencies (OSV).' }
      return {
        text: findings.map(f =>
          `${f.kev ? '[KEV] ' : ''}${f.id} — ${f.package}@${f.version}: ${f.summary} (EPSS ${f.epss !== null ? `${(f.epss * 100).toFixed(1)}%` : 'n/a'})${f.accepted ? ` [accepted risk: ${f.note}]` : ''}`,
        ).join('\n'),
      }
    },
  },
]
