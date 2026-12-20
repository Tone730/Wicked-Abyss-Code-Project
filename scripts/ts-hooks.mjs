// Test loader: resolve extensionless relative imports to .ts (bundler-style)
// and stub the 'electron' module so main-process code can load under node --test.
const ELECTRON_STUB = 'data:text/javascript,' + encodeURIComponent(`
const noop = () => {}
export const app = { getPath: () => process.env.TMPDIR || '/tmp', getName: () => 'AbyssCode', on: noop, whenReady: () => Promise.resolve() }
export const safeStorage = { isEncryptionAvailable: () => false, encryptString: s => Buffer.from(s), decryptString: b => b.toString() }
export const ipcMain = { handle: noop, on: noop }
export const BrowserWindow = class {}
export const shell = { openExternal: noop, openPath: noop }
export const dialog = { showOpenDialog: async () => ({ canceled: true, filePaths: [] }) }
export const Tray = class {}
export const Menu = { buildFromTemplate: () => ({}), setApplicationMenu: noop }
export const nativeImage = { createFromPath: () => ({}) }
export const clipboard = { writeText: noop, readText: () => '' }
export const globalShortcut = { register: noop, unregisterAll: noop }
export const Notification = class { show() {} }
export const screen = { getPrimaryDisplay: () => ({ workAreaSize: { width: 1920, height: 1080 } }) }
export const WebContentsView = class {}
export const session = { defaultSession: {} }
export const contextBridge = { exposeInMainWorld: noop }
export const desktopCapturer = { getSources: async () => [] }
export const ipcRenderer = { invoke: async () => undefined, on: noop, send: noop }
export const protocol = { handle: noop, registerSchemesAsPrivileged: noop }
export default {}
`)
export async function resolve(specifier, context, next) {
  if (specifier === 'electron') return { url: ELECTRON_STUB, shortCircuit: true }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/i.test(specifier)) {
    try { return await next(specifier + '.ts', context) } catch { /* fall through */ }
  }
  return next(specifier, context)
}
