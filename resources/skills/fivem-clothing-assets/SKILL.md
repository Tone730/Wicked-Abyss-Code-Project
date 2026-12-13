---
name: fivem-clothing-assets
description: Inspect, create, and package authorized FiveM clothing and ped assets with provenance, rigging, texture, and format validation.
---

# FiveM Clothing and Ped Asset Pipeline

Complements Wicked Clothing Studio. It does not imply every proprietary GTA format can currently be edited or compiled.

## Intake
1. Identify supplied files and layout: YDD, YTD, YMT, YFT, YDR, YBN, meta, PNG, DDS, FBX, OBJ, GLTF/GLB, and fxmanifest.lua.
2. Record hashes, origin, author, license, and redistribution permission. Free downloads are not automatically redistributable.
3. Identify target game, freemode target, component/prop slot, drawable/texture variation, LODs, skeleton, and resource path.
4. Preserve originals; work from copies and retain an export manifest.

## Creation and validation
1. For editable source meshes, inspect scale, transforms, normals, topology, UVs, material slots, texture references, and LODs.
2. Confirm target skeleton and bone naming from a legally obtained reference rig. Preserve weights and test deformation.
3. Build texture atlases/colorways with explicit dimensions, mipmap intent, compression, alpha behavior, and material mapping.
4. Validate clipping/deformation across poses, body shapes, first-person views where relevant, and camera distances.
5. Convert to GTA runtime formats only through a verified compatible toolchain. YDD/YTD/YMT compilation is a distinct capability; never rename files or emit fake binaries.
6. Build a resource manifest with exact streaming/data-file conventions and validate every referenced path.
7. Package a clean resource with install notes, dependencies, license notices, and per-file inventory.

Distinguish preview mesh, source texture, compiled game asset, and tested in-game asset. Never claim GTA format export or FiveM compatibility without a real converter and isolated runtime test. Do not redistribute Rockstar files, leaked assets, paid packs, or third-party assets without permission.
