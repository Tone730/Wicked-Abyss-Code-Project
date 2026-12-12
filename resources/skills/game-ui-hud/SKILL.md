---
name: game-ui-hud
description: Design and implement polished game HUDs, menus, inventories, radial wheels, map overlays, and responsive NUI interfaces.
---

# Game UI and HUD Design

1. Identify platform, resolution targets, safe areas, input method, game style, and framework before designing.
2. Establish visual hierarchy, spacing, typography, icon language, color tokens, and motion rules that match the game world.
3. Build reusable components for HUD, inventory, radial menu, notifications, prompts, settings, and modal states.
4. Support keyboard, mouse, controller, focus navigation, and clear focus restoration. Avoid trapping input when UI closes.
5. For FiveM/RedM NUI, define message/callback schemas and keep authoritative gameplay logic outside the browser UI.
6. For Roblox, use scale/offset constraints, safe areas, UIListLayout/UIGridLayout, and device-aware input.
7. Test at multiple aspect ratios and inspect empty, loading, error, selected, disabled, and high-density states.
8. Avoid generic admin-dashboard visuals; use the game's visual language and real content density.
