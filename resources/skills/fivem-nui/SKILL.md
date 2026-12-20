---
name: fivem-nui
description: Build robust FiveM NUI interfaces with Lua client/server integration, HTML/CSS/JS frontend, callbacks, responsive HUDs, and resource packaging.
---

# FiveM NUI Development

Use for FiveM resources, NUI, HUDs, menus, inventory screens, character creators, and in-game interfaces.

## Workflow
1. Inspect the resource tree, fxmanifest.lua, Lua runtime patterns, framework dependencies (standalone/ESX/QBCore/Qbox), existing exports, and event naming before editing.
2. Keep responsibilities clear: Lua handles game state and authoritative actions; NUI handles presentation and local interaction. Validate all client/server inputs and never trust UI payloads.
3. Define NUI message contracts explicitly. Use RegisterNUICallback for UI-to-client requests, SendNUIMessage for client-to-UI updates, and SetNuiFocus only when needed. Always return callback responses.
4. Implement lifecycle correctly: focus acquire/release, Escape close, resource stop cleanup, visibility reset, and loading/error states. Avoid focus traps and stuck cursor.
5. Use a responsive layout that fits common 16:9 and ultrawide resolutions, safe areas, and configurable scale. Test at 1280x720, 1920x1080, and 2560x1440 when possible.
6. Keep animations purposeful and performant. Avoid continuous expensive DOM work, unnecessary blur/filter effects, giant box shadows, and excessive polling.
7. Ensure manifest paths, files, dependencies, and assets are correct. Include README setup/configuration and clear framework compatibility.
8. Run static checks and available Lua/JS tests. If FiveM runtime is unavailable, state that in-game behavior remains unverified.

## Wicked AI static audit
- Run audit_fivem_nui for local resource projects to check callback replies, browser bridge endpoint matching, and strict-mode configuration.
- Run validate_game_project to check fxmanifest declarations, referenced paths, and existing server-event review.
- Findings are heuristics. Follow each callback and event through the full resource and framework authorization path before deciding it is vulnerable.

## Quality rules
- No fake framework support, placeholder callbacks, dead buttons, or invented exports.
- Use stable message names and document payload shapes.
- Keep server secrets and privileged logic out of NUI JavaScript.
- Make the interface look like a designed game product, not a generic web admin template.
