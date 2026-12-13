# API Engineering workflow

Wicked AI's API Engineering capabilities are assembled from complementary open-source tools rather than treating every problem as one kind of conversion.

## Workflow stages

1. **Discover website operations** — API Anything learns reusable operations from a website's own requests and exposes them through MCP/CLI. It is website-focused, not a universal binary-to-API converter.
2. **Generate typed clients from browser traffic** — Reverse API Engineer drives an approved browser workflow, captures network traffic, and generates a typed client in a selected language. Review generated code before running it.
3. **Convert captures into a specification** — mitm2openapi turns curated HAR/mitmproxy captures into OpenAPI 3.0. Keep captures local and redact tokens, cookies, and personal data.
4. **Generate SDKs** — OpenAPI Generator creates clients, server stubs, and docs from a reviewed spec.
5. **Bridge protocols** — mcpo can expose local MCP tools through authenticated loopback REST/OpenAPI. OpenAPI-to-MCP adapters can expose an existing spec as agent tools; select a maintained implementation and whitelist operations.

## Integration status

| Capability | Current status |
|---|---|
| API Anything MCP preset and bundled skill | Added; connector process still requires user-side runtime and explicit MCP test |
| Reverse API Engineer bundled skill and references | Added; CLI/browser/model prerequisites are not installed by Wicked AI |
| Traffic-to-OpenAPI skill (mitm2openapi) | Guidance bundled; converter not installed or runtime-tested |
| OpenAPI client generation skill | Guidance bundled; generator not installed or runtime-tested |
| MCP/OpenAPI bridge skill (mcpo) | Guidance bundled; bridge not installed or running |
| Dedicated native API Engineering UI and import/export pipeline | Not implemented yet |

## Security defaults

- Keep captures, cookies, tokens, and private request bodies out of Git, chat, telemetry, and shared skill catalogs.
- Review every generated client/spec before execution or publication.
- Start with read-only operations. Require explicit approval for any write, destructive, financial, or external side effect.
- Keep local bridges bound to loopback with authentication.
- Do not use production VPS instances for integration tests.
