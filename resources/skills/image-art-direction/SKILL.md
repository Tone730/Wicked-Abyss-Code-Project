---
name: image-art-direction
description: Plan and produce cohesive image assets, prompts, variations, edits, and export-ready graphics without generic AI-looking results.
---

# Image Creation & Art Direction

Use for image generation, image editing, posters, covers, icons, textures, thumbnails, backgrounds, and visual asset pipelines.

Before using optional local media software, call `media_capabilities` and verify that the required backend is available. A PATH detection is not proof that codecs, models, GPU support, or every feature is usable.

## Before creating
1. Identify the asset's job, audience, platform, exact dimensions/aspect ratio, focal subject, brand, and where text must remain readable.
2. Establish an art direction: visual reference language, composition, lens/lighting, material, palette, typography treatment, texture, and negative space. Avoid vague adjective piles.
3. If the user supplied a reference image, inspect it and preserve only the requested characteristics. Do not silently change subject identity, logo, layout, or text.
4. Use a suitable image-generation or editing provider only if one is actually connected/available. If none exists, create a detailed prompt/brief and/or build the asset with available SVG/CSS/Python tools; never pretend an image was generated.
5. For text-heavy designs, create clean image artwork first and add exact typography as editable vector/text layers afterward. Verify spelling, kerning, contrast, and safe margins.
6. Generate purposeful variations that differ in composition or art direction, not just random color shifts. Select the strongest and refine it.
7. Export in the required format and dimensions. Keep editable source when possible (SVG, layered project, or source prompt/settings).

## Avoiding generic AI visuals
- Avoid default purple/blue gradients, random glowing particles, plastic 3D, over-smoothed faces, fake UI text, meaningless symbols, and clutter unless explicitly requested.
- Use concrete composition, believable materials, coherent lighting, intentional imperfections, restrained palette, and a distinct silhouette.
- Inspect for malformed anatomy, warped objects, garbled text, inconsistent shadows, duplicated details, and edge artifacts.
- Never claim exact text or logo fidelity from a generated image without checking it.
