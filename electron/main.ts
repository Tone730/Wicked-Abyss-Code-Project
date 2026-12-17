import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, protocol, session, shell, type IpcMainInvokeEvent } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { resolveInterfaceFilePath } from './interface-file'
import type { AgentEvent, ApprovalDecision, ChatMode, ModelInfo, SendInput, Settings } from '../shared/types'
import * as agent from './agent'
import { closeMcp } from './mcp'
import { attachBrowser, browserGo, browserNavigate, browserOpenExternal, browserState, destroyBrowser, hideBrowser, showBrowser } from './browser'
import * as chats from './chats'
import { ApiError, listModels } from './deepseek'
import { fetchCliHubRegistry } from './cli-anything'
import { searchCliHubEntries, listCliHubCategories } from '../shared/cli-anything'
import { tr } from './i18n'
import { libraryRoot } from './library'
import { downloadLocalModel, installLocalRuntime, localDiagnostics, stopLocal } from './local'
import type { LocalRuntimeBackend } from '../shared/local-runtime'
import { cacheInfo, clearCache, detectPc, optimizeForThisPc } from './pc'
import { addSkillsFrom, ensureBundledSkills, removeSkill, setSkillEnabled } from './skills'
import { buildCatalog } from './models'
import { APP_ROOT, isDev, logLine, RESOURCES, userPath } from './paths'
import {
  installPlugin,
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
import { getApiKey, getSettings, setApiKey, settingsView, updateSettings, workspaceOf } from './settings'
import { setProviderCredential } from './provider-credentials'
import { normalizeCompatibleBaseUrl } from '../shared/provider-compat'
import { stopAllBackground } from './tools'
import { hashCaptureFile, isCaptureRunning, listCaptureInterfaces, readCaptureFile, startMetadataCapture, stopMetadataCapture } from './netcapture'
import { appendNetworkCaseNote, exportNetworkCasePackage, listNetworkCases, readNetworkCase, saveNetworkCase, verifyNetworkCase } from './network-case-store'
import { checkForUpdate, installUpdate } from './update'
import { atomicWriteProjectFile } from './project-file-write'
import { analyzeProjectInventory } from '../shared/project-inventory'

// Automated tests of the unpackaged app: isolated profile, and a window that
// stays hidden so it cannot be clicked by accident while the test drives it.
if (isDev && process.env.ABYSS_USER_DATA) app.setPath('userData', process.env.ABYSS_USER_DATA)
const HIDDEN_WINDOW = isDev && process.env.ABYSS_HIDE_WINDOW === '1'

const APP_ID = 'com.wickedai.desktop'
let mainWindow: BrowserWindow | null = null
let discoveredModels: string[] = []
const localModelDownloads = new Map<string, AbortController>()

// The interface is served from wickedai://app/ instead of file://, so the
// file-protocol fuse can stay off and the CSP's 'self' means only the app.
const SCHEME = 'wickedai'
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
    try {
      const url = new URL(request.url)
      if (url.host !== 'app') return new Response('Not found', { status: 404 })
      const file = resolveInterfaceFilePath(root, url.pathname)
      if (!file) return new Response('Not found', { status: 404 })
      const body = await fs.promises.readFile(file)
      return new Response(body, { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}

function iconPath(): string {
  return path.join(RESOURCES, 'icons', 'wicked-ai.ico')
}

function send(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send(channel, payload)
  }
}

const emit = (event: AgentEvent) => send('agent:event', event)

function createWindow(): void {
  const settings = getSettings()
  mainWindow = new BrowserWindow({
    title: 'Wicked AI',
    icon: nativeImage.createFromPath(iconPath()),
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
  return buildCatalog(discoveredModels, getSettings().model)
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
    const allowed: (keyof Settings)[] = ['language', 'logo', 'model', 'effort', 'access', 'providerMode', 'compatibleBaseUrl', 'compatibleModel', 'anthropicModel', 'geminiModel', 'xaiModel', 'xaiWebSearch', 'xaiXSearch']
    const clean = Object.fromEntries(Object.entries(patch ?? {}).filter(([k]) => allowed.includes(k as keyof Settings)))
    const before = getSettings()
    updateSettings(clean)
    const after = getSettings()
    if (after.logo !== before.logo) mainWindow?.setIcon(nativeImage.createFromPath(iconPath()))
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
    updateSettings({ providerMode: 'deepseek' })
    return { ok: true, settings: settingsView() }
  })
  handle('key:clear', () => {
    const activeProvider = getSettings().providerMode
    if (activeProvider === 'openai-compatible' || activeProvider === 'anthropic' || activeProvider === 'gemini' || activeProvider === 'xai') {
      setProviderCredential(activeProvider, null)
      updateSettings({ providerMode: 'deepseek' })
    } else {
      setApiKey(null)
    }
    discoveredModels = []
    return settingsView()
  })
  handle('compatible:key:set', (raw: { key?: string; baseUrl?: string; model?: string }) => {
    const key = typeof raw?.key === 'string' ? raw.key.trim() : ''
    const model = typeof raw?.model === 'string' ? raw.model.trim() : ''
    if (key.length < 8 || key.length > 4096 || /[\x00-\x1f\x7f]/u.test(key)) throw new Error('API key must contain 8–4096 printable characters.')
    if (!/^[a-zA-Z0-9._:/-]{1,200}$/u.test(model)) throw new Error('Enter a valid model identifier.')
    const baseUrl = normalizeCompatibleBaseUrl(String(raw?.baseUrl ?? ''))
    setProviderCredential('openai-compatible', key)
    updateSettings({ providerMode: 'openai-compatible', compatibleBaseUrl: baseUrl, compatibleModel: model })
    return settingsView()
  })
  handle('compatible:key:clear', () => {
    setProviderCredential('openai-compatible', null)
    updateSettings({ providerMode: 'deepseek' })
    return settingsView()
  })
  handle('anthropic:key:set', (raw: { key?: string; model?: string }) => {
    const key = typeof raw?.key === 'string' ? raw.key.trim() : ''
    const model = typeof raw?.model === 'string' ? raw.model.trim() : ''
    if (key.length < 16 || key.length > 4096 || /[\x00-\x1f\x7f]/u.test(key)) throw new Error('Anthropic API key must contain 16–4096 printable characters.')
    if (!/^[a-zA-Z0-9._:-]{1,200}$/u.test(model)) throw new Error('Enter a valid Anthropic model identifier.')
    setProviderCredential('anthropic', key)
    updateSettings({ providerMode: 'anthropic', anthropicModel: model })
    return settingsView()
  })
  handle('anthropic:key:clear', () => {
    setProviderCredential('anthropic', null)
    updateSettings({ providerMode: 'deepseek' })
    return settingsView()
  })
  handle('gemini:key:set', (raw: { key?: string; model?: string }) => {
    const key = typeof raw?.key === 'string' ? raw.key.trim() : ''
    const model = typeof raw?.model === 'string' ? raw.model.trim() : ''
    if (key.length < 16 || key.length > 4096 || /[\x00-\x1f\x7f]/u.test(key)) throw new Error('Gemini API key must contain 16–4096 printable characters.')
    if (!/^[a-zA-Z0-9._-]{1,200}$/u.test(model)) throw new Error('Enter a valid Gemini model identifier.')
    setProviderCredential('gemini', key)
    updateSettings({ providerMode: 'gemini', geminiModel: model })
    return settingsView()
  })
  handle('gemini:key:clear', () => { setProviderCredential('gemini', null); updateSettings({ providerMode: 'deepseek' }); return settingsView() })
  handle('xai:key:set', (raw: { key?: string; model?: string }) => {
    const key = typeof raw?.key === 'string' ? raw.key.trim() : ''
    const model = typeof raw?.model === 'string' ? raw.model.trim() : ''
    if (key.length < 16 || key.length > 4096 || /[\x00-\x1f\x7f]/u.test(key)) throw new Error('xAI API key must contain 16–4096 printable characters.')
    if (!/^[a-zA-Z0-9._-]{1,200}$/u.test(model)) throw new Error('Enter a valid Grok model identifier.')
    setProviderCredential('xai', key)
    updateSettings({ providerMode: 'xai', xaiModel: model })
    return settingsView()
  })
  handle('xai:key:clear', () => { setProviderCredential('xai', null); updateSettings({ providerMode: 'deepseek' }); return settingsView() })
  handle('models:list', () => refreshModels())
  handle('local:diagnostics', () => localDiagnostics())
  handle('local:download', async (modelId: string) => {
    if (typeof modelId !== 'string' || localModelDownloads.has(modelId)) throw new Error('This model is already downloading.')
    const controller = new AbortController()
    localModelDownloads.set(modelId, controller)
    try {
      const result = await downloadLocalModel(modelId, controller.signal, progress => send('local:download-progress', progress))
      return { ok: true, ...result, diagnostics: localDiagnostics() }
    } finally {
      if (localModelDownloads.get(modelId) === controller) localModelDownloads.delete(modelId)
    }
  })
  handle('local:runtime-install', async (backendInput: string = 'cpu') => {
    const id = '__runtime__'
    if (localModelDownloads.has(id)) throw new Error('The local runtime is already installing.')
    const controller = new AbortController()
    localModelDownloads.set(id, controller)
    try {
      const backend = ['cpu', 'vulkan', 'cuda124', 'cuda135'].includes(String(backendInput)) ? backendInput as LocalRuntimeBackend : 'cpu'
      stopLocal()
      const result = await installLocalRuntime(controller.signal, progress => send('local:download-progress', progress), backend)
      return { ok: true, ...result, diagnostics: localDiagnostics() }
    } finally {
      if (localModelDownloads.get(id) === controller) localModelDownloads.delete(id)
    }
  })
  handle('local:download-cancel', (modelId: string) => {
    const controller = localModelDownloads.get(String(modelId))
    if (!controller) return false
    controller.abort(new Error('Download cancelled.'))
    return true
  })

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
  handle('workspace:pick-project-folder', async () => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: tr('Elige la carpeta de este proyecto', 'Choose this project folder'),
      properties: ['openDirectory', 'createDirectory'],
    })
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0]
  })
  const resolveProjectFile = async (rootInput: string, relativeInput: string): Promise<{ root: string; target: string }> => {
    if (typeof rootInput !== 'string' || !rootInput.trim() || typeof relativeInput !== 'string') throw new Error('Invalid project file path.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = relativeInput.replace(/\\/g, '/')
    if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Choose a file inside the project folder.')
    const target = path.resolve(root, ...relative.split('/'))
    if (!target.startsWith(root + path.sep)) throw new Error('Project file path is outside the workspace.')
    const actual = await fs.promises.realpath(target)
    if (!actual.startsWith(root + path.sep)) throw new Error('Symbolic links outside the project folder are not available.')
    return { root, target: actual }
  }
  handle('workspace:project-files:list', async (rootInput: string, relativeInput = '') => {
    if (typeof rootInput !== 'string' || !rootInput.trim()) throw new Error('No project folder is linked.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = typeof relativeInput === 'string' ? relativeInput.replace(/\\/g, '/') : ''
    const directory = relative ? (await resolveProjectFile(root, relative)).target : root
    const stat = await fs.promises.stat(directory)
    if (!stat.isDirectory()) throw new Error('Choose a project folder.')
    const entries = await fs.promises.readdir(directory, { withFileTypes: true })
    return entries.filter(entry => !entry.isSymbolicLink() && entry.name !== '.git')
      .map(entry => {
        const absolute = path.join(directory, entry.name)
        let size = 0
        try { if (entry.isFile()) size = fs.statSync(absolute).size } catch { /* unreadable size */ }
        return { name: entry.name, path: relative ? relative + '/' + entry.name : entry.name, directory: entry.isDirectory(), size }
      }).sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name)).slice(0, 500)
  })
  handle('workspace:project:diagnostics', async (rootInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim()) throw new Error('No project folder is linked.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const rootInfo = await fs.promises.stat(root)
    if (!rootInfo.isDirectory()) throw new Error('Choose a project folder.')
    const ignored = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.cache', 'vendor'])
    const largeFiles: { path: string; size: number }[] = []
    const inventoryFiles: string[] = []
    const queue = [{ absolute: root, relative: '' }]
    let files = 0
    let directories = 0
    let totalBytes = 0
    let unreadable = 0
    let skippedLinks = 0
    let truncated = false
    while (queue.length) {
      const current = queue.shift()!
      let entries: fs.Dirent[]
      try { entries = await fs.promises.readdir(current.absolute, { withFileTypes: true }) }
      catch { unreadable += 1; continue }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) { skippedLinks += 1; continue }
        if (ignored.has(entry.name)) continue
        const relative = current.relative ? current.relative + '/' + entry.name : entry.name
        const absolute = path.join(current.absolute, entry.name)
        if (entry.isDirectory()) {
          directories += 1
          if (directories + files >= 5000) { truncated = true; break }
          queue.push({ absolute, relative })
        } else if (entry.isFile()) {
          files += 1
          inventoryFiles.push(relative)
          if (directories + files >= 5000) truncated = true
          try {
            const stat = await fs.promises.stat(absolute)
            totalBytes += stat.size
            if (stat.size > 1024 * 1024) largeFiles.push({ path: relative, size: stat.size })
          } catch { unreadable += 1 }
          if (truncated) break
        }
      }
      if (truncated) break
    }
    let packageJson: unknown
    let packageJsonStatus: 'not-found' | 'read' | 'invalid' | 'too-large' | 'unavailable' = 'not-found'
    if (inventoryFiles.includes('package.json')) {
      try {
        const packagePath = path.join(root, 'package.json')
        const packageInfo = await fs.promises.lstat(packagePath)
        if (packageInfo.isSymbolicLink() || !packageInfo.isFile()) packageJsonStatus = 'unavailable'
        else if (packageInfo.size > 256 * 1024) packageJsonStatus = 'too-large'
        else {
          const packageBuffer = await fs.promises.readFile(packagePath)
          if (packageBuffer.includes(0)) packageJsonStatus = 'invalid'
          else {
            packageJson = JSON.parse(packageBuffer.toString('utf8')) as unknown
            packageJsonStatus = 'read'
          }
        }
      } catch { packageJsonStatus = 'invalid' }
    }
    const inventory = analyzeProjectInventory({ files: inventoryFiles, packageJson })
    return {
      root, files, directories, totalBytes, unreadable, skippedLinks, truncated,
      largeFiles: largeFiles.sort((a, b) => b.size - a.size).slice(0, 20),
      ignoredFolders: Array.from(ignored), inventory, packageJsonStatus,
    }
  })
  handle('workspace:project-files:search', async (rootInput: string, queryInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim()) throw new Error('No project folder is linked.')
    const query = typeof queryInput === 'string' ? queryInput.trim().slice(0, 200) : ''
    if (query.length < 2) throw new Error('Enter at least 2 characters to search the project.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const ignored = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.cache', 'vendor'])
    const results: { path: string; line: number; preview: string }[] = []
    const queue = ['']
    let visited = 0
    while (queue.length && visited < 2000 && results.length < 300) {
      const relativeDir = queue.shift()!
      const absoluteDir = relativeDir ? path.join(root, ...relativeDir.split('/')) : root
      let entries: fs.Dirent[]
      try { entries = await fs.promises.readdir(absoluteDir, { withFileTypes: true }) } catch { continue }
      for (const entry of entries) {
        if (entry.isSymbolicLink() || ignored.has(entry.name)) continue
        const relative = relativeDir ? relativeDir + '/' + entry.name : entry.name
        const absolute = path.join(root, ...relative.split('/'))
        if (entry.isDirectory()) { queue.push(relative); continue }
        if (!entry.isFile() || visited >= 2000 || results.length >= 300) continue
        visited += 1
        try {
          const stat = await fs.promises.stat(absolute)
          if (stat.size > 1024 * 1024) continue
          const buffer = await fs.promises.readFile(absolute)
          if (buffer.includes(0)) continue
          const lines = buffer.toString('utf8').split(/\\r?\\n/)
          for (let index = 0; index < lines.length && results.length < 300; index += 1) {
            if (lines[index]!.toLowerCase().includes(query.toLowerCase())) {
              results.push({ path: relative, line: index + 1, preview: lines[index]!.trim().slice(0, 240) })
            }
          }
        } catch { /* Skip unreadable or changing files. */ }
      }
    }
    return results
  })
  handle('workspace:project-files:read', async (rootInput: string, relativeInput: string) => {
    const { target } = await resolveProjectFile(rootInput, relativeInput)
    const stat = await fs.promises.stat(target)
    if (!stat.isFile()) throw new Error('Choose a file to open.')
    if (stat.size > 1024 * 1024) throw new Error('Files larger than 1 MB cannot be opened in the project editor.')
    const buffer = await fs.promises.readFile(target)
    if (buffer.includes(0)) throw new Error('This looks like a binary file and cannot be edited as text.')
    return { content: buffer.toString('utf8'), size: stat.size }
  })
  handle('workspace:project-files:write', async (rootInput: string, relativeInput: string, content: string, expectedContent: string) => {
    if (typeof content !== 'string' || Buffer.byteLength(content, 'utf8') > 1024 * 1024) throw new Error('Project editor saves are limited to 1 MB.')
    if (typeof expectedContent !== 'string' || Buffer.byteLength(expectedContent, 'utf8') > 1024 * 1024) throw new Error('The original project file contents are required to safely save.')
    const { target } = await resolveProjectFile(rootInput, relativeInput)
    const stat = await fs.promises.stat(target)
    if (!stat.isFile()) throw new Error('Choose an existing file to save.')
    const size = await atomicWriteProjectFile(target, content, expectedContent)
    return { saved: true, size }
  })

  handle('workspace:project-files:create', async (rootInput: string, relativeInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim() || typeof relativeInput !== 'string') throw new Error('Choose a project folder and file name.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = relativeInput.replace(/\\/g, '/')
    if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Choose a new file path inside the project folder.')
    const target = path.resolve(root, ...relative.split('/'))
    if (!target.startsWith(root + path.sep)) throw new Error('Project file path is outside the workspace.')
    const parent = await fs.promises.realpath(path.dirname(target))
    if (parent !== root && !parent.startsWith(root + path.sep)) throw new Error('The new file must stay inside the project folder.')
    const handle = await fs.promises.open(target, 'wx')
    await handle.close()
    return { created: true, path: relative }
  })

  handle('workspace:project-directories:create', async (rootInput: string, relativeInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim() || typeof relativeInput !== 'string') throw new Error('Choose a project folder and directory name.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = relativeInput.replace(/\\/g, '/')
    if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Choose a new directory path inside the project folder.')
    const target = path.resolve(root, ...relative.split('/'))
    if (!target.startsWith(root + path.sep)) throw new Error('Project directory path is outside the workspace.')
    const parent = await fs.promises.realpath(path.dirname(target))
    if (parent !== root && !parent.startsWith(root + path.sep)) throw new Error('The new directory must stay inside the project folder.')
    await fs.promises.mkdir(target)
    return { created: true, path: relative }
  })

  handle('workspace:project-entry:rename', async (rootInput: string, relativeInput: string, newNameInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim() || typeof relativeInput !== 'string' || typeof newNameInput !== 'string') throw new Error('Choose a project entry and new name.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = relativeInput.replace(/\\/g, '/')
    const newName = newNameInput.trim()
    if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Choose an entry inside the project folder.')
    if (!newName || newName === '.' || newName === '..' || newName.includes('/') || newName.includes(String.fromCharCode(92)) || newName.includes(String.fromCharCode(0)) || /^[a-zA-Z]:/.test(newName)) throw new Error('Enter a valid name without path separators.')
    const source = path.resolve(root, ...relative.split('/'))
    if (!source.startsWith(root + path.sep)) throw new Error('Project entry is outside the workspace.')
    const sourceInfo = await fs.promises.lstat(source)
    if (sourceInfo.isSymbolicLink()) throw new Error('Symbolic links cannot be renamed from the project explorer.')
    const actualSource = await fs.promises.realpath(source)
    if (!actualSource.startsWith(root + path.sep)) throw new Error('Symbolic links outside the project folder are not available.')
    const parent = path.dirname(actualSource)
    const actualParent = await fs.promises.realpath(parent)
    if (actualParent !== root && !actualParent.startsWith(root + path.sep)) throw new Error('Project entry is outside the workspace.')
    const target = path.join(actualParent, newName)
    if (target === actualSource) return { renamed: false, path: relative }
    try { await fs.promises.lstat(target); throw new Error('An entry with that name already exists.') }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    await fs.promises.rename(actualSource, target)
    const nextRelative = path.relative(root, target).split(path.sep).join('/')
    return { renamed: true, path: nextRelative }
  })

  handle('workspace:project-entry:delete', async (rootInput: string, relativeInput: string) => {
    if (typeof rootInput !== 'string' || !rootInput.trim() || typeof relativeInput !== 'string') throw new Error('Choose a project entry to delete.')
    const root = await fs.promises.realpath(path.resolve(rootInput))
    const relative = relativeInput.replace(/\\/g, '/')
    if (!relative || relative.startsWith('/') || /^[a-zA-Z]:/.test(relative) || relative.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('Choose an entry inside the project folder.')
    const target = path.resolve(root, ...relative.split('/'))
    if (!target.startsWith(root + path.sep)) throw new Error('Project entry is outside the workspace.')
    const info = await fs.promises.lstat(target)
    if (info.isSymbolicLink()) throw new Error('Symbolic links cannot be deleted from the project explorer.')
    const actual = await fs.promises.realpath(target)
    if (!actual.startsWith(root + path.sep)) throw new Error('Project entry is outside the workspace.')
    if (info.isDirectory()) {
      await fs.promises.rmdir(actual)
      return { deleted: true, path: relative, directory: true }
    }
    if (!info.isFile()) throw new Error('Only regular files and empty folders can be deleted here.')
    await fs.promises.unlink(actual)
    return { deleted: true, path: relative, directory: false }
  })

  handle('workspace:open', (dir?: string) => {
    const target = typeof dir === 'string' && dir ? dir : workspaceOf(getSettings())
    fs.mkdirSync(target, { recursive: true })
    return shell.openPath(target)
  })

  // chats
  handle('chats:list', () => chats.listChats())
  handle('chats:get', (id: string) => chats.load(id))
  handle('chats:create', (mode: ChatMode, requestedWorkspace?: string) => {
    let workspace = workspaceOf(getSettings())
    if (typeof requestedWorkspace === 'string' && requestedWorkspace.trim()) {
      const candidate = path.resolve(requestedWorkspace.trim())
      const stat = fs.statSync(candidate)
      if (!stat.isDirectory()) throw new Error('The selected project workspace is not a directory.')
      workspace = candidate
    }
    return chats.create(mode === 'build-plugin' ? 'build-plugin' : 'chat', workspace)
  })
  handle('chats:delete', (id: string) => {
    agent.stop(id)
    chats.remove(id)
    return chats.listChats()
  })
  handle('chats:rename', (id: string, title: string) => chats.rename(id, String(title ?? '')))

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
      title: tr('Cargar plugin de Wicked AI', 'Load Wicked AI plugin'),
      filters: [{ name: tr('Plugin de Wicked AI', 'Wicked AI plugin'), extensions: ['lua'] }],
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

  // Local packet training: metadata only, explicit start/stop, no payload capture.
  handle('netcapture:list', () => listCaptureInterfaces())
  handle('netcapture:status', () => ({ running: isCaptureRunning() }))
  handle('netcapture:save-case', (input: Parameters<typeof saveNetworkCase>[1]) => saveNetworkCase(app.getPath('userData'), input))
  handle('netcapture:list-cases', () => listNetworkCases(app.getPath('userData')))
  handle('netcapture:import', async (includeDnsNames: boolean) => {
    if (!mainWindow) throw new Error('The application window is unavailable.')
    if (isCaptureRunning()) throw new Error('Stop live capture before importing a saved capture.')
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import network capture',
      filters: [{ name: 'Packet captures', extensions: ['pcap', 'pcapng'] }],
      properties: ['openFile'],
    })
    if (result.canceled || !result.filePaths[0]) return null
    // The native dialog yields control to the event loop. Re-check after it
    // closes so a capture started while the picker was open cannot overlap an import.
    if (isCaptureRunning()) throw new Error('A live packet capture started while the file picker was open. Stop it before importing a saved capture.')
    const capturePath = result.filePaths[0]
    const before = await hashCaptureFile(capturePath)
    const packets = await readCaptureFile(capturePath, includeDnsNames === true)
    const after = await hashCaptureFile(capturePath)
    if (before.sha256 !== after.sha256 || before.sizeBytes !== after.sizeBytes || before.modifiedAt !== after.modifiedAt) {
      throw new Error('The capture file changed while it was being imported. No evidence report was created; import a stable copy.')
    }
    return { fileName: path.basename(capturePath), packets, provenance: after, importedAt: new Date().toISOString() }
  })
  handle('netcapture:start', (interfaceId: string, includeDnsNames: boolean) => {
    if (!mainWindow) throw new Error('The application window is unavailable.')
    startMetadataCapture(String(interfaceId ?? ''), packet => {
      // Use the guarded sender so a packet arriving during window teardown
      // cannot call webContents.send on a destroyed BrowserWindow.
      send('netcapture:packet', packet)
    }, message => {
      send('netcapture:stopped', message)
    }, includeDnsNames === true)
    return { running: true }
  })
  handle('netcapture:stop', () => {
    stopMetadataCapture()
    // The capture remains active until TShark emits its close event.
    return { running: isCaptureRunning() }
  })

  // CLI-Hub: fixed upstream registry, read-only metadata only.
  handle('cli-hub:list', async (query = '', category = '') => searchCliHubEntries(await fetchCliHubRegistry(), String(query), String(category)))
  handle('cli-hub:categories', async () => listCliHubCategories(await fetchCliHubRegistry()))

  // misc
  handle('prompt:quick', () => quickPrompt().text)
  handle('app:info', () => ({ version: app.getVersion(), userData: userPath() }))
  handle('app:open-external', (url: string) => {
    if (isAllowedExternal(url)) return shell.openExternal(url)
  })
}

// Ensure a local packet capture is asked to stop whenever the desktop app exits.
app.on('before-quit', () => stopMetadataCapture())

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
      logLine(`Wicked AI ${app.getVersion()} · plugins: ${plugins().map(p => p.id).join(', ') || 'none'}`)
      for (const { file, error } of pluginLoadErrors()) logLine(`plugin con error ${path.basename(file)}: ${error}`)
      registerIpc()
      createWindow()
      if (mainWindow) attachBrowser(mainWindow)
      void refreshModels()
    })

    app.on('window-all-closed', () => app.quit())
    app.on('before-quit', () => {
      agent.stopAll()
      stopAllBackground()
      stopMetadataCapture()
      stopLocal()
      destroyBrowser()
      closeMcp()
    })
  }
}
