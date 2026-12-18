---
name: procedural-modeling
description: Generate repeatable parametric 3D meshes, modular kits, props, terrain pieces, and variations for game engines.
---

# Procedural 3D Modeling

1. Define dimensions, units, topology, symmetry, polygon budget, UV strategy, and output format as explicit parameters.
2. Build deterministic geometry from parameters; seed randomness and expose it when variation is required.
3. Generate clean vertices, faces, normals, material slots, pivots, and collision geometry. Avoid degenerate triangles and non-manifold edges.
4. Create useful parameter presets for low, medium, and high detail rather than a single arbitrary density.
5. Export editable source formats such as OBJ/glTF and preserve the generation parameters alongside outputs.
6. Validate vertex/face indices, bounds, face winding, normals, UVs, and target-engine scale before delivery.
7. Provide a preview render or viewport screenshot only when a real renderer is available and used.

A primitive OBJ generator is a starter mesh tool, not a substitute for a finished sculpt, retopology, rig, or native game asset.
