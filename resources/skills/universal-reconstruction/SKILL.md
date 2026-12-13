---
name: universal-reconstruction
description: Plan and build clean-room, evidence-driven recreations of authorized software, APIs, websites, media, 3D assets, games, and workflows.
---

# Universal reconstruction workflow

Use this skill whenever the user asks to recreate, remake, clone, rebuild, reproduce, reverse engineer, or make something work like a supplied reference. Treat the goal as a coordinated engineering project, not a one-shot code-generation prompt.

## 1. Identify the artifact and authority

- Classify the reference: source repository, compiled program, website, API, desktop/mobile app, image, video, audio, 3D asset, game resource, dataset, or workflow.
- Confirm the user owns it or is authorized to inspect and reproduce it. Respect licenses, terms, privacy, and access controls.
- Do not bypass DRM, licensing, authentication, paywalls, anti-cheat, or other access controls. Do not execute unknown binaries or untrusted scripts.
- Preserve the original. Work from a copy in the active workspace. Record filename, size, timestamp, and SHA-256 when supported.
- Treat captures, credentials, personal data, and proprietary source as sensitive. Keep them local and out of logs, prompts, commits, and generated examples.

## 2. Build an evidence inventory

Choose tools based on the artifact type rather than forcing everything through one analyzer:

- **Software repository:** inspect file tree, manifests, dependencies, entry points, routes, UI components, build scripts, tests, licenses, and git state.
- **Compiled software:** use bounded static metadata, imports/exports, symbols, strings, resources, and authorized disassembly/decompilation tools. Never claim that exact original source, comments, local variable names, or build settings can be recovered reliably.
- **Website/API:** inspect public behavior and authorized network captures. Use API Anything for website operation discovery, native HAR conversion for local capture metadata, offline OpenAPI validation, then reviewed SDK generation. Never replay captured traffic automatically.
- **Images/video/audio:** inspect dimensions, frame rate, duration, codecs, channels, layers, subtitles, and assets; extract frames or metadata before transformation. Compare outputs against reference samples.
- **3D/game assets:** inspect mesh topology, UVs, materials, textures, skeletons, bounds, LODs, collisions, manifests, and target runtime requirements. Do not claim unsupported native formats.
- **Data/workflows:** identify schemas, field meaning, transformations, dependencies, inputs, outputs, and failure paths.

Create an evidence table with three labels: **observed**, **inferred**, and **unknown**. Attach a source or test to every important observed claim. Never turn a guess into a requirement.

## 3. Produce a reconstruction blueprint

Before implementing a large reference, create a concise blueprint containing:

1. User-visible features and behaviors.
2. Screens, routes, commands, files, and data structures.
3. External dependencies and integrations.
4. Inputs, outputs, and file formats.
5. State transitions and error behavior.
6. Security, privacy, permissions, and offline requirements.
7. Acceptance tests and known limitations.

Rank requirements by user impact and evidence confidence. Identify missing evidence explicitly. If the user expects a broad replica, cover the complete feature surface in the blueprint instead of polishing one isolated screen.

## 4. Implement a clean-room equivalent

- Reimplement behavior using original, maintainable source code. Preserve the reference's observable functionality where authorized; do not copy proprietary code or protected assets without permission.
- Build modular components and stable interfaces. Prefer adapters and plugins for optional tools; do not hardcode API keys or make paid services mandatory.
- Keep optional dependencies optional. Detect availability and report missing prerequisites instead of silently installing or launching external programs.
- Generate editable source projects and manifests alongside previews or exports whenever the format allows.
- Preserve provenance, attribution, and license notices for dependencies and bundled assets.
- Never connect to production VPS instances unless the user explicitly authorizes the named music-app VPS exception.

## 5. Verify behavioral parity

For each requirement, record: implementation status, test method, result, and remaining gap.

- Run type-checks, unit tests, integration tests, and build checks.
- Use golden input/output fixtures for parsers and converters.
- For UI, compare reference and generated screenshots at the same viewport; check navigation, responsive layout, keyboard access, and error states.
- For media, verify codecs, duration, dimensions, frame count, audio/video sync, and playback.
- For 3D/game assets, validate geometry and manifests, then clearly state what still requires the target application/runtime.
- For APIs, validate the OpenAPI document, inspect generated clients, and test only authorized local or sandbox endpoints. Require approval before writes or destructive calls.
- Fix the highest-impact defects and rerun affected tests. Do not call a build complete while required checks are failing or unrun.

## 6. Deliver a reconstruction package

When practical, produce:
- Editable source project and directory structure.
- Build/run instructions and dependency manifest.
- Generated assets and exports in the requested formats.
- Evidence inventory and reconstruction blueprint.
- Automated tests and their results.
- A parity report: implemented, partially implemented, not implemented, and blocked.
- Clear notes for manual steps or runtime verification still required.

## Boundaries and honest claims

Reconstruction means a useful, testable equivalent based on available evidence—not guaranteed recovery of the original implementation. Exact private source recovery from a compiled binary is generally impossible. If evidence or tools are missing, state the limitation and continue with the best supported portion rather than fabricating behavior.
