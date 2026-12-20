---
name: world-building
description: Plan modular game environments, terrain, interiors, props, lighting, navigation, and performance budgets.
---

# Game World Building

1. Define gameplay purpose, traversal paths, sightlines, landmarks, scale, biome, mood, and target hardware before building.
2. Use blockouts and modular kits; establish grid, pivots, snapping, trim sheets, and reusable material sets.
3. Balance composition with navigation readability, cover, collision, spawn safety, and streaming boundaries.
4. Use lighting and fog to guide the eye without hiding important routes or causing excessive overdraw.
5. Plan occlusion, LODs, instancing, collision simplification, and streaming budgets early.
6. Validate navigation and player scale in-engine; a static render cannot prove playable traversal.
7. Keep source geometry and texture atlases organized so later changes do not require rebuilding the entire environment.
