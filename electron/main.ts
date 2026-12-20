import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, protocol, session, shell, Tray, type IpcMainInvokeEvent } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import fg from 'fast-glob'
import type { AgentEvent, ApprovalDecision, ChatMode, ModelInfo, SendInput, Settings } from '../shared/types'
import * as agent from './agent'
import { closeMcp } from './mcp'
import { attachBrowser, browserGo, browserNavigate, browserOpenExternal, browserState, destroyBrowser, hideBrowser, showBrowser } from './browser'
import * as chats from './chats'
import { ApiError, listModels } from './deepseek'
import { tr } from './i18n'
import { libraryRoot } from './library'
import { stopLocal } from './local'
import { cacheInfo, clearCache, detectPc, optimizeForThisPc } from './pc'
import { addSkillsFrom, ensureBundledSkills, removeSkill, setSkillEnabled } from './skills'
import { buildCatalog } from './models'
import { APP_ROOT, isDev, logLine, RESOURCES, userPath } from './paths'
import {
  installPlugin,
  scaffoldPlugin,
  setPluginSetting,
  watchUserPlugins,
  pluginInfo,
  pluginLoadErrors,
  plugins,
  reloadPlugins,
  removePlugin,
  setPluginEnabled,
  userPluginDir,
} from './plugins'
import { buildPluginAutoprompt, quickPrompt } from './prompts'
import { hardenSession, hardenWindow, isAllowedExternal, refuseDebugLaunch } from './security'
import { getApiKey, getProviderKey, getSettings, providerOptions, setApiKey, setProviderKey, settingsView, updateSettings, workspaceOf } from './settings'
import { listProviderModels } from './openai'
import { effectiveProvider, PROVIDERS, providerById } from './providers'
import { checkpointDiff, dismissCheckpoint, listCheckpoints, restoreCheckpoint } from './checkpoints'
import { gitCommit, gitDiff, gitInit, gitPull, gitPush, gitStage, gitStageAll, gitStatus, gitUnstage } from './git'
import { killAllTerminals, killTerminal, setTerminalHandlers, startTerminal, writeTerminal } from './terminal'
import { isInside, stopAllBackground } from './tools'
import { resetStats, usageData } from './store'
import { codebaseContext, codebaseStatus, indexCodebase, searchCodebase } from './codebase'
import { detectDevScripts, devServerState, openDevPreview, previewContext, setDevServerHandler, startDevServer, stopDevServer } from './devserver'
import {
  addDbConnection, apiClientState, dbQuery, dbSchema, listDbConnections, listEnvFiles,
  readEnv, removeDbConnection, revealEnv, runApiRequest, saveApiClient, setDbWriteEnabled, setEnv,
} from './data'
import type { ApiClientState, ApiRequestDef, ConnectorInfo, DbKind, EvalSuite, KanbanCard, LabWorkflow, ScheduledTask } from '../shared/types'
import { analyzeBinary, extractIocs } from './binary'
import { HARDENING, TOPICS } from './secknowledge'
import { LIFE_PRESETS, loadLife, pdfInfo, saveLife } from './lifeos'
import { INSTANT_OPTIONS, instantHealth } from './instant'
import { freeAggregator, probeEndpoint } from './harness'
import { importSkillMd, modelsDevSync, ollamaDiscovery } from './compat'
import { detectOpenCode, exportToOpenCode, planPresetImport } from './opencode-import'
import { mergePresets } from '../shared/prompt-presets'
import { refreshCatalogs } from './catalogs'
import { computeGuidance, modelfile, modelCard, trainingConfig } from './foundry'
import { harnessUsage, islandStatus, voiceAvatarGuide } from './island'
import { addGoal, addTask, autonomySummary, awayReport, killSwitch, listTasks, setTaskStatus } from './autonomous'
import { MODEL_CARDS, abliterationGuide, hfFiles, hfSearch } from './modelhub'
import {
  importAiPlugin, importChatExport, importIdeConfigs,
  importPromptLibrary, mcpRegistrySearch,
} from './importers'
import {
  CAPABILITIES, autoBackup, fallbackChain, growthDashboard,
  hardware, healthCheck, selfHeal,
} from './resilience'
import {
  dailyNote, dataviewQuery, detectVaults, ensureVault, importFolder,
  ingestChat, ingestText, listNotes, vaultBackup, vaultDigest,
  vaultHealth, vaultRoot, vaultSearch, vaultTemplates,
} from './vault'
import {
  addMemory, consolidate, extractFromChat, growthMetrics,
  loadLearning, projectProfile, saveLearning, searchMemories,
} from './learning'
import {
  TEMPLATES, crashLog, githubPluginSearch, gpuInfo, loadThemes,
  ollamaModels, ollamaPull, saveTheme, vramEstimate,
} from './dx'
import {
  SYSTEM_PRESETS, diskCleanupScan, driversAndNetwork, duplicateFiles,
  forensicTimeline, phishingCheck, scheduledTasksOs, scrubMetadata,
  shredFile, startupItems, stegoCheck, totpCode, vaultExists, vaultSave, vaultUnlock,
} from './system'
import {
  CREATOR_PRESETS, aiText, deleteContact, deleteMacro, grammarCheck, invoiceHtml,
  listContacts, listMacros, saveContact, saveMacro,
} from './creator'
import { LAB_PRESETS, identifyHash, probePresets, sigmaTemplate, yaraTemplate } from './detect'
import {
  SCANNERS, cveDetail, cveSearch, loadWatchlist, probeScanners, saveWatchlist,
  sbom, setAccepted, vulnDashboard, watchlistCheck,
} from './vuln'
import { CHECKLISTS, LAB_TOOLS, parseScanXml, probeLabTools, runLabPreset } from './labtools'
import {
  asnInfo, blocklistCheck, commonCrawl, dnsLookup, dnsPropagation, dnssecCheck,
  emailFormatCheck, emailHealth, ipIntel, ipv6Forms, macVendor, pingHost,
  publicIpInfo, resolverBenchmark, siteIntel, speedTest, subnetCalc,
  subdomainDiscovery, tracerouteHost, typosquatCheck, waybackCdx,
} from './network'
import {
  CODING_AGENTS, FONT_PAIRS, designTokens, graphqlRequest, iconSearch,
  mqttProbe, portCheck, securityHeaders, sslCheck, uptimeCheck, wsTest,
} from './design'
import {
  contextInfo, deleteCouncilPreset, listCouncilPresets, runCouncil, saveCouncilPreset,
} from './council'
import type { CouncilPreset } from '../shared/types'
import {
  a11yAudit, abiDecode, abiEncode, cacheClear, cacheStats, clearQueue,
  collabState, learningMaterial, listQueue, listRouterRules, meetingNotes,
  newsDigest, queuePrompt, research, routeModel, saveRouterRules,
  startCollab, stopCollab, walletBalance,
} from './reach'
import type { RouterRule } from '../shared/types'
import {
  bumpVersion, bundleAnalysis, companionState, envDoctor, explainError,
  extractStrings, githubRelease, loadNotebook, loadTest, mockState,
  notebookIpynb, publishPackage, releaseNotes, replayRequest, runCell,
  saveNotebook, startCompanion, startMock, stopCompanion, stopMock,
  tailLog, translateLocale, webQuality, writeLocale,
} from './companion'
import type { MockRequest, Notebook, NotebookCell } from '../shared/types'
import {
  analyzeCsv, askDocs, createBackup, datasetJsonl, deleteSuite, deleteWorkflow,
  generateDoc, listBackups, listKanban, listSuites, listWorkflows, restoreBackup,
  runBenchmark, runWorkflow, saveKanban, saveSuite, saveWorkflow, workflowRuns,
  writeModelfile,
} from './lab'
import {
  autocomplete, dockerAction, dockerState, editorFiles, editorRead, editorWrite,
  listSsh, npmOutdated, npmUpdate, removeSsh, reviewDiff, saveSsh, securityScan, sshExec,
} from './quality'
import {
  callConnector, CONNECTOR_PRESETS, importOpenApi, listConnectors, removeConnector, saveConnector,
} from './connectors'
import {
  addScheduledTask, applyProfile, claimDueTasks, deleteProfile, detectTestRunner,
  exportBackup, importBackup, listProfiles, listScheduledTasks, recordTaskResult,
  removeScheduledTask, runParallel, runTests, saveProfile, updateScheduledTask,
} from './workflow'
import { checkForUpdate, installUpdate } from './update'

// Automated tests of the unpackaged app: isolated profile, and a window that
// stays hidden so it cannot be clicked by accident while the test drives it.
if (isDev && process.env.ABYSS_USER_DATA) app.setPath('userData', process.env.ABYSS_USER_DATA)
const HIDDEN_WINDOW = isDev && process.env.ABYSS_HIDE_WINDOW === '1'

const APP_ID = 'com.tokkyo.abysscode'
let mainWindow: BrowserWindow | null = null
let discoveredModels: string[] = []

// The interface is served from abyss://app/ instead of file://, so the
// file-protocol fuse can stay off and the CSP's 'self' means only the app.
const SCHEME = 'abyss'
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
}
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
])

function serveInterface(): void {
  const root = path.join(APP_ROOT, 'dist')
  protocol.handle(SCHEME, async request => {
    const url = new URL(request.url)
    const file = path.normalize(path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)))
    if (url.host !== 'app' || !file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 })
    try {
      const body = await fs.promises.readFile(file)
      return new Response(body, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function iconPath(logo: number): string {
  return path.join(RESOURCES, 'icons', `icon${logo}.png`)
}

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload)
}

let tray: Tray | null = null

function refreshTray(): void {
  const enabled = getSettings().trayEnabled
  if (!enabled && tray) {
    tray.destroy()
    tray = null
    return
  }
  if (!enabled || tray) return
  try {
    const icon = nativeImage.createFromPath(path.join(RESOURCES, 'icon.png')).resize({ width: 16, height: 16 })
    tray = new Tray(icon)
    tray.setToolTip('Wicked Abyss')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: tr('Abrir Wicked Abyss', 'Open Wicked Abyss'), click: () => { mainWindow?.show(); mainWindow?.focus() } },
      { type: 'separator' },
      { label: tr('Salir', 'Quit'), click: () => app.quit() },
    ]))
    tray.on('click', () => { mainWindow?.show(); mainWindow?.focus() })
  } catch (error) {
    logLine(`tray: ${(error as Error).message}`)
  }
}

const pendingApprovals = new Map<string, { requestId: string; name: string; chatId: string }>()
const busyChats = new Set<string>()

const emit = (event: AgentEvent) => {
  send('agent:event', event)
  if (event.type === 'approval') {
    pendingApprovals.set(event.requestId, { requestId: event.requestId, name: event.name, chatId: event.chatId })
  }
  if (event.type === 'approval-done') pendingApprovals.delete(event.requestId)
  if (event.type === 'busy') {
    if (event.busy) busyChats.add(event.chatId)
    else busyChats.delete(event.chatId)
  }
  // Finish notification (toast is renderer-side; OS notification + tray here).
  if (event.type === 'busy' && !event.busy && getSettings().notifyOnFinish) {
    if (getSettings().trayEnabled && Notification.isSupported()) {
      const chat = chats.load(event.chatId)
      new Notification({
        title: 'Wicked Abyss',
        body: tr(`Terminado: ${chat?.title || 'chat'}`, `Finished: ${chat?.title || 'chat'}`),
      }).show()
    }
  }
}

function createWindow(): void {
  const settings = getSettings()
  mainWindow = new BrowserWindow({
    title: 'Wicked Abyss',
    icon: nativeImage.createFromPath(iconPath(settings.logo)),
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 640,
    show: false,
    frame: false,
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(APP_ROOT, 'dist-electron', 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: isDev,
      spellcheck: false,
      backgroundThrottling: !HIDDEN_WINDOW,
    },
  })
  hardenWindow(mainWindow)

  mainWindow.once('ready-to-show', () => {
    if (!HIDDEN_WINDOW) return mainWindow?.show()
    // Off-screen and out of the taskbar: it still paints, so tests can take screenshots.
    mainWindow?.setSkipTaskbar(true)
    mainWindow?.setPosition(-20_000, -20_000)
    mainWindow?.showInactive()
  })
  const sendState = () => send('win:state', { maximized: mainWindow?.isMaximized() ?? false })
  mainWindow.on('maximize', sendState)
  mainWindow.on('unmaximize', sendState)
  mainWindow.on('closed', () => { mainWindow = null })

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    void mainWindow.loadURL(`${SCHEME}://app/index.html`)
  }
}

/** Only the app's own window may call into the main process. */
function trusted(event: IpcMainInvokeEvent): boolean {
  return Boolean(mainWindow) && event.sender === mainWindow!.webContents
}

function handle<A extends unknown[], R>(channel: string, fn: (...args: A) => R | Promise<R>): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!trusted(event)) throw new Error('Origen no permitido')
    return fn(...(args as A))
  })
}

async function refreshModels(): Promise<ModelInfo[]> {
  const key = getApiKey()
  if (key) {
    try {
      discoveredModels = await listModels(key)
    } catch {
      // keep the last list; the known catalog is always available
    }
  }
  // Live discovery: models actually served by keyless local servers and by
  // providers with a stored key join the curated catalog.
  const discoveredProvider: string[] = []
  await Promise.all(PROVIDERS
    .filter(p => p.wire === 'openai' && (['ollama','lmstudio','vllm','llamacpp','localai','jan','koboldcpp'].includes(p.id) || getProviderKey(p.id)))
    .map(async p => {
      try {
        const effective = effectiveProvider(p, providerOptions())
        const ids = await Promise.race([
          listProviderModels(effective, getProviderKey(p.id) ?? ''),
          new Promise<string[]>(resolve => setTimeout(() => resolve([]), 2_500)),
        ])
        for (const id of ids.slice(0, 200)) discoveredProvider.push(`${p.id}/${id}`)
      } catch { /* server not running: curated catalog still shows */ }
    }))
  return buildCatalog(discoveredModels, getSettings().model, discoveredProvider)
}

function registerIpc(): void {
  // window
  handle('win:minimize', () => mainWindow?.minimize())
  handle('win:toggle-maximize', () => {
    if (!mainWindow) return
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  handle('win:close', () => mainWindow?.close())
  handle('win:is-maximized', () => mainWindow?.isMaximized() ?? false)

  // embedded browser (DuckDuckGo), drawn over the right-hand panel
  handle('browser:set-bounds', (bounds: { x: number; y: number; width: number; height: number }) => {
    if (!bounds || typeof bounds.x !== 'number') return
    showBrowser(bounds)
  })
  handle('browser:hide', () => hideBrowser())
  handle('browser:navigate', (input: string) => browserNavigate(String(input ?? '')))
  handle('browser:go', (direction: 'back' | 'forward' | 'reload' | 'blank') => {
    if (direction === 'back' || direction === 'forward' || direction === 'reload' || direction === 'blank') browserGo(direction)
  })
  handle('browser:state', () => browserState())
  handle('browser:external', () => browserOpenExternal())

  // settings
  handle('settings:get', () => settingsView())
  handle('settings:update', async (patch: Partial<Settings>) => {
    const allowed: (keyof Settings)[] = ['language', 'logo', 'model', 'effort', 'access', 'customBaseUrl', 'fallbackModel', 'autoRotate', 'cloudflareAccountId', 'imageGenEnabled', 'a1111Url', 'comfyUrl', 'theme', 'ttsEnabled', 'whisperUrl', 'whisperModel', 'terminalEnabled', 'codebaseEnabled', 'embeddingModel', 'ollamaUrl', 'devServerEnabled', 'dbWritesEnabled', 'azureEndpoint', 'bedrockRegion', 'vertexProject', 'vertexLocation', 'notifyOnFinish', 'notifySound', 'trayEnabled', 'scheduledTasksEnabled', 'powerToolsEnabled', 'editorAutocompleteEnabled', 'autocompleteModel', 'companionEnabled', 'mockServerEnabled', 'routerEnabled', 'offlineMode', 'highContrast', 'dyslexiaFont', 'collabEnabled', 'networkToolsEnabled', 'reToolsEnabled', 'nvdApiKey', 'secKnowledgeEnabled', 'updateChannel', 'telemetryEnabled', 'learningEnabled', 'learningApprovalRequired', 'wicked730LearningEnabled', 'wicked730DataDir', 'obsidianVaultPath', 'uncensoredMode', 'uncensoredPrompt', 'promptPresets', 'activePromptPresetId', 'promptAssignments', 'agentMode', 'autonomousEnabled', 'autonomyLevel', 'operatorPolicy', 'infinityLoopGuard', 'infinityThreshold', 'infiniteContinuation', 'infiniteMaxSteps']
    const clean = Object.fromEntries(Object.entries(patch ?? {}).filter(([k]) => allowed.includes(k as keyof Settings)))
    const before = getSettings()
    updateSettings(clean)
    const after = getSettings()
    if (after.logo !== before.logo) mainWindow?.setIcon(nativeImage.createFromPath(iconPath(after.logo)))
    if (after.trayEnabled !== before.trayEnabled) refreshTray()
    // Plugin load errors are written in the language active when they were read.
    if (after.language !== before.language) await reloadPlugins()
    return settingsView()
  })

  handle('library:pick', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, { properties: ['openDirectory'] })
    if (result.canceled || !result.filePaths[0]) return settingsView()
    if (!fs.existsSync(path.join(result.filePaths[0], 'catalog.json'))) return settingsView()
    updateSettings({ libraryPath: result.filePaths[0] })
    return settingsView()
  })
  handle('library:info', () => ({ path: libraryRoot() }))

  handle('skills:add', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, { properties: ['openDirectory'] })
    if (!result.canceled && result.filePaths[0]) addSkillsFrom(result.filePaths[0])
    return settingsView()
  })
  handle('skills:set-enabled', (id: string, enabled: boolean) => {
    setSkillEnabled(String(id), Boolean(enabled))
    return settingsView()
  })
  handle('skills:remove', (id: string) => {
    removeSkill(String(id))
    return settingsView()
  })

  handle('pc:info', () => ({ ...detectPc(), ...cacheInfo() }))
  handle('pc:optimize', () => {
    optimizeForThisPc()
    return settingsView()
  })
  handle('pc:clear-cache', () => clearCache())
  handle('update:check', () => checkForUpdate())
  handle('update:install', () => installUpdate())

  handle('key:set', async (raw: string) => {
    const key = typeof raw === 'string' ? raw.trim() : ''
    if (!/^[\x21-\x7e]{16,200}$/.test(key)) return { ok: false, error: tr('Esa clave no tiene un formato válido.', 'That key does not have a valid format.') }
    try {
      discoveredModels = await listModels(key)
    } catch (error) {
      // Only a rejected key blocks the connection; a network hiccup should not.
      if (error instanceof ApiError && error.code === 'AUTH') return { ok: false, error: error.message }
    }
    setApiKey(key)
    return { ok: true, settings: settingsView() }
  })
  handle('key:clear', () => {
    setApiKey(null)
    discoveredModels = []
    return settingsView()
  })
  handle('key:set-provider', async (providerId: string, raw: string) => {
    const provider = providerById(String(providerId))
    if (!provider) return { ok: false, error: 'Unknown provider' }
    const key = typeof raw === 'string' ? raw.trim() : ''
    if (!/^[\x21-\x7e]{8,300}$/.test(key)) return { ok: false, error: tr('Esa clave no tiene un formato válido.', 'That key does not have a valid format.') }
    if (provider.wire === 'openai' && !provider.keyless) {
      try {
        await listProviderModels(effectiveProvider(provider, providerOptions()), key)
      } catch (error) {
        if (error instanceof ApiError && error.code === 'AUTH') return { ok: false, error: error.message }
      }
    }
    setProviderKey(provider.id, key)
    return { ok: true, settings: settingsView() }
  })
  handle('key:clear-provider', (providerId: string) => {
    const provider = providerById(String(providerId))
    if (provider) setProviderKey(provider.id, null)
    return settingsView()
  })
  handle('models:list', () => refreshModels())

  // workspace
  handle('workspace:pick', async () => {
    if (!mainWindow) return settingsView()
    const result = await dialog.showOpenDialog(mainWindow, {
      title: tr('Elige la carpeta de trabajo', 'Choose the working folder'),
      defaultPath: workspaceOf(getSettings()),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (!result.canceled && result.filePaths[0]) updateSettings({ workspace: result.filePaths[0] })
    return settingsView()
  })
  handle('workspace:open', (dir?: string) => {
    const target = typeof dir === 'string' && dir ? dir : workspaceOf(getSettings())
    fs.mkdirSync(target, { recursive: true })
    return shell.openPath(target)
  })

  // chats
  handle('chats:list', () => chats.listChats())
  handle('chats:get', (id: string) => chats.load(id))
  handle('chats:create', (mode: ChatMode) => chats.create(mode === 'build-plugin' ? 'build-plugin' : 'chat', workspaceOf(getSettings())))
  handle('chats:delete', (id: string) => {
    agent.stop(id)
    chats.remove(id)
    return chats.listChats()
  })
  handle('chats:rename', (id: string, title: string) => chats.rename(id, String(title ?? '')))
  handle('chats:branch', (id: string) => chats.branch(String(id)))
  handle('chats:search', (query: string) => chats.searchChats(String(query ?? '')))
  handle('chats:export', async (id: string, format: 'markdown' | 'json') => {
    const text = chats.exportChat(String(id), format === 'json' ? 'json' : 'markdown')
    if (text === null) return { ok: false, error: tr('Ese chat no existe.', 'That chat does not exist.') }
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: `abysscode-chat.${format === 'json' ? 'json' : 'md'}`,
      filters: [{ name: format === 'json' ? 'JSON' : 'Markdown', extensions: [format === 'json' ? 'json' : 'md'] }],
    })
    if (result.canceled || !result.filePath) return { ok: false, error: '' }
    fs.writeFileSync(result.filePath, text)
    return { ok: true, path: result.filePath }
  })
  handle('chats:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow!, {
      properties: ['openFile'],
      filters: [{ name: 'Wicked Abyss chat JSON', extensions: ['json'] }],
    })
    if (result.canceled || !result.filePaths[0]) return { ok: false, error: '' }
    const chat = chats.importChat(fs.readFileSync(result.filePaths[0], 'utf8'))
    return chat ? { ok: true, chat } : { ok: false, error: tr('No es un chat de Wicked Abyss válido.', 'Not a valid Wicked Abyss chat file.') }
  })

  // agent
  handle('agent:send', (chatId: string, input: SendInput) => {
    if (agent.isBusy(chatId)) return { ok: false, error: tr('Este chat ya está trabajando.', 'This chat is already working.') }
    agent.send(chatId, input, emit).catch(error => {
      emit({ type: 'notice', chatId, notice: { type: 'error', afterIndex: Number.MAX_SAFE_INTEGER, message: (error as Error).message } })
    })
    return { ok: true }
  })
  handle('agent:stop', (chatId: string) => agent.stop(chatId))
  handle('agent:approve', (requestId: string, decision: ApprovalDecision) => {
    if (decision === 'allow' || decision === 'allow-chat' || decision === 'deny') agent.approve(requestId, decision)
  })

  // plugins
  handle('plugins:list', () => plugins().map(pluginInfo))
  handle('plugins:errors', () => pluginLoadErrors())
  handle('plugins:set-enabled', (id: string, enabled: boolean) => {
    setPluginEnabled(id, Boolean(enabled))
    return plugins().map(pluginInfo)
  })
  handle('plugins:install', (code: string) => installPlugin(String(code ?? '')))
  handle('plugins:import', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: tr('Cargar plugin de Wicked Abyss', 'Load Wicked Abyss plugin'),
      filters: [{ name: tr('Plugin de Wicked Abyss', 'Wicked Abyss plugin'), extensions: ['lua'] }],
      properties: ['openFile'],
    })
    if (result.canceled || !result.filePaths[0]) return null
    return installPlugin(fs.readFileSync(result.filePaths[0], 'utf8'))
  })
  handle('plugins:remove', async (id: string) => {
    await removePlugin(id)
    return plugins().map(pluginInfo)
  })
  handle('plugins:open-folder', () => shell.openPath(userPluginDir()))
  handle('plugins:autoprompt', () => buildPluginAutoprompt())
  handle('plugins:scaffold', (name: string, kind: 'behavior' | 'subagent') =>
    scaffoldPlugin(String(name ?? ''), kind === 'subagent' ? 'subagent' : 'behavior'))
  handle('plugins:set-setting', (id: string, key: string, value: string) => {
    setPluginSetting(String(id), String(key), String(value ?? ''))
    return plugins().map(pluginInfo)
  })

  handle('island:status', () => islandStatus())
  handle('island:harness-usage', () => harnessUsage())
  handle('island:voice-avatar', () => voiceAvatarGuide())
  handle('auto:tasks', () => listTasks())
  handle('auto:add', (goal: string) => addTask(goal))
  handle('auto:status', (id: string, status: string, note: string) =>
    setTaskStatus(id, status as 'queued' | 'running' | 'paused' | 'done' | 'failed', note))
  handle('auto:kill', () => killSwitch())
  handle('auto:goal', (goal: string) => addGoal(goal))
  handle('auto:report', () => awayReport())
  handle('auto:summary', () => autonomySummary())
  handle('foundry:config', (tool: string, base: string) => trainingConfig(tool, base))
  handle('foundry:modelfile', (base: string) => modelfile(base))
  handle('foundry:model-card', (version: string, base: string) => modelCard(version, base))
  handle('foundry:compute', (paramsB: number) => computeGuidance(paramsB))
  handle('catalogs:refresh', () => refreshCatalogs())
  handle('compat:models-dev', () => modelsDevSync())
  handle('compat:skill-import', (folder: string) => importSkillMd(folder))
  handle('compat:ollama-discovery', () => ollamaDiscovery())
  handle('compat:opencode-detect', () => {
    const found = detectOpenCode(getSettings().workspace ?? undefined)
    return [
      `OpenCode sources: ${found.sources.join(', ') || 'none found'}`,
      `Agents/commands/instructions as presets: ${found.presets.map(p => p.name).join(', ') || 'none'}`,
      `Providers: ${found.providers.join(', ') || 'none'} · Models: ${found.models.join(', ') || 'none'}`,
      `MCP servers: ${found.mcpServers.map(m => m.name).join(', ') || 'none'} · Skills: ${found.skills.map(s => s.name).join(', ') || 'none'}`,
      `Theme: ${found.theme || 'default'} · Keybinds: ${Object.keys(found.keybinds).length} · Permissions: ${Object.keys(found.permissions).join(', ') || 'default'}`,
      ...found.notes,
    ].join('\n')
  })
  handle('compat:opencode-import', () => {
    const settings = getSettings()
    const found = detectOpenCode(settings.workspace ?? undefined)
    if (found.presets.length === 0) return 'No OpenCode prompts/agents/commands found to import. ' + found.notes.join(' ')
    // Backup settings before import; existing prompts are never overwritten.
    const backupDir = userPath('backups')
    fs.mkdirSync(backupDir, { recursive: true })
    const backupFile = path.join(backupDir, `settings-before-opencode-import-${Date.now()}.json`)
    fs.writeFileSync(backupFile, JSON.stringify(settings, null, 2))
    const plan = planPresetImport(settings.promptPresets, found.presets)
    updateSettings({
      promptPresets: [...settings.promptPresets, ...plan.added],
      promptAssignments: { ...found.assignments, ...settings.promptAssignments },
    })
    return `Imported ${plan.added.length} OpenCode presets (${plan.skipped.length} already present, skipped). Backup: ${backupFile}. MCP: ${found.mcpServers.map(m => m.name).join(', ') || 'none'} (add via MCP presets). Skills found: ${found.skills.length}.`
  })
  handle('compat:opencode-export', () => {
    const settings = getSettings()
    const { config, files } = exportToOpenCode(mergePresets(settings.promptPresets))
    return JSON.stringify({ 'opencode.json': config, files }, null, 2)
  })
  handle('harness:probe', (baseUrl: string, apiKey: string) => probeEndpoint(baseUrl, apiKey))
  handle('harness:free', () => freeAggregator())
  handle('instant:options', () => INSTANT_OPTIONS)
  handle('instant:health', () => instantHealth())

  // uncensored model hub
  handle('models:hf-search', (query: string) => hfSearch(query))
  handle('models:hf-files', (repo: string) => hfFiles(repo))
  handle('models:cards', () => MODEL_CARDS)
  handle('models:abliteration-guide', () => abliterationGuide())

  // ai ecosystem importers
  handle('import:chat-export', (file: string) => importChatExport(file))
  handle('import:prompt-library', (file: string) => importPromptLibrary(file))
  handle('import:ai-plugin', (url: string) => importAiPlugin(url))
  handle('import:ide-configs', () => importIdeConfigs(getSettings().workspace ?? process.cwd()))
  handle('import:mcp-registry', (query: string) => mcpRegistrySearch(query))

  // out-of-the-box + resilience
  handle('resilience:hardware', () => hardware())
  handle('resilience:health', () => healthCheck())
  handle('resilience:fallback', () => fallbackChain())
  handle('resilience:self-heal', () => selfHeal())
  handle('resilience:backup', () => autoBackup())
  handle('resilience:capabilities', () => CAPABILITIES)
  handle('resilience:growth', () => growthDashboard())

  // obsidian vault deep integration
  handle('vault:detect', () => ({ vaults: detectVaults(), current: vaultRoot() }))
  handle('vault:ensure', () => ensureVault())
  handle('vault:health', () => vaultHealth())
  handle('vault:notes', () => listNotes().map(n => ({ file: n.file, title: n.title, tags: n.tags, mtime: n.mtime })))
  handle('vault:search', (query: string) => vaultSearch(String(query ?? '')))
  handle('vault:ingest-chat', (chatId: string) => ingestChat(String(chatId)))
  handle('vault:ingest', (kind: string, title: string, body: string) =>
    ingestText(String(kind), String(title), String(body)))
  handle('vault:daily', (text: string) => dailyNote(String(text)))
  handle('vault:digest', () => vaultDigest())
  handle('vault:backup', () => vaultBackup())
  handle('vault:templates', () => vaultTemplates())
  handle('vault:dataview', (expression: string) => dataviewQuery(String(expression ?? '')))
  handle('vault:import', (dir: string, kind: string) => importFolder(String(dir), String(kind || 'markdown')))

  // self-improving learning system
  handle('learning:state', () => loadLearning())
  handle('learning:save', (state: never) => saveLearning(state))
  handle('learning:add', (input: never) => addMemory(input))
  handle('learning:search', (query: string) => searchMemories(String(query ?? '')))
  handle('learning:consolidate', () => consolidate())
  handle('learning:extract', async (chatId: string) => {
    try { return { ok: true, text: await extractFromChat(String(chatId)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('learning:project', (dir: string) => projectProfile(wsOf(dir)))
  handle('learning:metrics', () => growthMetrics())

  // developer experience + marketplaces
  handle('dx:ollama-models', () => ollamaModels())
  handle('dx:ollama-pull', async (model: string) => {
    try { return { ok: true, text: await ollamaPull(String(model)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('dx:gpu', () => gpuInfo())
  handle('dx:vram', (paramsB: number, quant: string) => vramEstimate(Number(paramsB) || 7, String(quant)))
  handle('dx:templates', () => TEMPLATES)
  handle('dx:themes', () => loadThemes())
  handle('dx:theme-save', (theme: never) => saveTheme(theme))
  handle('dx:plugin-search', async (query: string) => {
    try { return { ok: true, results: await githubPluginSearch(String(query)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('dx:crash-log', () => crashLog())

  // productivity / life OS
  handle('life:load', () => loadLife())
  handle('life:save', (data: never) => saveLife(data))
  handle('life:presets', () => LIFE_PRESETS)
  handle('life:pdf-info', (file: string) => {
    try { return { ok: true, text: pdfInfo(String(file)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })

  // system + privacy + AI infra
  handle('system:run', async (action: string, dir: string, value: string) => {
    try {
      switch (action) {
        case 'startup': return { ok: true, text: await startupItems() }
        case 'tasks': return { ok: true, text: await scheduledTasksOs() }
        case 'cleanup': return { ok: true, text: await diskCleanupScan(wsOf(dir)) }
        case 'duplicates': return { ok: true, text: duplicateFiles(wsOf(dir)) }
        case 'drivers': return { ok: true, text: await driversAndNetwork() }
        case 'timeline': return { ok: true, text: forensicTimeline(wsOf(dir)) }
        case 'scrub': return { ok: true, text: scrubMetadata(String(value)) }
        case 'stego': return { ok: true, text: stegoCheck(String(value)) }
        case 'shred': return { ok: true, text: shredFile(String(value)) }
        case 'phishing': return { ok: true, text: phishingCheck(String(value)) }
        default: return { ok: false, error: `Unknown action ${action}` }
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('system:presets', () => SYSTEM_PRESETS)
  handle('system:vault-exists', () => vaultExists())
  handle('system:vault-unlock', (password: string) => {
    try { return { ok: true, data: vaultUnlock(String(password)) } }
    catch { return { ok: false, error: 'Wrong password or corrupted vault.' } }
  })
  handle('system:vault-save', (password: string, data: never) => vaultSave(String(password), data))
  handle('system:totp', (secret: string) => totpCode(String(secret)))

  // creator + business
  handle('creator:presets', () => CREATOR_PRESETS)
  handle('creator:macros', () => listMacros())
  handle('creator:macro-save', (macro: never) => saveMacro(macro))
  handle('creator:macro-delete', (id: string) => deleteMacro(String(id)))
  handle('creator:contacts', () => listContacts())
  handle('creator:contact-save', (contact: never) => saveContact(contact))
  handle('creator:contact-delete', (id: string) => deleteContact(String(id)))
  handle('creator:invoice', (input: never) => invoiceHtml(input))
  handle('creator:grammar', (text: string) => grammarCheck(String(text ?? '')))
  handle('creator:ai', async (system: string, prompt: string) => {
    try { return { ok: true, text: await aiText(String(system), String(prompt)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })

  // security knowledge + detection (educational/defensive)
  handle('seck:topics', () => TOPICS)
  handle('seck:hardening', () => HARDENING)
  handle('seck:presets', () => LAB_PRESETS)
  handle('seck:probe', () => probePresets())
  handle('seck:hash', (value: string) => identifyHash(String(value ?? '')))
  handle('seck:sigma', (title: string, process: string, contains: string) =>
    sigmaTemplate(String(title ?? ''), String(process ?? ''), String(contains ?? '')))
  handle('seck:yara', (name: string, strings: string[]) =>
    yaraTemplate(String(name ?? ''), Array.isArray(strings) ? strings.map(String) : []))

  // vulnerability intelligence (defensive)
  handle('vuln:cve', async (id: string) => {
    try { return { ok: true, detail: await cveDetail(String(id)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('vuln:search', async (keyword: string) => {
    try { return { ok: true, results: await cveSearch(String(keyword)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('vuln:dashboard', async (dir: string) => {
    try { return { ok: true, findings: await vulnDashboard(wsOf(dir)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('vuln:sbom', (dir: string, format: 'cyclonedx' | 'spdx') => sbom(wsOf(dir), format))
  handle('vuln:accept', (id: string, note: string | null) => setAccepted(String(id), note))
  handle('vuln:scanners', () => SCANNERS)
  handle('vuln:probe-scanners', () => probeScanners())
  handle('vuln:watchlist', () => loadWatchlist())
  handle('vuln:watchlist-save', (items: string[]) => saveWatchlist(Array.isArray(items) ? items.map(String) : []))
  handle('vuln:watchlist-check', () => watchlistCheck())

  // lab analysis (own systems / lab / CTF, off by default)
  handle('relab:analyze', (file: string) => {
    try { return { ok: true, report: analyzeBinary(String(file)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('relab:iocs', (text: string) => extractIocs(String(text ?? '')))
  handle('relab:tools', () => LAB_TOOLS)
  handle('relab:probe', () => probeLabTools())
  handle('relab:run', async (command: string, args: string[]) => {
    try { return { ok: true, text: await runLabPreset(String(command), Array.isArray(args) ? args.map(String) : []) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('relab:parse-scan', (xml: string) => parseScanXml(String(xml ?? '')))
  handle('relab:checklists', () => CHECKLISTS)

  // network intelligence
  handle('network:run', async (action: string, value: string) => {
    const v = String(value ?? '').trim()
    try {
      switch (action) {
        case 'dns': return { ok: true, text: await dnsLookup(v) }
        case 'propagation': return { ok: true, text: await dnsPropagation(v) }
        case 'dnssec': return { ok: true, text: await dnssecCheck(v) }
        case 'email': return { ok: true, text: await emailHealth(v) }
        case 'email-format': return { ok: true, text: await emailFormatCheck(v) }
        case 'subdomains': return { ok: true, text: await subdomainDiscovery(v) }
        case 'typosquat': return { ok: true, text: await typosquatCheck(v) }
        case 'resolvers': return { ok: true, text: await resolverBenchmark() }
        case 'ip': return { ok: true, text: await ipIntel(v) }
        case 'asn': return { ok: true, text: await asnInfo(v) }
        case 'blocklist': return { ok: true, text: await blocklistCheck(v) }
        case 'subnet': return { ok: true, text: subnetCalc(v) }
        case 'ipv6': return { ok: true, text: ipv6Forms(v) }
        case 'mac': return { ok: true, text: await macVendor(v) }
        case 'public-ip': return { ok: true, text: await publicIpInfo() }
        case 'speed': return { ok: true, text: await speedTest() }
        case 'ping': return { ok: true, text: await pingHost(v) }
        case 'traceroute': return { ok: true, text: await tracerouteHost(v) }
        case 'site': return { ok: true, text: await siteIntel(v) }
        case 'wayback': return { ok: true, text: await waybackCdx(v) }
        case 'commoncrawl': return { ok: true, text: await commonCrawl(v) }
        default: return { ok: false, error: `Unknown action ${action}` }
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  // design + dev tools
  handle('design:agents', () => CODING_AGENTS)
  handle('design:icons', async (query: string) => ({ icons: (await iconSearch(String(query))).icons }))
  handle('design:fonts', () => FONT_PAIRS)
  handle('design:tokens', (dir: string) => designTokens(wsOf(dir)))
  handle('design:graphql', async (input: { url: string; query: string; variables?: string; headers?: string }) => {
    try { return { ok: true, ...(await graphqlRequest(input)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('design:ws', (url: string, message: string) => wsTest(String(url), String(message ?? '')))
  handle('design:mqtt', (host: string, port: number, topic: string) =>
    mqttProbe(String(host || 'broker.hivemq.com'), Number(port) || 1883, String(topic || '#')))
  handle('design:ssl', async (host: string) => {
    try { return { ok: true, info: await sslCheck(String(host).replace(/^https?:\/\//, '').split('/')[0] ?? '') } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('design:headers', async (url: string) => {
    try { return { ok: true, result: await securityHeaders(String(url)) } }
    catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) } }
  })
  handle('design:uptime', (url: string) => uptimeCheck(String(url)))
  handle('design:ports', (host: string, ports: number[]) =>
    portCheck(String(host || '127.0.0.1'), Array.isArray(ports) ? ports.map(Number) : []))

  // council + context portability
  handle('council:context-info', (chatId: string, model: string) => {
    const chat = chats.load(String(chatId))
    return chat ? contextInfo(chat, String(model || getSettings().model)) : null
  })
  handle('council:run', async (input: {
    chatId?: string; dir: string; question: string; models: string[]
    judgeModel?: string; debateRounds?: number
  }) => {
    try {
      return {
        ok: true,
        result: await runCouncil({
          chatId: input.chatId,
          question: String(input.question ?? ''),
          models: Array.isArray(input.models) ? input.models.map(String) : [],
          judgeModel: input.judgeModel,
          debateRounds: input.debateRounds,
          workspace: wsOf(input.dir),
        }),
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('council:presets', () => listCouncilPresets())
  handle('council:preset-save', (preset: CouncilPreset) => saveCouncilPreset(preset))
  handle('council:preset-delete', (id: string) => deleteCouncilPreset(String(id)))

  // reach: router, research, meeting, learning, crypto, collab
  const rwrap = async <T>(fn: () => Promise<T> | T) => {
    try {
      return { ok: true as const, value: await fn() }
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
    }
  }
  handle('reach:router-rules', () => listRouterRules())
  handle('reach:router-save', (rules: RouterRule[]) => saveRouterRules(Array.isArray(rules) ? rules : []))
  handle('reach:route', (prompt: string) => routeModel(String(prompt ?? '')))
  handle('reach:cache-stats', () => cacheStats())
  handle('reach:cache-clear', () => { cacheClear(); return cacheStats() })
  handle('reach:queue', () => listQueue())
  handle('reach:queue-add', (prompt: string) => queuePrompt(String(prompt ?? '')))
  handle('reach:queue-clear', () => { clearQueue(); return listQueue() })
  handle('reach:research', async (topic: string) => {
    const r = await rwrap(() => research(String(topic ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('reach:news', async () => {
    const r = await rwrap(() => newsDigest())
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('reach:meeting', async (audioBase64: string, mime: string) => {
    const r = await rwrap(() => meetingNotes(String(audioBase64 ?? ''), String(mime ?? 'audio/webm')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('reach:learning', async (dir: string, kind: 'tutorial' | 'quiz' | 'interview' | 'socratic', topic: string) => {
    const r = await rwrap(() => learningMaterial(wsOf(dir), kind, String(topic ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('reach:wallet', async (address: string) => {
    const r = await rwrap(() => walletBalance(String(address ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('reach:abi', (action: 'encode' | 'decode', types: string, values: string, data: string) => {
    try {
      return {
        ok: true,
        text: action === 'encode' ? abiEncode(String(types), String(values ?? '')) : abiDecode(String(types), String(data ?? '')),
      }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('reach:a11y-audit', (dir: string) => a11yAudit(wsOf(dir)))
  handle('reach:collab-state', () => collabState())
  handle('reach:collab-start', (snapshot: string) => startCollab(String(snapshot ?? '')))
  handle('reach:collab-stop', () => { stopCollab(); return collabState() })

  // studio: companion, notebook, quality, mock, load, release
  const swrap = async <T>(fn: () => Promise<T> | T) => {
    try {
      return { ok: true as const, value: await fn() }
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
    }
  }
  const companionHooks = {
    status: () => ({
      chats: chats.listChats().slice(0, 20).map(c => ({ id: c.id, title: c.title || 'Chat', busy: busyChats.has(c.id) })),
      approvals: [...pendingApprovals.values()],
    }),
    send: async (text: string) => {
      const chat = chats.create('chat', workspaceOf(getSettings()))
      chat.title = text.slice(0, 60)
      chats.save(chat)
      void agent.send(chat.id, { text, attachments: [] }, emit).catch(() => undefined)
      return { chatId: chat.id }
    },
    approve: (requestId: string, decision: 'allow' | 'deny') => agent.approve(requestId, decision),
  }
  handle('studio:companion-state', () => companionState())
  handle('studio:companion-start', () => startCompanion(companionHooks))
  handle('studio:companion-stop', () => { stopCompanion(); return companionState() })
  handle('studio:notebook', () => loadNotebook())
  handle('studio:notebook-save', (notebook: Notebook) => saveNotebook(notebook))
  handle('studio:notebook-run', async (dir: string, cell: NotebookCell) => {
    const r = await swrap(() => runCell(cell, wsOf(dir)))
    return r.ok ? { ok: true, output: r.value } : r
  })
  handle('studio:notebook-export', async (notebook: Notebook) => {
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: 'abysscode-notebook.ipynb',
      filters: [{ name: 'Jupyter notebook', extensions: ['ipynb'] }],
    })
    if (result.canceled || !result.filePath) return { ok: false, error: '' }
    fs.writeFileSync(result.filePath, notebookIpynb(notebook))
    return { ok: true, path: result.filePath }
  })
  handle('studio:web-quality', async (url: string) => {
    const r = await swrap(() => webQuality(String(url ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:bundle', async (dir: string) => {
    const r = await swrap(() => bundleAnalysis(wsOf(dir)))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:extract-strings', (dir: string) => extractStrings(wsOf(dir)))
  handle('studio:translate-locale', async (json: string, lang: string) => {
    const r = await swrap(() => translateLocale(String(json ?? ''), String(lang ?? 'es')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:write-locale', (dir: string, name: string, json: string) => {
    try {
      return { ok: true, path: writeLocale(wsOf(dir), String(name), String(json ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('studio:tail-log', (dir: string, file: string, filter: string) => {
    try {
      return { ok: true, text: tailLog(wsOf(dir), String(file), String(filter ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('studio:explain-error', async (text: string) => {
    const r = await swrap(() => explainError(String(text ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:env-doctor', () => envDoctor())
  handle('studio:mock-state', () => mockState())
  handle('studio:mock-start', (routes: { method: string; path: string; status: number; body: string }[]) =>
    startMock(Array.isArray(routes) ? routes : []))
  handle('studio:mock-stop', () => { stopMock(); return mockState() })
  handle('studio:mock-replay', async (request: MockRequest, target: string) => {
    const r = await swrap(() => replayRequest(request, String(target ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:load-test', async (url: string, concurrency: number, seconds: number) => {
    const r = await swrap(() => loadTest(String(url ?? ''), Number(concurrency) || 5, Number(seconds) || 5))
    return r.ok ? { ok: true, result: r.value } : r
  })
  handle('studio:bump-version', (dir: string, part: 'major' | 'minor' | 'patch') => {
    try {
      return { ok: true, version: bumpVersion(wsOf(dir), part) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('studio:release-notes', (dir: string) => releaseNotes(wsOf(dir)))
  handle('studio:github-release', async (dir: string, tag: string, notes: string) => {
    const r = await swrap(() => githubRelease(wsOf(dir), String(tag ?? ''), String(notes ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('studio:publish', async (dir: string, registry: 'npm' | 'pypi' | 'crates') => {
    const r = await swrap(() => publishPackage(wsOf(dir), registry))
    return r.ok ? { ok: true, text: r.value } : r
  })

  // agent lab
  handle('relab:workflows', () => listWorkflows())
  handle('relab:workflow-save', (workflow: LabWorkflow) => saveWorkflow(workflow))
  handle('relab:workflow-delete', (id: string) => deleteWorkflow(String(id)))
  handle('relab:workflow-run', async (dir: string, id: string, input: string) => {
    try {
      return { ok: true, run: await runWorkflow(String(id), String(input ?? ''), wsOf(dir)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:workflow-runs', () => workflowRuns())
  handle('relab:suites', () => listSuites())
  handle('relab:suite-save', (suite: EvalSuite) => saveSuite(suite))
  handle('relab:suite-delete', (id: string) => deleteSuite(String(id)))
  handle('relab:benchmark', async (dir: string, suiteId: string, models: string[]) => {
    try {
      return { ok: true, rows: await runBenchmark(String(suiteId), Array.isArray(models) ? models.map(String) : [], wsOf(dir)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:dataset-export', async () => {
    const text = datasetJsonl()
    if (!text) return { ok: false, error: tr('No hay chats con suficientes mensajes.', 'No chats with enough messages.') }
    const result = await dialog.showSaveDialog(mainWindow!, {
      defaultPath: 'abysscode-dataset.jsonl',
      filters: [{ name: 'JSONL', extensions: ['jsonl'] }],
    })
    if (result.canceled || !result.filePath) return { ok: false, error: '' }
    fs.writeFileSync(result.filePath, text)
    return { ok: true, path: result.filePath, lines: text.split('\n').length }
  })
  handle('relab:modelfile', (dir: string, name: string, base: string, system: string, temperature: number) => {
    try {
      return { ok: true, path: writeModelfile(wsOf(dir), String(name), String(base), String(system), Number(temperature)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:kanban', () => listKanban())
  handle('relab:kanban-save', (cards: KanbanCard[]) => saveKanban(Array.isArray(cards) ? cards : []))
  handle('relab:backups', (dir: string) => listBackups(wsOf(dir)))
  handle('relab:backup-create', async (dir: string) => {
    try {
      return { ok: true, backup: await createBackup(wsOf(dir)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:backup-restore', async (dir: string, name: string) => {
    try {
      return { ok: true, restored: await restoreBackup(wsOf(dir), String(name)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:ask-docs', async (dir: string, folder: string, question: string) => {
    try {
      return { ok: true, text: await askDocs(wsOf(dir), String(folder ?? '.'), String(question ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:analyze-csv', (dir: string, file: string) => {
    try {
      return { ok: true, text: analyzeCsv(wsOf(dir), String(file)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('relab:generate-doc', async (dir: string, kind: 'readme' | 'changelog' | 'api' | 'architecture') => {
    try {
      return { ok: true, text: await generateDoc(wsOf(dir), kind) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  // editor + code quality
  const qwrap = async <T>(fn: () => Promise<T> | T) => {
    try {
      return { ok: true as const, value: await fn() }
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
    }
  }
  handle('quality:files', (dir: string) => editorFiles(wsOf(dir)))
  handle('quality:read', async (dir: string, file: string) => {
    const r = await qwrap(() => editorRead(wsOf(dir), String(file)))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('quality:write', async (dir: string, file: string, text: string) => {
    const r = await qwrap(() => editorWrite(wsOf(dir), String(file), String(text ?? '')))
    return r.ok ? { ok: true } : r
  })
  handle('quality:autocomplete', async (file: string, prefix: string, suffix: string) => {
    const r = await qwrap(() => autocomplete(String(file), String(prefix ?? ''), String(suffix ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('quality:review', async (dir: string) => {
    const r = await qwrap(() => reviewDiff(wsOf(dir)))
    return r.ok ? { ok: true, findings: r.value } : r
  })
  handle('quality:security-scan', (dir: string) => securityScan(wsOf(dir)))
  handle('quality:outdated', (dir: string) => npmOutdated(wsOf(dir)))
  handle('quality:update-package', async (dir: string, name: string) => {
    const r = await qwrap(() => npmUpdate(wsOf(dir), String(name)))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('quality:docker', (dir: string) => dockerState(wsOf(dir)))
  handle('quality:docker-action', async (dir: string, action: 'start' | 'stop' | 'restart' | 'logs', id: string) => {
    const r = await qwrap(() => dockerAction(wsOf(dir), action, String(id)))
    return r.ok ? { ok: true, text: r.value } : r
  })
  handle('quality:ssh-list', () => listSsh())
  handle('quality:ssh-save', (input: { name: string; host: string; user: string; port: number; keyPath: string; remoteDir: string }) => {
    try {
      return { ok: true, list: saveSsh(input) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('quality:ssh-remove', (id: string) => removeSsh(String(id)))
  handle('quality:ssh-exec', async (id: string, command: string) => {
    const r = await qwrap(() => sshExec(String(id), String(command ?? '')))
    return r.ok ? { ok: true, text: r.value } : r
  })

  // toolbox: connector catalog + builder
  handle('toolbox:presets', () => CONNECTOR_PRESETS)
  handle('toolbox:connectors', () => listConnectors())
  handle('toolbox:connector-save', (input: {
    id?: string; name: string; baseUrl: string; auth: ConnectorInfo['auth']
    authHeader?: string; key?: string; endpoints?: ConnectorInfo['endpoints']
  }) => {
    try {
      return { ok: true, list: saveConnector(input) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('toolbox:connector-remove', (id: string) => removeConnector(String(id)))
  handle('toolbox:connector-call', async (name: string, method: string, path: string, body?: string) => {
    try {
      const result = await callConnector(String(name), String(method ?? 'GET'), String(path ?? '/'), String(body ?? ''))
      return { ok: true, ...result }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('toolbox:openapi-import', async (specUrl: string, name: string, key: string) => {
    try {
      return { ok: true, list: await importOpenApi(String(specUrl ?? ''), String(name ?? ''), String(key ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })

  // @file mentions: list + read workspace files for the composer
  handle('workspace:files', async (dir?: string) => {
    const root = typeof dir === 'string' && dir ? dir : workspaceOf(getSettings())
    const files = await fg('**/*', {
      cwd: root,
      ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**', '**/.next/**', '**/__pycache__/**'],
      dot: true,
      onlyFiles: true,
      suppressErrors: true,
    }).catch(() => [] as string[])
    return files.sort((a, b) => a.localeCompare(b)).slice(0, 3_000)
  })
  handle('workspace:read-file', async (dir: string, rel: string) => {
    const root = typeof dir === 'string' && dir ? dir : workspaceOf(getSettings())
    const file = path.resolve(root, String(rel ?? ''))
    if (!isInside(file, root)) return { ok: false, error: tr('Ese archivo está fuera de la carpeta de trabajo.', 'That file is outside the working folder.') }
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat?.isFile()) return { ok: false, error: tr('No existe ese archivo.', 'That file does not exist.') }
    if (stat.size > 512 * 1024) return { ok: false, error: tr('El archivo es demasiado grande para adjuntarlo (máx. 512 KB).', 'The file is too large to attach (max 512 KB).') }
    const buf = await fs.promises.readFile(file)
    if (buf.subarray(0, 8_000).includes(0)) return { ok: false, error: tr('Ese archivo es binario; no se puede adjuntar como texto.', 'That file is binary; it cannot be attached as text.') }
    return { ok: true, name: path.relative(root, file).split(path.sep).join('/'), data: buf.toString('utf8'), size: stat.size }
  })

  // voice: Whisper transcription for mic input (OpenAI-compatible endpoint)
  handle('voice:transcribe', async (base64: string, mimeType: string) => {
    const settings = getSettings()
    const audio = Buffer.from(String(base64 ?? ''), 'base64')
    if (audio.length === 0) return { ok: false, error: tr('No se grabó audio.', 'No audio was recorded.') }
    if (audio.length > 25 * 1024 * 1024) return { ok: false, error: tr('La grabación es demasiado larga (máx. 25 MB).', 'The recording is too long (max 25 MB).') }
    const form = new FormData()
    const ext = /mp4|m4a/.test(mimeType ?? '') ? 'm4a' : /ogg/.test(mimeType ?? '') ? 'ogg' : 'webm'
    form.append('file', new Blob([audio], { type: mimeType || 'audio/webm' }), `voice.${ext}`)
    form.append('model', settings.whisperModel || 'whisper-1')
    const key = getProviderKey('openai')
    try {
      const res = await fetch(`${settings.whisperUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: key ? { authorization: `Bearer ${key}` } : {},
        body: form,
        signal: AbortSignal.timeout(120_000),
      })
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 200)
        return {
          ok: false,
          error: res.status === 401 || res.status === 403
            ? tr('Whisper rechazó la clave. Pega tu clave de OpenAI en Ajustes → Conexión, o apunta la URL de Whisper a un servidor local.', 'Whisper rejected the key. Paste your OpenAI key in Settings → Connection, or point the Whisper URL at a local server.')
            : tr(`Whisper respondió ${res.status}: ${detail}`, `Whisper answered ${res.status}: ${detail}`),
        }
      }
      const data = await res.json() as { text?: string }
      return { ok: true, text: (data.text ?? '').trim() }
    } catch (error) {
      return { ok: false, error: tr(`No se pudo transcribir: ${(error as Error).message}`, `Could not transcribe: ${(error as Error).message}`) }
    }
  })

  // usage dashboard
  handle('usage:get', () => usageData())
  handle('usage:reset', () => resetStats())

  // terminal panel (off by default; see Settings.terminalEnabled)
  setTerminalHandlers(
    (id, chunk) => send('terminal:data', { id, chunk }),
    (id, code) => send('terminal:exit', { id, code }),
  )
  handle('terminal:start', (dir?: string) => {
    if (!getSettings().terminalEnabled) return { ok: false, error: 'disabled' }
    const cwd = typeof dir === 'string' && dir ? dir : workspaceOf(getSettings())
    return { ok: true, ...startTerminal(cwd) }
  })
  handle('terminal:input', (id: string, data: string) => writeTerminal(String(id), String(data ?? '')))
  handle('terminal:kill', (id: string) => killTerminal(String(id)))

  // git panel
  const gitCwd = (dir?: string) => (typeof dir === 'string' && dir ? dir : workspaceOf(getSettings()))
  handle('git:status', (dir?: string) => gitStatus(gitCwd(dir)))
  handle('git:diff', (dir: string, file: string, staged: boolean) => gitDiff(gitCwd(dir), String(file), Boolean(staged)))
  handle('git:stage', (dir: string, file: string) => gitStage(gitCwd(dir), String(file)))
  handle('git:unstage', (dir: string, file: string) => gitUnstage(gitCwd(dir), String(file)))
  handle('git:stage-all', (dir?: string) => gitStageAll(gitCwd(dir)))
  handle('git:commit', (dir: string, message: string) => gitCommit(gitCwd(dir), String(message ?? '')))
  handle('git:push', (dir?: string) => gitPush(gitCwd(dir)))
  handle('git:pull', (dir?: string) => gitPull(gitCwd(dir)))
  handle('git:init', (dir?: string) => gitInit(gitCwd(dir)))

  // checkpoints / diff review
  handle('checkpoints:list', (chatId: string) => listCheckpoints(String(chatId)))
  handle('checkpoints:diff', (chatId: string, id: string) => checkpointDiff(String(chatId), String(id)))
  handle('checkpoints:restore', (chatId: string, id: string, file?: string) =>
    restoreCheckpoint(String(chatId), String(id), file ? String(file) : undefined))
  handle('checkpoints:dismiss', (chatId: string, id: string) => dismissCheckpoint(String(chatId), String(id)))

  // codebase intelligence + dev preview
  const wsOf = (dir?: string) => (typeof dir === 'string' && dir ? dir : workspaceOf(getSettings()))
  handle('codebase:status', (dir?: string) => codebaseStatus(wsOf(dir)))
  handle('codebase:index', async (dir?: string) => {
    try {
      return { ok: true, status: await indexCodebase(wsOf(dir)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('codebase:search', (dir: string, query: string) => searchCodebase(wsOf(dir), String(query ?? ''), 10))
  handle('codebase:context', async (dir: string, query: string) => {
    try {
      return { ok: true, text: await codebaseContext(wsOf(dir), String(query ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  setDevServerHandler(state => send('dev:state', state))
  handle('dev:scripts', (dir?: string) => detectDevScripts(wsOf(dir)))
  handle('dev:state', () => devServerState())
  handle('dev:start', (dir: string, script: string) => {
    try {
      return { ok: true, state: startDevServer(wsOf(dir), String(script ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('dev:stop', () => stopDevServer())
  handle('dev:preview', () => {
    const result = openDevPreview()
    if (result.ok) send('browser:open', undefined)
    return result
  })
  handle('dev:context', (clear?: boolean) => previewContext(Boolean(clear)))

  // workflow: parallel runs, scheduled tasks, tests, backup, profiles
  handle('workflow:parallel', async (dir: string, prompt: string, models: string[]) => {
    try {
      return { ok: true, results: await runParallel(String(prompt ?? ''), Array.isArray(models) ? models.map(String) : [], wsOf(dir)) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:tasks', () => listScheduledTasks())
  handle('workflow:task-add', (name: string, cron: string, prompt: string, model: string) => {
    try {
      return { ok: true, tasks: addScheduledTask(String(name ?? ''), String(cron ?? ''), String(prompt ?? ''), String(model ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:task-update', (id: string, patch: Partial<ScheduledTask>) =>
    updateScheduledTask(String(id), { enabled: patch?.enabled, name: patch?.name, cron: patch?.cron, prompt: patch?.prompt, model: patch?.model }))
  handle('workflow:task-remove', (id: string) => removeScheduledTask(String(id)))
  handle('workflow:tests-detect', (dir?: string) => detectTestRunner(wsOf(dir)))
  handle('workflow:tests-run', (dir?: string) => runTests(wsOf(dir)))
  handle('workflow:backup-export', async (password: string) => {
    try {
      const text = exportBackup(String(password ?? ''))
      const result = await dialog.showSaveDialog(mainWindow!, {
        defaultPath: 'abysscode-backup.json',
        filters: [{ name: 'Wicked Abyss backup', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePath) return { ok: false, error: '' }
      fs.writeFileSync(result.filePath, text)
      return { ok: true, path: result.filePath }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:backup-import', async (password: string) => {
    try {
      const result = await dialog.showOpenDialog(mainWindow!, {
        properties: ['openFile'],
        filters: [{ name: 'Wicked Abyss backup', extensions: ['json'] }],
      })
      if (result.canceled || !result.filePaths[0]) return { ok: false, error: '' }
      importBackup(fs.readFileSync(result.filePaths[0], 'utf8'), String(password ?? ''))
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:profiles', () => listProfiles())
  handle('workflow:profile-save', (name: string) => {
    try {
      return { ok: true, profiles: saveProfile(String(name ?? '')) }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:profile-apply', (name: string) => {
    try {
      applyProfile(String(name ?? ''))
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) }
    }
  })
  handle('workflow:profile-delete', (name: string) => deleteProfile(String(name ?? '')))

  // data tools: databases, API client, .env manager
  const wrap = async <T>(fn: () => Promise<T> | T) => {
    try {
      return { ok: true as const, value: await fn() }
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
    }
  }
  handle('data:db-list', () => listDbConnections())
  handle('data:db-add', async (name: string, kind: DbKind, target: string) => {
    const result = await wrap(() => addDbConnection(String(name ?? ''), kind, String(target ?? '')))
    return result.ok ? { ok: true, list: result.value } : result
  })
  handle('data:db-remove', (id: string) => removeDbConnection(String(id)))
  handle('data:db-set-write', (id: string, enabled: boolean) => setDbWriteEnabled(String(id), Boolean(enabled)))
  handle('data:db-schema', async (dir: string, id: string) => {
    const result = await wrap(() => dbSchema(String(id), wsOf(dir)))
    return result.ok ? { ok: true, tables: result.value } : result
  })
  handle('data:db-query', async (dir: string, id: string, query: string) => {
    const result = await wrap(() => dbQuery(String(id), wsOf(dir), String(query ?? '')))
    return result.ok ? { ok: true, result: result.value } : result
  })
  handle('data:api-state', () => apiClientState())
  handle('data:api-save', (state: ApiClientState) => saveApiClient(state))
  handle('data:api-run', async (request: ApiRequestDef) => {
    const result = await wrap(() => runApiRequest(request))
    return result.ok ? { ok: true, response: result.value } : result
  })
  handle('data:env-files', (dir?: string) => listEnvFiles(wsOf(dir)))
  handle('data:env-read', (dir: string, name: string) => readEnv(wsOf(dir), String(name)))
  handle('data:env-reveal', (dir: string, name: string, key: string) => revealEnv(wsOf(dir), String(name), String(key)))
  handle('data:env-set', async (dir: string, name: string, key: string, value: string | null) => {
    const result = await wrap(() => setEnv(wsOf(dir), String(name), String(key), value === null ? null : String(value)))
    return result.ok ? { ok: true, entries: result.value } : result
  })

  // misc
  handle('prompt:quick', () => quickPrompt().text)
  handle('app:info', () => ({ version: app.getVersion(), userData: userPath() }))
  handle('app:open-external', (url: string) => {
    if (isAllowedExternal(url)) return shell.openExternal(url)
  })
}

process.on('uncaughtException', error => logLine(`error: ${error.stack ?? error.message}`))
process.on('unhandledRejection', reason => logLine(`promesa rechazada: ${reason instanceof Error ? reason.stack : String(reason)}`))

if (!refuseDebugLaunch()) {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
  } else {
    app.on('second-instance', () => {
      if (!mainWindow) return
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    })

    app.whenReady().then(async () => {
      app.setAppUserModelId(APP_ID)
      Menu.setApplicationMenu(null)
      hardenSession(session.defaultSession)
      serveInterface()
      ensureBundledSkills()
      await reloadPlugins()
      watchUserPlugins(() => send('plugins:changed', plugins().map(pluginInfo)))
      logLine(`Wicked Abyss ${app.getVersion()} · plugins: ${plugins().map(p => p.id).join(', ') || 'none'}`)
      for (const { file, error } of pluginLoadErrors()) logLine(`plugin con error ${path.basename(file)}: ${error}`)
      registerIpc()
      createWindow()
      refreshTray()
      // Scheduled agent tasks: check every 30s; master switch off by default.
      // Each run opens a fresh chat and goes through the normal approval rules.
      setInterval(() => {
        for (const task of claimDueTasks()) {
          const chat = chats.create('chat', workspaceOf(getSettings()))
          chat.title = task.name
          chats.save(chat)
          if (task.model) updateSettings({ model: task.model })
          agent.send(chat.id, { text: task.prompt, attachments: [] }, emit)
            .then(() => recordTaskResult(task.id, tr('Completada.', 'Completed.')))
            .catch(error => recordTaskResult(task.id, (error as Error).message))
        }
      }, 30_000)
      if (mainWindow) attachBrowser(mainWindow)
      void refreshModels()
    })

    app.on('window-all-closed', () => app.quit())
    app.on('before-quit', () => {
      stopCollab()
      stopCompanion()
      stopMock()
      agent.stopAll()
      killAllTerminals()
      stopDevServer()
      stopAllBackground()
      stopLocal()
      destroyBrowser()
      closeMcp()
    })
  }
}
