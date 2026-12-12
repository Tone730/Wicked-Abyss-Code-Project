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
7. Create LODs, collision meshes, and export collections when required. Wicked AI's `generate_game_mesh_lods` can run Blender's Decimate modifier on an OBJ and export each keep-ratio level to a new folder with a manifest; Blender must be installed on PATH. The source OBJ is preserved. Exported levels are separate OBJ files, not native YDR/YDD/FBX or Roblox engine assets. Review silhouette, UV seams, normals, material boundaries, and target import behavior before use.
8. Re-import exported files into a clean scene or target tool and compare scale, axes, materials, normals, and pivots.

Do not claim Blender rendered or exported an asset unless the application actually ran and the output was inspected.


## OBJ UV diagnostics

Use `inspect_game_mesh_uvs` on Wavefront OBJ files before texture painting, material assignment, or Blender LOD generation. It reports per-face-corner UV coverage, faces without any UVs, referenced coordinates outside the 0..1 tile, zero-area UV triangles, and the bounds of referenced UVs. Out-of-range UVs can be intentional for tiling or texture atlases. The tool is diagnostic only: it does not unwrap, repack, or repair UVs, and it does not establish engine compatibility.


## MTL texture-reference checks

`inspect_game_mesh_materials` now checks texture-map files referenced by each MTL library relative to that MTL file. It understands common map options such as `-o`, `-s`, `-t`, and `-mm`, preserves filenames containing spaces, reports missing files, and skips paths outside the workspace. File presence is not image validation: use an image editor or target-engine import check for dimensions, format, color space, and compression requirements.
