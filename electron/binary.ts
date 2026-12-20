import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Tool } from './tools'
import { getSettings } from './settings'

/** Defensive binary triage for own files, lab and CTF work. Off by default. */
const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

export function requireLabEnabled(): void {
  if (!getSettings().reToolsEnabled) {
    throw new Error('Lab analysis tools are off. Enable them in the Lab tab (own systems / lab / CTF only).')
  }
}

function magic(buf: Buffer): string {
  const hex = buf.subarray(0, 8).toString('hex')
  if (hex.startsWith('4d5a')) return 'PE executable (MZ)'
  if (hex.startsWith('7f454c46')) return 'ELF executable'
  if (hex.startsWith('feedface') || hex.startsWith('feedfacf') || hex.startsWith('cafebabe')) return 'Mach-O / universal'
  if (hex.startsWith('504b0304')) return 'ZIP (jar/apk/docx/xlsx)'
  if (hex.startsWith('25504446')) return 'PDF'
  if (hex.startsWith('89504e47')) return 'PNG'
  if (hex.startsWith('ffd8ff')) return 'JPEG'
  if (hex.startsWith('47494638')) return 'GIF'
  if (hex.startsWith('1f8b')) return 'gzip'
  if (hex.startsWith('377abcaf')) return '7z'
  if (hex.startsWith('52617221')) return 'RAR'
  if (hex.startsWith('dex0a')) return 'Android DEX'
  if (buf.subarray(0, 2).toString() === '#!') return 'script'
  return 'unknown / data'
}

function entropy(buf: Buffer): number {
  const counts = new Array(256).fill(0) as number[]
  for (const byte of buf) counts[byte] = (counts[byte] ?? 0) + 1
  let result = 0
  for (const count of counts) {
    if (!count) continue
    const p = count / buf.length
    result -= p * Math.log2(p)
  }
  return result
}

export function extractStrings(buf: Buffer, minLength = 5) {
  const ascii: string[] = []
  let current = ''
  for (const byte of buf) {
    if (byte >= 0x20 && byte <= 0x7e) current += String.fromCharCode(byte)
    else { if (current.length >= minLength) ascii.push(current); current = '' }
  }
  if (current.length >= minLength) ascii.push(current)
  const unicode: string[] = []
  let ucurrent = ''
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const lo = buf[i] ?? 0
    const hi = buf[i + 1] ?? 0
    if (hi === 0 && lo >= 0x20 && lo <= 0x7e) ucurrent += String.fromCharCode(lo)
    else { if (ucurrent.length >= minLength) unicode.push(ucurrent); ucurrent = '' }
  }
  if (ucurrent.length >= minLength) unicode.push(ucurrent)
  const pattern = /(https?:\/\/|www\.|\b\d{1,3}(\.\d{1,3}){3}\b|HKEY_|C:\\|%APPDATA%|\.dll\b|\.exe\b)/i
  const interesting = [...new Set([...ascii, ...unicode].filter(s => pattern.test(s)))].slice(0, 200)
  return { ascii: ascii.slice(0, 2000), unicode: unicode.slice(0, 1000), interesting }
}

export interface Section { name: string; size: number; entropy: number; note: string }

function parsePe(buf: Buffer) {
  const summary: string[] = []
  const sections: Section[] = []
  const imports: string[] = []
  try {
    const peOffset = buf.readUInt32LE(0x3c)
    if (buf.subarray(peOffset, peOffset + 4).toString() !== 'PE\0\0') {
      return { summary: ['Not a valid PE.'], sections, imports }
    }
    const machine = buf.readUInt16LE(peOffset + 4)
    const sectionCount = buf.readUInt16LE(peOffset + 6)
    const timestamp = buf.readUInt32LE(peOffset + 8)
    const optionalSize = buf.readUInt16LE(peOffset + 20)
    const characteristics = buf.readUInt16LE(peOffset + 22)
    summary.push(`Machine: ${machine === 0x8664 ? 'x86-64' : machine === 0x14c ? 'x86' : `0x${machine.toString(16)}`}`)
    summary.push(`Compiled: ${new Date(timestamp * 1000).toISOString()}`)
    summary.push(`Type: ${characteristics & 0x2000 ? 'DLL' : 'EXE'}`)
    const optional = peOffset + 24
    summary.push(`Format: PE32${buf.readUInt16LE(optional) === 0x20b ? '+' : ''}`)
    const sectionTable = optional + optionalSize
    for (let i = 0; i < sectionCount; i++) {
      const entry = sectionTable + i * 40
      const name = buf.subarray(entry, entry + 8).toString().replace(/\0.*$/, '')
      const rawSize = buf.readUInt32LE(entry + 16)
      const rawPtr = buf.readUInt32LE(entry + 20)
      const slice = buf.subarray(rawPtr, Math.min(buf.length, rawPtr + rawSize))
      const ent = slice.length ? entropy(slice) : 0
      sections.push({ name, size: rawSize, entropy: Number(ent.toFixed(2)), note: ent > 7.2 ? 'high entropy, possibly packed' : '' })
    }
    for (const s of extractStrings(buf, 4).ascii) {
      if (/\.dll$/i.test(s.trim())) imports.push(s.trim())
    }
  } catch (error) {
    summary.push(`PE parse error: ${error instanceof Error ? error.message : String(error)}`)
  }
  return { summary, sections, imports: [...new Set(imports)].slice(0, 60) }
}

function parseElf(buf: Buffer): string[] {
  const lines: string[] = []
  try {
    const is64 = buf[4] === 2
    const little = buf[5] !== 2
    lines.push(`Class: ${is64 ? 'ELF64' : 'ELF32'} (${little ? 'little' : 'big'} endian)`)
    const type = little ? buf.readUInt16LE(16) : buf.readUInt16BE(16)
    lines.push(`Type: ${type === 2 ? 'executable' : type === 3 ? 'shared object / PIE' : type === 1 ? 'relocatable' : type}`)
    const machine = little ? buf.readUInt16LE(18) : buf.readUInt16BE(18)
    lines.push(`Machine: ${machine === 62 ? 'x86-64' : machine === 183 ? 'AArch64' : machine === 40 ? 'ARM' : machine === 3 ? 'x86' : machine}`)
  } catch (error) {
    lines.push(`ELF parse error: ${error instanceof Error ? error.message : String(error)}`)
  }
  return lines
}

export interface BinaryReport {
  file: string; size: number; type: string
  md5: string; sha1: string; sha256: string
  entropy: number; entropyBlocks: number[]
  summary: string[]; sections: Section[]; imports: string[]
  strings: { ascii: string[]; unicode: string[]; interesting: string[] }
  packerHints: string[]; hexPreview: string
}

export function analyzeBinary(file: string): BinaryReport {
  requireLabEnabled()
  const buf = fs.readFileSync(file)
  const type = magic(buf)
  const blocks: number[] = []
  const blockSize = Math.max(1, Math.floor(buf.length / 32))
  for (let i = 0; i < 32; i++) {
    const slice = buf.subarray(i * blockSize, Math.min(buf.length, (i + 1) * blockSize))
    blocks.push(slice.length ? Number(entropy(slice).toFixed(2)) : 0)
  }
  const overall = entropy(buf)
  let summary: string[] = []
  let sections: Section[] = []
  let imports: string[] = []
  if (type.startsWith('PE')) ({ summary, sections, imports } = parsePe(buf))
  else if (type.startsWith('ELF')) summary = parseElf(buf)
  const strings = extractStrings(buf)
  const packerHints: string[] = []
  if (overall > 7.2) packerHints.push(`Overall entropy ${overall.toFixed(2)} > 7.2: packed/encrypted/compressed likely.`)
  for (const section of sections) {
    if (section.entropy > 7.2) packerHints.push(`Section ${section.name} entropy ${section.entropy}: possibly packed.`)
  }
  if (strings.ascii.length < 20 && buf.length > 50_000) packerHints.push('Very few strings for the size: obfuscation/packing likely.')
  const hexLines: string[] = []
  for (let offset = 0; offset < Math.min(buf.length, 512); offset += 16) {
    const slice = buf.subarray(offset, offset + 16)
    const hex = [...slice].map(b => b.toString(16).padStart(2, '0')).join(' ')
    const ascii = [...slice].map(b => (b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.')).join('')
    hexLines.push(`${offset.toString(16).padStart(8, '0')}  ${hex.padEnd(47)}  ${ascii}`)
  }
  return {
    file, size: buf.length, type,
    md5: createHash('md5').update(buf).digest('hex'),
    sha1: createHash('sha1').update(buf).digest('hex'),
    sha256: createHash('sha256').update(buf).digest('hex'),
    entropy: Number(overall.toFixed(3)), entropyBlocks: blocks,
    summary, sections, imports, strings, packerHints,
    hexPreview: hexLines.join('\n'),
  }
}

export function extractIocs(text: string): string {
  const grab = (re: RegExp) => [...new Set(text.match(re) ?? [])]
  const section = (label: string, rows: string[]) =>
    `## ${label} (${rows.length})\n${rows.slice(0, 100).join('\n') || '(none)'}`
  return [
    section('URLs', grab(/https?:\/\/[^\s"'<>]+/gi)),
    section('IPs', grab(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g)),
    section('Domains', grab(/\b[a-z0-9-]+\.(?:com|net|org|io|xyz|top|info|biz|ru|cn|tk|ml|ga|cf|gq|pw|cc)\b/gi)),
    section('Hashes', grab(/\b[a-f0-9]{32}\b|\b[a-f0-9]{40}\b|\b[a-f0-9]{64}\b/gi)),
    section('Emails', grab(/[\w.+-]+@[\w-]+\.[\w.]+/g)),
    section('Registry keys', grab(/HKEY_[A-Z_]+\\[^\s"']+/g)),
    section('Windows paths', grab(/[A-Za-z]:\\[^\s"']+/g)),
  ].join('\n\n')
}


/** Resolve a workspace-relative path, rejecting symlink escapes. */
export function resolveInsideWorkspace(workspace: string, rel: string): string {
  const root = fs.realpathSync(workspace)
  const target = path.resolve(root, rel)
  const real = fs.realpathSync(target)
  if (real !== root && !real.startsWith(root + path.sep)) {
    throw new Error(`Refusing to analyze ${rel}: external symlink targets outside the workspace are not allowed.`)
  }
  return real
}

export const BINARY_TOOLS: Tool[] = [
  {
    schema: {
      name: 'binary_analyze',
      description: 'Defensive binary triage: type/magic, hashes, entropy, strings, PE/ELF headers/sections/imports, packer hints. Own files/lab/CTF; lab tools must be enabled.',
      input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
    kind: 'read',
    paths: (input, workspace) => [path.resolve(workspace, str(input, 'path'))],
    run: async (input, ctx) => {
      const report = analyzeBinary(resolveInsideWorkspace(ctx.workspace, str(input, 'path')))
      return {
        text: [
          `${report.file} - ${report.type}, ${report.size} bytes, entropy ${report.entropy}`,
          `MD5 ${report.md5}\nSHA1 ${report.sha1}\nSHA256 ${report.sha256}`,
          ...report.summary,
          report.sections.length ? `Sections:\n${report.sections.map(s => `  ${s.name} ${s.size}B entropy ${s.entropy} ${s.note}`).join('\n')}` : '',
          report.imports.length ? `DLLs referenced: ${report.imports.join(', ')}` : '',
          report.packerHints.length ? `Packer hints:\n${report.packerHints.map(h => `- ${h}`).join('\n')}` : '',
          `Interesting strings (${report.strings.interesting.length}):\n${report.strings.interesting.slice(0, 60).join('\n')}`,
        ].filter(Boolean).join('\n'),
      }
    },
  },
  {
    schema: {
      name: 'ioc_extract',
      description: 'Extract indicators (URLs, IPs, domains, hashes, registry keys, paths) from text/file for defensive triage.',
      input_schema: { type: 'object', properties: { text: { type: 'string' }, path: { type: 'string' } } },
    },
    kind: 'read',
    paths: (input, workspace) => (str(input, 'path') ? [path.resolve(workspace, str(input, 'path'))] : []),
    run: async (input, ctx) => {
      requireLabEnabled()
      const text = str(input, 'path')
        ? fs.readFileSync(resolveInsideWorkspace(ctx.workspace, str(input, 'path')), 'utf8').slice(0, 2_000_000)
        : str(input, 'text')
      return { text: extractIocs(text) }
    },
  },
  {
    schema: {
      name: 'inspect_binary_header',
      description: 'Static binary header inspection: magic/type, size, hashes, entropy, PE/ELF summary. Read-only; workspace files only, symlink escapes rejected.',
      input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    },
    kind: 'read',
    paths: (input, workspace) => [path.resolve(workspace, str(input, 'path'))],
    run: async (input, ctx) => {
      const file = resolveInsideWorkspace(ctx.workspace, str(input, 'path'))
      const buf = fs.readFileSync(file)
      const type = magic(buf)
      const summary = type.startsWith('PE') ? parsePe(buf).summary : type.startsWith('ELF') ? parseElf(buf) : []
      return { text: [
        `Binary header: ${path.basename(file)} - ${type}, ${buf.length} bytes, entropy ${entropy(buf).toFixed(3)}`,
        `SHA-256: ${createHash('sha256').update(buf).digest('hex')}`,
        ...summary,
      ].join('\n') }
    },
  },
  {
    schema: {
      name: 'build_reconstruction_dossier',
      description: 'Build a static reconstruction dossier for a binary: hash, type, entropy, header observations, strings, limitations. Read-only; does not decompile into original source. Workspace files only, symlink escapes rejected.',
      input_schema: { type: 'object', properties: { path: { type: 'string' }, max_strings: { type: 'number' } }, required: ['path'] },
    },
    kind: 'read',
    paths: (input, workspace) => [path.resolve(workspace, str(input, 'path'))],
    run: async (input, ctx) => {
      const file = resolveInsideWorkspace(ctx.workspace, str(input, 'path'))
      const buf = fs.readFileSync(file)
      const type = magic(buf)
      const maxStrings = Math.min(200, Math.max(1, Number(input.max_strings ?? 40) || 40))
      const strings = extractStrings(buf)
      const summary = type.startsWith('PE') ? parsePe(buf).summary : type.startsWith('ELF') ? parseElf(buf) : []
      return { text: [
        `# Reverse-engineering reconstruction dossier: ${path.basename(file)}`,
        `Type: ${type}, ${buf.length} bytes, entropy ${entropy(buf).toFixed(3)}`,
        `SHA-256: ${createHash('sha256').update(buf).digest('hex')}`,
        `MD5: ${createHash('md5').update(buf).digest('hex')}`,
        '## Observations', ...summary,
        `## Strings (ascii, first ${maxStrings})`, ...strings.ascii.slice(0, maxStrings),
        '## Limitations',
        'Static analysis only: this does not decompile into original source. Original comments, variable names and build structure cannot be recovered from the binary alone.',
      ].join('\n') }
    },
  },
]
