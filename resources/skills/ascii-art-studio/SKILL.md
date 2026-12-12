---
name: ascii-art-studio
description: Create high-quality text art, image-to-ASCII conversions, ANSI color compositions, terminal banners, and animated ASCII sequences.
---

# ASCII Art & Text Graphics

Use for text art, image-to-ASCII, ANSI terminal graphics, banners, logos, and ASCII animation.

Before using optional local media software, call `media_capabilities` and verify that the required backend is available. A PATH detection is not proof that codecs, models, GPU support, or every feature is usable.

## Workflow

- Inspect the source with `inspect_media_file`, then use `video_to_ascii` with `.html` output for a ready-to-play offline animation with pause, seek, speed, and theme controls.
- Use `.txt` output when you need editable frames; `ascii_player_export` converts the saved sequence into an HTML player later.
- `extract_video_frames` can create PNG/JPEG stills and a timestamp manifest for frame-by-frame artwork or motion design.
1. Determine output target: plain text, Unicode block art, ANSI 16/256/truecolor, HTML canvas, SVG, GIF, or video overlay. Confirm terminal width and character support when relevant.
2. For image conversion, inspect source dimensions and aspect ratio. Convert to grayscale or luminance, compensate for character cell aspect ratio (typically characters are taller than wide), and map brightness to a carefully ordered ramp such as `@%#*+=-:. `.
3. Preserve silhouette and important edges first. Use adaptive contrast, edge-aware mapping, dithering only when it improves detail, and crop/fit controls rather than stretching.
4. For color art, sample or quantize a palette; group adjacent colors to reduce noisy ANSI escape churn. Keep foreground/background contrast readable.
5. For logos and typography, design at the requested width and test monospace alignment. Use box-drawing and block characters only when target fonts support them.
6. For still images, use `image_to_ascii` when FFmpeg is available. For video-to-ASCII, use `video_to_ascii` when FFmpeg is available. Choose a character grid and sampling FPS appropriate to the clip, cap frame count, and save the resulting editable frame sequence as a .txt file. The tool preserves the source aspect ratio inside the requested grid. For terminal playback or a styled overlay, use the exported frame markers as the timing/index source.
7. For animation, use a stable frame grid, consistent palette, controlled frame timing, and avoid flicker from per-frame re-quantization.
8. Save a preview plus editable source (text/ANSI/JSON or script) when possible. Test in the target terminal/browser and verify wrapping, encoding, and color reset sequences.

## Quality rules
- Never use proportional fonts for aligned art.
- Include a plain-text fallback for ANSI output and reset styles at line ends.
- Do not claim image-to-ASCII was performed if no image-processing path was available; offer a text prompt-based composition instead.
- Optimize for recognizability at the final display size, not detail in a zoomed screenshot.
