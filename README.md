# Wicked AI

Wicked AI is a local-first desktop workspace for AI-assisted software development, reverse engineering, defensive security research, authorized offline game modification, passive OSINT, and interactive technical training.

The application is built with Electron, React, TypeScript, Vite, Tailwind CSS, and Zustand. Its current foundation includes a tool-using coding agent, workspace-aware file operations, command approvals, local llama.cpp model support, optional API-backed models, chat history, memory/knowledge, skills, Lua plugins, MCP connectors, and an embedded browser.

> **Implementation status:** the existing coding assistant is the foundation. Studios marked planned or experimental in the application are not represented as finished integrations until their code and tests are complete.

## Wicked AI studios

- **Development Studio** — project workspaces, AI coding, debugging, build and test workflows.
- **Reverse Engineering Studio** — planned Ghidra and REA adapters, binary metadata, analysis cases, and reports.
- **Defensive Security Studio** — guided fictional network exercises plus a local metadata-only traffic viewer with live TShark capture, PCAP/PCAPNG import, packet search and protocol filters, endpoint/connection summaries, evidence-based triage alerts, analyst review tracking, and CSV/text report export. Static malware-analysis tooling, deeper PCAP dissection, detection engineering, and isolated dynamic-analysis labs remain planned.
- **Game Modification & Security Research** — offline/single-player modding, authorized asset inspection, Windows internals learning, and defensive compatibility research.
- **OSINT Studio** — passive public-source research with source provenance and case notes.
- **Training Center** — guided, resettable malware-analysis and network-traffic exercises using safe or synthetic material.
- **Plugin & Integration Center** — MCP connectors, reusable skills, plugins, and permission management.

## Safety and privacy principles

- Project files and analysis cases stay local by default.
- File writes, command execution, and external integrations use explicit permission boundaries.
- Unknown samples are not automatically executed on the host.
- Security workflows prioritize defensive analysis, education, and isolated labs.
- No operational anti-cheat bypasses, multiplayer cheating, or unauthorized tampering.
- No production server is accessed, changed, or deployed to by default.
- API keys are not committed to source control.

## Requirements

- Windows 10 or 11, 64-bit, for the packaged desktop build.
- Node.js 22 or newer.
- pnpm.
- Optional: a compatible NVIDIA GPU and sufficient system memory for local GGUF models.
- Optional: local inference; Wicked AI can install official llama.cpp Windows x64 CPU, Vulkan, or NVIDIA CUDA runtimes from Settings > Connection, then download GGUF models from its keyless model library.
- Optional, for live network training: Wireshark with TShark installed and available on `PATH`; Windows capture may also require Npcap and approved capture permissions.

## Development

```powershell
pnpm install
pnpm typecheck
pnpm build
```

Create a Windows installer:

```powershell
pnpm dist
```

The installer is written to `release`.

## Live network training

The Training Center includes fictional packet exercises and an optional local traffic-analysis screen. Live capture and saved-capture import require Wireshark/TShark to be installed separately. The reader supports `.pcap` and `.pcapng` files and processes at most 500 packets per import; the dashboard retains the latest 150 packet-metadata records in memory. The capture process reads timestamps, endpoint addresses, ports, protocol labels, and frame lengths only; it does not request packet payloads or send traffic data to a remote service. Optional DNS query names and answer IPs are off by default and require explicit opt-in; turning the option off clears those fields from the current sample. The live lab can export filtered metadata as CSV and investigation summaries as text, but never exports packet payloads or rewrites the original capture file. Capture starts only after the user selects an interface and presses Start, and stops when the user presses Stop or leaves the live lab. Use only on networks and devices you own or are authorized to monitor. Automated alerts are local investigation leads, not threat-intelligence verdicts.

## Local model library

Wicked AI includes a keyless GGUF catalogue with curated abliterated and uncensored community models. From Settings > Connection, choose an official llama.cpp Windows x64 CPU, Vulkan, or NVIDIA CUDA 12.4/13.5 runtime, then download a model directly into the app's local model folder. CPU is the compatibility baseline; Vulkan supports compatible NVIDIA, AMD, and Intel graphics; CUDA packages are for NVIDIA GPUs and require a compatible NVIDIA driver. Downloads show progress, can be cancelled, are written to temporary files, and are checked for a GGUF header and a plausible minimum size before being installed. The runtime installer checks the official release asset size, ZIP signature, and published SHA-256 digest when available before extraction. Failed or cancelled downloads do not become selectable models.

If the selected local model fails to start, Wicked AI can try another installed GGUF model, preferring smaller files first. This fallback requires the local llama.cpp runtime and at least one other installed model. The CPU runtime is a compatibility baseline; Vulkan and CUDA builds can accelerate inference on supported hardware. The installer only offers packages published by the official llama.cpp release.

Model weights are not bundled in the installer or Git repository. They are downloaded on demand from their upstream Hugging Face repositories. Review each model card and license before use; model sizes and memory requirements shown in the catalogue are estimates.

New local model files are looked up under:

```text
%LOCALAPPDATA%\Wicked AI\local
```

The app continues to use an existing legacy model folder at `%LOCALAPPDATA%\AbyssCode\local` when that folder exists and the new Wicked AI folder has not yet been created. The legacy `ABYSS_LOCAL_DIR` environment override remains supported; new setups may use `WICKED_AI_LOCAL_DIR`.

## Existing user-data compatibility

Wicked AI selects its application-data profile without copying, merging, overwriting, or deleting either profile:

- If \`%APPDATA%\Wicked AI\` is a directory containing entries, it is used.
- Otherwise, if \`%APPDATA%\AbyssCode\` is a directory, the legacy directory is reused. This includes the case where the new Wicked AI directory exists but is empty.
- If the legacy directory is missing or is not a directory, the Wicked AI directory is selected.

If both profiles contain data, the populated Wicked AI profile takes priority and the legacy profile is left untouched; the two profiles are not merged. Before upgrading or changing installations, make a separate backup of important projects and, if desired, the application-data folder. Do not treat profile selection as a backup or recovery mechanism.

**Encrypted credentials:** API keys and provider credentials are protected with Electron \`safeStorage\`, which uses the operating system's account-backed encryption (DPAPI on Windows). Credentials are expected to remain usable during an ordinary upgrade under the same Windows user account, but copying the profile to another Windows account or PC may make the encrypted values undecryptable. Keep a secure copy of credentials or be prepared to enter them again after moving to another account or machine. Never put API keys in project files or source control.

The default new project folder is \`Documents\\Wicked AI\`. Previously selected workspace folders remain unchanged.

## AI-agent continuation rules

When another AI or developer continues this repository, read [the AI Builder Handoff](docs/AI-BUILDER-HANDOFF.md) and follow its **Mandatory living checklist, feature tracking, and research loop**. Maintain checklists as work progresses: add new features and verification tasks, update changed acceptance criteria, and remove or mark superseded items with a reason. Verify each completed item with recorded tests, exact commit/CI evidence, and separate manual QA status before checking it off. Keep Now / Next / Later research lists current, suggest useful expansions and tools to investigate, and report completed, unverified, added, removed, and blocked work honestly. Never mark Wick testing complete until the owner confirms it.

## Project status and roadmap

- [AI Builder Handoff & Completion Blueprint](docs/AI-BUILDER-HANDOFF.md) — detailed instructions for another AI/developer, verified baseline, current capabilities, unfinished work, priorities, expansion ideas, safety rules, and release acceptance criteria.
- [Product roadmap](docs/WICKED_AI_ROADMAP.md) — milestones, planned integrations, and current implementation status.
- [Multi-provider capability roadmap](docs/AI-CAPABILITY-ROADMAP.md) — provider-neutral AI and agent architecture.

## Acknowledgements

Wicked AI evolves an existing desktop assistant foundation with authorization from its original author. Original project attribution and applicable terms remain acknowledged; see the repository's LICENSE and upstream project history for the source project's notices.
