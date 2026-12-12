# Wicked AI creative media pipeline

These tools are available to the assistant through the desktop tool registry. They run locally on the user's machine and keep source media unchanged unless a tool explicitly says otherwise.

## Start a reusable project workspace

Use `create_media_project` to create a new project root with `source/`, `frames/`, `ascii/`, `subtitles/`, `assets/`, and `exports/`, plus a `project.json` manifest containing the project name, description, target frame rate, dimensions, folder map, and workflow stages. It refuses to overwrite an existing project folder. Use `register_media_asset` after each stage to track files by relative path, pipeline stage, kind, size, and description; it updates a record by path and refuses files outside the project. Keep original media in `source/` and final deliverables in `exports/`.

## Inspect before processing

Use `inspect_media_file` with a media path to read container, duration, size, video dimensions/frame rate, audio streams, and embedded subtitle streams. Use `media_capabilities` to check local FFmpeg, FFprobe, Blender, ImageMagick, yt-dlp, whisper.cpp, Python, FFmpeg's `subtitles` filter, and the `libx264` encoder.

## Extract reusable video frames

Call `extract_video_frames` with:
- `input`: source video path
- `output_dir`: a new folder (must not already exist)
- `fps`: sampling rate from 0.1 to 10
- `format`: `png` or `jpg`
- optional `width` and `max_frames`

The output folder contains numbered images and `frames.json`. Each frame records its actual presentation timestamp after the sampling filter, captured from FFmpeg `showinfo`; if FFmpeg omits a timestamp, that entry falls back to the nominal sample position and the manifest identifies the fallback.

## Create animated ASCII

Call `video_to_ascii` with an input video and output path:
- Use `.txt` for an editable sequence with numbered `FRAME` markers.
- Use `.html` for a self-contained offline player with play/pause, seeking, speed, and dark/light/green themes.
- Character grid defaults to 100×40; width 20–240, height 8–120.
- Sampling defaults to 6 FPS; supported range 1–15 and up to 600 frames.

Use `frames_to_ascii` to turn the extracted folder directly into an ASCII `.txt` sequence or HTML player without re-reading the source video. Use `ascii_player_export` to convert a previously saved ASCII `.txt` sequence into an HTML player. This preserves an editable text master and separates creation from presentation. Use `ascii_sequence_render` to render the same editable text sequence into an actual `.gif` or `.mp4` when FFmpeg has `drawtext`, the required palette/encoder support, and a monospace font file. The editable text master is preserved.

## Validate, convert, and render subtitles

1. `subtitle_validate` checks SRT/WebVTT structure, timing, missing cue text, ordering, and overlaps.
2. `subtitle_convert` converts between SRT and WebVTT after validation.
3. `subtitle_burn_in` converts external SRT/WebVTT cues to a temporary SRT track and renders them permanently into a new MP4/MKV/MOV using FFmpeg/libass and H.264.

Burn-in supports font family, font size, bottom/center/top placement, vertical margin, and outline thickness. It requires FFmpeg's `subtitles` filter and `libx264`. The original video and subtitle files are preserved. Review the rendered video for synchronization, clipping, line breaks, and font availability.

## Suggested end-to-end workflow

1. `inspect_media_file`
2. `media_capabilities`
3. `extract_video_frames` when still frames are needed for artwork, motion design, or visual inspection
4. `video_to_ascii` to create a text sequence or HTML player
5. `subtitle_validate` and `subtitle_convert` for subtitle cleanup
6. Finish the video edit, then `subtitle_burn_in` if captions should be permanent
7. Review the actual outputs and run visual QA

Do not describe a tool as executed merely because it exists in this repository. Runtime use still depends on the user's local media files and installed codecs/filters.

## Automated rendering checks

CI installs FFmpeg and a monospace font, then renders real two-frame GIF and MP4 outputs from an ASCII sequence and verifies their codecs, dimensions, and frame counts with FFprobe. It also generates a sample video, burns an SRT caption track into a second video, and verifies the resulting H.264 stream. A separate FFmpeg smoke test checks sampled frame timestamps. These checks validate the rendering primitives in the Linux CI environment; they do not replace testing on the target Windows machine with its installed FFmpeg build and fonts.



## Inspect game texture images

Use `inspect_texture_image` for a PNG, JPEG, DDS, BMP, or WebP texture. It reads image headers and reports dimensions plus available bit-depth, channel, and compression/pixel-format metadata. It does not decode pixels, inspect embedded color profiles or mipmap contents, repair images, or guarantee compatibility with a specific Roblox, FiveM, or RedM importer. Unsupported or malformed headers are reported instead of guessed.


## Transform game-mesh UVs

`transform_game_mesh_uvs` creates a new OBJ copy after applying global U/V scale and offset values to every `vt` record. This supports texture tiling, repositioning, and mirroring (negative scales) while preserving shared UV indices and seams. Coordinates are deliberately not clamped to 0..1 because tiled and atlas UVs may be intentional. The tool does not unwrap, repack, relax, or automatically fix UV islands; review the result in Blender or the target game workflow. The source file is never overwritten.

Texture-header inspection also recognizes the WebP VP8 lossy and VP8L lossless bitstream headers, in addition to VP8X extended headers. It checks the declared RIFF length and relevant chunk-header lengths before reading dimensions; it remains a header-only inspection and does not decode or validate pixel payloads.
