import { useEffect, useRef, useState } from 'react'
import { STUDIOS, STUDIO_STATUS_LABEL } from '../studios/catalog'
import { buildNetworkEvidenceTimeline } from '../studios/networkEvidence'
import { hasExternalProjectFileChange } from '../studios/projectEditorSafety'
import { parseProjectEditorRecovery, type ProjectEditorTab } from '../studios/projectEditorRecovery'
import { createProjectHealthReport } from '../studios/projectHealthReport'
import { getProjectLinePosition } from '../studios/projectLineNavigation'
import { createProjectScriptLaunch } from '../studios/projectScriptLaunch'
import hljs from 'highlight.js/lib/common'
import 'highlight.js/styles/github-dark.css'

const PROJECT_FILE_LANGUAGES: Record<string, string> = {
  ts: 'typescript', tsx: 'typescript', js: 'javascript', jsx: 'javascript', mjs: 'javascript', cjs: 'javascript',
  json: 'json', css: 'css', scss: 'scss', html: 'xml', htm: 'xml', xml: 'xml', svg: 'xml',
  md: 'markdown', py: 'python', sh: 'bash', bash: 'bash', yml: 'yaml', yaml: 'yaml',
  sql: 'sql', java: 'java', go: 'go', rs: 'rust', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp',
}

function highlightProjectFile(content: string, path: string): string {
  const extension = path.split('.').pop()?.toLowerCase() ?? ''
  const language = PROJECT_FILE_LANGUAGES[extension]
  if (language && hljs.getLanguage(language)) {
    return hljs.highlight(content, { language, ignoreIllegals: true }).value
  }
  return hljs.highlightAuto(content).value
}

type TrainingRecord = { bestScore: number; attempts: number }
function readTrainingRecord(key: string): TrainingRecord {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) || 'null')
    if (!value || typeof value !== 'object') return { bestScore: 0, attempts: 0 }
    const record = value as Record<string, unknown>
    return {
      bestScore: typeof record.bestScore === 'number' && Number.isFinite(record.bestScore) ? Math.max(0, record.bestScore) : 0,
      attempts: typeof record.attempts === 'number' && Number.isFinite(record.attempts) ? Math.max(0, Math.floor(record.attempts)) : 0,
    }
  } catch { return { bestScore: 0, attempts: 0 } }
}
function saveTrainingRecord(key: string, score: number) {
  const previous = readTrainingRecord(key)
  const next = { bestScore: Math.max(previous.bestScore, score), attempts: previous.attempts + 1 }
  try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Training remains playable when storage is unavailable. */ }
  return next
}

const LESSON = [
  {
    title: 'Unexpected persistence',
    evidence: 'A fictional program creates a startup entry even though the user never enabled “launch at sign-in.”',
    choices: ['Normal application update', 'Potential persistence behavior', 'Evidence of a network outage'],
    answer: 1,
    hint: 'Persistence allows software to run again after a restart.',
    explanation: 'An unexpected startup entry is a persistence clue. In a real investigation, record the entry name, path, timestamp, and signature before drawing conclusions. One clue alone does not prove malware.',
  },
  {
    title: 'Unusual outbound connection',
    evidence: 'A fictional note-taking app contacts an unfamiliar domain every 30 seconds while idle.',
    choices: ['Worth checking against expected app behavior', 'Proof that files were stolen', 'Definitely harmless because it is periodic'],
    answer: 0,
    hint: 'Look for context and compare the destination with the app’s documented services.',
    explanation: 'Repeated outbound traffic from an idle app deserves investigation, but it is not proof of exfiltration. Preserve the timestamp, destination, process, and packet metadata; then compare with a known-good baseline.',
  },
  {
    title: 'Suspicious file metadata',
    evidence: 'A document viewer launches a script interpreter with an encoded command immediately after opening an unexpected attachment.',
    choices: ['Routine document rendering', 'A behavior chain requiring escalation', 'A confirmed infection without further review'],
    answer: 1,
    hint: 'Consider the parent process, child process, command line, and user action together.',
    explanation: 'An unexpected document spawning a script interpreter with an encoded command is a strong suspicious behavior chain. Isolate the sample in a lab and collect process and file metadata. Do not execute it to “see what happens.”',
  },
]

function TrainingLesson({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [score, setScore] = useState(0)
  const [answers, setAnswers] = useState<boolean[]>([])
  const [record, setRecord] = useState(() => readTrainingRecord('wicked-ai.training.malware.v1'))
  const question = LESSON[step] ?? LESSON[0]!
  const complete = step === LESSON.length
  const correct = submitted && selected === question?.answer
  useEffect(() => {
    if (complete) setRecord(saveTrainingRecord('wicked-ai.training.malware.v1', score))
  }, [complete])

  const reset = () => {
    setStep(0)
    setSelected(null)
    setSubmitted(false)
    setHintShown(false)
    setScore(0)
    setAnswers([])
  }

  const submit = () => {
    if (selected === null || submitted) return
    const isCorrect = selected === question.answer
    setAnswers(current => [...current, isCorrect])
    if (isCorrect) setScore(current => current + 1)
    setSubmitted(true)
  }

  const next = () => {
    setStep(current => current + 1)
    setSelected(null)
    setSubmitted(false)
    setHintShown(false)
  }

  return (
    <section className="mx-auto w-full max-w-[720px]">
      <button type="button" onClick={onBack} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to studios</button>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI Training Center</p>
          <h3 className="mb-0 mt-1 text-lg font-semibold text-fg">Malware Analysis: Spot the Clue</h3>
          <p className="mb-0 mt-1 text-xs text-fg-3">A fictional, offline case study. No files are opened or executed.</p>
        </div>
        <div className="rounded-xl border border-line bg-primary px-3 py-2 text-right">
          <p className="m-0 text-[10px] text-fg-3">Score</p>
          <p className="m-0 text-lg font-semibold tabular-nums text-fg">{score}/{LESSON.length}</p><p className="m-0 text-[9px] text-fg-3">Best {record.bestScore} · {record.attempts} plays</p>
        </div>
      </div>


      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-hover">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(step / LESSON.length) * 100}%` }} />
      </div>

      {complete ? (
        <div className="rounded-2xl border border-line bg-primary p-6">
          <p className="m-0 text-[10px] font-semibold uppercase tracking-widest text-accent-light">Case complete</p>
          <h4 className="mb-2 mt-2 text-xl font-semibold text-fg">You scored {score} out of {LESSON.length}</h4>
          <p className="text-sm text-fg-2">{score === LESSON.length ? 'Excellent analysis. You recognized all three suspicious behavior patterns.' : 'Good practice. Review the explanations and try again to strengthen your analysis.'}</p>
          <div className="my-5 grid gap-2">
            {LESSON.map((item, index) => (
              <div key={item.title} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs">
                <span className="text-fg-2">{index + 1}. {item.title}</span>
                <span className={answers[index] ? 'text-emerald-400' : 'text-amber-300'}>{answers[index] ? 'Correct' : 'Review'}</span>
              </div>
            ))}
          </div>
          <button type="button" onClick={reset} className="rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110">Play again</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-primary p-5">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-fg-3">Clue {step + 1} of {LESSON.length}</span>
            <span className="text-[10px] text-fg-3">Choose the best interpretation</span>
          </div>
          <h4 className="mb-3 mt-0 text-base font-semibold text-fg">{question.title}</h4>
          <blockquote className="m-0 rounded-xl border-l-2 border-accent bg-hover/60 p-4 text-sm leading-relaxed text-fg-2">{question.evidence}</blockquote>
          <div className="mt-4 grid gap-2">
            {question.choices.map((choice, index) => (
              <button
                key={choice}
                type="button"
                disabled={submitted}
                aria-pressed={selected === index}
                onClick={() => setSelected(index)}
                className={`rounded-xl border px-4 py-3 text-left text-xs transition-colors ${selected === index ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-panel text-fg-2 hover:border-line-strong'} ${submitted && index === question.answer ? 'border-emerald-500 bg-emerald-500/10' : ''} ${submitted && selected === index && !correct ? 'border-amber-500 bg-amber-500/10' : ''}`}
              >
                <span className="mr-2 text-fg-3">{String.fromCharCode(65 + index)}.</span>{choice}
              </button>
            ))}
          </div>
          {hintShown && <p className="mt-4 rounded-lg border border-line bg-hover/60 p-3 text-xs text-fg-2"><strong>Hint:</strong> {question.hint}</p>}
          {submitted && (
            <div className="mt-4 rounded-xl border border-line bg-panel p-4" role="status">
              <p className={`m-0 text-xs font-semibold ${correct ? 'text-emerald-400' : 'text-amber-300'}`}>{correct ? 'Correct — good catch.' : 'Not quite. Here is why.'}</p>
              <p className="mb-0 mt-2 text-xs leading-relaxed text-fg-2">{question.explanation}</p>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setHintShown(true)} disabled={hintShown || submitted} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover disabled:opacity-40">Show hint</button>
            {!submitted
              ? <button type="button" onClick={submit} disabled={selected === null} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Check answer</button>
              : <button type="button" onClick={next} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white">{step === LESSON.length - 1 ? 'See results' : 'Next clue →'}</button>}
          </div>
        </div>
      )}
      <p className="mb-0 mt-4 text-[10px] leading-relaxed text-fg-3">Training simulation only. Real incident response requires corroborating evidence, documented handling, and an isolated analysis environment.</p>
    </section>
  )
}


const TRAFFIC_CASES = [
  {
    title: 'Identify the name lookup',
    capture: [
      { time: '10:14:02.000', source: '10.0.0.24:53120', destination: '192.0.2.53:53', protocol: 'DNS', detail: 'Query: docs.example.test A' },
      { time: '10:14:02.018', source: '192.0.2.53:53', destination: '10.0.0.24:53120', protocol: 'DNS', detail: 'Answer: 198.51.100.20 (fictional)' },
    ],
    question: 'Which protocol is used to ask for the IP address associated with a domain name?',
    choices: ['DNS', 'HTTPS', 'SSH'],
    answer: 0,
    hint: 'Look at destination port 53 and the query for an A record.',
    explanation: 'DNS translates names into records such as IPv4 A records. Port 53 is commonly used by DNS over UDP or TCP. The .test domain and documentation-range addresses here are reserved examples, not real destinations.',
    clue: 'A query followed by a matching answer is a typical name-resolution exchange.',
  },
  {
    title: 'Recognize an encrypted web session',
    capture: [
      { time: '10:18:11.100', source: '10.0.0.24:54401', destination: '198.51.100.44:443', protocol: 'TCP', detail: 'SYN → SYN/ACK → ACK' },
      { time: '10:18:11.142', source: '10.0.0.24:54401', destination: '198.51.100.44:443', protocol: 'TLS', detail: 'ClientHello; server name: portal.example.test' },
      { time: '10:18:11.210', source: '198.51.100.44:443', destination: '10.0.0.24:54401', protocol: 'TLS', detail: 'Encrypted application data' },
    ],
    question: 'What is the best interpretation of this flow?',
    choices: ['A typical encrypted web connection over TCP', 'A DNS zone transfer', 'Proof that the payload is malicious'],
    answer: 0,
    hint: 'Port 443 and a TLS handshake are common clues for secure web traffic.',
    explanation: 'TCP establishes the connection and TLS negotiates encryption. Port 443 is commonly used for HTTPS. Encryption protects content in transit; it does not by itself indicate whether the activity is benign or malicious.',
    clue: 'A TLS handshake on TCP/443 is consistent with HTTPS, but destination reputation and process context still matter.',
  },
  {
    title: 'Spot the repeated outbound pattern',
    capture: [
      { time: '11:00:00', source: '10.0.0.24:51001', destination: '203.0.113.77:8443', protocol: 'TCP/TLS', detail: 'Outbound session; 420 bytes' },
      { time: '11:00:30', source: '10.0.0.24:51002', destination: '203.0.113.77:8443', protocol: 'TCP/TLS', detail: 'Outbound session; 418 bytes' },
      { time: '11:01:00', source: '10.0.0.24:51003', destination: '203.0.113.77:8443', protocol: 'TCP/TLS', detail: 'Outbound session; 421 bytes' },
      { time: '11:01:30', source: '10.0.0.24:51004', destination: '203.0.113.77:8443', protocol: 'TCP/TLS', detail: 'Outbound session; 419 bytes' },
    ],
    question: 'What should an analyst investigate first?',
    choices: ['Whether the regular beacon-like pattern is expected for this process', 'Assume data theft is confirmed', 'Ignore it because TLS is encrypted'],
    answer: 0,
    hint: 'Notice the same destination, similar byte counts, and a 30-second interval.',
    explanation: 'Regular timing and similar sizes can resemble beaconing, but they are not proof of command-and-control. Correlate the flow with the owning process, destination allowlists, endpoint logs, and a known-good baseline. The TEST-NET destination is fictional.',
    clue: 'Periodicity is a lead for investigation, not a verdict.',
  },
  {
    title: 'Distinguish a scan-like pattern',
    capture: [
      { time: '13:42:00.001', source: '10.0.0.24:60001', destination: '10.0.0.1:22', protocol: 'TCP', detail: 'SYN; no completed handshake' },
      { time: '13:42:00.006', source: '10.0.0.24:60002', destination: '10.0.0.1:80', protocol: 'TCP', detail: 'SYN; no completed handshake' },
      { time: '13:42:00.011', source: '10.0.0.24:60003', destination: '10.0.0.1:443', protocol: 'TCP', detail: 'SYN; no completed handshake' },
      { time: '13:42:00.016', source: '10.0.0.24:60004', destination: '10.0.0.1:445', protocol: 'TCP', detail: 'SYN; no completed handshake' },
    ],
    question: 'Which pattern best describes these packets?',
    choices: ['A sequence of connection attempts to different ports', 'A completed HTTPS download', 'A DNS response'],
    answer: 0,
    hint: 'The destination host stays the same while the destination port changes quickly.',
    explanation: 'Rapid SYN attempts to several ports on one host can be consistent with a port-scan pattern. It may also come from an authorized inventory or health-check tool. Verify the source device, owner, scope, and approved activity before escalating.',
    clue: 'Changing destination ports on one host is a useful scan-like indicator; context decides whether it is authorized.',
  },
  {
    title: 'Investigate unusual DNS query patterns',
    capture: [
      { time: '14:05:00.010', source: '10.0.0.24:53010', destination: '192.0.2.53:53', protocol: 'DNS', detail: 'TXT query: mfrggzdfmztwq2lk.example.test' },
      { time: '14:05:02.015', source: '10.0.0.24:53011', destination: '192.0.2.53:53', protocol: 'DNS', detail: 'TXT query: nbswy3dpfqqho33s.example.test' },
      { time: '14:05:04.020', source: '10.0.0.24:53012', destination: '192.0.2.53:53', protocol: 'DNS', detail: 'TXT query: onxw2zjan5xgk4tb.example.test' },
    ],
    question: 'What is the most useful next step when repeated DNS queries contain unusually long, encoded-looking labels?',
    choices: ['Check query volume, the requesting process, domain ownership, and whether this pattern is expected', 'Declare confirmed data exfiltration from the labels alone', 'Ignore it because DNS is a normal protocol'],
    answer: 0,
    hint: 'Unusual label length and repeated TXT lookups can be clues, but context and a baseline are needed.',
    explanation: 'High-volume DNS requests with long or encoded-looking labels can be consistent with DNS tunneling, but they can also arise from legitimate software, verification workflows, or telemetry. Correlate the hostname, query type, frequency, endpoint process, resolver logs, and approved software inventory before drawing a conclusion. All names and addresses in this exercise are fictional examples.',
    clue: 'Look for repeated unusual DNS patterns, then corroborate them with endpoint and resolver evidence. A pattern is an investigation lead, not a verdict.',
  },
  {
    title: 'Follow a DHCP address assignment',
    capture: [
      { time: '14:20:00.000', source: '0.0.0.0:68', destination: '255.255.255.255:67', protocol: 'DHCP', detail: 'Discover: client requests network configuration' },
      { time: '14:20:00.120', source: '192.0.2.1:67', destination: '255.255.255.255:68', protocol: 'DHCP', detail: 'Offer: proposed address 192.0.2.120' },
      { time: '14:20:00.240', source: '0.0.0.0:68', destination: '255.255.255.255:67', protocol: 'DHCP', detail: 'Request: client asks to use offered address' },
      { time: '14:20:00.310', source: '192.0.2.1:67', destination: '255.255.255.255:68', protocol: 'DHCP', detail: 'ACK: lease configuration accepted' },
    ],
    question: 'Which sequence is shown by these four DHCP messages?',
    choices: ['Discover, Offer, Request, Acknowledge', 'SYN, SYN/ACK, ACK, FIN', 'Query, Answer, Authority, Additional'],
    answer: 0,
    hint: 'The client first discovers a server; the server offers a lease before the client requests it.',
    explanation: 'The common DHCP DORA exchange is Discover, Offer, Request, Acknowledge. It allows a client to obtain network configuration such as an IP address, gateway, and DNS server. The addresses in this exercise are documentation examples.',
    clue: 'DHCP commonly uses UDP ports 67 (server) and 68 (client); the message sequence is more informative than the port alone.',
  },
  {
    title: 'Read an ARP neighbor lookup',
    capture: [
      { time: '14:24:10.001', source: '10.0.0.24', destination: 'Broadcast', protocol: 'ARP', detail: 'Who has 10.0.0.1? Tell 10.0.0.24' },
      { time: '14:24:10.004', source: '10.0.0.1', destination: '10.0.0.24', protocol: 'ARP', detail: '10.0.0.1 is at 02:00:00:00:00:01 (fictional MAC)' },
    ],
    question: 'What is the purpose of this ARP exchange on a local IPv4 network?',
    choices: ['Resolve a local IPv4 address to a link-layer MAC address', 'Encrypt an HTTP session', 'Assign a DHCP lease'],
    answer: 0,
    hint: 'The request asks “who has” an IPv4 address and the reply supplies a hardware address.',
    explanation: 'ARP maps an IPv4 address to a link-layer address on the local network. A broadcast request followed by a reply is routine neighbor discovery. Unexpected or conflicting replies may deserve investigation, but one ordinary exchange is not evidence of spoofing.',
    clue: 'Check whether the reply matches the expected gateway or host mapping; avoid treating normal ARP broadcasts as malicious.',
  },
  {
    title: 'Interpret an ICMP reachability check',
    capture: [
      { time: '14:28:00.000', source: '10.0.0.24', destination: '192.0.2.10', protocol: 'ICMP', detail: 'Echo request (type 8, code 0)' },
      { time: '14:28:00.012', source: '192.0.2.10', destination: '10.0.0.24', protocol: 'ICMP', detail: 'Echo reply (type 0, code 0)' },
    ],
    question: 'What does this request-and-reply pair most directly indicate?',
    choices: ['The destination responded to an ICMP echo request', 'A TLS certificate was validated', 'A TCP port scan completed'],
    answer: 0,
    hint: 'Echo request and echo reply are the messages commonly used by ping.',
    explanation: 'ICMP echo request/reply is commonly used to test IP reachability and round-trip time. A response does not prove that an application service is healthy, and a lack of response does not always mean a host is offline because filtering may block ICMP.',
    clue: 'Use ICMP as one connectivity signal and check the application port separately when testing a service.',
  },
  {
    title: 'Identify an SSH administration session',
    capture: [
      { time: '14:32:01.000', source: '10.0.0.24:55120', destination: '192.0.2.40:22', protocol: 'TCP', detail: 'Connection established' },
      { time: '14:32:01.090', source: '10.0.0.24:55120', destination: '192.0.2.40:22', protocol: 'SSH', detail: 'SSH protocol identification and key exchange begin' },
      { time: '14:32:01.400', source: '192.0.2.40:22', destination: '10.0.0.24:55120', protocol: 'SSH', detail: 'Encrypted session traffic' },
    ],
    question: 'What is the most useful first check for this SSH connection?',
    choices: ['Confirm the source user/device, destination host, and whether remote administration was approved', 'Assume every SSH session is an attack', 'Treat port 22 as proof that a file was transferred'],
    answer: 0,
    hint: 'SSH is a normal secure administration protocol; authorization and endpoint context matter.',
    explanation: 'SSH commonly provides encrypted remote shell and file-transfer services, often over TCP port 22. Confirm who initiated the session, which account and host were involved, and whether the activity matches an approved maintenance task. The port alone does not reveal what commands or data were exchanged.',
    clue: 'Correlate network metadata with authentication and endpoint logs; this training record contains no command or payload data.',
  },
  {
    title: 'Distinguish HTTP from HTTPS',
    capture: [
      { time: '14:36:00.000', source: '10.0.0.24:55200', destination: '192.0.2.80:80', protocol: 'HTTP', detail: 'GET /status HTTP/1.1; Host: status.example.test' },
      { time: '14:36:00.025', source: '192.0.2.80:80', destination: '10.0.0.24:55200', protocol: 'HTTP', detail: 'HTTP/1.1 200 OK' },
    ],
    question: 'What can an analyst reasonably conclude from this metadata?',
    choices: ['The flow contains an HTTP request and response without TLS protection shown', 'The content is encrypted because it uses TCP', 'The server is malicious because it returned status 200'],
    answer: 0,
    hint: 'Port 80 and readable HTTP request/response labels indicate ordinary unencrypted HTTP.',
    explanation: 'HTTP commonly uses TCP port 80 and does not provide TLS encryption by itself. A 200 response means the request succeeded at the HTTP layer; it says nothing about whether the site or content is trustworthy. Prefer HTTPS for sensitive information and verify the service context.',
    clue: 'Do not confuse a successful HTTP response with a security verdict; inspect the destination, application, and expected behavior.',
  },
]

const NETWORK_PROTOCOL_GUIDE = [
  { name: 'DNS', ports: 'UDP/TCP 53', purpose: 'Resolves hostnames to IP addresses. Check query type, name, frequency, resolver, and the requesting process.' },
  { name: 'DHCP', ports: 'UDP 67/68', purpose: 'Assigns network configuration. The common client exchange is Discover, Offer, Request, Acknowledge.' },
  { name: 'ARP', ports: 'Local Ethernet', purpose: 'Maps local IPv4 addresses to link-layer MAC addresses. Unexpected conflicting replies need corroboration.' },
  { name: 'ICMP', ports: 'No TCP/UDP port', purpose: 'Carries network control and diagnostic messages, including ping echo requests and replies.' },
  { name: 'TCP', ports: 'Connection-oriented', purpose: 'Uses a handshake to establish a connection and provides ordered, reliable byte-stream delivery.' },
  { name: 'UDP', ports: 'Connectionless', purpose: 'Sends datagrams without a TCP-style handshake; common for DNS, DHCP, voice, and streaming.' },
  { name: 'HTTP', ports: 'Often TCP 80', purpose: 'Web application protocol without TLS protection by itself. A successful response is not a trust verdict.' },
  { name: 'TLS / HTTPS', ports: 'HTTPS often TCP 443', purpose: 'Protects application traffic in transit. Encryption alone does not establish that a destination is safe.' },
  { name: 'SSH', ports: 'Often TCP 22', purpose: 'Encrypted remote administration and file transfer. Validate account, source device, destination, and authorization.' },
];
function NetworkTrafficLesson({ onBack }: { onBack: () => void }) {
  const [step, setStep] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [hintShown, setHintShown] = useState(false)
  const [score, setScore] = useState(0)
  const [answers, setAnswers] = useState<boolean[]>([])
  const [record, setRecord] = useState(() => readTrainingRecord('wicked-ai.training.network.v1'))
  const complete = step >= TRAFFIC_CASES.length
  const item = TRAFFIC_CASES[step] ?? TRAFFIC_CASES[0]!
  const correct = submitted && selected === item.answer
  useEffect(() => {
    if (complete) setRecord(saveTrainingRecord('wicked-ai.training.network.v1', score))
  }, [complete])

  const reset = () => {
    setStep(0); setSelected(null); setSubmitted(false); setHintShown(false); setScore(0); setAnswers([])
  }
  const submit = () => {
    if (selected === null || submitted) return
    const isCorrect = selected === item.answer
    setAnswers(current => [...current, isCorrect])
    if (isCorrect) setScore(current => current + 1)
    setSubmitted(true)
  }
  const next = () => {
    setStep(current => current + 1); setSelected(null); setSubmitted(false); setHintShown(false)
  }

  return (
    <section className="mx-auto w-full max-w-[820px]">
      <button type="button" onClick={onBack} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to training</button>
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI Training Center</p>
          <h3 className="mb-0 mt-1 text-lg font-semibold text-fg">Network Traffic: Read the Capture</h3>
          <p className="mb-0 mt-1 text-xs text-fg-3">Fictional packet records only · protocol fundamentals and defensive triage · no network access</p>
        </div>
        <div className="rounded-xl border border-line bg-primary px-3 py-2 text-right">
          <p className="m-0 text-[10px] text-fg-3">Score</p>
          <p className="m-0 text-lg font-semibold tabular-nums text-fg">{score}/{TRAFFIC_CASES.length}</p><p className="m-0 text-[9px] text-fg-3">Best {record.bestScore} · {record.attempts} plays</p>
        </div>
      </div>
      <details className="mb-5 rounded-xl border border-line bg-primary">
        <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-fg">Protocol field guide · 9 common protocols</summary>
        <div className="grid gap-2 border-t border-line p-3 sm:grid-cols-2">
          {NETWORK_PROTOCOL_GUIDE.map(protocol => (
            <article key={protocol.name} className="rounded-lg border border-line bg-panel p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h4 className="m-0 text-xs font-semibold text-fg">{protocol.name}</h4>
                <span className="text-[10px] text-fg-3">{protocol.ports}</span>
              </div>
              <p className="mb-0 mt-2 text-[11px] leading-relaxed text-fg-2">{protocol.purpose}</p>
            </article>
          ))}
        </div>
        <p className="m-0 px-3 pb-3 text-[10px] text-fg-3">Ports are common defaults, not proof of application identity. Validate using decoded protocol evidence and environment context.</p>
      </details>
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-hover">
        <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(step / TRAFFIC_CASES.length) * 100}%` }} />
      </div>
      {complete ? (
        <div className="rounded-2xl border border-line bg-primary p-6">
          <p className="m-0 text-[10px] font-semibold uppercase tracking-widest text-accent-light">Capture review complete</p>
          <h4 className="mb-2 mt-2 text-xl font-semibold text-fg">You scored {score} out of {TRAFFIC_CASES.length}</h4>
          <p className="text-sm text-fg-2">{score === TRAFFIC_CASES.length ? 'Excellent packet reading. You identified each protocol and traffic clue.' : 'Good practice. Review each explanation and replay the capture to improve.'}</p>
          <div className="my-5 grid gap-2">
            {TRAFFIC_CASES.map((entry, index) => <div key={entry.title} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-xs"><span className="text-fg-2">{index + 1}. {entry.title}</span><span className={answers[index] ? 'text-emerald-400' : 'text-amber-300'}>{answers[index] ? 'Correct' : 'Review'}</span></div>)}
          </div>
          <button type="button" onClick={reset} className="rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:brightness-110">Replay capture</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-primary p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-fg-3">Flow {step + 1} of {TRAFFIC_CASES.length}</span>
            <span className="text-[10px] text-fg-3">Inspect the packet records</span>
          </div>
          <h4 className="mb-3 mt-0 text-base font-semibold text-fg">{item.title}</h4>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[680px] border-collapse text-left text-[11px]">
              <thead className="bg-hover text-fg-3"><tr>{['Time', 'Source', 'Destination', 'Protocol', 'Packet / flow detail'].map(label => <th key={label} className="px-3 py-2 font-semibold">{label}</th>)}</tr></thead>
              <tbody>{item.capture.map((packet, index) => <tr key={`${packet.time}-${index}`} className="border-t border-line"><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-3">{packet.time}</td><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-2">{packet.source}</td><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-2">{packet.destination}</td><td className="px-3 py-2 font-semibold text-accent-light">{packet.protocol}</td><td className="px-3 py-2 text-fg-2">{packet.detail}</td></tr>)}</tbody>
            </table>
          </div>
          <p className="mb-2 mt-4 text-xs font-semibold text-fg">{item.question}</p>
          <div className="grid gap-2">
            {item.choices.map((choice, index) => <button key={choice} type="button" disabled={submitted} aria-pressed={selected === index} onClick={() => setSelected(index)} className={`rounded-xl border px-4 py-3 text-left text-xs transition-colors ${selected === index ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-panel text-fg-2 hover:border-line-strong'} ${submitted && index === item.answer ? 'border-emerald-500 bg-emerald-500/10' : ''} ${submitted && selected === index && !correct ? 'border-amber-500 bg-amber-500/10' : ''}`}><span className="mr-2 text-fg-3">{String.fromCharCode(65 + index)}.</span>{choice}</button>)}
          </div>
          {hintShown && <p className="mt-4 rounded-lg border border-line bg-hover/60 p-3 text-xs text-fg-2"><strong>Hint:</strong> {item.hint}</p>}
          {submitted && <div className="mt-4 rounded-xl border border-line bg-panel p-4" role="status"><p className={`m-0 text-xs font-semibold ${correct ? 'text-emerald-400' : 'text-amber-300'}`}>{correct ? 'Correct — good packet reading.' : 'Not quite. Review the clue.'}</p><p className="mb-2 mt-2 text-xs leading-relaxed text-fg-2">{item.explanation}</p><p className="m-0 text-xs leading-relaxed text-fg-3"><strong>Analyst takeaway:</strong> {item.clue}</p></div>}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
            <button type="button" onClick={() => setHintShown(true)} disabled={hintShown || submitted} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover disabled:opacity-40">Show hint</button>
            {!submitted ? <button type="button" onClick={submit} disabled={selected === null} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Check answer</button> : <button type="button" onClick={next} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white">{step === TRAFFIC_CASES.length - 1 ? 'See results' : 'Next flow →'}</button>}
          </div>
        </div>
      )}
      <p className="mb-0 mt-4 text-[10px] leading-relaxed text-fg-3">All addresses and domains are fictional documentation examples. Periodic traffic and scan-like patterns are indicators to investigate, not proof of malicious activity.</p>
    </section>
  )
}


type SavedInvestigationNotes = { title: string; observations: string; nextSteps: string }
const INVESTIGATION_NOTES_KEY = 'wicked-ai.network-investigation-notes.v1'

function readSavedInvestigationNotes(): SavedInvestigationNotes {
  const fallback = { title: 'Network investigation', observations: '', nextSteps: '' }
  try {
    const raw = localStorage.getItem(INVESTIGATION_NOTES_KEY)
    if (!raw) return fallback
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return fallback
    const saved = value as Record<string, unknown>
    return {
      title: typeof saved.title === 'string' ? saved.title.slice(0, 120) : fallback.title,
      observations: typeof saved.observations === 'string' ? saved.observations.slice(0, 8000) : '',
      nextSteps: typeof saved.nextSteps === 'string' ? saved.nextSteps.slice(0, 4000) : '',
    }
  } catch {
    return fallback
  }
}

type LivePacket = { time: string; source: string; destination: string; protocol: string; sourcePort: string; destinationPort: string; length: string; dnsQueryName?: string; dnsAnswerIp?: string }

function explainLivePacket(packet: LivePacket): string {
  const protocol = packet.protocol.toUpperCase()
  const port = packet.destinationPort || packet.sourcePort
  if (protocol.includes('DNS') || port === '53') return 'DNS translates names to IP addresses. Queries are routine; investigate unexpected domains, unusual volume, or answers that do not match expected services.'
  if (protocol.includes('TLS') || protocol.includes('QUIC') || port === '443') return 'TLS/QUIC commonly protects web and app traffic. Encryption is normal and does not prove malicious activity; use destination, timing, process context, and certificate metadata for further review.'
  if (protocol.includes('HTTP') || port === '80') return 'HTTP is web traffic that is not encrypted by TLS. Check whether the destination and application are expected; avoid assuming that plain HTTP alone means compromise.'
  if (protocol.includes('SSH') || port === '22') return 'SSH is commonly used for secure remote administration. Confirm that the connection was initiated by an authorized tool and is going to an expected host.'
  if (protocol.includes('TCP')) return 'TCP provides a reliable connection between endpoints. A single TCP packet is not suspicious by itself; review the handshake, direction, destination port, and surrounding flow.'
  if (protocol.includes('UDP')) return 'UDP is used by DNS, voice, streaming, games, and many other services. Identify the application context before interpreting an unfamiliar UDP flow.'
  if (protocol.includes('ICMP')) return 'ICMP carries network control and diagnostic messages such as reachability checks. Repeated or unexpected patterns may merit context, but ICMP is a normal network protocol.'
  if (protocol.includes('ARP')) return 'ARP resolves local IPv4 addresses to link-layer MAC addresses. Broadcast requests are normal; investigate unexpected or conflicting replies by checking the expected gateway and neighbor mappings.'
  if (protocol.includes('DHCP') || port === '67' || port === '68') return 'DHCP provides network configuration through the Discover, Offer, Request, Acknowledge exchange. Confirm that the responding server is an approved network service before treating an unfamiliar offer as suspicious.'
  return 'Identify the application and compare this traffic with a known-good baseline. Protocol labels are clues, not verdicts.'
}

function csvCell(value: string): string {
  // Protect spreadsheet consumers even when a formula is prefixed with whitespace or control characters.
  const formulaLike = /^[\s\u0000-\u001f]*[=+@-]/.test(value)
  const safe = formulaLike ? `'${value}` : value
  return `"${safe.replace(/"/g, '""')}"`
}

function LiveTrafficCapture({ onBack }: { onBack: () => void }) {
  const [interfaces, setInterfaces] = useState<{ id: string; name: string }[]>([])
  const [selected, setSelected] = useState('')
  const [packets, setPackets] = useState<LivePacket[]>([])
  const [selectedPacket, setSelectedPacket] = useState<LivePacket | null>(null)
  // Buffer the first events until the start IPC call is acknowledged. TShark can
  // emit packets before the invoke promise resolves; clearing state afterward
  // would otherwise discard those earliest records.
  const captureStarting = useRef(false)
  const pendingStartPackets = useRef<LivePacket[]>([])
  const stoppedDuringStart = useRef<string | null>(null)
  // Prevent the initial status probe from overwriting a newer user action.
  const captureStatusRequestRef = useRef(0)
  const [running, setRunning] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [savedContent, setSavedContent] = useState('')
  const [selectedProject, setSelectedProject] = useState<StudioProject | null>(null)
  const [entries, setEntries] = useState<{ name: string; path: string; directory: boolean; size: number }[]>([])
  const [folder, setFolder] = useState('')
  const [openedFile, setOpenedFile] = useState('')
  const [fileContent, setFileContent] = useState('')
  const [fileBusy, setFileBusy] = useState(false)
  const [error, setError] = useState('')
  const [searchText, setSearchText] = useState('')
  const [protocolFilter, setProtocolFilter] = useState('all')
  const [caseTitle, setCaseTitle] = useState(() => readSavedInvestigationNotes().title)
  const [caseNotes, setCaseNotes] = useState(() => readSavedInvestigationNotes().observations)
  const [nextSteps, setNextSteps] = useState(() => readSavedInvestigationNotes().nextSteps)
  const [dataSource, setDataSource] = useState('No real capture loaded yet')
  const [captureProvenance, setCaptureProvenance] = useState<{ fileName: string; importedAt: string; sha256: string; sizeBytes: number; modifiedAt: string } | null>(null)
  const [savingCase, setSavingCase] = useState(false)
  const [savedCases, setSavedCases] = useState<{ id: string; title: string; createdAt: string; packetCount: number; sha256: string | null }[]>([])
  const [caseDetail, setCaseDetail] = useState<{ id: string; title: string; createdAt: string; packetCount: number; source: { fileName: string; sha256: string | null; sizeBytes: number | null }; summary: string; timeline: string; analystNotes: string; report: string } | null>(null)
  const [caseNoteDraft, setCaseNoteDraft] = useState('')
  const [caseActionBusy, setCaseActionBusy] = useState(false)
  const [caseVerification, setCaseVerification] = useState<{ id: string; valid: boolean; checks: { name: string; valid: boolean; entries?: number; detail?: string }[] } | null>(null)
  const [includeDnsNames, setIncludeDnsNames] = useState(false)
  const [dnsDataAvailable, setDnsDataAvailable] = useState(false)
  const [alertFilter, setAlertFilter] = useState<'all' | 'unreviewed' | 'Review' | 'Info' | 'Context'>('all')
  const [reviewedAlertIds, setReviewedAlertIds] = useState<string[]>([])

  // Derived dashboard metrics are calculated only from the bounded, in-memory
  // metadata list. No packet contents are collected or persisted.
  const protocolCounts = packets.reduce<Record<string, number>>((counts, packet) => {
    const name = packet.protocol || 'Unknown'
    counts[name] = (counts[name] ?? 0) + 1
    return counts
  }, {})
  const topProtocols = Object.entries(protocolCounts).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const peerCount = new Set(packets.flatMap(packet => [packet.source, packet.destination]).filter(Boolean)).size
  const totalBytes = packets.reduce((sum, packet) => sum + (Number(packet.length) || 0), 0)
  const destinationPortCounts = packets.reduce<Record<string, number>>((counts, packet) => {
    const port = packet.destinationPort
    if (port) counts[port] = (counts[port] ?? 0) + 1
    return counts
  }, {})
  const topPorts = Object.entries(destinationPortCounts).sort((a, b) => b[1] - a[1]).slice(0, 5)
  const tcpPortFanout = packets.reduce<Record<string, Set<string>>>((groups, packet) => {
    if (packet.protocol.toUpperCase().includes('TCP') && packet.destination && packet.destinationPort) {
      groups[packet.destination] ??= new Set<string>()
      groups[packet.destination]!.add(packet.destinationPort)
    }
    return groups
  }, {})
  const scanLikePeers = Object.entries(tcpPortFanout).filter(([, ports]) => ports.size >= 6)
  const unknownCount = packets.filter(packet => !packet.protocol || packet.protocol === 'Unknown').length
  const protocolPacketCount = (pattern: RegExp) => packets.filter(packet => pattern.test(packet.protocol || '')).length
  const dnsPacketCount = protocolPacketCount(/\bDNS\b/i)
  const tlsPacketCount = protocolPacketCount(/\bTLS\b|SSL/i)
  const httpPacketCount = protocolPacketCount(/\bHTTP\b/i)
  const dnsCorrelations = dnsDataAvailable
    ? Array.from(new Map(packets.filter(packet => packet.dnsQueryName && packet.dnsAnswerIp)
      .map(packet => [packet.dnsQueryName + '|' + packet.dnsAnswerIp, { domain: packet.dnsQueryName!, address: packet.dnsAnswerIp! }])).values())
    : []
  const dnsCorrelationRows = dnsCorrelations.map(item => ({
    ...item,
    observedPackets: packets.filter(packet => packet.source === item.address || packet.destination === item.address).length,
  }))
  const evidenceTimeline = buildNetworkEvidenceTimeline(packets, dnsDataAvailable, 30)
  const investigationAlerts = [
    ...scanLikePeers.map(([peer, ports]) => ({
      id: 'port-fanout-' + peer, severity: 'Review', title: 'Multi-port TCP activity',
      evidence: peer + ' appears as the destination for ' + ports.size + ' distinct TCP destination ports in the current sample.',
      rationale: 'A broad port fan-out can occur during authorized inventory, monitoring, or troubleshooting; it is not proof of scanning or compromise.',
      action: 'Confirm the source device, initiating application, authorization, and any scheduled maintenance.',
    })),
    ...(unknownCount > 0 ? [{
      id: 'unknown-protocols', severity: 'Info', title: 'Unclassified protocol records',
      evidence: unknownCount + ' records have an Unknown or empty protocol label.',
      rationale: 'This can reflect capture truncation, unsupported dissectors, or incomplete decoding rather than suspicious traffic.',
      action: 'Check capture completeness and available protocol dissectors before interpreting these records.',
    }] : []),
    ...dnsCorrelationRows.filter(item => item.observedPackets >= 5).map(item => ({
      id: 'dns-endpoint-' + item.domain + '-' + item.address, severity: 'Context', title: 'DNS-resolved endpoint with repeated traffic',
      evidence: item.domain + ' was observed resolving to ' + item.address + '; ' + item.observedPackets + ' packet records in the sample involve that address.',
      rationale: 'Repeated traffic to a resolved address is normal for many applications. Shared hosting, CDNs, and changing DNS answers can complicate attribution.',
      action: 'Compare the domain, address, timing, and application context with an expected baseline.',
    })),
  ]
  const reviewedAlertCount = investigationAlerts.filter(alert => reviewedAlertIds.includes(alert.id)).length
  const unreviewedAlertCount = investigationAlerts.length - reviewedAlertCount
  const alertSeverityCounts = investigationAlerts.reduce<Record<string, number>>((counts, alert) => {
    counts[alert.severity] = (counts[alert.severity] ?? 0) + 1
    return counts
  }, {})
  const visibleInvestigationAlerts = investigationAlerts.filter(alert => {
    if (alertFilter === 'unreviewed') return !reviewedAlertIds.includes(alert.id)
    if (alertFilter === 'all') return true
    return alert.severity === alertFilter
  })
  const availableProtocols = Array.from(new Set(packets.map(packet => packet.protocol || 'Unknown'))).sort()
  const normalizedSearch = searchText.trim().toLowerCase()
  const filteredPackets = packets.filter(packet => {
    const protocol = packet.protocol || 'Unknown'
    if (protocolFilter !== 'all' && protocol !== protocolFilter) return false
    if (!normalizedSearch) return true
    return [packet.time, packet.source, packet.destination, packet.sourcePort, packet.destinationPort, protocol, packet.length, packet.dnsQueryName || '', packet.dnsAnswerIp || '']
      .some(value => value.toLowerCase().includes(normalizedSearch))
  })

  // Group the bounded in-memory sample into directional conversations. This is
  // a metadata timeline, not TCP stream reassembly or payload inspection.
  const connectionTimeline = Object.values(packets.reduce<Record<string, {
    key: string; source: string; destination: string; protocol: string;
    sourcePort: string; destinationPort: string; firstSeen: string;
    lastSeen: string; packets: number; bytes: number;
  }>>((groups, packet) => {
    const protocol = packet.protocol || 'Unknown'
    const key = [packet.source, packet.sourcePort, packet.destination, packet.destinationPort, protocol].join('|')
    const existing = groups[key]
    if (existing) {
      existing.packets += 1
      existing.bytes += Number(packet.length) || 0
      if (packet.time && (!existing.firstSeen || packet.time < existing.firstSeen)) existing.firstSeen = packet.time
      if (packet.time && packet.time > existing.lastSeen) existing.lastSeen = packet.time
    } else {
      groups[key] = {
        key, source: packet.source, destination: packet.destination, protocol,
        sourcePort: packet.sourcePort, destinationPort: packet.destinationPort,
        firstSeen: packet.time, lastSeen: packet.time, packets: 1,
        bytes: Number(packet.length) || 0,
      }
    }
    return groups
  }, {})).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).slice(0, 12)

  // Endpoint history is derived from the bounded in-memory packet metadata.
  const endpointHistory = Object.values(packets.reduce<Record<string, {
    address: string; sourceCount: number; destinationCount: number;
    firstSeen: string; lastSeen: string; bytes: number;
    protocols: Set<string>; ports: Set<string>;
  }>>((groups, packet) => {
    const protocol = packet.protocol || 'Unknown'
    const frameBytes = Number(packet.length) || 0
    const observe = (address: string, role: 'source' | 'destination', port: string) => {
      if (!address) return
      const entry = groups[address] ?? (groups[address] = {
        address, sourceCount: 0, destinationCount: 0,
        firstSeen: packet.time, lastSeen: packet.time, bytes: 0,
        protocols: new Set<string>(), ports: new Set<string>(),
      })
      if (role === 'source') entry.sourceCount += 1
      else entry.destinationCount += 1
      entry.bytes += frameBytes
      entry.protocols.add(protocol)
      if (port) entry.ports.add(port)
      if (packet.time && (!entry.firstSeen || packet.time < entry.firstSeen)) entry.firstSeen = packet.time
      if (packet.time && packet.time > entry.lastSeen) entry.lastSeen = packet.time
    }
    observe(packet.source, 'source', packet.sourcePort)
    observe(packet.destination, 'destination', packet.destinationPort)
    return groups
  }, {})).sort((a, b) => (b.sourceCount + b.destinationCount) - (a.sourceCount + a.destinationCount)).slice(0, 20)

  const refresh = async () => {
    setError('')
    try {
      const found = await window.abyss.netcapture.listInterfaces()
      setInterfaces(found)
      if (!selected && found.length) setSelected(found[0]!.id)
      if (!found.length) setMessage('No capture interfaces were detected.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  useEffect(() => {
    void refresh()
    const statusRequest = captureStatusRequestRef.current
    void window.abyss.netcapture.status().then(status => {
      if (statusRequest === captureStatusRequestRef.current) setRunning(status.running)
    }).catch(() => undefined)
    void window.abyss.netcapture.listCases().then(setSavedCases).catch(() => undefined)
  }, [])

  // Keep analyst notes available when the user leaves and reopens the lab.
  useEffect(() => {
    try {
      localStorage.setItem(INVESTIGATION_NOTES_KEY, JSON.stringify({ title: caseTitle, observations: caseNotes, nextSteps }))
    } catch {
      setMessage('Could not save investigation notes in this app profile. Export the case summary to keep a copy.')
    }
  }, [caseTitle, caseNotes, nextSteps])

  // Subscriptions are owned by this screen and removed when it closes.
  useEffect(() => {
    const offPacket = window.abyss.netcapture.onPacket(packet => {
      if (packet.dnsQueryName || packet.dnsAnswerIp) setDnsDataAvailable(true)
      if (captureStarting.current) {
        pendingStartPackets.current = [...pendingStartPackets.current.slice(-149), packet]
        return
      }
      setPackets(current => [...current.slice(-149), packet])
    })
    const offStopped = window.abyss.netcapture.onStopped(text => {
      if (captureStarting.current) {
        stoppedDuringStart.current = text
        return
      }
      setRunning(false)
      setBusy(false)
      setMessage(text)
    })
    return () => { offPacket(); offStopped(); void window.abyss.netcapture.stop().catch(() => undefined) }
  }, [])

  const exportInvestigation = () => {
    const header = ['Time', 'Source', 'Destination', 'Protocol', 'Source port', 'Destination port', 'Frame bytes', ...(dnsDataAvailable ? ['DNS query name (opt-in)', 'DNS answer IP (opt-in)'] : [])]
    const rows = filteredPackets.map(packet => [
      packet.time, packet.source, packet.destination, packet.protocol,
      packet.sourcePort, packet.destinationPort, packet.length,
      ...(dnsDataAvailable ? [packet.dnsQueryName || '', packet.dnsAnswerIp || ''] : []),
    ])
    const csv = [header, ...rows].map(row => row.map(value => csvCell(String(value ?? ''))).join(',')).join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'wicked-ai-network-investigation.csv'
    anchor.click()
    URL.revokeObjectURL(url)
    setMessage(`Exported ${rows.length} filtered metadata records. No packet payloads are included.`)
  }

  const exportCaseReport = () => {
    const report = [
      'Wicked AI — Network Investigation Summary',
      '========================================',
      '',
      'Case: ' + (caseTitle.trim() || 'Untitled investigation'),
      'Generated: ' + new Date().toISOString(),
      'Data source: ' + dataSource,
      ...(captureProvenance ? [
        'Source file SHA-256: ' + captureProvenance.sha256,
        'Source file size: ' + captureProvenance.sizeBytes + ' bytes',
        'Source file modified: ' + captureProvenance.modifiedAt,
        'Capture imported: ' + captureProvenance.importedAt,
      ] : ['Source file SHA-256: unavailable (live capture or no saved capture imported)']),
      'Capture state: ' + (running ? 'Active' : 'Stopped'),
      'Records in current sample: ' + packets.length,
      'Records matching current filters: ' + filteredPackets.length,
      'Unique endpoints: ' + peerCount,
      'Metadata bytes: ' + totalBytes,
      'DNS-labeled packets: ' + dnsPacketCount,
      'TLS/SSL-labeled packets: ' + tlsPacketCount,
      'HTTP-labeled packets: ' + httpPacketCount,
      'Investigation alerts generated: ' + investigationAlerts.length,
      'Alerts marked reviewed: ' + reviewedAlertCount,
      'Alerts not yet reviewed: ' + unreviewedAlertCount,
      'Alert severity counts: Review=' + (alertSeverityCounts.Review ?? 0) +
        ', Info=' + (alertSeverityCounts.Info ?? 0) +
        ', Context=' + (alertSeverityCounts.Context ?? 0),
      ...(investigationAlerts.length ? [
        'Investigation alerts (all severities; independent of the on-screen filter):',
        ...investigationAlerts.flatMap(alert => [
          '- [' + alert.severity + '] ' + alert.title,
          '  Evidence: ' + alert.evidence,
          '  Analyst review: ' + (reviewedAlertIds.includes(alert.id) ? 'Marked reviewed' : 'Not yet reviewed'),
          '  Why it matters: ' + alert.rationale,
          '  Next check: ' + alert.action,
        ]),
      ] : ['Investigation alerts: none generated by current local rules']),
      'DNS domain-to-answer correlations: ' + dnsCorrelationRows.length,
      'Chronological evidence events included: ' + evidenceTimeline.length,
      ...(evidenceTimeline.length ? [
        'Chronological evidence timeline (metadata only; newest 30 events):',
        ...evidenceTimeline.map(event => '- ' + event.time + ' | ' + event.source + ':' + event.sourcePort + ' -> ' + event.destination + ':' + event.destinationPort + ' | ' + event.protocol + ' | ' + event.bytes + ' bytes' + (event.dnsDomain ? ' | DNS context: ' + event.dnsDomain + ' -> ' + event.dnsAnswerIp : '')),
      ] : ['Chronological evidence timeline: no packet events in the current sample']),
      ...(dnsDataAvailable ? ['DNS correlations:',  ...dnsCorrelationRows.map(item => '- ' + item.domain + ' -> ' + item.address + ' (matching endpoint packets in sample: ' + item.observedPackets + ')')] : []),
      'DNS fields retained in this sample: ' + (dnsDataAvailable ? 'Yes — analyst opt-in enabled' : 'No decoded DNS fields retained'),
      ...(dnsDataAvailable ? ['DNS query names observed:',  ...Array.from(new Set(packets.map(packet => packet.dnsQueryName).filter((name): name is string => Boolean(name)))).map(name => '- ' + name)] : []),
      '',
      'Top protocols:',
      ...(topProtocols.length ? topProtocols.map(([name, count]) => '- ' + name + ': ' + count) : ['- No records']),
      '',
      'Top destination ports:',
      ...(topPorts.length ? topPorts.map(([port, count]) => '- ' + port + ': ' + count) : ['- No records']),
      '',
      'Analyst notes:',
      caseNotes.trim() || '(No notes entered)',
      '',
      'Recommended follow-up:',
      nextSteps.trim() || '(No follow-up entered)',
      '',
      'Recent connection summaries:',
      ...(connectionTimeline.length ? connectionTimeline.map(flow =>
        '- ' + flow.lastSeen + ' | ' + flow.source + ':' + flow.sourcePort + ' -> ' +
        flow.destination + ':' + flow.destinationPort + ' | ' + flow.protocol +
        ' | ' + flow.packets + ' packets | ' + flow.bytes + ' bytes'
      ) : ['- No conversation summaries']),
      '',
      'Scope and limitations:',
      '- Summary uses packet metadata only; no payload contents are included.',
      '- Conversation groups are directional summaries, not reconstructed sessions.',
      '- Automated traffic signals are leads for review, not proof of malicious activity.',
      '- Validate device ownership, authorization, application context, and known-good baselines.',
      '',
    ].join('\n')
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'wicked-ai-investigation-summary.txt'
    anchor.click()
    URL.revokeObjectURL(url)
    setMessage('Investigation summary exported. Notes remain in this screen only.')
  }

  const saveInvestigationCase = async () => {
    if (!packets.length || savingCase) return
    setSavingCase(true)
    setError('')
    setMessage('')
    try {
      const summary = [
        'Data source: ' + dataSource,
        'Capture state at save: ' + (running ? 'Active snapshot' : 'Stopped'),
        'Packet metadata records in current sample: ' + packets.length,
        'Records matching current filters: ' + filteredPackets.length,
        'Unique endpoints: ' + peerCount,
        'Metadata frame bytes: ' + totalBytes,
        'DNS-labeled packets: ' + dnsPacketCount,
        'TLS/SSL-labeled packets: ' + tlsPacketCount,
        'HTTP-labeled packets: ' + httpPacketCount,
        'Investigation alerts: ' + investigationAlerts.length + ' (' + reviewedAlertCount + ' reviewed, ' + unreviewedAlertCount + ' unreviewed)',
        ...investigationAlerts.map(alert => '- [' + alert.severity + '] ' + alert.title + ': ' + alert.evidence + ' — ' + alert.rationale),
        'Top protocols: ' + (topProtocols.map(([name, count]) => name + ' (' + count + ')').join(', ') || 'none'),
        'Top destination ports: ' + (topPorts.map(([port, count]) => port + ' (' + count + ')').join(', ') || 'none'),
        'DNS fields retained: ' + (dnsDataAvailable ? 'Yes, analyst opt-in enabled' : 'No'),
        'Limitations: metadata-only evidence; alerts are leads, not proof of malicious activity; connection groups are directional summaries.',
      ].join('\n')
      const timeline = evidenceTimeline.map(event =>
        event.time + ' | ' + event.source + ':' + event.sourcePort + ' -> ' + event.destination + ':' + event.destinationPort +
        ' | ' + event.protocol + ' | ' + event.bytes + ' bytes' +
        (event.dnsDomain ? ' | DNS: ' + event.dnsDomain + ' -> ' + event.dnsAnswerIp : '')
      ).join('\n')
      const result = await window.abyss.netcapture.saveCase({
        id: 'net-' + crypto.randomUUID().replace(/-/g, '').slice(0, 16),
        title: caseTitle.trim() || 'Network investigation',
        sourceFileName: captureProvenance?.fileName || (running ? 'Live capture snapshot' : 'Network metadata sample'),
        ...(captureProvenance ? {
          sourceSha256: captureProvenance.sha256,
          sourceSizeBytes: captureProvenance.sizeBytes,
          sourceModifiedAt: captureProvenance.modifiedAt,
          importedAt: captureProvenance.importedAt,
        } : {}),
        packetCount: packets.length,
        summary,
        timeline,
        analystNotes: [
          'Observations:',
          caseNotes.trim() || '(No analyst observations entered)',
          '',
          'Recommended follow-up:',
          nextSteps.trim() || '(No follow-up entered)',
        ].join('\n'),
      })
      const cases = await window.abyss.netcapture.listCases()
      setSavedCases(cases)
      setMessage('Saved "' + result.title + '" as a persistent investigation case. Case ID: ' + result.id + '. The original capture was not copied or modified.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingCase(false)
    }
  }

  const openSavedCase = async (id: string) => {
    setCaseActionBusy(true); setError(''); setCaseVerification(null)
    try { setCaseDetail(await window.abyss.netcapture.readCase(id)); setCaseNoteDraft('') }
    catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setCaseActionBusy(false) }
  }

  const appendSavedCaseNote = async () => {
    if (!caseDetail || !caseNoteDraft.trim() || caseActionBusy) return
    setCaseActionBusy(true); setError('')
    try {
      const result = await window.abyss.netcapture.appendCaseNote(caseDetail.id, caseNoteDraft)
      setCaseDetail(current => current ? { ...current, analystNotes: result.analystNotes, report: result.report } : current)
      setCaseNoteDraft('')
      setCaseVerification(null)
      setMessage('Dated analyst note appended to ' + caseDetail.id + '.')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setCaseActionBusy(false) }
  }

  const verifySavedCase = async (id: string) => {
    setCaseActionBusy(true); setError('')
    try {
      const result = await window.abyss.netcapture.verifyCase(id)
      setCaseVerification(result)
      setMessage(result.valid ? 'Saved case integrity checks passed.' : 'Saved case integrity verification found a problem or a legacy case without a manifest.')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setCaseActionBusy(false) }
  }

  const exportSavedCase = async (id: string) => {
    setCaseActionBusy(true); setError('')
    try {
      const result = await window.abyss.netcapture.exportCase(id)
      const url = URL.createObjectURL(new Blob([result.content], { type: 'application/json;charset=utf-8' }))
      const anchor = document.createElement('a')
      anchor.href = url; anchor.download = result.fileName; anchor.click()
      URL.revokeObjectURL(url)
      setMessage('Exported complete metadata-only case package: ' + result.fileName)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setCaseActionBusy(false) }
  }

  const importCapture = async () => {
    captureStatusRequestRef.current += 1
    setBusy(true); setError(''); setMessage('')
    try {
      const result = await window.abyss.netcapture.importFile(includeDnsNames)
      if (!result) return
      setPackets(result.packets.slice(-150))
      setDnsDataAvailable(result.packets.some(packet => Boolean(packet.dnsQueryName || packet.dnsAnswerIp)))
      setReviewedAlertIds([])
      setSelectedPacket(null)
      setSearchText('')
      setProtocolFilter('all')
      setCaptureProvenance({ fileName: result.fileName, importedAt: result.importedAt, ...result.provenance })
      setDataSource('Imported PCAP/PCAPNG: ' + result.fileName)
      setMessage(result.packets.length
        ? `Imported ${result.fileName}: ${result.packets.length} real packet metadata records read (up to 500); the latest 150 are retained in this live sample.`
        : `No packet metadata records could be decoded from ${result.fileName}. Check that the capture contains supported traffic and TShark can read it.`)
      setRunning(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally { setBusy(false) }
  }

  const start = async () => {
    captureStatusRequestRef.current += 1
    setBusy(true); setError(''); setMessage('')
    captureStarting.current = true
    pendingStartPackets.current = []
    stoppedDuringStart.current = null
    try {
      await window.abyss.netcapture.start(selected, includeDnsNames)
      // Keep packets that arrived between process launch and IPC acknowledgement.
      const firstPackets = pendingStartPackets.current.slice(-150)
      setPackets(firstPackets)
      pendingStartPackets.current = []
      captureStarting.current = false
      setDnsDataAvailable(firstPackets.some(packet => Boolean(packet.dnsQueryName || packet.dnsAnswerIp)))
      const earlyStopMessage = stoppedDuringStart.current
      stoppedDuringStart.current = null
      setReviewedAlertIds([])
      setSelectedPacket(null)
      setSearchText('')
      setProtocolFilter('all')
      setCaptureProvenance(null)
      setDataSource('Live local interface: ' + (interfaces.find(item => item.id === selected)?.name || selected))
      setRunning(!earlyStopMessage)
      if (earlyStopMessage) setMessage(earlyStopMessage)
    } catch (e) {
      captureStarting.current = false
      pendingStartPackets.current = []
      stoppedDuringStart.current = null
      setError(e instanceof Error ? e.message : String(e))
    } finally { setBusy(false) }
  }
  const stop = async () => {
    captureStatusRequestRef.current += 1
    setBusy(true)
    setError('')
    try {
      await window.abyss.netcapture.stop()
      // The stopped event confirms TShark has actually exited. Keep the UI in
      // the running state until then so another capture cannot race shutdown.
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  const clearCaptureResults = () => {
    if (running || busy) return
    setPackets([])
    setDnsDataAvailable(false)
    setSelectedPacket(null)
    setReviewedAlertIds([])
    setSearchText('')
    setProtocolFilter('all')
    setCaptureProvenance(null)
    setDataSource('No real capture loaded yet')
    setMessage('Current packet sample, alert reviews, and filters cleared.')
    setError('')
  }

  return (
    <section className="mx-auto w-full max-w-[850px]">
      <button type="button" onClick={onBack} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to training</button>
      <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI · Local lab</p>
      <h3 className="mb-1 mt-1 text-lg font-semibold text-fg">Live network traffic</h3>
      <p className="mb-3 rounded-lg border border-line bg-primary px-3 py-2 text-[10px] text-fg-2">Data source: <span className="font-semibold text-fg">{dataSource}</span></p>
      {captureProvenance && <div className="mb-3 rounded-xl border border-line bg-primary p-3">
        <div className="mb-2 flex items-center justify-between gap-2"><h4 className="m-0 text-xs font-semibold text-fg">Imported evidence provenance</h4><span className="rounded-full border border-emerald-500/30 px-2 py-0.5 text-[9px] text-emerald-300">SHA-256 recorded</span></div>
        <p className="m-0 break-all font-mono text-[10px] leading-relaxed text-fg-2">{captureProvenance.sha256}</p>
        <p className="mb-0 mt-2 text-[10px] text-fg-3">{captureProvenance.fileName} · {captureProvenance.sizeBytes.toLocaleString()} bytes · imported {new Date(captureProvenance.importedAt).toLocaleString()}</p>
      </div>}
      <p className="mb-3 text-xs leading-relaxed text-fg-3">Reads actual packet metadata from a network interface or imported capture. Packet payloads are not collected. Only capture networks and devices you own or are authorized to monitor.</p>
      <label className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-fg-2">
        <input type="checkbox" checked={includeDnsNames} disabled={running || busy} onChange={event => { setIncludeDnsNames(event.target.checked); if (!event.target.checked) { setDnsDataAvailable(false); setPackets(current => current.map(packet => { const { dnsQueryName: _dns, dnsAnswerIp: _answer, ...safePacket } = packet; return safePacket })); setSelectedPacket(current => { if (!current) return null; const { dnsQueryName: _dns, dnsAnswerIp: _answer, ...safePacket } = current; return safePacket }) } }} className="mt-0.5 accent-current" />
        <span><strong className="text-fg">Allow DNS query-name collection (optional).</strong> DNS query names and DNS answer IP addresses can reveal browsing and app activity. Off by default. When enabled, TShark extracts these decoded DNS fields only; it does not collect packet payloads. Turning this off clears both fields from the current on-screen sample. Turning it on applies to the next live capture or PCAP import; re-import a file to collect DNS fields from it.</span>
      </label>
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-primary p-3">
        <select aria-label="Capture interface" value={selected} onChange={event => setSelected(event.target.value)} disabled={running || busy} className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg">
          {interfaces.map(item => <option key={item.id} value={item.id}>{item.id}. {item.name}</option>)}
        </select>
        <button type="button" onClick={() => void refresh()} disabled={running || busy} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Refresh</button>
        <button type="button" onClick={() => void importCapture()} disabled={running || busy} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Import PCAP/PCAPNG</button>
        {!running ? <button type="button" onClick={() => void start()} disabled={!selected || busy} className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">{busy ? 'Starting…' : 'Start capture'}</button> : <button type="button" onClick={() => void stop()} disabled={busy} className="rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white">{busy ? 'Stopping…' : 'Stop capture'}</button>}
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
      {message && <p role="status" className="mb-3 rounded-lg border border-line bg-primary p-3 text-xs text-fg-2">{message}</p>}
      <div className="mb-3 flex items-center justify-between text-xs text-fg-3"><span>{dataSource.startsWith('Imported PCAP/PCAPNG:') ? 'Offline capture imported' : running ? 'Live capture active' : dataSource === 'No real capture loaded yet' ? 'No capture loaded' : 'Live capture stopped'}</span><span>{packets.length} recent packets · max 150 shown</span></div>
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {[{ label: 'Packets in sample', value: packets.length.toLocaleString() }, { label: 'Metadata volume', value: totalBytes.toLocaleString() + ' B' }, { label: 'Unique endpoints', value: peerCount.toLocaleString() }, { label: 'Protocols seen', value: Object.keys(protocolCounts).length.toLocaleString() }].map(metric => <div key={metric.label} className="rounded-xl border border-line bg-primary p-3"><p className="m-0 text-[10px] text-fg-3">{metric.label}</p><p className="mb-0 mt-1 text-lg font-semibold tabular-nums text-fg">{metric.value}</p></div>)}
      </div>
      <div className="mb-4 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl border border-line bg-primary p-3">
          <h4 className="mb-3 mt-0 text-xs font-semibold text-fg">Protocol distribution</h4>
          {topProtocols.length ? <div className="grid gap-2">{topProtocols.map(([name, count]) => <div key={name}><div className="mb-1 flex justify-between gap-2 text-[10px]"><span className="truncate text-fg-2">{name}</span><span className="tabular-nums text-fg-3">{count}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-hover"><div className="h-full rounded-full bg-accent" style={{ width: `${(count / packets.length) * 100}%` }} /></div></div>)}</div> : <p className="m-0 text-xs text-fg-3">Protocol counts appear when packets arrive.</p>}
        </div>
        <div className="rounded-xl border border-line bg-primary p-3">
          <h4 className="mb-3 mt-0 text-xs font-semibold text-fg">Destination ports</h4>
          {topPorts.length ? <div className="grid gap-2">{topPorts.map(([port, count]) => <div key={port} className="flex items-center justify-between text-[11px]"><span className="font-mono text-fg-2">{port}</span><span className="tabular-nums text-fg-3">{count} packets</span></div>)}</div> : <p className="m-0 text-xs text-fg-3">Port counts appear when TCP/UDP packets arrive.</p>}
        </div>
      </div>
      {dnsDataAvailable && <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <h4 className="mb-2 mt-0 text-xs font-semibold text-fg">DNS query names (opt-in)</h4>
        {Array.from(new Set(packets.map(packet => packet.dnsQueryName).filter((name): name is string => Boolean(name)))).length
          ? <ul className="m-0 grid gap-1 pl-4 text-[11px] text-fg-2">{Array.from(new Set(packets.map(packet => packet.dnsQueryName).filter((name): name is string => Boolean(name)))).map(name => <li key={name} className="break-all font-mono">{name}</li>)}</ul>
          : <p className="m-0 text-[11px] text-fg-3">No DNS query names were decoded in the current sample. This can mean no DNS queries were captured or the traffic uses encrypted DNS.</p>}
        <p className="mb-0 mt-2 text-[10px] text-fg-3">Names are retained only in the current in-memory sample and included in exports while DNS data remains enabled for this sample.</p>
      </div>}
      {dnsDataAvailable && <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <h4 className="mb-2 mt-0 text-xs font-semibold text-fg">DNS domain-to-IP evidence</h4>
        {dnsCorrelationRows.length ? <div className="grid gap-2">{dnsCorrelationRows.map(item => <div key={item.domain + '|' + item.address} className="rounded-lg border border-line bg-panel p-2"><p className="m-0 break-all font-mono text-[11px] text-fg">{item.domain}</p><p className="mb-0 mt-1 break-all font-mono text-[11px] text-fg-2">→ {item.address}</p><p className="mb-0 mt-1 text-[10px] text-fg-3">{item.observedPackets} packet(s) in this sample used this IP as a source or destination</p></div>)}</div>
          : <p className="m-0 text-[11px] text-fg-3">No DNS response containing both a query name and A/AAAA answer was decoded in this sample. The capture may contain queries only, encrypted DNS, or responses outside the current sample.</p>}
        <p className="mb-0 mt-2 text-[10px] text-fg-3">Correlation is a direct match against decoded DNS answer addresses and observed packet endpoints. It does not prove that a process contacted a domain or that the destination is malicious.</p>
      </div>}
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fg">Correlated evidence timeline</h4>
          <span className="text-[10px] text-fg-3">Newest {evidenceTimeline.length} of {packets.length} sample records</span>
        </div>
        {evidenceTimeline.length ? <ol className="m-0 grid gap-2 border-l border-line pl-4">
          {evidenceTimeline.map((event, index) => <li key={event.time + '|' + event.source + '|' + event.destination + '|' + index} className="relative rounded-lg border border-line bg-panel p-2">
            <p className="m-0 text-[10px] font-semibold tabular-nums text-fg-3">{event.time}</p>
            <p className="mb-1 mt-1 text-[11px] font-semibold text-fg">{event.summary}</p>
            <p className="m-0 break-all font-mono text-[10px] text-fg-2">{event.source}:{event.sourcePort} → {event.destination}:{event.destinationPort}</p>
            <p className="mb-0 mt-1 text-[10px] text-fg-3">{event.protocol} · {event.bytes} frame bytes</p>
          </li>)}
        </ol> : <p className="m-0 text-[11px] text-fg-3">Load a capture to build a chronological evidence view from packet metadata.</p>}
        <p className="mb-0 mt-2 text-[10px] leading-relaxed text-fg-3">DNS labels appear only when optional DNS collection is enabled. Address matches show correlation in this sample, not proof of which process made a connection or who controlled a destination.</p>
      </div>
      <h4 className="mb-2 mt-0 text-xs font-semibold text-fg">Protocol evidence from this capture</h4>
        <div className="grid grid-cols-3 gap-2">
          {[{ label: 'DNS', count: dnsPacketCount }, { label: 'TLS / SSL', count: tlsPacketCount }, { label: 'HTTP', count: httpPacketCount }].map(item => <div key={item.label} className="rounded-lg border border-line bg-panel p-2"><p className="m-0 text-[10px] text-fg-3">{item.label}</p><p className="mb-0 mt-1 text-base font-semibold tabular-nums text-fg">{item.count}</p></div>)}
        </div>
        <p className="mb-0 mt-2 text-[10px] leading-relaxed text-fg-3">Counts come from TShark's decoded protocol labels in the selected real capture. DNS names and packet payloads are not collected. Protocol counts alone do not establish risk.</p>
      </div>
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <h4 className="mb-2 mt-0 text-xs font-semibold text-fg">Explainable traffic signals</h4>
        {scanLikePeers.length ? <div className="grid gap-2">{scanLikePeers.map(([peer, ports]) => <p key={peer} className="m-0 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[11px] leading-relaxed text-fg-2"><strong className="text-amber-300">Scan-like pattern to {peer}:</strong> {ports.size} distinct TCP destination ports appear in the recent sample. This can also be authorized inventory or health checking; verify device, process, and maintenance context.</p>)}</div> : <p className="m-0 text-[11px] leading-relaxed text-fg-3">No scan-like multi-port pattern detected in the current sample. {unknownCount ? `${unknownCount} packets have an unknown protocol label; verify capture decoding and application context.` : 'A quiet signal panel is not proof that a network is safe.'}</p>}
        <p className="mb-0 mt-2 text-[10px] text-fg-3">Signals use only the latest {packets.length} displayed packet records. They are investigation leads, not threat verdicts.</p>
      </div>
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fg">Investigation alerts</h4>
          <span className="text-[10px] text-fg-3">{investigationAlerts.length} signals · {reviewedAlertCount} reviewed · {unreviewedAlertCount} unreviewed</span>
        </div>
        <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-fg-3" aria-label="Alert counts by severity">
          <span>Review: {alertSeverityCounts.Review ?? 0}</span>
          <span>Info: {alertSeverityCounts.Info ?? 0}</span>
          <span>Context: {alertSeverityCounts.Context ?? 0}</span>
        </div>
        <div className="mb-3 flex flex-wrap gap-2" aria-label="Filter investigation alerts">
          {(['all', 'unreviewed', 'Review', 'Info', 'Context'] as const).map(filter => <button key={filter} type="button" aria-pressed={alertFilter === filter} onClick={() => setAlertFilter(filter)} className={`rounded-lg border px-3 py-1.5 text-[10px] ${alertFilter === filter ? 'border-accent bg-accent-soft text-accent-light' : 'border-line text-fg-3 hover:bg-hover'}`}>{filter === 'all' ? 'All' : filter === 'unreviewed' ? `Unreviewed (${unreviewedAlertCount})` : filter}</button>)}
        </div>
        {visibleInvestigationAlerts.length ? <div className="grid gap-2">
          {visibleInvestigationAlerts.map(alert => <article key={alert.id} className="rounded-lg border border-line bg-panel p-3">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-line px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-fg-2">{alert.severity}</span>
              <strong className="text-[11px] text-fg">{alert.title}</strong>
            </div>
            <p className="mb-1 text-[11px] leading-relaxed text-fg-2"><strong>Evidence:</strong> {alert.evidence}</p>
            <p className="mb-1 text-[11px] leading-relaxed text-fg-3"><strong>Why it matters:</strong> {alert.rationale}</p>
            <p className="m-0 text-[11px] leading-relaxed text-fg-3"><strong>Next check:</strong> {alert.action}</p>
            <div className="mt-2 flex justify-end">
              <button type="button" aria-pressed={reviewedAlertIds.includes(alert.id)} onClick={() => setReviewedAlertIds(current => current.includes(alert.id) ? current.filter(id => id !== alert.id) : [...current, alert.id])} className="rounded-lg border border-line px-3 py-1.5 text-[10px] text-fg-2 hover:bg-hover">{reviewedAlertIds.includes(alert.id) ? 'Reviewed · Undo' : 'Mark reviewed'}</button>
            </div>
          </article>)}
        </div> : <p className="m-0 text-[11px] leading-relaxed text-fg-3">No alerts match this filter. Choose another severity or All. A quiet alert panel does not mean the network is safe.</p>}
        <p className="mb-0 mt-2 text-[10px] text-fg-3">Alerts are local heuristics based on the latest in-memory sample. They are not threat-intelligence verdicts and do not transmit addresses to an external service.</p>
      </div>
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fg">Endpoint history</h4>
          <span className="text-[10px] text-fg-3">Top 20 observed endpoints · current sample only</span>
        </div>
        {endpointHistory.length ? <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-[10px]">
            <thead className="text-fg-3"><tr>{['Endpoint', 'Source records', 'Destination records', 'Protocols', 'Ports', 'First seen', 'Last seen', 'Bytes'].map(label => <th key={label} className="px-2 py-2 font-semibold">{label}</th>)}</tr></thead>
            <tbody>{endpointHistory.map(endpoint => <tr key={endpoint.address} className="border-t border-line">
              <td className="whitespace-nowrap px-2 py-2 font-mono text-fg">{endpoint.address}</td>
              <td className="px-2 py-2 tabular-nums text-fg-2">{endpoint.sourceCount}</td>
              <td className="px-2 py-2 tabular-nums text-fg-2">{endpoint.destinationCount}</td>
              <td className="px-2 py-2 text-fg-2">{Array.from(endpoint.protocols).join(', ')}</td>
              <td className="px-2 py-2 font-mono text-fg-2">{Array.from(endpoint.ports).sort((a, b) => Number(a) - Number(b)).join(', ') || '—'}</td>
              <td className="whitespace-nowrap px-2 py-2 font-mono text-fg-3">{endpoint.firstSeen || '—'}</td>
              <td className="whitespace-nowrap px-2 py-2 font-mono text-fg-3">{endpoint.lastSeen || '—'}</td>
              <td className="px-2 py-2 tabular-nums text-fg-2">{endpoint.bytes.toLocaleString()}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="m-0 text-[11px] text-fg-3">Endpoint history appears as packet metadata arrives or a capture is imported.</p>}
        <p className="mb-0 mt-2 text-[10px] leading-relaxed text-fg-3">Counts reflect appearances in the latest in-memory packet sample (maximum 150 records). Bytes are summed for each packet observed with the endpoint, so a packet contributes to both its source and destination endpoint totals. This is not a complete device inventory or reputation lookup.</p>
      </div>
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fg">Connection timeline</h4>
          <span className="text-[10px] text-fg-3">Top 12 recent conversations · metadata only</span>
        </div>
        {connectionTimeline.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-[10px]">
              <thead className="text-fg-3"><tr>{['Last seen', 'Source', 'Destination', 'Protocol', 'Packets', 'Bytes'].map(label => <th key={label} className="px-2 py-2 font-semibold">{label}</th>)}</tr></thead>
              <tbody>{connectionTimeline.map(flow => <tr key={flow.key} className="border-t border-line">
                <td className="whitespace-nowrap px-2 py-2 font-mono text-fg-3">{flow.lastSeen || '—'}</td>
                <td className="whitespace-nowrap px-2 py-2 font-mono text-fg-2">{flow.source || '—'}{flow.sourcePort ? ':' + flow.sourcePort : ''}</td>
                <td className="whitespace-nowrap px-2 py-2 font-mono text-fg-2">{flow.destination || '—'}{flow.destinationPort ? ':' + flow.destinationPort : ''}</td>
                <td className="px-2 py-2 font-semibold text-accent-light">{flow.protocol}</td>
                <td className="px-2 py-2 tabular-nums text-fg-2">{flow.packets}</td>
                <td className="px-2 py-2 tabular-nums text-fg-2">{flow.bytes.toLocaleString()}</td>
              </tr>)}</tbody>
            </table>
          </div>
        ) : <p className="m-0 text-[11px] text-fg-3">Conversation summaries appear as packet metadata arrives or a capture is imported.</p>}
        <p className="mb-0 mt-2 text-[10px] leading-relaxed text-fg-3">Conversations are grouped by direction, endpoints, ports, and protocol from the latest in-memory sample. This does not reconstruct sessions or inspect payloads.</p>
      </div>
      <div className="mb-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_190px]">
        <input aria-label="Search packet records" value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="Search IP, port, protocol, or timestamp…" className="min-w-0 rounded-lg border border-line bg-primary px-3 py-2 text-xs text-fg placeholder:text-fg-3" />
        <select aria-label="Filter by protocol" value={protocolFilter} onChange={event => setProtocolFilter(event.target.value)} className="rounded-lg border border-line bg-primary px-3 py-2 text-xs text-fg">
          <option value="all">All protocols</option>
          {availableProtocols.map(protocol => <option key={protocol} value={protocol}>{protocol}</option>)}
        </select>
      </div>
      <p className="mb-2 mt-0 text-[10px] text-fg-3">Showing {filteredPackets.length} of {packets.length} recent records.</p>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[680px] border-collapse text-left text-[11px]">
          <thead className="bg-hover text-fg-3"><tr>{['Time', 'Source', 'Destination', 'Protocol', 'Ports', 'Bytes'].map(label => <th key={label} className="px-3 py-2 font-semibold">{label}</th>)}</tr></thead>
          <tbody>{filteredPackets.length ? filteredPackets.slice().reverse().map((packet, index) => <tr key={`${packet.time}-${index}`} onClick={() => setSelectedPacket(packet)} className={`cursor-pointer border-t border-line ${selectedPacket === packet ? 'bg-accent-soft' : 'hover:bg-hover'}`}><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-3">{packet.time}</td><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-2">{packet.source || '—'}</td><td className="whitespace-nowrap px-3 py-2 font-mono text-fg-2">{packet.destination || '—'}</td><td className="px-3 py-2 font-semibold text-accent-light">{packet.protocol}</td><td className="px-3 py-2 text-fg-2">{packet.sourcePort || '—'} → {packet.destinationPort || '—'}</td><td className="px-3 py-2 text-fg-2">{packet.length || '—'}</td></tr>) : <tr><td colSpan={6} className="px-3 py-8 text-center text-fg-3">No matching records. Adjust the search or protocol filter, or start/import a capture.</td></tr>}</tbody>
        </table>
      </div>
      {selectedPacket && <div className="mt-4 rounded-xl border border-line bg-primary p-4"><p className="m-0 text-[10px] font-semibold uppercase tracking-widest text-accent-light">Guided protocol note</p><p className="mb-1 mt-2 text-sm font-semibold text-fg">{selectedPacket.protocol} · {selectedPacket.sourcePort || '—'} → {selectedPacket.destinationPort || '—'}</p><p className="m-0 text-xs leading-relaxed text-fg-2">{explainLivePacket(selectedPacket)}</p><p className="mb-0 mt-2 text-[10px] text-fg-3">This is general protocol guidance, not a maliciousness verdict.</p></div>}
      <div className="mb-4 rounded-xl border border-line bg-primary p-3">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="m-0 text-xs font-semibold text-fg">Investigation case notes</h4>
          <span className="text-[10px] text-fg-3">Auto-saved locally in this app profile</span>
        </div>
        <label className="mb-1 block text-[10px] text-fg-3" htmlFor="wicked-case-title">Case title</label>
        <input id="wicked-case-title" value={caseTitle} onChange={event => setCaseTitle(event.target.value)} maxLength={120} placeholder="e.g. Unexpected outbound connection" className="mb-3 w-full rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg" />
        <label className="mb-1 block text-[10px] text-fg-3" htmlFor="wicked-case-notes">Observations and evidence</label>
        <textarea id="wicked-case-notes" value={caseNotes} onChange={event => setCaseNotes(event.target.value)} maxLength={8000} rows={4} placeholder="Record what you observed, relevant timestamps, affected devices, and what is confirmed versus uncertain…" className="mb-3 w-full resize-y rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg placeholder:text-fg-3" />
        <label className="mb-1 block text-[10px] text-fg-3" htmlFor="wicked-case-next-steps">Follow-up actions</label>
        <textarea id="wicked-case-next-steps" value={nextSteps} onChange={event => setNextSteps(event.target.value)} maxLength={4000} rows={3} placeholder="List authorized checks, owners to contact, and what evidence is still needed…" className="w-full resize-y rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg placeholder:text-fg-3" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void saveInvestigationCase()} disabled={!packets.length || savingCase} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40">{savingCase ? 'Saving case…' : 'Save persistent case'}</button>
          <button type="button" onClick={exportCaseReport} className="rounded-lg border border-line px-3 py-2 text-xs font-semibold text-fg-2 hover:bg-hover">Export case summary (.txt)</button>
          <button type="button" onClick={() => { setCaseTitle('Network investigation'); setCaseNotes(''); setNextSteps('') }} disabled={!caseNotes && !nextSteps && caseTitle === 'Network investigation'} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Clear notes</button>
        </div>
        <p className="mb-0 mt-2 text-[10px] leading-relaxed text-fg-3">Notes are saved locally in this app profile. Persistent cases store a snapshot of packet metadata, provenance, timeline, and notes under the app data folder; raw PCAP/PCAPNG files and packet payloads are never copied.</p>
        <div className="mt-3 rounded-lg border border-line bg-panel p-3">
          <div className="mb-2 flex items-center justify-between gap-2"><h5 className="m-0 text-[11px] font-semibold text-fg">Saved investigation cases</h5><span className="text-[10px] text-fg-3">{savedCases.length} saved</span></div>
          {savedCases.length ? <div className="grid gap-2">{savedCases.slice(0, 8).map(item => <div key={item.id} className="rounded-md border border-line px-2 py-2"><p className="m-0 text-[11px] font-medium text-fg">{item.title}</p><p className="mb-2 mt-1 break-all font-mono text-[9px] text-fg-3">{item.id} · {item.packetCount} packet records · {item.sha256 ? 'source SHA-256 recorded' : 'no source hash (live/sample)'}</p><div className="flex flex-wrap gap-1.5"><button type="button" disabled={caseActionBusy} onClick={() => void openSavedCase(item.id)} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-2 disabled:opacity-40">Open report</button><button type="button" disabled={caseActionBusy} onClick={() => void verifySavedCase(item.id)} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-2 disabled:opacity-40">Verify integrity</button><button type="button" disabled={caseActionBusy} onClick={() => void exportSavedCase(item.id)} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-2 disabled:opacity-40">Export package</button></div></div>)}</div> : <p className="m-0 text-[10px] text-fg-3">Saved cases will appear here after you save an investigation.</p>}
          {caseDetail && <div className="mt-3 rounded-lg border border-accent/30 bg-primary p-3"><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h6 className="m-0 text-[11px] font-semibold text-fg">Case: {caseDetail.title}</h6><button type="button" onClick={() => setCaseDetail(null)} className="text-[10px] text-fg-3">Close</button></div><p className="mb-2 text-[9px] text-fg-3">{caseDetail.id} · Created {new Date(caseDetail.createdAt).toLocaleString()} · {caseDetail.source.fileName}</p><pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-md bg-panel p-2 text-[9px] leading-relaxed text-fg-2">{caseDetail.report}</pre><label className="mb-1 mt-3 block text-[10px] text-fg-3" htmlFor="saved-case-note">Append dated analyst note</label><textarea id="saved-case-note" value={caseNoteDraft} onChange={event => setCaseNoteDraft(event.target.value)} maxLength={8000} rows={2} placeholder="Add a new observation without replacing earlier notes…" className="w-full rounded-md border border-line bg-panel px-2 py-2 text-[10px] text-fg" /><button type="button" disabled={caseActionBusy || !caseNoteDraft.trim()} onClick={() => void appendSavedCaseNote()} className="mt-2 rounded-md bg-accent px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">Append note</button></div>}
          {caseVerification && <div className="mt-3 rounded-lg border border-line p-2"><p className="m-0 text-[10px] font-semibold text-fg">{caseVerification.valid ? 'Integrity checks passed' : 'Integrity check needs attention'}</p>{caseVerification.checks.map(check => <p key={check.name} className="mb-0 mt-1 text-[9px] text-fg-3">{check.valid ? '✓' : '!' } {check.name}{check.entries !== undefined ? ' · ' + check.entries + ' entries' : ''}{check.detail ? ' — ' + check.detail : ''}</p>)}</div>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={clearCaptureResults} disabled={running || busy || packets.length === 0} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Clear results</button>
        <button type="button" onClick={() => { setSearchText(''); setProtocolFilter('all') }} disabled={!searchText && protocolFilter === 'all'} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Reset filters</button>
        <button type="button" onClick={exportInvestigation} disabled={filteredPackets.length === 0} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 disabled:opacity-40">Export filtered CSV</button>
      </div>
      <p className="mb-0 mt-3 text-[10px] leading-relaxed text-fg-3">Requires Wireshark/TShark installed and capture permissions (Npcap on Windows). Capture stays local. Stop immediately if you are unsure whether you have authorization.</p>
    </section>
  )
}

type StudioProject = { id: string; name: string; description: string; updatedAt: number; workspacePath?: string }
const STUDIO_PROJECTS_KEY = 'wicked-ai.studio-projects.v1'
const PROJECT_EDITOR_RECOVERY_PREFIX = 'wicked-ai.project-editor-recovery.v1:'
function readProjectEditorRecovery(projectId: string): ReturnType<typeof parseProjectEditorRecovery> {
  try {
    return parseProjectEditorRecovery(localStorage.getItem(PROJECT_EDITOR_RECOVERY_PREFIX + projectId))
  } catch { return null }
}

function readStudioProjects(): StudioProject[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STUDIO_PROJECTS_KEY) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter((item): item is StudioProject => Boolean(item) && typeof item === 'object'
      && typeof item.id === 'string' && typeof item.name === 'string'
      && typeof item.description === 'string' && typeof item.updatedAt === 'number'
      && (item.workspacePath === undefined || typeof item.workspacePath === 'string'))
      .slice(0, 100)
  } catch { return [] }
}

function ProjectLibrary({ onBack, onLaunch }: { onBack: () => void; onLaunch: (prompt: string, workspace?: string) => void }) {
  const [projects, setProjects] = useState<StudioProject[]>(readStudioProjects)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [message, setMessage] = useState('')
  const [selectedProject, setSelectedProject] = useState<StudioProject | null>(null)
  const [entries, setEntries] = useState<{ name: string; path: string; directory: boolean; size: number }[]>([])
  const [folder, setFolder] = useState('')
  const [openedFile, setOpenedFile] = useState('')
  const [fileContent, setFileContent] = useState('')
  const [fileBusy, setFileBusy] = useState(false)
  const [savedContent, setSavedContent] = useState('')
  const [openTabs, setOpenTabs] = useState<ProjectEditorTab[]>([])
  const [recoveryNotice, setRecoveryNotice] = useState('')
  const [recentlyClosedTabs, setRecentlyClosedTabs] = useState<{ path: string; content: string; savedContent: string }[]>([])
  const [newFileName, setNewFileName] = useState('')
  const [newFolderName, setNewFolderName] = useState('')
  const [showHighlightedPreview, setShowHighlightedPreview] = useState(false)
  const [editorWordWrap, setEditorWordWrap] = useState(true)
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [goToLine, setGoToLine] = useState('')
  const [fileFilter, setFileFilter] = useState('')
  const [projectSearch, setProjectSearch] = useState('')
  const [projectSearchResults, setProjectSearchResults] = useState<{ path: string; line: number; preview: string }[]>([])
  const [projectSearchBusy, setProjectSearchBusy] = useState(false)
  const [workspaceDiagnostics, setWorkspaceDiagnostics] = useState<Awaited<ReturnType<typeof window.abyss.workspace.diagnoseProject>> | null>(null)
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false)
  const [workspaceDiagnosticsStale, setWorkspaceDiagnosticsStale] = useState(false)
  // Ignore late IPC responses from a project that is no longer active.
  const activeProjectIdRef = useRef<string | null>(null)
  const projectContextEpochRef = useRef(0)
  const fileListRequestRef = useRef(0)
  const diagnosticsRequestRef = useRef(0)
  const projectSearchRequestRef = useRef(0)
  const openFileRequestRef = useRef(0)
  const saveInProgressRef = useRef(false)
  const [pendingSearchLine, setPendingSearchLine] = useState<number | null>(null)
  const [cursorPosition, setCursorPosition] = useState({ line: 1, column: 1 })
  const goToLineInputRef = useRef<HTMLInputElement | null>(null)
  const fileFilterInputRef = useRef<HTMLInputElement | null>(null)
  const editorRef = useRef<HTMLTextAreaElement | null>(null)
  const lineNumberRef = useRef<HTMLDivElement | null>(null)
  const findInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    try { localStorage.setItem(STUDIO_PROJECTS_KEY, JSON.stringify(projects)) }
    catch { setMessage('Could not save the project library in this app profile.') }
  }, [projects])

  useEffect(() => {
    if (!selectedProject) return
    try {
      const key = PROJECT_EDITOR_RECOVERY_PREFIX + selectedProject.id
      const snapshot = { folder, activePath: openedFile, tabs: openTabs }
      const serialized = JSON.stringify(snapshot)
      if (serialized.length <= 2_000_000) localStorage.setItem(key, serialized)
      else setRecoveryNotice('Workspace recovery snapshot is too large; save your files before closing the app.')
    } catch {
      setRecoveryNotice('Workspace recovery storage is unavailable. Save your files before closing the app.')
    }
  }, [selectedProject, folder, openedFile, openTabs])

  const createProject = () => {
    const cleanName = name.trim().slice(0, 100)
    const cleanDescription = description.trim().slice(0, 1000)
    if (!cleanName) { setMessage('Enter a project name first.'); return }
    const project = { id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()), name: cleanName, description: cleanDescription, updatedAt: Date.now() }
    setProjects(current => [project, ...current].slice(0, 100))
    setName('')
    setDescription('')
    setMessage('Project added to your local library.')
  }

  const linkFolder = async (project: StudioProject) => {
    // Keep the active editor bound to its original disk location until its explorer is closed.
    if (selectedProject?.id === project.id) {
      setMessage('Close this project explorer before changing its linked folder. This keeps open tabs and saves attached to the original folder.')
      return
    }
    try {
      const folder = await window.abyss.workspace.pickProjectFolder()
      if (!folder) return
      setProjects(current => current.map(item => item.id === project.id ? { ...item, workspacePath: folder, updatedAt: Date.now() } : item))
      setMessage('Linked folder to ' + project.name + '.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not link that folder.')
    }
  }

  const openProjectFolder = async (project: StudioProject) => {
    if (!project.workspacePath) return
    try {
      const result = await window.abyss.workspace.open(project.workspacePath)
      if (result) setMessage(result)
      else setMessage('Opened folder for ' + project.name + '.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not open the linked folder.')
    }
  }

  const browseProject = async (project: StudioProject, relative = '', allowBusy = false) => {
    if (!project.workspacePath || (fileBusy && !allowBusy)) return
    const switchingProject = selectedProject?.id !== project.id
    if (saveInProgressRef.current) {
      setMessage('Wait for the current save to finish before browsing the workspace. Your editor changes are still being saved.')
      return
    }
    let targetFolder = relative
    if (switchingProject) {
      const dirtyCount = openTabs.filter(tab => tab.content !== tab.savedContent).length
      if (dirtyCount > 0 && !window.confirm('Switch projects and close ' + openTabs.length + ' open tab(s), including ' + dirtyCount + ' with unsaved changes? Save or cancel first if you need those edits.')) return
    }
    if (activeProjectIdRef.current !== project.id) {
      activeProjectIdRef.current = project.id
      projectContextEpochRef.current += 1
      diagnosticsRequestRef.current += 1
      projectSearchRequestRef.current += 1
      openFileRequestRef.current += 1
      setWorkspaceDiagnostics(null)
      setWorkspaceDiagnosticsStale(false)
      setProjectSearchResults([])
      setDiagnosticsBusy(false)
      setProjectSearchBusy(false)
    }
    const contextEpoch = projectContextEpochRef.current
    const listRequest = ++fileListRequestRef.current
    if (switchingProject) {
      const recovery = readProjectEditorRecovery(project.id)
      if (!targetFolder && recovery?.folder) targetFolder = recovery.folder
      const restoredTabs = recovery?.tabs ?? []
      setOpenTabs(restoredTabs)
      setRecentlyClosedTabs([])
      setWorkspaceDiagnostics(null)
      setWorkspaceDiagnosticsStale(false)
      setOpenedFile(restoredTabs.some(tab => tab.path === recovery?.activePath) ? recovery!.activePath : '')
      const activeTab = restoredTabs.find(tab => tab.path === recovery?.activePath)
      setFileContent(activeTab?.content ?? '')
      setSavedContent(activeTab?.savedContent ?? '')
      setRecoveryNotice(restoredTabs.length
        ? 'Restored ' + restoredTabs.length + ' editor tab(s) from the previous session. Unsaved drafts are kept locally.'
        : '')
      if (restoredTabs.length) {
        void Promise.all(restoredTabs.map(async tab => {
          try {
            const disk = await window.abyss.workspace.readProjectFile(project.workspacePath!, tab.path)
            return disk.content !== tab.savedContent ? tab.path : ''
          } catch { return tab.path }
        })).then(conflicts => {
          if (contextEpoch !== projectContextEpochRef.current || activeProjectIdRef.current !== project.id) return
          const changed = conflicts.filter(Boolean)
          if (changed.length) setRecoveryNotice('Recovered drafts are preserved. ' + changed.length + ' file(s) differ from the last saved version on disk; review before saving: ' + changed.join(', '))
        })
      }
    }
    setSelectedProject(project)
    setFolder(targetFolder)
    setFileFilter('')
    setFileBusy(true)
    try {
      const result = await window.abyss.workspace.listProjectFiles(project.workspacePath, targetFolder)
      if (listRequest !== fileListRequestRef.current || contextEpoch !== projectContextEpochRef.current) return
      setEntries(result)
    } catch (error) {
      if (listRequest !== fileListRequestRef.current || contextEpoch !== projectContextEpochRef.current) return
      if (switchingProject && targetFolder) {
        targetFolder = ''
        setFolder('')
        try {
          const fallback = await window.abyss.workspace.listProjectFiles(project.workspacePath, '')
          if (listRequest !== fileListRequestRef.current || contextEpoch !== projectContextEpochRef.current) return
          setEntries(fallback)
          setMessage('The previous project folder could not be restored, so the explorer opened at the project root.')
        } catch (fallbackError) {
          if (listRequest === fileListRequestRef.current && contextEpoch === projectContextEpochRef.current) setMessage(fallbackError instanceof Error ? fallbackError.message : 'Could not list project files.')
        }
      } else setMessage(error instanceof Error ? error.message : 'Could not list project files.')
    } finally {
      if (listRequest === fileListRequestRef.current && contextEpoch === projectContextEpochRef.current) setFileBusy(false)
    }
  }

  const diagnoseProjectWorkspace = async () => {
    if (fileBusy || !selectedProject?.workspacePath || activeProjectIdRef.current !== selectedProject.id) return
    const projectId = selectedProject.id
    const contextEpoch = projectContextEpochRef.current
    const request = ++diagnosticsRequestRef.current
    setDiagnosticsBusy(true)
    try {
      const result = await window.abyss.workspace.diagnoseProject(selectedProject.workspacePath)
      if (request !== diagnosticsRequestRef.current || contextEpoch !== projectContextEpochRef.current || activeProjectIdRef.current !== projectId) return
      setWorkspaceDiagnostics(result)
      setWorkspaceDiagnosticsStale(false)
      setMessage('Workspace scan complete: ' + result.files.toLocaleString() + ' files and ' + result.directories.toLocaleString() + ' folders checked.')
    } catch (error) {
      if (request === diagnosticsRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) setMessage(error instanceof Error ? error.message : 'Workspace diagnostics failed.')
    } finally {
      if (request === diagnosticsRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) setDiagnosticsBusy(false)
    }
  }

  const launchProjectScript = (scriptName: string) => {
    if (!selectedProject?.workspacePath || !workspaceDiagnostics?.inventory.package) return
    if (workspaceDiagnostics.inventory.package.packageManagerConflict) {
      setMessage('Script not launched: package.json and root lockfiles disagree. Resolve the package-manager conflict, then run Diagnose again.')
      return
    }
    const launch = createProjectScriptLaunch(
      scriptName,
      workspaceDiagnostics.inventory.package.packageManager,
      workspaceDiagnostics.inventory.package.scripts,
    )
    if (!launch) {
      setMessage('This script name or package-manager selection is not safe to launch. Review the project manifest and package-manager lockfiles first.')
      return
    }
    const confirmed = window.confirm(
      'Run "' + launch.command + '" once in "' + selectedProject.workspacePath + '"? This executes code defined by the project. No dependencies will be installed.'
    )
    if (!confirmed) return
    if (launch.lifecycleHooks.length > 0) {
      const hookList = launch.lifecycleHooks.map(name => '• ' + name).join('\n')
      const hooksConfirmed = window.confirm(
        'This package declares lifecycle hooks that may run with "' + launch.command + '":\n\n' +
        hookList +
        '\n\nThese hooks are project-defined code and may run automatically before or after the selected script. Approve this command and these hooks?'
      )
      if (!hooksConfirmed) return
    }
    onLaunch([
      'Run one existing project script using the standard Wicked AI command workflow.',
      'Project: ' + selectedProject.name,
      'Working directory: ' + selectedProject.workspacePath,
      'Script name: ' + launch.script,
      'Exact command the user approved once: ' + launch.command,
      'The user explicitly confirmed this exact command in the Project Health dialog. This authorization applies to this one command only.',
      'Declared lifecycle hooks detected for this script: ' + (launch.lifecycleHooks.length ? launch.lifecycleHooks.join(', ') : 'none') + '. If hooks are listed, the user separately confirmed those exact hooks in the Project Health dialog. Do not run any other script or lifecycle hook.',
      'First verify the selected package manager matches the project lockfile and that this exact script is declared in package.json. If there are conflicting lockfiles or the script is missing, stop and tell the user.',
      'Re-read package.json and verify the declared lifecycle hooks exactly match the list above. If the manifest changed, a hook is missing from the list, or any additional hook would run, stop and ask the user again. Do not rely on an AI-only approval.',
      'If Wicked AI displays an additional command-approval dialog, wait for the user to approve it. Never bypass any approval.',
      'Do not install dependencies, change lockfiles, modify files, or automatically fix failures. Run only this one requested script, capture its output and exit code, then summarize the result and any next safe step.',
    ].join('\n\n'), selectedProject.workspacePath)
  }

  const exportProjectInventoryReport = () => {
    if (!selectedProject || !workspaceDiagnostics) return
    const report = createProjectHealthReport({
      projectName: selectedProject.name,
      files: workspaceDiagnostics.files,
      directories: workspaceDiagnostics.directories,
      totalBytes: workspaceDiagnostics.totalBytes,
      truncated: workspaceDiagnostics.truncated,
      packageJsonStatus: workspaceDiagnostics.packageJsonStatus,
      unreadable: workspaceDiagnostics.unreadable,
      skippedLinks: workspaceDiagnostics.skippedLinks,
      largeFiles: workspaceDiagnostics.largeFiles,
      ignoredFolders: workspaceDiagnostics.ignoredFolders,
      inventory: workspaceDiagnostics.inventory,
    })
    const blob = new Blob([report], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    const safeName = selectedProject.name.replace(/[^a-z0-9_-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'project'
    anchor.href = url
    anchor.download = safeName + '-wicked-ai-inventory.md'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Project report exported. Review its relative paths and dependency metadata before sharing.')
  }

  const searchProjectWorkspace = async () => {
    if (!selectedProject?.workspacePath || fileBusy || projectSearch.trim().length < 2 || activeProjectIdRef.current !== selectedProject.id) return
    const projectId = selectedProject.id
    const contextEpoch = projectContextEpochRef.current
    const request = ++projectSearchRequestRef.current
    setProjectSearchBusy(true)
    try {
      const results = await window.abyss.workspace.searchProjectFiles(selectedProject.workspacePath, projectSearch)
      if (request !== projectSearchRequestRef.current || contextEpoch !== projectContextEpochRef.current || activeProjectIdRef.current !== projectId) return
      setProjectSearchResults(results)
      setMessage(results.length ? 'Found ' + results.length + ' matching line(s).' : 'No matching lines found in the indexed project files.')
    } catch (error) {
      if (request === projectSearchRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) setMessage(error instanceof Error ? error.message : 'Project search failed.')
    } finally {
      if (request === projectSearchRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) setProjectSearchBusy(false)
    }
  }

  const openProjectFile = async (relative: string, allowBusy = false) => {
    if (!selectedProject?.workspacePath || (!allowBusy && fileBusy) || saveInProgressRef.current) return
    const existing = openTabs.find(tab => tab.path === relative)
    if (existing) {
      openFileRequestRef.current += 1
      // Cancel any older pending read; its finally block is now stale.
      if (!allowBusy) setFileBusy(false)
      setOpenedFile(existing.path)
      setCursorPosition({ line: 1, column: 1 })
      setFileContent(existing.content)
      setSavedContent(existing.savedContent)
      setShowHighlightedPreview(false)
      return
    }
    const projectId = selectedProject.id
    const contextEpoch = projectContextEpochRef.current
    const request = ++openFileRequestRef.current
    setFileBusy(true)
    try {
      const result = await window.abyss.workspace.readProjectFile(selectedProject.workspacePath, relative)
      if (request !== openFileRequestRef.current || contextEpoch !== projectContextEpochRef.current || activeProjectIdRef.current !== projectId) return
      setOpenedFile(relative)
      setCursorPosition({ line: 1, column: 1 })
      setShowHighlightedPreview(false)
      setFileContent(result.content)
      setSavedContent(result.content)
      setOpenTabs(current => [...current, { path: relative, content: result.content, savedContent: result.content }])
      setMessage('Opened ' + relative + '.')
    } catch (error) {
      if (request === openFileRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) {
        setPendingSearchLine(null)
        setMessage(error instanceof Error ? error.message : 'Could not open project file.')
      }
    } finally {
      if (request === openFileRequestRef.current && contextEpoch === projectContextEpochRef.current && activeProjectIdRef.current === projectId) setFileBusy(false)
    }
  }

  const findNextInProjectFile = () => {
    if (!findText || !openedFile) return
    const editor = editorRef.current
    const start = editor?.selectionEnd ?? 0
    let index = fileContent.indexOf(findText, start)
    if (index < 0 && start > 0) index = fileContent.indexOf(findText)
    if (index < 0) { setMessage('No matches found in ' + openedFile + '.'); return }
    editor?.focus()
    editor?.setSelectionRange(index, index + findText.length)
    updateEditorCursor(index)
    setMessage('Match found at line ' + (fileContent.slice(0, index).split('\n').length).toLocaleString() + '.')
  }

  const findPreviousInProjectFile = () => {
    if (!findText || !openedFile) return
    const editor = editorRef.current
    const start = editor?.selectionStart ?? fileContent.length
    let index = fileContent.lastIndexOf(findText, start - 1)
    if (index < 0) index = fileContent.lastIndexOf(findText)
    const wrappedIndex = index
    if (wrappedIndex < 0) { setMessage('No matches found in ' + openedFile + '.'); return }
    editor?.focus()
    editor?.setSelectionRange(wrappedIndex, wrappedIndex + findText.length)
    updateEditorCursor(wrappedIndex)
    setMessage('Match found at line ' + (fileContent.slice(0, wrappedIndex).split('\n').length).toLocaleString() + '.')
  }

  const updateEditorCursor = (position: number) => {
    const before = fileContent.slice(0, position)
    const lastNewline = before.lastIndexOf('\n')
    setCursorPosition({
      line: before.split('\n').length,
      column: position - lastNewline
    })
  }

  useEffect(() => {
    if (pendingSearchLine === null || !openedFile || fileBusy) return
    const { line, offset } = getProjectLinePosition(fileContent, pendingSearchLine)
    const editor = editorRef.current
    if (!editor) return
    editor.focus()
    editor.setSelectionRange(offset, offset)
    updateEditorCursor(offset)
    const lineHeight = Number.parseFloat(window.getComputedStyle(editor).lineHeight) || 20
    editor.scrollTop = Math.max(0, (line - 1) * lineHeight)
    if (lineNumberRef.current) lineNumberRef.current.scrollTop = editor.scrollTop
    setGoToLine(String(line))
    setPendingSearchLine(null)
    setMessage('Opened ' + openedFile + ' at search match on line ' + line + '.')
  }, [pendingSearchLine, openedFile, fileBusy, fileContent])

  const goToProjectLine = () => {
    if (!openedFile) return
    const requestedLine = Number.parseInt(goToLine, 10)
    if (!Number.isFinite(requestedLine) || requestedLine < 1) {
      setMessage('Enter a valid line number greater than zero.')
      return
    }
    const lines = fileContent.split('\n')
    if (requestedLine > lines.length) {
      setMessage('Line ' + requestedLine.toLocaleString() + ' is beyond the end of this file (' + lines.length.toLocaleString() + ' lines).')
      return
    }
    const offset = lines.slice(0, requestedLine - 1).reduce((total, line) => total + line.length + 1, 0)
    const editor = editorRef.current
    editor?.focus()
    editor?.setSelectionRange(offset, offset)
    updateEditorCursor(offset)
    if (editor) {
      const lineHeight = Number.parseFloat(window.getComputedStyle(editor).lineHeight) || 20
      editor.scrollTop = Math.max(0, (requestedLine - 1) * lineHeight)
      if (lineNumberRef.current) lineNumberRef.current.scrollTop = editor.scrollTop
    }
    setMessage('Moved to line ' + requestedLine.toLocaleString() + ' in ' + openedFile + '.')
  }

  const replaceInProjectFile = () => {
    if (!findText || !openedFile) return
    const occurrences = fileContent.split(findText).length - 1
    if (!occurrences) { setMessage('No matches found in ' + openedFile + '.'); return }
    const updated = fileContent.split(findText).join(replaceText)
    setFileContent(updated)
    setOpenTabs(current => current.map(tab => tab.path === openedFile ? { ...tab, content: updated } : tab))
    setMessage('Replaced ' + occurrences.toLocaleString() + ' occurrence(s). Save the file to keep the changes.')
  }

  const saveProjectFile = async () => {
    if (!selectedProject?.workspacePath || !openedFile || fileBusy || saveInProgressRef.current) return
    saveInProgressRef.current = true
    setFileBusy(true)
    try {
      // Compare against the last disk version we loaded. Never silently replace
      // edits made by another editor or process while this tab was open.
      const disk = await window.abyss.workspace.readProjectFile(selectedProject.workspacePath, openedFile)
      if (hasExternalProjectFileChange(disk.content, savedContent, fileContent)) {
        setMessage('Not saved: ' + openedFile + ' changed on disk after it was opened. Close and reopen the file to review the newer version before editing again.')
        return
      }
      await window.abyss.workspace.writeProjectFile(selectedProject.workspacePath, openedFile, fileContent, savedContent)
      invalidateProjectWorkspaceReads()
      setSavedContent(fileContent)
      setOpenTabs(current => current.map(tab => tab.path === openedFile ? { ...tab, savedContent: fileContent } : tab))
      setMessage('Saved ' + openedFile + '.')
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save project file.') }
    finally { saveInProgressRef.current = false; setFileBusy(false) }
  }

  const saveAllProjectFiles = async () => {
    if (!selectedProject?.workspacePath || fileBusy || saveInProgressRef.current) return
    const dirtyTabs = openTabs.filter(tab => tab.content !== tab.savedContent)
    if (dirtyTabs.length === 0) return
    saveInProgressRef.current = true
    setFileBusy(true)
    let savedCount = 0
    const conflictPaths: string[] = []
    try {
      for (const tab of dirtyTabs) {
        const snapshot = tab.content
        const disk = await window.abyss.workspace.readProjectFile(selectedProject.workspacePath, tab.path)
        if (hasExternalProjectFileChange(disk.content, tab.savedContent, snapshot)) {
          conflictPaths.push(tab.path)
          continue
        }
        await window.abyss.workspace.writeProjectFile(selectedProject.workspacePath, tab.path, snapshot, tab.savedContent)
        invalidateProjectWorkspaceReads()
        savedCount += 1
        setOpenTabs(current => current.map(item => item.path === tab.path
          ? { ...item, savedContent: snapshot }
          : item))
        if (tab.path === openedFile) setSavedContent(snapshot)
      }
      setMessage(conflictPaths.length
        ? 'Saved ' + savedCount + ' file(s). Skipped ' + conflictPaths.length + ' file(s) changed on disk: ' + conflictPaths.join(', ') + '. Close and reopen those files to review the newer versions.'
        : 'Saved all ' + savedCount + ' modified open file(s).')
    } catch (error) {
      setMessage((error instanceof Error ? error.message : 'Could not save the next project file.') + ' Saved ' + savedCount + ' of ' + dirtyTabs.length + ' files; remaining changes are still marked unsaved.')
    } finally { saveInProgressRef.current = false; setFileBusy(false) }
  }

  const invalidateProjectWorkspaceReads = () => {
    projectSearchRequestRef.current += 1
    setProjectSearchBusy(false)
    setProjectSearchResults([])
    diagnosticsRequestRef.current += 1
    setDiagnosticsBusy(false)
    if (workspaceDiagnostics) setWorkspaceDiagnosticsStale(true)
  }

  const renameProjectEntry = async (entry: { name: string; path: string }) => {
    if (!selectedProject?.workspacePath) return
    const nextName = window.prompt('Rename ' + entry.name + ' to:', entry.name)
    if (nextName === null) return
    const cleanName = nextName.trim()
    if (!cleanName || cleanName === entry.name) return
    setFileBusy(true)
    invalidateProjectWorkspaceReads()
    try {
      const result = await window.abyss.workspace.renameProjectEntry(selectedProject.workspacePath, entry.path, cleanName)
      const nextPathFor = (value: string) => value === entry.path || value.startsWith(entry.path + '/') ? result.path + value.slice(entry.path.length) : value
      const activeTab = openTabs.find(tab => tab.path === openedFile)
      const nextActive = openedFile ? nextPathFor(openedFile) : ''
      setOpenTabs(current => current.map(tab => ({ ...tab, path: nextPathFor(tab.path) })))
      setRecentlyClosedTabs(current => current.map(tab => ({ ...tab, path: nextPathFor(tab.path) })))
      setMessage('Renamed to ' + result.path + '.')
      await browseProject(selectedProject, folder, true)
      if (activeTab && nextActive) {
        setOpenedFile(nextActive)
        setFileContent(activeTab.content)
        setSavedContent(activeTab.savedContent)
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not rename project entry.') }
    finally { setFileBusy(false) }
  }

  const deleteProjectEntry = async (entry: { name: string; path: string; directory: boolean }) => {
    if (!selectedProject?.workspacePath) return
    const affected = openTabs.filter(tab => tab.path === entry.path || (entry.directory && tab.path.startsWith(entry.path + '/')))
    const dirty = affected.filter(tab => tab.content !== tab.savedContent)
    if (dirty.length) {
      setMessage('Cannot delete ' + entry.name + ': save or close its ' + dirty.length + ' unsaved editor tab(s) first.')
      return
    }
    const description = entry.directory ? 'empty folder' : 'file'
    if (!window.confirm('Delete ' + description + ' "' + entry.name + '"? This cannot be undone. Folders must be empty.')) return
    setFileBusy(true)
    invalidateProjectWorkspaceReads()
    try {
      await window.abyss.workspace.deleteProjectEntry(selectedProject.workspacePath, entry.path)
      setOpenTabs(current => current.filter(tab => tab.path !== entry.path && !(entry.directory && tab.path.startsWith(entry.path + '/'))))
      setRecentlyClosedTabs(current => current.filter(tab => tab.path !== entry.path && !(entry.directory && tab.path.startsWith(entry.path + '/'))))
      if (openedFile === entry.path || (entry.directory && openedFile.startsWith(entry.path + '/'))) {
        setOpenedFile('')
        setFileContent('')
        setSavedContent('')
      }
      setMessage('Deleted ' + entry.path + '.')
      await browseProject(selectedProject, folder, true)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not delete project entry. Folders must be empty.')
    } finally { setFileBusy(false) }
  }

  const createProjectDirectory = async () => {
    if (!selectedProject?.workspacePath) return
    const name = newFolderName.trim()
    if (!name) { setMessage('Enter a folder name first.'); return }
    const relative = folder ? folder + '/' + name : name
    setFileBusy(true)
    invalidateProjectWorkspaceReads()
    try {
      await window.abyss.workspace.createProjectDirectory(selectedProject.workspacePath, relative)
      setNewFolderName('')
      setMessage('Created folder ' + relative + '.')
      await browseProject(selectedProject, folder, true)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create project folder.') }
    finally { setFileBusy(false) }
  }

  const switchProjectTab = (direction: 1 | -1) => {
    if (fileBusy || saveInProgressRef.current || openTabs.length < 2) return
    const currentIndex = openTabs.findIndex(tab => tab.path === openedFile)
    const nextIndex = currentIndex < 0
      ? 0
      : (currentIndex + direction + openTabs.length) % openTabs.length
    const next = openTabs[nextIndex]
    if (!next) return
    setOpenedFile(next.path)
    setFileContent(next.content)
    setSavedContent(next.savedContent)
    setCursorPosition({ line: 1, column: 1 })
    setShowHighlightedPreview(false)
  }

  const closeOtherProjectTabs = () => {
    if (fileBusy || saveInProgressRef.current || !openedFile) return
    const otherTabs = openTabs.filter(tab => tab.path !== openedFile)
    const dirtyCount = otherTabs.filter(tab => tab.content !== tab.savedContent).length
    if (dirtyCount > 0 && !window.confirm('Close ' + otherTabs.length + ' other tab(s), including ' + dirtyCount + ' with unsaved changes?')) return
    setRecentlyClosedTabs(current => [...otherTabs].reverse().concat(current).slice(0, 20))
    setOpenTabs(current => current.filter(tab => tab.path === openedFile))
    setMessage('Closed ' + otherTabs.length + ' other tab(s).')
  }

  const reopenRecentlyClosedProjectTab = () => {
    if (fileBusy || saveInProgressRef.current) return
    const [tab, ...remaining] = recentlyClosedTabs
    if (!tab) return
    const existing = openTabs.find(item => item.path === tab.path)
    if (existing) {
      setRecentlyClosedTabs(remaining)
      setOpenedFile(existing.path)
      setFileContent(existing.content)
      setSavedContent(existing.savedContent)
      setMessage('That file is already open.')
      return
    }
    setRecentlyClosedTabs(remaining)
    setOpenTabs(current => [...current, tab])
    setOpenedFile(tab.path)
    setFileContent(tab.content)
    setSavedContent(tab.savedContent)
    setCursorPosition({ line: 1, column: 1 })
    setShowHighlightedPreview(false)
    setMessage('Reopened ' + tab.path + '.')
  }

  const closeAllProjectTabs = () => {
    if (fileBusy || saveInProgressRef.current || openTabs.length === 0) return
    const dirtyCount = openTabs.filter(tab => tab.content !== tab.savedContent).length
    if (dirtyCount > 0 && !window.confirm('Close all ' + openTabs.length + ' open tab(s), including ' + dirtyCount + ' with unsaved changes? Unsaved edits will remain available in Reopen closed during this session.')) return
    setRecentlyClosedTabs(current => [...openTabs].reverse().concat(current).slice(0, 20))
    setOpenTabs([])
    setOpenedFile('')
    setFileContent('')
    setSavedContent('')
    setCursorPosition({ line: 1, column: 1 })
    setShowHighlightedPreview(false)
    setMessage('Closed all ' + openTabs.length + ' editor tab(s).')
  }

  const closeSavedProjectTabs = () => {
    if (fileBusy || saveInProgressRef.current) return
    const savedTabs = openTabs.filter(tab => tab.content === tab.savedContent)
    if (savedTabs.length === 0) return
    const remaining = openTabs.filter(tab => tab.content !== tab.savedContent)
    setRecentlyClosedTabs(current => [...savedTabs].reverse().concat(current).slice(0, 20))
    setOpenTabs(remaining)
    if (savedTabs.some(tab => tab.path === openedFile)) {
      const next = remaining[remaining.length - 1]
      setOpenedFile(next?.path ?? '')
      setFileContent(next?.content ?? '')
      setSavedContent(next?.savedContent ?? '')
      setCursorPosition({ line: 1, column: 1 })
      setShowHighlightedPreview(false)
    }
    setMessage('Closed ' + savedTabs.length + ' saved tab(s); unsaved tabs remain open.')
  }

  const closeProjectTab = (path: string) => {
    if (fileBusy || saveInProgressRef.current) return
    const tab = openTabs.find(item => item.path === path)
    const dirty = tab ? tab.content !== tab.savedContent : false
    if (dirty && !window.confirm('This tab has unsaved changes. Close it anyway?')) return
    const remaining = openTabs.filter(item => item.path !== path)
    if (tab) setRecentlyClosedTabs(current => [tab, ...current].slice(0, 20))
    setOpenTabs(remaining)
    if (openedFile === path) {
      const next = remaining[remaining.length - 1]
      setOpenedFile(next?.path ?? '')
      setFileContent(next?.content ?? '')
      setSavedContent(next?.savedContent ?? '')
      setCursorPosition({ line: 1, column: 1 })
      setShowHighlightedPreview(false)
    }
  }

  useEffect(() => {
    const handleSaveShortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.shiftKey && event.key.toLowerCase() === 't' && editorRef.current === document.activeElement) {
        if (recentlyClosedTabs.length === 0) return
        event.preventDefault()
        reopenRecentlyClosedProjectTab()
        return
      }
      if (event.key.toLowerCase() === 'p' && editorRef.current === document.activeElement) {
        event.preventDefault()
        fileFilterInputRef.current?.focus()
        fileFilterInputRef.current?.select()
        return
      }
      if (event.key.toLowerCase() !== 's') return
      if (event.shiftKey) {
        if (!openTabs.some(tab => tab.content !== tab.savedContent)) return
        event.preventDefault()
        if (!fileBusy) void saveAllProjectFiles()
        return
      }
      if (!openedFile) return
      event.preventDefault()
      if (!fileBusy && fileContent !== savedContent) void saveProjectFile()
    }
    window.addEventListener('keydown', handleSaveShortcut)
    return () => window.removeEventListener('keydown', handleSaveShortcut)
  }, [openedFile, fileContent, savedContent, fileBusy, selectedProject, openTabs, recentlyClosedTabs])

  const createProjectFile = async () => {
    if (!selectedProject?.workspacePath) return
    const name = newFileName.trim()
    if (!name) { setMessage('Enter a file name first.'); return }
    const relative = folder ? folder + '/' + name : name
    setFileBusy(true)
    invalidateProjectWorkspaceReads()
    try {
      await window.abyss.workspace.createProjectFile(selectedProject.workspacePath, relative)
      setNewFileName('')
      setMessage('Created ' + relative + '.')
      await browseProject(selectedProject, folder, true)
      await openProjectFile(relative, true)
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not create project file.') }
    finally { setFileBusy(false) }
  }

  const openProject = (project: StudioProject) => {
    onLaunch([
      'Open this Wicked AI project workspace.',
      `Project: ${project.name}`,
      project.description ? `Project brief: ${project.description}` : '',
      project.workspacePath ? `Project folder: ${project.workspacePath}. Use this as the active project folder.` : 'No project folder is linked yet. Ask the user to link or choose the project folder before making file changes.',
      'Inspect the current workspace and repository state before editing. Preserve existing files, explain the next concrete task, and make changes only after identifying the project structure. Do not claim files or tools exist until verified.',
    ].filter(Boolean).join('\n\n'), project.workspacePath)
  }

  return (
    <section className="mx-auto w-full max-w-[760px]">
      <button type="button" onClick={onBack} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to studios</button>
      <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI · Development</p>
      <h3 className="mb-1 mt-1 text-lg font-semibold text-fg">Project Library</h3>
      <p className="mb-5 mt-0 text-xs text-fg-3">Keep project briefs together and reopen a focused workspace whenever you return. Entries are saved locally in this app profile.</p>
      <div className="mb-5 rounded-xl border border-line bg-primary p-4">
        <label className="mb-1 block text-[10px] text-fg-3" htmlFor="wicked-project-name">Project name</label>
        <input id="wicked-project-name" value={name} onChange={event => setName(event.target.value)} maxLength={100} placeholder="e.g. Wicked Clothing Studio" className="mb-3 w-full rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg" />
        <label className="mb-1 block text-[10px] text-fg-3" htmlFor="wicked-project-description">Project brief (optional)</label>
        <textarea id="wicked-project-description" value={description} onChange={event => setDescription(event.target.value)} maxLength={1000} rows={3} placeholder="What are you building? Record the goal and current milestone…" className="w-full resize-y rounded-lg border border-line bg-panel px-3 py-2 text-xs text-fg" />
        <button type="button" onClick={createProject} className="mt-3 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:brightness-110">Add project</button>
        {message && <p role="status" className="mb-0 mt-2 text-[10px] text-fg-3">{message}</p>}
      </div>
      <div className="mb-2 flex items-center justify-between"><h4 className="m-0 text-xs font-semibold text-fg">Your projects</h4><span className="text-[10px] text-fg-3">{projects.length} saved</span></div>
      {selectedProject && <section className="mb-5 rounded-xl border border-line bg-primary p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h4 className="m-0 text-xs font-semibold text-fg">Project Explorer · {selectedProject.name}</h4><p className="mb-0 mt-1 truncate text-[10px] text-fg-3">{selectedProject.workspacePath}</p></div><button type="button" disabled={fileBusy} onClick={() => { if (fileBusy || (fileContent !== savedContent && !window.confirm('Discard unsaved changes?'))) return; setSelectedProject(null); setEntries([]); setOpenedFile('') }} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2">Close explorer</button></div>
        {recoveryNotice && <p role="status" className="mb-3 rounded-lg border border-line bg-hover/60 px-3 py-2 text-[10px] leading-relaxed text-fg-2">{recoveryNotice}</p>}
        {workspaceDiagnostics && <div className="mb-3 rounded-lg border border-line bg-panel p-3">
          <div className="mb-2 flex items-center justify-between gap-2"><h5 className="m-0 text-[10px] font-semibold text-fg">Workspace diagnostics</h5><button type="button" onClick={() => { setWorkspaceDiagnostics(null); setWorkspaceDiagnosticsStale(false) }} className="text-[10px] text-fg-3 hover:text-fg">Dismiss</button></div>
          {workspaceDiagnosticsStale && <p role="status" className="mb-2 mt-0 rounded border border-line bg-hover/60 px-2 py-1 text-[9px] text-fg-2">Project files changed since this scan. Run Diagnose again before relying on this report.</p>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div><p className="m-0 text-[9px] text-fg-3">Files</p><p className="m-0 text-xs font-semibold tabular-nums text-fg">{workspaceDiagnostics.files.toLocaleString()}</p></div>
            <div><p className="m-0 text-[9px] text-fg-3">Folders</p><p className="m-0 text-xs font-semibold tabular-nums text-fg">{workspaceDiagnostics.directories.toLocaleString()}</p></div>
            <div><p className="m-0 text-[9px] text-fg-3">Total size</p><p className="m-0 text-xs font-semibold tabular-nums text-fg">{(workspaceDiagnostics.totalBytes / 1024 / 1024).toFixed(1)} MB</p></div>
            <div><p className="m-0 text-[9px] text-fg-3">Unreadable / links</p><p className="m-0 text-xs font-semibold tabular-nums text-fg">{workspaceDiagnostics.unreadable} / {workspaceDiagnostics.skippedLinks}</p></div>
          </div>
          {workspaceDiagnostics.truncated && <p className="mb-0 mt-2 text-[9px] text-amber-300">Scan reached the 5,000-entry limit; results are partial.</p>}
          {workspaceDiagnostics.largeFiles.length > 0 && <div className="mt-3 border-t border-line pt-2"><p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Large files over 1 MB ({workspaceDiagnostics.largeFiles.length} shown)</p><div className="max-h-24 overflow-y-auto">{workspaceDiagnostics.largeFiles.map(item => <p key={item.path} className="m-0 flex justify-between gap-2 py-0.5 font-mono text-[9px] text-fg-3"><span className="min-w-0 truncate">{item.path}</span><span className="shrink-0">{(item.size / 1024 / 1024).toFixed(1)} MB</span></p>)}</div></div>}
          <p className="mb-0 mt-2 text-[9px] text-fg-3">Read-only scan. Dependency/build folders are excluded; no files are changed or uploaded.</p>
        </div>}
        {workspaceDiagnostics && <div className="mb-3 rounded-lg border border-line bg-panel p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h5 className="m-0 text-[10px] font-semibold text-fg">Project health &amp; build readiness</h5><div className="flex items-center gap-2"><span className="text-[9px] text-fg-3">Detected, not executed</span><button type="button" onClick={exportProjectInventoryReport} className="rounded border border-line px-2 py-1 text-[9px] text-fg-2 hover:bg-hover">Export report</button></div></div>
          <p className="mb-2 mt-0 text-[9px] text-fg-3">{workspaceDiagnostics.inventory.fileCount.toLocaleString()} eligible files · {workspaceDiagnostics.inventory.languages.slice(0, 4).map(item => item.name).join(', ') || 'No recognized languages yet'}</p>
          {workspaceDiagnostics.inventory.frameworks.length > 0 && <div className="mb-2"><p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Detected frameworks</p><div className="flex flex-wrap gap-1">{workspaceDiagnostics.inventory.frameworks.map(name => <span key={name} className="rounded bg-hover px-2 py-1 text-[9px] text-fg-2">{name}</span>)}</div></div>}
          <div className="mb-2 rounded-md border border-line p-2"><p className="mb-2 mt-0 text-[9px] font-semibold text-fg-2">Readiness signals · no commands executed</p><div className="grid gap-1 sm:grid-cols-2">{workspaceDiagnostics.inventory.readiness.map(item => <div key={item.name} className="flex items-start justify-between gap-2 text-[9px]" title={item.evidence}><span className="text-fg-2">{item.name}</span><span className={item.status === 'available' ? 'text-emerald-300' : item.status === 'missing' ? 'text-amber-300' : 'text-fg-3'}>{item.status}</span></div>)}</div></div>
          {workspaceDiagnostics.inventory.manifests.length > 0 && <div className="mb-2"><p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Project manifests</p><div className="flex flex-wrap gap-1">{workspaceDiagnostics.inventory.manifests.slice(0, 8).map(file => <span key={file} className="rounded bg-hover px-2 py-1 font-mono text-[9px] text-fg-2">{file}</span>)}</div></div>}
          {workspaceDiagnostics.inventory.package && <div className="mb-2 rounded-md border border-line p-2">
            <p className="m-0 text-[9px] text-fg-3">Node project</p>
            <p className="mb-1 mt-0 text-[10px] font-semibold text-fg">{workspaceDiagnostics.inventory.package.name || 'Unnamed package'} · {workspaceDiagnostics.inventory.package.packageManager || 'Package manager not identified'}</p>
            <p className="mb-1 mt-0 text-[9px] text-fg-3">Available scripts (names only; never run automatically)</p>
            <div className="flex flex-wrap gap-1">{workspaceDiagnostics.inventory.package.scripts.length ? workspaceDiagnostics.inventory.package.scripts.map(script => <span key={script} className="rounded bg-hover px-2 py-1 font-mono text-[9px] text-fg-2">{script}</span>) : <span className="text-[9px] text-fg-3">No package scripts declared.</span>}</div>
          </div>}
          {workspaceDiagnostics.inventory.package && <div className="mb-2 rounded-md border border-accent/25 bg-accent/5 p-2">
            <p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Run a project check</p>
            <p className="mb-2 mt-0 text-[9px] text-fg-3">Choose a declared script. You must confirm each run before the agent receives the command; the app may also show its normal command-approval dialog.</p>
            <div className="flex flex-wrap gap-1.5">{workspaceDiagnostics.inventory.package.scripts.filter(script => /^(build|test|lint|typecheck|type-check|check-types)(:[A-Za-z0-9_-]+)?$/i.test(script)).slice(0, 8).map(script => <button key={script} type="button" onClick={() => launchProjectScript(script)} disabled={fileBusy || !workspaceDiagnostics.inventory.package?.packageManager || workspaceDiagnostics.inventory.package.packageManagerConflict} title={workspaceDiagnostics.inventory.package?.packageManagerConflict ? "Package manager conflicts with root lockfiles; resolve before running scripts." : !workspaceDiagnostics.inventory.package?.packageManager ? "Package manager not identified; resolve lockfiles first." : undefined} className="rounded-md border border-accent/30 px-2 py-1 text-[9px] text-accent-light hover:bg-accent/10 disabled:opacity-40">Run {script} with AI</button>)}</div>{(!workspaceDiagnostics.inventory.package.packageManager || workspaceDiagnostics.inventory.package.packageManagerConflict) && <p className="mb-0 mt-1 text-[9px] text-amber-300">{workspaceDiagnostics.inventory.package.packageManagerConflict ? 'Package manager metadata conflicts with root lockfiles. Resolve the conflict and run Diagnose again before executing scripts.' : 'Package manager is not identified. Resolve lockfiles first.'}</p>}
            {!workspaceDiagnostics.inventory.package.scripts.some(script => /^(build|test|lint|typecheck|type-check|check-types)(:[A-Za-z0-9_-]+)?$/i.test(script)) && <p className="mb-0 mt-1 text-[9px] text-fg-3">No standard build, test, lint, or type-check script was detected.</p>}
          </div>}
          {workspaceDiagnostics.packageJsonStatus === 'invalid' && <p className="mb-2 mt-0 text-[9px] text-amber-300">package.json could not be read as valid JSON.</p>}
          {workspaceDiagnostics.packageJsonStatus === 'too-large' && <p className="mb-2 mt-0 text-[9px] text-amber-300">package.json exceeds the 256 KB metadata-read limit.</p>}
          {workspaceDiagnostics.packageJsonStatus === 'unavailable' && <p className="mb-2 mt-0 text-[9px] text-amber-300">package.json was not a regular local file and was not inspected.</p>}
          {workspaceDiagnostics.inventory.entrypointCandidates.length > 0 && <div className="mb-2"><p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Entrypoint candidates</p>{workspaceDiagnostics.inventory.entrypointCandidates.slice(0, 5).map(file => <p key={file} className="m-0 truncate font-mono text-[9px] text-fg-3">{file}</p>)}</div>}
          {workspaceDiagnostics.inventory.testCandidates.length > 0 && <div className="mb-2"><p className="mb-1 mt-0 text-[9px] font-semibold text-fg-2">Test candidates</p>{workspaceDiagnostics.inventory.testCandidates.slice(0, 5).map(file => <p key={file} className="m-0 truncate font-mono text-[9px] text-fg-3">{file}</p>)}</div>}
          {workspaceDiagnostics.inventory.warnings.length > 0 && <div className="mt-2 border-t border-line pt-2">{workspaceDiagnostics.inventory.warnings.slice(0, 4).map(warning => <p key={warning} className="mb-1 mt-0 text-[9px] text-amber-200">{warning}</p>)}</div>}
          <p className="mb-0 mt-2 text-[9px] text-fg-3">Wicked AI reads only relative file names and limited package.json metadata (up to 256 KB). It does not read scripts' source, execute commands, or upload project contents.</p>
        </div>}
        <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px]"><button type="button" disabled={!folder || fileBusy} onClick={() => { if (fileContent !== savedContent && !window.confirm('Discard unsaved changes?')) return; void browseProject(selectedProject, folder.split('/').slice(0, -1).join('/')) }} className="rounded-lg border border-line px-2 py-1 text-fg-2 disabled:opacity-40">↑ Up</button><div className="flex min-w-0 flex-wrap items-center gap-1 font-mono text-fg-3"><button type="button" disabled={fileBusy} onClick={() => void browseProject(selectedProject, '')} className="rounded px-1 hover:bg-hover hover:text-fg">/</button>{folder.split('/').filter(Boolean).map((part, index, parts) => <span key={parts.slice(0, index + 1).join('/')} className="flex items-center gap-1"><span>/</span><button type="button" disabled={fileBusy} onClick={() => void browseProject(selectedProject, parts.slice(0, index + 1).join('/'))} className="rounded px-1 hover:bg-hover hover:text-fg">{part}</button></span>)}</div><button type="button" disabled={fileBusy} onClick={() => void browseProject(selectedProject, folder)} className="rounded-lg border border-line px-2 py-1 text-fg-2">Refresh</button><button type="button" disabled={fileBusy || diagnosticsBusy} onClick={() => void diagnoseProjectWorkspace()} className="rounded-lg border border-line px-2 py-1 text-fg-2 disabled:opacity-40">{diagnosticsBusy ? "Checking…" : "Diagnose"}</button></div>
        <div className="mb-3 flex flex-wrap items-center gap-2"><input aria-label="New file name" value={newFileName} onChange={event => setNewFileName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void createProjectFile() }} maxLength={240} placeholder="New file name (e.g. notes.md)" disabled={fileBusy} className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-[10px] text-fg" /><button type="button" disabled={fileBusy || !newFileName.trim()} onClick={() => void createProjectFile()} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2 disabled:opacity-40">Create file</button></div>
        <div className="mb-3 flex flex-wrap items-center gap-2"><input aria-label="New folder name" value={newFolderName} onChange={event => setNewFolderName(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') void createProjectDirectory() }} maxLength={240} placeholder="New folder name" disabled={fileBusy} className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-[10px] text-fg" /><button type="button" disabled={fileBusy || !newFolderName.trim()} onClick={() => void createProjectDirectory()} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2 disabled:opacity-40">Create folder</button></div>
        <div className="mb-3 rounded-lg border border-line p-2"><div className="flex flex-wrap gap-2"><input aria-label="Search all project files" value={projectSearch} onChange={event => setProjectSearch(event.target.value)} disabled={fileBusy} onKeyDown={event => { if (event.key === 'Enter') void searchProjectWorkspace() }} placeholder="Search text across project files…" className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-[10px] text-fg" /><button type="button" disabled={fileBusy || projectSearchBusy || projectSearch.trim().length < 2} onClick={() => void searchProjectWorkspace()} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2 disabled:opacity-40">{projectSearchBusy ? 'Searching…' : 'Search project'}</button><button type="button" disabled={!projectSearchResults.length} onClick={() => setProjectSearchResults([])} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-3 disabled:opacity-40">Clear</button></div>{projectSearchResults.length > 0 && <div className="mt-2 max-h-44 overflow-y-auto rounded-md bg-panel p-1">{projectSearchResults.map((result, index) => <button key={result.path + ':' + result.line + ':' + index} type="button" disabled={fileBusy} onClick={() => { setPendingSearchLine(result.line); void openProjectFile(result.path) }} className="block w-full rounded px-2 py-1.5 text-left hover:bg-hover"><span className="block truncate font-mono text-[9px] text-accent-light">{result.path}:{result.line}</span><span className="block truncate font-mono text-[9px] text-fg-2">{result.preview}</span></button>)}</div>}<p className="mb-0 mt-1 text-[9px] text-fg-3">Searches up to 2,000 files; skips dependency/build folders and binary or oversized files. Maximum 300 matching lines.</p></div>
        <div className="mb-2 flex flex-wrap items-center gap-2"><input ref={fileFilterInputRef} aria-label="Filter files in current folder" value={fileFilter} onChange={event => setFileFilter(event.target.value)} disabled={fileBusy} onKeyDown={event => { if (event.key === 'Escape') { setFileFilter(''); editorRef.current?.focus() } else if (event.key === 'Enter' && !fileBusy) { const match = entries.find(entry => entry.name.toLowerCase().includes(fileFilter.trim().toLowerCase())); if (match) { if (match.directory) void browseProject(selectedProject!, match.path); else void openProjectFile(match.path) } } }} placeholder="Filter files in this folder… (Ctrl/Cmd+P)" className="min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 py-2 text-[10px] text-fg" /><span className="text-[9px] text-fg-3">{entries.filter(entry => entry.name.toLowerCase().includes(fileFilter.trim().toLowerCase())).length} / {entries.length} items</span></div>
        <div className="grid gap-3 md:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.2fr)]">
          <div className="max-h-64 overflow-y-auto rounded-lg border border-line p-2">{fileBusy && <p className="text-[10px] text-fg-3">Loading…</p>}{entries.filter(entry => entry.name.toLowerCase().includes(fileFilter.trim().toLowerCase())).sort((left, right) => Number(right.directory) - Number(left.directory) || left.name.localeCompare(right.name)).map(entry => <div key={entry.path} className="flex items-center gap-1 rounded-md hover:bg-hover"><button key={entry.path} type="button" disabled={fileBusy} onClick={() => { if (fileContent !== savedContent && !window.confirm('Discard unsaved changes?')) return; if (entry.directory) void browseProject(selectedProject, entry.path); else void openProjectFile(entry.path) }} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left text-[10px] text-fg-2"><span className="truncate">{entry.directory ? '📁 ' : '📄 '}{entry.name}</span><span className="shrink-0 text-fg-3">{entry.directory ? '' : entry.size.toLocaleString() + ' B'}</span></button><button type="button" disabled={fileBusy} onClick={() => void renameProjectEntry(entry)} aria-label={'Rename ' + entry.name} title="Rename" className="shrink-0 rounded px-2 py-1 text-[10px] text-fg-3 hover:text-fg disabled:opacity-40">Rename</button><button type="button" disabled={fileBusy} onClick={() => void deleteProjectEntry(entry)} aria-label={'Delete ' + entry.name} title={entry.directory ? "Delete empty folder" : "Delete file"} className="shrink-0 rounded px-2 py-1 text-[10px] text-fg-3 hover:text-red-300 disabled:opacity-40">Delete</button></div>)}{!entries.length && !fileBusy && <p className="text-[10px] text-fg-3">This folder is empty.</p>}{entries.length > 0 && !entries.some(entry => entry.name.toLowerCase().includes(fileFilter.trim().toLowerCase())) && <p className="px-2 py-3 text-[10px] text-fg-3">No files or folders match “{fileFilter}”.</p>}</div>
          <div className="min-w-0">{openTabs.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-1 border-b border-line pb-2">{openTabs.map(tab => <div key={tab.path} className={tab.path === openedFile ? 'flex items-center rounded-t-md border border-line border-b-0 bg-panel' : 'flex items-center rounded-md hover:bg-hover'}><button type="button" title={tab.path} aria-label={'Open ' + tab.path + (tab.content !== tab.savedContent ? ', unsaved changes' : '')} onClick={() => { if (fileBusy || saveInProgressRef.current || tab.path === openedFile) return; setOpenedFile(tab.path); setFileContent(tab.content); setSavedContent(tab.savedContent); setShowHighlightedPreview(false) }} disabled={fileBusy} className={tab.path === openedFile ? 'px-2 py-1 text-[9px] text-fg' : 'px-2 py-1 text-[9px] text-fg-3'}>{tab.path.split('/').pop()}{tab.content !== tab.savedContent ? ' •' : ''}</button><button type="button" onClick={() => closeProjectTab(tab.path)} disabled={fileBusy} aria-label={'Close ' + tab.path} title="Close tab" className="px-1.5 py-1 text-[10px] text-fg-3 hover:text-fg">×</button></div>)}{openTabs.some(tab => tab.content === tab.savedContent) && <button type="button" onClick={closeSavedProjectTabs} disabled={fileBusy} className="ml-auto rounded-md border border-line px-2 py-1 text-[9px] text-fg-3 hover:text-fg disabled:opacity-40">Close saved</button>}{openTabs.length > 1 && <button type="button" onClick={closeOtherProjectTabs} disabled={fileBusy} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-3 hover:text-fg disabled:opacity-40">Close others</button>}{openTabs.length > 0 && <button type="button" onClick={closeAllProjectTabs} disabled={fileBusy} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-3 hover:text-fg disabled:opacity-40">Close all</button>}{recentlyClosedTabs.length > 0 && <button type="button" onClick={reopenRecentlyClosedProjectTab} disabled={fileBusy} title={'Reopen ' + (recentlyClosedTabs[0]?.path ?? 'last closed file')} className="rounded-md border border-line px-2 py-1 text-[9px] text-fg-3 hover:text-fg disabled:opacity-40">Reopen closed</button>}</div>}<div className="mb-2 flex flex-wrap items-center justify-between gap-2"><span className="truncate font-mono text-[10px] text-fg-2">{openedFile ? openedFile + (fileContent !== savedContent ? ' • Unsaved' : '') : 'Select a text file to edit'}</span><div className="flex gap-2"><button type="button" disabled={!openedFile || fileBusy} onClick={() => setShowHighlightedPreview(value => !value)} className="rounded-lg border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">{showHighlightedPreview ? 'Edit' : 'Syntax preview'}</button><button type="button" disabled={!openedFile || fileBusy || showHighlightedPreview} aria-pressed={editorWordWrap} onClick={() => setEditorWordWrap(value => !value)} className="rounded-lg border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">{editorWordWrap ? 'Wrap on' : 'Wrap off'}</button><button type="button" disabled={!openedFile || fileBusy || fileContent === savedContent} onClick={() => void saveProjectFile()} className="rounded-lg bg-accent px-3 py-1.5 text-[10px] font-semibold text-white disabled:opacity-40">Save file</button><button type="button" disabled={fileBusy || !openTabs.some(tab => tab.content !== tab.savedContent)} onClick={() => void saveAllProjectFiles()} className="rounded-lg border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">Save all ({openTabs.filter(tab => tab.content !== tab.savedContent).length})</button></div></div>{showHighlightedPreview ? <pre aria-label="Syntax highlighted project file preview" className="min-h-48 max-h-[32rem] overflow-auto rounded-lg border border-line bg-[#0d1117] p-3 text-[10px] leading-5"><code dangerouslySetInnerHTML={{ __html: fileContent ? highlightProjectFile(fileContent, openedFile) : '' }} /></pre> : <div>{openedFile && <div className="mb-2 grid grid-cols-1 gap-2 rounded-lg border border-line bg-primary p-2 sm:grid-cols-[1fr_1fr_auto]"><input ref={findInputRef} aria-label="Find text in file" value={findText} onChange={event => setFindText(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (event.shiftKey) findPreviousInProjectFile(); else findNextInProjectFile() } }} placeholder="Find text" className="min-w-0 rounded-md border border-line bg-panel px-2 py-1.5 text-[10px] text-fg" /><input aria-label="Replace text in file" value={replaceText} onChange={event => setReplaceText(event.target.value)} placeholder="Replace with" className="min-w-0 rounded-md border border-line bg-panel px-2 py-1.5 text-[10px] text-fg" /><div className="flex flex-wrap items-center gap-2"><span className="text-[9px] text-fg-3">{findText ? (fileContent.split(findText).length - 1).toLocaleString() + ' match(es)' : 'No search'}</span><button type="button" disabled={!findText || fileBusy} onClick={findPreviousInProjectFile} className="rounded-md border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">Find previous</button><button type="button" disabled={!findText || fileBusy} onClick={findNextInProjectFile} className="rounded-md border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">Find next</button><button type="button" disabled={!findText || fileBusy} onClick={replaceInProjectFile} className="rounded-md border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">Replace all</button></div></div>}<div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-primary px-2 py-2"><label htmlFor="project-editor-go-to-line" className="text-[9px] text-fg-3">Go to line</label><input ref={goToLineInputRef} id="project-editor-go-to-line" aria-label="Go to line" inputMode="numeric" pattern="[0-9]*" value={goToLine} onChange={event => setGoToLine(event.target.value.replace(/[^0-9]/g, '').slice(0, 8))} onKeyDown={event => { if (event.key === 'Enter') goToProjectLine() }} placeholder="Line number" className="w-24 rounded-md border border-line bg-panel px-2 py-1.5 text-[10px] text-fg" /><button type="button" disabled={!goToLine || fileBusy} onClick={goToProjectLine} className="rounded-md border border-line px-3 py-1.5 text-[10px] text-fg-2 disabled:opacity-40">Go</button><span className="ml-auto text-[9px] text-fg-3">{fileContent.split('\n').length.toLocaleString()} total lines</span><span className="w-full text-[9px] text-fg-3">Shortcuts: Ctrl/Cmd+S save · Ctrl/Cmd+Shift+S save all · Ctrl/Cmd+W close · Ctrl/Cmd+Shift+T reopen closed · Ctrl/Cmd+Tab switch tabs · Ctrl/Cmd+F find · Ctrl/Cmd+L go to line</span></div><div className="mb-2 flex min-h-48 items-stretch overflow-hidden rounded-lg border border-line bg-panel"><div ref={lineNumberRef} aria-hidden="true" className="max-h-[32rem] min-h-48 shrink-0 overflow-hidden border-r border-line bg-primary px-2.5 py-3 text-right font-mono text-[10px] leading-5 text-fg-4">{fileContent.split('\n').map((_, index) => <div key={index} className={index + 1 === cursorPosition.line ? 'text-accent-light' : ''}>{index + 1}</div>)}</div><textarea ref={editorRef} aria-label="Project file editor" onScroll={event => { if (lineNumberRef.current) lineNumberRef.current.scrollTop = event.currentTarget.scrollTop }} onClick={event => updateEditorCursor(event.currentTarget.selectionStart)} onKeyUp={event => updateEditorCursor(event.currentTarget.selectionStart)} onSelect={event => updateEditorCursor(event.currentTarget.selectionStart)} onKeyDown={event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'w') { event.preventDefault(); if (openedFile) closeProjectTab(openedFile) } else if ((event.ctrlKey || event.metaKey) && event.key === 'Tab') { event.preventDefault(); switchProjectTab(event.shiftKey ? -1 : 1) } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') { event.preventDefault(); findInputRef.current?.focus() } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') { event.preventDefault(); goToLineInputRef.current?.focus(); goToLineInputRef.current?.select() } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'g') { event.preventDefault(); if (event.shiftKey) findPreviousInProjectFile(); else findNextInProjectFile() } }} value={fileContent} onChange={event => { const value = event.currentTarget.value; setFileContent(value); updateEditorCursor(event.currentTarget.selectionStart); setOpenTabs(current => current.map(tab => tab.path === openedFile ? { ...tab, content: value } : tab)) }} disabled={!openedFile || fileBusy} spellCheck={false} wrap={editorWordWrap ? 'soft' : 'off'} className={`min-h-48 max-h-[32rem] min-w-0 flex-1 resize-y rounded-none border-0 bg-transparent p-3 font-mono text-[10px] leading-5 text-fg outline-none disabled:opacity-50 ${editorWordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre'}`} placeholder="Open a text file from the project tree." /></div>{openedFile && <div className="mt-1 flex flex-wrap justify-between gap-2 rounded-b-lg border border-line bg-primary px-3 py-1.5 text-[9px] text-fg-3"><span>{fileContent.split('\n').length.toLocaleString()} lines · {fileContent.length.toLocaleString()} characters · Ln {cursorPosition.line}, Col {cursorPosition.column}</span><span>{openedFile.split('.').pop()?.toUpperCase() || 'TEXT'} · {fileContent !== savedContent ? 'Unsaved changes' : 'Saved'}</span></div>}</div>}</div>
        </div>
      </section>}
      {projects.length ? <div className="grid gap-2">{projects.map(project => <article key={project.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-primary p-3">
        <div className="min-w-0 flex-1"><h5 className="m-0 truncate text-xs font-semibold text-fg">{project.name}</h5><p className="mb-0 mt-1 line-clamp-2 text-[10px] text-fg-3">{project.description || 'No project brief added.'}</p><p className="mb-0 mt-1 text-[9px] text-fg-3">Updated {new Date(project.updatedAt).toLocaleString()}</p><p className="mb-0 mt-1 truncate text-[9px] text-fg-3">{project.workspacePath ? `Folder: ${project.workspacePath}` : "No folder linked"}</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => void linkFolder(project)} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2">{project.workspacePath ? "Change folder" : "Link folder"}</button>{project.workspacePath && <button type="button" disabled={fileBusy} onClick={() => void browseProject(project)} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2 disabled:opacity-40">Browse files</button>}{project.workspacePath && <button type="button" onClick={() => void openProjectFolder(project)} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2">Open folder</button>}<button type="button" onClick={() => openProject(project)} className="rounded-lg bg-accent px-3 py-2 text-[10px] font-semibold text-white">Open workspace</button><button type="button" onClick={() => setProjects(current => current.filter(item => item.id !== project.id))} aria-label={`Remove ${project.name}`} className="rounded-lg border border-line px-3 py-2 text-[10px] text-fg-2">Remove</button></div>
      </article>)}</div> : <div className="rounded-xl border border-dashed border-line p-8 text-center"><p className="m-0 text-xs text-fg-3">Your project library is empty. Add your first project above.</p></div>}
    </section>
  )
}


function CliHubBrowser({ onBack }: { onBack: () => void }) {
  const [entries, setEntries] = useState<import('../../shared/cli-anything').CliHubEntry[]>([])
  const [categories, setCategories] = useState<string[]>([])
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setLoading(true)
    Promise.all([window.abyss.cliHub.list(), window.abyss.cliHub.categories()])
      .then(([items, groups]) => {
        if (!active) return
        setEntries(items)
        setCategories(groups)
        setError('')
      })
      .catch(reason => {
        if (active) setError(reason instanceof Error ? reason.message : 'Could not load the CLI-Hub registry.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])
  const filtered = entries.filter(entry => {
    if (category && (entry.category ?? '') !== category) return false
    const needle = query.trim().toLocaleLowerCase()
    return !needle || [entry.name, entry.id, entry.description, entry.requirements, entry.category]
      .some(value => value?.toLocaleLowerCase().includes(needle))
  })
  return (
    <section className="mx-auto w-full max-w-[820px]">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Community tool registry</p>
          <h3 className="mb-1 mt-1 text-lg font-semibold text-fg">CLI-Anything Hub</h3>
          <p className="m-0 text-xs text-fg-3">Discover agent-ready interfaces for creative apps, developer tools, and services.</p>
        </div>
        <button type="button" onClick={onBack} className="rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">Back</button>
      </div>
      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_190px]">
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search tools, apps, or capabilities…" aria-label="Search CLI-Hub" className="min-w-0 rounded-lg border border-line bg-primary px-3 py-2 text-sm text-fg outline-none focus:border-accent" />
        <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Filter by category" className="rounded-lg border border-line bg-primary px-3 py-2 text-sm text-fg">
          <option value="">All categories</option>
          {categories.map(item => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      {loading ? <p className="rounded-xl border border-line bg-primary p-5 text-sm text-fg-3">Loading the official registry…</p>
        : error ? <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4"><p className="m-0 text-sm text-fg">{error}</p><p className="mb-0 mt-2 text-xs text-fg-3">Registry access is read-only. Check your connection and reopen this panel to retry.</p></div>
          : (
            <>
              <div className="mb-3 flex items-center justify-between text-[11px] text-fg-3"><span>{filtered.length} of {entries.length} tools</span><span>Discovery only · no installation or execution</span></div>
              <div className="grid max-h-[min(480px,52vh)] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filtered.map(entry => (
                  <article key={entry.id} className="rounded-xl border border-line bg-primary p-3">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="m-0 text-sm font-semibold text-fg">{entry.name}</h4>
                      <span className="shrink-0 rounded-full border border-line px-2 py-1 text-[10px] text-fg-3">{entry.category ?? 'Other'}</span>
                    </div>
                    <p className="mb-3 mt-2 text-xs leading-relaxed text-fg-2">{entry.description ?? 'No description supplied.'}</p>
                    <div className="space-y-1 text-[10px] text-fg-3">
                      {entry.version && <p className="m-0">Version: {entry.version}</p>}
                      {entry.requirements && <p className="m-0">Requires: {entry.requirements}</p>}
                      {entry.homepageUrl && <p className="m-0 break-all">Homepage: {entry.homepageUrl}</p>}
                    </div>
                    <p className="mb-0 mt-3 border-t border-line pt-2 text-[10px] text-amber-300">Source review required before use</p>
                  </article>
                ))}
                {filtered.length === 0 && <p className="rounded-xl border border-line p-4 text-xs text-fg-3 sm:col-span-2">No registry entries match those filters.</p>}
              </div>
            </>
          )}
    </section>
  )
}

export function StudioHub({ onClose, onLaunch }: { onClose: () => void; onLaunch: (prompt: string, workspace?: string) => void }) {
  const [trainingOpen, setTrainingOpen] = useState(false)
  const [projectLibraryOpen, setProjectLibraryOpen] = useState(false)
  const [cliHubOpen, setCliHubOpen] = useState(false)
  const [trainingModule, setTrainingModule] = useState<'menu' | 'malware' | 'network' | 'live'>('menu')
  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm"
      role="presentation"
      onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="studio-hub-title"
        className="max-h-[min(760px,90vh)] w-full max-w-[960px] overflow-y-auto rounded-2xl border border-line bg-panel p-6 shadow-2xl"
      >
        {cliHubOpen ? <CliHubBrowser onBack={() => setCliHubOpen(false)} /> : projectLibraryOpen ? <ProjectLibrary onBack={() => setProjectLibraryOpen(false)} onLaunch={onLaunch} /> : trainingOpen ? (
          trainingModule === 'malware' ? <TrainingLesson onBack={() => setTrainingModule('menu')} />
            : trainingModule === 'network' ? <NetworkTrafficLesson onBack={() => setTrainingModule('menu')} />
            : trainingModule === 'live' ? <LiveTrafficCapture onBack={() => setTrainingModule('menu')} />
              : (
                <section className="mx-auto w-full max-w-[720px]">
                  <button type="button" onClick={() => setTrainingOpen(false)} className="mb-5 rounded-lg border border-line px-3 py-2 text-xs text-fg-2 hover:bg-hover">← Back to studios</button>
                  <p className="m-0 text-[10px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI Training Center</p>
                  <h3 className="mb-2 mt-1 text-lg font-semibold text-fg">Choose a training module</h3>
                  <p className="mb-5 mt-0 text-xs text-fg-3">Fictional exercises plus an optional, explicitly started local live-capture lab.</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button type="button" onClick={() => setTrainingModule('malware')} className="rounded-xl border border-line bg-primary p-4 text-left hover:border-accent"><span className="text-sm font-semibold text-fg">Malware Analysis</span><span className="mt-2 block text-xs text-fg-3">Recognize suspicious behavior, persistence clues, and process chains.</span><span className="mt-4 block text-xs font-semibold text-accent-light">Play lesson →</span></button>
                    <button type="button" onClick={() => setTrainingModule('network')} className="rounded-xl border border-line bg-primary p-4 text-left hover:border-accent"><span className="text-sm font-semibold text-fg">Network Traffic Analysis</span><span className="mt-2 block text-xs text-fg-3">Read fictional packet records, identify protocols, and investigate suspicious patterns.</span><span className="mt-4 block text-xs font-semibold text-accent-light">Play lesson →</span></button>
                  <button type="button" onClick={() => setTrainingModule('live')} className="rounded-xl border border-line bg-primary p-4 text-left hover:border-accent"><span className="text-sm font-semibold text-fg">Live Network Capture</span><span className="mt-2 block text-xs text-fg-3">Inspect live packet headers and connection metadata locally.</span><span className="mt-4 block text-xs font-semibold text-accent-light">Open live lab →</span></button>
                  </div>
                </section>
              )
        ) : (
          <>
            <header className="mb-6 flex items-start justify-between gap-4">
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-light">Wicked AI</p>
                <h2 id="studio-hub-title" className="m-0 text-xl font-semibold text-fg">Studio Hub</h2>
                <p className="mt-2 max-w-[620px] text-sm text-fg-3">
                  Choose a workspace. Available foundations open with a task prompt; planned studios start with a scoped implementation session.
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Close Studio Hub" className="rounded-lg border border-line px-3 py-2 text-sm text-fg-2 hover:bg-hover">Close</button>
            </header>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-primary p-4"><div><h3 className="m-0 text-sm font-semibold text-fg">Project Library</h3><p className="mb-0 mt-1 text-[11px] text-fg-3">Save project briefs and reopen focused workspaces.</p></div><button type="button" onClick={() => setProjectLibraryOpen(true)} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white">Open project library</button></div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-primary p-4"><div><h3 className="m-0 text-sm font-semibold text-fg">CLI-Anything Hub</h3><p className="mb-0 mt-1 text-[11px] text-fg-3">Search community-built agent interfaces for creative and developer applications. Discovery only.</p></div><button type="button" onClick={() => setCliHubOpen(true)} className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-light hover:bg-accent hover:text-white">Browse tool registry</button></div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {STUDIOS.map(studio => (
                <article key={studio.id} className="flex flex-col rounded-xl border border-line bg-primary/70 p-4">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="m-0 text-sm font-semibold text-fg">{studio.name}</h3>
                    <span className={studio.status === 'foundation'
                      ? 'rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300'
                      : 'rounded-full border border-line-strong bg-hover px-2 py-1 text-[10px] text-fg-3'}>
                      {STUDIO_STATUS_LABEL[studio.status]}
                    </span>
                  </div>
                  <p className="mb-3 mt-0 text-xs leading-relaxed text-fg-3">{studio.description}</p>
                  <ul className="mb-4 mt-0 grid list-disc gap-1 pl-4 text-xs text-fg-2">
                    {studio.capabilities.map(capability => <li key={capability}>{capability}</li>)}
                  </ul>
                  <button
                    type="button"
                    onClick={() => studio.id === 'training' ? (setTrainingModule('menu'), setTrainingOpen(true)) : onLaunch(studio.launchPrompt)}
                    className="mt-auto self-start rounded-lg border border-accent/40 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-light transition-colors hover:bg-accent hover:text-white"
                  >
                    {studio.id === 'training' ? 'Open training center' : studio.status === 'foundation' ? 'Open workspace' : 'Start implementation plan'}
                  </button>
                </article>
              ))}
            </div>
            <p className="mb-0 mt-5 border-t border-line pt-4 text-[11px] text-fg-3">
              Planned studios start a design and implementation task; they do not imply integrations or tools are already installed.
            </p>
          </>
        )}
      </section>
    </div>
  )
}
