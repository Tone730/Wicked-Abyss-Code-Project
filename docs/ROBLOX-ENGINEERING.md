# Roblox Engineering Pack

Wicked AI now has three complementary Roblox skill tracks:
- `roblox-development`: experience architecture and production workflows.
- `roblox-luau`: typed Luau, services, networking, persistence, and testable modules.
- `roblox-studio-engineering`: official documentation hierarchy, Studio automation/MCP safety, security review, and evidence-based verification.

## Reference sources
- [Roblox Creator Docs](https://github.com/Roblox/creator-docs) — guides, tutorials, and read-only Engine API reference source.
- [Roblox Dev Skill](https://github.com/MSayib/roblox-dev-skill) — community-maintained agent skill; use as secondary guidance and verify against official sources.
- [Roblox organization](https://github.com/Roblox) — official repositories including Luau and open-source platform tooling.
- [Creator documentation site](https://create.roblox.com/docs)
- [Luau](https://github.com/luau-lang/luau)

The creator-docs repository's prose is CC BY 4.0 and code samples are MIT-licensed; check each repository's current license before copying content. Wicked AI's skills are original procedural guidance, not a vendored copy of the third-party skill.

## Dedicated Luau audit tool

The read-only `audit_roblox_project` tool scans a bounded set of `.lua` and `.luau` files (up to 80 files, 256 KiB each) for RemoteEvent/RemoteFunction validation gaps, sensitive server-side operations, DataStore calls without nearby `pcall`, dynamic `loadstring`, and outbound HTTP. It never executes scripts or connects to a Roblox place. Findings are heuristic review prompts, not proof of vulnerabilities.

## Studio integration status
These skills do not themselves connect to Roblox Studio. Studio MCP must be explicitly enabled by the user in Studio and exposed through a supported connection. No place is opened, edited, published, or uploaded by adding these skills.

## Security baseline
Server-authoritative state, validated remotes, bounded persistence, package/plugin provenance, and explicit approval for destructive or publishing operations are mandatory. A static scan cannot prove a Roblox experience secure.


## Remote contract analysis — implemented
- `audit_roblox_remote_contracts` scans bounded local Luau files and matches common literal `Instance.new('RemoteEvent'/'RemoteFunction')` declarations with `WaitForChild` / `FindFirstChild` references and remote operation call sites.
- Reports unmatched client/server operations, duplicate literal declarations, conflicting declaration types, and mismatches between RemoteEvent and RemoteFunction APIs.
- Static heuristic only: dynamic names, indirect aliases, module-returned remotes, and full Luau control flow are not resolved. This is a review aid, not a proof of correctness or security. No scripts are executed and no live Roblox place is accessed.


## Remote abuse review

The static Luau audit also flags sensitive remote handlers that appear to accept numeric values without obvious range bounds, and sensitive handlers without recognizable per-player cooldown/rate-limit markers. These are heuristic review prompts, not proof of a vulnerability: the analyzer does not understand complete Luau control flow, helper functions, external validation modules, or framework abstractions. Verify every path server-side, reject NaN and out-of-policy values, derive player identity from the server-provided player argument, and make repeatable actions idempotent where appropriate.
