import fs from 'node:fs/promises'
import path from 'node:path'

export interface NetworkCaseInput {
  id: string
  title: string
  sourceFileName: string
  sourceSha256?: string
  sourceSizeBytes?: number
  sourceModifiedAt?: string
  importedAt?: string
  packetCount: number
  summary: string
  timeline: string
  analystNotes: string
}

const CASE_ID = /^[a-z0-9][a-z0-9_-]{2,47}$/
const ROOT_NAME = 'network-investigation-cases'

function inside(target: string, parent: string): boolean {
  const relative = path.relative(parent, target)
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
}

function validate(input: NetworkCaseInput): void {
  if (!input || !CASE_ID.test(input.id)) throw new Error('Invalid network case id.')
  if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 240) throw new Error('Case title must contain 1–240 characters.')
  if (typeof input.sourceFileName !== 'string' || !input.sourceFileName.trim() || input.sourceFileName.length > 512) throw new Error('Source filename must contain 1–512 characters.')
  if (!Number.isSafeInteger(input.packetCount) || input.packetCount < 0 || input.packetCount > 500000) throw new Error('Packet count must be between 0 and 500,000.')
  if (typeof input.summary !== 'string' || !input.summary.trim() || input.summary.length > 20000) throw new Error('Case summary is missing or too large.')
  if (typeof input.timeline !== 'string' || input.timeline.length > 30000) throw new Error('Case timeline is too large.')
  if (typeof input.analystNotes !== 'string' || input.analystNotes.length > 20000) throw new Error('Analyst notes are too large.')
  if (input.sourceSha256 && !/^[a-f0-9]{64}$/i.test(input.sourceSha256)) throw new Error('Source SHA-256 must contain exactly 64 hexadecimal characters.')
  if (input.sourceSizeBytes !== undefined && (!Number.isSafeInteger(input.sourceSizeBytes) || input.sourceSizeBytes < 0)) throw new Error('Source size must be a non-negative safe integer.')
}

async function ensureRoot(userDataPath: string): Promise<{ root: string; realRoot: string }> {
  const base = await fs.realpath(userDataPath)
  const root = path.resolve(base, ROOT_NAME)
  if (!inside(root, base)) throw new Error('Network case storage must stay inside app data.')
  await fs.mkdir(root, { recursive: true })
  const stat = await fs.lstat(root)
  const realRoot = await fs.realpath(root)
  if (!stat.isDirectory() || stat.isSymbolicLink() || !inside(realRoot, base)) throw new Error('Network case storage must be a real directory inside app data.')
  return { root, realRoot }
}

export async function saveNetworkCase(userDataPath: string, input: NetworkCaseInput) {
  validate(input)
  const { root, realRoot } = await ensureRoot(userDataPath)
  const directory = path.resolve(root, input.id)
  if (!inside(directory, root)) throw new Error('Network case path escapes its storage directory.')
  await fs.mkdir(directory, { recursive: false }).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('A case with this id already exists. Existing evidence was not overwritten.')
    throw error
  })
  const createdAt = new Date().toISOString()
  const record = {
    schemaVersion: 1,
    id: input.id,
    title: input.title.trim(),
    createdAt,
    source: {
      fileName: input.sourceFileName,
      sha256: input.sourceSha256 || null,
      sizeBytes: input.sourceSizeBytes ?? null,
      modifiedAt: input.sourceModifiedAt || null,
      importedAt: input.importedAt || null,
    },
    packetCount: input.packetCount,
    summary: input.summary,
    timeline: input.timeline,
    analystNotes: input.analystNotes,
    scope: 'Metadata-only investigation snapshot. No packet payloads or original PCAP/PCAPNG bytes are stored.',
  }
  const report = [
    '# ' + record.title, '', '- Case ID: ' + record.id, '- Created: ' + createdAt,
    '- Source capture: ' + record.source.fileName,
    '- Source SHA-256: ' + (record.source.sha256 || 'not available (live capture or no imported file)'),
    '- Source size: ' + (record.source.sizeBytes === null ? 'not recorded' : record.source.sizeBytes + ' bytes'),
    '- Source modified: ' + (record.source.modifiedAt || 'not recorded'),
    '- Imported: ' + (record.source.importedAt || 'not recorded'),
    '- Packet metadata records: ' + record.packetCount, '',
    '## Summary', '', record.summary, '',
    '## Evidence timeline', '', record.timeline || 'No timeline supplied.', '',
    '## Analyst notes and follow-up', '', record.analystNotes || 'No analyst notes supplied.', '',
    '## Handling scope', '', record.scope, '',
  ].join('\n')
  try {
    const finalDirectory = await fs.realpath(directory)
    if (!inside(finalDirectory, realRoot)) throw new Error('Network case directory resolves outside app data.')
    await fs.writeFile(path.join(finalDirectory, 'case.json'), JSON.stringify(record, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
    await fs.writeFile(path.join(finalDirectory, 'report.md'), report, { encoding: 'utf8', flag: 'wx' })
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => {})
    throw error
  }
  return { id: record.id, title: record.title, createdAt, reportPath: path.join(directory, 'report.md') }
}

export async function listNetworkCases(userDataPath: string) {
  const rootPath = path.resolve(userDataPath, ROOT_NAME)
  const exists = await fs.lstat(rootPath).catch(() => null)
  if (!exists) return []
  const { root, realRoot } = await ensureRoot(userDataPath)
  const entries = await fs.readdir(root, { withFileTypes: true })
  const cases: { id: string; title: string; createdAt: string; packetCount: number; sha256: string | null }[] = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !CASE_ID.test(entry.name)) continue
    const directory = path.join(root, entry.name)
    try {
      const realDirectory = await fs.realpath(directory)
      if (!inside(realDirectory, realRoot)) continue
      const metadataPath = await fs.realpath(path.join(realDirectory, 'case.json'))
      if (!inside(metadataPath, realDirectory) || !(await fs.stat(metadataPath)).isFile()) continue
      const record = JSON.parse(await fs.readFile(metadataPath, 'utf8'))
      if (record?.schemaVersion !== 1 || record?.id !== entry.name || typeof record?.title !== 'string') continue
      cases.push({ id: record.id, title: record.title, createdAt: record.createdAt, packetCount: record.packetCount, sha256: record.source?.sha256 ?? null })
    } catch { /* Ignore malformed or unsafe case entries. */ }
  }
  return cases.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
