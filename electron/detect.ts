import { execFile } from 'node:child_process'

/** Lab presets (detect-and-launch) + detection rule templates + hash ID. */
export interface LabPreset { id: string; name: string; probe: string; launch: string; install: string; note: string }

export const LAB_PRESETS: LabPreset[] = [
  { id: 'netcat', name: 'netcat / socat (lab listener)', probe: 'nc', launch: 'nc -lvnp <port> (your lab/CTF only)', install: 'Ncat from nmap.org or socat package', note: 'Listener for your own lab/CTF; learn what defenders log.' },
  { id: 'metasploit', name: 'Metasploit (reference)', probe: 'msfconsole', launch: 'msfconsole', install: 'https://www.metasploit.com/download', note: 'Module search reference for validating your own systems in a lab.' },
  { id: 'pwntools', name: 'pwntools', probe: 'pwn', launch: 'python3 -c "from pwn import *"', install: 'pip install pwntools', note: 'CTF binary-interaction library.' },
  { id: 'ropgadget', name: 'ROPgadget', probe: 'ROPgadget', launch: 'ROPgadget --binary <file>', install: 'pip install ropgadget', note: 'CTF gadget finder (analysis).' },
  { id: 'checksec', name: 'checksec', probe: 'checksec', launch: 'checksec --file=<file>', install: 'https://github.com/slimm609/checksec.sh', note: 'Binary hardening checker (NX/PIE/canary/RELRO).' },
  { id: 'gdb', name: 'gdb + pwndbg', probe: 'gdb', launch: 'gdb <file>', install: 'apt install gdb; pwndbg from GitHub', note: 'Debugger for CTF/RE work.' },
  { id: 'hashcat', name: 'hashcat (own/CTF hashes)', probe: 'hashcat', launch: 'hashcat -m <mode> hashes.txt wordlist.txt', install: 'https://hashcat.net/hashcat', note: 'Password-strength auditing of your own/CTF hashes only.' },
  { id: 'john', name: 'John the Ripper (own/CTF)', probe: 'john', launch: 'john hashes.txt', install: 'https://www.openwall.com/john', note: 'Password-strength auditing of your own/CTF hashes only.' },
]

export function probePresets(): Promise<{ id: string; installed: boolean }[]> {
  return Promise.all(LAB_PRESETS.map(preset => new Promise<{ id: string; installed: boolean }>(resolve => {
    execFile(preset.probe, ['--version'], { timeout: 8_000, shell: process.platform === 'win32' }, (error, stdout, stderr) => {
      resolve({ id: preset.id, installed: !error || `${stdout}${stderr}`.trim().length > 0 })
    })
  })))
}

const HASH_TYPES: [RegExp, string][] = [
  [/^[a-f0-9]{32}$/i, 'MD5 (or NTLM if from Windows)'],
  [/^[a-f0-9]{40}$/i, 'SHA-1'],
  [/^[a-f0-9]{56}$/i, 'SHA-224'],
  [/^[a-f0-9]{64}$/i, 'SHA-256'],
  [/^[a-f0-9]{96}$/i, 'SHA-384'],
  [/^[a-f0-9]{128}$/i, 'SHA-512'],
  [/^\$2[aby]\$\d{2}\$/, 'bcrypt'],
  [/^\$argon2/, 'Argon2'],
  [/^\$6\$/, 'SHA-512 crypt (Linux shadow)'],
  [/^\$5\$/, 'SHA-256 crypt (Linux shadow)'],
  [/^\$1\$/, 'MD5 crypt (Linux shadow, weak)'],
]

export function identifyHash(value: string): string {
  const clean = value.trim()
  const matches = HASH_TYPES.filter(([re]) => re.test(clean)).map(([, label]) => label)
  return matches.length
    ? `${clean.slice(0, 24)}... (${clean.length} chars): likely ${matches.join(' or ')}. Audit only hashes you own or from CTFs.`
    : 'Unknown format. It may be salted, encoded, or a token rather than a hash.'
}

export function sigmaTemplate(title: string, process: string, commandContains: string): string {
  return [
    `title: ${title || 'Suspicious process activity'}`,
    'id: 00000000-0000-4000-8000-000000000000',
    'status: test',
    'description: Detection draft generated in Wicked Abyss; tune before production.',
    'logsource:',
    '  category: process_creation',
    '  product: windows',
    'detection:',
    '  selection:',
    `    Image|endswith: '\\${process || 'powershell.exe'}'`,
    `    CommandLine|contains: '${commandContains || '-enc'}'`,
    '  condition: selection',
    'level: medium',
    'tags:',
    '  - attack.execution',
    '  - attack.t1059',
  ].join('\n')
}

export function yaraTemplate(name: string, strings: string[]): string {
  const safe = (name || 'suspicious_sample').replace(/[^A-Za-z0-9_]/g, '_')
  const rows = strings.filter(Boolean).slice(0, 12)
  return [
    `rule ${safe} {`,
    '  meta:',
    '    description = "Draft generated in Wicked Abyss; validate against known-good files"',
    '    author = "Wicked Abyss"',
    '  strings:',
    ...rows.map((value, i) => `    $s${i} = "${value.replace(/"/g, '\\"')}" ascii wide`),
    '  condition:',
    `    uint16(0) == 0x5a4d and ${rows.length > 1 ? '2 of ($s*)' : '$s0'}`,
    '}',
  ].join('\n')
}
