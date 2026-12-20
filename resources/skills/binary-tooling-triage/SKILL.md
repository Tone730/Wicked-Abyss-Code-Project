---
name: binary-tooling-triage
description: Select and use PE identification, process inspection, debugger, and binary-analysis tools safely for authorized investigations.
---

# Binary Tooling Triage

## Detect It Easy
Use for initial format/compiler/packer heuristics and section/entropy review. Cross-check output with PE headers, imports, signatures, and independent tools. A packer/compiler guess is not definitive.

## x64dbg
Use only for authorized native debugging in an isolated disposable environment. Start with a written question and controlled input. Preserve snapshots and record module base, address type (VA/RVA/file offset), registers, stack, and relevant memory context. Do not attach to unrelated protected processes.

## ScyllaHide
Treat as a specialized debugger compatibility component. Its presence does not authorize defeating anti-cheat, DRM, EDR, licensing, or access controls. Do not bundle or enable it by default.

## System Informer
Use for authorized process and system inspection: process tree, loaded modules, handles, threads, memory regions, and signatures. Driver-backed or elevated features require explicit review and user consent. Never silently install a driver or elevate privileges.

## Binary Ninja
Check current licensing, supported platform, API/SDK version, and plugin compatibility. Prefer documented APIs and read-only analysis workflows. Do not assume the free edition includes every automation or headless capability.

## General guardrails
- Hash and preserve source artifacts.
- Do not execute unknown binaries during static triage.
- Do not disable antivirus or endpoint protections.
- Do not patch binaries or modify process memory to unlock paid features or bypass access controls.
- Record exact tool versions and separate static findings from dynamic observations.
