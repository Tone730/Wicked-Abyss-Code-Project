---
name: roblox-toolchain-engineering
description: Discover and use reproducible Roblox and Luau project tooling safely, including Rojo, Rokit, Wally, Lune, Selene, StyLua, Luau LSP, and asset/merge tools.
---

# Roblox Toolchain Engineering

## Toolchain roles
- **Rokit** pins and installs tool versions for reproducible developer and CI environments.
- **Rojo** maps filesystem projects into Roblox DataModel trees and builds place/model files.
- **Wally** and **pesde** manage Luau packages; inspect package manifests, lockfiles, source, and licenses before adopting dependencies.
- **Lune** provides a standalone Luau runtime for supported automation and build tasks; it is not a full Roblox engine emulator.
- **Selene** performs Luau/Lua linting; configure the Roblox standard library and project-specific rules.
- **StyLua** formats Luau source; use check/diff mode before any in-place formatting.
- **Luau Language Server** supplies type analysis, diagnostics, and editor intelligence.
- **darklua** transforms Luau source for controlled build pipelines; preserve original source and review transformations.
- **Tarmac** manages asset upload workflows; uploads require explicit approval and correct ownership/permissions.
- **rbx-merge** supports structured diffs/merges for Roblox place/model files; review conflicts before accepting.
- **Argon** is an alternative Studio workflow; do not assume its project format or capabilities match Rojo.

## Safe workflow
1. Inspect the project manifest, directory structure, lockfiles, asset provenance, and current Git state.
2. Run `discover_roblox_toolchain` to check executable presence. It is detection-only and does not launch or install tools.
3. Prefer pinned versions via project toolchain config; report exact versions only after an explicit safe version probe.
4. Run static analysis and format checks before editing. Do not overwrite user source without a diff and approval.
5. Keep generated output separate from source. Validate Rojo mappings and build output before any Studio sync.
6. Treat Studio MCP, Rojo sync, Open Cloud, asset upload, publishing, and live place changes as privileged actions requiring explicit user approval.
7. Never treat a successful local build as proof of Studio playtest, multiplayer correctness, or published-game behavior.

## Source of truth
Use current official Roblox Creator Docs for file-based workflows and tool descriptions. Third-party tools are community-maintained and may change independently of Roblox. Verify current CLI syntax from the tool's own documentation before generating commands.
