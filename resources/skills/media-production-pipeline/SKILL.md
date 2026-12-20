---
name: media-production-pipeline
description: Coordinate video inspection, frame extraction, animated ASCII playback/export, subtitle validation and rendering, and creative asset handoffs as one reproducible workflow.
---

# Integrated Media Production Pipeline

## Inspect and preserve
1. Use `inspect_media_file` to identify container, duration, dimensions, frame rate, audio streams, and embedded subtitle streams before editing.
2. Check `media_capabilities` before assuming FFmpeg, FFprobe, libass, H.264, Blender, or other optional backends are installed.
3. Keep source media untouched. Write extracted frames, subtitle intermediates, ASCII sequences, and final renders to separate output paths.
4. Decide whether the deliverable is editable text, still frames, an offline player, or a rendered video; do not silently substitute one format for another.

## Frame extraction and ASCII
1. Use `extract_video_frames` to create numbered PNG/JPEG frames plus `frames.json`. Manifest timestamps are nominal sample positions, not guaranteed source presentation timestamps.
2. Use `frames_to_ascii` to convert that extracted folder into an ASCII sequence or HTML player without decoding the original video again.
3. Use `video_to_ascii` when converting directly from the original video. Choose `.txt` for editable frames or `.html` for a self-contained offline player with play/pause, seeking, speed, and theme controls.
4. Use `ascii_player_export` to turn a previously saved numbered ASCII `.txt` sequence into an HTML playback page.\n5. Use `ascii_sequence_render` to render an actual GIF or MP4 when FFmpeg has `drawtext`, the required palette/encoder support, and a monospace font file. Preserve the editable text master and inspect the render.
5. Inspect representative first, middle, and last frames for aspect distortion, crushed highlights, lost shadows, flicker, and unreadable character density.

## Subtitle workflow
1. Use `subtitle_validate` to check SRT/WebVTT structure and cue timing. Fix malformed, reversed, empty, or out-of-order cues; review overlaps rather than silently deleting them.
2. Use `subtitle_convert` for editable SRT/WebVTT interchange.
3. Use `subtitle_burn_in` only when captions should be permanently visible in the exported video. This requires FFmpeg with the `subtitles`/libass filter and an H.264 encoder.
4. Keep the original video and subtitle file. Review sync, line breaks, safe margins, font rendering, contrast, and clipping in the rendered output.

## Combine and deliver
1. Reuse an existing `frames.json` extraction folder rather than extracting the same source again.
2. Feed extracted frames into ASCII, motion-design, image-art-direction, or asset-production workflows as needed.
3. Apply subtitle rendering to the final edited video, not an intermediate unless that is the requested workflow.
4. Verify output file existence, nonzero/credible size, frame/cue counts, and successful tool exit. Inspect the actual output where a viewer is available.
5. Report which stages were executed, which were only prepared, and which require optional local backends. Never claim playback, rendering, or visual QA without checking the resulting artifact.
