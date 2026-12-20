---
name: asset-production
description: Create consistent icon sets, logos, overlays, textures, sprites, thumbnails, and export packages for product and game projects.
---

# Graphic Asset & Texture Production

Use for icon systems, logos, overlays, textures, spritesheets, UI assets, and brand packages.

## Workflow
1. Record the asset inventory: names, dimensions, formats, transparency, color space, scale variants, and destination paths.
2. Establish a visual system: silhouette language, stroke weight, corner logic, palette, lighting direction, and texture density.
3. Prefer vector source (SVG) for icons/logos and raster output (PNG/WebP) for texture-rich imagery. Keep alpha transparency when needed.
4. For sprite sheets, define exact cell dimensions, origin, padding, naming, and animation timing. Ensure every frame shares the same canvas and alignment.
5. For textures, consider seamless tiling, mipmap behavior, normal/roughness maps when relevant, and target engine constraints.
6. Export required sizes and formats, validate transparency and dimensions, and provide a contact sheet or manifest when useful.
7. Keep editable sources and avoid replacing original assets without explicit approval.

## Quality rules
- Do not mix icon families or stroke weights arbitrarily.
- Avoid fake transparency checkerboards baked into images.
- Ensure logos remain legible at small sizes and monochrome use.
- Verify assets in the actual UI/game context, not only in an image viewer.
