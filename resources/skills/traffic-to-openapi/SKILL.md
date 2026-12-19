---
name: traffic-to-openapi
description: Turn authorized HAR or mitmproxy captures into a curated OpenAPI 3.0 specification with mitm2openapi, preserving redaction and endpoint review.
---

# Traffic to OpenAPI

Use this when a site or application has no usable API specification but you have a capture from a session you are authorized to inspect. Prefer an official API or SDK when it covers the need.

## Workflow

1. Confirm the user owns the application or is authorized to inspect its traffic. Respect site terms, rate limits, and privacy expectations.
2. Obtain a HAR 1.2 or mitmproxy flow capture through an approved capture workflow. Do not capture unrelated tabs or traffic.
3. Treat the capture as sensitive. It may contain cookies, bearer tokens, CSRF values, personal data, and request bodies. Keep it local, never commit it, never paste it into chat, and do not publish it.
4. Install mitm2openapi only after approval. It is a Rust CLI with prebuilt binaries for Windows, macOS, and Linux; cargo installation is another option.
5. Discover endpoints into a reviewable template:
   ```sh
   mitm2openapi discover -i capture.har -o templates.yaml -p "https://api.example.com"
   ```
6. Review the template manually. Exclude irrelevant paths, telemetry, analytics, authentication/session endpoints, and any operation outside the user's scope. Replace dynamic path values with parameters only when evidence supports it.
7. Generate a specification only after curation:
   ```sh
   mitm2openapi generate -i capture.har -t templates.yaml -o openapi.yaml -p "https://api.example.com"
   ```
8. Redact sensitive examples and inspect the generated YAML for secrets, personal data, incorrect schemas, and unintended write operations before sharing or using it.
9. Validate the spec with an OpenAPI validator, then pass it to the OpenAPI client-generation or MCP-import workflow.

## Boundaries

- This infers a specification from observed traffic; it does not recover the server's original source code or guarantee complete endpoint coverage.
- Never replay captured writes or use a captured token without the user's explicit authorization.
- Never bypass authentication, CAPTCHA, rate limits, certificate pinning, or other access controls.
- Do not execute generated code before reviewing it.
