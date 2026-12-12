---
name: blender-modeling
description: Create, refine, rig, texture, light, and export professional 3D assets and scenes with Blender and reproducible Python automation.
---

# Blender Modeling

1. Check Blender availability/version with media_capabilities, then inspect the target engine, units, scale, pivot, polygon budget, and export format.
2. Block out primary forms and silhouette before bevels, surface noise, or decorative details.
3. Use clean quad topology where deformation or subdivision requires it; use deliberate triangulation for game export.
4. Apply transforms, set origins, name objects/materials, organize collections, and keep a non-destructive source .blend.
5. Create UVs with consistent texel density, minimal distortion, sensible seams, and packed islands. Check mirrored and overlapping UVs intentionally.
6. Build PBR materials with correct color spaces and restrained roughness/normal detail. Keep texture sizes aligned to target budgets.
7. Create LODs, collision meshes, and export collections when required. Export a preview and inspect the result.
8. Re-import exported files into a clean scene or target tool and compare scale, axes, materials, normals, and pivots.

Do not claim Blender rendered or exported an asset unless the application actually ran and the output was inspected.
