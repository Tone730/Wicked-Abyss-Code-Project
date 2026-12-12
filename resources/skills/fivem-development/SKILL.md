---
name: fivem-development
description: Build complete FiveM resources for GTA V including Lua client/server scripts, fxmanifest, NUI, events, exports, and framework adapters.
---

# FiveM Resource Engineering

1. Read fxmanifest.lua, server artifact version, game build, resource dependencies, and existing event/export conventions first.
2. Keep authoritative state and permissions server-side. Validate player source, item counts, coordinates, distance, job/role, and event rate on every sensitive action.
3. Separate standalone core logic from optional ESX, QBCore, and Qbox adapters. Do not claim a framework is supported until its real exports/events are implemented and tested.
4. Use RegisterNetEvent only for network events that must cross the client/server boundary; keep local events local. Avoid trusting client event arguments.
5. Define NUI callbacks and message contracts, respond to every callback, restore focus on close/resource stop, and handle resource restart.
6. Keep manifest paths exact; use shared scripts sparingly and document dependencies, convars, permissions, and install order. Run `validate_game_project` after edits to check game target, script references, NUI page, and declared file patterns.
7. Test resource start/stop, reconnect, missing dependency, invalid payload, and multiple players on a disposable local test server.

No fabricated exports, dead commands, or placeholder integrations. Report server artifact and framework test limitations.
