---
name: audio-production
description: Edit dialogue, music, effects, ambience, sound cues, and mixes with clean levels and reliable export checks.
---

# Audio Editing & Sound Design

Before using optional local media software, call `media_capabilities` and verify that the required backend is available. A PATH detection is not proof that codecs, models, GPU support, or every feature is usable.

Use for sound effects, dialogue cleanup, music edits, ambience, podcast/audio work, and video soundtracks.

1. Inspect source sample rate, bit depth, channels, loudness, clipping, duration, and codec. Preserve original recordings.
2. Define the desired delivery format and loudness target for the platform; do not apply arbitrary normalization.
3. Organize dialogue, music, ambience, and effects on separate tracks when possible. Use fades and crossfades to prevent clicks.
4. Clean noise conservatively; avoid artifacts from aggressive denoising, gating, or compression.
5. Check phase and mono compatibility for stereo material. Keep dialogue intelligible and music/effects subordinate when speech is primary.
6. Use FFmpeg or an available DAW only after checking installed capabilities. Never claim a plugin exists without verifying it.
7. Render to a new file, then inspect duration, peak level, loudness, channels, sample rate, and clipping. Listen to the beginning, middle, and end if playback is available.
8. Deliver source/edit settings alongside the final audio where practical.
