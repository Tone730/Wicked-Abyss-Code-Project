# WICKED AI — AI BUILDER HANDOFF & COMPLETION BLUEPRINT

> **Purpose:** This is the durable handoff for another AI coding agent, developer, or tool to continue Wicked AI without needing the original conversation. Read this file before changing code. It records the product goal, repository workflow, verified baseline, existing capabilities, incomplete work, priorities, expansion ideas, safety boundaries, and concrete acceptance criteria.
>
> **Status date:** 2026-12-16  
> **Repository:** https://github.com/Tone730/Wicked-Abyss-Code-Project  
> **Active working branch:** `wicked-ai-foundation`  
> **Latest verified commit at the time this handoff was written:** `532994b20e90f5cc729305e423c7f3cca7c28ef4`  
> **Latest verified CI run:** https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49731650748  
> **CI result:** both `validate` and `windows-installer` jobs completed successfully on that commit. This verifies the repository's configured CI checks and Windows x64 installer build. It does **not** prove that every feature has been manually exercised on a user's Windows PC.

---

## 1. Instructions to the next AI agent

You are continuing an existing application, not starting a new one. Your job is to turn the current foundation into a reliable, cohesive, launchable product while preserving existing functionality and user data.

### Non-negotiable working rules

1. **Work on `wicked-ai-foundation` unless the owner explicitly chooses another branch.** Check the branch head before editing. Do not overwrite newer work.
2. **Make real repository changes.** Do not respond with a plan alone when you have tools capable of editing files, running tests, or pushing commits.
3. **Work in substantial, coherent batches.** Group related implementation, tests, docs, and UI wiring. Avoid tiny cosmetic commits and repeated repository inventories.
4. **Do not claim work that was not performed.** Separate: implemented in code, unit-tested, CI-verified, built, packaged, manually exercised, and still planned.
5. **Preserve the existing app.** Do not remove or regress chat, workspace tools, permissions, provider connections, local models, history, memory/knowledge, skills, plugins, MCP, browser, settings, or existing studio functionality just to simplify architecture.
6. **Test each behavior change.** Add regression tests for bugs. Run the narrow tests first, then the full CI workflow. Do not weaken or delete a test simply to make CI green; correct stale assertions only when the implementation has legitimately changed and the replacement assertion checks the new contract.
7. **Inspect callers and data contracts before changing shared code.** Prefer small typed interfaces and backward-compatible migrations.
8. **Protect user data.** Never silently move, merge, reset, delete, or overwrite chats, settings, credentials, projects, model weights, or user files. Any migration needs a backup/rollback strategy and tests.
9. **Do not access production infrastructure.** No VPS login, deployment, installation, restart, network test, or configuration change. The owner has a separate live music-player VPS; it is unrelated to Wicked AI.
10. **Do not connect to or operate the owner's personal computers.** The owner intends to test the finished application on their main PC later. Use CI or an isolated disposable environment available to the developer. Do not ask the owner to perform repeated checks already documented.
11. **Prefer free/open-source dependencies** where practical. Before adding a dependency, check maintenance, license, platform support, security posture, size, and whether an existing module already solves the problem.
12. **No hidden network activity.** Network access, API calls, browser automation, external connectors, capture, downloads, and publishing must be visible and permission-gated.
13. **Keep capabilities honest.** A bundled skill is not an integration; finding Ghidra is not running Ghidra; generating OBJ is not generating a GTA native asset; a static heuristic is not a security verdict; a passing unit test is not end-to-end validation.
14. **Do not spend time repeatedly rechecking settled facts.** Read this handoff, the relevant source/tests, and the current CI status; then move to the next concrete task.

### Expected delivery style

### Mandatory living checklist, feature tracking, and research loop

**This section is an operating contract, not optional advice.** Every AI agent continuing Wicked AI must maintain the checklists in this handoff and the relevant roadmap as it works. Do not leave the owner or the next AI to reconstruct what was done.

#### A. Keep a living checklist

At the start of a work session:
- [ ] Read this operating contract and the current project status/checklists.
- [ ] Fetch the latest branch head; inspect changes since the last recorded checkpoint.
- [ ] Check the latest CI run for the exact head and identify any active jobs before pushing.
- [ ] Review only the relevant source, tests, and docs; do not repeat completed investigations without a concrete reason.
- [ ] Choose a coherent, user-visible task and define its acceptance criteria before editing.

For every feature, bug, integration, or release task, create or update a checklist item in the appropriate roadmap/handoff section. Use this lifecycle:

- [ ] **Not started** — scoped and waiting.
- [ ] **In progress** — implementation is actively underway; name the current blocker if one exists.
- [ ] **Implemented** — code/UI wiring exists, but behavior has not yet passed its required verification.
- [ ] **Tested** — focused automated tests pass; record the exact command and result.
- [ ] **CI verified** — the full relevant CI job passes on the exact commit SHA; link the run.
- [ ] **Manually verified** — the actual workflow was exercised on the stated OS/device/tool versions; record who/where and the result.
- [ ] **Released** — packaged artifact exists, artifact link/checksum/version are recorded, and release notes/known issues are present.

Use checkboxes carefully: a checked box means the stated acceptance criteria are met with evidence. A feature is not "done" just because code was written, a component renders, a mock/demo works, a typecheck passes, or an artifact builds. Keep automated verification distinct from manual verification. Never infer that the owner tested on Wick; only mark that after the owner explicitly reports the test and its result.

#### B. Add, update, and remove checklist items as the product changes

Whenever work adds, changes, splits, defers, or removes a feature:
1. Add a checklist item for each new user-visible capability, integration, dependency, test, or release requirement.
2. Update the existing item if scope or acceptance criteria changed; do not leave contradictory duplicates.
3. If a feature is intentionally removed, remove its active completion checkbox and record it in a short **Removed / superseded** note with the reason, affected workflows, and migration/compatibility impact. Do not quietly erase history or present removed functionality as available.
4. If work is deferred, move it to **Later / research** with the reason, dependencies, and a clear condition for restarting it.
5. If a feature is replaced, link the old item to the replacement and verify that no callers, docs, tests, or navigation still depend on the old path.
6. Update README, roadmap, feature-status labels, and handoff together when the user-facing product truth changes.

Do not inflate the checklist with tiny implementation details. Track user-visible outcomes and meaningful engineering gates; link detailed subtasks or tests where needed.

#### C. Verify every completed item before checking it off

For each checklist item that moves to a completed state, record:
- What changed and the relevant file/module or UI entry point.
- The acceptance criteria that were actually met.
- Exact verification command(s), test names/counts, and pass/fail result.
- CI run URL and exact commit SHA, when CI applies.
- Platform, app build/version, external tool/model version, and manual steps for manual QA.
- Remaining limitations, unsupported cases, and known follow-up work.

Use the narrowest relevant test first, then typecheck/build/full CI as appropriate. Add regression tests for defects. For UI workflows, test the actual path end-to-end rather than only testing a helper. For integrations, test missing-tool, permission-denied, timeout, cancellation, invalid-response, and offline states where relevant. If verification cannot be performed, leave the item unchecked and say exactly what is blocked.

Never:
- Mark an item complete based on an assumption or an unrun test.
- Reuse CI success from an older commit as proof for a newer commit.
- Claim Windows runtime/manual QA from Linux CI.
- Claim an external tool or model integration works just because its adapter or settings field exists.
- Hide a regression by deleting or weakening a valid test.

#### D. Maintain three practical lists

Keep the project backlog organized into:
- **Now:** the current coherent batch and its acceptance criteria.
- **Next:** the highest-value tasks that should follow once Now is verified.
- **Later / research:** optional expansions, unresolved design choices, external dependencies, and experiments.

At the end of each substantial batch, reconcile the lists: check off only verified outcomes, add newly discovered work, remove stale/duplicate items, and move deferred items with a reason. Keep a concise **Latest verified checkpoint** containing branch, exact commit, CI run, artifact state, tests passed/failed, and manual QA state. Never leave stale SHA/run/artifact details presented as current.

#### E. Give useful product ideas and expansion recommendations

Do not only execute the literal next ticket. While inspecting a workflow, identify useful gaps and propose concrete improvements that fit the Wicked AI vision. Add suggestions to the appropriate **Later / research** section with:
- User problem and proposed improvement.
- Expected benefit and priority (P0–P3).
- Estimated complexity (S/M/L/XL) and likely cost (free/open-source, optional paid API, hardware, or external service).
- Required tools, data, permissions, platform support, and dependencies.
- Privacy/security/licensing risks.
- A small proof-of-concept and measurable acceptance criteria.
- Whether it is a core requirement, optional differentiator, or speculative idea.

Prefer ideas that complete workflows, improve reliability, save user time, enable offline use, or create a demonstrable deliverable. Do not add features just to increase the feature count. Do not introduce a paid service or dependency without explaining a no-cost/local alternative where feasible.

#### F. Research tools, projects, and technical approaches before integrating them

Maintain a research queue. For each candidate, inspect its official documentation/repository, maintenance activity, supported OS/architectures, license, security model, dependency footprint, installation method, offline behavior, API/CLI availability, and compatibility with Wicked AI. Record the source URL, date checked, findings, decision (adopt / prototype / defer / reject), and reason. Verify current facts rather than treating this seed list as an endorsement.

Initial research candidates (evaluate only when relevant to the active task):

| Area | Tools / projects to research | What to establish |
|---|---|---|
| Desktop quality and automation | Electron security and IPC guidance, Playwright, Vitest / Node test runner, electron-builder | Secure preload boundaries, repeatable UI smoke tests, packaging and update integrity |
| AI coding and agents | Aider, Continue, OpenHands, LangGraph, MCP SDK and official protocol docs | Provider/model abstraction, patch review, tool permissions, resumable workflows, connector interoperability |
| Local inference | llama.cpp, Ollama, LM Studio, Hugging Face model cards | Runtime compatibility, GGUF support, model licenses, hardware/RAM estimates, offline operation |
| Creative media | FFmpeg, Blender, ImageMagick, Krita, OpenTimelineIO | Real import/edit/export pipelines, codecs, project formats, licensing, headless automation |
| Reverse engineering | Ghidra, REA, x64dbg, Detect It Easy, dnSpyEx, System Informer | Supported analysis workflows, file formats, plugin/API availability, safe static analysis and licensing |
| Network defense and training | Wireshark/TShark, Zeek, Suricata, Arkime, tcpreplay (isolated lab only) | PCAP parsing, metadata extraction, detection rules, synthetic training data, safe lab-only replay |
| Game development | Roblox Studio/Luau tooling, FiveM/RedM Cfx.re docs, Blender, glTF/FBX tooling | Official asset/resource formats, validation, export/import fidelity, server/client boundaries |
| API and CLI engineering | API Anything, CLI-Anything, OpenAPI tooling, Bruno, Insomnia, HTTPie | Spec generation, auth handling, reproducible tests, connector generation, secrets hygiene |
| Software supply chain | OSV, GitHub Dependabot, CodeQL, Syft, Grype | Dependency risk, license inventory, SBOMs, vulnerability scanning, release provenance |

Use official upstream sources first. Community tools can be useful, but verify the repository owner, release history, license, and security posture. Never download or execute an unknown tool, model, plugin, sample, or binary on the owner's PC or a production server. Prototype integrations in an isolated disposable environment and keep optional tools optional.

#### G. Required end-of-batch report

After each substantial batch, update the checklist and report in this format:

- **Completed and verified:** outcomes with evidence and commit SHA.
- **Implemented, not yet verified:** code present; list the remaining test or manual check.
- **Added to checklist:** newly discovered work and why it matters.
- **Removed / superseded:** items removed or replaced and the reason.
- **Research / expansion ideas:** best new ideas, likely tools, cost/complexity, and next experiment.
- **Current blockers:** exact blocker and what would unblock it.
- **Next batch:** one coherent, highest-value user-facing outcome.

Then continue to the next meaningful task when authorized. Do not stop after producing this report if tools and authorization allow further work.


For each substantial batch:
- State the exact problem and intended behavior.
- Implement the feature or fix in the repository.
- Add/update tests and documentation.
- Run relevant tests and inspect failures.
- Commit and push to the active branch.
- Report commit SHA, files changed, tests run, CI status, and remaining limitations.
- Continue to the next meaningful task when authorized; do not stop after every minor edit.

---

## 2. Product vision

**Wicked AI** is intended to be a polished, local-first desktop AI engineering workspace that combines an advanced AI coding assistant with specialist studios for creative media, defensive security, reverse engineering, game development/modding, API engineering, OSINT, and interactive technical training.

The product should feel like one integrated application, not a collection of disconnected demos. It should support both beginners and advanced users, offer useful no-cost/local workflows wherever practical, and make optional cloud providers or heavyweight tools explicit.

### Core experience

A user should be able to:
1. Open a project or workspace.
2. Choose a local or connected AI model based on the task and actual model capabilities.
3. Ask Wicked AI to plan a task, inspect relevant files, propose changes, and execute approved tools.
4. See live progress, tool activity, approvals, logs, and changed files.
5. Run tests/builds and receive evidence-based verification.
6. Review and accept/reject changes.
7. Save resumable work and return after restarting the application.
8. Export a usable deliverable, report, media asset, project, or installer.

### Product principles

- Local-first and privacy-aware.
- Explicit permission and approval boundaries.
- Existing functionality and data preserved.
- Modular studios backed by shared services.
- Offline and local-model options remain first-class.
- Accessible beginner and professional workflows.
- Useful error messages and recovery paths.
- Real outputs instead of static mockups.
- Honest capability labels and reproducible validation.
- No production access by default.

---

## 3. Repository and technology overview

- **Application:** Electron desktop app.
- **UI:** React, TypeScript, Vite, Tailwind CSS, Zustand.
- **Runtime:** Node.js 22 in CI; pnpm 10.
- **Desktop packaging:** electron-builder, Windows x64 installer.
- **Main areas:** `electron/`, `src/`, `shared/`, `docs/`, `scripts/`, `.github/workflows/`.
- **Main entry points:** inspect `electron/main.ts`, `electron/preload.ts`, `src/App.tsx`, `src/components/StudioHub.tsx`, and the relevant studio modules before modifying app wiring.
- **Project scripts:** inspect `package.json` for the authoritative list of commands.

Useful starting points:
- `README.md` — setup, requirements, local models, data compatibility, and high-level features.
- `docs/WICKED_AI_ROADMAP.md` — product roadmap and current implementation notes.
- `docs/AI-CAPABILITY-ROADMAP.md` — provider-neutral agent, model, and multi-agent architecture.
- `docs/creative-media-pipeline.md` — creative media tool workflows and limits.
- `docs/API-ENGINEERING.md` — API discovery, HAR-to-OpenAPI, and connector workflow.
- `docs/FIVEM-ENGINEERING.md` — FiveM/RedM architecture and safe workflows.
- `docs/ROBLOX-ENGINEERING.md` and `docs/ROBLOX-TOOLCHAIN.md` — Roblox/Luau workflows.
- `docs/WINDOWS-REVERSE-ENGINEERING.md` — binary inspection and integration boundaries.
- `docs/XAI-GROK-INTEGRATION.md` — xAI provider implementation and limits.

### Baseline commands

From a clean checkout:

```powershell
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm dist
```

- `pnpm test` runs the repository's test sequence defined in `package.json`.
- `pnpm dist` builds and packages the Windows x64 installer into `release/`.
- CI additionally builds the Windows installer on a Windows runner and uploads an artifact for a limited retention period.
- Some runtime features depend on optional external tools (FFmpeg, TShark/Wireshark, Blender, Ghidra, etc.). Their absence must be handled as a clear optional dependency, not as an application crash.

---

## 4. Verified baseline at handoff

### Latest CI evidence

Commit `532994b20e90f5cc729305e423c7f3cca7c28ef4` passed:
- Linux validation job: type-check, configured test suite, and renderer/Electron build.
- Windows installer job: PowerShell release-script syntax validation and Windows x64 packaging.

Run: https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49731650748

The commit corrected a stale static source assertion in `electron/game-project-scan.test.mjs`. The old assertion expected an earlier masking expression and no longer described the current handler-context implementation. It was replaced with an assertion for the current `extractLuaHandlerContext` call. The preceding run had already shown that the relevant NUI regression and many other suites passed; the failure was in that stale source assertion.

**Important:** CI success is a strong baseline, not a claim that the product is launch-ready. Manual Windows runtime QA, full user journey checks, optional tool integration checks, and product-level UX work remain.

### What CI does and does not prove

CI proves the exact automated steps in `.github/workflows/ci.yml` passed for the commit. It does not prove:
- Every screen and workflow is intuitive or visually polished.
- Every model provider works with a real paid account or current model ID.
- Every optional external tool is installed or compatible on the user's PC.
- Live network capture works on every adapter/driver.
- Blender-generated LODs look good in a target game.
- Ghidra/IDA/REA integrations are complete.
- Every generated FiveM/Roblox asset imports into the target platform.
- All studios have complete end-to-end interfaces.
- The owner has manually accepted a release build.

---

## 5. Existing capabilities — preserve and improve

This is a working inventory based on repository documentation, modules, tests, and CI. Recheck exact call paths before extending any individual feature.

### 5.1 Wicked AI core and coding assistant

**Existing foundation**
- Electron/React desktop application and Wicked AI branding.
- Tool-using agent with streamed chat.
- Workspace-aware file and command tools.
- Approval flow for sensitive file writes and command execution.
- Persistent chats, settings, memory/knowledge, usage statistics, skills, and Lua plugins.
- Embedded browser and MCP connector foundation.
- Local llama.cpp model support and optional API-backed providers.
- Encrypted provider credential storage using Electron safeStorage / OS-backed encryption.
- Legacy AbyssCode user-data compatibility behavior.
- Provider routing and provider adapters, including xAI Responses, Gemini, and OpenAI-compatible mapping.
- Model library/discovery and validation foundations.
- Agent progress and workflow scheduler foundations.
- API Anything and CLI-Anything connector/skill foundations.

**Do not assume**
- The agent has complete durable resume across arbitrary crashes.
- The scheduler is a fully integrated persistent multi-agent product.
- Trusted plugin lifecycle foundations mean arbitrary third-party plugins can safely execute.
- A model catalogue entry means the model was benchmarked or will fit the user's hardware.
- A provider's chat support implies image/video generation, audio, realtime, or every advertised tool.

### 5.2 Development Studio

**Existing foundation**
- Workspace-based coding tools and agent.
- File read/write and command execution boundaries.
- Build/test capabilities through approved commands.
- Browser and integration foundations.

**Major work still needed**
- Cohesive project explorer and editor experience.
- Git status, diff, branch, commit, and review workflow.
- Project indexing/search and reliable context selection for large repos.
- Clear task plan, execution trace, changed-file list, test report, and approval timeline.
- One-click run/test/build profiles per project.
- Safe rollback/restore and patch review.
- Better onboarding and clear first-run setup.

### 5.3 Creative Media Studio

**Existing code-backed foundation**
- Media project workspace structure and asset registration.
- Media inspection and capability detection for local tools.
- Video frame extraction with timestamps and manifests.
- Video-to-ASCII conversion and editable text sequence output.
- Offline HTML ASCII player with playback/seeking/speed/theme controls.
- ASCII sequence rendering to GIF/MP4 using FFmpeg where required filters, encoders, and fonts exist.
- Subtitle validation and SRT/WebVTT conversion.
- Subtitle burn-in to a new output file while preserving source media.
- Media-tool integration tests and CI rendering smoke tests.
- Game texture header inspection and mesh UV transformation tools are also documented in the creative/media pipeline.

**Still needed for a polished editor**
- A proper media timeline UI with tracks, clips, snapping, zoom, trim, split, reorder, and undo/redo.
- Preview fidelity and predictable export settings.
- Image editing workflow: crop, resize, layers, masks, text, overlays, filters, and export.
- Video editing workflow: clip timeline, audio tracks, transitions, titles, subtitles, and render queue.
- Project autosave, crash recovery, proxy media, and asset relinking.
- Frame-by-frame inspection, keyframes, motion graphics, and reusable templates.
- Visual QA on the actual rendered file; automated codec checks alone are not enough.
- Clear dependency checks for FFmpeg filters, codecs, fonts, ImageMagick, Blender, and optional transcription tools.

### 5.4 Network Traffic / Defensive Security Studio

**Existing code-backed foundation**
- Synthetic network training scenarios and guided learning.
- Local metadata-only PCAP/PCAPNG import and optional TShark live capture.
- Protocol/endpoint summaries, filters, timeline, and investigation leads.
- Optional DNS annotation is opt-in.
- CSV/text reporting and persistent investigation case foundations.
- Provenance metadata and SHA-256 integrity checks for case files.
- Case notes and exportable evidence packages.
- Tests for parsing, persistence, tampering detection, path validation, and export.

**Still needed**
- Stronger dedicated case-management UX and evidence timeline navigation.
- Import progress, cancellation, large-file behavior, and clear resource limits.
- More protocol parsers and explainable alert rules.
- User-configurable detection rules and safe sample datasets.
- Detection engineering helpers for Sigma/YARA-style defensive content, with validation and false-positive explanations.
- A training campaign with lessons, hints, scoring, reset, and instructor-style explanations.
- Runtime testing with authorized local captures on supported Windows configurations.
- Explicit separation between synthetic exercise data, imported PCAP metadata, and live-capture metadata.

**Safety constraint:** Do not silently capture payloads, upload captures, or monitor networks without explicit user action and authorization. Metadata-only is the current design default.

### 5.5 Reverse Engineering Studio

**Existing code-backed foundation**
- Read-only PE, ELF, and Mach-O metadata inspection.
- PE imports/exports, delay/bound imports, TLS metadata, CodeView/PDB records, selected mitigation metadata.
- ELF dependencies, SONAME, RPATH/RUNPATH, symbols.
- Mach-O load commands, dylibs, UUID, build version, symbols.
- Bounded ASCII/UTF-16 string extraction.
- Hash-backed analysis cases, notes, provenance, source integrity rechecks, safe inventory, and Markdown reports.
- Managed PE/CLR metadata inspection with bounds-checked parsing and partial/unsupported markers.
- Ghidra installation discovery only.

**Still needed**
- Dedicated visual case manager.
- Ghidra project creation and headless analysis adapter with version discovery and explicit user approval.
- Verify REA's current upstream source, API, license, installation, and supported workflow before claiming integration.
- Optional adapters for Detect It Easy, dnSpyEx, x64dbg, System Informer, and Binary Ninja only after confirming interfaces and licensing.
- Isolated dynamic analysis handoff with disposable VM/snapshot instructions; never execute unknown samples on the host.
- Better evidence navigation and report comparison.
- Clear confidence/coverage indicators and parser limitations.

**Do not promise recovery of exact source code from binaries.** Decompilation/reconstruction is approximate and cannot reliably recover original comments, names, or source structure.

### 5.6 Game Modification & Security Research Studio

**Existing code-backed foundation**
- Roblox/Rojo, FiveM, and RedM project inspection/scaffolding.
- Manifest validation and path containment.
- FiveM server-event, NUI lifecycle, framework evidence, dependency graph, and server.cfg static audits.
- Roblox/Luau audit and remote contract analysis.
- Procedural OBJ/MTL primitives and validation.
- Mesh topology, bounds, UV, material, texture-reference, collision proxy, cleanup, transform, and LOD-related analysis.
- Blender-backed LOD generation exists in the documented workflow; actual Blender runtime and visual quality still require target-machine verification.
- Skills and documentation for Roblox, FiveM, NUI, clothing asset workflow, and game development.

**Still needed**
- Dedicated game-project workspace and asset browser.
- Interactive 3D viewport with orbit/pan/zoom, wireframe, material preview, and diagnostics overlays.
- Better OBJ/MTL import/export fidelity and visual comparison.
- Rigged character workflow and bone/weight inspection.
- Texture atlas, UV unwrap/layout, material slots, mipmap and texture optimization workflows.
- Verified Roblox import pipeline.
- Research and validate a lawful, licensed GTA/FiveM/RedM native asset conversion pipeline before promising YDD/YTD/YDR/YFT/YMT outputs.
- Resource template gallery and framework-specific scaffolding.
- Offline local test resource workflow, never connected to a production server by default.

**Safety constraint:** Keep work focused on authorized offline/single-player modding, asset creation, defensive research, and learning. Do not add operational anti-cheat evasion, multiplayer cheating, DRM bypass, or unauthorized tampering.

### 5.7 API Engineering

**Existing foundation**
- API Anything connector preset and skill.
- Reverse API Engineer guidance/skill.
- Native offline HAR-to-OpenAPI draft conversion with sensitive fields excluded.
- Offline OpenAPI JSON structural validation.
- MCP/OpenAPI bridge and SDK-generation workflow guidance.

**Still needed**
- Dedicated API Engineering UI.
- Import HAR, preview redacted endpoints, edit operation names/schemas, validate, and export OpenAPI.
- OpenAPI diff and versioning.
- Generate typed SDK/client samples only from reviewed specs.
- Safe request runner with host allowlist, read-only default, rate limits, approval for side effects, and secret redaction.
- MCP tool generation from reviewed OpenAPI operations.
- Connector health and dependency checks for API Anything/Reverse API Engineer/bridge tools.

### 5.8 Roblox and FiveM engineering packs

**Existing foundation**
- Specialist skills and official/community reference pointers.
- Roblox toolchain discovery and remote-contract review.
- FiveM manifest/dependency/config/NUI/event static audits.
- Asset inspection and OBJ workflows.

**Still needed**
- Better framework-aware code generation from validated official APIs.
- Local template packs and example projects with tests.
- Luau/FiveM syntax checks where a maintained toolchain is available.
- Studio-side integration only through an explicit user-configured connector.
- Asset packaging and actual import verification.
- More robust static analysis with transparent limitations.

### 5.9 OSINT Studio

**Existing foundation**
- Passive OSINT tool/catalog foundations and studio navigation/prompting.

**Still needed**
- Dedicated case workspace with source ledger.
- URL/source capture, retrieval timestamp, title, author/publisher, and citation.
- Confidence labels and claim-to-source linking.
- Deduplication, timeline, entity relationship notes, and exportable report.
- Provider-specific rate limits, terms, and privacy controls.
- Passive public-source-only behavior; no account intrusion, access-control bypass, doxxing, or invasive tracking.

### 5.10 Plugins, Skills, MCP, and integrations

**Existing foundation**
- Skills catalogue and Lua plugin support.
- MCP connector management foundation.
- Typed trusted plugin lifecycle registry.
- Capability and permission concepts.

**Still needed**
- User-facing plugin marketplace/library with source, version, license, compatibility, permissions, and provenance.
- Sandboxed execution for untrusted third-party extensions.
- Per-plugin and per-tool grants, revocation, audit log, and network/filesystem scope.
- Signed or integrity-checked manifests and update rollback.
- Dependency isolation and plugin crash containment.
- Clear distinction between bundled trusted integrations and third-party code.
- Do not run arbitrary plugin code inside Electron main process.

---

## 6. Highest-priority completion plan

Follow this sequence unless a newly discovered release blocker requires reordering. Each milestone should result in working code, tests, documentation, and a visible product improvement.

### P0 — Protect the baseline and make the app genuinely launchable

**Goal:** ensure a user can install, open, configure, and use the actual Windows desktop app reliably.

Tasks:
- Keep CI green on every pushed commit.
- Verify packaged installer output and app startup in an isolated Windows environment.
- Test first-run experience, window sizing, app icon/name, settings, chat, model setup, workspace selection, permissions, and quit/relaunch.
- Verify app-data paths and legacy AbyssCode compatibility without modifying user data.
- Test that encrypted credentials remain protected and failure states are clear.
- Test update/download integrity and release-script behavior.
- Add a smoke-test checklist and a release candidate report.
- Ensure errors from missing optional dependencies do not prevent app launch.

**Acceptance criteria**
- Clean Windows install launches.
- Existing profile is selected according to documented rules.
- A user can configure a local model or optional provider and complete a basic chat.
- Workspace read, approved write, and approved command workflows behave as expected.
- Closing and reopening preserves expected chats/settings.
- No secret appears in renderer logs or exported diagnostics.
- Windows installer artifact is produced by CI.
- Manual smoke-test results are documented separately from CI.

### P1 — Complete the core AI coding workflow

**Goal:** make the core product valuable even before every specialist studio is finished.

Tasks:
- [ ] Harden local editor recovery snapshots: validate workspace-relative paths, deduplicate tabs, cap restored tab count and total draft size, and reject malformed recovery records. (Implementation and focused tests added in the current batch; do not check off until exact-commit CI passes.)
- Add a clear task planner: goal, steps, files likely affected, risks, and verification plan.
- Add project-aware file search/indexing with ignore rules and bounded resource use.
- Improve context selection so the agent sees relevant files without dumping huge repositories into prompts.
- Add structured diffs before applying multi-file edits.
- Add patch review with accept/reject per file or hunk where practical.
- Add task activity timeline: plan, tool call, approval, result, test, verification.
- Add cancellation that stops downstream tools/subprocesses and records final state.
- Add recovery for interrupted tasks.
- Add Git integration: branch/status/diff/log/commit with approval for mutations.
- [ ] Complete Project Health & Build Readiness in Project Explorer: expose bounded structural inventory, root package manager, declared scripts, manifest/entrypoint/test candidates, and actionable warnings; never execute project scripts without explicit approval. (Current batch wires read-only inventory into diagnostics; await exact-commit CI before marking complete.)
- [ ] Add an exportable Project Health report for AI handoff, with explicit scan completeness and privacy/scope notes. (Markdown export button implemented in Project Explorer; await exact-commit CI.)
- Add one-click project test/build profiles and persist user-defined commands.
- Produce a final report with changed files, commands run, test results, and known limitations.

**Acceptance criteria**
- Open a sample project, ask for a multi-file change, review the plan, approve writes, run tests, inspect the diff, and revert safely.
- Tool calls stay inside the workspace unless a separate explicit approval is granted.
- Cancellation and failure leave the workspace in a recoverable state.
- A task's progress survives app restart at a documented checkpoint boundary.

### P2 — Make the model/provider layer genuinely provider-neutral

Tasks:
- Define one stable provider contract for streaming, text, images, tool calls, tool results, usage, errors, retries, cancellation, and structured outputs.
- Add a model capability registry: context length, input/output modalities, tool support, JSON schema, streaming, reasoning options, and cost metadata where available.
- Add provider health/test connection and model discovery with freshness timestamps.
- Make model selection per task/studio and allow fallback only when capability-compatible.
- Add user-controlled local/cloud routing and explicit cost warnings.
- Add a model evaluation runner with reproducible prompt sets and hardware/runtime metadata.
- Add safe benchmark cancellation and no automatic large model downloads.
- Continue provider adapters only when current official APIs and terms support them.

Potential provider tracks:
- OpenAI-compatible endpoints and local endpoints.
- Anthropic-compatible API.
- Gemini native API.
- xAI Responses API.
- Local llama.cpp and other open-source inference runtimes after a clear adapter decision.
- Additional providers only when they add real user value and can be maintained.

**Acceptance criteria**
- A task requiring tool calls is routed only to a model/provider that advertises that capability.
- A text-only model is not incorrectly offered for image input.
- Provider errors are normalized and useful.
- Secrets never enter renderer logs or model prompts.
- Fallback is visible and does not silently switch to a paid provider.

### P3 — Durable multi-agent workflows and safe plugin runtime

Tasks:
- Integrate the existing DAG scheduler with real agent/tool execution.
- Persist workflow definitions, run IDs, task states, outputs, and correlated events.
- Add bounded parallelism and resource limits.
- Add per-agent tool scopes and permission inheritance rules.
- Add checkpoint/resume, cancellation, retry policies, and cleanup.
- Add reviewer/verifier roles that inspect artifacts without silently editing them.
- Separate trusted bundled plugins from user-installed extensions.
- Implement a real sandbox for third-party plugins, with restricted filesystem/network APIs and explicit permissions.
- Add plugin signature/integrity and rollback support.

**Acceptance criteria**
- A multi-step workflow can pause, resume after app restart, and preserve completed outputs.
- Parallel branches cannot exceed configured limits.
- One agent cannot inherit broader permissions than the user approved.
- Plugin disable/shutdown reliably cleans up resources.
- Untrusted plugin code cannot access arbitrary host files or secrets.

### P4 — Finish Creative Media Studio into a practical editor

Build in this order:
1. Project browser, media bin, import, metadata inspection, and missing-file relinking.
2. Image editor: canvas, layers, text, shapes, crop, resize, masks, filters, undo/redo.
3. Video timeline: tracks, clips, trim, split, move, snapping, zoom, audio waveform, preview.
4. Titles, overlays, transitions, subtitles, and keyframes.
5. ASCII editor/player with adjustable character set, brightness/contrast, width/height, frame rate, color mode, and export presets.
6. Render queue with progress, cancellation, retry, output validation, and logs.
7. Project autosave, recovery, reusable templates, and export presets.
8. Add AI assistance for storyboard, subtitles, scene summaries, thumbnail/title suggestions, and editing operations; keep all edits reviewable.

**Acceptance criteria**
- Import an image/video, edit it, save a project, close/reopen, and export a real file.
- Source assets are preserved unless the user explicitly chooses overwrite.
- Timeline edits are deterministic and undoable.
- Render output is validated and visually reviewed.
- Offline workflows remain possible with installed local tools.

### P5 — Complete Defensive Security and Training Center

Tasks:
- Add polished case list, case detail, evidence timeline, notes, source provenance, and export UI.
- Improve PCAP/PCAPNG import performance, cancellation, progress, and limits.
- Add protocol decoders incrementally with fixture-based tests.
- Add configurable, explainable detection rules and evidence references.
- Add synthetic traffic scenarios and guided training campaigns.
- Add safe static malware triage for file metadata, hashes, strings, imports, and signatures.
- Add YARA/Sigma authoring/validation assistance as defensive workflows.
- Add isolated dynamic-analysis handoff guidance; never execute unknown samples on host.
- Add report templates and case export/import with clear integrity limits.

**Acceptance criteria**
- A user can create/import a case, inspect evidence, add notes, save, reopen, verify integrity, and export a report.
- Every alert links to evidence and explains why it fired.
- Live capture is explicit, local, metadata-only by default, and stops predictably.
- Synthetic training resets without touching real projects.

### P6 — Complete Reverse Engineering Studio

Tasks:
- Build a visual case manager over existing case tools.
- Add a static binary overview UI with format, architecture, hash, imports, strings, sections, dependencies, and parser warnings.
- Add Ghidra adapter after verifying supported CLI/headless interface and versions.
- Keep analysis read-only and require explicit user action to launch external tools.
- Evaluate REA, Detect It Easy, dnSpyEx, x64dbg, System Informer, and Binary Ninja one by one; record exact license, interface, install requirement, and test status.
- Add safe sample fixture suite and malformed-file fuzz tests.
- Add side-by-side reports and analyst notes.

**Acceptance criteria**
- User can create a case, inspect a benign test binary, run a configured tool with consent, capture output/version, and export a reproducible report.
- No sample is automatically executed.
- Parser errors never crash the app or silently fabricate fields.

### P7 — Game Engineering / Roblox / FiveM / asset pipeline

Tasks:
- Create a single game-project dashboard with detected platform, manifest status, dependencies, scripts, assets, and warnings.
- Expand resource templates with clear framework selection and documented versions.
- Improve Roblox Luau and FiveM static analysis using fixture-based regression tests.
- Add an interactive OBJ viewport and diagnostics overlays.
- Add UV layout/unwrap and texture atlas workflow using a maintained local tool if appropriate.
- Add material-slot, rig, skeleton, and animation inspection.
- Add Blender integration health checks and verify actual generated LOD quality.
- Research native GTA/FiveM asset conversion. Do not advertise YDD/YTD/YDR/YFT/YMT export until a tested, legally usable converter pipeline exists.
- Add Roblox import/export workflow and validate with a real disposable project.
- Add clothing workflow: model/texture inspection, male/female slot metadata, texture variants, preview, and resource packaging only when formats are correctly supported.

**Acceptance criteria**
- A sample offline project passes manifest validation and can be scaffolded, inspected, and exported.
- Asset outputs open in the intended external tool or game importer.
- Original assets remain unchanged.
- Any unsupported format is rejected with a useful explanation.

### P8 — API Engineering and OSINT Studio

API tasks:
- Dedicated HAR/OpenAPI UI, redaction preview, schema editing, validation, diff, export, and SDK generation.
- Safe API request runner with host allowlist, rate limits, read-only default, explicit approvals, and secret redaction.
- MCP bridge from reviewed API operations.

OSINT tasks:
- Case workspace, source ledger, citations, timestamps, claim verification, confidence, timeline, and report export.
- Passive public-source research only.
- Respect provider terms, rate limits, privacy, and user approval.

**Acceptance criteria**
- API specs are reviewed and validated before generating or calling operations.
- OSINT claims are linked to sources and retrieval dates.
- No private account access or invasive collection.

### P9 — Release polish, onboarding, and distribution

Tasks:
- Consistent visual system, responsive layouts, empty states, keyboard navigation, accessibility, and clear errors.
- First-run onboarding: choose local/cloud model, explain privacy, create/open workspace, verify optional dependencies.
- Beginner/Professional mode only if it simplifies the experience without hiding important permissions.
- In-app diagnostics with user-reviewed redaction.
- Settings backup/export and restore.
- Release notes, versioning, checksums, dependency/license inventory, rollback instructions, and signed installer research.
- Update workflow with integrity checks and clear release channels.
- Add end-to-end smoke tests for primary user journeys.
- Maintain a launch checklist and known-issues page.

**Acceptance criteria**
- A clean install is understandable without a developer.
- All core journeys have automated smoke tests plus documented manual QA.
- Release artifacts, checksums, release notes, and rollback steps are available.
- No planned/placeholder studio is presented as finished.

---

## 7. Expansion ideas — future differentiators

These are product opportunities, not current feature claims. Prioritize only after core workflows are reliable.

### AI workspace and agent experience
- Task-specific specialist agents: coder, reviewer, researcher, debugger, test engineer, documentation writer, media editor, game developer, reverse engineer.
- Agent team board showing roles, dependencies, progress, artifacts, and approvals.
- Reusable project rules and per-project memory.
- Visual workflow builder for chained agents and tools.
- Agent replay/debugger to inspect why a tool was selected and what evidence supported an answer.
- Local-first semantic project search and documentation retrieval.
- Model router that can use a low-cost/local model for routine tasks and a stronger model only when the user chooses.
- Model comparison panel with reproducible evaluation, not marketing rankings.
- Prompt/version management and regression evaluation.
- Offline task queue and resumable jobs.

### Creative tools
- AI image generation/editing adapters, image-to-image workflows, background removal, inpainting, upscaling, and batch processing, subject to provider/runtime availability.
- Video-to-video and video generation adapters as optional integrations; clearly label external costs and availability.
- Motion graphics templates, animated typography, logo reveals, lower thirds, transitions, and overlays.
- Video-to-ASCII and image-to-ASCII editor with animated preview, palette controls, frame extraction, GIF/MP4/HTML export, subtitles, and audio-reactive modes.
- Audio tools: waveform editor, trim, normalize, noise cleanup, transcription, captions, and voice-over through optional local/provider adapters.
- Asset packs and project templates that users can customize and export.
- Creative project collaboration through portable project packages rather than forced cloud sync.

### Game development and asset creation
- Roblox: Luau project templates, Rojo workflows, remote contract visualization, UI preview, asset inspection, and official documentation lookup.
- FiveM/RedM: resource generator, framework-aware boilerplate, NUI designer, manifest/dependency graph, localization tools, clothing/prop asset workflows, and offline test harness.
- 3D: OBJ/MTL/GLB import/export where tested, material editor, UV editor, mesh diagnostics, LOD preview, collision tools, and texture optimization.
- Clothing Studio: authorized YDD/YTD inspection/conversion only after a real supported toolchain is validated; texture variants, slot mapping, preview, and resource packaging.
- Procedural assets: props, buildings, terrain, collision meshes, low-poly assets, texture atlases, and documentation.
- Game-specific skill packs installed as versioned, permission-scoped content.
- No unsupported claim that a generic OBJ export is a native GTA or Roblox asset package.

### Reverse engineering and defensive security
- Evidence graph linking files, hashes, strings, imports, functions, observations, and reports.
- YARA/Sigma rule authoring with linting and benign test fixtures.
- Static triage workbench for PE/ELF/Mach-O and common document formats.
- Safe sandbox integration adapters with snapshot and network-isolation requirements.
- Network protocol field guides and interactive packet challenges.
- Timeline and alert correlation across user-selected local evidence.
- Exportable incident reports with confidence and provenance.
- No host execution of unknown samples by default.

### API and integration ecosystem
- API catalog, HAR import, OpenAPI generation, request collections, mock server, SDK generation, and MCP tool publishing.
- Visual connector builder for REST, GraphQL, local CLI, and MCP.
- Connector test harness with redacted fixtures.
- Skill/plugin browser with source, license, permissions, dependencies, and compatibility.
- User-managed connector profiles for GitHub, issue trackers, docs, cloud storage, and other services, only through explicit account connections.

### Product quality and business readiness
- Portable project export/import.
- Optional paid-provider cost estimator and budget caps.
- Offline installer bundle for core app and selected optional tools where licensing permits.
- User-controlled telemetry off by default; diagnostics exported only by explicit action.
- Plugin and template ecosystem with signed releases.
- Documentation, tutorial projects, and sample workspaces.
- Clear feature tiers based on real support, not artificial locks on existing functionality.

---

## 8. Architecture guidance

### Shared contracts before studio-specific implementations

Prefer typed shared services for:
- Project/workspace identity and safe path resolution.
- Task/run IDs, progress events, cancellation, and durable checkpoints.
- Provider/model capabilities and streaming events.
- Tool schemas, permissions, approval decisions, and audit records.
- Artifact registration, provenance, hashes, and export manifests.
- Media capability detection and subprocess lifecycle.
- Case metadata, evidence records, notes, and report generation.
- Plugin manifests, compatibility, sandbox boundaries, and lifecycle.

Avoid implementing separate, inconsistent versions of the same permission, path, provider, or artifact logic inside every studio.

### Electron security

- Keep `contextIsolation` enabled and renderer Node integration disabled.
- Expose only narrow, typed preload APIs.
- Validate all IPC arguments in the main process.
- Do not trust renderer-supplied paths, URLs, command names, or permission state.
- Keep credentials in main-process secure storage.
- Redact tokens, cookies, authorization headers, and sensitive request data from logs.
- Validate paths after canonical resolution and account for symlinks.
- Use explicit timeouts, output caps, cancellation, and cleanup for subprocesses.
- Never execute downloaded samples or arbitrary plugin code in the host process.

### Data and migration

- Version persisted schemas.
- Use atomic writes and recoverable migrations.
- Never silently merge the legacy `AbyssCode` profile with the new `Wicked AI` profile.
- Back up before destructive migrations.
- Keep user projects outside app-managed cache directories.
- Avoid storing original PCAP payloads or large media files in case metadata stores unless the user explicitly chooses a project copy.
- Ensure exports clearly state which files are included and excluded.

### Performance

- Stream large file processing.
- Use bounded concurrency and file-size limits.
- Avoid reading huge binaries or captures fully into memory.
- Make long-running tasks cancellable.
- Use worker processes for expensive parsing/rendering when needed.
- Keep UI responsive and show progress.
- Cache derived artifacts with source hashes and tool versions.
- Add tests for malformed and oversized inputs.

---

## 9. Testing and quality gates

### Required per-change gates
- TypeScript type-check.
- Relevant focused unit/integration tests.
- Full configured CI validation.
- Renderer/Electron production build.
- Windows installer job for release-affecting changes.
- Review of changed files and commit diff.

### Add tests for
- Success path, failure path, cancellation, retry, and cleanup.
- Workspace traversal and symlink escapes.
- Oversized/malformed files.
- Missing optional dependencies.
- Provider timeout, rate limit, malformed response, and stream interruption.
- Credential redaction and profile compatibility.
- User approval and denial.
- Restart/recovery at task boundaries.
- Source preservation and non-overwriting exports.
- UI empty/error/loading states.
- Exported artifact correctness, not just function return values.

### Manual QA matrix to complete before public release

| Area | Minimum manual verification |
|---|---|
| Install/startup | Clean install, launch, quit, relaunch, uninstall/upgrade |
| Core chat | Local model, optional API provider, streaming, history |
| Workspace | Open project, read, approve write, inspect diff, run approved command |
| Permissions | Deny action, cancel action, outside-workspace approval |
| Data | Existing profile selection, chats/settings persistence, backup/restore |
| Creative | Import media, inspect, edit, save, render, inspect output |
| Network lab | Synthetic lesson, PCAP import, local capture consent, stop, save/reopen case |
| Reverse engineering | Inspect benign PE/ELF/Mach-O fixture, create case, export report |
| Game tools | Scaffold project, validate manifest, inspect/transform sample OBJ, preserve source |
| API | Import sanitized HAR, review redaction, generate and validate OpenAPI |
| OSINT | Source capture, citation, timestamp, confidence, report |
| Updates | Integrity validation, failed download, rollback behavior |

A manual QA row is not complete until the actual packaged app and documented environment were exercised. Do not mark a row complete based only on unit tests.

---

## 10. Release definition — what “ready to use” means

### Verified automated progress snapshot — 2026-12-17

- Commit: `d31b7dd2b11fe3eea33f2201ebd94a4e2b185cce`.
- GitHub Actions run [#1884](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49968202205): `validate` and `windows-installer` both completed successfully.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,932,729 bytes, artifact ID `17077126940`, SHA-256 `a56e0641c38cb4703acb12777413dfeeaf073b288305dc7d05129c319dc5f8e5`.
- Artifact expires 2026-12-31 unless retained by GitHub.
- This proves CI packaging only; installation, launch, and manual QA on Wick remain pending.

### Verified automated progress snapshot — 2026-12-16

The current branch head at the time of this snapshot was `b2da036a200ef9fa6ba2e6a9d4ae29f9ed0032bc`. GitHub Actions run [#1875](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49963678907) completed successfully on that exact commit. Both jobs passed:

- `validate`: TypeScript type-check, focused test suites, creative-media rendering, game/project validation, provider and model tests, security/path-boundary tests, reverse-engineering tests, API/HAR tests, and renderer/Electron production bundle.
- `windows-installer`: release-script syntax validation, Windows x64 installer build, and installer artifact upload.

This is automated CI evidence, not a substitute for manual testing of the packaged application on a supported Windows PC. The checked items below are limited to workflows explicitly covered by passing automated tests. Any item requiring an actual interactive desktop session remains unchecked.


Do not call Wicked AI launch-ready merely because the build succeeds.

A release candidate should satisfy all of the following:

- [ ] Clean Windows x64 installation succeeds.
- [ ] Application launches and closes cleanly.
- [ ] Existing data/profile compatibility is verified without destructive migration.
- [ ] Core chat works with a supported local model.
- [ ] At least one optional provider works when configured by the user.
- [ ] Workspace read/write/command approval flow works.
- [ ] User can inspect changes and recover from a failed task.
- [ ] Core studio navigation does not expose dead-end buttons or misleading placeholders.
- [ ] Each studio clearly labels implemented, experimental, planned, and unavailable functions.
- [ ] Main creative media workflow creates and validates a real output.
- [x] Network case workflow saves, reopens, and exports a reproducible report. (Automated persistence, append, verification, tamper-detection, path-validation, and export tests passed in CI; manual desktop QA remains pending.)
- [x] Reverse-engineering static workflow works on benign fixtures. (PE/ELF/Mach-O analysis, string extraction, and case/report tests passed in CI; manual desktop QA remains pending.)
- [x] Game project and asset workflows preserve original files. (Scaffold, manifest, mesh, path-containment, and related regression tests passed in CI; manual desktop QA remains pending.)
- [x] Security boundaries and permission denials are tested. (Automated approval-isolation, workspace-boundary, symlink, path-resolution, and updater-safety tests passed in CI; manual desktop QA remains pending.)
- [x] Full CI and Windows installer job pass on the exact documented branch head `b2da036` (run #1875). Re-run on the eventual release commit.
- [ ] Manual QA is documented on a supported Windows environment.
- [ ] Release notes, checksums, known issues, and rollback instructions exist.
- [ ] No production VPS or unrelated personal machine was touched.

If a specialist studio is not complete, the app may still ship as a core AI workspace with clearly labeled beta/experimental studios, but do not market incomplete workflows as finished.

---

## 11. Immediate next actions for the next AI

Start here, in order:

1. Fetch the current `wicked-ai-foundation` branch head and verify it is not newer than the handoff's recorded commit. If newer, inspect the intervening commits and preserve them.
2. Check the latest GitHub Actions run for that exact head. Do not rely on the run ID in this document if newer commits exist.
3. Read `README.md`, this handoff, `docs/WICKED_AI_ROADMAP.md`, and `docs/AI-CAPABILITY-ROADMAP.md`.
4. Inspect `src/App.tsx`, `src/components/StudioHub.tsx`, `electron/main.ts`, `electron/preload.ts`, and current studio components to map actual navigation and IPC wiring.
5. Build a feature-to-UI matrix: feature, backend tool/module, UI entry point, tests, status, missing wiring. Use source evidence, not guesses.
6. Identify the top five user-visible gaps that prevent a coherent usable desktop experience. Prefer fixing complete workflows over adding more isolated backend helpers.
7. Implement the highest-value complete workflow in a substantial batch, including UI, main/preload wiring, tests, and docs.
8. Run focused tests, full CI, and Windows packaging. Fix real regressions rather than weakening tests.
9. Update this handoff and the roadmap with actual verified results and the new commit SHA.
10. Continue to the next milestone; do not stop at another plan or status report.

### Completed engineering target — durable task visibility in chat history

The chat-history index now carries the latest durable task progress (status, completed model-step count, timestamps, and bounded checkpoint). Existing history indexes are upgraded from their chat JSON records on first load, so older installs gain status visibility without losing chats. The history panel displays localized Running, Paused, Failed, or Done indicators with the checkpoint available as a tooltip. Chats with no task history remain unchanged. Tests cover summary preservation and omission when progress is absent.

### Completed engineering target — Project Health & Build Readiness

The Project Explorer now has a bounded read-only diagnostics scan, an exportable Markdown inventory report, framework dependency recognition, and evidence-based readiness signals for build, test, lint, type-check, and CI configuration. Readiness is descriptive only: package script names are shown, script bodies/commands are never exposed by the report, and no project command is run. Framework detection is based on declared package dependency names and does not prove that a framework is actively used at runtime.

Keep package metadata reads size-bounded, reject symlinked package files, and never execute project-provided scripts without explicit owner approval. The next engineering priority is the Core Workflow Completion pass below.

### Verified automated progress snapshot — 2026-12-16

- Branch: `wicked-ai-foundation`
- Commit: `5927068bca4229313f126c28c3eefe36afa724d3` (Project Health & Build Readiness baseline)
- GitHub Actions run [#1881](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49966876264): both `validate` and `windows-installer` completed successfully.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,931,495 bytes, artifact ID `17075724338`, SHA-256 `f3e00f793d8f8d37f4c3deaf7c353d9f38cbab9b5ae58181a02f9e7a34c6ba68`.
- The artifact expires 2026-12-31 unless retained by GitHub.
- This proves CI packaging only; installation, launch, and manual QA on Wick remain pending.


After confirming the current CI baseline, prioritize a **Core Workflow Completion pass**:
- Map all visible studio cards/buttons to their actual implementation.
- Remove dead-end navigation or label it clearly as planned.
- Ensure the core coding workflow is usable from workspace selection through plan, approved edits, test, diff, and summary.
- Add a compact end-to-end test for the highest-value user journey.
- Add a visible progress/task history surface if the current app does not already expose one.
- Then begin the first studio's full UI integration rather than adding more unconnected tools.

This target is deliberately chosen because a dependable core workflow makes every later studio more useful and gives the user a product that can be demonstrated and tested.

---

## 12. Reference links

- Repository: https://github.com/Tone730/Wicked-Abyss-Code-Project
- Active branch: https://github.com/Tone730/Wicked-Abyss-Code-Project/tree/wicked-ai-foundation
- CI workflow: https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/workflows/ci.yml
- Recorded successful CI run: https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/49731650748
- Product roadmap: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/WICKED_AI_ROADMAP.md
- AI capability roadmap: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/AI-CAPABILITY-ROADMAP.md
- Creative media pipeline: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/creative-media-pipeline.md
- API engineering: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/API-ENGINEERING.md
- FiveM engineering: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/FIVEM-ENGINEERING.md
- Roblox engineering: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/ROBLOX-ENGINEERING.md
- Windows reverse engineering: https://github.com/Tone730/Wicked-Abyss-Code-Project/blob/wicked-ai-foundation/docs/WINDOWS-REVERSE-ENGINEERING.md

---

**Final instruction:** Build Wicked AI into a cohesive, dependable product. Preserve what already works, finish complete user journeys, test the actual behavior, document limitations honestly, and keep the owner’s data and infrastructure safe. A long feature list is not a finished product; working end-to-end workflows are the measure of progress.


### Verified engineering target — project editor search-result line navigation

A review found that the editor's deferred search-result navigation split file contents on the literal two-character sequence \\n rather than actual newline characters. This could calculate incorrect line offsets when opening a search result. The implementation now uses a shared, pure line-position helper with regression coverage for LF, CRLF, empty files, and out-of-range requests. The focused test is part of the full CI test chain and passed on commit `6dda985dea4ac10631a9b5b6c22f7dbef811e192` in GitHub Actions run [#1888](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/50127706512).


### Implemented engineering target — approved project build/test/lint launch (CI pending)

The Project Health panel can now offer buttons for declared standard scripts (build, test, lint, and type-check variants). A click opens a focused AI task with the exact working directory and package-manager command. The task explicitly requires a fresh user approval through the existing `run_command` approval dialog, verifies the declared script and lockfile manager first, and forbids dependency installation, lockfile edits, auto-fixes, or follow-up commands without another approval. Script names are constrained to a conservative safe character set; no package script body is read or executed by diagnostics. Automated policy tests and a dedicated CI step are included; verify both on the exact commit before treating this workflow as release-ready.


### Verified automated progress snapshot — 2026-12-17

- Branch: `wicked-ai-foundation`
- Commit: `6dda985dea4ac10631a9b5b6c22f7dbef811e192` (project editor search-result line navigation)
- GitHub Actions run [#1888](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/50127706512): `validate` and `windows-installer` both succeeded. The validation job included the new line-navigation regression test.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,932,979 bytes, artifact ID `17150587054`, SHA-256 `9f9c0a216e54115e9ec4ac9ec83b75ba314badd1d00417ffd1f6759a4f37b426`.
- Artifact expires 2026-12-31 unless retained by GitHub.
- This CI result does not include the subsequent approved project-script launch feature; run CI again on the final feature commit.
- CI packaging does not establish installation, launch, or manual QA on Wick.


### Verified automated progress snapshot — 2026-12-17 (project-script launch + Windows installer)

- Branch: `wicked-ai-foundation`
- Feature commit: `e540872dd6ba3ca987784e529317e122aed9c085` (guard optional package metadata in project script controls).
- GitHub Actions run [#1891](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/50140547037): both `validate` and `windows-installer` completed successfully.
- Validation passed TypeScript checking, approved project-script launch policy tests, editor search-result navigation tests, existing project inventory/external-change/recovery/atomic-write tests, and renderer/Electron bundle builds. The broader existing network, AI-provider, creative-media, Roblox/FiveM, API, and reverse-engineering test suite also passed.
- Windows packaging passed PowerShell release-script syntax validation, icon generation, Windows x64 installer build, and artifact upload.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,933,987 bytes, artifact ID `17155778174`, SHA-256 `3510f16c296ae81f04e54f672a628e792c86323617d81eb016e98acef8684aa9`.
- Artifact expires 2026-12-31 unless retained by GitHub.
- This proves automated packaging and artifact publication only. Installation, launch, update behavior, and manual QA on Wick remain pending; do not describe the app as manually tested or fully release-ready.
- Project-script launch is a user-confirmed, focused workflow; it is not a general automatic build runner. Confirm the safety prompt and separate command approval behavior in manual desktop QA.


### Project Health report completeness — implemented, CI wiring corrected

- Added a pure report builder at `src/studios/projectHealthReport.ts` and regression coverage at `src/studios/projectHealthReport.test.mjs`.
- The exported Markdown report now records scan completeness, unreadable entries, skipped symbolic links, large-file metadata, and excluded folder names in addition to the existing project inventory.
- The report documents the bounded, read-only scan and intentionally omits the absolute workspace path. It does not copy source contents, environment values, credentials, lockfile contents, or binary payloads.
- Test command: `pnpm test:project-health-report`. The dedicated test is included in both the package test chain and the CI workflow.
- A follow-up repository inspection caught that the first integration commit did not retain the package/CI wiring. This correction restores both; do not consider the report regression test CI-verified until the new workflow completes.
- Status: feature implementation committed; exact-commit CI and Windows installer packaging pending. Desktop manual QA remains outstanding.


### Project Health report export — source and tests restored

- The desktop StudioHub export now calls the shared pure report builder in `src/studios/projectHealthReport.ts`.
- The builder includes scan completeness, unreadable entries, skipped symbolic links, large-file metadata, excluded folders, scan scope, and the existing project inventory.
- Report fields are line-sanitized; the absolute workspace path and file contents are not included.
- Regression coverage: `src/studios/projectHealthReport.test.mjs`, invoked by `pnpm test:project-health-report` and included in the main package test chain and CI.
- A CI failure exposed that the first commits had added the test command but not the implementation/test files or StudioHub integration. This commit restores the missing source files and actual UI wiring. Treat CI and installer as pending until the new run completes; desktop manual QA is still outstanding.


### Project script lifecycle-hook authorization hardening

- `createProjectScriptLaunch` now detects exact `pre<name>` and `post<name>` script keys from the already-read package manifest.
- StudioHub presents a second, separate confirmation naming any detected lifecycle hooks before it dispatches the AI task. Declining either confirmation stops launch.
- The task prompt records whether hooks were detected and which ones were separately approved; it forbids running any additional script.
- Regression tests cover both hooks, script-specific matching, absent hooks, unsafe manifest keys, package-manager selection, and non-execution.
- CI step label updated to make lifecycle-hook coverage explicit. Exact-commit CI and Windows installer verification are pending.


### Project editor final-write conflict guard — implemented, CI pending

- The Electron main process now requires the renderer's original on-disk text when saving a project file and passes it to the atomic writer.
- After writing and syncing the same-directory temporary file, the writer rereads the target immediately before rename. If the target no longer matches the expected original text, it refuses the replacement, preserves the external edit, and cleans up the temporary file.
- Single-file Save and Save All pass each tab's saved baseline through the preload IPC boundary. The existing renderer-side conflict check remains as an earlier, user-friendly check.
- Regression coverage verifies a stale draft cannot replace an intervening external edit and that the temporary file is removed. Existing atomic-write tests remain in the dedicated project-file-write test command, already included in the package test chain and CI.
- Limitation: this last-moment read/check narrows the race window but is not an operating-system compare-and-swap; a separate writer could still change the target between the final read and rename. Manual Windows desktop QA remains required.



### Verified automated progress snapshot — 2026-12-17 (late external-edit save guard)

- Branch: `wicked-ai-foundation`
- Commit: `00c412e5dfefec6ac4e02901c1d11ecd7a5bb834` (project editor final-write conflict guard).
- GitHub Actions run [#50168304698](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/50168304698): both `validate` and `windows-installer` completed successfully.
- Validation includes TypeScript checking, the full configured test chain (including `test:project-file-write`), and renderer/Electron bundle builds.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,934,568 bytes, artifact ID `17169027726`, SHA-256 `7121afb364446836f9898817d87dca049ecf671b4be4517c92eb164fc4a0e28a`.
- Artifact expires 2026-12-31 unless retained by GitHub.
- The final-write guard now passes automated regression coverage: stale editor content is rejected when the file has changed on disk, the external edit is preserved, and the temporary file is removed.
- CI packaging does not establish installation, launch, update behavior, or manual QA on Wick. Those checks remain outstanding.


### Verified automated progress snapshot — 2026-12-18 (contained-path tests + Windows installer)

- Branch: `wicked-ai-foundation`
- Commit: `08a539ff465febb301f4ffd6e786c4744e9c7776` (explicit TypeScript ESM extensions for contained scan-file and project-file helpers).
- GitHub Actions run [#1926](https://github.com/Tone730/Wicked-Abyss-Code-Project/actions/runs/50385704144): both `validate` and `windows-installer` completed successfully on this exact commit.
- Validation passed TypeScript type-checking, the focused model/provider, network-capture, creative-media, Roblox/FiveM, API, reverse-engineering, workspace-safety, contained-path, CLI Anything, and project-editor test steps, followed by renderer and Electron bundle builds. All 65 validation steps completed successfully.
- Windows packaging passed release-script PowerShell syntax validation, Wicked AI icon generation, Windows x64 installer build, and artifact upload.
- Windows x64 artifact: `wicked-ai-windows-x64-installer`, 112,935,258 bytes, artifact ID `17266407789`, SHA-256 `0fbb58e8a3e7a91f1d7309f0031d8ec0ff8f250b09bf2870728d4694d83cffa9`.
- Artifact expires 2027-01-01 unless retained by GitHub.
- The draft pull request remains open and unmerged. The successful run does not change `main`.
- This proves configured automated validation and Windows installer packaging only. Installation, launch, data compatibility, model connection, and interactive manual QA on Wick remain pending.
- No personal computer or VPS was accessed or modified.
