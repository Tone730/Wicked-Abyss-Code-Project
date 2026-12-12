export interface BinaryHeaderReport {
  format: 'PE' | 'ELF' | 'Mach-O' | 'unknown'
  architecture: string | null
  bitness: 32 | 64 | null
  endian: 'little' | 'big' | null
  fileType: string | null
  details: string[]
  limitations: string[]
}

const PE_MACHINES: Record<number, string> = {
  0x014c: 'x86', 0x8664: 'x86-64', 0x01c0: 'ARM', 0x01c4: 'ARMv7',
  0xaa64: 'ARM64', 0x0200: 'IA-64', 0x5032: 'RISC-V 32', 0x5064: 'RISC-V 64',
}
const ELF_MACHINES: Record<number, string> = {
  3: 'x86', 8: 'MIPS', 20: 'PowerPC', 21: 'PowerPC64', 40: 'ARM',
  62: 'x86-64', 183: 'ARM64', 243: 'RISC-V',
}

/** Identify common executable headers using only a bounded byte prefix. */
export function inspectBinaryHeader(bytes: Uint8Array): BinaryHeaderReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const unknown = (): BinaryHeaderReport => ({
    format: 'unknown', architecture: null, bitness: null, endian: null, fileType: null,
    details: [], limitations: ['No supported executable signature was found in the supplied header bytes; this does not prove the file is not executable.'],
  })
  if (b.length >= 4 && b[0] === 0x7f && b.toString('ascii', 1, 4) === 'ELF') {
    if (b.length < 20) return { ...unknown(), format: 'ELF', limitations: ['ELF signature found, but the header is truncated before architecture fields.'] }
    const klass = b[4], data = b[5]
    const endian = data === 1 ? 'little' : data === 2 ? 'big' : null
    if ((klass !== 1 && klass !== 2) || !endian) return { ...unknown(), format: 'ELF', limitations: ['ELF signature found, but class or byte order is invalid/unsupported.'] }
    const machine = endian === 'little' ? b.readUInt16LE(18) : b.readUInt16BE(18)
    const type = endian === 'little' ? b.readUInt16LE(16) : b.readUInt16BE(16)
    const types: Record<number, string> = { 1: 'relocatable object', 2: 'executable', 3: 'shared object', 4: 'core dump' }
    return { format: 'ELF', architecture: ELF_MACHINES[machine] ?? `unknown (e_machine ${machine})`, bitness: klass === 1 ? 32 : 64, endian, fileType: types[type] ?? `unknown (e_type ${type})`, details: [`ELF version: ${b[6]}`, `Machine: 0x${machine.toString(16)}`], limitations: ['Header identification only; no section, symbol, signature, or malware analysis was performed.'] }
  }
  if (b.length >= 2 && b[0] === 0x4d && b[1] === 0x5a) {
    if (b.length < 64) return { ...unknown(), format: 'PE', details: ['DOS MZ signature present'], limitations: ['DOS header is truncated before the PE offset field.'] }
    const offset = b.readUInt32LE(0x3c)
    if (offset + 24 > b.length || b.toString('ascii', offset, offset + 4) !== 'PE\0\0') return { ...unknown(), format: 'PE', details: ['DOS MZ signature present'], limitations: ['PE signature is missing or outside the supplied header prefix. Increase the inspected prefix if this is a valid PE with a large DOS stub.'] }
    const machine = b.readUInt16LE(offset + 4)
    const sectionCount = b.readUInt16LE(offset + 6)
    const optionalSize = b.readUInt16LE(offset + 20)
    const optional = offset + 24
    const magic = optionalSize >= 2 && optional + 2 <= b.length ? b.readUInt16LE(optional) : 0
    const bitness = magic === 0x10b ? 32 : magic === 0x20b ? 64 : null
    const characteristics = b.readUInt16LE(offset + 22)
    return { format: 'PE', architecture: PE_MACHINES[machine] ?? `unknown (machine 0x${machine.toString(16)})`, bitness, endian: 'little', fileType: characteristics & 0x2000 ? 'DLL' : characteristics & 0x0002 ? 'executable image' : 'PE image', details: [`Sections: ${sectionCount}`, `PE header offset: 0x${offset.toString(16)}`, `Optional-header magic: ${magic ? `0x${magic.toString(16)}` : 'unavailable'}`], limitations: ['PE header identification only; imports, exports, resources, Authenticode signatures, and runtime behavior were not analyzed.'] }
  }
  if (b.length >= 4) {
    const magic = b.readUInt32BE(0)
    const mach: Record<number, { architecture: string; bitness: 32 | 64; endian: 'little' | 'big' }> = {
      0xfeedface: { architecture: 'Mach-O CPU (see cputype)', bitness: 32, endian: 'big' },
      0xcefaedfe: { architecture: 'Mach-O CPU (see cputype)', bitness: 32, endian: 'little' },
      0xfeedfacf: { architecture: 'Mach-O CPU (see cputype)', bitness: 64, endian: 'big' },
      0xcffaedfe: { architecture: 'Mach-O CPU (see cputype)', bitness: 64, endian: 'little' },
    }
    const info = mach[magic]
    if (info && b.length >= 8) {
      const cpu = info.endian === 'little' ? b.readInt32LE(4) : b.readInt32BE(4)
      const cpus: Record<number, string> = { 7: 'x86', 0x01000007: 'x86-64', 12: 'ARM', 0x0100000c: 'ARM64' }
      return { format: 'Mach-O', architecture: cpus[cpu] ?? `unknown (cputype 0x${(cpu >>> 0).toString(16)})`, bitness: info.bitness, endian: info.endian, fileType: 'Mach-O object', details: [`CPU type: 0x${(cpu >>> 0).toString(16)}`], limitations: ['Mach-O header identification only; load commands, code signatures, universal/fat slices, and runtime behavior were not analyzed.'] }
    }
    if ([0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca].includes(magic)) return { format: 'Mach-O', architecture: 'universal/fat binary', bitness: null, endian: magic === 0xbebafeca || magic === 0xbfbafeca ? 'little' : 'big', fileType: 'fat Mach-O container', details: [], limitations: ['Fat-container detected; individual architecture slices were not parsed.'] }
  }
  return unknown()
}


export interface PeDirectoryReport {
  isPe: boolean
  imports: string[]
  exports: string[]
  issues: string[]
  limitations: string[]
}

/** Parse bounded PE import/export name tables without loading or executing the image. */
export function inspectPeDirectories(bytes: Uint8Array, maxNames = 128): PeDirectoryReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const result: PeDirectoryReport = {
    isPe: false, imports: [], exports: [], issues: [],
    limitations: ['Static PE directory parsing only; forwarded exports, ordinal-only imports/exports, delay-load imports, bound imports, and runtime resolution are not covered.'],
  }
  const issue = (message: string) => { if (result.issues.length < 32) result.issues.push(message) }
  if (b.length < 64 || b[0] !== 0x4d || b[1] !== 0x5a) return result
  const pe = b.readUInt32LE(0x3c)
  if (pe + 24 > b.length || b.toString('binary', pe, pe + 4) !== 'PE\0\0') return result
  result.isPe = true
  const sectionCount = b.readUInt16LE(pe + 6)
  const optionalSize = b.readUInt16LE(pe + 20)
  const optional = pe + 24
  if (optional + optionalSize > b.length || optionalSize < 96) { issue('Optional header is truncated.'); return result }
  const magic = b.readUInt16LE(optional)
  const is64 = magic === 0x20b
  if (!is64 && magic !== 0x10b) { issue('Unsupported PE optional-header magic.'); return result }
  const directoryBase = optional + (is64 ? 112 : 96)
  const numberOffset = optional + (is64 ? 108 : 92)
  if (numberOffset + 4 > optional + optionalSize) { issue('Data-directory count is unavailable.'); return result }
  const directoryCount = b.readUInt32LE(numberOffset)
  const sectionTable = optional + optionalSize
  if (sectionTable + sectionCount * 40 > b.length) { issue('Section table is truncated.'); return result }
  const sections = Array.from({ length: sectionCount }, (_, i) => {
    const at = sectionTable + i * 40
    return { virtualSize: b.readUInt32LE(at + 8), virtualAddress: b.readUInt32LE(at + 12), rawSize: b.readUInt32LE(at + 16), rawPointer: b.readUInt32LE(at + 20) }
  })
  const rvaToOffset = (rva: number): number | null => {
    if (rva < 0) return null
    for (const section of sections) {
      const span = Math.max(section.virtualSize, section.rawSize)
      if (rva >= section.virtualAddress && rva - section.virtualAddress < span) {
        const delta = rva - section.virtualAddress
        if (delta >= section.rawSize) return null
        const offset = section.rawPointer + delta
        return offset < b.length ? offset : null
      }
    }
    return rva < b.length ? rva : null
  }
  const readName = (offset: number): string | null => {
    if (offset < 0 || offset >= b.length) return null
    const end = b.indexOf(0, offset)
    if (end < 0 || end - offset > 512) return null
    return b.toString('utf8', offset, end) || null
  }
  const dir = (index: number) => {
    if (directoryCount <= index || directoryBase + (index + 1) * 8 > optional + optionalSize) return { rva: 0, size: 0 }
    return { rva: b.readUInt32LE(directoryBase + index * 8), size: b.readUInt32LE(directoryBase + index * 8 + 4) }
  }
  const exportDir = dir(0)
  if (exportDir.rva) {
    const at = rvaToOffset(exportDir.rva)
    if (at === null || at + 40 > b.length) issue('Export directory is outside available file data.')
    else {
      const count = Math.min(b.readUInt32LE(at + 24), maxNames)
      const namesRva = b.readUInt32LE(at + 32)
      const namesAt = rvaToOffset(namesRva)
      if (count && namesAt === null) issue('Export name table is outside available file data.')
      else if (namesAt !== null) for (let i = 0; i < count; i++) {
        const slot = namesAt + i * 4
        if (slot + 4 > b.length) { issue('Export name table is truncated.'); break }
        const nameAt = rvaToOffset(b.readUInt32LE(slot))
        const name = nameAt === null ? null : readName(nameAt)
        if (name) result.exports.push(name)
      }
    }
  }
  const importDir = dir(1)
  if (importDir.rva) {
    const start = rvaToOffset(importDir.rva)
    if (start === null) issue('Import directory is outside available file data.')
    else {
      const maxDescriptors = Math.min(Math.floor(importDir.size / 20) || 1, maxNames)
      let terminated = false
      for (let i = 0; i < maxDescriptors; i++) {
        const at = start + i * 20
        if (at + 20 > b.length) { issue('Import descriptor table is truncated.'); break }
        const originalThunk = b.readUInt32LE(at)
        const nameRva = b.readUInt32LE(at + 12)
        const firstThunk = b.readUInt32LE(at + 16)
        if (!originalThunk && !nameRva && !firstThunk) { terminated = true; break }
        const nameAt = rvaToOffset(nameRva)
        const name = nameAt === null ? null : readName(nameAt)
        if (name) result.imports.push(name)
        else issue('An import descriptor contains an invalid DLL name.')
      }
      if (!terminated) issue('Import descriptor terminator was not found within the bounded scan.')
    }
  }
  return result
}
