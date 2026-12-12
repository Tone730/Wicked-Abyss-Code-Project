---
name: redm-rdr2-development
description: Develop RedM resources for Red Dead Redemption 2 with rdr3 manifests, Lua scripts, native discovery, prompts, blips, interactions, and world systems.
---

# RedM / RDR2 Resource Development

1. Inspect the RedM server artifact, fxmanifest.lua, rdr3 game declaration, dependencies, and actual native availability before coding.
2. Keep RedM-specific APIs separate from FiveM/GTA V code. Similar names do not guarantee identical native behavior or parameters.
3. Build clear client/server boundaries, validated network events, prompt lifecycles, blip cleanup, entity ownership handling, and resource-stop cleanup.
4. For world interactions, define distance checks, control prompts, cooldowns, localization, and state recovery when a player leaves the area.
5. Verify native hashes/signatures against trustworthy current references or a local native database; do not invent native names.
6. Document game build/artifact requirements and any experimental compatibility warnings in the resource manifest. Run `validate_game_project` and confirm the manifest explicitly targets `rdr3`.
7. Test on a disposable RedM server with at least two clients where networking matters.

Never label a FiveM-only resource as RedM compatible without adapting and testing its manifest, natives, UI, and gameplay assumptions.
