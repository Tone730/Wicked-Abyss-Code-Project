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
function boundedItemLimit(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(4096, Math.floor(value))) : 256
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
      return { format: 'Mach-O', architecture: cpus[cpu] ?? `unknown (cputype 0x${(cpu >>> 0).toString(16)})`, bitness: info.bitness, endian: info.endian, fileType: ({ 1: 'object', 2: 'executable', 3: 'fixed VM library', 4: 'core', 5: 'preloaded executable', 6: 'dylib', 7: 'dynamic linker', 8: 'bundle', 9: 'dylib stub', 10: 'DSYM' } as Record<number, string>)[info.endian === 'little' ? b.readUInt32LE(12) : b.readUInt32BE(12)] ?? 'Mach-O image', details: [`CPU type: 0x${(cpu >>> 0).toString(16)}`], limitations: ['Mach-O header identification only; load commands, code signatures, universal/fat slices, and runtime behavior were not analyzed.'] }
    }
    if ([0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca].includes(magic)) return { format: 'Mach-O', architecture: 'universal/fat binary', bitness: null, endian: magic === 0xbebafeca || magic === 0xbfbafeca ? 'little' : 'big', fileType: 'fat Mach-O container', details: [], limitations: ['Fat-container detected; individual architecture slices were not parsed.'] }
  }
  return unknown()
}


export interface PeSecurityPostureReport {
  imageIdentity: { machine: string; timestamp: number; characteristics: number; linkerVersion: string; imageVersion: string; operatingSystemVersion: string; subsystemVersion: string; checksum: { stored: number; calculated: number; matches: boolean } } | null
  isPe: boolean
  subsystem: string | null
  dllCharacteristics: number | null
  mitigations: Array<{ name: string; enabled: boolean | null; detail: string }>
  sections: Array<{ name: string; readable: boolean; writable: boolean; executable: boolean; rawSize: number; virtualSize: number }>
  writableExecutableSections: string[]
  authenticode: { status: 'present' | 'not-present' | 'invalid'; offset: number | null; size: number; records: Array<{ length: number; revision: number; type: number }> }
  issues: string[]
  limitations: string[]
}

/** Report declared PE loader mitigations and section permissions; this is static metadata, not a runtime exploitability verdict. */
export function inspectPeSecurityPosture(bytes: Uint8Array): PeSecurityPostureReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const report: PeSecurityPostureReport = {
    isPe: false, imageIdentity: null, subsystem: null, dllCharacteristics: null, mitigations: [], sections: [],
    writableExecutableSections: [], authenticode: { status: 'not-present', offset: null, size: 0, records: [] }, issues: [],
    limitations: ['Mitigation flags describe PE declarations only. Actual process policy, OS support, runtime memory protections, exploitability, and signature trust are not verified.'],
  }
  const issue = (value: string) => { if (report.issues.length < 24) report.issues.push(value) }
  if (b.length < 64 || b[0] !== 0x4d || b[1] !== 0x5a) return report
  const pe = b.readUInt32LE(0x3c)
  if (pe > b.length - 24 || b.toString('binary', pe, pe + 4) !== 'PE\0\0') return report
  report.isPe = true
  const sectionCount = b.readUInt16LE(pe + 6)
  const optionalSize = b.readUInt16LE(pe + 20)
  const optional = pe + 24
  if (optionalSize < 72 || optional > b.length - optionalSize) { issue('Optional header is truncated before subsystem and DLL characteristics.'); return report }
  const magic = b.readUInt16LE(optional)
  if (magic !== 0x10b && magic !== 0x20b) { issue('Unsupported PE optional-header magic.'); return report }
  const machineValue = b.readUInt16LE(pe + 4)
  const machineNames: Record<number, string> = { 0x014c: 'x86', 0x8664: 'x86-64', 0x01c0: 'ARM', 0x01c4: 'ARMv7', 0xaa64: 'ARM64', 0x0200: 'IA-64', 0x5032: 'RISC-V 32', 0x5064: 'RISC-V 64', 0x5128: 'RISC-V 128', 0x6232: 'LoongArch 32', 0x6264: 'LoongArch 64' }
  const checksumOffset = optional + 64
  if (optionalSize < 68) { issue('Optional header is too short to contain the PE checksum.'); return report }
  const storedChecksum = b.readUInt32LE(checksumOffset)
  let checksumSum = 0
  for (let offset = 0; offset < b.length; offset += 2) {
    if (offset === checksumOffset || offset === checksumOffset + 2) continue
    checksumSum = (checksumSum + b[offset]! + ((b[offset + 1] ?? 0) << 8)) >>> 0
    checksumSum = ((checksumSum & 0xffff) + (checksumSum >>> 16)) >>> 0
  }
  checksumSum = ((checksumSum & 0xffff) + (checksumSum >>> 16)) >>> 0
  checksumSum = ((checksumSum & 0xffff) + (checksumSum >>> 16)) >>> 0
  const calculatedChecksum = (checksumSum + b.length) >>> 0
  const version = (major: number, minor: number) => major + '.' + minor
  report.imageIdentity = {
    machine: machineNames[machineValue] ?? `unknown (0x${machineValue.toString(16)})`,
    timestamp: b.readUInt32LE(pe + 8),
    characteristics: b.readUInt16LE(pe + 22),
    linkerVersion: version(b[optional + 2]!, b[optional + 3]!),
    imageVersion: version(b.readUInt16LE(optional + 44), b.readUInt16LE(optional + 46)),
    operatingSystemVersion: version(b.readUInt16LE(optional + 40), b.readUInt16LE(optional + 42)),
    subsystemVersion: version(b.readUInt16LE(optional + 48), b.readUInt16LE(optional + 50)),
    checksum: { stored: storedChecksum, calculated: calculatedChecksum, matches: storedChecksum !== 0 && storedChecksum === calculatedChecksum },
  }
  report.limitations.push('PE checksum is a non-cryptographic loader checksum; a match does not establish file authenticity or integrity.')
  const subsystemValue = b.readUInt16LE(optional + 68)
  const subsystems: Record<number, string> = { 1: 'native', 2: 'Windows GUI', 3: 'Windows console', 5: 'OS/2 console', 7: 'POSIX console', 9: 'Windows CE GUI', 10: 'EFI application', 11: 'EFI boot service driver', 12: 'EFI runtime driver', 13: 'EFI ROM', 14: 'Xbox', 16: 'Windows boot application' }
  report.subsystem = subsystems[subsystemValue] ?? `unknown (${subsystemValue})`
  const flags = b.readUInt16LE(optional + 70)
  report.dllCharacteristics = flags
  const entries = [
    ['ASLR / dynamic base', 0x0040, 'Image may be relocated by the loader.'],
    ['DEP / NX compatibility', 0x0100, 'Image declares compatibility with non-executable data pages.'],
    ['High-entropy ASLR', 0x0020, 'Image declares support for high-entropy 64-bit address randomization.'],
    ['Control Flow Guard', 0x4000, 'Image declares Guard CF compatibility.'],
    ['Force integrity', 0x0080, 'Loader requests code-integrity checks for image pages.'],
    ['AppContainer', 0x1000, 'Image declares AppContainer compatibility.'],
    ['Terminal Server aware', 0x8000, 'Image declares Terminal Services awareness.'],
  ] as const
  report.mitigations = entries.map(([name, mask, detail]) => ({ name, enabled: (flags & mask) !== 0, detail }))
  // IMAGE_DIRECTORY_ENTRY_SECURITY is unusual: its address is a file offset,
  // not an RVA. Inspect only bounded WIN_CERTIFICATE headers; never claim trust.
  const directoryBase = optional + (magic === 0x20b ? 112 : 96)
  const numberOffset = optional + (magic === 0x20b ? 108 : 92)
  if (numberOffset + 4 <= optional + optionalSize && b.readUInt32LE(numberOffset) > 4 &&
      directoryBase + 5 * 8 <= optional + optionalSize) {
    const certOffset = b.readUInt32LE(directoryBase + 4 * 8)
    const certSize = b.readUInt32LE(directoryBase + 4 * 8 + 4)
    if (certOffset || certSize) {
      report.authenticode.offset = certOffset
      report.authenticode.size = certSize
      if (!certOffset || certSize < 8 || certOffset > b.length || certSize > b.length - certOffset) {
        report.authenticode.status = 'invalid'
        issue('Authenticode certificate-table file range is invalid or truncated.')
      } else {
        let cursor = certOffset
        const end = certOffset + certSize
        let valid = true
        while (cursor < end && report.authenticode.records.length < 32) {
          if (end - cursor < 8) { valid = false; break }
          const length = b.readUInt32LE(cursor)
          const revision = b.readUInt16LE(cursor + 4)
          const type = b.readUInt16LE(cursor + 6)
          if (length < 8 || length > end - cursor || (revision !== 0x0100 && revision !== 0x0200) || (type !== 1 && type !== 2)) { valid = false; break }
          report.authenticode.records.push({ length, revision, type })
          const aligned = Math.ceil(length / 8) * 8
          if (aligned > end - cursor) {
            if (cursor + length === end) cursor = end
            else { valid = false; break }
          } else cursor += aligned
        }
        if (cursor !== end || report.authenticode.records.length === 32 && cursor < end) valid = false
        report.authenticode.status = valid ? 'present' : 'invalid'
        if (!valid) issue('Authenticode certificate-table records are malformed, incomplete, or exceed the inspection limit.')
      }
    }
  }
  const table = optional + optionalSize
  if (sectionCount > 4096 || table > b.length || sectionCount * 40 > b.length - table) {
    issue('Section table is truncated or exceeds the parser limit.')
    return report
  }
  const chars = { execute: 0x20000000, read: 0x40000000, write: 0x80000000 }
  for (let i = 0; i < sectionCount; i++) {
    const at = table + i * 40
    const name = b.toString('ascii', at, at + 8).replace(/\0.*$/, '') || `section-${i}`
    const virtualSize = b.readUInt32LE(at + 8), rawSize = b.readUInt32LE(at + 16)
    const characteristics = b.readUInt32LE(at + 36)
    const section = { name, readable: (characteristics & chars.read) !== 0, writable: (characteristics & chars.write) !== 0, executable: (characteristics & chars.execute) !== 0, rawSize, virtualSize }
    report.sections.push(section)
    if (section.writable && section.executable) report.writableExecutableSections.push(name)
  }
  return report
}

export interface PeDirectoryReport {
  boundImports: Array<{ library: string; timestamp: number; forwarders: Array<{ library: string; timestamp: number }> }>
  tls: { rawDataSize: number; zeroFillSize: number; characteristics: number; callbackRvas: number[] } | null
  codeView: Array<{ format: 'RSDS' | 'NB10'; guid?: string; age: number; pdbPath: string; timestamp: number }>
  resources: Array<{ type: string; name: string | null; language: number | null; dataRva: number; size: number; codePage: number }>
  isPe: boolean
  imports: string[]
  importedFunctions: Array<{ library: string; name: string; ordinal?: number }>
  delayImports: string[]
  delayImportedFunctions: Array<{ library: string; name: string; ordinal?: number }>
  exports: string[]
  exportedFunctions: Array<{ name: string | null; ordinal: number; rva: number; forwardedTo?: string }>
  issues: string[]
  limitations: string[]
}

/** Parse bounded PE import/export name tables without loading or executing the image. */
export function inspectPeDirectories(bytes: Uint8Array, maxNames = 128): PeDirectoryReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  maxNames = boundedItemLimit(maxNames)
  const result: PeDirectoryReport = {
    isPe: false, imports: [], importedFunctions: [], boundImports: [], tls: null, codeView: [], resources: [], delayImports: [], delayImportedFunctions: [], exports: [], exportedFunctions: [], issues: [],
    limitations: ['Static PE directory parsing only; delay-load imports are parsed for RVA-based descriptors; VA-based delay descriptors and runtime resolution are not covered; bound-import timestamps are observations, not proof that a dependency is present or current. Forwarded exports are identified from the export-directory RVA range. Ordinal imports are reported as ordinal references, not resolved names.'],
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
  const imageBase = is64 ? b.readBigUInt64LE(optional + 24) : BigInt(b.readUInt32LE(optional + 28))
  const sectionTable = optional + optionalSize
  if (sectionTable + sectionCount * 40 > b.length) { issue('Section table is truncated.'); return result }
  const sections = Array.from({ length: sectionCount }, (_, i) => {
    const at = sectionTable + i * 40
    return { virtualSize: b.readUInt32LE(at + 8), virtualAddress: b.readUInt32LE(at + 12), rawSize: b.readUInt32LE(at + 16), rawPointer: b.readUInt32LE(at + 20) }
  })
  // Ambiguous section mappings make RVA interpretation unsafe. Validate the
  // complete section map before resolving any import/export/debug directory.
  for (let i = 0; i < sections.length; i++) {
    const section = sections[i]
    if (!section) continue
    if (section.rawSize && (section.rawPointer > b.length || section.rawSize > b.length - section.rawPointer)) {
      issue(`PE section ${i} raw-data range extends beyond available file data.`)
    }
    for (let j = 0; j < i; j++) {
      const previous = sections[j]
      if (!previous) continue
      const aSpan = Math.max(section.virtualSize, section.rawSize)
      const bSpan = Math.max(previous.virtualSize, previous.rawSize)
      if (aSpan && bSpan && section.virtualAddress < previous.virtualAddress + bSpan && previous.virtualAddress < section.virtualAddress + aSpan) {
        issue(`PE sections ${j} and ${i} have overlapping virtual-address ranges; affected RVAs are ambiguous.`)
      }
      if (section.rawSize && previous.rawSize && section.rawPointer < previous.rawPointer + previous.rawSize && previous.rawPointer < section.rawPointer + section.rawSize) {
        issue(`PE sections ${j} and ${i} have overlapping raw-data ranges.`)
      }
    }
  }
  const rvaToOffset = (rva: number): number | null => {
    if (!Number.isSafeInteger(rva) || rva < 0) return null
    const matches: number[] = []
    let mappedBySection = false
    for (const section of sections) {
      const span = Math.max(section.virtualSize, section.rawSize)
      if (rva >= section.virtualAddress && rva - section.virtualAddress < span) {
        mappedBySection = true
        const delta = rva - section.virtualAddress
        if (delta >= section.rawSize) return null
        const offset = section.rawPointer + delta
        if (offset < b.length) matches.push(offset)
      }
    }
    if (matches.length > 1) return null
    if (matches.length === 1) return matches[0]!
    return mappedBySection ? null : rva < b.length ? rva : null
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
      const ordinalBase = b.readUInt32LE(at + 16)
      const functionCount = b.readUInt32LE(at + 20)
      const nameCount = b.readUInt32LE(at + 24)
      const functionsRva = b.readUInt32LE(at + 28)
      const namesRva = b.readUInt32LE(at + 32)
      const ordinalsRva = b.readUInt32LE(at + 36)
      const boundedFunctions = Math.min(functionCount, maxNames)
      const functionsAt = rvaToOffset(functionsRva)
      const namesAt = rvaToOffset(namesRva)
      const ordinalsAt = rvaToOffset(ordinalsRva)
      const names = new Map<number, string>()
      if (boundedFunctions && functionsAt === null) issue('Export address table is outside available file data.')
      if (nameCount && (namesAt === null || ordinalsAt === null)) issue('Export name or ordinal table is outside available file data.')
      if (namesAt !== null && ordinalsAt !== null) {
        const boundedNames = Math.min(nameCount, maxNames)
        for (let i = 0; i < boundedNames; i++) {
          const nameSlot = namesAt + i * 4
          const ordinalSlot = ordinalsAt + i * 2
          if (nameSlot + 4 > b.length || ordinalSlot + 2 > b.length) {
            issue('Export name or ordinal table is truncated.')
            break
          }
          const nameAt = rvaToOffset(b.readUInt32LE(nameSlot))
          const name = nameAt === null ? null : readName(nameAt)
          const functionIndex = b.readUInt16LE(ordinalSlot)
          if (!name || functionIndex >= functionCount) {
            issue('Export name entry contains an invalid name or function index.')
            continue
          }
          names.set(functionIndex, name)
          result.exports.push(name)
        }
        if (nameCount > boundedNames) issue('Export name scan stopped at the configured item limit.')
      }
      if (functionsAt !== null) {
        for (let i = 0; i < boundedFunctions; i++) {
          const slot = functionsAt + i * 4
          if (slot + 4 > b.length) {
            issue('Export address table is truncated.')
            break
          }
          const functionRva = b.readUInt32LE(slot)
          if (!functionRva) continue
          const forwarded = functionRva >= exportDir.rva && functionRva - exportDir.rva < exportDir.size
          const forwardedTo = forwarded ? readName(rvaToOffset(functionRva) ?? -1) ?? undefined : undefined
          if (forwarded && !forwardedTo) issue('A forwarded export contains an invalid forwarder string.')
          result.exportedFunctions.push({
            name: names.get(i) ?? null,
            ordinal: ordinalBase + i,
            rva: functionRva,
            ...(forwardedTo ? { forwardedTo } : {}),
          })
        }
        if (functionCount > boundedFunctions) issue('Export address scan stopped at the configured item limit.')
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
        if (name) {
          result.imports.push(name)
          const thunkRva = originalThunk || firstThunk
          const thunkAt = rvaToOffset(thunkRva)
          if (thunkAt === null) issue(`Import thunk table for ${name} is outside available file data.`)
          else {
            const width = is64 ? 8 : 4
            const ordinalFlag = is64 ? 0x8000000000000000n : 0x80000000n
            let thunkTerminated = false
            for (let thunkIndex = 0; thunkIndex < maxNames && result.importedFunctions.length < maxNames; thunkIndex++) {
              const slot = thunkAt + thunkIndex * width
              if (slot + width > b.length) { issue(`Import thunk table for ${name} is truncated.`); break }
              const value = is64 ? b.readBigUInt64LE(slot) : BigInt(b.readUInt32LE(slot))
              if (value === 0n) { thunkTerminated = true; break }
              if ((value & ordinalFlag) !== 0n) {
                result.importedFunctions.push({ library: name, name: `ordinal #${Number(value & 0xffffn)}`, ordinal: Number(value & 0xffffn) })
                continue
              }
              if (value > BigInt(Number.MAX_SAFE_INTEGER)) { issue(`Import thunk for ${name} contains an unsafe name RVA.`); continue }
              const importByName = rvaToOffset(Number(value))
              if (importByName === null || importByName + 2 > b.length) { issue(`Import thunk for ${name} points outside available file data.`); continue }
              const functionName = readName(importByName + 2)
              if (functionName) result.importedFunctions.push({ library: name, name: functionName })
              else issue(`Import thunk for ${name} contains an invalid function name.`)
            }
            if (!thunkTerminated && result.importedFunctions.length < maxNames) issue(`Import thunk terminator for ${name} was not found within the bounded scan.`)
            else if (!thunkTerminated) issue('Imported function scan stopped at the configured item limit.')
          }
        } else issue('An import descriptor contains an invalid DLL name.')
      }
      if (!terminated) issue('Import descriptor terminator was not found within the bounded scan.')
    }
  }
  const boundDir = dir(11)
  if (boundDir.rva) {
    const start = rvaToOffset(boundDir.rva)
    if (start === null) issue('Bound-import directory is outside available file data.')
    else {
      const directorySize = Math.min(boundDir.size || b.length - start, b.length - start)
      const end = start + directorySize
      let cursor = start
      let terminated = false
      let descriptors = 0
      while (cursor + 8 <= end && descriptors < maxNames) {
        const timestamp = b.readUInt32LE(cursor)
        const nameOffset = b.readUInt16LE(cursor + 4)
        const forwarderCount = b.readUInt16LE(cursor + 6)
        cursor += 8
        descriptors++
        if (timestamp === 0 && nameOffset === 0 && forwarderCount === 0) {
          terminated = true
          break
        }
        const readBoundName = (relativeOffset: number): string | null => {
          if (relativeOffset >= directorySize) return null
          const nameAt = start + relativeOffset
          const terminator = b.indexOf(0, nameAt)
          if (terminator < 0 || terminator >= end || terminator - nameAt > 512) return null
          return b.toString('utf8', nameAt, terminator) || null
        }
        const library = readBoundName(nameOffset)
        if (!library) {
          issue('Bound-import descriptor contains an invalid module-name offset.')
        } else {
          const forwarders: Array<{ library: string; timestamp: number }> = []
          let validForwarders = true
          for (let j = 0; j < forwarderCount; j++) {
            if (cursor + 8 > end) {
              issue('Bound-import forwarder-reference table is truncated.')
              validForwarders = false
              break
            }
            const forwarderTimestamp = b.readUInt32LE(cursor)
            const forwarderNameOffset = b.readUInt16LE(cursor + 4)
            cursor += 8
            const forwarderName = readBoundName(forwarderNameOffset)
            if (!forwarderName) {
              issue('Bound-import forwarder reference contains an invalid module-name offset.')
              validForwarders = false
            } else {
              forwarders.push({ library: forwarderName, timestamp: forwarderTimestamp })
            }
          }
          result.boundImports.push({ library, timestamp, forwarders })
          if (!validForwarders) break
        }
        if (forwarderCount && !library) {
          const skipBytes = forwarderCount * 8
          if (cursor + skipBytes > end) {
            issue('Bound-import forwarder-reference table is truncated.')
            break
          }
          cursor += skipBytes
        }
      }
      if (!terminated && descriptors >= maxNames) issue('Bound-import descriptor scan stopped at the configured item limit.')
      else if (!terminated && cursor + 8 > end) issue('Bound-import descriptor terminator was not found within the directory bounds.')
    }
  }
  // IMAGE_DEBUG_DIRECTORY CodeView records preserve linker/PDB provenance without executing the image.
  const debugDir = dir(6)
  if (debugDir.rva) {
    const start = rvaToOffset(debugDir.rva)
    if (start === null) issue('Debug directory is outside available file data.')
    else {
      const count = Math.min(Math.floor(debugDir.size / 28), maxNames)
      for (let i = 0; i < count; i++) {
        const at = start + i * 28
        if (at + 28 > b.length) { issue('Debug directory entry table is truncated.'); break }
        const timestamp = b.readUInt32LE(at + 4)
        const type = b.readUInt32LE(at + 12)
        const dataSize = b.readUInt32LE(at + 16)
        const dataRva = b.readUInt32LE(at + 20)
        const dataPointer = b.readUInt32LE(at + 24)
        if (type !== 2) continue
        const dataAt = dataPointer > 0 && dataPointer < b.length ? dataPointer : rvaToOffset(dataRva)
        if (dataAt === null || dataAt + Math.min(dataSize, 24) > b.length || dataSize < 16) {
          issue('CodeView record is truncated or outside available file data.')
          continue
        }
        const signature = b.toString('ascii', dataAt, dataAt + 4)
        if (signature === 'RSDS') {
          if (dataSize < 25 || dataAt + dataSize > b.length) { issue('RSDS CodeView record is truncated.'); continue }
          const g = b.subarray(dataAt + 4, dataAt + 20)
          const guid = [g.subarray(0, 4).toString('hex'), g.subarray(4, 6).toString('hex'), g.subarray(6, 8).toString('hex'), g.subarray(8, 10).toString('hex'), g.subarray(10, 16).toString('hex')].join('-')
          const age = b.readUInt32LE(dataAt + 20)
          const path = readName(dataAt + 24)
          if (!path || dataAt + 24 + Buffer.byteLength(path, 'utf8') >= dataAt + dataSize) issue('RSDS CodeView record has an invalid PDB path.')
          else result.codeView.push({ format: 'RSDS', guid, age, pdbPath: path, timestamp })
        } else if (signature === 'NB10') {
          if (dataSize < 17 || dataAt + dataSize > b.length) { issue('NB10 CodeView record is truncated.'); continue }
          const pdbTimestamp = b.readUInt32LE(dataAt + 8)
          const age = b.readUInt32LE(dataAt + 12)
          const path = readName(dataAt + 16)
          if (!path || dataAt + 16 + Buffer.byteLength(path, 'utf8') >= dataAt + dataSize) issue('NB10 CodeView record has an invalid PDB path.')
          else result.codeView.push({ format: 'NB10', age, pdbPath: path, timestamp: pdbTimestamp || timestamp })
        }
      }
      if (debugDir.size % 28 !== 0) issue('Debug directory size is not a multiple of 28 bytes.')
      if (Math.floor(debugDir.size / 28) > count) issue('Debug directory scan stopped at the configured item limit.')
    }
  }
  // IMAGE_TLS_DIRECTORY contains VAs, so translate through ImageBase before mapping callback arrays.
  const tlsDir = dir(9)
  if (tlsDir.rva) {
    const at = rvaToOffset(tlsDir.rva)
    const requiredSize = is64 ? 40 : 24
    if (at === null || at + requiredSize > b.length) issue('TLS directory is outside available file data or truncated.')
    else {
      const readVa = (offset: number): bigint => is64 ? b.readBigUInt64LE(at + offset) : BigInt(b.readUInt32LE(at + offset))
      const startVa = readVa(0), endVa = readVa(is64 ? 8 : 4)
      const indexVa = readVa(is64 ? 16 : 8)
      const callbacksVa = readVa(is64 ? 24 : 12)
      const zeroFillSize = b.readUInt32LE(at + (is64 ? 32 : 16))
      const characteristics = b.readUInt32LE(at + (is64 ? 36 : 20))
      const rawLength = endVa >= startVa && endVa - startVa <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(endVa - startVa) : 0
      if (endVa < startVa) issue('TLS raw-data end VA precedes its start VA.')
      const toRva = (va: bigint): number | null => {
        if (va === 0n) return null
        const delta = va - imageBase
        return delta < 0n || delta > BigInt(Number.MAX_SAFE_INTEGER) ? null : Number(delta)
      }
      const callbackRvas: number[] = []
      if (callbacksVa !== 0n) {
        const callbackRva = toRva(callbacksVa)
        const callbackAt = callbackRva === null ? null : rvaToOffset(callbackRva)
        if (callbackAt === null) issue('TLS callback array VA cannot be mapped into file data.')
        else {
          const width = is64 ? 8 : 4
          let terminated = false
          for (let i = 0; i < maxNames; i++) {
            const slot = callbackAt + i * width
            if (slot + width > b.length) { issue('TLS callback array is truncated.'); break }
            const value = is64 ? b.readBigUInt64LE(slot) : BigInt(b.readUInt32LE(slot))
            if (value === 0n) { terminated = true; break }
            const callback = toRva(value)
            if (callback === null) issue('TLS callback VA is outside the image address range.')
            else callbackRvas.push(callback)
          }
          if (!terminated && callbackRvas.length < maxNames) issue('TLS callback array terminator was not found within the bounded scan.')
          else if (!terminated) issue('TLS callback scan stopped at the configured item limit.')
        }
      }
      if (indexVa !== 0n && toRva(indexVa) === null) issue('TLS index VA is outside the image address range.')
      result.tls = { rawDataSize: rawLength, zeroFillSize, characteristics, callbackRvas }
    }
  }
  // Traverse the PE resource directory as bounded metadata. Resource payloads
  // are never loaded or interpreted; only their declared ranges are validated.
  const resourceDir = dir(2)
  if (resourceDir.rva || resourceDir.size) {
    const base = rvaToOffset(resourceDir.rva)
    if (!resourceDir.rva || !resourceDir.size || base === null || resourceDir.size > b.length - base) {
      issue('Resource directory range is invalid or outside available file data.')
    } else {
      const resourceEnd = base + resourceDir.size
      const visited = new Set<number>()
      const typeNames: Record<number, string> = {
        1: 'CURSOR', 2: 'BITMAP', 3: 'ICON', 4: 'MENU', 5: 'DIALOG',
        6: 'STRING', 7: 'FONTDIR', 8: 'FONT', 9: 'ACCELERATOR', 10: 'RCDATA',
        11: 'MESSAGETABLE', 12: 'GROUP_CURSOR', 14: 'GROUP_ICON', 16: 'VERSION',
      }
      typeNames[24] = 'MANIFEST'
      const readResourceName = (raw: number): string | null => {
        if ((raw & 0x80000000) === 0) return String(raw & 0xffff)
        const relative = raw & 0x7fffffff
        const at = base + relative
        if (at < base || at + 2 > resourceEnd) return null
        const length = b.readUInt16LE(at)
        const byteLength = length * 2
        if (length > 256 || at + 2 + byteLength > resourceEnd) return null
        return b.toString('utf16le', at + 2, at + 2 + byteLength)
      }
      let scanned = 0
      const walk = (relative: number, depth: number, chain: Array<string | number>) => {
        if (scanned >= maxNames) return
        if (!Number.isSafeInteger(relative) || relative < 0 || relative + 16 > resourceDir.size) {
          issue('Resource directory entry points outside the declared resource range.')
          return
        }
        if (visited.has(relative)) {
          issue('Resource directory contains a cycle or repeated directory reference.')
          return
        }
        visited.add(relative)
        const at = base + relative
        const count = b.readUInt16LE(at + 12) + b.readUInt16LE(at + 14)
        const bounded = Math.min(count, maxNames - scanned)
        if (count > bounded) issue('Resource directory scan stopped at the configured item limit.')
        for (let i = 0; i < bounded; i++) {
          const entryAt = at + 16 + i * 8
          if (entryAt + 8 > resourceEnd) {
            issue('Resource directory entry table is truncated.')
            return
          }
          scanned++
          const rawName = b.readUInt32LE(entryAt)
          const rawTarget = b.readUInt32LE(entryAt + 4)
          const label = readResourceName(rawName)
          if (label === null) {
            issue('Resource directory contains an invalid UTF-16 name offset.')
            continue
          }
          const nextChain = [...chain, (rawName & 0x80000000) !== 0 ? label : Number(label)]
          const target = rawTarget & 0x7fffffff
          if ((rawTarget & 0x80000000) !== 0) {
            if (depth >= 2) {
              issue('Resource directory nesting exceeds the supported type/name/language hierarchy.')
              continue
            }
            walk(target, depth + 1, nextChain)
            continue
          }
          const dataAt = base + target
          if (target + 16 > resourceDir.size || dataAt + 16 > resourceEnd) {
            issue('Resource data-entry record is outside the declared resource range.')
            continue
          }
          const dataRva = b.readUInt32LE(dataAt)
          const size = b.readUInt32LE(dataAt + 4)
          const codePage = b.readUInt32LE(dataAt + 8)
          const payloadAt = rvaToOffset(dataRva)
          if (size && (payloadAt === null || payloadAt > b.length || size > b.length - payloadAt)) {
            issue('Resource payload range is outside available file data.')
            continue
          }
          const rawType = nextChain[0]
          const typeId = typeof rawType === 'number' ? rawType : -1
          const type = typeof rawType === 'string' ? rawType : typeNames[typeId] ?? String(typeId)
          const rawNameValue = nextChain.length > 1 ? nextChain[1] : null
          const name = rawNameValue === null ? null : String(rawNameValue)
          const rawLanguage = nextChain.length > 2 ? nextChain[2] : null
          const language = typeof rawLanguage === 'number' ? rawLanguage : null
          result.resources.push({ type, name, language, dataRva, size, codePage })
        }
      }
      walk(0, 0, [])
    }
  }
  const delayDir = dir(13)
  if (delayDir.rva) {
    const start = rvaToOffset(delayDir.rva)
    if (start === null) issue('Delay-import directory is outside available file data.')
    else {
      const limit = Math.min(Math.floor(delayDir.size / 32) || 1, maxNames)
      let terminated = false
      for (let i = 0; i < limit; i++) {
        const at = start + i * 32
        if (at + 32 > b.length) { issue('Delay-import descriptor table is truncated.'); break }
        const attrs = b.readUInt32LE(at), nameRva = b.readUInt32LE(at + 4)
        const iatRva = b.readUInt32LE(at + 12), intRva = b.readUInt32LE(at + 16)
        if (!(attrs || nameRva || iatRva || intRva)) { terminated = true; break }
        if ((attrs & 1) === 0) { issue('VA-based delay-import descriptor was not resolved; only RVA-based descriptors are supported.'); continue }
        const nameAt = rvaToOffset(nameRva)
        const library = nameAt === null ? null : readName(nameAt)
        if (!library) { issue('Delay-import descriptor contains an invalid DLL name.'); continue }
        if (!result.delayImports.includes(library) && result.delayImports.length < maxNames) result.delayImports.push(library)
        const thunkAt = rvaToOffset(intRva || iatRva)
        if (thunkAt === null) { issue(`Delay-import thunk table for ${library} is outside available file data.`); continue }
        const width = is64 ? 8 : 4
        const ordinalFlag = is64 ? 0x8000000000000000n : 0x80000000n
        let thunkEnd = false
        for (let j = 0; j < maxNames && result.delayImportedFunctions.length < maxNames; j++) {
          const slot = thunkAt + j * width
          if (slot + width > b.length) { issue(`Delay-import thunk table for ${library} is truncated.`); break }
          const value = is64 ? b.readBigUInt64LE(slot) : BigInt(b.readUInt32LE(slot))
          if (value === 0n) { thunkEnd = true; break }
          if ((value & ordinalFlag) !== 0n) {
            const ordinal = Number(value & 0xffffn)
            result.delayImportedFunctions.push({ library, name: `ordinal #${ordinal}`, ordinal })
          } else if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
            issue(`Delay-import thunk for ${library} contains an unsafe name RVA.`)
          } else {
            const importAt = rvaToOffset(Number(value))
            const functionName = importAt === null || importAt + 2 > b.length ? null : readName(importAt + 2)
            if (functionName) result.delayImportedFunctions.push({ library, name: functionName })
            else issue(`Delay-import thunk for ${library} points to an invalid function name.`)
          }
        }
        if (!thunkEnd && result.delayImportedFunctions.length < maxNames) issue(`Delay-import thunk terminator for ${library} was not found within the bounded scan.`)
      }
      if (!terminated) issue('Delay-import descriptor terminator was not found within the bounded scan.')
      if (delayDir.size % 32 !== 0) issue('Delay-import directory size is not a multiple of 32 bytes.')
    }
  }
  return result
}


export interface ElfMetadataReport {
  isElf: boolean
  sections: string[]
  dependencies: string[]
  soname: string | null
  buildIds: string[]
  abiTags: Array<{ os: string; major: number; minor: number; patch: number }>
  rpaths: string[]
  runpaths: string[]
  symbols: Array<{ name: string; binding: string; type: string; defined: boolean }>
  issues: string[]
  limitations: string[]
}

/** Parse bounded ELF section names and symbol tables from an already-read file prefix. */
export function inspectElfMetadata(bytes: Uint8Array, maxItems = 256): ElfMetadataReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  maxItems = boundedItemLimit(maxItems)
  const report: ElfMetadataReport = {
    isElf: false, sections: [], dependencies: [], soname: null, buildIds: [], abiTags: [], rpaths: [], runpaths: [], symbols: [], issues: [],
    limitations: ['Static ELF section, symbol, and DT_NEEDED dependency metadata only; relocations, symbol versioning, DWARF, signatures, and runtime behavior are not analyzed. Stripped binaries may not contain a regular symbol table.'],
  }
  const issue = (message: string) => { if (report.issues.length < 32) report.issues.push(message) }
  if (b.length < 16 || b[0] !== 0x7f || b.toString('ascii', 1, 4) !== 'ELF') return report
  report.isElf = true
  const klass = b[4], data = b[5]
  if ((klass !== 1 && klass !== 2) || (data !== 1 && data !== 2)) {
    issue('Unsupported ELF class or byte order.')
    return report
  }
  const le = data === 1
  const u16 = (offset: number) => le ? b.readUInt16LE(offset) : b.readUInt16BE(offset)
  const u32 = (offset: number) => le ? b.readUInt32LE(offset) : b.readUInt32BE(offset)
  const u64 = (offset: number): number | null => {
    const value = le ? b.readBigUInt64LE(offset) : b.readBigUInt64BE(offset)
    return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null
  }
  const is64 = klass === 2
  const headerSize = is64 ? 64 : 52
  if (b.length < headerSize) { issue('ELF header is truncated before section-table metadata.'); return report }
  const shoff = is64 ? u64(40) : u32(32)
  const shentsize = u16(is64 ? 58 : 46)
  let shnum = u16(is64 ? 60 : 48)
  let shstrndx = u16(is64 ? 62 : 50)
  const minimumEntry = is64 ? 64 : 40
  const phoff = is64 ? u64(32) : u32(28)
  const phentsize = u16(is64 ? 54 : 42)
  let phnum = u16(is64 ? 56 : 44)
  // ELF extended numbering stores real counts and indices in section header zero.
  if (shoff !== null && shoff > 0 && shentsize >= minimumEntry && shoff + shentsize <= b.length
      && (shnum === 0 || shstrndx === 0xffff || phnum === 0xffff)) {
    const zero = shoff
    const extendedSections = is64 ? u64(zero + 32) : u32(zero + 20)
    const extendedPhnum = u32(zero + (is64 ? 44 : 28))
    const extendedNames = u32(zero + (is64 ? 40 : 24))
    if (shnum === 0 && extendedSections !== null) shnum = extendedSections
    if (phnum === 0xffff) phnum = extendedPhnum
    if (shstrndx === 0xffff) shstrndx = extendedNames
  }
  // GNU notes can live in PT_NOTE even when section headers are stripped.
  const abiNames: Record<number, string> = { 0: 'Linux', 1: 'GNU Hurd', 2: 'Solaris', 3: 'FreeBSD', 6: 'NetBSD' }
  const seenNotes = new Set<string>()
  const parseNoteRegion = (offset: number, size: number, label: string) => {
    if (offset < 0 || size < 0 || offset > b.length || size > b.length - offset) {
      issue(`ELF note region ${label} is outside available file data.`)
      return
    }
    const end = offset + size
    let at = offset
    let noteCount = 0
    while (at + 12 <= end && noteCount < maxItems) {
      const nameSize = u32(at), descSize = u32(at + 4), noteType = u32(at + 8)
      const nameStart = at + 12
      const descStart = nameStart + Math.ceil(nameSize / 4) * 4
      const next = descStart + Math.ceil(descSize / 4) * 4
      if (nameSize > 4096 || descSize > 65536 || descStart > end || next > end || next <= at) {
        issue(`ELF note region ${label} contains a malformed or out-of-range note.`)
        break
      }
      const owner = nameSize ? b.toString('ascii', nameStart, nameStart + nameSize).replace(/\0+$/, '') : ''
      const dedupe = `${owner}:${noteType}:${b.subarray(descStart, descStart + descSize).toString('hex')}`
      if (!seenNotes.has(dedupe)) {
        seenNotes.add(dedupe)
        if (owner === 'GNU' && noteType === 3 && descSize > 0 && report.buildIds.length < maxItems) {
          report.buildIds.push(b.subarray(descStart, descStart + descSize).toString('hex'))
        } else if (owner === 'GNU' && noteType === 1 && descSize >= 16 && report.abiTags.length < maxItems) {
          const os = u32(descStart)
          report.abiTags.push({ os: abiNames[os] ?? `unknown (${os})`, major: u32(descStart + 4), minor: u32(descStart + 8), patch: u32(descStart + 12) })
        }
      }
      noteCount++
      at = next
    }
    if (at < end && noteCount >= maxItems) issue('ELF note scan stopped at the configured item limit.')
    else if (at < end && end - at < 12 && b.subarray(at, end).some(value => value !== 0)) issue(`ELF note region ${label} has trailing truncated data.`)
  }
  if (phoff !== null && phoff > 0 && phentsize >= (is64 ? 56 : 32) && phnum > 0 && phnum <= Math.min(maxItems, 512) && phoff + phentsize * phnum <= b.length) {
    for (let index = 0; index < phnum; index++) {
      const at = phoff + index * phentsize
      if (u32(at) !== 4) continue // PT_NOTE
      const offset = is64 ? u64(at + 8) : u32(at + 4)
      const size = is64 ? u64(at + 32) : u32(at + 16)
      if (offset === null || size === null) issue(`ELF PT_NOTE segment ${index} has an unsafe offset or size.`)
      else parseNoteRegion(offset, size, `PT_NOTE segment ${index}`)
    }
  }
  // Section headers are optional in ELF. Recover dynamic dependencies from
  // PT_DYNAMIC + PT_LOAD when section headers were removed or omitted.
  if (shnum === 0) {
    const minimumProgramEntry = is64 ? 56 : 32
    if (phoff === null || phentsize < minimumProgramEntry || phnum === 0 || phnum > Math.min(maxItems, 512) || phoff + phentsize * phnum > b.length) {
      issue('ELF section headers are absent and the program-header table is unavailable or outside the bounded input.')
      return report
    }
    type Segment = { type: number; offset: number; vaddr: number; filesz: number }
    const segments: Segment[] = []
    let dynamic: Segment | null = null
    for (let i = 0; i < phnum; i++) {
      const at = phoff + i * phentsize
      const type = u32(at)
      const offset = is64 ? u64(at + 8) : u32(at + 4)
      const vaddr = is64 ? u64(at + 16) : u32(at + 8)
      const filesz = is64 ? u64(at + 32) : u32(at + 16)
      if (offset === null || vaddr === null || filesz === null || offset + filesz > b.length) {
        issue(`ELF program header ${i} contains an unsafe or out-of-file segment range.`)
        continue
      }
      const segment = { type, offset, vaddr, filesz }
      if (type === 1) segments.push(segment)
      if (type === 2) dynamic = segment
    }
    const virtualToOffset = (address: number): number | null => {
      for (const segment of segments) {
        if (address >= segment.vaddr && address - segment.vaddr < segment.filesz) {
          const offset = segment.offset + address - segment.vaddr
          return offset < b.length ? offset : null
        }
      }
      return null
    }
    if (!dynamic) {
      issue('ELF section headers are absent and no PT_DYNAMIC segment was found.')
      return report
    }
    const dynamicStride = is64 ? 16 : 8
    const tags: Array<{ tag: number; value: number }> = []
    let stringAddress: number | null = null
    let stringSize: number | null = null
    let terminated = false
    const count = Math.min(Math.floor(dynamic.filesz / dynamicStride), maxItems * 8)
    for (let i = 0; i < count; i++) {
      const at = dynamic.offset + i * dynamicStride
      const tagValue = is64 ? u64(at) : u32(at)
      const value = is64 ? u64(at + (is64 ? 8 : 4)) : u32(at + 4)
      if (tagValue === null || value === null) { issue('ELF PT_DYNAMIC contains an unsafe entry.'); break }
      const tag = tagValue
      if (tag === 0) { terminated = true; break }
      if (tag === 5) stringAddress = value
      if (tag === 10) stringSize = value
      if ([1, 14, 15, 29].includes(tag)) tags.push({ tag, value })
    }
    if (!terminated) issue('ELF PT_DYNAMIC has no DT_NULL terminator within the bounded scan.')
    const stringOffset = stringAddress === null ? null : virtualToOffset(stringAddress)
    if (stringOffset === null || stringSize === null || stringOffset + stringSize > b.length) {
      if (tags.length) issue('ELF dynamic string table could not be mapped safely from PT_LOAD segments.')
      return report
    }
    const dynamicString = (index: number): string | null => {
      if (index < 0 || index >= stringSize!) return null
      const start = stringOffset! + index
      const end = b.indexOf(0, start)
      if (end < 0 || end >= stringOffset! + stringSize! || end - start > 512) return null
      return b.toString('utf8', start, end) || null
    }
    for (const entry of tags) {
      const value = dynamicString(entry.value)
      if (!value) { issue(`ELF dynamic tag ${entry.tag} contains an invalid string-table offset.`); continue }
      if (entry.tag === 1 && report.dependencies.length < maxItems) report.dependencies.push(value)
      else if (entry.tag === 14 && report.soname === null) report.soname = value
      else if (entry.tag === 15 && report.rpaths.length < maxItems) report.rpaths.push(value)
      else if (entry.tag === 29 && report.runpaths.length < maxItems) report.runpaths.push(value)
    }
    report.limitations.push('Section headers were unavailable; dynamic dependencies and loader paths were recovered from bounded PT_DYNAMIC/PT_LOAD segments. Section names and symbol tables are therefore unavailable.')
    return report
  }
  if (shoff === null || shoff === 0 || shentsize < minimumEntry) {
    issue('ELF section table is absent or uses an unsupported entry size.')
    return report
  }
  if (shnum > Math.min(maxItems, 512) || shoff + shentsize * shnum > b.length) {
    issue('ELF section table exceeds the available bytes or configured scan limit.')
    return report
  }
  type Section = { nameOffset: number; type: number; offset: number; size: number; link: number; entrySize: number }
  const sections: Section[] = []
  for (let i = 0; i < shnum; i++) {
    const at = shoff + i * shentsize
    const offset = is64 ? u64(at + 24) : u32(at + 16)
    const size = is64 ? u64(at + 32) : u32(at + 20)
    const entrySize = is64 ? u64(at + 56) : u32(at + 36)
    if (offset === null || size === null || entrySize === null) {
      issue(`Section ${i} contains an offset or size too large to represent safely.`)
      sections.push({ nameOffset: u32(at), type: u32(at + 4), offset: -1, size: 0, link: u32(at + (is64 ? 40 : 24)), entrySize: 0 })
      continue
    }
    sections.push({
      nameOffset: u32(at), type: u32(at + 4), offset, size,
      link: u32(at + (is64 ? 40 : 24)), entrySize,
    })
  }
  const boundedString = (table: Section | undefined, index: number): string | null => {
    if (!table || table.offset < 0 || index < 0 || index >= table.size || table.offset + table.size > b.length) return null
    const start = table.offset + index
    const end = b.indexOf(0, start)
    if (end < 0 || end >= table.offset + table.size || end - start > 512) return null
    return b.toString('utf8', start, end) || null
  }
  const sectionNames = sections[shstrndx]
  if (shstrndx === 0) {
    // SHN_UNDEF explicitly means section names are not provided.
  } else if (!sectionNames || sectionNames.type !== 3 || sectionNames.offset < 0 || sectionNames.offset + sectionNames.size > b.length) {
    issue('Section-name string table is missing or outside available file data.')
  } else {
    for (let i = 0; i < sections.length && report.sections.length < maxItems; i++) {
      const section = sections[i]
      if (!section) continue
      const name = boundedString(sectionNames, section.nameOffset)
      if (name) report.sections.push(name)
      else if (section.nameOffset !== 0) issue(`Section ${i} has an invalid name offset.`)
    }
  }
  // Dynamic string tags expose dependency names and loader search hints.\n  // These are observations only; paths are not resolved or loaded.
  // Parse only bounded section-backed tables; no loader or executable code is invoked.
  for (let index = 0; index < sections.length && report.dependencies.length < maxItems; index++) {
    const table = sections[index]
    if (!table || table.type !== 6) continue
    const minimumDynamic = is64 ? 16 : 8
    const stride = table.entrySize || minimumDynamic
    if (stride < minimumDynamic || table.offset < 0 || table.offset + table.size > b.length || table.link >= sections.length) {
      issue(`Dynamic section ${index} is malformed or outside available file data.`)
      continue
    }
    const strings = sections[table.link]
    if (!strings || strings.type !== 3 || strings.offset < 0 || strings.offset + strings.size > b.length) {
      issue(`Dynamic section ${index} links to an invalid string table.`)
      continue
    }
    const count = Math.min(Math.floor(table.size / stride), maxItems - report.dependencies.length)
    let terminated = false
    for (let i = 0; i < count; i++) {
      const at = table.offset + i * stride
      const tag = is64 ? u64(at) : u32(at)
      const value = is64 ? u64(at + 8) : u32(at + 4)
      if (tag === null || value === null) { issue(`Dynamic section ${index} contains an unsafe entry.`); break }
      if (tag === 0) { terminated = true; break }
      if (tag === 1 || tag === 14 || tag === 15 || tag === 29) {
        const name = boundedString(strings, value)
        if (!name) {
          issue(`Dynamic section ${index} contains an invalid dynamic-string offset for tag ${tag}.`)
          continue
        }
        if (tag === 1 && report.dependencies.length < maxItems) report.dependencies.push(name)
        else if (tag === 14 && report.soname === null) report.soname = name
        else if (tag === 15 && report.rpaths.length < maxItems) report.rpaths.push(name)
        else if (tag === 29 && report.runpaths.length < maxItems) report.runpaths.push(name)
      }
    }
    if (!terminated && Math.floor(table.size / stride) <= count) {
      issue(`Dynamic section ${index} has no DT_NULL terminator.`)
    } else if (Math.floor(table.size / stride) > count) {
      issue('Dynamic dependency scan stopped at the configured item limit.')
    }
  }
  // SHT_NOTE complements PT_NOTE; deduplication prevents duplicate identity hints.
  for (let index = 0; index < sections.length; index++) {
    const section = sections[index]
    if (section?.type === 7) parseNoteRegion(section.offset, section.size, `section ${index}`)
  }
  const bindings: Record<number, string> = { 0: 'local', 1: 'global', 2: 'weak', 10: 'GNU-unique' }
  const types: Record<number, string> = { 0: 'notype', 1: 'object', 2: 'function', 3: 'section', 4: 'file', 5: 'common', 6: 'TLS', 10: 'IFUNC' }
  for (let index = 0; index < sections.length && report.symbols.length < maxItems; index++) {
    const table = sections[index]
    if (!table || (table.type !== 2 && table.type !== 11)) continue
    const minimumSymbol = is64 ? 24 : 16
    const stride = table.entrySize || minimumSymbol
    if (stride < minimumSymbol || table.offset < 0 || table.offset + table.size > b.length || table.link >= sections.length) {
      issue(`Symbol table section ${index} is malformed or outside available file data.`)
      continue
    }
    const strings = sections[table.link]
    if (!strings || strings.type !== 3 || strings.offset < 0 || strings.offset + strings.size > b.length) {
      issue(`Symbol table section ${index} links to an invalid string table.`)
      continue
    }
    const count = Math.min(Math.floor(table.size / stride), maxItems - report.symbols.length)
    for (let i = 0; i < count; i++) {
      const at = table.offset + i * stride
      const nameOffset = u32(at)
      const info = b[at + (is64 ? 4 : 12)] ?? 0
      const sectionIndex = u16(at + (is64 ? 6 : 14))
      const name = boundedString(strings, nameOffset)
      if (!name) continue
      const binding = info >>> 4, type = info & 0x0f
      report.symbols.push({
        name,
        binding: bindings[binding] ?? `unknown (${binding})`,
        type: types[type] ?? `unknown (${type})`,
        defined: sectionIndex !== 0,
      })
    }
    if (Math.floor(table.size / stride) > count) issue('Symbol scan stopped at the configured item limit.')
  }
  return report
}


export interface MachOMetadataReport {
  isMachO: boolean
  fileType: string | null
  slices: Array<{ architecture: string; offset: number; size: number; metadata: MachOMetadataReport }>
  commands: string[]
  dylibs: string[]
  rpaths: string[]
  uuid: string | null
  buildVersion: { platform: number; minOS: string; sdk: string; tools: Array<{ tool: number; version: string }> } | null
  symbols: Array<{ name: string; type: number; section: number; external: boolean }>
  issues: string[]
  limitations: string[]
}

/** Parse bounded thin Mach-O load commands and nlist symbols; never maps or executes the image. */
export function inspectMachOMetadata(bytes: Uint8Array, maxItems = 256): MachOMetadataReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  maxItems = boundedItemLimit(maxItems)
  const report: MachOMetadataReport = {
    isMachO: false, fileType: null, slices: [], commands: [], dylibs: [], rpaths: [], uuid: null, buildVersion: null, symbols: [], issues: [],
    limitations: ['Static Mach-O metadata only; chained fixups, code signatures, Objective-C runtime data, and execution behavior are not analyzed.'],
  }
  const issue = (message: string) => { if (report.issues.length < 32) report.issues.push(message) }
  if (b.length < 4) return report
  const magic = b.readUInt32BE(0)
  const fatFormats: Record<number, { little: boolean; wide: boolean }> = {
    0xcafebabe: { little: false, wide: false }, 0xbebafeca: { little: true, wide: false },
    0xcafebabf: { little: false, wide: true }, 0xbfbafeca: { little: true, wide: true },
  }
  const fat = fatFormats[magic]
  if (fat) {
    report.isMachO = true
    report.fileType = 'universal/fat Mach-O container'
    report.limitations.push('Architecture slices are parsed independently; container-level signing and runtime behavior are not analyzed.')
    if (b.length < 8) { issue('Fat Mach-O header is truncated.'); return report }
    const read32 = (at: number) => fat.little ? b.readUInt32LE(at) : b.readUInt32BE(at)
    const count = read32(4)
    const stride = fat.wide ? 32 : 20
    if (count > maxItems) { issue('Fat Mach-O architecture count exceeds the configured scan limit.'); return report }
    if (8 + count * stride > b.length) { issue('Fat Mach-O architecture table is truncated.'); return report }
    const cpuNames: Record<number, string> = {
      7: 'x86', 0x01000007: 'x86-64', 12: 'ARM', 0x0100000c: 'ARM64',
      18: 'PowerPC', 0x01000012: 'PowerPC64',
    }
    const ranges: Array<{ start: number; end: number }> = []
    for (let index = 0; index < count; index++) {
      const at = 8 + index * stride
      const cpu = read32(at) >>> 0
      const offsetValue = fat.wide
        ? (fat.little ? b.readBigUInt64LE(at + 8) : b.readBigUInt64BE(at + 8))
        : BigInt(read32(at + 8))
      const sizeValue = fat.wide
        ? (fat.little ? b.readBigUInt64LE(at + 16) : b.readBigUInt64BE(at + 16))
        : BigInt(read32(at + 12))
      if (offsetValue > BigInt(Number.MAX_SAFE_INTEGER) || sizeValue > BigInt(Number.MAX_SAFE_INTEGER)) {
        issue(`Fat Mach-O slice ${index} has an unsafe offset or size.`)
        continue
      }
      const offset = Number(offsetValue), size = Number(sizeValue)
      const alignment = read32(at + (fat.wide ? 24 : 16))
      if (alignment > (fat.wide ? 63 : 31)) {
        issue(`Fat Mach-O slice ${index} declares an unsupported alignment exponent.`)
        continue
      }
      if (fat.wide && read32(at + 28) !== 0) {
        issue(`Fat Mach-O slice ${index} has a nonzero reserved field.`)
        continue
      }
      if (size < 4 || offset < 8 + count * stride || offset > b.length || size > b.length - offset) {
        issue(`Fat Mach-O slice ${index} is outside available file data.`)
        continue
      }
      if (BigInt(offset) % (1n << BigInt(alignment)) !== 0n) {
        issue(`Fat Mach-O slice ${index} does not satisfy its declared alignment.`)
        continue
      }
      const end = offset + size
      if (ranges.some(range => offset < range.end && end > range.start)) {
        issue(`Fat Mach-O slice ${index} overlaps another architecture slice.`)
        continue
      }
      const sliceBytes = b.subarray(offset, end)
      const sliceMagic = sliceBytes.length >= 4 ? sliceBytes.readUInt32BE(0) : 0
      const thinLittle = sliceMagic === 0xcefaedfe || sliceMagic === 0xcffaedfe
      if (![0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe].includes(sliceMagic) || sliceBytes.length < 8) {
        issue(`Fat Mach-O slice ${index} does not contain a supported thin Mach-O image.`)
        continue
      }
      const thinCpu = thinLittle ? sliceBytes.readUInt32LE(4) : sliceBytes.readUInt32BE(4)
      if (thinCpu !== cpu) {
        issue(`Fat Mach-O slice ${index} CPU type does not match its architecture-table entry.`)
        continue
      }
      ranges.push({ start: offset, end })
      const metadata = inspectMachOMetadata(sliceBytes, maxItems)
      if (!metadata.isMachO || metadata.fileType === 'universal/fat Mach-O container') {
        issue(`Fat Mach-O slice ${index} does not contain a supported thin Mach-O image.`)
        continue
      }
      report.slices.push({ architecture: cpuNames[cpu] ?? `unknown (cputype 0x${cpu.toString(16)})`, offset, size, metadata })
    }
    return report
  }
  const formats: Record<number, { is64: boolean; little: boolean }> = {
    0xfeedface: { is64: false, little: false }, 0xcefaedfe: { is64: false, little: true },
    0xfeedfacf: { is64: true, little: false }, 0xcffaedfe: { is64: true, little: true },
  }
  const format = formats[magic]
  if (!format) return report
  report.isMachO = true
  const { is64, little } = format
  const headerSize = is64 ? 32 : 28
  if (b.length < headerSize) { issue('Mach-O header is truncated.'); return report }
  const u32 = (at: number) => little ? b.readUInt32LE(at) : b.readUInt32BE(at)
  const fileTypes: Record<number, string> = {
    1: 'object', 2: 'executable', 3: 'fixed VM library', 4: 'core', 5: 'preloaded executable',
    6: 'dylib', 7: 'dynamic linker', 8: 'bundle', 9: 'dylib stub', 10: 'DSYM',
  }
  report.fileType = fileTypes[u32(12)] ?? `unknown (filetype ${u32(12)})`
  const commandCount = u32(16)
  const commandBytes = u32(20)
  if (commandCount > Math.min(maxItems, 4096) || headerSize + commandBytes > b.length) {
    issue('Mach-O load-command area exceeds available bytes or configured scan limit.')
    return report
  }
  let cursor = headerSize
  let symtab: { symbolOffset: number; symbolCount: number; stringOffset: number; stringSize: number } | null = null
  const commandNames: Record<number, string> = {
    0x1: 'LC_SEGMENT', 0x2: 'LC_SYMTAB', 0x5: 'LC_UNIXTHREAD', 0x6: 'LC_LOADFVMLIB',
    0x7: 'LC_IDFVMLIB', 0x8: 'LC_IDENT', 0x9: 'LC_FVMFILE', 0xb: 'LC_DYSYMTAB',
    0xc: 'LC_LOAD_DYLIB', 0xd: 'LC_ID_DYLIB', 0xe: 'LC_LOAD_DYLINKER',
    0xf: 'LC_ID_DYLINKER', 0x10: 'LC_PREBOUND_DYLIB', 0x18: 'LC_LOAD_WEAK_DYLIB',
    0x1b: 'LC_UUID', 0x1c: 'LC_RPATH', 0x1f: 'LC_REEXPORT_DYLIB', 0x20: 'LC_LAZY_LOAD_DYLIB',
    0x22: 'LC_DYLD_INFO', 0x23: 'LC_LOAD_UPWARD_DYLIB', 0x24: 'LC_VERSION_MIN_MACOSX',
    0x25: 'LC_VERSION_MIN_IPHONEOS', 0x26: 'LC_FUNCTION_STARTS', 0x29: 'LC_DATA_IN_CODE',
    0x2a: 'LC_SOURCE_VERSION', 0x2b: 'LC_DYLIB_CODE_SIGN_DRS', 0x2c: 'LC_ENCRYPTION_INFO',
    0x2d: 'LC_DYLD_INFO_ONLY', 0x2f: 'LC_VERSION_MIN_TVOS', 0x30: 'LC_VERSION_MIN_WATCHOS', 0x31: 'LC_VERSION_MIN_BRIDGEOS', 0x32: 'LC_BUILD_VERSION', 0x80000028: 'LC_MAIN',
    0x8000001f: 'LC_REEXPORT_DYLIB', 0x80000018: 'LC_LOAD_WEAK_DYLIB',
    0x80000023: 'LC_LOAD_UPWARD_DYLIB', 0x80000022: 'LC_DYLD_INFO_ONLY',
    0x8000001c: 'LC_RPATH',
  }
  for (let i = 0; i < commandCount; i++) {
    if (cursor + 8 > headerSize + commandBytes || cursor + 8 > b.length) { issue('Load-command header is truncated.'); break }
    const rawCommand = u32(cursor)
    const command = rawCommand & 0x7fffffff
    const size = u32(cursor + 4)
    if (size < 8 || cursor + size > headerSize + commandBytes || cursor + size > b.length) {
      issue(`Load command ${i} has an invalid or truncated size.`)
      break
    }
    report.commands.push(commandNames[rawCommand] ?? commandNames[command] ?? `LC_UNKNOWN(0x${rawCommand.toString(16)})`)
    const dylibCommands = new Set([0xc, 0xd, 0x18, 0x1f, 0x20, 0x23])
    if (dylibCommands.has(rawCommand) || dylibCommands.has(command)) {
      if (size >= 24) {
        const nameOffset = u32(cursor + 8)
        if (nameOffset >= 8 && nameOffset < size) {
          const start = cursor + nameOffset
          const end = b.indexOf(0, start)
          if (end >= start && end < cursor + size && end - start <= 1024) {
            const name = b.toString('utf8', start, end)
            if (name && report.dylibs.length < maxItems) report.dylibs.push(name)
          } else issue('A dylib load command has an invalid or unterminated name.')
        } else issue('A dylib load command name offset is outside its command.')
      } else issue('A dylib load command is too short.')
    }
    if (command === 0x1b) {
      if (size < 24) issue('LC_UUID command is truncated.')
      else {
        const value = b.subarray(cursor + 8, cursor + 24).toString('hex')
        report.uuid = [value.slice(0, 8), value.slice(8, 12), value.slice(12, 16), value.slice(16, 20), value.slice(20)].join('-')
      }
    }
    // Older Apple toolchains use LC_VERSION_MIN_* instead of LC_BUILD_VERSION.
    if ([0x24, 0x25, 0x2f, 0x30, 0x31].includes(command) && report.buildVersion === null) {
      if (size < 16) issue('A legacy Mach-O minimum-version command is truncated.')
      else {
        const platform = ({ 0x24: 1, 0x25: 2, 0x2f: 3, 0x30: 4, 0x31: 5 } as Record<number, number>)[command]
        const min = u32(cursor + 8)
        const version = (value: number) => [value >>> 16, (value >>> 8) & 0xff, value & 0xff].join('.')
        if (platform !== undefined) report.buildVersion = { platform, minOS: version(min), sdk: 'not recorded', tools: [] }
        else issue('An unrecognized legacy Mach-O minimum-version command was skipped.')
      }
    }
    if (command === 0x32) {
      if (size < 24) issue('LC_BUILD_VERSION command is truncated.')
      else {
        const platform = u32(cursor + 8)
        const min = u32(cursor + 12), sdk = u32(cursor + 16), toolCount = u32(cursor + 20)
        const availableTools = Math.floor((size - 24) / 8)
        const count = Math.min(toolCount, maxItems, availableTools)
        const version = (value: number) => [value >>> 16, (value >>> 8) & 0xff, value & 0xff].join('.')
        const tools: Array<{ tool: number; version: string }> = []
        for (let j = 0; j < count; j++) {
          const at = cursor + 24 + j * 8
          tools.push({ tool: u32(at), version: version(u32(at + 4)) })
        }
        if (toolCount > availableTools) issue('LC_BUILD_VERSION tool list is truncated.')
        else if (toolCount > count) issue('LC_BUILD_VERSION tool scan stopped at the configured item limit.')
        report.buildVersion = { platform, minOS: version(min), sdk: version(sdk), tools }
      }
    }
    if (rawCommand === 0x8000001c || command === 0x1c) {
      if (size < 12) issue('LC_RPATH command is truncated.')
      else {
        const pathOffset = u32(cursor + 8)
        if (pathOffset < 12 || pathOffset >= size) issue('An LC_RPATH path offset is outside its command.')
        else {
          const start = cursor + pathOffset
          const end = b.indexOf(0, start)
          if (end < start || end >= cursor + size || end - start > 1024) issue('An LC_RPATH path is invalid or unterminated.')
          else {
            const value = b.toString('utf8', start, end)
            if (value && report.rpaths.length < maxItems) report.rpaths.push(value)
          }
        }
      }
    }
    if (command === 2) {
      if (size < 24) issue('LC_SYMTAB command is truncated.')
      else symtab = { symbolOffset: u32(cursor + 8), symbolCount: u32(cursor + 12), stringOffset: u32(cursor + 16), stringSize: u32(cursor + 20) }
    }
    cursor += size
  }
  if (symtab) {
    const entrySize = is64 ? 16 : 12
    const count = Math.min(symtab.symbolCount, maxItems)
    if (symtab.symbolOffset + count * entrySize > b.length || symtab.stringOffset + symtab.stringSize > b.length) {
      issue('Mach-O symbol or string table is outside available file data.')
    } else {
      for (let i = 0; i < count; i++) {
        const at = symtab.symbolOffset + i * entrySize
        const nameIndex = u32(at)
        if (nameIndex === 0 || nameIndex >= symtab.stringSize) continue
        const start = symtab.stringOffset + nameIndex
        const end = b.indexOf(0, start)
        if (end < start || end >= symtab.stringOffset + symtab.stringSize || end - start > 512) {
          issue('A Mach-O symbol name is invalid or unterminated.')
          continue
        }
        const type = b[at + 4] ?? 0
        const section = b[at + 5] ?? 0
        report.symbols.push({ name: b.toString('utf8', start, end), type, section, external: (type & 1) !== 0 })
      }
      if (symtab.symbolCount > count) issue('Symbol scan stopped at the configured item limit.')
    }
  }
  return report
}


export interface DotNetMetadataReport {
  isManaged: boolean
  runtimeVersion: string | null
  metadataVersion: string | null
  clrFlags: number | null
  metadataFlags: number | null
  entryPointToken: number | null
  streams: Array<{ name: string; offset: number; size: number }>
  heapSizes: { strings: boolean; guid: boolean; blob: boolean } | null
  tableRowCounts: Array<{ table: string; index: number; rows: number }>
  typeReferences: Array<{ name: string; namespace: string }>
  typeDefinitions: Array<{ token: number; name: string; namespace: string; flags: number; extendsToken: number; fieldList: number; methodList: number }>
  fieldDefinitions: Array<{ token: number; name: string; declaringType: string | null; flags: number; signatureBlobIndex: number }>
  methodDefinitions: Array<{ token: number; name: string; declaringType: string | null; rva: number; implementationFlags: number; flags: number; signatureBlobIndex: number; signature: { callingConvention: string; genericParameterCount: number; parameterCount: number; returnType: string; parameterTypes: string[]; complete: boolean } | null }>
  assemblyIdentity: { name: string; version: string; culture: string; flags: number; hashAlgorithm: number; publicKeyBlobIndex: number } | null
  assemblyReferences: Array<{ name: string; version: string; culture: string; flags: number; publicKeyOrTokenBlobIndex: number; hashBlobIndex: number }>
  issues: string[]
  limitations: string[]
}

const DOTNET_TABLE_NAMES: Record<number, string> = {
  0: 'Module', 1: 'TypeRef', 2: 'TypeDef', 3: 'FieldPtr', 4: 'Field', 5: 'MethodPtr',
  6: 'MethodDef', 7: 'ParamPtr', 8: 'Param', 9: 'InterfaceImpl', 10: 'MemberRef',
  11: 'Constant', 12: 'CustomAttribute', 13: 'FieldMarshal', 14: 'DeclSecurity',
  15: 'ClassLayout', 16: 'FieldLayout', 17: 'StandAloneSig', 18: 'EventMap',
  19: 'EventPtr', 20: 'Event', 21: 'PropertyMap', 22: 'PropertyPtr', 23: 'Property',
  24: 'MethodSemantics', 25: 'MethodImpl', 26: 'ModuleRef', 27: 'TypeSpec',
  28: 'ImplMap', 29: 'FieldRVA', 30: 'ENCLog', 31: 'ENCMap', 32: 'Assembly',
  33: 'AssemblyProcessor', 34: 'AssemblyOS', 35: 'AssemblyRef', 36: 'AssemblyRefProcessor',
  37: 'AssemblyRefOS', 38: 'File', 39: 'ExportedType', 40: 'ManifestResource',
  41: 'NestedClass', 42: 'GenericParam', 43: 'MethodSpec', 44: 'GenericParamConstraint',
  48: 'Document', 49: 'MethodDebugInformation', 50: 'LocalScope', 51: 'LocalVariable',
  52: 'LocalConstant', 53: 'ImportScope', 54: 'StateMachineMethod', 55: 'CustomDebugInformation',
}

/** Inspect CLR/CLI metadata roots and table indexes from a PE image without loading managed code. */
export function inspectDotNetMetadata(bytes: Uint8Array): DotNetMetadataReport {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const report: DotNetMetadataReport = {
    isManaged: false, runtimeVersion: null, metadataVersion: null, clrFlags: null, metadataFlags: null,
    entryPointToken: null, streams: [], heapSizes: null, tableRowCounts: [], typeReferences: [], typeDefinitions: [], fieldDefinitions: [], methodDefinitions: [], assemblyIdentity: null, assemblyReferences: [], issues: [],
    limitations: [
      'Static CLR metadata inspection only. Method bodies, IL semantics, full type resolution, attributes, resources, strong-name validity, ReadyToRun/native code, and runtime behavior are not analyzed.',
      'Selected TypeRef, TypeDef, Field, MethodDef, Assembly, and AssemblyRef rows are decoded. Method signatures are parsed only for bounded common element types; method bodies, IL, custom attributes, resources, and other metadata tables are not decoded.'
    ],
  }
  const issue = (message: string) => { if (report.issues.length < 24) report.issues.push(message) }
  if (b.length < 64 || b[0] !== 0x4d || b[1] !== 0x5a) return report
  const pe = b.readUInt32LE(0x3c)
  if (pe > b.length - 24 || b.toString('binary', pe, pe + 4) !== 'PE\0\0') return report
  const sectionCount = b.readUInt16LE(pe + 6)
  const optionalSize = b.readUInt16LE(pe + 20)
  const optional = pe + 24
  if (optionalSize < 96 || optional > b.length - optionalSize) { issue('PE optional header is truncated.'); return report }
  const magic = b.readUInt16LE(optional)
  const is64 = magic === 0x20b
  if (!is64 && magic !== 0x10b) { issue('Unsupported PE optional-header format.'); return report }
  const directoryBase = optional + (is64 ? 112 : 96)
  const numberOffset = optional + (is64 ? 108 : 92)
  if (numberOffset + 4 > optional + optionalSize) { issue('PE data-directory count is unavailable.'); return report }
  if (b.readUInt32LE(numberOffset) <= 14 || directoryBase + 15 * 8 > optional + optionalSize) return report
  const clrRva = b.readUInt32LE(directoryBase + 14 * 8)
  const clrSize = b.readUInt32LE(directoryBase + 14 * 8 + 4)
  if (!clrRva && !clrSize) return report
  report.isManaged = true
  if (!clrRva || clrSize < 0x48) { issue('CLR data-directory entry is incomplete or smaller than the standard header.'); return report }
  const sectionTable = optional + optionalSize
  if (sectionCount > 4096 || sectionTable > b.length || sectionCount * 40 > b.length - sectionTable) {
    issue('PE section table is truncated or exceeds parser limits.')
    return report
  }
  const sizeOfHeaders = b.readUInt32LE(optional + 60)
  const sections = Array.from({ length: sectionCount }, (_, index) => {
    const at = sectionTable + index * 40
    return { va: b.readUInt32LE(at + 12), virtualSize: b.readUInt32LE(at + 8), rawSize: b.readUInt32LE(at + 16), raw: b.readUInt32LE(at + 20) }
  })
  const mapRva = (rva: number, size: number): number | null => {
    if (!Number.isSafeInteger(rva) || !Number.isSafeInteger(size) || rva < 0 || size < 0) return null
    if (rva < sizeOfHeaders && size <= sizeOfHeaders - rva && rva <= b.length && size <= b.length - rva) return rva
    const matches = sections.filter(section => {
      const span = Math.max(section.virtualSize, section.rawSize)
      return rva >= section.va && rva - section.va < span
    })
    if (matches.length !== 1) return null
    const section = matches[0]!
    const delta = rva - section.va
    if (delta > section.rawSize || size > section.rawSize - delta) return null
    const offset = section.raw + delta
    return offset <= b.length && size <= b.length - offset ? offset : null
  }
  const clr = mapRva(clrRva, Math.min(clrSize, 0x48))
  if (clr === null) { issue('CLR header RVA does not map unambiguously to available file data.'); return report }
  const cb = b.readUInt32LE(clr)
  if (cb < 0x48 || cb > clrSize || cb > b.length - clr) { issue('CLR header size is invalid or truncated.'); return report }
  const metadataRva = b.readUInt32LE(clr + 8)
  const metadataSize = b.readUInt32LE(clr + 12)
  const flags = b.readUInt32LE(clr + 16)
  report.runtimeVersion = b.readUInt16LE(clr + 4) + '.' + b.readUInt16LE(clr + 6)
  report.clrFlags = flags
  report.entryPointToken = b.readUInt32LE(clr + 20)
  if (!metadataRva || metadataSize < 20 || metadataSize > b.length) { issue('CLR metadata directory is absent or outside supported bounds.'); return report }
  const root = mapRva(metadataRva, metadataSize)
  if (root === null) { issue('CLR metadata RVA does not map unambiguously to available file data.'); return report }
  if (b.readUInt32LE(root) !== 0x424a5342) { issue('CLR metadata root signature is not BSJB.'); return report }
  const major = b.readUInt16LE(root + 4), minor = b.readUInt16LE(root + 6)
  const versionLength = b.readUInt32LE(root + 12)
  if (versionLength > 1024 || versionLength > metadataSize - 16) { issue('CLR metadata version string exceeds its bounded region.'); return report }
  const versionEnd = root + 16 + versionLength
  const versionBytes = b.subarray(root + 16, versionEnd)
  const nul = versionBytes.indexOf(0)
  report.metadataVersion = b.toString('utf8', root + 16, nul >= 0 ? root + 16 + nul : versionEnd).replace(/[\x00-\x1f]/g, '')
  let cursor = root + 16 + Math.ceil(versionLength / 4) * 4
  if (cursor > root + metadataSize - 4) { issue('CLR metadata stream header is truncated.'); return report }
  report.metadataFlags = b.readUInt16LE(cursor)
  const streamCount = b.readUInt16LE(cursor + 2)
  cursor += 4
  if (streamCount > 32) { issue('CLR metadata declares more than 32 streams.'); return report }
  for (let index = 0; index < streamCount; index++) {
    if (cursor + 9 > root + metadataSize) { issue('CLR metadata stream header is truncated.'); break }
    const offset = b.readUInt32LE(cursor), size = b.readUInt32LE(cursor + 4)
    const nameStart = cursor + 8
    const nameEnd = b.indexOf(0, nameStart)
    if (nameEnd < nameStart || nameEnd >= Math.min(nameStart + 32, root + metadataSize)) { issue('CLR metadata stream name is invalid or too long.'); break }
    const name = b.toString('ascii', nameStart, nameEnd)
    const headerSize = Math.ceil((nameEnd - nameStart + 1) / 4) * 4
    cursor = nameStart + headerSize
    if (offset > metadataSize || size > metadataSize - offset) { issue('CLR metadata stream ' + name + ' exceeds metadata-root bounds.'); continue }
    report.streams.push({ name, offset, size })
  }
  const tables = report.streams.find(stream => stream.name === '#~' || stream.name === '#-')
  if (!tables) { issue('CLR metadata has no #~ or #- tables stream.'); return report }
  if (tables.size < 24) { issue('CLR metadata tables stream is truncated.'); return report }
  const tableAt = root + tables.offset
  const heapFlags = b[tableAt + 6] ?? 0
  report.heapSizes = { strings: (heapFlags & 1) !== 0, guid: (heapFlags & 2) !== 0, blob: (heapFlags & 4) !== 0 }
  const valid = b.readBigUInt64LE(tableAt + 8)
  let rowCursor = tableAt + 24
  for (let index = 0; index < 64; index++) {
    if ((valid & (1n << BigInt(index))) === 0n) continue
    if (rowCursor + 4 > tableAt + tables.offset + tables.size) { issue('CLR metadata row-count array is truncated.'); break }
    const rows = b.readUInt32LE(rowCursor)
    rowCursor += 4
    report.tableRowCounts.push({ table: DOTNET_TABLE_NAMES[index] ?? 'Table' + index, index, rows })
  }
  if (rowCursor > tableAt + tables.offset + tables.size) issue('CLR metadata tables header exceeds its stream bounds.')

  // Decode a deliberately small, useful subset of ECMA-335 tables. Row sizes
  // for tables 0..6 are sufficient to locate TypeRef, TypeDef and MethodDef.
  // All indexes and heap reads remain bounded by their owning metadata streams.
  const counts = new Map(report.tableRowCounts.map(item => [item.index, item.rows]))
  const tableEnd = tableAt + tables.size
  const stringHeap = report.streams.find(stream => stream.name === '#Strings')
  const blobHeap = report.streams.find(stream => stream.name === '#Blob')
  const stringWidth = report.heapSizes.strings ? 4 : 2
  const guidWidth = report.heapSizes.guid ? 4 : 2
  const blobWidth = report.heapSizes.blob ? 4 : 2
  const tableWidth = (index: number) => (counts.get(index) ?? 0) < 0x10000 ? 2 : 4
  const codedWidth = (indexes: number[], tagBits: number) => Math.max(0, ...indexes.map(index => counts.get(index) ?? 0)) < (1 << (16 - tagBits)) ? 2 : 4
  const coded = (name: string) => {
    const definitions: Record<string, [number[], number]> = {
      ResolutionScope: [[0, 26, 35, 1], 2], TypeDefOrRef: [[2, 1, 27], 2],
      MemberRefParent: [[2, 1, 26, 6, 27], 3], HasConstant: [[4, 8, 23], 2],
      HasCustomAttribute: [[6, 4, 1, 2, 8, 9, 10, 0, 14, 23, 20, 17, 26, 27, 32, 35, 38, 39, 40, 41, 42, 44, 43], 5],
      CustomAttributeType: [[6, 10], 3], HasFieldMarshal: [[4, 8], 1],
      HasDeclSecurity: [[2, 6, 32], 2], HasSemantics: [[20, 23], 1],
      MethodDefOrRef: [[6, 10], 1], MemberForwarded: [[4, 6], 1],
    }
    const definition = definitions[name]
    if (!definition) return 4
    const [indexes, bits] = definition
    return codedWidth(indexes, bits)
  }
  const rowSizes = new Map<number, number>([
    [0, 2 + stringWidth + guidWidth * 3],
    [1, coded('ResolutionScope') + stringWidth * 2],
    [2, 4 + stringWidth * 2 + coded('TypeDefOrRef') + tableWidth(4) + tableWidth(6)],
    [3, tableWidth(4)],
    [4, 2 + stringWidth + blobWidth],
    [5, tableWidth(6)],
    [6, 8 + stringWidth + blobWidth + tableWidth(8)],
    [7, tableWidth(8)],
    [8, 4 + stringWidth],
    [9, tableWidth(2) + coded('TypeDefOrRef')],
    [10, coded('MemberRefParent') + stringWidth + blobWidth],
    [11, 2 + coded('HasConstant') + blobWidth],
    [12, coded('HasCustomAttribute') + coded('CustomAttributeType') + blobWidth],
    [13, coded('HasFieldMarshal') + blobWidth],
    [14, 2 + coded('HasDeclSecurity') + blobWidth],
    [15, 6 + tableWidth(2)],
    [16, 4 + tableWidth(4)],
    [17, blobWidth],
    [18, tableWidth(2) + tableWidth(20)],
    [19, tableWidth(20)],
    [20, 2 + stringWidth + coded('TypeDefOrRef')],
    [21, tableWidth(2) + tableWidth(23)],
    [22, tableWidth(23)],
    [23, 2 + stringWidth + blobWidth],
    [24, 2 + tableWidth(6) + coded('HasSemantics')],
    [25, tableWidth(2) + coded('MethodDefOrRef') * 2],
    [26, stringWidth],
    [27, blobWidth],
    [28, 2 + coded('MemberForwarded') + stringWidth + tableWidth(26)],
    [29, 4 + tableWidth(4)],
    [30, 8],
    [31, 4],
    [32, 16 + blobWidth + stringWidth * 2],
    [33, 4],
    [34, 12],
    [35, 12 + blobWidth * 2 + stringWidth * 2],
  ])
  const starts = new Map<number, number>()
  let dataCursor = rowCursor
  let rowLayoutValid = true
  for (let index = 0; index <= 35; index++) {
    starts.set(index, dataCursor)
    const rows = counts.get(index) ?? 0
    const rowSize = rowSizes.get(index) ?? 0
    if (rows > 0 && rowSize === 0) {
      issue('CLR metadata table ' + (DOTNET_TABLE_NAMES[index] ?? index) + ' has no supported row layout.')
      rowLayoutValid = false
      break
    }
    if (rows > 0 && rows > Math.floor((tableEnd - dataCursor) / rowSize)) {
      issue('CLR metadata table ' + (DOTNET_TABLE_NAMES[index] ?? index) + ' rows exceed the tables-stream bounds.')
      rowLayoutValid = false
      break
    }
    dataCursor += rows * rowSize
  }
  const readString = (heapIndex: number): string | null => {
    if (heapIndex === 0) return ''
    if (!stringHeap || heapIndex >= stringHeap.size) return null
    const start = root + stringHeap.offset + heapIndex
    const limit = Math.min(root + stringHeap.offset + stringHeap.size, start + 512)
    const end = b.indexOf(0, start)
    if (end < start || end >= limit) return null
    return b.toString('utf8', start, end).replace(/[\x00-\x1f]/g, '')
  }
  const readHeapIndex = (at: number, width: number): number | null => {
    if (at < rowCursor || at + width > tableEnd) return null
    return width === 4 ? b.readUInt32LE(at) : b.readUInt16LE(at)
  }
  const readCompressedUInt = (data: Buffer, offset: number): { value: number; next: number } | null => {
    if (offset >= data.length) return null
    const first = data[offset]!
    if ((first & 0x80) === 0) return { value: first, next: offset + 1 }
    if ((first & 0xc0) === 0x80 && offset + 2 <= data.length) {
      return { value: ((first & 0x3f) << 8) | data[offset + 1]!, next: offset + 2 }
    }
    if ((first & 0xe0) === 0xc0 && offset + 4 <= data.length) {
      return { value: ((first & 0x1f) * 0x1000000) + (data[offset + 1]! << 16) + (data[offset + 2]! << 8) + data[offset + 3]!, next: offset + 4 }
    }
    return null
  }
  const parseMethodSignature = (blobIndex: number) => {
    if (!blobHeap || blobIndex <= 0 || blobIndex >= blobHeap.size) return null
    const heapStart = root + blobHeap.offset
    const heapEnd = heapStart + blobHeap.size
    const lengthInfo = readCompressedUInt(b, heapStart + blobIndex)
    if (!lengthInfo || lengthInfo.value > 256 || lengthInfo.next + lengthInfo.value > heapEnd) return null
    const data = b.subarray(lengthInfo.next, lengthInfo.next + lengthInfo.value)
    if (data.length < 3) return null
    let cursor = 0
    const convention = data[cursor++]!
    const conventionNames: Record<number, string> = {
      0: 'default', 1: 'cdecl', 2: 'stdcall', 3: 'thiscall', 4: 'fastcall',
      5: 'vararg', 9: 'property', 11: 'unmanaged', 12: 'generic-instance',
    }
    let genericParameterCount = 0
    if ((convention & 0x10) !== 0) {
      const generic = readCompressedUInt(data, cursor)
      if (!generic) return null
      genericParameterCount = generic.value
      cursor = generic.next
    }
    const countInfo = readCompressedUInt(data, cursor)
    if (!countInfo || countInfo.value > 64) return null
    cursor = countInfo.next
    const parseType = (depth = 0): string | null => {
      if (depth > 8 || cursor >= data.length) return null
      let element = data[cursor++]!
      while (element === 0x1f || element === 0x20) {
        const modifier = readCompressedUInt(data, cursor)
        if (!modifier) return null
        cursor = modifier.next
        if (cursor >= data.length) return null
        element = data[cursor++]!
      }
      const types: Record<number, string> = {
        0x01: 'void', 0x02: 'bool', 0x03: 'char', 0x04: 'int8', 0x05: 'uint8',
        0x06: 'int16', 0x07: 'uint16', 0x08: 'int32', 0x09: 'uint32',
        0x0a: 'int64', 0x0b: 'uint64', 0x0c: 'float32', 0x0d: 'float64',
        0x0e: 'string', 0x16: 'typedref', 0x18: 'native-int', 0x19: 'native-uint',
        0x1c: 'object',
      }
      if (types[element]) return types[element]!
      if (element === 0x0f || element === 0x10 || element === 0x1d) {
        const nested = parseType(depth + 1)
        if (!nested) return null
        return nested + (element === 0x0f ? '*' : element === 0x10 ? '&' : '[]')
      }
      if (element === 0x14) {
        const nested = parseType(depth + 1)
        const rank = readCompressedUInt(data, cursor)
        if (!nested || !rank || rank.value > 16) return null
        cursor = rank.next
        const sizes = readCompressedUInt(data, cursor)
        if (!sizes || sizes.value > 16) return null
        cursor = sizes.next
        for (let index = 0; index < sizes.value; index++) {
          const size = readCompressedUInt(data, cursor)
          if (!size) return null
          cursor = size.next
        }
        const bounds = readCompressedUInt(data, cursor)
        if (!bounds || bounds.value > 16) return null
        cursor = bounds.next
        for (let index = 0; index < bounds.value; index++) {
          const bound = readCompressedUInt(data, cursor)
          if (!bound) return null
          cursor = bound.next
        }
        return nested + '[' + ','.repeat(Math.max(0, rank.value - 1)) + ']'
      }
      if (element === 0x15) {
        const kind = data[cursor++]
        if (kind !== 0x11 && kind !== 0x12) return null
        const token = readCompressedUInt(data, cursor)
        if (!token) return null
        cursor = token.next
        const argumentCount = readCompressedUInt(data, cursor)
        if (!argumentCount || argumentCount.value > 32) return null
        cursor = argumentCount.next
        const args: string[] = []
        for (let index = 0; index < argumentCount.value; index++) {
          const argument = parseType(depth + 1)
          if (!argument) return null
          args.push(argument)
        }
        return (kind === 0x11 ? 'valuetype' : 'class') + '(coded-token:0x' + token.value.toString(16) + ')<' + args.join(', ') + '>'
      }
      if (element === 0x1b) return 'function-pointer'
      if (element === 0x45) return parseType(depth + 1)
      if (element === 0x11 || element === 0x12) {
        const token = readCompressedUInt(data, cursor)
        if (!token) return null
        cursor = token.next
        return (element === 0x11 ? 'valuetype' : 'class') + '(coded-token:0x' + token.value.toString(16) + ')'
      }
      if (element === 0x13 || element === 0x1e) {
        const number = readCompressedUInt(data, cursor)
        if (!number) return null
        cursor = number.next
        return (element === 0x13 ? 'type-var-' : 'method-var-') + number.value
      }
      return 'element-0x' + element.toString(16)
    }
    const returnType = parseType()
    if (!returnType) return null
    const parameterTypes: string[] = []
    while (parameterTypes.length < countInfo.value && cursor < data.length) {
      if (data[cursor] === 0x41) { cursor++; continue } // sentinel in vararg signatures
      const type = parseType()
      if (!type) return null
      parameterTypes.push(type)
    }
    return {
      callingConvention: conventionNames[convention & 0x0f] ?? 'unknown-0x' + (convention & 0x0f).toString(16),
      genericParameterCount, parameterCount: countInfo.value, returnType, parameterTypes,
      complete: parameterTypes.length === countInfo.value && cursor === data.length,
    }
  }
  if (rowLayoutValid) {
    const refCount = Math.min(counts.get(1) ?? 0, 128)
    const refStart = starts.get(1) ?? rowCursor
    const refSize = rowSizes.get(1) ?? 0
    const scopeWidth = codedWidth([0, 26, 35, 1], 2)
    for (let index = 0; index < refCount; index++) {
      const at = refStart + index * refSize
      const nameAt = at + scopeWidth
      const nameIndex = readHeapIndex(nameAt, stringWidth)
      const namespaceIndex = readHeapIndex(nameAt + stringWidth, stringWidth)
      const name = nameIndex === null ? null : readString(nameIndex)
      const namespace = namespaceIndex === null ? null : readString(namespaceIndex)
      if (name === null || namespace === null) { issue('TypeRef row contains an invalid string-heap index.'); break }
      report.typeReferences.push({ name, namespace })
    }
    const typeCount = Math.min(counts.get(2) ?? 0, 128)
    const typeStart = starts.get(2) ?? rowCursor
    const typeSize = rowSizes.get(2) ?? 0
    const extendsWidth = codedWidth([2, 1, 27], 2)
    for (let index = 0; index < typeCount; index++) {
      const at = typeStart + index * typeSize
      const nameAt = at + 4
      const nameIndex = readHeapIndex(nameAt, stringWidth)
      const namespaceIndex = readHeapIndex(nameAt + stringWidth, stringWidth)
      const extendsToken = readHeapIndex(nameAt + stringWidth * 2, extendsWidth)
      const fieldList = readHeapIndex(nameAt + stringWidth * 2 + extendsWidth, tableWidth(4))
      const methodList = readHeapIndex(nameAt + stringWidth * 2 + extendsWidth + tableWidth(4), tableWidth(6))
      const name = nameIndex === null ? null : readString(nameIndex)
      const namespace = namespaceIndex === null ? null : readString(namespaceIndex)
      if (name === null || namespace === null || extendsToken === null || fieldList === null || methodList === null) {
        issue('TypeDef row contains an invalid heap or table index.')
        break
      }
      report.typeDefinitions.push({ token: 0x02000000 | (index + 1), name, namespace, flags: b.readUInt32LE(at), extendsToken, fieldList, methodList })
    }
    const fieldCount = Math.min(counts.get(4) ?? 0, 128)
    const fieldStart = starts.get(4) ?? rowCursor
    const fieldSize = rowSizes.get(4) ?? 0
    for (let index = 0; index < fieldCount; index++) {
      const at = fieldStart + index * fieldSize
      const nameIndex = readHeapIndex(at + 2, stringWidth)
      const signatureBlobIndex = readHeapIndex(at + 2 + stringWidth, blobWidth)
      const name = nameIndex === null ? null : readString(nameIndex)
      if (name === null || signatureBlobIndex === null) {
        issue('Field row contains an invalid heap index.')
        break
      }
      report.fieldDefinitions.push({ token: 0x04000000 | (index + 1), name, declaringType: null, flags: b.readUInt16LE(at), signatureBlobIndex })
    }
    if ((counts.get(3) ?? 0) === 0 && report.typeDefinitions.length > 0 && report.fieldDefinitions.length > 0) {
      const fieldRows = counts.get(4) ?? 0
      for (let typeIndex = 0; typeIndex < report.typeDefinitions.length; typeIndex++) {
        const current = report.typeDefinitions[typeIndex]!
        const first = current.fieldList
        const next = typeIndex + 1 < report.typeDefinitions.length
          ? report.typeDefinitions[typeIndex + 1]!.fieldList
          : fieldRows + 1
        if (first < 1 || first > fieldRows + 1 || next < first || next > fieldRows + 1) {
          issue('TypeDef FieldList indexes are invalid; declaring-type links were not assigned for this metadata table.')
          continue
        }
        const typeName = [current.namespace, current.name].filter(Boolean).join('.')
        for (let fieldIndex = first; fieldIndex < next; fieldIndex++) {
          const field = report.fieldDefinitions[fieldIndex - 1]
          if (field) field.declaringType = typeName
        }
      }
    } else if ((counts.get(3) ?? 0) > 0) {
      issue('FieldPtr indirection is present; declaring-type links for fields are omitted rather than guessed.')
    }
    if ((counts.get(4) ?? 0) > fieldCount) issue('CLR Field decoding reached the 128-item reporting limit.')
    const methodCount = Math.min(counts.get(6) ?? 0, 128)
    const methodStart = starts.get(6) ?? rowCursor
    const methodSize = rowSizes.get(6) ?? 0
    for (let index = 0; index < methodCount; index++) {
      const at = methodStart + index * methodSize
      const nameIndex = readHeapIndex(at + 8, stringWidth)
      const signatureBlobIndex = readHeapIndex(at + 8 + stringWidth, blobWidth)
      const name = nameIndex === null ? null : readString(nameIndex)
      if (name === null || signatureBlobIndex === null) {
        issue('MethodDef row contains an invalid heap index.')
        break
      }
      report.methodDefinitions.push({
        token: 0x06000000 | (index + 1), name, declaringType: null, rva: b.readUInt32LE(at), implementationFlags: b.readUInt16LE(at + 4),
        flags: b.readUInt16LE(at + 6), signatureBlobIndex,
        signature: parseMethodSignature(signatureBlobIndex),
      })
    }
    if ((counts.get(5) ?? 0) === 0 && report.typeDefinitions.length > 0 && report.methodDefinitions.length > 0) {
      const methodRows = counts.get(6) ?? 0
      for (let typeIndex = 0; typeIndex < report.typeDefinitions.length; typeIndex++) {
        const current = report.typeDefinitions[typeIndex]!
        const first = current.methodList
        const next = typeIndex + 1 < report.typeDefinitions.length
          ? report.typeDefinitions[typeIndex + 1]!.methodList
          : methodRows + 1
        if (first < 1 || first > methodRows + 1 || next < first || next > methodRows + 1) {
          issue('TypeDef MethodList indexes are invalid; declaring-type links were not assigned for this metadata table.')
          continue
        }
        const typeName = [current.namespace, current.name].filter(Boolean).join('.')
        for (let methodIndex = first; methodIndex < next; methodIndex++) {
          const method = report.methodDefinitions[methodIndex - 1]
          if (method) method.declaringType = typeName
        }
      }
    } else if ((counts.get(5) ?? 0) > 0) {
      issue('MethodPtr indirection is present; declaring-type links are omitted rather than guessed.')
    }
    if ((counts.get(1) ?? 0) > refCount || (counts.get(2) ?? 0) > typeCount || (counts.get(6) ?? 0) > methodCount) {
      issue('CLR metadata row decoding reached the 128-item per-table reporting limit.')
    }
    const readVersion = (at: number) => [0, 2, 4, 6].map(offset => b.readUInt16LE(at + offset)).join('.')
    const assemblyCount = counts.get(32) ?? 0
    if (assemblyCount > 0) {
      const at = starts.get(32) ?? tableEnd
      const nameIndex = readHeapIndex(at + 16 + blobWidth, stringWidth)
      const cultureIndex = nameIndex === null ? null : readHeapIndex(at + 16 + blobWidth + stringWidth, stringWidth)
      const publicKeyBlobIndex = readHeapIndex(at + 16, blobWidth)
      const name = nameIndex === null ? null : readString(nameIndex)
      const culture = cultureIndex === null ? null : readString(cultureIndex)
      if (name === null || culture === null || publicKeyBlobIndex === null) {
        issue('Assembly identity row contains an invalid heap index.')
      } else {
        report.assemblyIdentity = {
          name, version: readVersion(at + 4), culture, flags: b.readUInt32LE(at + 12),
          hashAlgorithm: b.readUInt32LE(at), publicKeyBlobIndex,
        }
      }
    }
    const assemblyRefCount = Math.min(counts.get(35) ?? 0, 128)
    const assemblyRefStart = starts.get(35) ?? tableEnd
    const assemblyRefSize = rowSizes.get(35) ?? 0
    for (let index = 0; index < assemblyRefCount; index++) {
      const at = assemblyRefStart + index * assemblyRefSize
      const publicKeyOrTokenBlobIndex = readHeapIndex(at + 12, blobWidth)
      const nameIndex = readHeapIndex(at + 12 + blobWidth, stringWidth)
      const cultureIndex = nameIndex === null ? null : readHeapIndex(at + 12 + blobWidth + stringWidth, stringWidth)
      const hashBlobIndex = cultureIndex === null ? null : readHeapIndex(at + 12 + blobWidth + stringWidth * 2, blobWidth)
      const name = nameIndex === null ? null : readString(nameIndex)
      const culture = cultureIndex === null ? null : readString(cultureIndex)
      if (name === null || culture === null || publicKeyOrTokenBlobIndex === null || hashBlobIndex === null) {
        issue('AssemblyRef row contains an invalid heap index.')
        break
      }
      report.assemblyReferences.push({
        name, version: readVersion(at), culture, flags: b.readUInt32LE(at + 8),
        publicKeyOrTokenBlobIndex, hashBlobIndex,
      })
    }
    if ((counts.get(35) ?? 0) > assemblyRefCount) issue('CLR AssemblyRef decoding reached the 128-item reporting limit.')
  }
  if (!blobHeap && (counts.get(6) ?? 0) > 0) issue('CLR metadata has MethodDef rows but no #Blob heap was identified.')
  return report
}
