---
name: openapi-client-generation
description: Generate typed API clients and server stubs from reviewed OpenAPI or Swagger specifications using OpenAPI Generator.
---

# OpenAPI Client Generation

Use this when a reviewed OpenAPI/Swagger specification exists and the user needs a typed client, server stub, or API documentation. Do not use this to infer undocumented endpoints; use API discovery or traffic-to-OpenAPI first.

## Workflow

1. Identify the spec version, server URL, auth scheme, operations, and target language/framework. Confirm the user is authorized to use the API.
2. Review the specification and every referenced external file before generation. Treat specs, templates, vendor extensions, and generation options as untrusted input; do not run unreviewed generated code.
3. Check whether OpenAPI Generator is installed. If missing, explain its Java/runtime or container requirements and ask before installing. Prefer a pinned release over an unpinned latest build.
4. Generate into a new, isolated output directory. Example:
   ```sh
   openapi-generator-cli generate -i openapi.yaml -g typescript-fetch -o ./generated/api-client
   ```
   Choose the generator matching the user's actual language and framework; do not assume TypeScript.
5. Inspect generated files, dependencies, license headers, auth handling, URLs, and unsafe code-generation hooks before running or committing them.
6. Compile/type-check the client, then write a small read-only smoke test against a sandbox or mock endpoint. Do not send writes to a production service as a test.
7. Document supported operations, required environment variables, known schema gaps, and how to regenerate the client.

## Boundaries

- Generation quality depends on the specification. Missing auth flows, undocumented pagination, and inaccurate schemas will not be repaired automatically.
- Never embed API keys, cookies, or tokens in generated source. Read secrets from the user's secure environment.
- Do not run generated scripts or install generated dependencies without approval.
- Do not change production systems or use the user's VPS instances for validation.
