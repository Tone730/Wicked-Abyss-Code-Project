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
    launchPrompt: 'Open Development Studio and drive the selected project toward a complete, demonstrable workflow. First inspect the workspace, repository state, existing files, scripts, tests, and current UI-to-backend wiring; do not repeat checks already established in this session. Build a concise feature-to-UI map and identify the highest-impact incomplete user journey. Then work through that journey in a substantial, coherent batch: finish the UI, backend/IPC wiring, error and cancellation paths, persistence where required, focused regression tests, and documentation. Prefer completing one end-to-end capability over adding isolated helpers or another plan. Preserve existing behavior and user data, inspect diffs, run focused tests and the full available validation suite, and report exact commit/test evidence plus anything still needing manual QA. Never claim unverified behavior. Do not access or modify any production VPS.',
  },
  {
    id: 'reverse-engineering',
    name: 'Reverse Engineering',
    description: 'Organize authorized binary investigations and connect supported analysis tools.',
    status: 'foundation',
    capabilities: ['PE, ELF, and Mach-O static metadata inspection', 'Imports, exports, dependencies, symbols, and build provenance', 'Bounded ASCII/UTF-16 string extraction', 'Hash-backed investigation cases and reconstruction dossiers', 'Read-only Ghidra and IDA installation discovery; opt-in official Hex-Rays IDA MCP connector preset; live analysis adapter requires user prerequisites'],
    launchPrompt: 'Open the existing Wicked AI Reverse Engineering workspace and use its implemented offline case, binary-header, PE/ELF/Mach-O metadata, dependency, symbol, string, and reconstruction-dossier tools as one workflow. Start by recording the input hash and case provenance, run bounded static inspection, preserve unresolved versus defined symbols, summarize format limitations, and export a traceable dossier. Detect Ghidra and IDA only through their read-only discovery helpers. Offer the official Hex-Rays IDA MCP connector preset only as an explicit opt-in; do not install dependencies, launch processes, or claim live analysis is connected until the user has installed prerequisites and mcp_test succeeds. Do not execute samples. Support only software the user owns or is authorized to analyze; do not bypass third-party DRM, licensing, or access controls.',
  },
  {
    id: 'defensive-security',
    name: 'Defensive Security',
    description: 'Analyze threats, inspect network traffic, and create defensive reports.',
    status: 'foundation',
    capabilities: ['Offline PCAP/PCAPNG metadata capture and parsing', 'Chronological network-evidence timelines with optional DNS annotation', 'Synthetic defensive training scenarios', 'Static binary metadata and strings for triage; no sample execution'],
    launchPrompt: 'Open the existing Wicked AI Defensive Security workspace and assemble a complete offline evidence workflow from the available PCAP/PCAPNG metadata parser, network-evidence timeline, and bounded static binary inspection. Preserve original evidence, record hashes and timestamps, label inferred DNS associations as optional annotations, and distinguish observations from conclusions. Use synthetic training data for exercises. Never execute unknown samples, scan external targets, or add offensive capabilities. Clearly label YARA/Sigma authoring and dynamic sandbox analysis unavailable unless implemented and verified.',
  },
  {
    id: 'game-research',
    name: 'Game Development & Modding',
    description: 'Build and inspect Roblox, FiveM, and RedM projects, create editable 3D assets, and validate game-ready files offline.',
    status: 'foundation',
    capabilities: [
      'Roblox Rojo and FiveM/RedM manifest inspection',
      'OBJ mesh generation, validation, cleanup, and transforms',
      'UV, material, LOD, bounds, and topology analysis',
      'Collision proxy generation and texture-header inspection',
      'FiveM resource authoring, native engineering, NUI, server operations, and resource security skills',
      'FiveM clothing/ped asset provenance, rigging, texture, and packaging workflow',
      'Roblox Luau, RedM, Blender, and game-asset skill guides',
    ],
    launchPrompt: 'Open the Wicked AI Game Development & Modding workspace. Start by inspecting the selected local project and identifying whether it targets Roblox, FiveM, or RedM. For FiveM/RedM load the matching resource-authoring, native-engineering, NUI, resource-security, and server-operations skills; for clothing/peds also load fivem-clothing-assets and game-character-rigging. Use the existing manifest validator and game-asset pipeline where applicable. Inspect fxmanifest.lua references and verify event trust boundaries. For 3D assets, validate OBJ geometry, UVs, materials, topology, bounds, LODs, and collision proxies before export. Clearly distinguish generated/validated files from assets that still require Blender, Roblox Studio, or a game runtime for final verification. Do not claim Ghidra, game runtimes, or external tools are installed unless detected. Keep work offline and authorized; do not implement multiplayer cheats, anti-cheat bypasses, or stealth/evasion functionality.',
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
  {
    id: 'api-engineering',
    name: 'API Engineering',
    description: 'Discover website APIs, generate typed clients, curate OpenAPI specifications, and bridge MCP and REST tools.',
    status: 'experimental',
    capabilities: [
      'API Anything website-operation discovery through MCP',
      'Reverse API Engineer browser-traffic to typed-client workflow',
      'Native offline HAR-to-OpenAPI 3.0.3 draft generation with credential/body redaction',
      'Offline OpenAPI 3.0/3.1 structural validation before SDK generation',
      'HAR/mitmproxy capture curation guidance',
      'OpenAPI client and server generation workflow',
      'Authenticated loopback MCP-to-REST bridge guidance',
    ],
    launchPrompt: 'Open API Engineering. Run validate_openapi_json against a reviewed JSON specification before SDK generation; it checks document structure without resolving external references or contacting servers. For an authorized local HAR capture, run har_to_openapi to create a conservative OpenAPI 3.0.3 draft without replaying requests or exporting credentials/body samples; review and complete schemas before use. Then load api-anything for website operation discovery and reverse-api-engineer for typed client generation from authorized browser traffic. Load traffic-to-openapi when a HAR/mitmproxy capture needs a curated spec, openapi-client-generation for SDK generation, and mcp-openapi-bridge when another local app needs REST/OpenAPI access to MCP tools. Read docs/API-ENGINEERING.md for the full pipeline. Treat captures as secrets, redact credentials, inspect generated code/specs before execution, begin with read-only operations, and require explicit approval for writes. The bundled skills are guidance only: do not claim optional CLIs are installed or bridges are running until detected and verified. Never use a production VPS.',
  },
]

export const STUDIO_STATUS_LABEL: Record<StudioStatus, string> = {
  foundation: 'Existing foundation',
  planned: 'Planned',
  experimental: 'Experimental',
}
