---
name: roblox-development
description: Design, build, debug, and optimize complete Roblox experiences using Roblox Studio, Luau, services, replication, and Rojo workflows.
---

# Roblox Experience Development

## Workflow
1. Inspect the place/project, Rojo mapping, Studio version, existing services, package conventions, and team workflow before changing anything. Run `validate_game_project` to parse `default.project.json` and verify every local `$path` mapping before syncing.
2. Separate server-authoritative systems from client presentation. Server owns rewards, inventory, currency, permissions, purchases, progression, and validation.
3. Use Luau strict typing where practical, typed module APIs, clear service boundaries, and lifecycle-aware connections.
4. Use RemoteEvents and RemoteFunctions with explicit schemas, rate limits, ownership checks, and server-side validation. Never trust client-supplied prices, damage, positions, or permissions.
5. Build UI with responsive scale/offset constraints, safe-area awareness, keyboard/gamepad support, clear loading/error/empty states, and reduced motion where appropriate.
6. Test multiplayer with at least two clients when possible: joins, respawns, disconnects, latency, exploit-shaped inputs, and state replication.
7. Profile with MicroProfiler and Developer Console before optimizing. Check memory, network traffic, physics ownership, and expensive loops.

## Quality
- Avoid deprecated APIs; verify current Roblox API names before using unfamiliar services.
- Do not create fake monetization, fake DataStore persistence, or nonfunctional buttons.
- Keep secrets and privileged logic out of replicated containers.
- Rojo sync, static checks, and actual Studio playtests are separate verification levels; report them accurately.
