/** Security knowledge topics: concepts + detection + mitigation (ATT&CK). */
export interface KnowledgeTopic {
  id: string; title: string; attack: string
  concept: string; detection: string; mitigation: string
}

export const TOPICS: KnowledgeTopic[] = [
  {
    id: 'reverse-shell', title: 'Reverse shells (concept)',
    attack: 'T1059 Command and Scripting Interpreter, T1071 Application Layer Protocol',
    concept: 'A reverse shell is when a compromised host initiates an outbound connection back to an operator listener and pipes a command interpreter over it. It is "reverse" because the target connects out (often allowed through firewalls). A bind shell is the opposite: the target opens a listening port. Defensively both mean: an unexpected process holding an interactive session over the network.',
    detection: 'Egress monitoring for shell processes with network sockets; parent-child anomalies (web server spawning a shell); long-lived outbound connections to rare IPs; beaconing patterns; Sigma rule on process creation + network connection by same PID.',
    mitigation: 'Egress filtering with allowlists, least-privilege service accounts, application allowlisting, patch the initial access vector, segment servers from workstations.',
  },
  {
    id: 'c2', title: 'Command and control (C2) concepts',
    attack: 'TA0011 Command and Control',
    concept: 'C2 is the channel implants use to receive tasks and return results, hiding in DNS, HTTP(S) and cloud services. Key ideas: beaconing with jitter, tasking queues, staged vs stageless implants (small loader fetching the full implant vs everything in one file), fallback channels.',
    detection: 'Beaconing regularity, rare user-agents, DNS volume/entropy (tunneling), TLS fingerprint anomalies, newly-registered domains, proxy log review.',
    mitigation: 'DNS filtering, egress proxy allowlists, threat-intel feeds, sandbox unknown binaries before execution.',
  },
  {
    id: 'exploit-lifecycle', title: 'Exploit lifecycle',
    attack: 'TA0001 Initial Access, TA0002 Execution',
    concept: 'Bug discovery, proof of concept, reliable exploit (handling ASLR/DEP/CFG), weaponization into delivery, then patch + detection. Defenders win by shortening the window: patch KEV-listed flaws first, virtual-patch at the WAF, hunt the technique not just the hash.',
    detection: 'Crash telemetry, WAF/IPS signatures for known PoCs, KEV/EPSS patch SLAs, canary services.',
    mitigation: 'KEV-priority patching, attack-surface reduction, memory-safe languages, compiler mitigations, sandboxing untrusted content.',
  },
  {
    id: 'vuln-classes', title: 'Vulnerability classes',
    attack: 'T1190 Exploit Public-Facing Application',
    concept: 'Memory corruption breaks memory safety in native code. Injection classes (SQLi, XSS, SSRF, deserialization) break trust boundaries between data and code. Logic flaws (IDOR, auth bypass) break intended rules. Canonical fixes: memory-safe code, parameterized queries, output encoding, allowlist validation, safe deserialization.',
    detection: 'SAST/DAST, fuzzing in CI, WAF rules, per-class code review, dependency scanning (Vuln tab).',
    mitigation: 'Frameworks that encode/parameterize by default, allowlist validation, least privilege, defense in depth.',
  },
  {
    id: 'payload-types', title: 'Payload types catalog (what they are)',
    attack: 'T1204 User Execution, T1055 Process Injection',
    concept: 'Lab/CTF vocabulary: a stager fetches the rest; stageless carries everything. Shellcode is position-independent machine code; droppers/loaders fetch the next stage; implants/beacons are persistent C2 agents; webshells are server scripts controlling a web server; living-off-the-land binaries are signed OS tools abused for execution. The taxonomy helps classify triage findings.',
    detection: 'Extension/content mismatch, scripts in web roots, unsigned binaries in temp/appdata, LOLBin command-line anomalies, YARA/capa hits.',
    mitigation: 'Block script execution from web roots, application allowlisting, attachment sandboxing, EDR behavioral rules.',
  },
  {
    id: 'privesc', title: 'Privilege escalation concepts',
    attack: 'TA0004 Privilege Escalation',
    concept: 'Misconfigurations are the usual path: weak service permissions, writable cron/systemd units, SUID binaries, token impersonation, kernel bugs, stored credentials. The defensive mirror is a hardening checklist: the same list, fixed.',
    detection: 'Audit SUID/service permissions, monitor admin-group changes, alert on scheduled-task creation.',
    mitigation: 'Least privilege, patching, remove unneeded SUID, Credential Guard/LSA protection on Windows.',
  },
  {
    id: 'post-exploitation', title: 'Post-exploitation concepts',
    attack: 'TA0007 Discovery, TA0008 Lateral Movement, TA0010 Exfiltration',
    concept: 'Discovery, persistence (run keys, tasks, services), lateral movement with stolen credentials, collection and exfiltration. Each step leaves telemetry; detection rules mapped to ATT&CK tactics mean one missed alert is not total blindness.',
    detection: 'EDR telemetry, authentication anomalies, large archive creation plus egress, new persistence mechanisms.',
    mitigation: 'Segmentation, tiered admin model, MFA, disable legacy protocols, tested backups.',
  },
]

export const HARDENING: Record<string, string[]> = {
  linux: [
    'SSH: key-only auth, no root login, rate limiting',
    'Automatic security updates enabled',
    'Firewall default-deny inbound; allowlist services',
    'Remove unused SUID binaries; audit sudoers',
    'Centralized logs; alert on auth failures',
    'AppArmor/SELinux enforcing',
    'Backups tested with restore drills',
  ],
  windows: [
    'Defender + tamper protection; ASR rules enabled',
    'LSA protection + Credential Guard where supported',
    'Firewall on all profiles; SMBv1 disabled',
    'Local admin rotation (LAPS-style); tiered admins',
    'PowerShell script block logging',
    'BitLocker + Secure Boot on',
    'Patch SLA: KEV items first',
  ],
  web: [
    'TLS 1.2+ with HSTS; security headers grade A',
    'Parameterized queries; output encoding; CSP',
    'MFA, secure cookies, auth rate limits',
    'Dependencies scanned and updated (Vuln tab)',
    'WAF/reverse proxy; no directory listing',
    'Secrets in env/secret manager, never in repo',
    'Logs + alerting on errors and auth anomalies',
  ],
}
