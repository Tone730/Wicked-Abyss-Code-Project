import path from 'node:path'

export interface ArchiveEntry {
  name: string
  compressedSize: number
  uncompressedSize: number
  method: number
  encrypted: boolean
  directory: boolean
  symlink: boolean
  unsafePath: boolean
}
export interface ZipInspection {
  entries: ArchiveEntry[]
  centralDirectoryBytes: number
  totalUncompressedBytes: number
  warnings: string[]
}
const EOCD = 0x06054b50
const CENTRAL = 0x02014b50
const MAX_ENTRIES = 10_000
const MAX_CENTRAL_BYTES = 8 * 1024 * 1024
const MAX_TOTAL_UNCOMPRESSED = 2 * 1024 * 1024 * 1024

function unsafeArchivePath(name: string): boolean {
  if (!name || name.includes('\0') || name.startsWith('/') || name.startsWith('\\\\')) return true
  if (/^[a-zA-Z]:/.test(name)) return true
  const normalized = name.replace(/\\/g, '/')
  return normalized.split('/').some(part => part === '..')
}

/** Reads ZIP central-directory metadata only. Never decompresses or writes entries. */
export function inspectZipArchive(data: Buffer): ZipInspection {
  if (data.length < 22) throw new Error('File is too small to contain a ZIP directory.')
  const floor = Math.max(0, data.length - 65_557)
  let eocd = -1
  for (let i = data.length - 22; i >= floor; i--) {
    if (data.readUInt32LE(i) === EOCD) {
      const commentLength = data.readUInt16LE(i + 20)
      if (i + 22 + commentLength === data.length) { eocd = i; break }
    }
  }
  if (eocd < 0) throw new Error('ZIP end-of-central-directory record was not found.')
  const disk = data.readUInt16LE(eocd + 4)
  const directoryDisk = data.readUInt16LE(eocd + 6)
  const diskEntries = data.readUInt16LE(eocd + 8)
  const entryCount = data.readUInt16LE(eocd + 10)
  const directorySize = data.readUInt32LE(eocd + 12)
  const directoryOffset = data.readUInt32LE(eocd + 16)
  if (disk !== 0 || directoryDisk !== 0 || diskEntries !== entryCount) throw new Error('Multi-disk ZIP archives are not supported.')
  if (entryCount === 0xffff || directorySize === 0xffffffff || directoryOffset === 0xffffffff) throw new Error('ZIP64 archives are not supported by this bounded inspector.')
  if (entryCount > MAX_ENTRIES) throw new Error(`Archive contains too many entries (limit ${MAX_ENTRIES}).`)
  if (directorySize > MAX_CENTRAL_BYTES) throw new Error('ZIP central directory exceeds the 8 MiB inspection limit.')
  if (directoryOffset + directorySize > eocd || directoryOffset + directorySize > data.length) throw new Error('ZIP central directory points outside the archive.')
  const entries: ArchiveEntry[] = []
  const warnings: string[] = []
  let cursor = directoryOffset
  let totalUncompressedBytes = 0
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > directoryOffset + directorySize || data.readUInt32LE(cursor) !== CENTRAL) throw new Error(`Invalid ZIP central directory entry ${i}.`)
    const flags = data.readUInt16LE(cursor + 8)
    const method = data.readUInt16LE(cursor + 10)
    const compressedSize = data.readUInt32LE(cursor + 20)
    const uncompressedSize = data.readUInt32LE(cursor + 24)
    const nameLength = data.readUInt16LE(cursor + 28)
    const extraLength = data.readUInt16LE(cursor + 30)
    const commentLength = data.readUInt16LE(cursor + 32)
    const externalAttributes = data.readUInt32LE(cursor + 38)
    const end = cursor + 46 + nameLength + extraLength + commentLength
    if (end > directoryOffset + directorySize) throw new Error(`Truncated ZIP entry ${i}.`)
    const rawName = data.subarray(cursor + 46, cursor + 46 + nameLength)
    const name = rawName.toString((flags & 0x800) !== 0 ? 'utf8' : 'latin1')
    const unixMode = (externalAttributes >>> 16) & 0xffff
    const symlink = (unixMode & 0xf000) === 0xa000
    const directory = name.endsWith('/') || (unixMode & 0xf000) === 0x4000
    const unsafePath = unsafeArchivePath(name)
    if (unsafePath) warnings.push(`Unsafe path: ${name.slice(0, 240)}`)
    if (symlink) warnings.push(`Symbolic link entry: ${name.slice(0, 240)}`)
    if ((flags & 1) !== 0) warnings.push(`Encrypted entry cannot be inspected: ${name.slice(0, 240)}`)
    if (![0, 8].includes(method)) warnings.push(`Unsupported compression method ${method}: ${name.slice(0, 240)}`)
    totalUncompressedBytes += uncompressedSize
    if (totalUncompressedBytes > MAX_TOTAL_UNCOMPRESSED) throw new Error('Archive exceeds the 2 GiB total uncompressed-size inspection limit.')
    entries.push({ name, compressedSize, uncompressedSize, method, encrypted: (flags & 1) !== 0, directory, symlink, unsafePath })
    cursor = end
  }
  if (cursor !== directoryOffset + directorySize) warnings.push('Central directory contains trailing or unparsed bytes.')
  if (entries.some(e => e.unsafePath || e.symlink)) warnings.push('Extraction must be blocked until unsafe paths and links are excluded.')
  return { entries, centralDirectoryBytes: directorySize, totalUncompressedBytes, warnings }
}
