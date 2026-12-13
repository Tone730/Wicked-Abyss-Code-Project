# API Engineering workflow

Wicked AI's API Engineering capabilities are assembled from complementary open-source tools rather than treating every problem as one kind of conversion.

## Workflow stages

1. **Discover website operations** — API Anything learns reusable operations from a website's own requests and exposes them through MCP/CLI. It is website-focused, not a universal binary-to-API converter.
2. **Generate typed clients from browser traffic** — Reverse API Engineer drives an approved browser workflow, captures network traffic, and generates a typed client in a selected language. Review generated code before running it.
3. **Convert captures into a specification** — Wicked AI now includes a native offline `har_to_openapi` tool for HAR 1.2 files in the active workspace. It creates a conservative OpenAPI 3.0.3 draft from request metadata, normalizes likely identifiers, and excludes credentials, cookies, request bodies, and response samples. It never replays requests. For mitmproxy captures, the bundled mitm2openapi workflow remains guidance only. Review the draft and complete schemas before use.
4. **Validate specifications** — `validate_openapi_json` checks OpenAPI 3.0/3.1 JSON structure, required path parameters, responses, and unique operation IDs locally. It does not resolve external references or test live servers.\n5. **Generate SDKs** — OpenAPI Generator creates clients, server stubs, and docs from a reviewed spec.
5. **Bridge protocols** — mcpo can expose local MCP tools through authenticated loopback REST/OpenAPI. OpenAPI-to-MCP adapters can expose an existing spec as agent tools; select a maintained implementation and whitelist operations.

## Integration status

| Capability | Current status |
|---|---|
| API Anything MCP preset and bundled skill | Added; connector process still requires user-side runtime and explicit MCP test |
| Reverse API Engineer bundled skill and references | Added; CLI/browser/model prerequisites are not installed by Wicked AI |
| Native HAR-to-OpenAPI tool | Implemented; offline parser tests added; Windows runtime still requires packaged-app verification |\n| Native OpenAPI JSON validator | Implemented; structural checks and offline tests added; does not resolve remote references |
| Traffic-to-OpenAPI skill (mitm2openapi) | Guidance bundled; mitm2openapi itself not installed or runtime-tested |
| OpenAPI client generation skill | Guidance bundled; generator not installed or runtime-tested |
| MCP/OpenAPI bridge skill (mcpo) | Guidance bundled; bridge not installed or running |
| Dedicated native API Engineering UI | Not implemented yet; HAR conversion is available to the agent as a workspace-scoped tool |

## Security defaults

- Keep captures, cookies, tokens, and private request bodies out of Git, chat, telemetry, and shared skill catalogs.
- Review every generated client/spec before execution or publication.
- Start with read-only operations. Require explicit approval for any write, destructive, financial, or external side effect.
- Keep local bridges bound to loopback with authentication.
- Do not use production VPS instances for integration tests.
