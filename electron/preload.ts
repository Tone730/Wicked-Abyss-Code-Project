import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { ProjectInventory } from '../shared/project-inventory'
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
  Settings,
  SettingsView,
} from '../shared/types'

const invoke = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<T>

function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: T) => cb(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api = {
  cliHub: {
    list: (query = '', category = '') => invoke<import('../shared/cli-anything').CliHubEntry[]>('cli-hub:list', query, category),
    categories: () => invoke<string[]>('cli-hub:categories'),
  },
  netcapture: {
    listInterfaces: () => invoke<{ id: string; name: string }[]>('netcapture:list'),
    status: () => invoke<{ running: boolean }>('netcapture:status'),
    saveCase: (input: { id: string; title: string; sourceFileName: string; sourceSha256?: string; sourceSizeBytes?: number; sourceModifiedAt?: string; importedAt?: string; packetCount: number; summary: string; timeline: string; analystNotes: string }) => invoke<{ id: string; title: string; createdAt: string; reportPath: string }>('netcapture:save-case', input),
    listCases: () => invoke<{ id: string; title: string; createdAt: string; packetCount: number; sha256: string | null }[]>('netcapture:list-cases'),
    readCase: (id: string) => invoke<{ id: string; title: string; createdAt: string; packetCount: number; source: { fileName: string; sha256: string | null; sizeBytes: number | null }; summary: string; timeline: string; analystNotes: string; report: string }>('netcapture:read-case', id),
    appendCaseNote: (id: string, note: string) => invoke<{ id: string; addedAt: string; analystNotes: string; report: string }>('netcapture:append-case-note', id, note),
    verifyCase: (id: string) => invoke<{ id: string; valid: boolean; checks: { name: string; valid: boolean; entries?: number; detail?: string }[] }>('netcapture:verify-case', id),
    exportCase: (id: string) => invoke<{ fileName: string; content: string; metadataBytes: number; reportBytes: number }>('netcapture:export-case', id),
    importFile: (includeDnsNames: boolean) => invoke<{ fileName: string; importedAt: string; provenance: { sha256: string; sizeBytes: number; modifiedAt: string }; packets: { time: string; source: string; destination: string; protocol: string; sourcePort: string; destinationPort: string; length: string; dnsQueryName?: string; dnsAnswerIp?: string }[] } | null>('netcapture:import', includeDnsNames),
    start: (interfaceId: string, includeDnsNames: boolean) => invoke<{ running: boolean }>('netcapture:start', interfaceId, includeDnsNames),
    stop: () => invoke<{ running: boolean }>('netcapture:stop'),
    onPacket: (cb: (packet: { time: string; source: string; destination: string; protocol: string; sourcePort: string; destinationPort: string; length: string; dnsQueryName?: string; dnsAnswerIp?: string }) => void) => listen('netcapture:packet', cb),
    onStopped: (cb: (message: string) => void) => listen('netcapture:stopped', cb),
  },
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
    setCompatible: (config: { key: string; baseUrl: string; model: string }) => invoke<SettingsView>('compatible:key:set', config),
    clearCompatible: () => invoke<SettingsView>('compatible:key:clear'),
    setAnthropic: (config: { key: string; model: string }) => invoke<SettingsView>('anthropic:key:set', config),
    clearAnthropic: () => invoke<SettingsView>('anthropic:key:clear'),
    setGemini: (config: { key: string; model: string }) => invoke<SettingsView>('gemini:key:set', config),
    clearGemini: () => invoke<SettingsView>('gemini:key:clear'),
    setXai: (config: { key: string; model: string }) => invoke<SettingsView>('xai:key:set', config),
    clearXai: () => invoke<SettingsView>('xai:key:clear'),
  },
  models: {
    list: () => invoke<ModelInfo[]>('models:list'),
  },
  local: {
    diagnostics: () => invoke<{ root: string; serverPath: string; serverAvailable: boolean; runtimeBackend: 'cpu' | 'vulkan' | 'cuda124' | 'cuda135' | null; runtimeVersion: string | null; modelStorageFreeBytes: number | null; modelsPath: string; modelsDirectoryAvailable: boolean; modelCount: number; models: string[]; emptyModels: string[] }>('local:diagnostics'),
    download: (modelId: string) => invoke<{ ok: boolean; modelId: string; size: number; diagnostics: { root: string; serverPath: string; serverAvailable: boolean; runtimeBackend: 'cpu' | 'vulkan' | 'cuda124' | 'cuda135' | null; runtimeVersion: string | null; modelStorageFreeBytes: number | null; modelsPath: string; modelsDirectoryAvailable: boolean; modelCount: number; models: string[]; emptyModels: string[] } }>('local:download', modelId),
    installRuntime: (backend: 'cpu' | 'vulkan' | 'cuda124' | 'cuda135' = 'cpu') => invoke<{ ok: boolean; version: string; size: number; backend: 'cpu' | 'vulkan' | 'cuda124' | 'cuda135'; diagnostics: { root: string; serverPath: string; serverAvailable: boolean; runtimeBackend: 'cpu' | 'vulkan' | 'cuda124' | 'cuda135' | null; runtimeVersion: string | null; modelStorageFreeBytes: number | null; modelsPath: string; modelsDirectoryAvailable: boolean; modelCount: number; models: string[]; emptyModels: string[] } }>('local:runtime-install', backend),
    cancelDownload: (modelId: string) => invoke<boolean>('local:download-cancel', modelId),
    onDownloadProgress: (cb: (progress: { modelId: string; receivedBytes: number; totalBytes: number | null; percent: number | null; phase: 'connecting' | 'downloading' | 'verifying' | 'complete' }) => void) => listen('local:download-progress', cb),
  },
  workspace: {
    pick: () => invoke<SettingsView>('workspace:pick'),
    pickProjectFolder: () => invoke<string | null>('workspace:pick-project-folder'),
    open: (dir?: string) => invoke<string>('workspace:open', dir),
    listProjectFiles: (root: string, relativePath = '') => invoke<{ name: string; path: string; directory: boolean; size: number }[]>('workspace:project-files:list', root, relativePath),
    searchProjectFiles: (root: string, query: string) => invoke<{ path: string; line: number; preview: string }[]>('workspace:project-files:search', root, query),
    diagnoseProject: (root: string) => invoke<{ root: string; files: number; directories: number; totalBytes: number; unreadable: number; skippedLinks: number; truncated: boolean; largeFiles: { path: string; size: number }[]; ignoredFolders: string[]; inventory: ProjectInventory; packageJsonStatus: 'not-found' | 'read' | 'invalid' | 'too-large' | 'unavailable' }>('workspace:project:diagnostics', root),
    readProjectFile: (root: string, relativePath: string) => invoke<{ content: string; size: number }>('workspace:project-files:read', root, relativePath),
    writeProjectFile: (root: string, relativePath: string, content: string, expectedContent: string) => invoke<{ saved: boolean; size: number }>('workspace:project-files:write', root, relativePath, content, expectedContent),
    createProjectFile: (root: string, relativePath: string) => invoke<{ created: boolean; path: string }>('workspace:project-files:create', root, relativePath),
    createProjectDirectory: (root: string, relativePath: string) => invoke<{ created: boolean; path: string }>('workspace:project-directories:create', root, relativePath),
    renameProjectEntry: (root: string, relativePath: string, newName: string) => invoke<{ renamed: boolean; path: string }>('workspace:project-entry:rename', root, relativePath, newName),
    deleteProjectEntry: (root: string, relativePath: string) => invoke<{ deleted: boolean; path: string; directory: boolean }>('workspace:project-entry:delete', root, relativePath),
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
    create: (mode: ChatMode = 'chat', workspace?: string) => invoke<Chat>('chats:create', mode, workspace),
    remove: (id: string) => invoke<ChatSummary[]>('chats:delete', id),
    rename: (id: string, title: string) => invoke<Chat | null>('chats:rename', id, title),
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
