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


## Implemented static inspection

The current reconstruction dossier can statically inspect PE, ELF, and Mach-O headers and selected metadata. For PE files it reports bounded import/export names, delay imports, resources as directory metadata, TLS callback RVAs, CodeView/PDB identity records, section permissions, declared mitigation flags, and certificate-table structure. Certificate-table presence is not signature validation or publisher trust.

For managed PE files, the standalone inspector and reconstruction dossier additionally inspect the CLR header and metadata root: CLR runtime header version, metadata version string, entry-point token, CLR flags, metadata streams, heap-width flags, and bounded row counts. They decode bounded TypeRef, TypeDef, Field, and MethodDef names and selected flags/RVAs, emit ECMA-335 metadata tokens for TypeDef, Field, and MethodDef rows, link fields and methods to their declaring TypeDef when standard FieldList/MethodList indexes are available, and report Assembly identity/version plus AssemblyRef dependency names/versions. FieldPtr/MethodPtr indirection is explicitly reported without guessing owner links. Method signatures decode a bounded subset of ECMA-335 calling conventions and common primitive, class/value-type token, pointer, by-reference, SZARRAY, multidimensional array, and generic-instantiation forms. Unsupported or malformed signature encodings are marked unavailable or partial; they are not guessed. Metadata table layouts and heap indexes are bounds-checked before decoding. This remains static inspection: it does not load the assembly, execute IL, decode method bodies, fully resolve every signature/type token, or establish that a dependency is present or trusted.

All parsing is bounded and read-only. Malformed RVAs, stream offsets, truncated tables, and ambiguous section mappings are reported as issues rather than treated as valid metadata. These reports are observations, not malware verdicts or proof of safe behavior.

## Boundaries
- No DRM/license/activation bypass, commercial software cracking, stolen keys, anti-cheat evasion, or access-control circumvention.
- No automatic download or execution of binaries from challenge or file-sharing sites.
- Do not trust downloads from `skidbuilder.store` or `crackshit.vercel.app` as vetted sources. They are not approved dependencies in this project; any artifact from an unfamiliar site requires independent provenance, license, and malware review.
- Static detection is not a malware verdict. Decompilation cannot reliably restore original source names/comments. Dynamic behavior is not verified unless it was actually run in a disposable authorized lab.
