---
name: dotnet-assembly-analysis
description: Inspect authorized .NET executables and libraries using metadata, IL, decompilation, and dependency analysis.
---

# .NET Assembly Analysis

- Use dnSpyEx or compatible .NET metadata/decompiler tooling for authorized assemblies.
- Record SHA-256, target framework, runtime metadata, architecture, assembly identity, references, resources, and strong-name/signature state.
- Inspect metadata and IL before trusting decompiler output. Decompiled C# is an approximation and may differ substantially from original source.
- Follow entry points, exported/public APIs, event handlers, serialization boundaries, reflection, dynamic loading, and native interop.
- Check dependency versions and assembly load behavior; distinguish bundled dependencies from machine-installed dependencies.
- Do not remove or bypass licensing, activation, obfuscation protections, access checks, or paid feature gates.
- Do not execute unknown assemblies on a host machine. Any authorized runtime investigation belongs in a disposable isolated lab.
- Deliver method/type references, metadata tokens, IL excerpts, confidence levels, and a clear list of unanswered questions.
