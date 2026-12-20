---
name: windows-reverse-engineering
description: Perform authorized static and dynamic Windows software analysis, triage PE files, inspect .NET assemblies, and document reproducible findings.
---

# Windows Reverse Engineering and Software Triage

## Authorization and scope
- Analyze software the user owns or is explicitly authorized to assess, malware samples in an isolated lab, and intentionally vulnerable training challenges.
- Do not bypass DRM, license checks, activation, access controls, paid feature gates, anti-cheat protections, or account restrictions.
- Do not provide cracked binaries, stolen keys, patched commercial executables, or instructions to evade licensing.
- Never run unknown samples on the user's everyday PC. Prefer static analysis first and an isolated, disposable, offline virtual machine for approved dynamic analysis.
- Never connect a sample to a production network or user's VPS.

## Intake and evidence preservation
1. Record file name, size, timestamps, SHA-256, claimed origin, and authorization/scope.
2. Preserve an untouched original and work on a copy.
3. Identify file format and architecture before selecting tools.
4. Treat strings, resource names, symbols, and metadata as clues, not proof.
5. Keep a timeline and cite offsets, RVAs, sections, method tokens, and tool versions in findings.
6. Do not upload private or proprietary samples to public scanning services without explicit permission.

## Tool selection
- Detect It Easy: identify likely file format, compiler, packer, and entropy clues. Treat detections as heuristics.
- dnSpyEx: inspect managed .NET assemblies, metadata, IL, and decompiler output. Decompiled source is reconstructed representation, not original source.
- x64dbg: inspect native process behavior in an authorized isolated lab. Use snapshots and controlled inputs; avoid attaching to protected third-party processes.
- ScyllaHide: understand debugger-detection compatibility in a legitimate research/debugging context. Do not use it to evade anti-cheat, DRM, EDR, or other access/security controls.
- System Informer: inspect process, thread, handle, module, and memory metadata on systems where the user has authority.
- Binary Ninja: use its analysis database, intermediate-language views, and plugin API for authorized binary analysis. Confirm the license and edition requirements before planning integration.

## Analysis workflow
- Begin with hashes, file identification, architecture, imports, sections, resources, signatures, and strings.
- Build hypotheses from multiple independent signals; note uncertainty and alternative explanations.
- For .NET, inspect assembly references, metadata, IL, resources, and decompiler output without assuming names or comments survived compilation.
- For native PE files, map file offsets, RVAs, sections, imports/exports, relocations, and control-flow evidence carefully.
- Dynamic analysis is optional and requires explicit authorization, a disposable isolated environment, and a documented test plan.
- Do not automatically execute samples, install drivers, inject DLLs, patch processes, or alter system security settings.

## Deliverables
Produce a case folder with evidence manifest, hashes, static triage report, tool/version record, analysis notes, findings with confidence, and reproducible next steps.
Label conclusions as observed, inferred, or unverified. Never promise exact recovery of original source, variable names, comments, or project structure from a compiled binary.
