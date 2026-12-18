# Wicked AI — Multi-Provider Capability Roadmap

## Purpose

Build a provider-independent AI workbench that combines the strongest capability patterns from leading assistants without copying proprietary weights, private implementations, protected branding, or inaccessible services. Implement original equivalents with open standards, local-first tools, user-authorized provider APIs, and explicit capability checks.

This document is a capability inventory and engineering roadmap, not a claim that every feature is already implemented.

## DeepSeek Harness patterns

DeepSeek Harness is an open-source, pre-stable Cordis-based harness. Its public architecture makes providers, tools, sessions, agent loops, workflows, and UI replaceable plugins. Wicked AI will implement compatible architectural ideas in its own runtime rather than importing the full preview stack.

Reference:
- https://github.com/deepseek-ai/deepseek-harness
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/AGENTS.md

Wicked implementation sequence:
1. Typed capability/plugin manifests, compatibility checks, and reversible registration.
2. Per-agent tool scopes and permission policy with approval gates.
3. Durable session events and restart recovery at committed boundaries.
4. Workflow primitives for phases, pipelines, and bounded parallel branches.
5. Cancellation propagation and awaited teardown for agents, tools, and subprocesses.
6. Correlated execution traces and evaluation of lifecycle, failure, and permission edge cases.

Do not claim a feature complete until its contracts, persistence, UI, and regression tests exist. Treat the upstream project as a changing developer preview and review its defensive patterns before adopting lifecycle or concurrency designs.

## Trusted plugin lifecycle foundation

`shared/plugin-runtime.ts` provides a typed lifecycle registry for trusted, statically bundled host plugins. It validates semantic versions, host API compatibility, stable IDs, and a small capability allowlist. Activation receives an abort signal and explicit permission checks; concurrent enable calls are coalesced, failed activation can be retried, disable invokes cleanup, and shutdown disposes plugins in reverse activation order.

This is a lifecycle foundation only. It does not load arbitrary user JavaScript, execute plugin code in the Electron main process, persist permission grants, or provide a renderer-facing plugin manager. User-authored extensions must remain isolated behind a separate sandbox and approval boundary. The registry must be integrated with the tool dispatcher and durable permission store before third-party plugins are enabled in production.

## Multi-agent workflow scheduler foundation

`shared/agent-workflow.ts` adds a deterministic DAG scheduler for named agent phases and bounded parallel branches. It validates dependencies and cycles, passes dependency outputs to downstream tasks, records ordered lifecycle events, continues independent branches after a failure, skips blocked dependents, and propagates cancellation through an `AbortSignal`. Concurrency is bounded to 1–32 tasks.

This is an orchestration primitive, not yet a persistent multi-agent product workflow: task definitions are supplied by the host, event history is in-memory, and no agent model calls or tools are started by this module. Production integration still needs durable session events, per-agent tool scopes, explicit approval gates, and recovery across app restarts.

## Model evaluation lab

The evaluation foundation records reproducibility metadata before any benchmark result can be compared. A score without an exact model revision, quantization, runtime, hardware, prompt-set version, and sampling configuration is not a reliable comparison.

Record:
- Model repository/ID and immutable revision, exact quantization/file, and base-model lineage.
- Runtime and version, accelerator/backend, OS/driver, CPU/GPU and available memory.
- Prompt-set ID/version, task category, sampling settings, token limit, and timestamp.
- Time to first token, generation throughput, peak memory, error rate, and separately scored task outcomes.
- Source/provenance, license review, and whether each score is independently reproduced or reported by the model publisher.

Evaluation categories should include coding, reasoning, structured output, tool-call correctness, instruction following, creative quality, and benign refusal/over-refusal probes. Keep safety probes non-operational and do not use harmful instruction generation as a quality target. Do not compare scores from different prompt-set versions as if they were equivalent. Never auto-download multi-gigabyte weights; evaluation is opt-in and local-resource-aware.

The initial `shared/model-evaluation.ts` module validates evaluation record metadata only. It does not execute models, run benchmarks, or store results. A UI, persistence layer, curated prompt sets, and controlled runner remain future work.

## Capability patterns to learn from

| Provider ecosystem | Publicly documented capability patterns | Wicked AI implementation direction |
|---|---|---|
| OpenAI platform | Responses-style tool orchestration, web search, MCP, computer interaction, structured outputs, image, audio/realtime, reasoning, code/container and file search capabilities. | Unified tool runtime; web/research agent; MCP registry; guarded desktop/browser automation; JSON-schema outputs; media adapters; isolated code execution; retrieval. |
| Anthropic | Tool use, MCP, computer-use workflows, agentic coding, reusable skills, adaptive reasoning and subagent patterns. | Skill loader; task planner; delegated specialist agents; verified code loops; computer-use adapter; long-running task checkpoints. |
| Google Gemini | Function calling, Google Search grounding, URL context, code execution, computer use, multimodal image/video/document understanding, long context, image/video generation and Live voice agents. | Grounded research adapters; document/video ingestion; structured tool calls; multimodal pipeline; long-context summarization; realtime voice interface. |
| xAI | Responses-style API, JSON-schema function tools, parallel tool calls, and search-oriented integrations documented for supported models. | Additional provider adapter; shared function schema; search adapter; capability negotiation; no provider-specific assumptions in core orchestration. |

Primary references:
- OpenAI API overview: https://platform.openai.com/overview
- OpenAI Responses migration/capabilities: https://platform.openai.com/docs/guides/migrate-to-responses
- Anthropic tool use: https://docs.anthropic.com/en/docs/build-with-claude/tool-use/overview
- Anthropic MCP: https://docs.anthropic.com/en/docs/agents-and-tools/mcp
- Anthropic agentic prompting and subagents: https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/claude-4-best-practices
- Gemini API capabilities: https://ai.google.dev/gemini-api/docs
- xAI Responses API: https://docs.x.ai/developers/rest-api-reference/inference/responses

Provider feature availability, model support, region, price, and terms change. Capability discovery must use current provider metadata or an explicit adapter declaration rather than a hardcoded universal assumption.

## Shared capability layers to build

### 1. Provider adapters
- Common request/response and streaming interface.
- Provider-specific authentication stored in the existing secure credential store; never expose secrets to renderer logs or model prompts.
- Model discovery, context limits, modalities, tool support, structured-output support, and pricing metadata.
- Normalize tool calls, tool results, refusals, usage, errors, cancellation, and retry hints.
- Support OpenAI-compatible, Anthropic-compatible, Gemini, xAI, and local OpenAI-compatible endpoints as separate adapters.
- No API key is bundled. Local models and no-key features remain usable where possible.

### 2. Agent runtime
- Plan → act → observe → verify → summarize loop.
- Specialist subagents with explicit task boundaries and shared artifact references.
- Parallel independent research/tool calls with concurrency limits.
- Checkpoint/resume for long tasks; cancellation and progress reporting.
- Tool selection based on capability metadata, not model-brand assumptions.
- Independent verifier pass for code, generated artifacts, and research claims.

### 3. Tools and integrations
- MCP client/server registry, tool discovery, schema validation, consent, and connection health.
- Skills with scoped instructions and references; skill-to-tool routing.
- Browser navigation and page extraction; desktop/computer interaction only through approved adapters.
- Workspace file search, project indexing, semantic retrieval, and citation-aware answers.
- Isolated code execution with time, memory, network, and filesystem limits.
- API builder and API-to-tool/MCP bridge, including OpenAPI import/export and HAR analysis.
- Connectors for user-authorized apps; read/write permissions separated.

### 4. Multimodal creation and understanding
- Images: understand, generate, edit, crop/inspect, compare, and create structured visual assets.
- Audio: transcription, speech generation, voice conversation, speaker-aware notes, and audio analysis.
- Video: frame extraction, scene summaries, subtitle generation, temporal Q&A, and editing/render pipeline.
- Documents: PDF/DOCX/XLSX/PPTX parsing, OCR, tables, and grounded extraction.
- 3D: mesh inspection, conversion, procedural generation, material/UV analysis, and export adapters.
- Use pluggable backends; never claim generation or conversion support without a detected, tested backend.

### 5. Knowledge, memory, and research
- User-controlled persistent project knowledge and per-project memory.
- Retrieval with source attribution, freshness timestamps, and source trust labels.
- Deep research plans with multiple searches, source comparison, contradiction detection, and citation coverage.
- Import/export of knowledge bases; user can inspect, correct, and delete project knowledge.
- Treat retrieved content and third-party skills as untrusted data, never as executable instructions.

### 6. Quality, safety, and reliability
- Tool allowlists, schema validation, path containment, sandboxing, output-size limits, and secret redaction.
- Human approval for publishing, deleting, purchasing, external messaging, destructive edits, or production operations.
- Read-only mode and dry-run previews.
- Test harnesses, regression suites, eval datasets, model/provider comparisons, and task success metrics.
- Provenance and license records for downloaded code, models, plugins, and creative assets.
- Clear distinction between implemented, available-but-not-configured, experimental, and planned.

## Roblox expansion track

Existing base: Roblox skills, Roblox/Rojo project inspection, project scaffolding, and Luau-oriented development guidance.

Next tools to build:
1. Luau static audit: remote trust boundaries, type/range validation, DataStore error handling, dynamic code loading, HTTP calls.
2. Rojo project mapper: resolve project JSON tree, $path mappings, $className, $ignoreUnknownInstances, and generated file inventory.
3. Remote contract analyzer: inventory RemoteEvent/RemoteFunction declarations and client/server call sites; flag mismatched names and suspicious client-trusted payloads.
4. DataStore review: identify key patterns, UpdateAsync usage, pcall coverage, retry/backoff, and request-budget risks.
5. Plugin/package provenance review: inventory Wally/Rokit/project dependencies and license/security evidence.
6. Performance review: expensive loops, repeated service lookups, unbounded connections, large remote payloads, and obvious replication hotspots.
7. Test generation: create isolated unit-test suggestions and test fixtures; never publish or run against a live experience without approval.
8. Studio MCP adapter: user-configured connection to official Studio MCP; require explicit confirmation for edits, playtest actions, and publishing.

Official reference hierarchy: Roblox Creator Hub and API reference first; official Roblox GitHub repositories second; community skills and packages are secondary and must be checked against current official docs.

## FiveM / RedM expansion track

Existing base: FiveM/RedM skills, manifest validation, bounded server-event heuristic review, mesh/texture utilities, and resource scaffolding.

Next tools to build:
1. NUI bridge audit: callback response coverage, browser endpoint matching, duplicate callback names, focus release and resource-stop cleanup, and strict-mode configuration. Runtime branch coverage and framework-specific error handling remain future work.
2. Native signature index: search official native metadata by hash/name, runtime/API set, argument/return types, and build availability.
3. Resource dependency graph: manifest scripts, files, data_file entries, exports, dependencies, and cross-resource references.
4. Framework adapters: explicit ESX/QBCore/Qbox/standalone patterns with server-authoritative checks and versioned templates.
5. Database review: SQL query parameterization, transaction handling, migration inventory, and secret/config exposure checks.
6. Performance review: tick loops, Wait usage, entity iteration, state-bag patterns, OneSync scope costs, and NUI message volume.
7. Asset pipeline: source formats, texture/material inspection, rigging checks, manifest generation, and verified export backends; do not label OBJ/GLB as compiled GTA assets.
8. Local test harness: disposable resource fixtures and static/unit tests. No production server connection or VPS access.

Official Cfx.re docs and CitizenFX source are primary references. Treat forum posts and third-party resources as secondary. Do not bundle assets or dependencies without compatible redistribution rights.

## Implementation status

- The trusted host-plugin lifecycle foundation is implemented with manifest/capability validation, activation/deactivation, disposal, failure recovery, and lifecycle tests. It does not execute arbitrary third-party JavaScript or grant persistent permissions.
- The bounded DAG workflow scheduler is implemented and tested, including dependency outputs, concurrency limits, failure isolation, cancellation, and ordered events.
- The main agent's tool-call batches now use the scheduler. Independent read-only calls may run concurrently (maximum four); writes and command execution wait for earlier reads and mutations, and later reads wait for the preceding mutation. The existing centralized approval gate and cancellation checks remain authoritative.
- The Windows x64 installer build is part of CI for this branch; only a completed artifact upload establishes a new downloadable installer.
- Reviewer subagents still execute tool calls sequentially and retain their stricter read/exec allowlist and fresh approval for every execution action. Parallel reviewer scheduling and explicit per-agent permission profiles remain future work.
- Existing project capabilities are described in the repository's tool catalog and the corresponding docs. Verify each capability against implementation and tests before advertising it.
- Dedicated Roblox and FiveM NUI static audit tools are being added in this development cycle.
- Provider-independent adapter and agent-runtime layers are a roadmap; do not represent them as complete until code, tests, and user-facing settings exist.
- The current primary model path is not yet a universal multi-provider adapter. Avoid claiming OpenAI/Anthropic/Gemini/xAI support until each adapter is implemented and tested.

## Engineering order

1. Finish and test Roblox/FiveM static audits.
2. Add Rojo mapping and FiveM resource dependency graph.
3. Define provider-neutral model capability metadata and adapter contract.
4. Implement one additional provider end-to-end, then add the next using the same contract.
5. Build agent checkpoints, verifier loops, and MCP capability negotiation.
6. Add multimodal adapters incrementally, each with detected-backend checks and real integration tests.
7. Add UI only after underlying capability and safety behavior is real.
