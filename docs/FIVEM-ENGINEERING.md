# FiveM / CitizenFX Engineering Pack

Wicked AI includes specialist workflows for building resources and tooling around FiveM and RedM. Primary sources: [CitizenFX/FiveM source](https://github.com/citizenfx/fivem), [FiveM documentation](https://docs.fivem.net/), [scripting manual](https://docs.fivem.net/docs/scripting-manual/), [native reference](https://docs.fivem.net/natives/), and [CitizenFX server data](https://github.com/citizenfx/cfx-server-data).

## Bundled skills
- fivem-development: resource engineering, manifests, server/client trust boundaries.
- fivem-resource-authoring: complete resource layout, runtimes, framework adapters.
- fivem-native-engineering: native lookup and Lua/JS/C# runtime-aware implementation.
- fivem-nui: NUI contracts, lifecycle, focus, responsive UI.
- fivem-resource-security: event abuse, permissions, injection, persistence, performance.
- fivem-server-operations: artifact/config/resource readiness and txAdmin practices.
- fivem-clothing-assets: authorized clothing/ped asset inspection, rigging, texture and packaging workflow.

## Architecture notes
CitizenFX is more than a script collection. Its documented layout includes native framework code under code/, supporting projects under ext/, runtime data under data/, and vendored dependencies. Components include resource-system code, Lua and V8 scripting runtimes, Mono/.NET support, NUI, networking, server implementation, and GTA-specific components. Use these as architecture-reading entry points, not as permission to treat private implementation details as stable public APIs.

Official native code-generation tooling can emit Lua, JavaScript, C#, TypeScript declarations, JSON and Markdown from native declarations. Prefer the published native reference and generated declarations over guessed signatures.

## Current Wicked AI capabilities and limitations
- Existing game project tools inspect FiveM/RedM fxmanifest.lua declarations and validate referenced resource files.
- Existing game-asset tools inspect and transform supported OBJ meshes, UVs, materials, topology, bounds, LODs, collision proxies, and common texture headers.
- Skills guide native lookup, secure resource architecture, NUI, and clothing asset production.
- This pack does not install FXServer, connect to a server, compile CitizenFX, or provide a verified YDD/YTD/YMT compiler.
- A generic mesh preview or OBJ/GLB export is not a compiled GTA streaming asset. In-game verification needs a supported conversion pipeline and isolated local FiveM test.
- No user VPS is used or modified by these workflows.

## CitizenFX source build
Building the CitizenFX source tree is a separate, heavyweight contributor workflow with Visual Studio, .NET, Python, MSYS2, Node/Yarn, submodules, generated bindings, and game-specific build steps. Inspect and explain prerequisites before attempting such a build; do not launch a full framework build merely to create a resource.

## Safe workflow
1. Identify resource, NUI, native/API, server operations, or clothing asset task.
2. Load matching skills and inspect the local project before editing.
3. Preserve originals and record asset provenance/licenses.
4. Validate manifests and referenced paths; test pure logic.
5. Use only a disposable local server for runtime validation.
6. Report implemented, statically validated, and runtime-tested capabilities separately.

## Dedicated NUI bridge audit

The read-only `audit_fivem_nui` tool scans a bounded set of Lua/JavaScript/TypeScript source files for NUI callback response coverage, browser bridge endpoint names, duplicate callback registrations, focus acquire/release coverage, resource-stop focus cleanup, and explicit `nui_callback_strict_mode` configuration. It does not contact FXServer or execute resource code. Focus and callback findings are heuristic review prompts: the scanner does not prove that every branch releases focus or that framework wrappers are understood.

## Static server-event review

The game-project validator now performs an additional bounded, read-only pass over `.lua` files listed by `server_script` and `server_scripts` in `fxmanifest.lua`, expanding safe wildcard patterns (up to 40 resolved files, each capped at 256 KiB). It identifies literal `RegisterNetEvent` and `RegisterServerEvent` registrations and emits human-review prompts when nearby code does not show a recognizable authorization/caller-validation guard. It also highlights nearby economy, inventory, job, weapon, and player-state operations so reviewers can check that client-supplied values are validated and player identity comes from the server-side event source.

This is deliberately heuristic. It does not parse full Lua control flow, follow helper functions, understand framework-specific permission abstractions, or prove an exploit exists. It can miss vulnerabilities and produce false positives. Review the complete handler and its call graph before changing code. The scanner never executes the resource or contacts a server.

## Manifest path containment

Manifest path validation now resolves existing references to their real filesystem paths and rejects references that escape the resource root through either traversal segments or symbolic links. Wildcard declarations are expanded without following directory symlinks, and only matches that resolve inside the project are counted. The bounded server-event review uses the same containment check before reading a declared Lua file. This is a filesystem safety check, not a guarantee that a path is valid to the game runtime.


## Framework identification

The read-only `detect_fivem_framework` tool reports Qbox, QBCore, ESX, ox_core, VORP, and RSG evidence independently, so mixed-framework resources can surface more than one result. Live evidence is restricted to Lua source and `fxmanifest.lua`; Lua comments and quoted/long-bracket string contents are excluded from API-marker checks, and Markdown/JSON/configuration prose is not treated as runtime evidence. Manifest dependency declarations count as strong evidence, while resource-folder names are only low-confidence hints. Confidence is heuristic, not a compatibility guarantee: wrappers, renamed exports, dynamic integrations, generated code, and indirect adapters still require manual verification. The scanner is read-only and never connects to FXServer or executes resource code.


## Resource dependency graph — implemented
- `analyze_fivem_resource_dependencies` scans local `fxmanifest.lua` files (maximum 500 manifests, 128 KiB each) and reads only manifest text.
- Builds resource dependency edges from `dependency` and `dependencies { ... }` declarations, recognizes `provide` aliases, and reports missing dependencies, ambiguous dependencies, duplicate resource folder names, and dependency cycles. When multiple local resources claim the same dependency name or alias, it reports all candidate paths instead of silently choosing one. Cycle detection uses resource paths as identities so duplicate folder names do not collapse unrelated nodes.
- Static analysis only: it does not resolve dynamic dependencies, server.cfg ordering, runtime exports, conditional manifest logic, or actual server availability. It never connects to a FiveM/RedM server or changes files.


## Event source lifetime review

The server-event audit also flags a handler that appears to read the global `source` after a `Wait(...)` or `await` yield. FiveM documents that the global event source is only guaranteed during the initial event call; capture it into a local variable before yielding and use that captured value afterward. This is a bounded text heuristic, not full Lua control-flow analysis, so inspect the complete handler.

## Sensitive event input and abuse review

The FiveM server-event heuristic additionally flags state-changing event contexts that appear to use client-provided numeric values without an obvious conversion/range check. Its cooldown signal is intentionally stricter than a keyword scan: it looks for a per-player cooldown table keyed by `source`, `src`, or a captured `playerSource`, a `GetGameTimer()`/`os.time()` clock, and a comparison that returns early when the cooldown has not elapsed. A timer call or a variable named `cooldown` alone does not count. These are review prompts only: the scanner does not infer the full handler boundary or Lua control flow, and framework wrappers or helper functions can hide protections. Confirm checks on every execution path, enforce server-derived identity and authoritative prices/inventory, and add request idempotency where repeated requests could duplicate effects. A detected cooldown is not proof of replay protection.


## Local server.cfg audit

The read-only `audit_fivem_server_config` tool reviews a local `server.cfg` for duplicate resource starts and singleton settings, resource names missing from the bounded local `resources/` manifest scan, inline credential values, risky ScriptHook/endpoint-privacy settings, invalid client limits and pure levels, malformed endpoint ports, and `exec` references. Secret values are never included in findings. Included config files are listed but are not recursively opened; commands are never executed and no server is contacted. This is a static review aid, not a complete Cfx configuration parser or production-readiness guarantee.
