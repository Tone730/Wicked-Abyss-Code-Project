# AbyssCode plugins

Plugins are single Lua files that return a table. They run in a sandbox with
no filesystem, network or OS access — a plugin contributes **instructions**,
**slash commands**, **settings**, and optionally a **subagent**. That is the
whole API, on purpose: plugins cannot steal keys or run code on your PC.

## Where they live

- Built-ins: `resources/plugins/*.lua` (shipped with the app)
- Yours: the user plugins folder (Settings → Plugins → Open folder).
  Files there are **hot-reloaded** when you save them.
- Create one in-app: Settings → Plugins → Create plugin (scaffolds a working
  template), or ask the agent to build one ("Build Plugin" chat).

## Manifest

```lua
return {
  id = "my-plugin",              -- lowercase slug, unique (required)
  name = "My Plugin",            -- string, or { en = "...", es = "..." }
  version = "1.0.0",
  author = "You",
  description = "One line.",
  type = "behavior",             -- "behavior" | "subagent"
  default_enabled = true,        -- state before the user ever toggles it
  permissions = { "instructions", "commands" },  -- declared, shown in the UI
  settings = {                   -- optional; rendered in Settings → Plugins
    { key = "style", label = "Answer style", type = "text", default = "short" },
    { key = "level", label = "Level", type = "number", default = "3" },
    { key = "loud",  label = "Loud mode", type = "boolean", default = "false" },
  },
  instructions = [[
    Extra instructions injected while the plugin is enabled.
  ]],
  commands = {
    {
      name = "my-command",       -- becomes /my-command in the composer
      description = "What it does",
      prompt = "The prompt sent when the command runs. $ARGUMENTS is replaced.",
    },
  },
}
```

Every text field accepts a plain string or a per-language table
`{ en = "...", es = "..." }`; the UI and prompts use the app language.

## Subagent plugins

```lua
return {
  id = "my-reviewer",
  name = "My Reviewer",
  type = "subagent",
  default_enabled = false,
  subagent = {
    name = "My Reviewer",
    tools = "read",              -- "read" | "all"
    trigger = "changes",         -- "changes" (after edits) | "always"
    instructions = [[ Review the changes and report real problems only. ]],
  },
}
```

## Lifecycle

1. On startup (and on hot reload) each file is evaluated in the sandbox with
   an instruction-count timeout, then validated. Load errors show in
   Settings → Plugins.
2. Enable/disable is stored per plugin; specialist agents ship off so they
   never stack.
3. Enabled behavior instructions join the system prompt; commands appear in
   the composer slash menu; subagents run after edits (or always).

## Contribution points

| Point | How |
|---|---|
| Instructions | `instructions` (behavior plugins) |
| Slash commands | `commands[]` with `name`/`description`/`prompt` |
| Settings UI | `settings[]` definitions; values stored per plugin |
| Subagent | `type = "subagent"` + `subagent` table |
| Permissions | `permissions[]` declared and displayed (sandbox enforces no IO regardless) |

## Examples

Bundled examples: `pomodoro.lua` (commands + numeric setting),
`markdown-exporter.lua`, `gitmoji.lua`, plus the specialist agent plugins.
