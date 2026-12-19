import { inflateRawSync } from 'node:zlib'
import { inspectZipArchive } from './archive-inspection.ts'

export interface ArchivePreview {
  name: string
  text: string
  bytes: number
  truncated: boolean
}

const LOCAL = 0x04034b50
const CENTRAL = 0x02014b50
const EOCD = 0x06054b50
const MAX_OUTPUT = 1024 * 1024
const MAX_RATIO = 200

function crc32(data: Buffer): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

/** Decompresses one explicitly named regular file in memory; never writes to disk. */
export function previewZipEntry(data: Buffer, requestedName: string): ArchivePreview {
  if (!requestedName || requestedName.length > 1024) throw new Error('A valid exact archive entry name is required.')
  const inspection = inspectZipArchive(data)
  const entry = inspection.entries.find(item => item.name === requestedName)
  if (!entry) throw new Error('Archive entry was not found.')
  if (entry.directory || entry.symlink || entry.unsafePath) throw new Error('Directories, symbolic links, and unsafe paths cannot be previewed.')
  if (entry.encrypted) throw new Error('Encrypted archive entries cannot be previewed.')
  if (![0, 8].includes(entry.method)) throw new Error('This compression method is not supported.')
  if (entry.uncompressedSize > MAX_OUTPUT) throw new Error('Entry exceeds the 1 MiB preview limit.')
  if (entry.uncompressedSize > 0 && (entry.compressedSize === 0 || entry.uncompressedSize / entry.compressedSize > MAX_RATIO)) {
    throw new Error('Entry exceeds the 200:1 compression-ratio limit.')
  }

  const floor = Math.max(0, data.length - 65_557)
  let eocd = -1
  for (let i = data.length - 22; i >= floor; i--) {
    if (data.readUInt32LE(i) === EOCD && i + 22 + data.readUInt16LE(i + 20) === data.length) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('ZIP directory record is missing.')
  const count = data.readUInt16LE(eocd + 10)
  const directorySize = data.readUInt32LE(eocd + 12)
  const directoryOffset = data.readUInt32LE(eocd + 16)
  let cursor = directoryOffset
  let localOffset = -1
  let expectedCrc = 0
  let flags = 0
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > directoryOffset + directorySize || data.readUInt32LE(cursor) !== CENTRAL) throw new Error('Invalid ZIP central directory.')
    const nameLength = data.readUInt16LE(cursor + 28)
    const extraLength = data.readUInt16LE(cursor + 30)
    const commentLength = data.readUInt16LE(cursor + 32)
    const name = data.subarray(cursor + 46, cursor + 46 + nameLength).toString((data.readUInt16LE(cursor + 8) & 0x800) ? 'utf8' : 'latin1')
    if (name === requestedName) {
      flags = data.readUInt16LE(cursor + 8)
      expectedCrc = data.readUInt32LE(cursor + 16)
      localOffset = data.readUInt32LE(cursor + 42)
      break
    }
    cursor += 46 + nameLength + extraLength + commentLength
  }
  if (localOffset < 0 || localOffset + 30 > data.length || data.readUInt32LE(localOffset) !== LOCAL) throw new Error('Entry local header is invalid.')
  const localFlags = data.readUInt16LE(localOffset + 6)
  const localMethod = data.readUInt16LE(localOffset + 8)
  const localNameLength = data.readUInt16LE(localOffset + 26)
  const localExtraLength = data.readUInt16LE(localOffset + 28)
  const localName = data.subarray(localOffset + 30, localOffset + 30 + localNameLength).toString((localFlags & 0x800) ? 'utf8' : 'latin1')
  if (localName !== requestedName || localMethod !== entry.method || localFlags !== flags) throw new Error('Local and central ZIP headers do not agree.')
  const start = localOffset + 30 + localNameLength + localExtraLength
  const end = start + entry.compressedSize
  if (start < localOffset || end > data.length || end > directoryOffset) throw new Error('Entry data points outside the ZIP payload area.')
  const compressed = data.subarray(start, end)
  let output: Buffer
  if (entry.method === 0) output = Buffer.from(compressed)
  else output = inflateRawSync(compressed, { maxOutputLength: MAX_OUTPUT })
  if (output.length !== entry.uncompressedSize) throw new Error('Decompressed size does not match the archive metadata.')
  if (crc32(output) !== expectedCrc) throw new Error('Entry CRC verification failed.')
  const sample = output.subarray(0, MAX_OUTPUT)
  const text = sample.toString('utf8')
  if (text.includes('\\u0000')) throw new Error('Entry appears to be binary; text preview was refused.')
  return { name: requestedName, text, bytes: output.length, truncated: false }
}
