# Windows Reverse Engineering and Binary Tooling

## Supported tool research tracks

| Tool | Intended role | Integration posture |
|---|---|---|
| [Detect It Easy](https://github.com/horsicq/Detect-It-Easy) | File type/compiler/packer triage | Static identification first; heuristic output only |
| [dnSpyEx](https://github.com/dnSpyEx/dnSpy) | .NET metadata, IL, decompiler and debugger | Authorized managed assemblies; reconstructed code is not original source |
| [x64dbg](https://github.com/x64dbg/x64dbg) | Native Windows debugger | Isolated authorized lab only |
| [ScyllaHide](https://github.com/x64dbg/ScyllaHide) | Debugger compatibility research | Never for anti-cheat, DRM, EDR, or licensing evasion |
| [System Informer](https://github.com/winsiderss/systeminformer) | Process, handle, module and system inspection | No silent driver installation or elevation |
| [Binary Ninja](https://binary.ninja/) | Commercial binary analysis platform and API | Check license/edition and SDK compatibility before integration |
| [crackmes.one](https://crackmes.one/) | Intentionally vulnerable reverse-engineering practice challenges | Training only; verify challenge terms and isolate samples |

## Training challenges

[crackmes.one](https://crackmes.one/) is a purpose-built reverse-engineering challenge community. Its FAQ explicitly prohibits commercial software cracking, DRM circumvention, game cheats/trainers, and real malware, and recommends isolated VMs with snapshots and networking disabled for challenge execution. Wicked AI may use it as a human-selected educational reference, but does not automatically download or execute challenge files. Review challenge descriptions and rules first; preserve hashes and analyze statically before any authorized isolated run. See the [FAQ](https://www.crackmes.one/faq) and [submission rules](https://crackmes.one/upload/crackmerules).

## Integration roadmap
1. Static PE/ELF/Mach-O identification, hashing, imports, sections, resources, signatures, and strings.
2. Structured case evidence and reproducible analysis notes.
3. Optional adapters for installed tools, each with explicit executable path/version discovery and no automatic sample execution.
4. User-approved isolated dynamic-analysis recipes with snapshots and network isolation.
5. Optional Binary Ninja plugin/API adapter only after licensing and SDK validation.

## Boundaries
- No DRM/license/activation bypass, commercial software cracking, stolen keys, anti-cheat evasion, or access-control circumvention.
- No automatic download or execution of binaries from challenge or file-sharing sites.
- Do not trust downloads from `skidbuilder.store` or `crackshit.vercel.app` as vetted sources. They are not approved dependencies in this project; any artifact from an unfamiliar site requires independent provenance, license, and malware review.
- Static detection is not a malware verdict. Decompilation cannot reliably restore original source names/comments. Dynamic behavior is not verified unless it was actually run in a disposable authorized lab.
