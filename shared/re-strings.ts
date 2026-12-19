export type BinaryStringEncoding = 'ascii' | 'utf16le' | 'utf16be'

export interface BinaryStringEntry {
  offset: number
  encoding: BinaryStringEncoding
  value: string
}

export interface BinaryStringsReport {
  strings: BinaryStringEntry[]
  truncated: boolean
  bytesScanned: number
  limitations: string[]
}

const DEFAULT_MIN_LENGTH = 4
const DEFAULT_MAX_RESULTS = 500
const MAX_MIN_LENGTH = 64
const MAX_RESULTS = 2000

function boundedOption(value: number | undefined, fallback: number, min: number, max: number): number {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, Math.floor(value)))
}

/** Extract printable text from a bounded byte buffer. This is heuristic, read-only, and never executes input. */
export function extractBinaryStrings(
  bytes: Uint8Array,
  options: { minLength?: number; maxResults?: number } = {},
): BinaryStringsReport {
  const minLength = boundedOption(options.minLength, DEFAULT_MIN_LENGTH, 2, MAX_MIN_LENGTH)
  const maxResults = boundedOption(options.maxResults, DEFAULT_MAX_RESULTS, 1, MAX_RESULTS)
  const strings: BinaryStringEntry[] = []
  let truncated = false

  const push = (offset: number, encoding: BinaryStringEncoding, value: string) => {
    if (value.length < minLength) return
    if (strings.length >= maxResults) { truncated = true; return }
    strings.push({ offset, encoding, value })
  }

  const scanSingleByte = (encoding: 'ascii') => {
    let start = -1
    let value = ''
    for (let i = 0; i <= bytes.length; i++) {
      const byte = i < bytes.length ? bytes[i]! : 0
      if (byte >= 0x20 && byte <= 0x7e) {
        if (start < 0) start = i
        value += String.fromCharCode(byte)
      } else {
        if (start >= 0) push(start, encoding, value)
        start = -1
        value = ''
      }
    }
  }

  const scanUtf16 = (littleEndian: boolean) => {
    const encoding = littleEndian ? 'utf16le' : 'utf16be'
    let start = -1
    let value = ''
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      const first = bytes[i]!
      const second = bytes[i + 1]!
      const code = littleEndian ? first | (second << 8) : (first << 8) | second
      if (code >= 0x20 && code <= 0x7e) {
        if (start < 0) start = i
        value += String.fromCharCode(code)
      } else {
        if (start >= 0) push(start, encoding, value)
        start = -1
        value = ''
      }
    }
    if (start >= 0) push(start, encoding, value)
  }

  scanSingleByte('ascii')
  scanUtf16(true)
  scanUtf16(false)
  strings.sort((a, b) => a.offset - b.offset || a.encoding.localeCompare(b.encoding))
  return {
    strings,
    truncated,
    bytesScanned: bytes.length,
    limitations: [
      'Only printable ASCII-range characters are extracted; UTF-8 multibyte text and non-Latin scripts are not decoded.',
      'Results are heuristic and may include false positives or miss obfuscated, compressed, encrypted, or dynamically generated strings.',
      'UTF-16LE and UTF-16BE scans are aligned to even byte offsets.',
    ],
  }
}
