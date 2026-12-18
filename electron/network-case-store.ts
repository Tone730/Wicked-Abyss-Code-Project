import fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'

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
const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')
const writeIntegrity = async (directory: string, metadata: string, report: string, notes: string) => {
  const manifest = { algorithm: 'SHA-256', files: { 'case.json': digest(metadata), 'report.md': digest(report), 'notes.jsonl': digest(notes) } }
  await fs.writeFile(path.join(directory, 'integrity.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}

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
    await writeIntegrity(finalDirectory, JSON.stringify(record, null, 2) + '\n', report, '')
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


async function readCaseFiles(userDataPath: string, id: string) {
  if (!CASE_ID.test(id)) throw new Error('Invalid network case id.')
  const { root, realRoot } = await ensureRoot(userDataPath)
  const directory = path.join(root, id)
  const realDirectory = await fs.realpath(directory)
  if (!inside(realDirectory, realRoot)) throw new Error('Network case directory resolves outside app data.')
  const readRegular = async (name: string) => {
    const filePath = path.join(realDirectory, name)
    const stat = await fs.lstat(filePath)
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Case file is not a regular file: ' + name)
    const realPath = await fs.realpath(filePath)
    if (!inside(realPath, realDirectory)) throw new Error('Case file resolves outside its case directory.')
    return fs.readFile(realPath, 'utf8')
  }
  const metadataText = await readRegular('case.json')
  const report = await readRegular('report.md')
  const record = JSON.parse(metadataText)
  if (record?.schemaVersion !== 1 || record?.id !== id || typeof record?.title !== 'string') throw new Error('Case metadata is invalid.')
  return { directory: realDirectory, record, metadataText, report }
}

async function readOptionalCaseFile(directory: string, name: string): Promise<string> {
  const target = path.join(directory, name)
  const stat = await fs.lstat(target).catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  })
  if (!stat) return ''
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Case file is not a regular file: ' + name)
  const realPath = await fs.realpath(target)
  if (!inside(realPath, directory)) throw new Error('Case file resolves outside its case directory: ' + name)
  return fs.readFile(realPath, 'utf8')
}

export async function readNetworkCase(userDataPath: string, id: string) {
  const { record, report } = await readCaseFiles(userDataPath, id)
  return { id: record.id, title: record.title, createdAt: record.createdAt, packetCount: record.packetCount, source: record.source, summary: record.summary, timeline: record.timeline, analystNotes: record.analystNotes, report }
}

export async function appendNetworkCaseNote(userDataPath: string, id: string, note: string) {
  if (typeof note !== 'string' || !note.trim() || note.length > 8000) throw new Error('A note of 1–8,000 characters is required.')
  const { directory, record, report } = await readCaseFiles(userDataPath, id)
  const notesPath = path.join(directory, 'notes.jsonl')
  const notesStat = await fs.lstat(notesPath).catch(() => null)
  if (notesStat && (!notesStat.isFile() || notesStat.isSymbolicLink())) throw new Error('Case notes file is not a regular file.')
  const entry = { addedAt: new Date().toISOString(), note: note.trim() }
  await fs.appendFile(notesPath, JSON.stringify(entry) + '\n', { encoding: 'utf8', flag: 'a' })
  const updatedNotes = (record.analystNotes || '') + (record.analystNotes ? '\n\n' : '') + '[' + entry.addedAt + '] ' + entry.note
  record.analystNotes = updatedNotes
  const updatedReport = report.replace(/(## Analyst notes and follow-up\n\n)[\s\S]*?(\n\n## Handling scope)/, (_match, before, after) => before + updatedNotes + after)
  const metadataText = JSON.stringify(record, null, 2) + '\n'
  const allNotes = await fs.readFile(notesPath, 'utf8')
  await fs.writeFile(path.join(directory, 'case.json'), metadataText, 'utf8')
  await fs.writeFile(path.join(directory, 'report.md'), updatedReport, 'utf8')
  await writeIntegrity(directory, metadataText, updatedReport, allNotes)
  return { id, addedAt: entry.addedAt, analystNotes: updatedNotes, report: updatedReport }
}

export async function verifyNetworkCase(userDataPath: string, id: string) {
  const { directory, record, metadataText, report } = await readCaseFiles(userDataPath, id)
  const notesPath = path.join(directory, 'notes.jsonl')
  const notes = await readOptionalCaseFile(directory, 'notes.jsonl')
  let parsedNotes = 0
  for (const line of notes.split('\n').filter(Boolean)) {
    const entry = JSON.parse(line)
    if (typeof entry?.addedAt !== 'string' || typeof entry?.note !== 'string') throw new Error('Case note log contains an invalid entry.')
    parsedNotes++
  }
  const manifestPath = path.join(directory, 'integrity.json')
  const manifestText = await readOptionalCaseFile(directory, 'integrity.json')
  const manifest = manifestText ? JSON.parse(manifestText) : null
  const hashes = manifest?.algorithm === 'SHA-256' ? manifest.files : null
  const metadataValid = Boolean(hashes && hashes['case.json'] === digest(metadataText))
  const reportValid = Boolean(hashes && hashes['report.md'] === digest(report))
  const notesValid = Boolean(hashes && hashes['notes.jsonl'] === digest(notes))
  const legacy = !manifestText
  const identityValid = report.includes('# ' + record.title) && report.includes(record.id) && record.id === id
  const checks = [
    { name: 'Case metadata SHA-256', valid: legacy ? false : metadataValid, detail: legacy ? 'Legacy case predates integrity manifests.' : undefined },
    { name: 'Report SHA-256', valid: legacy ? false : reportValid },
    { name: 'Analyst note log SHA-256', valid: legacy ? false : notesValid },
    { name: 'Report matches case identity', valid: identityValid },
    { name: 'Append-only analyst note log', valid: true, entries: parsedNotes },
    { name: 'Original capture source', valid: false, detail: 'Not stored in the case package; source-file hash is provenance only and cannot be rechecked unless the original file is separately available.' },
  ]
  return { id, valid: !legacy && metadataValid && reportValid && notesValid && identityValid, checks }
}

export async function exportNetworkCasePackage(userDataPath: string, id: string) {
  const { directory, record, metadataText, report } = await readCaseFiles(userDataPath, id)
  const notes = await fs.readFile(path.join(directory, 'notes.jsonl'), 'utf8').catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  })
  return { fileName: 'wicked-ai-network-case-' + id + '.json', content: JSON.stringify({ case: record, report, appendedNotes: notes.split('\n').filter(Boolean).map(line => JSON.parse(line)), packageScope: 'Metadata-only. Original PCAP/PCAPNG bytes and packet payloads are not included.' }, null, 2), metadataBytes: Buffer.byteLength(metadataText), reportBytes: Buffer.byteLength(report) }
}
