import { execFile } from 'node:child_process'
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { userPath, writeFileAtomic } from './paths'

/**
 * System manager + privacy tools + AI infra helpers.
 * Vault/notes are encrypted with a user password (scrypt + AES-256-GCM);
 * secrets are only returned after explicit unlock in the UI.
 */

function run(command: string, args: string[], timeout = 30_000): Promise<string> {
  return new Promise(resolve => {
    execFile(command, args, { timeout, maxBuffer: 2_000_000, shell: process.platform === 'win32' },
      (error, stdout, stderr) => resolve(`${stdout}${stderr}`.trim() || error?.message || ''))
  })
}

export async function startupItems(): Promise<string> {
  if (process.platform === 'win32') {
    return run('powershell', ['-NoProfile', '-Command',
      'Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location | Format-List'])
  }
  const dirs = [path.join(os.homedir(), '.config', 'autostart')]
  const rows: string[] = []
  for (const dir of dirs) {
    if (fs.existsSync(dir)) rows.push(...fs.readdirSync(dir).map(f => path.join(dir, f)))
  }
  return rows.join('\n') || '(no autostart entries found)'
}

export async function scheduledTasksOs(): Promise<string> {
  if (process.platform === 'win32') return run('schtasks', ['/query', '/fo', 'LIST'])
  return run('crontab', ['-l'])
}

export async function diskCleanupScan(workspace: string): Promise<string> {
  const targets = ['node_modules', 'dist', 'build', '.next', 'target', '__pycache__', '.cache', 'tmp', 'temp']
  const rows: string[] = []
  const sizeOf = (dir: string): number => {
    let total = 0
    try {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) total += sizeOf(full)
        else total += fs.statSync(full).size
      }
    } catch { /* unreadable */ }
    return total
  }
  for (const target of targets) {
    const full = path.join(workspace, target)
    if (fs.existsSync(full)) {
      rows.push(`${target}: ${(sizeOf(full) / 1e6).toFixed(1)} MB (safe to delete/regenerate)`)
    }
  }
  const tmp = os.tmpdir()
  rows.push(`System temp (${tmp}): review before deleting`)
  return rows.join('\n') || 'Nothing obvious to clean in this workspace.'
}

export function duplicateFiles(workspace: string): string {
  const byHash = new Map<string, string[]>()
  const walk = (dir: string, depth: number) => {
    if (depth > 6) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.isFile()) {
        try {
          const stat = fs.statSync(full)
          if (stat.size === 0 || stat.size > 50_000_000) continue
          const hash = createHash('sha256').update(fs.readFileSync(full)).digest('hex')
          const list = byHash.get(hash) ?? []
          list.push(`${path.relative(workspace, full)} (${(stat.size / 1024).toFixed(1)} KB)`)
          byHash.set(hash, list)
        } catch { /* unreadable */ }
      }
    }
  }
  walk(workspace, 0)
  const groups = [...byHash.values()].filter(list => list.length > 1)
  return groups.length
    ? groups.slice(0, 50).map(list => list.join('\n  = ')).join('\n\n')
    : 'No duplicate files found.'
}

export async function driversAndNetwork(): Promise<string> {
  const parts: string[] = []
  parts.push(`OS: ${os.type()} ${os.release()} (${os.arch()})`)
  parts.push(`CPU: ${os.cpus()[0]?.model ?? '?'} x${os.cpus().length}`)
  parts.push(`RAM: ${(os.totalmem() / 1e9).toFixed(1)} GB total, ${(os.freemem() / 1e9).toFixed(1)} GB free`)
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (!addr.internal) parts.push(`Net ${name}: ${addr.address} (${addr.family}) MAC ${addr.mac}`)
    }
  }
  if (process.platform === 'win32') {
    parts.push(await run('powershell', ['-NoProfile', '-Command',
      'Get-CimInstance Win32_PnPSignedDriver | Where-Object {$_.DeviceName -match "Display|Network"} | Select-Object DeviceName,DriverVersion | Format-List']))
    parts.push(`WiFi (own network):\n${await run('netsh', ['wlan', 'show', 'networks', 'mode=bssid'])}`)
    parts.push(`Bluetooth devices:\n${await run('powershell', ['-NoProfile', '-Command',
      'Get-PnpDevice -Class Bluetooth | Select-Object FriendlyName,Status | Format-List'])}`)
  }
  return parts.join('\n').slice(0, 12000)
}

// ── encrypted vault (passwords + TOTP + notes) ──────────────────────────────

interface VaultData {
  passwords: { id: string; site: string; username: string; password: string; notes: string }[]
  totp: { id: string; label: string; secret: string }[]
  notes: { id: string; title: string; body: string }[]
}

function vaultFile() { return userPath('vault.enc.json') }

function deriveKey(password: string, salt: Buffer): Buffer {
  return scryptSync(password, salt, 32)
}

export function vaultExists(): boolean {
  return fs.existsSync(vaultFile())
}

export function vaultUnlock(password: string): VaultData {
  if (!vaultExists()) return { passwords: [], totp: [], notes: [] }
  const stored = JSON.parse(fs.readFileSync(vaultFile(), 'utf8')) as {
    salt: string; iv: string; tag: string; data: string
  }
  const key = deriveKey(password, Buffer.from(stored.salt, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(stored.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(stored.tag, 'base64'))
  const plain = Buffer.concat([
    decipher.update(Buffer.from(stored.data, 'base64')),
    decipher.final(),
  ]).toString('utf8')
  return JSON.parse(plain) as VaultData
}

export function vaultSave(password: string, data: VaultData): boolean {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = deriveKey(password, salt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(data), 'utf8'),
    cipher.final(),
  ])
  writeFileAtomic(vaultFile(), JSON.stringify({
    salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), data: encrypted.toString('base64'),
  }))
  return true
}

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of clean) {
    value = (value << 5) | alphabet.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export function totpCode(secret: string): { code: string; secondsLeft: number } {
  const counter = Math.floor(Date.now() / 30_000)
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const hash = createHmac('sha1', base32Decode(secret)).update(buffer).digest()
  const offset = (hash[hash.length - 1] ?? 0) & 0x0f
  const binary = ((hash[offset] ?? 0) & 0x7f) << 24
    | ((hash[offset + 1] ?? 0) & 0xff) << 16
    | ((hash[offset + 2] ?? 0) & 0xff) << 8
    | ((hash[offset + 3] ?? 0) & 0xff)
  return {
    code: String(binary % 1_000_000).padStart(6, '0'),
    secondsLeft: 30 - Math.floor((Date.now() / 1000) % 30),
  }
}

export function scrubMetadata(file: string): string {
  const buf = fs.readFileSync(file)
  const ext = path.extname(file).toLowerCase()
  let cleaned: Buffer | null = null
  if (ext === '.jpg' || ext === '.jpeg') {
    // Drop APP1 (EXIF) segments.
    const parts: Buffer[] = [buf.subarray(0, 2)]
    let offset = 2
    while (offset + 4 <= buf.length) {
      if (buf[offset] !== 0xff) break
      const marker = buf[offset + 1] ?? 0
      if (marker === 0xda) { parts.push(buf.subarray(offset)); offset = buf.length; break }
      const length = buf.readUInt16BE(offset + 2)
      if (marker !== 0xe1) parts.push(buf.subarray(offset, offset + 2 + length))
      offset += 2 + length
    }
    cleaned = Buffer.concat(parts)
  } else if (ext === '.png') {
    const parts: Buffer[] = [buf.subarray(0, 8)]
    let offset = 8
    while (offset + 12 <= buf.length) {
      const length = buf.readUInt32BE(offset)
      const type = buf.subarray(offset + 4, offset + 8).toString()
      if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) {
        parts.push(buf.subarray(offset, offset + 12 + length))
      }
      offset += 12 + length
    }
    cleaned = Buffer.concat(parts)
  }
  if (!cleaned) return 'Only JPEG/PNG metadata scrubbing is built in. Use exiftool preset for other formats.'
  const out = file.replace(/(\.[^.]+)$/, '.clean$1')
  fs.writeFileSync(out, cleaned)
  return `Wrote ${out} (${buf.length} → ${cleaned.length} bytes, EXIF/text chunks removed).`
}

export function phishingCheck(rawEmail: string): string {
  const lines: string[] = []
  const from = rawEmail.match(/^From:\s*(.+)$/im)?.[1] ?? ''
  const replyTo = rawEmail.match(/^Reply-To:\s*(.+)$/im)?.[1] ?? ''
  const auth = rawEmail.match(/^Authentication-Results:\s*(.+)$/im)?.[1] ?? ''
  lines.push(`From: ${from || '(missing)'}`)
  if (replyTo && from && !replyTo.includes(from.match(/@([\w.-]+)/)?.[1] ?? ' ')) {
    lines.push(`WARNING: Reply-To (${replyTo}) domain differs from From.`)
  }
  lines.push(`Authentication-Results: ${auth || '(missing — SPF/DKIM/DMARC unverified)'}`)
  if (/spf=fail|dkim=fail|dmarc=fail/i.test(auth)) lines.push('WARNING: authentication failures present.')
  const urls = [...new Set(rawEmail.match(/https?:\/\/[^\s"'<>]+/gi) ?? [])]
  for (const url of urls.slice(0, 20)) {
    try {
      const host = new URL(url).hostname
      if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) lines.push(`WARNING: link to raw IP ${url}`)
      if (/xn--/.test(host)) lines.push(`WARNING: punycode domain ${host} (possible lookalike)`)
      if (/(paypa1|micros0ft|g00gle|amaz0n|app1e)/i.test(host)) lines.push(`WARNING: lookalike brand domain ${host}`)
    } catch { /* ignore */ }
  }
  lines.push(`Links found: ${urls.length}`)
  lines.push('Verdict: ' + (lines.some(l => l.startsWith('WARNING'))
    ? 'suspicious — do not click; verify sender through another channel.'
    : 'no obvious red flags in headers/links; still verify unexpected requests.'))
  return lines.join('\n')
}

export function stegoCheck(file: string): string {
  const buf = fs.readFileSync(file)
  const ext = path.extname(file).toLowerCase()
  const notes: string[] = [`${file}: ${buf.length} bytes`]
  if (ext === '.png') {
    const iend = buf.lastIndexOf('IEND')
    if (iend >= 0 && buf.length > iend + 8) {
      notes.push(`WARNING: ${buf.length - (iend + 8)} bytes appended after PNG IEND chunk (possible hidden data).`)
    } else notes.push('No data after PNG IEND.')
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    const eoi = buf.lastIndexOf(Buffer.from([0xff, 0xd9]))
    if (eoi >= 0 && buf.length > eoi + 2) {
      notes.push(`WARNING: ${buf.length - (eoi + 2)} bytes after JPEG end-of-image.`)
    } else notes.push('No data after JPEG EOI.')
  }
  const text = buf.toString('latin1')
  if (/PK\x03\x04/.test(text.slice(100))) notes.push('Embedded ZIP signature found inside file.')
  if (/Rar!/.test(text.slice(100))) notes.push('Embedded RAR signature found inside file.')
  return notes.join('\n')
}

export function shredFile(file: string): string {
  const stat = fs.statSync(file)
  const fd = fs.openSync(file, 'r+')
  for (let pass = 0; pass < 3; pass++) {
    fs.writeSync(fd, randomBytes(Math.min(stat.size, 1_000_000)), 0, Math.min(stat.size, 1_000_000), 0)
    fs.fsyncSync(fd)
  }
  fs.closeSync(fd)
  fs.unlinkSync(file)
  return `Shredded ${file} (3 random overwrite passes + delete). Note: SSD wear-leveling means forensic recovery cannot be fully ruled out; full-disk encryption is the real protection.`
}

export function forensicTimeline(workspace: string): string {
  const rows: { at: number; line: string }[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 4) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      const full = path.join(dir, entry.name)
      try {
        const stat = fs.statSync(full)
        rows.push({
          at: stat.mtimeMs,
          line: `${new Date(stat.mtimeMs).toISOString()} modified ${path.relative(workspace, full)} (${stat.size}B)`,
        })
        if (entry.isDirectory()) walk(full, depth + 1)
      } catch { /* unreadable */ }
    }
  }
  walk(workspace, 0)
  return rows.sort((a, b) => b.at - a.at).slice(0, 200).map(r => r.line).join('\n')
}

export const SYSTEM_PRESETS = [
  { id: 's3', name: 'S3 browser', note: 'AWS S3 connector preset in Toolbox; list buckets/objects with your keys.', docs: 'https://docs.aws.amazon.com/AmazonS3/latest/API' },
  { id: 'ftp', name: 'FTP/SFTP client', note: 'SSH tab (Editor) covers SFTP via system ssh/scp; FTP via curl presets.', docs: 'https://curl.se/docs' },
  { id: 'cloud-cost', name: 'Multi-cloud cost', note: 'AWS/Azure/GCP connector presets; cost explorer APIs with your keys.', docs: 'https://docs.aws.amazon.com/cost-management' },
  { id: 'autopsy', name: 'Autopsy forensics', note: 'Free digital forensics platform; analyze disk images from your own machines.', docs: 'https://www.autopsy.com' },
  { id: 'chroma', name: 'Chroma vector DB', note: 'pip install chromadb; local RAG store.', docs: 'https://docs.trychroma.com' },
  { id: 'qdrant', name: 'Qdrant', note: 'Docker or cloud; vector search API.', docs: 'https://qdrant.tech/documentation' },
  { id: 'pinecone', name: 'Pinecone', note: 'Managed vectors; API key required.', docs: 'https://docs.pinecone.io' },
  { id: 'weaviate', name: 'Weaviate', note: 'Docker/cloud vector DB with hybrid search.', docs: 'https://weaviate.io/developers/weaviate' },
  { id: 'pgvector', name: 'pgvector', note: 'Postgres extension; use Data tab Postgres connection.', docs: 'https://github.com/pgvector/pgvector' },
  { id: 'hardhat', name: 'Hardhat / Foundry', note: 'Solidity dev + testnet deploy helpers via agent.', docs: 'https://hardhat.org/docs' },
  { id: 'arduino', name: 'Arduino / ESP32', note: 'arduino-cli compile/upload presets via agent.', docs: 'https://arduino.github.io/arduino-cli' },
  { id: 'raspberry-pi', name: 'Raspberry Pi manager', note: 'SSH tab for Pi management; gpio via python presets.', docs: 'https://www.raspberrypi.com/documentation' },
  { id: 'sklearn', name: 'scikit-learn training', note: 'pip install scikit-learn pandas; notebook integration in Studio.', docs: 'https://scikit-learn.org/stable' },
]

export function newId(): string { return randomUUID() }
