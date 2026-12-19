---
name: fivem-resource-security
description: Audit FiveM and RedM resources for event abuse, client trust, permissions, injection, data exposure, performance, and reliability.
---

# FiveM Resource Security and Reliability

Treat every client as untrusted. Clients can invoke network events with arbitrary arguments, repeat requests, alter local UI, and disconnect mid-operation. NUI payloads are also untrusted.

## Audit workflow
1. Inventory fxmanifest.lua, client/server/shared scripts, NUI assets, dependencies, exports, commands, convars, and persistence adapters.
2. Enumerate RegisterNetEvent, AddEventHandler, exports, commands, NUI callbacks, and server callbacks. Record caller, payload schema, authority, validation, rate limit, and side effects.
3. Flag client-authoritative money, inventory, job, permission, vehicle ownership, reward, teleport, and persistence decisions.
4. Check type/range validation, entity/player existence, distance, ownership, job/role, cooldowns, replay protection, and idempotency.
5. Inspect SQL for parameterized queries, least-privilege credentials, transaction boundaries, and safe errors. Never print credentials or connection strings.
6. Inspect NUI for unsafe HTML insertion, unvalidated callback payloads, exposed secrets, and missing callback responses.
7. Check startup ordering, dependency absence, reconnect, player drop, resource restart, and cleanup.
8. Review loops, waits, entity enumeration, event frequency, and payload sizes for performance issues.
9. Report severity, evidence path/line, preconditions, impact, remediation, and confirmed-versus-hypothesis status.
10. Re-test with static/unit checks and a disposable local server. Never test against public servers or production VPS.

Keep secrets and privileged logic out of clients/NUI. Do not trust client-provided prices, counts, ranks, permissions, coordinates, or ownership. Do not add exploit payloads, anti-cheat bypasses, stealth, or destructive tests.
