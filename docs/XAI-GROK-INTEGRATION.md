# xAI Grok integration

Wicked AI includes a dedicated xAI connection profile. It stores the xAI key in the existing encrypted provider credential vault and routes requests to the fixed official API origin, `https://api.x.ai/v1`.

## Current implementation

- The active xAI agent transport uses the official Responses API at `/responses` through `electron/xai-responses.ts`.
- Default model identifier: `grok-4.7`; model IDs can be changed in Connection settings.
- Maps text and image input, function tools, and function outputs.
- Streams response text and function-call arguments, and collects usage and provider output items.\n- Extracts provider-supplied URL citation annotations from completed responses and appends a deduplicated, HTTPS-only Sources list to the answer; it never invents citation URLs.
- Persists raw `response.output` items in chat history and replays them in later requests so provider-specific context and tool-call/result ordering are retained.
- The xAI origin is fixed in the adapter; the UI cannot redirect the xAI bearer key to a custom endpoint.
- Keys are encrypted by the app's OS-backed credential vault and never sent to the renderer.

The older OpenAI-compatible xAI Chat Completions adapter remains as legacy code/tests; it is not the active xAI agent route.

## Provider-hosted search tools

The Responses adapter supports xAI-hosted `web_search` and `x_search` tools as explicit transport options. Both are disabled by default. They are exposed as separate opt-in checkboxes in Settings → Connection. Both default to off; enabling either may incur additional xAI usage charges. The app does not silently enable them.

## Separate capabilities

Connecting a Grok chat model does not imply that image/video generation, voice/realtime, or file/collection endpoints are implemented. Those are separate capabilities and require their own integrations.

## Verification

Run the isolated transport tests with `pnpm test:xai-responses`. Tests use mocked HTTP/SSE responses and cover input mapping, images, function tools and outputs, streaming, usage, output-item persistence/replay, HTTPS citation extraction and filtering, endpoint and redirect handling, and credential redaction. CI also type-checks and builds the renderer and Electron bundles and packages the Windows x64 installer.

A real xAI account/key is required for an end-to-end provider test; no live account request is performed by CI. Tests do not validate live account access, current model availability, or billing.

## References

- [xAI API quickstart](https://docs.grok.com/developers/quickstart)
- [xAI API overview](https://docs.grok.com/overview)
- [Grok API chat and tool calling](https://grok.com/product/api/chat)
