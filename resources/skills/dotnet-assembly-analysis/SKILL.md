---
name: dotnet-assembly-analysis
description: Inspect authorized .NET executables and libraries using metadata, IL, decompilation, and dependency analysis.
---

# .NET Assembly Analysis

- Begin with Wicked AI's read-only `build_reconstruction_dossier` to capture SHA-256 provenance, PE/CLR identification, CLR runtime and metadata versions, entry-point token, metadata streams, heap-width flags, and bounded metadata-table row counts before opening an assembly in dnSpyEx or compatible tooling.
- Treat the built-in CLR report as structural triage: it decodes bounded TypeRef, TypeDef, Field, and MethodDef names/selected flags/RVAs and ECMA-335 tokens, links fields and methods to declaring types when standard FieldList/MethodList indexes are present, parses a bounded subset of common method signatures, and reports Assembly identity/version plus AssemblyRef dependency names/versions. It does not decode method bodies/IL, custom attributes, resources, or every signature encoding. FieldPtr/MethodPtr indirection is explicitly reported without guessing owner links. Use a compatible .NET metadata/decompiler tool for those deeper authorized inspections.
- Record SHA-256, target framework, runtime metadata, architecture, assembly identity, references, resources, and strong-name/signature state.
- Inspect metadata and IL before trusting decompiler output. Decompiled C# is an approximation and may differ substantially from original source.
- Follow entry points, exported/public APIs, event handlers, serialization boundaries, reflection, dynamic loading, and native interop.
- Check dependency versions and assembly load behavior; distinguish bundled dependencies from machine-installed dependencies.
- Do not remove or bypass licensing, activation, obfuscation protections, access checks, or paid feature gates.
- Do not execute unknown assemblies on a host machine. Any authorized runtime investigation belongs in a disposable isolated lab.
- Deliver method/type references, metadata tokens, IL excerpts, confidence levels, and a clear list of unanswered questions.
