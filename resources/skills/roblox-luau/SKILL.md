---
name: roblox-luau
description: Write and review clean, typed Luau modules, controllers, services, networking, data persistence, and Roblox testable code.
---

# Luau Engineering

1. Prefer `--!strict`, explicit exported types, narrow interfaces, and small modules with clear ownership.
2. Use `local` scope, meaningful names, early returns, and predictable cleanup for connections, tasks, and instances.
3. Keep DataStore operations server-only; use protected calls, retry/backoff, versioned schemas, budgets, and safe migration paths.
4. Validate every remote payload, instance reference, numeric range, rate, and player permission on the server.
5. Avoid unbounded loops, per-frame allocations, unnecessary RemoteEvent chatter, and expensive descendant scans.
6. Use CollectionService tags and attributes intentionally; document who creates and removes tagged instances.
7. Add TestEZ or native test harnesses where the project supports them. If Studio is unavailable, state that runtime behavior remains unverified.

Never trust the client for currency, inventory, damage, ownership, cooldowns, or purchases.
