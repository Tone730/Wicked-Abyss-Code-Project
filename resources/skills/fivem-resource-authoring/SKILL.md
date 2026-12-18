---
name: fivem-resource-authoring
description: Create complete maintainable FiveM and RedM resources with fxmanifest, Lua, JavaScript, C#, exports, commands, configuration, and framework adapters.
---

# FiveM Resource Authoring

## Before implementation
- Inspect existing conventions, target gta5/rdr3, fx_version, runtime versions, dependencies, and artifact expectations. For an existing resource/server tree, run `detect_fivem_framework` first and review its evidence paths before selecting adapters. Treat confidence as a heuristic, not proof.
- Choose the smallest appropriate runtime: Lua, JS, or C#. Do not mix runtimes without reason.
- Keep standalone domain logic separate from optional ESX, QBCore, Qbox, and custom-framework adapters.

## Resource layout
Use clear boundaries: fxmanifest.lua; shared constants/config/schema; client input/rendering/NUI; server authority/validation/persistence; html NUI; locales; README installation/configuration/dependencies/events/exports/permissions/tests.

## Requirements
1. Implement real behavior, not fake exports or TODO-only callbacks.
2. Use namespaced events and document payload schemas.
3. Keep network events minimal; local events should remain local.
4. Validate all client-originated requests server-side with authoritative values.
5. Make commands permission-aware and validate arguments.
6. Make cleanup idempotent on resource stop and player disconnect.
7. Include safe configuration defaults and no secrets.
8. Test pure business logic and run the available project validator.
9. Test install/start/stop, missing dependencies, reconnect, and invalid event data on an isolated local server.

Framework compatibility must be implemented as real modules with explicit detection and tested exports/events. `detect_fivem_framework` recognizes common Qbox, QBCore, ESX, ox_core, VORP, and RSG markers from local source/manifests; mixed frameworks, renamed exports, and wrappers require manual confirmation. If a framework is absent, remain in documented standalone mode or fail clearly. Never label an unimplemented adapter supported.
