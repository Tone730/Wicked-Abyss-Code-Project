---
name: xai-grok-provider
description: Integrate and extend xAI Grok API capabilities safely in Wicked AI.
---

# xAI Grok provider engineering

## Current app route

The current connection profile uses the xAI OpenAI-compatible Chat Completions endpoint. The provider adapter is `electron/xai-provider.ts`; it pins requests to `https://api.x.ai/v1` and delegates streaming and function-call transport to the shared compatibility layer. The default model is `grok-4.7`.

## Extension guidance

- Treat the xAI Responses API as a distinct protocol, not as Chat Completions with a renamed URL.
- When adding Responses support, implement its input/output item model and streaming event parser separately, preserving tool-call IDs, partial arguments, usage, finish state, and abort behavior.
- Add native built-in web search and X search only after mapping their results, citations, and tool lifecycle into Wicked AI's source/citation model.
- Keep user-defined function tools separate from provider-hosted tools.
- Image generation, video generation, voice/realtime, transcription, files, and collections are separate endpoints/workflows; do not claim that chat connection enables them.
- Keep API credentials in the encrypted provider vault. Never expose keys to renderer state, logs, URLs, or error messages.
- Add mock transport tests for every new endpoint and event type. Do not require a paid live key in CI.

## Verification boundary

The current Grok adapter is a tested compatibility-profile integration, not a live xAI account test. Never label the Responses API, built-in web/X search, image/video generation, or voice as implemented until separate adapters and tests exist.
