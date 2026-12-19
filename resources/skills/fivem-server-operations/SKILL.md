---
name: fivem-server-operations
description: Plan FiveM FXServer resource manifests, configuration, dependencies, txAdmin operations, deployment readiness, and observability.
---

# FiveM Server Operations

1. Identify FXServer artifact, game build, platform, resource list, framework, database adapter, voice stack, and txAdmin version.
2. Keep server configuration, secrets, and runtime data separate from source. Never commit license keys, DB passwords, RCON passwords, tokens, or private identifiers.
3. Organize resources into dependency groups and explicit start order. Declare dependencies accurately in fxmanifest.lua.
4. Validate presence of sv_licenseKey without reading or displaying its value. Never ask the user to paste it into chat.
5. Document ports, exposure, DB connectivity, backups, log retention, and recovery without opening firewall rules or changing a live server.
6. Verify fxmanifest.lua, fx_version, game, script paths, NUI paths, data files, dependencies, and required convars.
7. Create a staging checklist: backup, isolated test, migration review, smoke tests, rollback point, maintenance window, and post-deploy verification.
8. Treat txAdmin as privileged administration: least-privilege accounts, strong authentication, restricted network access, and careful audit-log handling.
9. Use structured logs with correlation identifiers; redact secrets and unnecessary personal data.
10. Diagnose from logs, artifact version, resource start order, and reproducible steps; do not guess from one stack trace.

Never connect to, deploy to, restart, install on, or modify a production server unless the user explicitly requests that specific action and grants access. For Wicked AI development keep all user VPS instances untouched. Clearly label offline validation versus runtime verification.
