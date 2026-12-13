# xAI Grok integration

Wicked AI includes a dedicated xAI connection profile. It stores the xAI key in the existing encrypted provider credential vault and routes requests to the fixed official API origin, `https://api.x.ai/v1`.

## Current implementation

- Uses xAI's OpenAI-compatible Chat Completions endpoint at `/chat/completions`.
- Default model identifier: `grok-4.7`; model IDs can be changed in Connection settings.
- Reuses the tested OpenAI-compatible streaming, tool-call, abort, and credential-redaction transport.
- The xAI origin is fixed in the adapter; the UI cannot redirect the xAI bearer key to a custom endpoint.
- Image messages are passed through the common compatible request mapper.
- Keys are encrypted by the app's OS-backed credential vault and never sent to the renderer.

## Not yet implemented

The separate xAI Responses API is not yet the active transport. Consequently this profile does not yet expose Responses-specific events or built-in live web/X search tools. Image/video generation, voice/realtime, and file/collection endpoints are also separate capabilities and are not implied by connecting a Grok chat model.


## Responses API foundation (experimental, not active in chat routing)

A separate adapter now exists in `electron/xai-responses.ts` for the official `/responses` endpoint. It maps text and image input, function tools and tool outputs, streams response text and function-call arguments, collects usage, and retains raw response output items. Provider-hosted `web_search` and `x_search` are opt-in at the transport boundary because they can incur additional usage charges.

**This adapter is not yet wired into the live agent.** The agent's stored-message format does not yet persist and replay the complete raw xAI output-item sequence across turns. That persistence is essential: dropping provider reasoning items can degrade or invalidate follow-up context. Until the conversation store and agent loop preserve those items, the existing Chat Completions adapter remains the active xAI path. No search tool is enabled by default, and no live xAI account request is made in tests.

Run the isolated transport tests with `pnpm test:xai-responses`. The tests use mocked HTTP/SSE responses and do not validate live account access, current model availability, or billing.

## Verification

The adapter has mock-transport tests for the official endpoint, bearer authorization, model mapping, response streaming, and invalid model rejection. A real xAI account/key is required for an end-to-end provider test; no live account request is performed by CI.

## References

- [xAI API quickstart](https://docs.grok.com/developers/quickstart)
- [xAI API overview](https://docs.grok.com/overview)
- [Grok API chat and tool calling](https://grok.com/product/api/chat)
