---
name: game-development
description: Build and improve games and interactive experiences across Godot, Unity, Unreal, web engines, and modding environments.
---

# Game Development

## Workflow
1. Identify the engine, exact version, target platform, input devices, rendering pipeline, and whether the project is 2D, 3D, multiplayer, or modded.
2. Inspect the existing project and scene hierarchy before changing it. Preserve asset GUIDs, scene references, import settings, and user-authored content.
3. Design gameplay as small testable systems: input, movement, camera, interaction, state, UI, save data, audio, and networking.
4. Use engine-native patterns and version-correct APIs. Do not mix incompatible tutorials or invent engine methods.
5. Build a vertical slice with real interactions before expanding content. Include controller and keyboard paths where relevant.
6. Test startup, scene transitions, pause/resume, save/load, resolution changes, and error logs in the target engine when available.

## Quality
- Prefer readable architecture, reusable components, data-driven tuning, and deterministic state transitions.
- Profile before optimizing; identify CPU, GPU, memory, and draw-call bottlenecks with actual measurements.
- For multiplayer, validate authority, replication, reconnects, latency, and server/client trust boundaries.
- Never claim a build or gameplay test succeeded unless the engine actually ran it.
