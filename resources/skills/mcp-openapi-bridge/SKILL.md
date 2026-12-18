---
name: mcp-openapi-bridge
description: Expose local MCP tools as authenticated loopback REST/OpenAPI endpoints with mcpo, or import an OpenAPI specification as MCP tools using a reviewed adapter.
---

# MCP and OpenAPI Bridge

Use this when a tool speaks MCP but another local application only accepts REST/OpenAPI, or when an existing REST API has an OpenAPI specification that should be exposed as agent tools.

## MCP to REST with mcpo

1. Confirm the user wants a local HTTP bridge and identify exactly which MCP server/tools should be exposed.
2. Check for Python 3.11+ and uv/uvx. Ask before installing mcpo or any missing runtime.
3. Keep the listener bound to 127.0.0.1. Do not use 0.0.0.0, a public interface, a tunnel, or a VPS for this local bridge.
4. Generate a strong per-instance API key and store it in a protected environment variable or OS credential store; never put it in command history, source code, logs, chat, or a checked-in config.
5. Store the key in the process environment using a protected launcher. mcpo reads MCPO_API_KEY directly, avoiding a command-line argument that may be visible in process listings. Start with strict authentication:
   ```sh
   uvx mcpo --host 127.0.0.1 --port 8000 --strict-auth -- <mcp-server-command>
   ```
6. Inspect the generated OpenAPI docs locally. Disable or omit any tool that can write, delete, purchase, publish, or otherwise change state unless the user explicitly approves that exact operation.
7. Stop the bridge when it is no longer needed. Do not expose it outside the local machine.

## OpenAPI to MCP

For an existing REST API spec, prefer a maintained adapter that can import OpenAPI 3.0/3.1 or Swagger 2.0 and lets the operator whitelist operations. Keep secrets in the connector, not in model-visible tool descriptions. Start with read-only operations; classify POST/PUT/PATCH/DELETE and any side-effecting GET as writes.

## Boundaries

- A bridge changes how tools are exposed; it does not make an API safe or grant permission to use it.
- Validate auth, CORS, host binding, response redaction, and tool allowlists before use.
- Never expose a local bridge publicly or connect it to production VPS infrastructure as part of this project.
- Do not claim a REST/MCP bridge is active until it has been started and verified by a real local health check.
