import path from 'node:path'

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'electron') {
    // Unit tests execute tool handlers in plain Node. Provide only the minimal
    // Electron surface needed by imported modules; production never uses this loader.
    const mock = [
      "export const app = { getPath: name => name === 'documents' ? process.cwd() : process.env.TMPDIR || '/tmp', setPath() {}, isPackaged: false };",
      "export const safeStorage = { isEncryptionAvailable: () => false, encryptString: value => Buffer.from(value), decryptString: value => Buffer.from(value).toString() };",
      "export class WebContentsView {}",
      "export class BrowserWindow {}",
      "export const ipcMain = {};",
      "export const session = {};",
      "export const shell = {};",
      "export const dialog = {};",
      "export const nativeTheme = {};",
      "export const clipboard = {};",
      "export const protocol = {};",
    ].join(' ')
    return { url: 'data:text/javascript,' + encodeURIComponent(mock), shortCircuit: true }
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier)) {
    try {
      return await nextResolve(specifier + '.ts', context)
    } catch {
      // Fall through so Node can produce its normal resolution error.
    }
  }
  return nextResolve(specifier, context)
}
