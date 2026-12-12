export type StudioStatus = 'foundation' | 'planned' | 'experimental'

export interface StudioDefinition {
  id: string
  name: string
  description: string
  status: StudioStatus
  capabilities: string[]
}

export const STUDIOS: StudioDefinition[] = [
  {
    id: 'development',
    name: 'Development Studio',
    description: 'Build, edit, debug, test, and manage software projects.',
    status: 'foundation',
    capabilities: ['Workspace and file tools', 'AI coding agent', 'Terminal and browser'],
  },
  {
    id: 'reverse-engineering',
    name: 'Reverse Engineering',
    description: 'Organize binary investigations and connect supported analysis tools.',
    status: 'planned',
    capabilities: ['Ghidra integration', 'REA adapter', 'Binary analysis cases'],
  },
  {
    id: 'defensive-security',
    name: 'Defensive Security',
    description: 'Analyze threats, inspect network traffic, and create defensive reports.',
    status: 'planned',
    capabilities: ['Static malware analysis', 'PCAP inspection', 'Detection engineering'],
  },
  {
    id: 'game-research',
    name: 'Game Modification & Security',
    description: 'Create offline mods and study game and Windows internals in controlled labs.',
    status: 'planned',
    capabilities: ['Single-player modding', 'Memory analysis learning', 'Defensive compatibility research'],
  },
  {
    id: 'osint',
    name: 'OSINT Studio',
    description: 'Conduct passive public-source research with traceable evidence.',
    status: 'foundation',
    capabilities: ['Passive lookups', 'Source notes', 'Case reporting'],
  },
  {
    id: 'training',
    name: 'Training Center',
    description: 'Learn through guided, resettable cybersecurity and network exercises.',
    status: 'planned',
    capabilities: ['Malware-analysis mini-games', 'Network traffic exercises', 'Guided lessons'],
  },
  {
    id: 'integrations',
    name: 'Plugin & Integration Center',
    description: 'Manage MCP servers, skills, plugins, and external tool permissions.',
    status: 'foundation',
    capabilities: ['MCP connectors', 'Skills and plugins', 'Integration permissions'],
  },
]

export const STUDIO_STATUS_LABEL: Record<StudioStatus, string> = {
  foundation: 'Existing foundation',
  planned: 'Planned',
  experimental: 'Experimental',
}
