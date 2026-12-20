import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  AgentEvent,
  BrowserState,
  ApprovalDecision,
  Chat,
  ChatMode,
  ChatSummary,
  LocalTune,
  ModelInfo,
  PluginInfo,
  PluginInstallResult,
  SendInput,
  Checkpoint,
  CheckpointFile,
  ApiClientState,
  ApiRequestDef,
  ApiResponse,
  ChatSearchHit,
  ConnectorInfo,
  ConnectorPreset,
  ContextInfo,
  CouncilPreset,
  CouncilResult,
  DockerState,
  EvalSuite,
  KanbanCard,
  LabWorkflow,
  MockRequest,
  Notebook,
  NotebookCell,
  RouterRule,
  WorkflowRun,
  ReviewFinding,
  SecurityFinding,
  SshConnectionInfo,
  CodebaseHit,
  CodebaseStatus,
  DevScript,
  DbConnectionInfo,
  DbKind,
  DbQueryResult,
  DbTable,
  DevServerState,
  EnvEntry,
  GitStatus,
  ParallelResult,
  ProfileInfo,
  ScheduledTask,
  TestRunResult,
  Settings,
  SettingsView,
  UsageData,
} from '../shared/types'

const invoke = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<T>

function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api = {
  platform: process.platform,
  window: {
    minimize: () => invoke<void>('win:minimize'),
    toggleMaximize: () => invoke<void>('win:toggle-maximize'),
    close: () => invoke<void>('win:close'),
    isMaximized: () => invoke<boolean>('win:is-maximized'),
    onState: (cb: (state: { maximized: boolean }) => void) => listen('win:state', cb),
  },
  settings: {
    get: () => invoke<SettingsView>('settings:get'),
    update: (patch: Partial<Settings>) => invoke<SettingsView>('settings:update', patch),
  },
  key: {
    set: (key: string) => invoke<{ ok: boolean; error?: string; settings?: SettingsView }>('key:set', key),
    clear: () => invoke<SettingsView>('key:clear'),
    setProvider: (providerId: string, key: string) =>
      invoke<{ ok: boolean; error?: string; settings?: SettingsView }>('key:set-provider', providerId, key),
    clearProvider: (providerId: string) => invoke<SettingsView>('key:clear-provider', providerId),
  },
  models: {
    list: () => invoke<ModelInfo[]>('models:list'),
  },
  workspace: {
    pick: () => invoke<SettingsView>('workspace:pick'),
    open: (dir?: string) => invoke<string>('workspace:open', dir),
    files: (dir?: string) => invoke<string[]>('workspace:files', dir),
    readFile: (dir: string, rel: string) =>
      invoke<{ ok: boolean; name?: string; data?: string; size?: number; error?: string }>('workspace:read-file', dir, rel),
  },
  voice: {
    transcribe: (base64: string, mimeType: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('voice:transcribe', base64, mimeType),
  },
  usage: {
    get: () => invoke<UsageData>('usage:get'),
    reset: () => invoke<UsageData>('usage:reset'),
  },
  terminal: {
    start: (dir?: string) => invoke<{ ok: boolean; id?: string; shell?: string; error?: string }>('terminal:start', dir),
    input: (id: string, data: string) => invoke<void>('terminal:input', id, data),
    kill: (id: string) => invoke<void>('terminal:kill', id),
    onData: (cb: (payload: { id: string; chunk: string }) => void) => listen('terminal:data', cb),
    onExit: (cb: (payload: { id: string; code: number | null }) => void) => listen('terminal:exit', cb),
  },
  git: {
    status: (dir?: string) => invoke<GitStatus>('git:status', dir),
    diff: (dir: string, file: string, staged: boolean) => invoke<string>('git:diff', dir, file, staged),
    stage: (dir: string, file: string) => invoke<{ ok: boolean; out: string }>('git:stage', dir, file),
    unstage: (dir: string, file: string) => invoke<{ ok: boolean; out: string }>('git:unstage', dir, file),
    stageAll: (dir?: string) => invoke<{ ok: boolean; out: string }>('git:stage-all', dir),
    commit: (dir: string, message: string) => invoke<{ ok: boolean; out: string }>('git:commit', dir, message),
    push: (dir?: string) => invoke<{ ok: boolean; out: string }>('git:push', dir),
    pull: (dir?: string) => invoke<{ ok: boolean; out: string }>('git:pull', dir),
    init: (dir?: string) => invoke<{ ok: boolean; out: string }>('git:init', dir),
  },
  checkpoints: {
    list: (chatId: string) => invoke<Checkpoint[]>('checkpoints:list', chatId),
    diff: (chatId: string, id: string) => invoke<CheckpointFile[]>('checkpoints:diff', chatId, id),
    restore: (chatId: string, id: string, file?: string) =>
      invoke<{ ok: boolean; error?: string }>('checkpoints:restore', chatId, id, file),
    dismiss: (chatId: string, id: string) => invoke<void>('checkpoints:dismiss', chatId, id),
  },
  library: {
    info: () => invoke<{ path: string }>('library:info'),
    pick: () => invoke<SettingsView>('library:pick'),
  },
  skills: {
    add: () => invoke<SettingsView>('skills:add'),
    setEnabled: (id: string, enabled: boolean) => invoke<SettingsView>('skills:set-enabled', id, enabled),
    remove: (id: string) => invoke<SettingsView>('skills:remove', id),
  },
  pc: {
    info: () => invoke<{ ramGb: number; cpu: string; vramGb: number | null; gpu: string | null; path: string; bytes: number; tune: LocalTune | null }>('pc:info'),
    optimize: () => invoke<SettingsView>('pc:optimize'),
    clearCache: () => invoke<{ bytes: number }>('pc:clear-cache'),
  },
  update: {
    check: () => invoke<{ behind: boolean; local: string; remote: string; message: string }>('update:check'),
    install: () => invoke<void>('update:install'),
  },
  chats: {
    list: () => invoke<ChatSummary[]>('chats:list'),
    get: (id: string) => invoke<Chat | null>('chats:get', id),
    create: (mode: ChatMode = 'chat') => invoke<Chat>('chats:create', mode),
    remove: (id: string) => invoke<ChatSummary[]>('chats:delete', id),
    rename: (id: string, title: string) => invoke<Chat | null>('chats:rename', id, title),
    branch: (id: string) => invoke<Chat | null>('chats:branch', id),
    export: (id: string, format: 'markdown' | 'json') =>
      invoke<{ ok: boolean; path?: string; error?: string }>('chats:export', id, format),
    import: () => invoke<{ ok: boolean; chat?: Chat | null; error?: string }>('chats:import'),
    search: (query: string) => invoke<ChatSearchHit[]>('chats:search', query),
  },
  agent: {
    send: (chatId: string, input: SendInput) => invoke<{ ok: boolean; error?: string }>('agent:send', chatId, input),
    stop: (chatId: string) => invoke<void>('agent:stop', chatId),
    approve: (requestId: string, decision: ApprovalDecision) => invoke<void>('agent:approve', requestId, decision),
    onEvent: (cb: (event: AgentEvent) => void) => listen('agent:event', cb),
  },
  plugins: {
    list: () => invoke<PluginInfo[]>('plugins:list'),
    errors: () => invoke<{ file: string; error: string }[]>('plugins:errors'),
    setEnabled: (id: string, enabled: boolean) => invoke<PluginInfo[]>('plugins:set-enabled', id, enabled),
    install: (code: string) => invoke<PluginInstallResult>('plugins:install', code),
    importFile: () => invoke<PluginInstallResult | null>('plugins:import'),
    remove: (id: string) => invoke<PluginInfo[]>('plugins:remove', id),
    openFolder: () => invoke<string>('plugins:open-folder'),
    autoprompt: () => invoke<string>('plugins:autoprompt'),
    scaffold: (name: string, kind: 'behavior' | 'subagent') =>
      invoke<PluginInstallResult>('plugins:scaffold', name, kind),
    setSetting: (id: string, key: string, value: string) =>
      invoke<PluginInfo[]>('plugins:set-setting', id, key, value),
  },
  browser: {
    setBounds: (bounds: { x: number; y: number; width: number; height: number }) => invoke<void>('browser:set-bounds', bounds),
    hide: () => invoke<void>('browser:hide'),
    navigate: (input: string) => invoke<boolean>('browser:navigate', input),
    go: (direction: 'back' | 'forward' | 'reload' | 'blank') => invoke<void>('browser:go', direction),
    state: () => invoke<BrowserState>('browser:state'),
    openExternal: () => invoke<void>('browser:external'),
    onState: (cb: (state: BrowserState) => void) => listen('browser:state', cb),
    onOpen: (cb: () => void) => listen('browser:open', cb),
  },
  codebase: {
    status: (dir?: string) => invoke<CodebaseStatus>('codebase:status', dir),
    index: (dir?: string) => invoke<{ ok: boolean; status?: CodebaseStatus; error?: string }>('codebase:index', dir),
    search: (dir: string, query: string) => invoke<CodebaseHit[]>('codebase:search', dir, query),
    context: (dir: string, query: string) => invoke<{ ok: boolean; text?: string; error?: string }>('codebase:context', dir, query),
  },
  dev: {
    scripts: (dir?: string) => invoke<DevScript[]>('dev:scripts', dir),
    state: () => invoke<DevServerState>('dev:state'),
    start: (dir: string, script: string) => invoke<{ ok: boolean; state?: DevServerState; error?: string }>('dev:start', dir, script),
    stop: () => invoke<DevServerState>('dev:stop'),
    preview: () => invoke<{ ok: boolean; url?: string; error?: string }>('dev:preview'),
    context: (clear?: boolean) => invoke<string>('dev:context', clear),
    onState: (cb: (state: DevServerState) => void) => listen('dev:state', cb),
  },
  island: {
    status: () => invoke<string>('island:status'),
    harnessUsage: () => invoke<string>('island:harness-usage'),
    voiceAvatar: () => invoke<string>('island:voice-avatar'),
  },
  autonomous: {
    tasks: () => invoke<unknown[]>('auto:tasks'),
    add: (goal: string) => invoke<unknown>('auto:add', goal),
    status: (id: string, status: string, note: string) => invoke<string>('auto:status', id, status, note),
    kill: () => invoke<string>('auto:kill'),
    goal: (goal: string) => invoke<string>('auto:goal', goal),
    report: () => invoke<string>('auto:report'),
    summary: () => invoke<string>('auto:summary'),
  },
  foundry: {
    config: (tool: string, base: string) => invoke<string>('foundry:config', tool, base),
    modelfile: (base: string) => invoke<string>('foundry:modelfile', base),
    modelCard: (version: string, base: string) => invoke<string>('foundry:model-card', version, base),
    compute: (paramsB: number) => invoke<string>('foundry:compute', paramsB),
  },
  catalogs: {
    refresh: () => invoke<string>('catalogs:refresh'),
  },
  compat: {
    modelsDev: () => invoke<string>('compat:models-dev'),
    skillImport: (folder: string) => invoke<string>('compat:skill-import', folder),
    ollamaDiscovery: () => invoke<string>('compat:ollama-discovery'),
    opencodeDetect: () => invoke<string>('compat:opencode-detect'),
    opencodeImport: () => invoke<string>('compat:opencode-import'),
    opencodeExport: () => invoke<string>('compat:opencode-export'),
  },
  harness: {
    probe: (baseUrl: string, apiKey: string) => invoke<string>('harness:probe', baseUrl, apiKey),
    free: () => invoke<string>('harness:free'),
  },
  instant: {
    options: () => invoke<unknown[]>('instant:options'),
    health: () => invoke<string>('instant:health'),
  },
  modelhub: {
    hfSearch: (query: string) => invoke<unknown[]>('models:hf-search', query),
    hfFiles: (repo: string) => invoke<string>('models:hf-files', repo),
    cards: () => invoke<unknown[]>('models:cards'),
    abliterationGuide: () => invoke<string>('models:abliteration-guide'),
  },
  importers: {
    chatExport: (file: string) => invoke<string>('import:chat-export', file),
    promptLibrary: (file: string) => invoke<string>('import:prompt-library', file),
    aiPlugin: (url: string) => invoke<string>('import:ai-plugin', url),
    ideConfigs: () => invoke<string>('import:ide-configs'),
    mcpRegistry: (query: string) => invoke<string>('import:mcp-registry', query),
  },
  resilience: {
    hardware: () => invoke<unknown>('resilience:hardware'),
    health: () => invoke<string>('resilience:health'),
    fallback: () => invoke<string[]>('resilience:fallback'),
    selfHeal: () => invoke<string>('resilience:self-heal'),
    backup: () => invoke<string>('resilience:backup'),
    capabilities: () => invoke<unknown[]>('resilience:capabilities'),
    growth: () => invoke<string>('resilience:growth'),
  },
  vault: {
    detect: () => invoke<{ vaults: string[]; current: string }>('vault:detect'),
    ensure: () => invoke<string>('vault:ensure'),
    health: () => invoke<string>('vault:health'),
    notes: () => invoke<unknown[]>('vault:notes'),
    search: (query: string) => invoke<unknown[]>('vault:search', query),
    ingestChat: (chatId: string) => invoke<string>('vault:ingest-chat', chatId),
    ingest: (kind: string, title: string, body: string) => invoke<string>('vault:ingest', kind, title, body),
    daily: (text: string) => invoke<string>('vault:daily', text),
    digest: () => invoke<string>('vault:digest'),
    backup: () => invoke<string>('vault:backup'),
    templates: () => invoke<unknown[]>('vault:templates'),
    dataview: (expression: string) => invoke<string>('vault:dataview', expression),
    importFolder: (dir: string, kind: string) => invoke<string>('vault:import', dir, kind),
  },
  learning: {
    state: () => invoke<unknown>('learning:state'),
    save: (state: unknown) => invoke<unknown>('learning:save', state),
    add: (input: unknown) => invoke<{ ok: boolean; reason?: string }>('learning:add', input),
    search: (query: string) => invoke<unknown[]>('learning:search', query),
    consolidate: () => invoke<string>('learning:consolidate'),
    extract: (chatId: string) => invoke<{ ok: boolean; text?: string; error?: string }>('learning:extract', chatId),
    project: (dir: string) => invoke<string>('learning:project', dir),
    metrics: () => invoke<string>('learning:metrics'),
  },
  dx: {
    ollamaModels: () => invoke<{ ok: boolean; models: unknown[]; error?: string }>('dx:ollama-models'),
    ollamaPull: (model: string) => invoke<{ ok: boolean; text?: string; error?: string }>('dx:ollama-pull', model),
    gpu: () => invoke<string>('dx:gpu'),
    vram: (paramsB: number, quant: string) => invoke<string>('dx:vram', paramsB, quant),
    templates: () => invoke<unknown[]>('dx:templates'),
    themes: () => invoke<unknown[]>('dx:themes'),
    themeSave: (theme: unknown) => invoke<unknown[]>('dx:theme-save', theme),
    pluginSearch: (query: string) => invoke<{ ok: boolean; results?: unknown[]; error?: string }>('dx:plugin-search', query),
    crashLog: () => invoke<string>('dx:crash-log'),
  },
  life: {
    load: () => invoke<unknown>('life:load'),
    save: (data: unknown) => invoke<unknown>('life:save', data),
    presets: () => invoke<unknown[]>('life:presets'),
    pdfInfo: (file: string) => invoke<{ ok: boolean; text?: string; error?: string }>('life:pdf-info', file),
  },
  system: {
    run: (action: string, dir: string, value: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('system:run', action, dir, value),
    presets: () => invoke<unknown[]>('system:presets'),
    vaultExists: () => invoke<boolean>('system:vault-exists'),
    vaultUnlock: (password: string) => invoke<{ ok: boolean; data?: unknown; error?: string }>('system:vault-unlock', password),
    vaultSave: (password: string, data: unknown) => invoke<boolean>('system:vault-save', password, data),
    totp: (secret: string) => invoke<{ code: string; secondsLeft: number }>('system:totp', secret),
  },
  creator: {
    presets: () => invoke<unknown[]>('creator:presets'),
    macros: () => invoke<unknown[]>('creator:macros'),
    macroSave: (macro: unknown) => invoke<unknown[]>('creator:macro-save', macro),
    macroDelete: (id: string) => invoke<unknown[]>('creator:macro-delete', id),
    contacts: () => invoke<unknown[]>('creator:contacts'),
    contactSave: (contact: unknown) => invoke<unknown[]>('creator:contact-save', contact),
    contactDelete: (id: string) => invoke<unknown[]>('creator:contact-delete', id),
    invoice: (input: unknown) => invoke<string>('creator:invoice', input),
    grammar: (text: string) => invoke<string>('creator:grammar', text),
    ai: (system: string, prompt: string) => invoke<{ ok: boolean; text?: string; error?: string }>('creator:ai', system, prompt),
  },
  seck: {
    topics: () => invoke<unknown[]>('seck:topics'),
    hardening: () => invoke<Record<string, string[]>>('seck:hardening'),
    presets: () => invoke<unknown[]>('seck:presets'),
    probe: () => invoke<{ id: string; installed: boolean }[]>('seck:probe'),
    hash: (value: string) => invoke<string>('seck:hash', value),
    sigma: (title: string, process: string, contains: string) => invoke<string>('seck:sigma', title, process, contains),
    yara: (name: string, strings: string[]) => invoke<string>('seck:yara', name, strings),
  },
  vuln: {
    cve: (id: string) => invoke<{ ok: boolean; detail?: unknown; error?: string }>('vuln:cve', id),
    search: (keyword: string) => invoke<{ ok: boolean; results?: unknown[]; error?: string }>('vuln:search', keyword),
    dashboard: (dir: string) => invoke<{ ok: boolean; findings?: unknown[]; error?: string }>('vuln:dashboard', dir),
    sbom: (dir: string, format: 'cyclonedx' | 'spdx') => invoke<string>('vuln:sbom', dir, format),
    accept: (id: string, note: string | null) => invoke<Record<string, string>>('vuln:accept', id, note),
    scanners: () => invoke<unknown[]>('vuln:scanners'),
    probeScanners: () => invoke<{ id: string; installed: boolean }[]>('vuln:probe-scanners'),
    watchlist: () => invoke<string[]>('vuln:watchlist'),
    watchlistSave: (items: string[]) => invoke<string[]>('vuln:watchlist-save', items),
    watchlistCheck: () => invoke<unknown[]>('vuln:watchlist-check'),
  },
  relab: {
    analyze: (file: string) => invoke<{ ok: boolean; report?: unknown; error?: string }>('relab:analyze', file),
    iocs: (text: string) => invoke<string>('relab:iocs', text),
    tools: () => invoke<unknown[]>('relab:tools'),
    probe: () => invoke<{ id: string; installed: boolean; version: string }[]>('relab:probe'),
    run: (command: string, args: string[]) => invoke<{ ok: boolean; text?: string; error?: string }>('relab:run', command, args),
    parseScan: (xml: string) => invoke<string>('relab:parse-scan', xml),
    checklists: () => invoke<Record<string, string[]>>('relab:checklists'),
  },
  network: {
    run: (action: string, value: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('network:run', action, value),
  },
  design: {
    agents: () => invoke<unknown[]>('design:agents'),
    icons: (query: string) => invoke<{ icons: string[] }>('design:icons', query),
    fonts: () => invoke<{ heading: string; body: string; css: string }[]>('design:fonts'),
    tokens: (dir: string) => invoke<{ files: string[]; tokens: Record<string, string> }>('design:tokens', dir),
    graphql: (input: { url: string; query: string; variables?: string; headers?: string }) =>
      invoke<{ ok: boolean; status?: number; ms?: number; body?: string; error?: string }>('design:graphql', input),
    ws: (url: string, message: string) => invoke<string[]>('design:ws', url, message),
    mqtt: (host: string, port: number, topic: string) => invoke<string[]>('design:mqtt', host, port, topic),
    ssl: (host: string) => invoke<{ ok: boolean; info?: unknown; error?: string }>('design:ssl', host),
    headers: (url: string) => invoke<{ ok: boolean; result?: unknown; error?: string }>('design:headers', url),
    uptime: (url: string) => invoke<{ up: boolean; status: number; ms: number; error?: string }>('design:uptime', url),
    ports: (host: string, ports: number[]) => invoke<{ port: number; open: boolean }[]>('design:ports', host, ports),
  },
  council: {
    contextInfo: (chatId: string, model: string) =>
      invoke<ContextInfo | null>('council:context-info', chatId, model),
    run: (input: { chatId?: string; dir: string; question: string; models: string[]; judgeModel?: string; debateRounds?: number }) =>
      invoke<{ ok: boolean; result?: CouncilResult; error?: string }>('council:run', input),
    presets: () => invoke<CouncilPreset[]>('council:presets'),
    presetSave: (preset: CouncilPreset) => invoke<CouncilPreset[]>('council:preset-save', preset),
    presetDelete: (id: string) => invoke<CouncilPreset[]>('council:preset-delete', id),
  },
  reach: {
    routerRules: () => invoke<RouterRule[]>('reach:router-rules'),
    routerSave: (rules: RouterRule[]) => invoke<RouterRule[]>('reach:router-save', rules),
    route: (prompt: string) => invoke<{ model: string; reason: string }>('reach:route', prompt),
    cacheStats: () => invoke<{ entries: number }>('reach:cache-stats'),
    cacheClear: () => invoke<{ entries: number }>('reach:cache-clear'),
    queue: () => invoke<{ id: string; prompt: string; at: number }[]>('reach:queue'),
    queueAdd: (prompt: string) => invoke<{ id: string; prompt: string; at: number }[]>('reach:queue-add', prompt),
    queueClear: () => invoke<{ id: string; prompt: string; at: number }[]>('reach:queue-clear'),
    research: (topic: string) => invoke<{ ok: boolean; text?: string; error?: string }>('reach:research', topic),
    news: () => invoke<{ ok: boolean; text?: string; error?: string }>('reach:news'),
    meeting: (audioBase64: string, mime: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('reach:meeting', audioBase64, mime),
    learning: (dir: string, kind: 'tutorial' | 'quiz' | 'interview' | 'socratic', topic: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('reach:learning', dir, kind, topic),
    wallet: (address: string) => invoke<{ ok: boolean; text?: string; error?: string }>('reach:wallet', address),
    abi: (action: 'encode' | 'decode', types: string, values: string, data: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('reach:abi', action, types, values, data),
    a11yAudit: (dir: string) => invoke<string>('reach:a11y-audit', dir),
    collabState: () => invoke<{ running: boolean; url: string; comments: { at: number; name: string; text: string }[] }>('reach:collab-state'),
    collabStart: (snapshot: string) => invoke<{ running: boolean; url: string }>('reach:collab-start', snapshot),
    collabStop: () => invoke<{ running: boolean; url: string; comments: { at: number; name: string; text: string }[] }>('reach:collab-stop'),
  },
  studio: {
    companionState: () => invoke<{ running: boolean; url: string; qr: string }>('studio:companion-state'),
    companionStart: () => invoke<{ running: boolean; url: string; qr: string }>('studio:companion-start'),
    companionStop: () => invoke<{ running: boolean; url: string; qr: string }>('studio:companion-stop'),
    notebook: () => invoke<Notebook>('studio:notebook'),
    notebookSave: (notebook: Notebook) => invoke<Notebook>('studio:notebook-save', notebook),
    notebookRun: (dir: string, cell: NotebookCell) =>
      invoke<{ ok: boolean; output?: string; error?: string }>('studio:notebook-run', dir, cell),
    notebookExport: (notebook: Notebook) =>
      invoke<{ ok: boolean; path?: string; error?: string }>('studio:notebook-export', notebook),
    webQuality: (url: string) => invoke<{ ok: boolean; text?: string; error?: string }>('studio:web-quality', url),
    bundle: (dir: string) => invoke<{ ok: boolean; text?: string; error?: string }>('studio:bundle', dir),
    extractStrings: (dir: string) => invoke<string>('studio:extract-strings', dir),
    translateLocale: (json: string, lang: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('studio:translate-locale', json, lang),
    writeLocale: (dir: string, name: string, json: string) =>
      invoke<{ ok: boolean; path?: string; error?: string }>('studio:write-locale', dir, name, json),
    tailLog: (dir: string, file: string, filter: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('studio:tail-log', dir, file, filter),
    explainError: (text: string) => invoke<{ ok: boolean; text?: string; error?: string }>('studio:explain-error', text),
    envDoctor: () => invoke<{ name: string; version: string; hint: string }[]>('studio:env-doctor'),
    mockState: () => invoke<{ running: boolean; url: string; requests: MockRequest[] }>('studio:mock-state'),
    mockStart: (routes: { method: string; path: string; status: number; body: string }[]) =>
      invoke<{ running: boolean; url: string }>('studio:mock-start', routes),
    mockStop: () => invoke<{ running: boolean; url: string; requests: MockRequest[] }>('studio:mock-stop'),
    mockReplay: (request: MockRequest, target: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('studio:mock-replay', request, target),
    loadTest: (url: string, concurrency: number, seconds: number) =>
      invoke<{ ok: boolean; result?: { total: number; ok: number; failed: number; avgMs: number; p95Ms: number; buckets: number[] }; error?: string }>('studio:load-test', url, concurrency, seconds),
    bumpVersion: (dir: string, part: 'major' | 'minor' | 'patch') =>
      invoke<{ ok: boolean; version?: string; error?: string }>('studio:bump-version', dir, part),
    releaseNotes: (dir: string) => invoke<string>('studio:release-notes', dir),
    githubRelease: (dir: string, tag: string, notes: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('studio:github-release', dir, tag, notes),
    publish: (dir: string, registry: 'npm' | 'pypi' | 'crates') =>
      invoke<{ ok: boolean; text?: string; error?: string }>('studio:publish', dir, registry),
  },
  lab: {
    workflows: () => invoke<LabWorkflow[]>('relab:workflows'),
    workflowSave: (workflow: LabWorkflow) => invoke<LabWorkflow[]>('relab:workflow-save', workflow),
    workflowDelete: (id: string) => invoke<LabWorkflow[]>('relab:workflow-delete', id),
    workflowRun: (dir: string, id: string, input: string) =>
      invoke<{ ok: boolean; run?: WorkflowRun; error?: string }>('relab:workflow-run', dir, id, input),
    workflowRuns: () => invoke<WorkflowRun[]>('relab:workflow-runs'),
    suites: () => invoke<EvalSuite[]>('relab:suites'),
    suiteSave: (suite: EvalSuite) => invoke<EvalSuite[]>('relab:suite-save', suite),
    suiteDelete: (id: string) => invoke<EvalSuite[]>('relab:suite-delete', id),
    benchmark: (dir: string, suiteId: string, models: string[]) =>
      invoke<{ ok: boolean; rows?: unknown[]; error?: string }>('relab:benchmark', dir, suiteId, models),
    datasetExport: () => invoke<{ ok: boolean; path?: string; lines?: number; error?: string }>('relab:dataset-export'),
    modelfile: (dir: string, name: string, base: string, system: string, temperature: number) =>
      invoke<{ ok: boolean; path?: string; error?: string }>('relab:modelfile', dir, name, base, system, temperature),
    kanban: () => invoke<KanbanCard[]>('relab:kanban'),
    kanbanSave: (cards: KanbanCard[]) => invoke<KanbanCard[]>('relab:kanban-save', cards),
    backups: (dir: string) => invoke<{ name: string; createdAt: number; files: number }[]>('relab:backups', dir),
    backupCreate: (dir: string) =>
      invoke<{ ok: boolean; backup?: { name: string; files: number }; error?: string }>('relab:backup-create', dir),
    backupRestore: (dir: string, name: string) =>
      invoke<{ ok: boolean; restored?: number; error?: string }>('relab:backup-restore', dir, name),
    askDocs: (dir: string, folder: string, question: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('relab:ask-docs', dir, folder, question),
    analyzeCsv: (dir: string, file: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('relab:analyze-csv', dir, file),
    generateDoc: (dir: string, kind: 'readme' | 'changelog' | 'api' | 'architecture') =>
      invoke<{ ok: boolean; text?: string; error?: string }>('relab:generate-doc', dir, kind),
  },
  quality: {
    files: (dir: string) => invoke<string[]>('quality:files', dir),
    read: (dir: string, file: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('quality:read', dir, file),
    write: (dir: string, file: string, text: string) =>
      invoke<{ ok: boolean; error?: string }>('quality:write', dir, file, text),
    autocomplete: (file: string, prefix: string, suffix: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('quality:autocomplete', file, prefix, suffix),
    review: (dir: string) =>
      invoke<{ ok: boolean; findings?: ReviewFinding[]; error?: string }>('quality:review', dir),
    securityScan: (dir: string) => invoke<SecurityFinding[]>('quality:security-scan', dir),
    outdated: (dir: string) =>
      invoke<{ name: string; current: string; latest: string }[]>('quality:outdated', dir),
    updatePackage: (dir: string, name: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('quality:update-package', dir, name),
    docker: (dir: string) => invoke<DockerState>('quality:docker', dir),
    dockerAction: (dir: string, action: 'start' | 'stop' | 'restart' | 'logs', id: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('quality:docker-action', dir, action, id),
    sshList: () => invoke<SshConnectionInfo[]>('quality:ssh-list'),
    sshSave: (input: { name: string; host: string; user: string; port: number; keyPath: string; remoteDir: string }) =>
      invoke<{ ok: boolean; list?: SshConnectionInfo[]; error?: string }>('quality:ssh-save', input),
    sshRemove: (id: string) => invoke<SshConnectionInfo[]>('quality:ssh-remove', id),
    sshExec: (id: string, command: string) =>
      invoke<{ ok: boolean; text?: string; error?: string }>('quality:ssh-exec', id, command),
  },
  toolbox: {
    presets: () => invoke<ConnectorPreset[]>('toolbox:presets'),
    connectors: () => invoke<ConnectorInfo[]>('toolbox:connectors'),
    connectorSave: (input: {
      id?: string; name: string; baseUrl: string
      auth: ConnectorInfo['auth']; authHeader?: string; key?: string
      endpoints?: ConnectorInfo['endpoints']
    }) => invoke<{ ok: boolean; list?: ConnectorInfo[]; error?: string }>('toolbox:connector-save', input),
    connectorRemove: (id: string) => invoke<ConnectorInfo[]>('toolbox:connector-remove', id),
    connectorCall: (name: string, method: string, path: string, body?: string) =>
      invoke<{ ok: boolean; status?: number; text?: string; error?: string }>('toolbox:connector-call', name, method, path, body),
    openApiImport: (specUrl: string, name: string, key: string) =>
      invoke<{ ok: boolean; list?: ConnectorInfo[]; error?: string }>('toolbox:openapi-import', specUrl, name, key),
  },
  workflow: {
    parallel: (dir: string, prompt: string, models: string[]) =>
      invoke<{ ok: boolean; results?: ParallelResult[]; error?: string }>('workflow:parallel', dir, prompt, models),
    tasks: () => invoke<ScheduledTask[]>('workflow:tasks'),
    taskAdd: (name: string, cron: string, prompt: string, model: string) =>
      invoke<{ ok: boolean; tasks?: ScheduledTask[]; error?: string }>('workflow:task-add', name, cron, prompt, model),
    taskUpdate: (id: string, patch: Partial<ScheduledTask>) =>
      invoke<ScheduledTask[]>('workflow:task-update', id, patch),
    taskRemove: (id: string) => invoke<ScheduledTask[]>('workflow:task-remove', id),
    testsDetect: (dir?: string) => invoke<{ runner: string; command: string } | null>('workflow:tests-detect', dir),
    testsRun: (dir?: string) => invoke<TestRunResult>('workflow:tests-run', dir),
    backupExport: (password: string) =>
      invoke<{ ok: boolean; path?: string; error?: string }>('workflow:backup-export', password),
    backupImport: (password: string) =>
      invoke<{ ok: boolean; error?: string }>('workflow:backup-import', password),
    profiles: () => invoke<ProfileInfo[]>('workflow:profiles'),
    profileSave: (name: string) => invoke<{ ok: boolean; profiles?: ProfileInfo[]; error?: string }>('workflow:profile-save', name),
    profileApply: (name: string) => invoke<{ ok: boolean; error?: string }>('workflow:profile-apply', name),
    profileDelete: (name: string) => invoke<ProfileInfo[]>('workflow:profile-delete', name),
  },
  data: {
    dbList: () => invoke<DbConnectionInfo[]>('data:db-list'),
    dbAdd: (name: string, kind: DbKind, target: string) =>
      invoke<{ ok: boolean; list?: DbConnectionInfo[]; error?: string }>('data:db-add', name, kind, target),
    dbRemove: (id: string) => invoke<DbConnectionInfo[]>('data:db-remove', id),
    dbSetWrite: (id: string, enabled: boolean) => invoke<DbConnectionInfo[]>('data:db-set-write', id, enabled),
    dbSchema: (dir: string, id: string) =>
      invoke<{ ok: boolean; tables?: DbTable[]; error?: string }>('data:db-schema', dir, id),
    dbQuery: (dir: string, id: string, query: string) =>
      invoke<{ ok: boolean; result?: DbQueryResult; error?: string }>('data:db-query', dir, id, query),
    apiState: () => invoke<ApiClientState>('data:api-state'),
    apiSave: (state: ApiClientState) => invoke<ApiClientState>('data:api-save', state),
    apiRun: (request: ApiRequestDef) =>
      invoke<{ ok: boolean; response?: ApiResponse; error?: string }>('data:api-run', request),
    envFiles: (dir?: string) => invoke<string[]>('data:env-files', dir),
    envRead: (dir: string, name: string) => invoke<EnvEntry[]>('data:env-read', dir, name),
    envReveal: (dir: string, name: string, key: string) => invoke<string>('data:env-reveal', dir, name, key),
    envSet: (dir: string, name: string, key: string, value: string | null) =>
      invoke<{ ok: boolean; entries?: EnvEntry[]; error?: string }>('data:env-set', dir, name, key, value),
  },
  prompts: {
    quick: () => invoke<string>('prompt:quick'),
  },
  app: {
    info: () => invoke<{ version: string; userData: string }>('app:info'),
    openExternal: (url: string) => invoke<void>('app:open-external', url),
  },
}

export type AbyssApi = typeof api

contextBridge.exposeInMainWorld('abyss', api)
