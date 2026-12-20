import { execFile } from 'node:child_process'
import { requireLabEnabled } from './binary'

/** External analysis-tool presets: detect installed, launch, capture output. */
export interface LabToolPreset {
  id: string; name: string; probe: string; launch: string; install: string; note: string
}

export const LAB_TOOLS: LabToolPreset[] = [
  { id: 'ghidra', name: 'Ghidra', probe: 'analyzeHeadless', launch: 'analyzeHeadless <proj> <name> -import <file>', install: 'https://ghidra-sre.org (JDK 21)', note: 'NSA RE suite, headless + decompiler.' },
  { id: 'rizin', name: 'Rizin / radare2', probe: 'rizin', launch: 'rizin <file>', install: 'https://rizin.re', note: 'CLI RE framework.' },
  { id: 'cutter', name: 'Cutter', probe: 'cutter', launch: 'cutter <file>', install: 'https://cutter.re', note: 'Rizin GUI.' },
  { id: 'binary-ninja', name: 'Binary Ninja', probe: 'binaryninja', launch: 'binaryninja <file>', install: 'https://binary.ninja (free tier)', note: 'Decompiler, free limited tier.' },
  { id: 'ida-free', name: 'IDA Free', probe: 'ida64', launch: 'ida64 <file>', install: 'https://hex-rays.com/ida-free', note: 'IDA free edition.' },
  { id: 'jadx', name: 'jadx', probe: 'jadx', launch: 'jadx -d out <apk>', install: 'https://github.com/skylot/jadx/releases', note: 'Android decompiler.' },
  { id: 'apktool', name: 'apktool', probe: 'apktool', launch: 'apktool d <apk>', install: 'https://apktool.org', note: 'APK decode/rebuild.' },
  { id: 'ilspy', name: 'ILSpy / dnSpyEx', probe: 'ilspycmd', launch: 'ilspycmd <dll>', install: 'dotnet tool install -g ilspycmd', note: '.NET decompiler.' },
  { id: 'binwalk', name: 'binwalk', probe: 'binwalk', launch: 'binwalk -e <file>', install: 'pip install binwalk', note: 'Firmware analysis.' },
  { id: 'yara', name: 'YARA', probe: 'yara', launch: 'yara rules.yar <file>', install: 'https://github.com/VirusTotal/yara/releases', note: 'Pattern matching/classification.' },
  { id: 'capa', name: 'capa', probe: 'capa', launch: 'capa <file>', install: 'https://github.com/mandiant/capa/releases', note: 'Capability detection, ATT&CK mapped.' },
  { id: 'volatility', name: 'Volatility 3', probe: 'vol', launch: 'vol -f <image> windows.pslist', install: 'pip install volatility3', note: 'Memory forensics.' },
  { id: 'tshark', name: 'tshark', probe: 'tshark', launch: 'tshark -r <pcap>', install: 'https://www.wireshark.org', note: 'Packet analysis CLI.' },
  { id: 'frida', name: 'Frida', probe: 'frida', launch: 'frida -U -f <app>', install: 'pip install frida-tools', note: 'Dynamic instrumentation (own apps/lab).' },
  { id: 'objdump', name: 'binutils', probe: 'objdump', launch: 'objdump -d <file>', install: 'MSYS2 / apt install binutils', note: 'objdump/readelf/nm/strings.' },
  { id: 'die', name: 'Detect It Easy', probe: 'diec', launch: 'diec <file>', install: 'https://github.com/horsicq/Detect-It-Easy', note: 'Packer/compiler ID.' },
  { id: 'testssl', name: 'testssl.sh', probe: 'testssl.sh', launch: 'testssl.sh <own-site>', install: 'https://testssl.sh', note: 'TLS audit.' },
]

export function probeLabTools(): Promise<{ id: string; installed: boolean; version: string }[]> {
  return Promise.all(LAB_TOOLS.map(tool => new Promise<{ id: string; installed: boolean; version: string }>(resolve => {
    execFile(tool.probe, ['--version'], { timeout: 8_000, shell: process.platform === 'win32' }, (error, stdout, stderr) => {
      const out = `${stdout}${stderr}`.trim().split('\n')[0] ?? ''
      resolve({ id: tool.id, installed: !error || out.length > 0, version: out.slice(0, 120) })
    })
  })))
}

export function runLabPreset(command: string, args: string[]): Promise<string> {
  requireLabEnabled()
  return new Promise(resolve => {
    execFile(command, args, { timeout: 180_000, maxBuffer: 4_000_000 }, (error, stdout, stderr) => {
      resolve(`${stdout}${stderr ? `\n[stderr]\n${stderr}` : ''}${error && !stdout ? `\n[error] ${error.message}` : ''}`.slice(0, 30_000))
    })
  })
}

/** Parse a port-scan XML report into a readable tree (own network/lab). */
export function parseScanXml(xml: string): string {
  const hosts: string[] = []
  for (const hostMatch of xml.matchAll(/<host[\s\S]*?<\/host>/g)) {
    const host = hostMatch[0]
    const address = host.match(/<address addr="([^"]+)"/)?.[1] ?? '?'
    const hostname = host.match(/<hostname name="([^"]+)"/)?.[1] ?? ''
    const os = host.match(/<osmatch name="([^"]+)"/)?.[1] ?? ''
    const ports: string[] = []
    for (const portMatch of host.matchAll(/<port protocol="([^"]+)" portid="(\d+)">([\s\S]*?)<\/port>/g)) {
      const state = portMatch[3]?.match(/<state state="([^"]+)"/)?.[1] ?? ''
      const service = portMatch[3]?.match(/<service name="([^"]+)"/)
      ports.push(`  ${portMatch[2]}/${portMatch[1]} ${state} ${service?.[1] ?? ''}`.trimEnd())
    }
    hosts.push(`${address}${hostname ? ` (${hostname})` : ''}${os ? ` - ${os}` : ''}\n${ports.join('\n') || '  (no ports reported)'}`)
  }
  return hosts.length ? hosts.join('\n\n') : 'No hosts in scan output.'
}

export const CHECKLISTS: Record<string, string[]> = {
  network: ['Inventory hosts on your LAN', 'Service/version scan', 'OS fingerprint', 'Check exposed admin ports (22/3389/445)', 'Review firewall rules', 'Document findings + fix list'],
  web: ['Tech fingerprint + headers grade', 'robots.txt / sitemap review', 'Directory discovery (own site)', 'TLS audit', 'Security headers + CSP', 'Dependency vulnerabilities (OSV)', 'Auth/session review'],
  linux: ['Users + sudoers review', 'SUID binaries', 'Cron jobs', 'Listening services', 'SSH config hardening', 'Package updates pending', 'Logs review'],
  windows: ['Local admins review', 'Startup items + scheduled tasks', 'Services + listening ports', 'Defender/firewall status', 'Patch level', 'Event log review', 'Shared folders permissions'],
  ad: ['Domain trusts inventory', 'Privileged group membership', 'Stale accounts', 'Password policy', 'Delegation review', 'GPO review', 'Backup/DC health'],
}
