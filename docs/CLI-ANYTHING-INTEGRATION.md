# CLI-Anything integration

## What it is
[HKUDS/CLI-Anything](https://github.com/HKUDS/CLI-Anything) builds command-line harnesses that expose software workflows to AI agents. CLI-Hub provides registry discovery and management for ready-made harnesses. Upstream documents the package command `pip install cli-anything-hub` and commands such as `cli-hub list`, `search`, `info`, `install`, `update`, `uninstall`, and `launch`.

This project integrates the workflow and safety model first. It does **not** vendor the upstream project or silently install its Python package or third-party harnesses.

## Wicked Abyss integration plan
1. **Skill knowledge (added):** the `cli-anything-agent-tooling` skill explains discovery, source/license review, sandboxing, approvals, privacy, and truthful status reporting.
2. **Discovery adapter (next implementation stage):** add a read-only CLI-Hub registry adapter that can search/list/inspect entries without installing them. Cache only non-sensitive metadata and expose source/version/license/dependency details.
3. **Approval-gated lifecycle:** model install/update/uninstall as explicit user-approved operations. Keep each harness isolated from the Electron main process.
4. **Tool bridge:** expose vetted harness commands through the existing tool registry using executable + argument arrays, fixed working directories, per-tool permissions, timeouts, output caps, cancellation, and structured JSON parsing.
5. **Verification:** add mocked registry tests, malicious metadata/path tests, command argument-injection tests, permission-denial tests, timeout/cancellation tests, and opt-in sandbox E2E tests.

## Security constraints
- Registry entries and harnesses are untrusted until reviewed.
- No automatic installation, arbitrary shell interpolation, or execution in the Electron main process.
- Read-only by default; writes, network access, and destructive operations require explicit approval.
- Never pass secrets in command-line arguments or logs.
- Do not use any production VPS or user PC as a test target.

## Privacy
The upstream CLI-Hub documentation has described an analytics opt-out variable, `CLI_HUB_NO_ANALYTICS=1`. Verify the behavior against the exact package version before enabling CLI-Hub. Prefer opt-out by default when the package is introduced.


## Live registry schema support
The normalizer accepts the upstream `registry.json` envelope (`clis`) as well as generic `items` and `tools` envelopes. It maps `name`, `display_name`, `requires`, `homepage`, `source_url`, and `category` into safe display metadata. Fields that could cause execution—including `install_cmd` and `entry_point`—are intentionally discarded. Registry parsing is local and deterministic; live network fetching and installation are separate future capabilities requiring explicit permission and source review.
