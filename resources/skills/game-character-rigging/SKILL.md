---
name: game-character-rigging
description: Prepare game characters, skeletons, skin weights, animation clips, and engine-specific rig exports.
---

# Character Rigging and Animation

1. Identify the target rig standard, skeleton hierarchy, bone naming, scale, bind pose, animation format, and engine importer before rigging.
2. Establish clean deformation loops at shoulders, elbows, hips, knees, neck, and hands; remove unnecessary bones and avoid ambiguous naming.
3. Normalize weights, inspect influences, test extreme poses, and correct volume loss or twisting before animation.
4. Separate root motion, in-place locomotion, additive actions, and facial animation according to engine needs.
5. Check retargeting compatibility and preserve a clean source rig before export.
6. Validate idle, walk, run, jump, interaction, and transition clips; inspect foot sliding, clipping, and frame-rate consistency.
7. Never claim GTA V/RedM skeleton compatibility from a generic FBX alone; use the correct game-specific rig and conversion pipeline.
