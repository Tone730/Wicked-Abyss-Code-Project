---
name: media-production-pipeline
description: Coordinate video frame extraction, animated ASCII creation and playback, subtitle validation and rendering, asset conversion, and final media quality checks as one reproducible workflow.
---

# Integrated Media Production Pipeline

## Inspect and preserve
1. Identify source video, duration, dimensions, frame rate, audio streams, subtitle tracks, and target export before processing. Check media_capabilities first.
2. Keep original media untouched. Write frames, intermediate subtitle files, ASCII sequences, and final renders to clearly named output folders.
3. Decide whether the deliverable is editable text, image frames, a browser player, or a rendered video; do not silently substitute one format for another.

## Frame extraction and ASCII
1. Use extract_video_frames to create numbered PNG/JPEG frames plus frames.json. The manifest timestamps are nominal sample positions, not guaranteed source presentation timestamps.
2. Use video_to_ascii with .txt for editable frame sequences or .html for a self-contained offline player.
3. Use ascii_player_export to convert a previously created ASCII .txt sequence to an HTML playback page. Check frame count, sample FPS, and character dimensions.
4. Inspect representative first, middle, and last frames for aspect distortion, crushed highlights, lost shadows, flicker, and unreadable character density.
5. If a sequence needs manual correction, preserve the text sequence as source and export the player again.

## Subtitle workflow
1. Validate SRT/WebVTT with subtitle_validate before conversion or rendering. Fix malformed, reversed, empty, or out-of-order cues; review overlaps rather than silently deleting them.
2. Use subtitle_convert for editable SRT/WebVTT interchange.
3. Use subtitle_burn_in only when captions should be permanently visible in the exported video. This requires FFmpeg with libass/subtitles filter and H.264 encoding support.
4. Keep the original video and subtitle file. Review sync, line breaks, safe margins, font rendering, contrast, and clipping in the rendered output.

## Combine and deliver
1. Treat extracted frames as inputs to ASCII conversion, motion design, image-art-direction, or asset-production; do not rerun extraction if a valid frames.json already exists.
2. Apply subtitle rendering to the final edited video, not an intermediate unless that is the requested workflow.
3. Verify output file existence, nonzero/credible size, frame/cue counts, and successful tool exit. Inspect the actual output where a viewer is available.
4. Report which stages were executed, which were only prepared, and which need a local optional backend. Never claim playback, rendering, or visual QA without checking the resulting artifact.
