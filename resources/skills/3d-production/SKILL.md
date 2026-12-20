---
name: 3d-production
description: Plan and produce 3D models, materials, lighting, camera setups, exports, and game-ready asset validation.
---

# 3D Modeling & Asset Pipeline

Before using optional local media software, call `media_capabilities` and verify that the required backend is available. A PATH detection is not proof that codecs, models, GPU support, or every feature is usable.

Use for Blender workflows, 3D props, scenes, product renders, game assets, and export pipelines.

1. Confirm target engine/application, scale units, polygon budget, topology needs, UV requirements, texture sizes, and export format.
2. Inspect existing project files and installed Blender/3D tools before choosing a workflow.
3. Block out silhouette and proportions first. Prioritize readable form before small details.
4. Use clean topology appropriate to deformation and shading. Apply transforms deliberately and preserve a non-destructive source file.
5. Define material response and lighting consistently. Avoid excessive bevels, noisy roughness, and generic glossy plastic.
6. For game assets, check UVs, texture packing, normal orientation, pivots, collision meshes, LODs, and engine naming conventions.
7. Render previews from the intended camera and inspect silhouette, contact shadows, material separation, and scale.
8. Validate exports by re-importing into a clean scene or target engine when possible. State any unverified engine integration.
