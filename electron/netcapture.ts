import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const MAX_LINE = 16_384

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

function parseInterfaces(output: string): CaptureInterface[] {
  return output.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^\s*(\d+)\.\s+(.+?)\s*$/)
    return match ? [{ id: match[1]!, name: match[2]! }] : []
  })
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
  try {
    const { stdout } = await execFileAsync('tshark', [
      '-r', filePath, '-n', '-T', 'fields',
      '-E', 'separator=|', '-E', 'quote=n', '-E', 'occurrence=f',
      '-e', 'frame.time',
      '-e', 'ip.src', '-e', 'ipv6.src', '-e', 'ip.dst', '-e', 'ipv6.dst',
      '-e', 'tcp.srcport', '-e', 'udp.srcport', '-e', 'tcp.dstport', '-e', 'udp.dstport',
      '-e', '_ws.col.Protocol', '-e', 'frame.len',
      ...(includeDnsNames ? ['-e', 'dns.qry.name', '-e', 'dns.a', '-e', 'dns.aaaa'] : []),
      '-c', '500',
    ], { timeout: 30_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 })
    return stdout.split(/\r?\n/).filter(Boolean).flatMap(line => {
      if (line.length > MAX_LINE) return []
      const fields = line.split('|')
      if (fields.length < 11) return []
      return [{
        time: fields[0] || '',
        source: fields[1] || fields[2] || '',
        destination: fields[3] || fields[4] || '',
        sourcePort: fields[5] || fields[6] || '',
        destinationPort: fields[7] || fields[8] || '',
        protocol: fields[9] || 'Unknown',
        length: fields[10] || '',
        ...(includeDnsNames && fields[11] ? { dnsQueryName: fields[11] } : {}),
        ...(includeDnsNames && (fields[12] || fields[13]) ? { dnsAnswerIp: fields[12] || fields[13] } : {}),
      }]
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/ENOENT|not found|cannot find/i.test(message)) throw new Error('TShark was not found. Install Wireshark with TShark, then restart Wicked AI.')
    throw new Error(`Could not read capture file: ${message}`)
  }
}

export function isCaptureRunning(): boolean {
  return child !== null
}

export function startMetadataCapture(interfaceId: string, onPacket: (packet: CapturedPacket) => void, onExit: (message: string) => void, includeDnsNames = false): void {
  if (child) throw new Error('A packet capture is already running.')
  if (!/^\d+$/.test(interfaceId)) throw new Error('Choose a valid interface from the detected list.')
  const args = [
    '-i', interfaceId, '-l', '-n', '-T', 'fields',
    '-E', 'separator=|', '-E', 'quote=n', '-E', 'occurrence=f',
    '-e', 'frame.time',
    '-e', 'ip.src', '-e', 'ipv6.src', '-e', 'ip.dst', '-e', 'ipv6.dst',
    '-e', 'tcp.srcport', '-e', 'udp.srcport', '-e', 'tcp.dstport', '-e', 'udp.dstport',
    '-e', '_ws.col.Protocol', '-e', 'frame.len',
    ...(includeDnsNames ? ['-e', 'dns.qry.name', '-e', 'dns.a', '-e', 'dns.aaaa'] : []),
  ]
  const proc = spawn('tshark', args, { windowsHide: true, stdio: 'pipe' })
  child = proc
  buffer = ''

  proc.stdout.setEncoding('utf8')
  proc.stdout.on('data', (chunk: string) => {
    buffer += chunk
    let newline = buffer.indexOf('\n')
    while (newline >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '')
      buffer = buffer.slice(newline + 1)
      if (line.length <= MAX_LINE) {
        const fields = line.split('|')
        if (fields.length >= 11) {
          const source = fields[1] || fields[2] || ''
          const destination = fields[3] || fields[4] || ''
          const packet: CapturedPacket = {
            time: fields[0] || '',
            source,
            destination,
            sourcePort: fields[5] || fields[6] || '',
            destinationPort: fields[7] || fields[8] || '',
            protocol: fields[9] || 'Unknown',
            length: fields[10] || '',
            ...(includeDnsNames && fields[11] ? { dnsQueryName: fields[11] } : {}),
            ...(includeDnsNames && (fields[12] || fields[13]) ? { dnsAnswerIp: fields[12] || fields[13] } : {}),
          }
          onPacket(packet)
        }
      }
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
    onExit(message)
  }
  proc.stderr.on('data', (chunk: string) => { stderr = (stderr + chunk).slice(-2_000) })
  proc.once('error', error => finish(error.message))
  proc.once('close', code => finish(code === 0 ? 'Capture stopped.' : (stderr.trim() || `TShark exited with code ${code ?? 'unknown'}.`)))
}

export function stopMetadataCapture(): void {
  const current = child
  child = null
  if (!current || current.killed) return
  current.kill()
}
