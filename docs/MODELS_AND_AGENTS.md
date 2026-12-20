# Models and agents

## Providers

AbyssCode now speaks two model wires: Anthropic Messages (DeepSeek, Anthropic,
the built-in local model) and OpenAI Chat Completions (everyone else), with
streaming, tool calls, images and usage translated both ways. Pick any model
in the model picker; paste each provider's key in Settings -> Connection ->
More model providers. Keys are stored encrypted (DPAPI on Windows), one per
provider, and can also come from environment variables
(`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`,
`XAI_API_KEY`, `GROQ_API_KEY`, `TOGETHER_API_KEY`, `FIREWORKS_API_KEY`,
`MISTRAL_API_KEY`, `MOONSHOT_API_KEY`, `CEREBRAS_API_KEY`, `SAMBANOVA_API_KEY`,
`NVIDIA_API_KEY`, `DEEPINFRA_TOKEN`, `HYPERBOLIC_API_KEY`, `NOVITA_API_KEY`,
`PERPLEXITY_API_KEY`, `COHERE_API_KEY`, `CLOUDFLARE_API_TOKEN`, `HF_TOKEN`,
`GITHUB_TOKEN`).

Cloud providers: OpenAI, Anthropic, OpenRouter, Google Gemini, xAI Grok, Groq,
Together AI, Fireworks AI, Mistral, Moonshot Kimi, Cerebras, SambaNova,
NVIDIA NIM, DeepInfra, Hyperbolic, Novita AI, Perplexity (Sonar, searches the
web), Cohere, Cloudflare Workers AI, Hugging Face, GitHub Models, plus the
original DeepSeek. Cloudflare also needs the account id (Settings ->
Connection, or `CLOUDFLARE_ACCOUNT_ID`); GitHub Models takes a GitHub token.

### Image generation

The `image_generate` tool draws from a prompt and saves into the workspace
(`abyss-images/` by default), returning the image to the chat. Engines:
Pollinations (keyless cloud, rate-limited), AUTOMATIC1111/Forge
(`http://127.0.0.1:7860`, start it with `--api`) and ComfyUI
(`http://127.0.0.1:8188`, needs a checkpoint in `models/checkpoints`).
`engine: "auto"` prefers a running local engine and falls back to
Pollinations. Toggle and local URLs live in Settings -> Connection.

### Keyless models (no API key)

Local servers, all keyless: Ollama (`localhost:11434`), LM Studio (`:1234`),
vLLM (`:8000`), llama.cpp server (`127.0.0.1:8080`), LocalAI (`:8080`),
Jan (`:1337`), KoboldCpp (`:5001`). Start the server, load/pull a model, pick
it in AbyssCode. Pollinations is included as a keyless, rate-limited cloud
option. The built-in AbyssCode 30B Albitrated local model stays keyless too.

### Uncensored and abliterated models

The picker includes uncensored/abliterated entries for Ollama (Dolphin 3,
Dolphin Llama 3/Mistral/Mixtral, Nous Hermes 2, Hermes 3, WizardLM
Uncensored, Llama 2 Uncensored, Qwen3/Llama 3.1/Gemma 3 Abliterated). Pull one
first, e.g. `ollama pull dolphin3`, or download any abliterated GGUF from
Hugging Face and load it in LM Studio, KoboldCpp, llama.cpp, or the AbyssCode
local models folder (`%LOCALAPPDATA%\AbyssCode\local\models`). Model ids are
`provider/model`, so any other model a provider serves works by adding it to
`electron/providers.ts` or selecting a close entry and editing settings.

## Agents

Specialist agent presets ship as built-in plugins, **off by default** so they
never stack. Enable one at a time in Settings -> Plugins:

Planner, Debugger, Security Auditor, Test Engineer, Refactorer,
Documentation Writer, Researcher, Performance Engineer.

Extra review subagents (also off by default; the Verifier already reviews
every change): Security Reviewer, Test Reviewer. Each enabled subagent adds
one review round after a turn that changed files.

Live discovery: models actually served by running keyless servers (and by
providers with a stored key) join the picker automatically. A custom
OpenAI-compatible endpoint URL and a fallback model (retried once when the
selected model is unreachable or rate-limited) can be set in
Settings -> Connection. The model picker has search.

More specialist agents: Frontend Engineer, DevOps Engineer, Data Engineer,
Game Developer, Mobile Engineer, API Designer.

## Tools: desktop, GitHub, build, screen

Desktop Commander-style: file_move/copy/delete, dir_create, file_zip,
process_list/kill, clipboard, open_app, system_info. Git: status/diff/log/
add/commit/push/pull/branch/clone. GitHub (via `gh` CLI): repo view, PR
create/list, issue create, release create. build_project detects the stack
(Node/TypeScript, Rust, Go, Python, Java, C/C++, .NET) and builds, tests or
packages (exe/installer). Screen control: screen_screenshot (returns an image
the model sees), screen_click, screen_type, screen_key — all gated by the
normal approval modes.

More uncensored APIs: Venice AI (Venice Uncensored, DeepSeek V4.1 Flash
Uncensored, Obliteratus Kimi K3.1 Pro, Gemma 4 Uncensored, GLM Heretic,
Abliterated Large Flash), Abliteration.ai (Abliterated Model/Large Flash/
Large v2), Featherless (Dolphin, Hermes). Keys in Settings -> Connection.

Files of every type: image_view (see images from disk), document_read
(PDF/Word/PowerPoint/Excel/CSV/JSON/XML/HTML), create_file (any text type
plus real .xlsx and .pdf), download_file, file_info (SHA-256), file_diff.
Paths accept downloads:/desktop:/documents:/pictures:/music:/videos:/home:
prefixes. Developer tools: scaffold_project (node/typescript/python/rust/
go/csharp/electron/react-vite), install_deps, dev_check (lint/format/tests),
http_request, port_check.

Game development: blender_script/blender_scene (Blender headless bpy, .blend
+ render), roblox_project (Rojo + Luau) and roblox_place (.rbxmx Studio
opens directly), fivem_resource (standalone/ESX/QBCore + NUI), game_engine
(Unity/Godot/Unreal detect + headless build). Binary/modding: binary_info,
strings_extract, hex_patch (with .bak). Expanded passive OSINT: osint_dns,
osint_whois (RDAP), osint_certs (crt.sh), osint_ip, osint_username. Agents:
Roblox Developer, FiveM Developer, Blender Artist, OSINT Analyst.

Connect anything: mcp_presets/mcp_install_preset (filesystem, memory,
sequential-thinking, fetch, git, sqlite, playwright, github, postgres,
brave-search, desktop-commander, blender, unity, everything) plus mcp_add
for any other MCP server by command or URL. AbyssCode is also an MCP server
itself: `node scripts/mcp-server.mjs [workspace]` for Claude Desktop,
Cursor, VS Code, etc. CLI: cli_check (30 dev CLIs), cli_install
(winget/npm/pip/cargo/go/scoop), cli_run. API: api_connect (encrypted key),
api_call, openapi_list, webhook_send, env_info.

Anything trio (repos Rafael supplied): API Anything
(github.com/goodnight000/api-anything) as MCP preset + api_anything_list/
call tools; CLI-Anything (github.com/HKUDS/CLI-Anything) via cli_hub
(list/search/install/run agent-native CLIs for 60+ apps); MCP-Anything
(github.com/cuongtranba/mcp-anything) as MCP preset + mcp_anything tool
(doctor/build/serve-info).
Also MCP-Anything generator (github.com/gabrielekarra/mcp-anything) via
mcp_generate: spec/code/brief -> MCP server, plus grading any MCP server.
Similar agent tools: MCP presets for Firecrawl, Browserbase/Stagehand, E2B
sandbox, Browser MCP, Hyperbrowser, Apify, Notion, Context7, Exa; CLI
catalog gains aider, crawl4ai, n8n, agent-browser, open-interpreter, bun,
deno, uv/uvx, pnpm, yarn; web_scrape tool (Firecrawl/Crawl4AI/fetch).
More: presets Tavily, Brave Search, Composio, Mem0, Supermemory, Docker MCP;
CLIs goose, opencode, cline, crewai, fastmcp, smithery, composio, mem0,
langgraph; mcp_registry tool searches Smithery + Glama and lists platforms
(Zapier MCP, Pipedream, Arcade), frameworks and coding agents.
Memory + tokens: obsidian_memory (auto-detect vault, search/read/write/append/
daily notes, matching lines only), memory_note (.abyss-memory.jsonl),
token_saver (estimate, outline-only summarize_file, dir_map with token sizes,
dedupe). Presets: obsidian (uvx mcp-obsidian), basic-memory. Prompt caching
is provider-side (Anthropic/OpenAI cache repeated prefixes automatically);
keep system prompt stable and put changing content last.

Context, voice, palette (PR B): typing `@` in the composer lists workspace
files and attaches the picked one; a project rules file (AGENTS.md,
.abyssrules, or .abyss/rules.md — first found, capped at 12k chars) is
auto-loaded into the system prompt. Mic dictation tries the Web Speech API,
then records and transcribes via an OpenAI-compatible Whisper endpoint
(Settings → Connection; local Whisper servers work keyless). Read-aloud
(speechSynthesis) is a toggle, off by default. Ctrl+K command palette
(commands, models, settings, themes); shortcuts Ctrl+N/H/B/,; six accent
themes (Settings → Logos). Settings → Usage shows tokens, estimated cost
(rough public list prices; local/keyless = $0) and a per-model breakdown
from stats.json.

Terminal, git, diff review (PR C): bottom panel (rail button or Ctrl+`) with
three tabs. Terminal is off by default (Settings.terminalEnabled, enable
button in the panel); it spawns a real shell (PowerShell on Windows,
$SHELL/bash elsewhere) over pipes rendered by xterm.js — no native PTY, so
full-screen TUIs (vim, top) will not behave. Git tab: status, per-file diff,
stage/unstage/stage-all, commit, pull --ff-only, push, git init; no
force-push or history rewriting. Changes tab: before every agent write tool
runs, the touched files are snapshotted to <userData>/checkpoints/<chatId>/
(last 50 per chat); each checkpoint shows a line diff and can be accepted
(dismiss) or reverted per file or all at once. Shell-command edits are not
snapshotted.
