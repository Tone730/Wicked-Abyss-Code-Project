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
