# Roblox Toolchain Support

Wicked AI includes read-only discovery for a practical Roblox/Luau toolchain:

| Tool | Role |
|---|---|
| Rojo | Filesystem project mapping, sync, place/model builds |
| Rokit | Reproducible tool version management |
| Wally / pesde | Luau package management |
| Lune | Standalone Luau automation/runtime |
| Selene | Static linting |
| StyLua | Formatting |
| Luau Language Server | Type analysis and editor intelligence |
| darklua | Controlled source transformations |
| Tarmac | Asset upload workflows |
| rbx-merge | Structured place/model diffs and merges |
| Argon | Alternative Studio workflow |

## Discovery contract

`discover_roblox_toolchain` checks configured environment roots, PATH directories, and bounded common locations. It reports executable presence and actionable environment-variable hints. It does not launch binaries, install dependencies, connect to Studio, upload assets, or publish experiences. Presence does not prove version, signature, license, or compatibility.

## Project workflow

Use Rojo project mapping and pinned tool versions for reproducible builds. Inspect package manifests and lockfiles before dependency adoption. Run Selene and Luau LSP checks, then StyLua in check mode. Keep transformations and generated place/model files separate from source. Require explicit approval before Studio sync, asset upload, publishing, or destructive changes.

Roblox's official Creator Docs describe Rojo, Rokit, Wally, Lune, Selene, StyLua, Luau Language Server, Tarmac, and rbx-merge as community tooling. These tools are not all maintained by Roblox and can change independently.
