import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { appendFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import os from 'node:os'
import { safeStorage } from 'electron'
import { tr } from './i18n'
import { mcpAdd } from './mcp'
import { userPath, writeFileAtomic } from './paths'
import type { Tool, ToolContext, ToolResult } from './tools'

/**
 * Connect anything: MCP preset catalog + one-step install, CLI catalog /
 * detect / install (winget, scoop, npm, pip, cargo, go) / run, generic API
 * connectors (base URL + encrypted key, call any endpoint), OpenAPI import
 * (list + call operations), webhooks.
 */

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new Error(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}
const P = { type: 'string' }

function run(cmd: string, args: string[], cwd: string, ctx?: ToolContext, timeoutMs = 600_000): Promise<ToolResult> {
  return new Promise(resolve => {
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true })
    let out = ''
    const timer = setTimeout(() => child.kill(), timeoutMs)
    child.stdout.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.stderr.on('data', d => { out += d; ctx?.onOutput(String(d)) })
    child.on('error', err => { clearTimeout(timer); resolve({ text: `${cmd}: ${err.message}`, isError: true }) })
    child.on('close', code => {
      clearTimeout(timer)
      const text = out.trim().slice(-24_000) || `(exit ${code})`
      resolve({ text: code === 0 ? text : `${text}\n[exit ${code}]`, isError: code !== 0 })
    })
  })
}

// ── MCP presets ──────────────────────────────────────────────────────────────

interface McpPreset { id: string; label: string; command: string; args: (workspace: string) => string[]; note: string }

const MCP_PRESETS: McpPreset[] = [
  { id: 'filesystem', label: 'Filesystem (official)', command: 'npx', args: w => ['-y', '@modelcontextprotocol/server-filesystem', w], note: 'read/write files in the workspace' },
  { id: 'memory', label: 'Memory (official)', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-memory'], note: 'knowledge graph memory' },
  { id: 'sequential-thinking', label: 'Sequential Thinking', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-sequential-thinking'], note: 'structured reasoning' },
  { id: 'fetch', label: 'Fetch', command: 'uvx', args: () => ['mcp-server-fetch'], note: 'fetch web pages as markdown' },
  { id: 'git', label: 'Git', command: 'uvx', args: () => ['mcp-server-git', '--repository', '.'], note: 'git operations' },
  { id: 'sqlite', label: 'SQLite', command: 'uvx', args: () => ['mcp-server-sqlite', '--db-path', 'abyss.db'], note: 'query a SQLite database' },
  { id: 'playwright', label: 'Playwright browser', command: 'npx', args: () => ['-y', '@playwright/mcp@latest'], note: 'full browser automation' },
  { id: 'github', label: 'GitHub (official)', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-github'], note: 'needs GITHUB_PERSONAL_ACCESS_TOKEN env' },
  { id: 'postgres', label: 'Postgres', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-postgres'], note: 'pass connection string as extra arg' },
  { id: 'brave-search', label: 'Brave Search', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-brave-search'], note: 'needs BRAVE_API_KEY env' },
  { id: 'desktop-commander', label: 'Desktop Commander', command: 'npx', args: () => ['-y', '@wonderwhy-er/desktop-commander'], note: 'terminal + filesystem control' },
  { id: 'blender', label: 'Blender MCP', command: 'uvx', args: () => ['blender-mcp'], note: 'control Blender (needs Blender addon running)' },
  { id: 'unity', label: 'Unity MCP', command: 'uvx', args: () => ['unity-mcp'], note: 'control Unity Editor' },
  { id: 'api-anything', label: 'API Anything (122 websites as APIs)', command: 'npx', args: () => ['-y', 'api-anything', 'mcp'], note: 'github.com/goodnight000/api-anything, MIT' },
  { id: 'mcp-anything', label: 'MCP Anything (any website as MCP server)', command: 'bunx', args: () => ['@cuongtran001/mcp-anything', 'serve'], note: 'github.com/cuongtranba/mcp-anything, needs Bun + agent-browser' },
  { id: 'firecrawl', label: 'Firecrawl (web to markdown/JSON)', command: 'npx', args: () => ['-y', 'firecrawl-mcp'], note: 'needs FIRECRAWL_API_KEY env' },
  { id: 'browserbase', label: 'Browserbase/Stagehand cloud browser', command: 'npx', args: () => ['-y', '@browserbasehq/mcp-server-browserbase'], note: 'needs BROWSERBASE_API_KEY + PROJECT_ID env' },
  { id: 'e2b', label: 'E2B cloud sandbox', command: 'npx', args: () => ['-y', '@e2b/mcp-server'], note: 'needs E2B_API_KEY env' },
  { id: 'browsermcp', label: 'Browser MCP (your Chrome)', command: 'npx', args: () => ['-y', '@browsermcp/mcp'], note: 'drives your real browser via extension' },
  { id: 'hyperbrowser', label: 'Hyperbrowser', command: 'npx', args: () => ['-y', 'hyperbrowser-mcp'], note: 'needs API key argument/env' },
  { id: 'apify', label: 'Apify actors', command: 'npx', args: () => ['-y', '@apify/actors-mcp-server'], note: 'needs APIFY_TOKEN env' },
  { id: 'notion', label: 'Notion', command: 'npx', args: () => ['-y', '@notionhq/notion-mcp-server'], note: 'needs NOTION_TOKEN env' },
  { id: 'context7', label: 'Context7 docs', command: 'npx', args: () => ['-y', '@upstash/context7-mcp'], note: 'live library documentation' },
  { id: 'exa', label: 'Exa search', command: 'npx', args: () => ['-y', 'exa-mcp-server'], note: 'needs EXA_API_KEY env' },
  { id: 'tavily', label: 'Tavily search/extract', command: 'npx', args: () => ['-y', 'tavily-mcp'], note: 'needs TAVILY_API_KEY env' },
  { id: 'brave-search', label: 'Brave Search', command: 'npx', args: () => ['-y', '@brave/brave-search-mcp-server'], note: 'needs BRAVE_API_KEY env' },
  { id: 'composio', label: 'Composio (2000+ apps)', command: 'npx', args: () => ['-y', '@composio/mcp'], note: 'needs COMPOSIO_API_KEY env, managed OAuth' },
  { id: 'mem0', label: 'Mem0 memory', command: 'npx', args: () => ['-y', '@mem0/mcp-server'], note: 'needs MEM0_API_KEY env' },
  { id: 'supermemory', label: 'Supermemory', command: 'npx', args: () => ['-y', 'supermemory-mcp'], note: 'needs SUPERMEMORY_API_KEY env' },
  { id: 'docker-mcp', label: 'Docker MCP Toolkit', command: 'docker', args: () => ['mcp', 'gateway', 'run'], note: 'signed containerized servers via Docker Desktop' },
  { id: 'obsidian', label: 'Obsidian vault', command: 'uvx', args: () => ['mcp-obsidian'], note: 'needs OBSIDIAN_API_KEY env + Local REST API plugin' },
  { id: 'basic-memory', label: 'Basic Memory (markdown memory)', command: 'uvx', args: () => ['basic-memory', 'mcp'], note: 'Obsidian-compatible local memory' },
  { id: 'everything', label: 'Everything (reference)', command: 'npx', args: () => ['-y', '@modelcontextprotocol/server-everything'], note: 'reference/test server' },
]

export const mcpPresets: Tool = {
  schema: schema('mcp_presets', 'Catalog of known MCP servers that can be installed in one step with mcp_install_preset. Any other MCP server works via mcp_add (command or URL).', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    return { text: MCP_PRESETS.map(p => `- ${p.id}: ${p.label} — ${p.note} (${p.command})`).join('\n') }
  },
}

export const mcpInstallPreset: Tool = {
  schema: schema('mcp_install_preset', 'Install an MCP preset by id (see mcp_presets), then mcp_test it.', { id: P }, ['id']),
  kind: 'write',
  paths: () => [],
  async run(i, ctx) {
    const preset = MCP_PRESETS.find(p => p.id === str(i, 'id'))
    if (!preset) return { text: `Unknown preset. Known: ${MCP_PRESETS.map(p => p.id).join(', ')}`, isError: true }
    return mcpAdd.run({ name: preset.id, command: preset.command, args: preset.args(ctx.workspace) }, ctx)
  },
}

// ── CLI anything ─────────────────────────────────────────────────────────────

const CLI_CATALOG: { name: string; check: string[]; winget?: string; npm?: string; pip?: string }[] = [
  { name: 'git', check: ['--version'], winget: 'Git.Git' },
  { name: 'gh', check: ['--version'], winget: 'GitHub.cli' },
  { name: 'node', check: ['--version'], winget: 'OpenJS.NodeJS.LTS' },
  { name: 'python', check: ['--version'], winget: 'Python.Python.3.13' },
  { name: 'dotnet', check: ['--version'], winget: 'Microsoft.DotNet.SDK.9' },
  { name: 'go', check: ['version'], winget: 'GoLang.Go' },
  { name: 'rustc', check: ['--version'], winget: 'Rustlang.Rustup' },
  { name: 'java', check: ['-version'], winget: 'Microsoft.OpenJDK.21' },
  { name: 'docker', check: ['--version'], winget: 'Docker.DockerDesktop' },
  { name: 'ffmpeg', check: ['-version'], winget: 'Gyan.FFmpeg' },
  { name: 'ollama', check: ['--version'], winget: 'Ollama.Ollama' },
  { name: 'blender', check: ['--version'], winget: 'BlenderFoundation.Blender' },
  { name: 'godot', check: ['--version'], winget: 'GodotEngine.GodotEngine' },
  { name: 'rojo', check: ['--version'], winget: 'Rojo.Rojo' },
  { name: 'code', check: ['--version'], winget: 'Microsoft.VisualStudioCode' },
  { name: 'jq', check: ['--version'], winget: 'jqlang.jq' },
  { name: 'curl', check: ['--version'] },
  { name: 'yt-dlp', check: ['--version'], winget: 'yt-dlp.yt-dlp', pip: 'yt-dlp' },
  { name: 'vercel', check: ['--version'], npm: 'vercel' },
  { name: 'wrangler', check: ['--version'], npm: 'wrangler' },
  { name: 'firebase', check: ['--version'], npm: 'firebase-tools' },
  { name: 'supabase', check: ['--version'], winget: 'Supabase.CLI' },
  { name: 'aws', check: ['--version'], winget: 'Amazon.AWSCLI' },
  { name: 'gcloud', check: ['--version'], winget: 'Google.CloudSDK' },
  { name: 'az', check: ['--version'], winget: 'Microsoft.AzureCLI' },
  { name: 'kubectl', check: ['version', '--client'], winget: 'Kubernetes.kubectl' },
  { name: 'terraform', check: ['--version'], winget: 'Hashicorp.Terraform' },
  { name: 'sqlite3', check: ['--version'], winget: 'SQLite.SQLite' },
  { name: 'psql', check: ['--version'], winget: 'PostgreSQL.PostgreSQL' },
  { name: 'redis-cli', check: ['--version'] },
  { name: 'aider', check: ['--version'], pip: 'aider-chat' },
  { name: 'crawl4ai', check: ['--version'], pip: 'crawl4ai' },
  { name: 'n8n', check: ['--version'], npm: 'n8n' },
  { name: 'agent-browser', check: ['--version'], npm: 'agent-browser' },
  { name: 'interpreter', check: ['--version'], pip: 'open-interpreter' },
  { name: 'bun', check: ['--version'], winget: 'Oven-sh.Bun' },
  { name: 'deno', check: ['--version'], winget: 'DenoLand.Deno' },
  { name: 'uv', check: ['--version'], winget: 'astral-sh.uv' },
  { name: 'uvx', check: ['--version'], winget: 'astral-sh.uv' },
  { name: 'pnpm', check: ['--version'], npm: 'pnpm' },
  { name: 'yarn', check: ['--version'], npm: 'yarn' },
  { name: 'goose', check: ['--version'], winget: 'Block.Goose' },
  { name: 'opencode', check: ['--version'], npm: 'opencode-ai' },
  { name: 'cline', check: ['--version'], npm: 'cline' },
  { name: 'crewai', check: ['--version'], pip: 'crewai' },
  { name: 'fastmcp', check: ['--version'], pip: 'fastmcp' },
  { name: 'smithery', check: ['--version'], npm: '@smithery/cli' },
  { name: 'composio', check: ['--version'], pip: 'composio' },
  { name: 'mem0', check: ['--version'], pip: 'mem0ai' },
  { name: 'langgraph', check: ['--version'], pip: 'langgraph' },
]

export const cliCheck: Tool = {
  schema: schema('cli_check', 'Which developer CLIs are installed (git, gh, node, python, dotnet, go, rust, docker, ffmpeg, ollama, blender, godot, rojo, cloud CLIs...) with versions.', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const lines = CLI_CATALOG.map(cli => {
      const r = spawnSync(cli.name, cli.check, { encoding: 'utf8', timeout: 8_000, windowsHide: true })
      const first = `${r.stdout ?? ''}${r.stderr ?? ''}`.split('\n')[0]?.trim()
      return first && r.status === 0 ? `✓ ${cli.name}: ${first}` : `✗ ${cli.name} (install with cli_install)`
    })
    return { text: lines.join('\n') }
  },
}

export const cliInstall: Tool = {
  schema: schema('cli_install', 'Install a CLI by catalog name (winget on Windows, npm/pip where that fits). Any other package: manager winget|npm|pip|cargo|go|scoop with package name.',
    { name: P, manager: { type: 'string', enum: ['winget', 'npm', 'pip', 'cargo', 'go', 'scoop'] }, package: P }, ['name']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const name = str(i, 'name')
    const manager = str(i, 'manager', false)
    const pkg = str(i, 'package', false)
    const catalog = CLI_CATALOG.find(c => c.name === name)
    if (manager && pkg) {
      const commands: Record<string, [string, string[]]> = {
        winget: ['winget', ['install', '--id', pkg, '-e', '--accept-source-agreements', '--accept-package-agreements']],
        npm: ['npm', ['install', '-g', pkg]],
        pip: ['python', ['-m', 'pip', 'install', pkg]],
        cargo: ['cargo', ['install', pkg]],
        go: ['go', ['install', pkg]],
        scoop: ['scoop', ['install', pkg]],
      }
      const [cmd, args] = commands[manager]!
      return run(cmd, args, ctx.workspace, ctx, 900_000)
    }
    if (!catalog) return { text: `Unknown CLI "${name}". Give manager + package, or pick from cli_check.`, isError: true }
    if (catalog.npm) return run('npm', ['install', '-g', catalog.npm], ctx.workspace, ctx, 900_000)
    if (catalog.pip && process.platform !== 'win32') return run('python', ['-m', 'pip', 'install', catalog.pip], ctx.workspace, ctx, 900_000)
    if (catalog.winget && process.platform === 'win32') {
      return run('winget', ['install', '--id', catalog.winget, '-e', '--accept-source-agreements', '--accept-package-agreements'], ctx.workspace, ctx, 900_000)
    }
    return { text: `No automatic installer for ${name} on ${process.platform}; install it manually.`, isError: true }
  },
}

export const cliRun: Tool = {
  schema: schema('cli_run', 'Run any CLI command with arguments (array form, no shell quoting issues).',
    { command: P, args: { type: 'array', items: P } }, ['command']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const args = Array.isArray(i.args) ? i.args.map(String) : []
    return run(str(i, 'command'), args, ctx.workspace, ctx)
  },
}

// ── API anything ─────────────────────────────────────────────────────────────

interface ApiConnector { baseUrl: string; key?: string; header?: string; openapi?: string }

function apisFile(): string { return userPath('apis.json') }

function readApis(): Record<string, ApiConnector> {
  try {
    const parsed = JSON.parse(fs.readFileSync(apisFile(), 'utf8')) as Record<string, ApiConnector>
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function encryptKey(key: string): string {
  if (safeStorage.isEncryptionAvailable()) {
    return `enc:${safeStorage.encryptString(key).toString('base64')}`
  }
  return key
}

function decryptKey(stored?: string): string {
  if (!stored) return ''
  if (stored.startsWith('enc:')) {
    try { return safeStorage.decryptString(Buffer.from(stored.slice(4), 'base64')) } catch { return '' }
  }
  return stored
}

export const apiConnect: Tool = {
  schema: schema('api_connect', 'Connect any REST API: name + base URL + optional API key (stored encrypted) + optional OpenAPI spec URL. Then api_call / openapi_list.',
    { name: P, base_url: P, api_key: P, header: P, openapi_url: P }, ['name', 'base_url']),
  kind: 'write',
  paths: () => [],
  async run(i) {
    const name = str(i, 'name').toLowerCase()
    const apis = readApis()
    apis[name] = {
      baseUrl: str(i, 'base_url').replace(/\/+$/, ''),
      key: str(i, 'api_key', false) ? encryptKey(str(i, 'api_key')) : undefined,
      header: str(i, 'header', false) || 'Authorization',
      openapi: str(i, 'openapi_url', false) || undefined,
    }
    writeFileAtomic(apisFile(), JSON.stringify(apis, null, 2))
    return { text: `API "${name}" connected (${apis[name]!.baseUrl})` }
  },
}

export const apiList: Tool = {
  schema: schema('api_list', 'List connected APIs.', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const apis = readApis()
    const names = Object.keys(apis)
    return { text: names.length ? names.map(n => `- ${n}: ${apis[n]!.baseUrl}${apis[n]!.openapi ? ' (OpenAPI)' : ''}`).join('\n') : 'No APIs connected. Use api_connect.' }
  },
}

export const apiCall: Tool = {
  schema: schema('api_call', 'Call a connected API endpoint: name, method, path (e.g. /v1/users), optional JSON body and query JSON.',
    { name: P, method: P, path: P, body: P, query: P }, ['name', 'path']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const api = readApis()[str(i, 'name').toLowerCase()]
    if (!api) return { text: `API "${str(i, 'name')}" not connected. Use api_connect first.`, isError: true }
    const query = str(i, 'query', false)
      ? `?${new URLSearchParams(JSON.parse(str(i, 'query')) as Record<string, string>).toString()}`
      : ''
    const key = decryptKey(api.key)
    const res = await fetch(`${api.baseUrl}${str(i, 'path')}${query}`, {
      method: str(i, 'method', false) || 'GET',
      headers: {
        'content-type': 'application/json',
        ...(key ? { [api.header ?? 'Authorization']: (api.header ?? 'Authorization') === 'Authorization' && !/^Bearer /i.test(key) ? `Bearer ${key}` : key } : {}),
      },
      body: str(i, 'body', false) || undefined,
      signal: ctx.signal,
    })
    const text = (await res.text()).slice(0, 20_000)
    return { text: `HTTP ${res.status}\n${text}`, isError: res.status >= 400 }
  },
}

export const openapiList: Tool = {
  schema: schema('openapi_list', 'Fetch an OpenAPI/Swagger spec (URL or connected API name) and list its operations.', { url: P, name: P }),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    let url = str(i, 'url', false)
    if (!url && str(i, 'name', false)) url = readApis()[str(i, 'name').toLowerCase()]?.openapi ?? ''
    if (!url) return { text: 'Give url or a connected API name with an OpenAPI spec.', isError: true }
    const res = await fetch(url, { signal: ctx.signal })
    if (!res.ok) return { text: `Spec fetch failed: HTTP ${res.status}`, isError: true }
    const spec = await res.json() as { info?: { title?: string; version?: string }; paths?: Record<string, Record<string, { summary?: string; operationId?: string }>> }
    const lines = [`${spec.info?.title ?? 'API'} ${spec.info?.version ?? ''}`]
    for (const [pathName, methods] of Object.entries(spec.paths ?? {})) {
      for (const [method, op] of Object.entries(methods)) {
        if (['get', 'post', 'put', 'patch', 'delete'].includes(method)) {
          lines.push(`${method.toUpperCase()} ${pathName}${op.summary ? ` — ${op.summary}` : ''}`)
        }
      }
    }
    return { text: lines.slice(0, 300).join('\n') }
  },
}

export const webhookSend: Tool = {
  schema: schema('webhook_send', 'POST JSON to a webhook URL (Discord, Slack, n8n, Zapier, Make...). Discord/Slack content field works as body {"content":"..."} / {"text":"..."}.',
    { url: P, body: P }, ['url', 'body']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const res = await fetch(str(i, 'url'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: str(i, 'body'),
      signal: ctx.signal,
    })
    return { text: `Webhook HTTP ${res.status}`, isError: res.status >= 400 }
  },
}

export const envInfo: Tool = {
  schema: schema('env_info', 'Environment summary: OS, home, shell, PATH entries, and whether common API-key env vars are set (names only, never values).', {}),
  kind: 'read',
  paths: () => [],
  async run() {
    const keyNames = Object.keys(process.env).filter(k => /API_KEY|TOKEN|SECRET/i.test(k)).sort()
    return {
      text: [
        `platform ${process.platform} ${os.release()} ${os.arch()}`,
        `home ${os.homedir()}`,
        `shell ${process.env.SHELL ?? process.env.ComSpec ?? '?'}`,
        `PATH entries: ${(process.env.PATH ?? '').split(pathDelimiter()).length}`,
        `secret env vars set (names only): ${keyNames.join(', ') || 'none'}`,
      ].join('\n'),
    }
  },
}

function pathDelimiter(): string {
  return process.platform === 'win32' ? ';' : ':'
}

const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx'

export const apiAnythingCall: Tool = {
  schema: schema('api_anything_call',
    'Call a website operation via API Anything (github.com/goodnight000/api-anything): 122 sites, 373 read operations as JSON, no browser/API key for most. e.g. site="hacker-news", operation="search", params={"query":"sqlite"}.',
    { site: P, operation: P, params: P, fields: P }, ['site', 'operation']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const args = ['-y', 'api-anything', 'call', str(i, 'site'), str(i, 'operation')]
    if (str(i, 'params', false)) {
      const params = JSON.parse(str(i, 'params')) as Record<string, unknown>
      for (const [key, value] of Object.entries(params)) args.push(`${key}=${String(value)}`)
    }
    if (str(i, 'fields', false)) args.push('--fields', str(i, 'fields'))
    return run(NPX, args, ctx.workspace, ctx, 300_000)
  },
}

export const apiAnythingList: Tool = {
  schema: schema('api_anything_list', 'List API Anything sites/operations (optional site filter).', { site: P }),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const args = ['-y', 'api-anything', 'list', ...(str(i, 'site', false) ? [str(i, 'site')] : [])]
    return run(NPX, args, ctx.workspace, ctx, 300_000)
  },
}

export const cliHub: Tool = {
  schema: schema('cli_hub',
    'CLI-Anything hub (github.com/HKUDS/CLI-Anything): agent-native CLIs for Blender, GIMP, LibreOffice, Godot, OBS, Audacity, Krita, Inkscape, ComfyUI, n8n, Obsidian and 60+ more apps. action: list|search|install|run. Installs cli-anything-hub via pip when needed.',
    { action: { type: 'string', enum: ['list', 'search', 'install', 'run'] }, name: P, args: { type: 'array', items: P } },
    ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const action = str(i, 'action')
    if (action === 'run') {
      const args = Array.isArray(i.args) ? i.args.map(String) : []
      return run(str(i, 'name'), args, ctx.workspace, ctx)
    }
    const hubArgs = action === 'list' ? ['list']
      : action === 'search' ? ['search', str(i, 'name')]
        : ['install', str(i, 'name')]
    const result = await run('cli-hub', hubArgs, ctx.workspace, ctx, 900_000)
    if (result.isError && /ENOENT|not found/i.test(result.text)) {
      const install = await run('python', ['-m', 'pip', 'install', 'cli-anything-hub'], ctx.workspace, ctx, 900_000)
      if (install.isError) return install
      return run('cli-hub', hubArgs, ctx.workspace, ctx, 900_000)
    }
    return result
  },
}

export const mcpAnything: Tool = {
  schema: schema('mcp_anything',
    'MCP-Anything (github.com/cuongtranba/mcp-anything): turn any website into your own MCP server via your logged-in browser. action: doctor|build (url) |serve-info. Needs Bun + agent-browser; automating a site may break its ToS — user responsibility.',
    { action: { type: 'string', enum: ['doctor', 'build', 'serve-info'] }, url: P, goals: P }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const action = str(i, 'action')
    if (action === 'serve-info') {
      return { text: 'Add as MCP server with mcp_install_preset id="mcp-anything" (bunx @cuongtran001/mcp-anything serve), or build a site package first with action="build".' }
    }
    const args = action === 'doctor'
      ? ['@cuongtran001/mcp-anything', 'doctor']
      : ['@cuongtran001/mcp-anything', str(i, 'url'), '--agent', 'none',
        ...(str(i, 'goals', false) ? ['--goals', str(i, 'goals')] : [])]
    return run(process.platform === 'win32' ? 'bunx.exe' : 'bunx', args, ctx.workspace, ctx, 900_000)
  },
}

export const mcpGenerate: Tool = {
  schema: schema('mcp_generate',
    'MCP-Anything generator (github.com/gabrielekarra/mcp-anything): turn an OpenAPI/GraphQL/proto spec URL or file, a code folder, or a brief into a production MCP server; or grade any MCP server. action: generate|grade.',
    { action: { type: 'string', enum: ['generate', 'grade'] }, source: P, name: P }, ['action', 'source']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const args = str(i, 'action') === 'grade'
      ? ['grade', str(i, 'source')]
      : [str(i, 'source'), ...(str(i, 'name', false) ? ['--name', str(i, 'name')] : [])]
    const result = await run('mcp-anything', args, ctx.workspace, ctx, 900_000)
    if (result.isError && /ENOENT|not found/i.test(result.text)) {
      const install = await run('python', ['-m', 'pip', 'install', 'mcp-anything'], ctx.workspace, ctx, 900_000)
      if (install.isError) return install
      return run('mcp-anything', args, ctx.workspace, ctx, 900_000)
    }
    return result
  },
}

export const webScrape: Tool = {
  schema: schema('web_scrape',
    'Scrape a URL to clean markdown: Firecrawl when FIRECRAWL_API_KEY is set, Crawl4AI CLI when installed, else plain fetch + tag strip.',
    { url: P }, ['url']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const url = str(i, 'url')
    if (process.env.FIRECRAWL_API_KEY) {
      const res = await fetch('https://api.firecrawl.dev/v1/scrape', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}` },
        body: JSON.stringify({ url, formats: ['markdown'] }),
        signal: ctx.signal,
      })
      const data = await res.json() as { data?: { markdown?: string } }
      if (data.data?.markdown) return { text: data.data.markdown.slice(0, 28_000) }
    }
    const crawl = await run('crawl4ai', [url], ctx.workspace, ctx, 300_000)
    if (!crawl.isError && crawl.text.length > 200) return { text: crawl.text.slice(0, 28_000) }
    const res = await fetch(url, { signal: ctx.signal })
    const html = await res.text()
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
      .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
    return { text: text.slice(0, 28_000) }
  },
}

export const mcpRegistry: Tool = {
  schema: schema('mcp_registry',
    'Search MCP server registries (Smithery, Glama) for servers to install, or list agent frameworks/tool platforms worth connecting (Composio, Zapier MCP, Pipedream, Arcade, FastMCP, CrewAI, LangGraph, smolagents, Goose, OpenHands, OpenCode, Cline).',
    { query: P }, []),
  kind: 'read',
  paths: () => [],
  async run(i, ctx) {
    const q = str(i, 'query', false)
    if (!q) {
      return { text: [
        'Tool platforms: Composio (2000+ apps, managed OAuth, free tier), Zapier MCP (9000+ apps), Pipedream Connect (3000+ APIs), Arcade (per-user auth).',
        'Registries: Smithery (smithery.ai), Glama (glama.ai/mcp/servers), Docker MCP Catalog (signed containers), official MCP Registry.',
        'Build servers: FastMCP (pip install fastmcp), gabrielekarra/mcp-anything (mcp_generate), cuongtranba/mcp-anything (mcp_anything).',
        'Agent frameworks: CrewAI, LangGraph, smolagents, Microsoft Agent Framework, Pydantic AI, OpenAI Agents SDK.',
        'Coding agents: Goose, OpenCode, Cline, Aider, OpenHands, Open Interpreter, Continue.',
        'Memory: Mem0, Supermemory, Zep. Search: Tavily, Exa, Brave. Sandboxes: E2B, Daytona, Modal. Browsers: Browserbase/Stagehand, Hyperbrowser, agent-browser, Browser MCP.',
        'Pass query to search Smithery + Glama live.',
      ].join('\n') }
    }
    const out: string[] = []
    try {
      const res = await fetch(`https://registry.smithery.ai/servers?q=${encodeURIComponent(q)}&pageSize=10`, { signal: ctx.signal })
      const data = await res.json() as { servers?: { qualifiedName?: string; displayName?: string; description?: string }[] }
      for (const srv of data.servers ?? []) out.push(`Smithery: ${srv.qualifiedName} - ${srv.description ?? ''}`)
    } catch { out.push('Smithery lookup failed') }
    try {
      const res = await fetch(`https://glama.ai/api/mcp/v1/servers?query=${encodeURIComponent(q)}&first=10`, { signal: ctx.signal })
      const data = await res.json() as { servers?: { name?: string; description?: string; url?: string }[] }
      for (const srv of data.servers ?? []) out.push(`Glama: ${srv.name} - ${srv.description ?? ''} ${srv.url ?? ''}`)
    } catch { out.push('Glama lookup failed') }
    return { text: out.join('\n').slice(0, 12_000) || 'no results' }
  },
}

// ---------- Obsidian vault memory + token saving ----------
function resolveAny(ctx: ToolContext, path: string): string {
  const prefixes: Record<string, string> = {
    'downloads:': join(os.homedir(), 'Downloads'),
    'desktop:': join(os.homedir(), 'Desktop'),
    'documents:': join(os.homedir(), 'Documents'),
    'home:': os.homedir(),
  }
  for (const [prefix, base] of Object.entries(prefixes)) {
    if (path.toLowerCase().startsWith(prefix)) return join(base, path.slice(prefix.length))
  }
  return resolve(ctx.workspace, path)
}
async function findVault(ctx: ToolContext): Promise<string | null> {
  if (process.env.OBSIDIAN_VAULT) return process.env.OBSIDIAN_VAULT
  const { homedir } = await import('node:os')
  const candidates = [
    join(homedir(), 'Documents'), join(homedir(), 'OneDrive', 'Documents'), homedir(),
  ]
  for (const base of candidates) {
    try {
      for (const entry of await readdir(base, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const vault = join(base, entry.name)
        try { await stat(join(vault, '.obsidian')); return vault } catch { /* not a vault */ }
      }
    } catch { /* skip */ }
  }
  try { await stat(join(ctx.workspace, '.obsidian')); return ctx.workspace } catch { return null }
}

async function vaultNotes(vault: string, dir = vault, depth = 0): Promise<string[]> {
  if (depth > 6) return []
  const out: string[] = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...await vaultNotes(vault, full, depth + 1))
    else if (entry.name.endsWith('.md')) out.push(relative(vault, full))
  }
  return out
}

export const obsidianMemory: Tool = {
  schema: schema('obsidian_memory',
    'Use the user Obsidian vault as long-term memory. action: status|list|search|read|write|append|daily. Vault auto-detected (.obsidian folder) or OBSIDIAN_VAULT env. Search returns matching lines only (token-light).',
    { action: { type: 'string', enum: ['status', 'list', 'search', 'read', 'write', 'append', 'daily'] },
      query: P, note: P, content: P }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const vault = await findVault(ctx)
    if (!vault) return { text: 'No Obsidian vault found. Set OBSIDIAN_VAULT to the vault folder, or install the obsidian MCP preset (needs Local REST API plugin + OBSIDIAN_API_KEY).', isError: true }
    const action = str(i, 'action')
    if (action === 'status') {
      const notes = await vaultNotes(vault)
      return { text: `Vault: ${vault}\nNotes: ${notes.length}` }
    }
    if (action === 'list') return { text: (await vaultNotes(vault)).slice(0, 400).join('\n') }
    if (action === 'search') {
      const q = str(i, 'query').toLowerCase()
      const hits: string[] = []
      for (const note of await vaultNotes(vault)) {
        const text = await readFile(join(vault, note), 'utf8').catch(() => '')
        for (const line of text.split('\n')) {
          if (line.toLowerCase().includes(q)) hits.push(`${note}: ${line.trim().slice(0, 200)}`)
          if (hits.length >= 60) break
        }
        if (hits.length >= 60) break
      }
      return { text: hits.join('\n') || 'no matches' }
    }
    const note = action === 'daily'
      ? `Daily/${new Date().toISOString().slice(0, 10)}.md`
      : str(i, 'note').replace(/\.md$/, '') + '.md'
    const full = join(vault, note)
    if (action === 'read') return { text: (await readFile(full, 'utf8')).slice(0, 28_000) }
    await mkdir(dirname(full), { recursive: true })
    if (action === 'write') { await writeFile(full, str(i, 'content')); return { text: `wrote ${note}` } }
    const stamp = new Date().toISOString().slice(11, 16)
    await appendFile(full, `\n- ${stamp} ${str(i, 'content')}\n`)
    return { text: `appended to ${note}` }
  },
}

export const tokenSaver: Tool = {
  schema: schema('token_saver',
    'Save tokens: action estimate (count tokens in text/file), summarize_file (headings + first lines + signatures only), dir_map (compact tree with sizes), dedupe_context (strip repeated lines). Use before reading big files.',
    { action: { type: 'string', enum: ['estimate', 'summarize_file', 'dir_map', 'dedupe_context'] },
      text: P, path: P }, ['action']),
  kind: 'read',
  paths: (i, ws) => str(i, 'path', false) ? [resolve(ws, str(i, 'path'))] : [],
  async run(i, ctx) {
    const action = str(i, 'action')
    if (action === 'estimate') {
      const text = str(i, 'path', false)
        ? await readFile(resolveAny(ctx, str(i, 'path')), 'utf8')
        : str(i, 'text')
      return { text: `~${Math.ceil(text.length / 4)} tokens (${text.length} chars, ${text.split('\n').length} lines)` }
    }
    if (action === 'summarize_file') {
      const text = await readFile(resolveAny(ctx, str(i, 'path')), 'utf8')
      const keep = text.split('\n').filter((line) =>
        /^#{1,6} /.test(line) || /^(export )?(async )?(function|class|interface|type|const|def) /.test(line.trim())
        || /^\s*(public|private|protected) /.test(line))
      return { text: `~${Math.ceil(text.length / 4)} tokens full; outline:\n${keep.slice(0, 200).join('\n')}` }
    }
    if (action === 'dir_map') {
      const root = resolveAny(ctx, str(i, 'path', false) || '.')
      const lines: string[] = []
      const walk = async (dir: string, depth: number): Promise<void> => {
        if (depth > 4 || lines.length > 300) return
        for (const entry of await readdir(dir, { withFileTypes: true })) {
          if (['node_modules', '.git', 'dist', 'target', '__pycache__'].includes(entry.name)) continue
          const full = join(dir, entry.name)
          if (entry.isDirectory()) { lines.push(`${'  '.repeat(depth)}${entry.name}/`); await walk(full, depth + 1) }
          else { const info = await stat(full); lines.push(`${'  '.repeat(depth)}${entry.name} ${Math.ceil(info.size / 4)}tok`) }
        }
      }
      await walk(root, 0)
      return { text: lines.join('\n') }
    }
    const seen = new Set<string>()
    const out = str(i, 'text').split('\n').filter((line) => {
      const key = line.trim()
      if (!key) return true
      if (seen.has(key)) return false
      seen.add(key); return true
    })
    return { text: out.join('\n').slice(0, 28_000) }
  },
}

export const memoryNote: Tool = {
  schema: schema('memory_note',
    'Local long-term memory without Obsidian: save/recall/list facts in .abyss-memory.jsonl in the workspace. Recall returns matching facts only.',
    { action: { type: 'string', enum: ['save', 'recall', 'list'] }, text: P, query: P }, ['action']),
  kind: 'exec',
  paths: () => [],
  async run(i, ctx) {
    const file = join(ctx.workspace, '.abyss-memory.jsonl')
    const action = str(i, 'action')
    if (action === 'save') {
      await appendFile(file, JSON.stringify({ at: new Date().toISOString(), text: str(i, 'text') }) + '\n')
      return { text: 'saved to memory' }
    }
    const raw = await readFile(file, 'utf8').catch(() => '')
    const facts = raw.split('\n').filter(Boolean).map((line) => JSON.parse(line) as { at: string; text: string })
    const picked = action === 'list' ? facts.slice(-50)
      : facts.filter((f) => f.text.toLowerCase().includes(str(i, 'query').toLowerCase()))
    return { text: picked.map((f) => `${f.at.slice(0, 10)} ${f.text}`).join('\n') || 'nothing remembered yet' }
  },
}

export const CONNECT_TOOLS: Tool[] = [
  mcpPresets, mcpInstallPreset, cliCheck, cliInstall, cliRun,
  apiConnect, apiList, apiCall, openapiList, webhookSend, envInfo,
  apiAnythingCall, apiAnythingList, cliHub, mcpAnything, mcpGenerate, webScrape, mcpRegistry,
  obsidianMemory, tokenSaver, memoryNote,
]
