export type StudioStatus = 'foundation' | 'planned' | 'experimental'

export interface StudioDefinition {
  id: string
  name: string
  description: string
  status: StudioStatus
  capabilities: string[]
  launchPrompt: string
}

export const STUDIOS: StudioDefinition[] = [
  {
    id: 'development',
    name: 'Development Studio',
    description: 'Build, edit, debug, test, and manage software projects.',
    status: 'foundation',
    capabilities: ['Workspace and file tools', 'AI coding agent', 'Terminal and browser'],
    launchPrompt: 'Open Development Studio. First inspect the current project workspace and its existing files, scripts, tests, and git state. Report what is already implemented, identify the most useful small next improvement, then make and test that change. Do not claim a feature works unless you verify it. Preserve existing user files and do not access or modify any production VPS.',
  },
  {
    id: 'reverse-engineering',
    name: 'Reverse Engineering',
    description: 'Organize authorized binary investigations and connect supported analysis tools.',
    status: 'planned',
    capabilities: ['Ghidra integration', 'REA adapter', 'Binary analysis cases'],
    launchPrompt: 'Start the Wicked AI Reverse Engineering Studio implementation. Inspect the repository for existing binary-analysis capabilities and integration patterns. Propose a concrete, safe first milestone for authorized offline binaries, including a Ghidra adapter design and REA integration discovery. Do not claim either tool is installed or connected unless verified. Keep analysis local or in an isolated lab and do not build credential theft, persistence, evasion, or unauthorized access features.',
  },
  {
    id: 'defensive-security',
    name: 'Defensive Security',
    description: 'Analyze threats, inspect network traffic, and create defensive reports.',
    status: 'planned',
    capabilities: ['Static malware analysis', 'PCAP inspection', 'Detection engineering'],
    launchPrompt: 'Start the Wicked AI Defensive Security Studio implementation. Inspect current code and identify a small, testable first feature for safe static malware triage or offline PCAP inspection. Define inputs, outputs, privacy boundaries, and tests before implementation. Keep analysis defensive and sandboxed; do not execute unknown samples or add offensive capabilities.',
  },
  {
    id: 'game-research',
    name: 'Game Modification & Security',
    description: 'Create offline mods and study game and Windows internals in controlled labs.',
    status: 'planned',
    capabilities: ['Single-player modding', 'Memory analysis learning', 'Defensive compatibility research'],
    launchPrompt: 'Start the Wicked AI Game Modification & Security Research Studio implementation. Inspect existing project structure and propose the first safe offline/single-player research workflow. Focus on authorized modding, Windows internals education, memory-analysis learning, and defensive compatibility testing. Do not implement multiplayer cheats, anti-cheat bypasses, or stealth/evasion functionality.',
  },
  {
    id: 'osint',
    name: 'OSINT Studio',
    description: 'Conduct passive public-source research with traceable evidence.',
    status: 'foundation',
    capabilities: ['Passive lookups', 'Source notes', 'Case reporting'],
    launchPrompt: 'Open OSINT Studio. Inspect the existing OSINT tools and their permission/safety boundaries. Summarize which passive public-source workflows are actually implemented, then identify one useful improvement to evidence capture or source attribution. Do not perform intrusive scanning, access private accounts, or infer sensitive personal traits.',
  },
  {
    id: 'training',
    name: 'Training Center',
    description: 'Practice with offline malware-analysis and network-traffic exercises, plus an optional local capture lab.',
    status: 'foundation',
    capabilities: ['Synthetic malware-analysis lessons', 'Synthetic network traffic exercises', 'Optional local live-capture lab', 'Hints, scoring, and explanations'],
    launchPrompt: 'Start implementing the Wicked AI Training Center. Design the first interactive, resettable lesson as a safe mini-game: identify suspicious behavior from a fictional, pre-generated malware-analysis report and explain each clue. Include scoring, hints, a reset action, and a clear answer explanation. Then inspect the current UI architecture and implement the smallest working version with tests. Do not execute malware or use real victim data.',
  },
  {
    id: 'integrations',
    name: 'Plugin & Integration Center',
    description: 'Manage MCP servers, skills, plugins, and external tool permissions.',
    status: 'foundation',
    capabilities: ['MCP connectors', 'Skills and plugins', 'Integration permissions'],
    launchPrompt: 'Open the Wicked AI Plugin & Integration Center. Inspect the existing plugin, MCP, and skills management code. Summarize the integrations and permission controls that are genuinely implemented, identify any security or usability gaps, and make one small tested improvement. Never expose stored credentials or weaken approval controls.',
  },
]

export const STUDIO_STATUS_LABEL: Record<StudioStatus, string> = {
  foundation: 'Existing foundation',
  planned: 'Planned',
  experimental: 'Experimental',
}
