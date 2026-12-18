---
name: subtitle-captioning
description: Create, synchronize, validate, and style captions and subtitles for video projects using real speech recognition or supplied transcripts.
---

# Subtitle and Caption Production

## Workflow

- Use `inspect_media_file` to check embedded subtitle streams and duration. `subtitle_validate` checks external SRT/WebVTT structure and cue timing.
- `subtitle_convert` converts between editable SRT and WebVTT.
- `subtitle_burn_in` permanently renders captions into a new H.264 video with font size, font family, alignment, margin, and outline controls. Check `media_capabilities` first for FFmpeg libass and libx264 support.
Use `subtitle_validate` to inspect an existing SRT/VTT file and `subtitle_convert` to convert formats after validation. These tools preserve timing and text; they do not transcribe audio.
1. Inspect the media duration, frame rate, audio streams, language, and intended delivery platform before choosing subtitle format.
2. Prefer an existing transcript or a real local speech-to-text backend such as Whisper when available. Check whether the model and runtime are installed before promising transcription.
3. Keep transcription, translation, and editorial cleanup separate. Never invent spoken words or claim a transcript is verified when the audio was not processed.
4. Produce SRT or WebVTT with stable cue IDs, readable line lengths, natural phrase boundaries, and accurate in/out times. Avoid splitting names, numbers, or short phrases awkwardly.
5. For burned-in captions, use FFmpeg subtitle filters only after checking font availability, escaping paths correctly, and preserving an untouched source.
6. Validate monotonic timestamps, nonnegative durations, overlap policy, encoding, and total media duration. Re-open the exported subtitle file and inspect representative cues.

## Quality
- Aim for two lines maximum and readable display duration; adapt to the target platform's style guide.
- Preserve speaker labels and meaningful sound descriptions when requested.
- Deliver the editable subtitle file separately from any rendered video.
- State clearly whether captions are transcript-derived, machine-generated, translated, or manually edited.
