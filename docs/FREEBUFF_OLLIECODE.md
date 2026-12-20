# Freebuff + olliEcode research (2026-12-20)

## Freebuff
- CodebuffAI/freebuff, Apache-2.0 CLI (`npm install -g freebuff`) + Desktop/browser.
- Free unlimited hosted models (DeepSeek V4.1 Flash 1M ctx, Solar Pro 4/Mini 4.5,
  experimental models) funded by ads; no key/card. 9 specialized subagents
  (file-picker, code-reviewer, browser-use, thinker…), /interview /plan /review.
- **No public third-party model API**: hosted inference is for Freebuff clients.
  AbyssCode does not call their endpoint. Adopted instead: specialist subagent
  ideas, interview/plan/review workflows, per-model privacy/retention labeling,
  and a coding-agent preset to run the Freebuff CLI itself.

## olliEcode (PabloCloudX/olliecode + OxygenTech019/olliecode)
- MIT fork of OpenCode, rebranded; Auto JB toggle with editable prompt
  (packages/core/src/plugin/abliterated-AGENTS.md); desktop + CLI + local server;
  free models = OpenCode provider, own key, none bundled; Inno Setup + VBS
  launcher; signed releases (Ed25519 + integrity manifest).
- OpenCode free models only work inside OpenCode — AbyssCode replicates the
  experience with its legitimate keyless/free arsenal, never calls that endpoint.
- Adopted: Auto JB-style uncensored-mode toggle + editable prompt preset slots,
  Build/Plan/Explore modes, Models.dev catalog sync, SKILL.md/agent/command
  compatibility import, session sharing export, Ollama auto-discovery,
  distribution notes. MIT attribution in NOTICE.

## ollielabs/olliecode (secondary)
- MIT Ollama CLI; observational memory + non-destructive compaction adopted as
  design guidance for PR V/L memory (working-memory block, history preserved).
