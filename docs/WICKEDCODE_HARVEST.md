# WickedCode harvest (2026-12-20)

John asked to check his other Wicked AI repo for anything Wicked Abyss was
missing. Source: `Tone730/WickedCode` (bootstrap; read via GitHub API text,
its code was not run). Other Tone730 AI-adjacent repos checked: Wicked730
(already integrated), wicked-studio (browser creative studio — media tools
already covered), copilot-hack (Copilot course — nothing to harvest),
WickedDevelopment (empty).

## Harvested (was missing)
- **Operator command policy** (`electron/operator-policy.ts`, from
  `wicked/operator/command-policy.ts`): risk tiers
  read/write/build/network/destructive/privileged + approval classification.
  Wired into `run_command`: Settings `operatorPolicy` = `off | warn | enforce`
  (default `warn`). Warn/enforce surface destructive/privileged commands for
  approval even under Full access; enforce hard-blocks destructive/credential
  commands. Adapted so normal build/network work still flows with approval.
- **Computer-use safety scopes** (`electron/computer-use.ts`, from
  `wicked/operator/computer-use.ts`): screen-read / accessibility-read /
  input-control / external-actions permission scopes, per-action confirmation
  for external actions (submit/purchase/publish/send/delete/account-change),
  emergency stop. Controller layer above the existing screen tools.
- **ACP runtime client** (`electron/acp-client.ts`, implemented from
  `wicked/runtime` tests — the client itself was never committed there):
  Agent Client Protocol v2 JSON-RPC client (initialize/session/prompt/cancel,
  notifications, NDJSON decoder) + exact-approval stdio launcher (no shell,
  approved command must match exactly). Lets Wicked Abyss drive external ACP
  agents.
- **Hardware profiles** (`electron/hardware-profiles.ts`, from README/
  architecture targets): conservative profiles incl. the 12 GB VRAM / 16 GB
  RAM baseline, model-fit estimation (weights + KV cache + overhead, never
  promises a fit), llama.cpp backend selection (NVIDIA CUDA / AMD Vulkan /
  CPU). `pc.ts tuneFor` now uses profiles (16 GB/32 GB is more conservative
  than before: 32k ctx instead of 64k).
- **Cyberpunk theme** (from `wicked/gui-plugin` palette): new `cyberpunk`
  accent theme in Settings/palette.

## Skipped as duplicate
- Model Hub / provider adapters / GGUF catalog: already in Wicked Abyss
  (216-model catalog, Ollama/llama.cpp providers, VRAM guidance).
- Specialized agents, project memory, autopilot approvals: already present
  (agents, layered memory, autonomous mode with approval gates).
- OpenCode foundation/import: already present (OpenCode import/export,
  Models.dev sync, Build/Plan/Explore).
- gui-plugin model-hub/media-studio CSS: Wicked Abyss has its own panels;
  only the cyberpunk palette was taken.
- Security baseline (secrets, loopback, path containment): already present.
