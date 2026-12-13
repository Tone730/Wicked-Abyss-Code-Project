import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MAX_LINE = 16_384
const MAX_CAPTURE_PACKETS = 500
const MAX_CAPTURE_OUTPUT = 16 * 1024 * 1024

export interface CaptureInterface { id: string; name: string }
export interface CapturedPacket {
  time: string
  source: string
  destination: string
  protocol: string
  sourcePort: string
  destinationPort: string
  length: string
  dnsQueryName?: string
  dnsAnswerIp?: string
}

let child: ChildProcessWithoutNullStreams | null = null
let buffer = ''
let stopRequested = false
let captureImportInProgress = false

export function isValidCaptureInterfaceId(value: string): boolean {
  return /^\d{1,6}$/.test(value)
}

export function parseInterfaces(output: string): CaptureInterface[] {
  return output.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^\s*(\d+)\.\s+(.+?)\s*$/)
    return match && isValidCaptureInterfaceId(match[1]!) ? [{ id: match[1]!, name: match[2]! }] : []
  })
}

// TShark's /t separator avoids ambiguity with the pipe character in decoded
// text fields. Packet payload is never requested by this field-only parser.
export function parseCaptureOutput(output: string, includeDnsNames: boolean): CapturedPacket[] {
  return output.split(/\r?\n/).flatMap(line => {
    const packet = parsePacketLine(line, includeDnsNames)
    return packet ? [packet] : []
  })
}

export function parsePacketLine(line: string, includeDnsNames: boolean): CapturedPacket | null {
  if (!line || line.length > MAX_LINE) return null
  const fields = line.split('\t')
  if (fields.length < 11) return null
  const source = fields[1] || fields[2] || ''
  const destination = fields[3] || fields[4] || ''
  const sourcePort = fields[5] || fields[6] || ''
  const destinationPort = fields[7] || fields[8] || ''
  const rawLength = fields[10] || ''
  // Reject malformed numeric frame lengths instead of polluting byte totals.
  const length = /^\d{1,8}$/.test(rawLength) ? rawLength : ''
  return {
    time: fields[0] || '',
    source,
    destination,
    sourcePort,
    destinationPort,
    protocol: fields[9] || 'Unknown',
    length,
    ...(includeDnsNames && fields[11] ? { dnsQueryName: fields[11] } : {}),
    ...(includeDnsNames && (fields[12] || fields[13]) ? { dnsAnswerIp: fields[12] || fields[13] } : {}),
  }
}

function packetFieldArgs(includeDnsNames: boolean): string[] {
  return [
    '-T', 'fields',
    '-E', 'separator=/t', '-E', 'quote=n', '-E', 'occurrence=f',
    '-e', 'frame.time',
    '-e', 'ip.src', '-e', 'ipv6.src', '-e', 'ip.dst', '-e', 'ipv6.dst',
    '-e', 'tcp.srcport', '-e', 'udp.srcport', '-e', 'tcp.dstport', '-e', 'udp.dstport',
    '-e', '_ws.col.Protocol', '-e', 'frame.len',
    ...(includeDnsNames ? ['-e', 'dns.qry.name', '-e', 'dns.a', '-e', 'dns.aaaa'] : []),
  ]
}

export interface CaptureFileProvenance {
  sha256: string
  sizeBytes: number
  modifiedAt: string
}

/** Hash a saved capture incrementally without loading the evidence file into memory. */
export async function hashCaptureFile(filePath: string): Promise<CaptureFileProvenance> {
  const handle = await fs.promises.open(filePath, 'r').catch(() => null)
  if (!handle) throw new Error('Capture file could not be opened for provenance hashing.')
  try {
    const before = await handle.stat()
    if (!before.isFile()) throw new Error('Capture provenance requires a regular file.')
    const hash = createHash('sha256')
    const chunk = Buffer.allocUnsafe(1024 * 1024)
    let position = 0
    while (position < before.size) {
      const read = await handle.read(chunk, 0, Math.min(chunk.length, before.size - position), position)
      if (!read.bytesRead) throw new Error('Capture file changed or ended unexpectedly while hashing.')
      hash.update(chunk.subarray(0, read.bytesRead))
      position += read.bytesRead
    }
    const after = await handle.stat()
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) {
      throw new Error('Capture file changed while its provenance hash was being calculated.')
    }
    return {
      sha256: hash.digest('hex'),
      sizeBytes: after.size,
      modifiedAt: after.mtime.toISOString(),
    }
  } finally {
    await handle.close()
  }
}

export async function listCaptureInterfaces(): Promise<CaptureInterface[]> {
  try {
    const { stdout } = await execFileAsync('tshark', ['-D'], { timeout: 8_000, windowsHide: true, maxBuffer: 256 * 1024 })
    return parseInterfaces(stdout)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/ENOENT|not found|cannot find/i.test(message)) throw new Error('TShark was not found. Install Wireshark with TShark, then restart Wicked AI.')
    throw new Error(`Could not list capture interfaces: ${message}`)
  }
}

export async function readCaptureFile(filePath: string, includeDnsNames = false): Promise<CapturedPacket[]> {
  const extension = filePath.toLowerCase().split('.').pop()
  if (extension !== 'pcap' && extension !== 'pcapng') throw new Error('Choose a .pcap or .pcapng capture file.')
  if (child) throw new Error('Stop live capture before importing a saved capture.')
  if (captureImportInProgress) throw new Error('A saved capture is already being imported.')
  captureImportInProgress = true
  try {
    try {
      const { stdout } = await execFileAsync('tshark', [
        '-r', filePath, '-n', ...packetFieldArgs(includeDnsNames),
        '-c', String(MAX_CAPTURE_PACKETS),
      ], { timeout: 30_000, windowsHide: true, maxBuffer: MAX_CAPTURE_OUTPUT, encoding: 'utf8' })
      return parseCaptureOutput(stdout, includeDnsNames)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (/ENOENT|not found|cannot find/i.test(message)) throw new Error('TShark was not found. Install Wireshark with TShark, then restart Wicked AI.')
      if (/maxBuffer/i.test(message)) throw new Error('The decoded capture exceeded the safe output limit. Try a smaller PCAP/PCAPNG file.')
      if (/timed out|ETIMEDOUT/i.test(message)) throw new Error('Reading this capture took too long. Try a smaller PCAP/PCAPNG file.')
      throw new Error(`Could not read capture file: ${message}`)
    }
  } finally {
    captureImportInProgress = false
  }
}

export function captureExitMessage(code: number | null, stderr: string, stopRequested: boolean): string {
  if (stopRequested || code === 0) return 'Capture stopped.'
  const detail = stderr.trim()
  if (/permission denied|access is denied|not have permission|insufficient privileges|npcap.*(not running|not installed)|\bnpf\b.*(?:not running|is not running|isn't running|not found)/i.test(detail)) {
    return 'TShark could not access this capture interface. Check that Wireshark and Npcap are installed correctly and that your account has permission to capture on this interface.'
  }
  return detail || `TShark exited with code ${code ?? 'unknown'}.`
}

export function isCaptureRunning(): boolean {
  return child !== null
}

export function startMetadataCapture(interfaceId: string, onPacket: (packet: CapturedPacket) => void, onExit: (message: string) => void, includeDnsNames = false): void {
  if (child) throw new Error('A packet capture is already running.')
  if (captureImportInProgress) throw new Error('Wait for the saved capture import to finish before starting live capture.')
  if (!isValidCaptureInterfaceId(interfaceId)) throw new Error('Choose a valid interface from the detected list.')
  const args = [
    '-i', interfaceId, '-l', '-n', ...packetFieldArgs(includeDnsNames),
  ]
  const proc = spawn('tshark', args, { windowsHide: true, stdio: 'pipe' })
  child = proc
  buffer = ''
  stopRequested = false

  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk: string) => {
    buffer += chunk
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '')
      buffer = buffer.slice(newline + 1)
      const packet = parsePacketLine(line, includeDnsNames)
      if (packet) onPacket(packet)
      newline = buffer.indexOf('\n')
    }
    if (buffer.length > MAX_LINE) buffer = ''
  })
  proc.stderr.setEncoding('utf8')
  let stderr = ''
  let exited = false
  const finish = (message: string) => {
    if (exited) return
    exited = true
    if (child === proc) child = null
    stopRequested = false
    onExit(message)
  }
  proc.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2_000) })
  proc.once('error', error => finish(error.message))
  proc.once('close', code => {
    // TShark can exit with a final record that has no trailing newline. Flush
    // it only while this process still owns the shared capture buffer; an
    // earlier spawn error may already have allowed another capture to start.
    if (child === proc) {
      if (buffer.length > 0 && buffer.length <= MAX_LINE) {
        const packet = parsePacketLine(buffer.replace(/\r$/, ''), includeDnsNames)
        if (packet) onPacket(packet)
      }
      buffer = ''
    }
    finish(captureExitMessage(code, stderr, stopRequested))
  })
}

export function stopMetadataCapture(): void {
  const current = child
  if (!current || current.killed) return
  // Keep the process marked active until its close event arrives. This prevents
  // a second capture from starting while TShark is still shutting down.
  stopRequested = true
  current.kill()
}
