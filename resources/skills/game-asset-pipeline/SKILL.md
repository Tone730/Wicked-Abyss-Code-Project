---
name: game-asset-pipeline
description: Prepare, inspect, optimize, and package 3D models, textures, collisions, LODs, and metadata for Roblox, FiveM, RedM, and other engines.
---

# Game Asset Pipeline

1. Confirm target engine and exact import/export route before choosing formats. Roblox mesh import, generic OBJ/glTF, and GTA V/RedM proprietary assets are different pipelines.
2. Preserve original source files and create a separate working/export directory. Never overwrite source art during optimization. Use `inspect_game_project` to inventory project structure and `validate_game_project` to check Roblox/Rojo or FiveM/RedM manifest references before packaging.
3. Check dimensions, units, origin/pivot, transforms, polygon count, UV channels, texture resolution, material slots, normals, and naming.
4. Prepare collision geometry and LODs according to the target engine's actual expectations.
5. For Roblox, prepare supported mesh/texture imports and verify scale/material appearance in Studio.
6. For FiveM/RedM, use a compatible GTA asset toolchain for YDR/YDD/YTD/YFT and validate the resulting resource in a local test server. OBJ is an interchange source, not a native GTA asset.
7. Package manifest references, texture files, dependencies, licensing/provenance, and installation notes.
8. Re-import and visually inspect every deliverable; distinguish static validation from in-engine verification.
