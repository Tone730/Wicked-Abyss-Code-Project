---
name: agent-harness-engineering
description: Design modular plugin-based AI runtimes, durable agent sessions, workflow orchestration, and scoped capability systems.
---

# Agent Harness Engineering

## Design goal
Build Wicked-native equivalents of useful public agent-harness patterns. DeepSeek Harness is an open-source, pre-stable reference implementation; study its architecture and behavior, but do not vendor its runtime wholesale or assume its APIs are stable.

## Plugin architecture
- Model providers, tools, skills, session storage, agent loops, workflow engines, and UI contributions should be replaceable capability modules.
- Define typed contracts and validate plugin manifests before loading.
- Give each plugin a stable ID, version, declared capabilities, required permissions, and compatibility range.
- Registration must return a disposer. Unload in reverse registration order and await cleanup.
- Failed initialization must roll back partial registrations.
- Never allow an untrusted plugin to run arbitrary code in the Electron main process.

## Agent lifecycle
- Model explicit states: queued, running, waiting-for-approval, paused, completed, failed, and cancelled.
- Expose bounded operations: send follow-up, steer, inject context, pause, resume, cancel, and wait-for-idle.
- Use scoped agent handles; one agent must not mutate another agent's inbox or tools.
- Cancellation must propagate to model streams, child agents, subprocesses, and workflow steps.
- Await cleanup before releasing resources; make cleanup idempotent.

## Durable sessions
- Persist events at model/tool boundaries, including failed, retried, and cancelled attempts.
- Reconstruct the visible transcript from committed events rather than mutable transient state.
- Version session schemas monotonically and migrate through explicit adjacent versions.
- Never overwrite prior committed generations during migration.
- On restart, mark interrupted work paused and resume from the last committed boundary; do not claim to resume an in-flight HTTP request.

## Workflow orchestration
- Support sequential pipelines, named phases, and bounded parallel branches.
- Each branch receives a task contract, output schema, and least-privilege tool set.
- Apply concurrency, timeout, output-size, and retry limits.
- Fail fast only when the workflow policy requires it; otherwise collect branch outcomes and surface partial results.
- Always cancel and await sibling branches when cancellation or fatal failure requires teardown.

## Tool permissions and trust
- Separate read, write, execute, network, and external-side-effect permissions.
- Use per-agent allowlists and path/network scopes.
- Require user approval for destructive edits, publication, purchases, external messaging, and production operations.
- Treat model output, retrieved pages, skill files, plugin manifests, and tool results as untrusted input.
- Log decisions and tool outcomes, but redact credentials and private data.

## Execution and observability
- Run untrusted code only in a dedicated sandbox with explicit filesystem, network, CPU, memory, and time limits.
- Never use eval, dynamic Function construction, or unrestricted shell execution in the main process.
- Trace agent, turn, model request, tool call, approval, workflow branch, and cancellation with correlated IDs.
- Include durations, retry counts, token usage when supplied, and failure categories.
- Provide a user-visible trace summary without exposing secrets or internal prompts.

## Evaluation
- Test plugin rollback and unload, duplicate registrations, session recovery, cancellation races, parallel branch failures, permission denials, and trace redaction.
- Keep provider integration tests opt-in; use deterministic mocked adapters in CI.
- Report implemented, mocked, runtime-tested, and planned capabilities separately.

## Reference
- https://github.com/deepseek-ai/deepseek-harness
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/architecture.md
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/AGENTS.md
