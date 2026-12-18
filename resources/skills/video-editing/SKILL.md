---
name: video-editing
description: Plan and execute video edits, timelines, transitions, titles, audio sync, color, captions, and reliable exports with FFmpeg or available editors.
---

# Video Editing & Motion Graphics

Use for video editing, reels, intros, promos, motion graphics, clips, subtitles, and conversion/export workflows.

Before using optional local media software, call `media_capabilities` and verify that the required backend is available. A PATH detection is not proof that codecs, models, GPU support, or every feature is usable.

## Workflow

- Extract reusable stills with `extract_video_frames`; it writes numbered PNG/JPEG frames and a `frames.json` manifest.
- For animated ASCII, use `video_to_ascii` with `.html` output for a self-contained offline player or `.txt` for an editable frame sequence. Convert an existing sequence with `ascii_player_export`.
- Validate and render captions with `subtitle_validate`, `subtitle_convert`, and `subtitle_burn_in`; burn-in requires FFmpeg's libass subtitles filter and H.264 encoder.
1. Inspect source media: duration, resolution, frame rate, codec, audio streams, rotation metadata, variable frame rate, and aspect ratio. Preserve originals.
2. Create an edit decision list before processing: source ranges, order, trims, transitions, titles, audio, captions, aspect ratio, target codec, and delivery constraints.
3. Prefer non-destructive edits and project/timeline metadata. Never overwrite source footage; write outputs to a new folder with clear names.
4. Use FFmpeg when suitable. Probe with ffprobe first; use explicit timestamps, frame rates, pixel formats, audio sample rates, and codecs. Avoid needless re-encoding; use stream copy only when cut boundaries and codecs allow it.
5. For transitions and motion graphics, use consistent easing, readable safe areas, intentional timing, and a restrained visual language. Avoid transition spam and effects that obscure the story.
6. Normalize audio sensibly, prevent clipping, check sync, and include captions/subtitles when requested. Preserve original audio unless asked to alter it.
7. Validate exports with ffprobe and inspect representative frames plus the beginning, middle, and end. Listen to audio when possible. Confirm duration, dimensions, frame rate, audio presence, and output file size.
8. If FFmpeg or an editor is missing, check available tools and explain the missing dependency; do not claim an edit completed.

## Delivery
Provide the final render plus the editable project/command or edit decision list when possible. Report any limitations such as unsupported source codec, missing fonts, or unverified playback.
