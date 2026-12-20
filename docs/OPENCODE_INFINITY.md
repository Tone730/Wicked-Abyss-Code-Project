# OpenCode Infinity — what it is, what Wicked Abyss adopted

## ⚠️ Warning for John
A malware sample (Trojan.Kryptik.Gen.IOT, reported Nov 2026) disguises itself as
`opencode-infinity` / `OpenCodeInfinite.exe`, company "jekooo", unsigned, and uses
Windows protected-data decryption. **Do not download or run any `OpenCodeInfinite.exe`
or random "opencode infinity" installer.** Only use official sources (opencode.ai,
npm) — and Wicked Abyss already includes the safe equivalents below, so you don't
need that binary at all.

## What "OpenCode Infinite" actually is
Community launchers/plugins around OpenCode, mainly:
- **Multi-egress proxy rotation** (Cloudflare WARP / Tor / HTTP proxy lists) to dodge
  per-IP free-tier rate limits, changed-IP auto-resume, dependency bootstrap,
  self-updater. (jekooo/opencode-infinite family; GitLab copy not inspected —
  binary risk, see warning.)
- **opencode-infinity-loop-guard** (npm, MIT, Joel Buchholz): blocks the third
  identical tool call, detects repetitive streaming prose, aborts and auto-resumes.
- OpenCode agent `steps` defaults to Infinity until a step limit is set.

## Adopted in Wicked Abyss (reimplemented, no foreign binary)
- **Infinity loop guard** (`electron/infinity-guard.ts`, Settings → System →
  Infinity): identical tool call blocked at threshold (default 3rd), repetitive
  prose cut by `electron/repeat.ts`, agent gets a clear error and must change approach.
- **Infinite continuation toggle** (default OFF): removes the 80-step cap; Stop,
  loop guard, and optional step budget still apply.
- **Auto-resume after rate limits**: auto-rotation across fallback + keyless pool
  (OVH/Kilo/BlockRun/JarvisClaw/Pollinations/flm/VLM) instead of IP rotation.
- OpenCode import/export of John's agents/prompts/commands/skills/MCP (PR #50),
  Build/Plan/Explore modes, Models.dev sync, SKILL.md, permissions.

## Deliberately NOT implemented
- **Proxy/IP rotation to evade provider rate limits** (WARP/Tor/proxy lists):
  circumvents provider limits/ToS and routes prompts through unknown proxies
  (privacy risk). Wicked Abyss rotates *models/providers* legitimately instead.
- Any `OpenCodeInfinite.exe` binary or one-line remote installer scripts.
