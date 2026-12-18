---
name: fivem-native-engineering
description: Research and implement FiveM and RedM native calls, Lua, JavaScript, and C# scripting with correct runtime and client/server boundaries.
---

# FiveM Native Engineering

- Use the official Cfx scripting manual and native reference as authority for public signatures and behavior. The source repository is an implementation reference, not a substitute for the public scripting contract.
- Identify runtime and side before coding: Lua, JavaScript/V8, or C#; client, server, or shared.
- Confirm native availability and side constraints. Never invent hashes, argument order, return types, or availability.
- Distinguish FiveM GTA V (game 'gta5') from RedM (game 'rdr3').
- Inspect fxmanifest.lua, existing scripts, runtime declarations, dependencies, and target game.
- Record native name, namespace, published hash/signature, parameter types, return type, and side constraints.
- Keep client presentation/input on the client; keep money, inventory, permissions, rewards, ownership, and persistence authoritative on the server.
- Validate every network-facing action: source, types, bounds, distance, permissions, rate, and current server state.
- Add tests for pure logic and an in-game test checklist for behavior that cannot run outside FXServer.
- Do not use undocumented/private internals as stable public APIs. Do not create cheats, aim assistance, anti-cheat evasion, stealth, or unauthorized exploit workflows.
- Never claim runtime verification without testing against a disposable local server and stating artifact/game build.
