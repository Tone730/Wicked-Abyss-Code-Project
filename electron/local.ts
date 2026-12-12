import { spawn, type ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { tr } from './i18n'
import { logLine, userPath } from './paths'

/**
 * Local models: GGUF files run by llama.cpp's llama-server on this PC.
 * Layout under %LOCALAPPDATA%\Wicked AI\local, with legacy AbyssCode storage reused when present:
 *   llama\llama-server.exe   llama.cpp build (CUDA)
 *   models\<name>.gguf        each file shows up as model id `local/<name>`
 */
export const LOCAL_PREFIX = 'local/'
const START_TIMEOUT_MS = 300_000

/** Flags saved by "Optimize for your PC", or the ones that fit an 8 GB GPU. */
function launchTune(): { ctx: number; batch: number; cache: string } {
  const fallback = { ctx: 32_768, batch: 2048, cache: 'q8_0' }
  try {
    const raw = JSON.parse(fs.readFileSync(userPath('settings.json'), 'utf8')) as { localTune?: { ctx?: number; batch?: number; cacheType?: string } }
    const tune = raw.localTune
    if (!tune) return fallback
    const ctx = Number(tune.ctx)
    const batch = Number(tune.batch)
    const cache = tune.cacheType === 'q4_0' || tune.cacheType === 'q8_0' ? tune.cacheType : fallback.cache
    if (!Number.isInteger(ctx) || ctx < 4096 || !Number.isInteger(batch) || batch < 256) return fallback
    return { ctx, batch, cache }
  } catch {
    return fallback
  }
}

export function localRoot(): string {
  const override = process.env.WICKED_AI_LOCAL_DIR || process.env.ABYSS_LOCAL_DIR
  if (override) return override
  const base = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')
  const current = path.join(base, 'Wicked AI', 'local')
  const legacy = path.join(base, 'AbyssCode', 'local')
  return fs.existsSync(current) || !fs.existsSync(legacy) ? current : legacy
}

const serverExe = () => path.join(localRoot(), 'llama', 'llama-server.exe')
const modelsDir = () => path.join(localRoot(), 'models')

interface ModelFileCheck {
  id: string
  size: number
  valid: boolean
}

/** Inspect model file metadata only; never reads model contents or changes files. */
function inspectModelFiles(): ModelFileCheck[] {
  try {
    return fs.readdirSync(modelsDir(), { withFileTypes: true })
      .filter(entry => entry.isFile() && entry.name.toLowerCase().endsWith('.gguf') && !/mmproj|imatrix/i.test(entry.name))
      .map(entry => {
        const file = path.join(modelsDir(), entry.name)
        try {
          const stat = fs.statSync(file)
          return { id: LOCAL_PREFIX + entry.name.slice(0, -'.gguf'.length), size: stat.size, valid: stat.size > 0 }
        } catch {
          return { id: LOCAL_PREFIX + entry.name.slice(0, -'.gguf'.length), size: 0, valid: false }
        }
      })
      .sort((a, b) => a.id.localeCompare(b.id))
  } catch {
    return []
  }
}

/** Read-only local model diagnostics; never starts a process or modifies model files. */
export function localDiagnostics(): {
  root: string
  serverPath: string
  serverAvailable: boolean
  modelsPath: string
  modelsDirectoryAvailable: boolean
  modelCount: number
  models: string[]
  emptyModels: string[]
} {
  const root = localRoot()
  const executable = serverExe()
  const directory = modelsDir()
  const files = inspectModelFiles()
  return {
    root,
    serverPath: executable,
    serverAvailable: fs.existsSync(executable),
    modelsPath: directory,
    modelsDirectoryAvailable: fs.existsSync(directory),
    modelCount: files.filter(file => file.valid).length,
    models: files.filter(file => file.valid).map(file => file.id),
    emptyModels: files.filter(file => !file.valid).map(file => file.id),
  }
}

/** Context length the running local server was started with. */
export function contextLimit(): number {
  return launchTune().ctx
}

export function isLocal(model: string): boolean {
  return model.startsWith(LOCAL_PREFIX)
}

/** Model ids of the GGUF files in the models folder; empty when llama-server is missing. */
export function localModels(): string[] {
  if (!fs.existsSync(serverExe())) return []
  return inspectModelFiles().filter(file => file.valid).map(file => file.id)
}

interface Server {
  model: string
  base: string
  key: string
  proc: ChildProcess
  ready: Promise<void>
}

let server: Server | null = null

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })
}

function startupHint(logText: string): string {
  const value = logText.toLowerCase()
  if (/out of memory|cuda.*alloc|failed to allocate|not enough memory|bad_alloc/.test(value)) {
    return tr('Parece que no hay memoria RAM/VRAM suficiente para cargar este modelo. Prueba un modelo más pequeño o reduce el contexto y el batch en Optimizar para tu PC.', 'The model appears to need more RAM/VRAM than is available. Try a smaller model or reduce context and batch in Optimize for your PC.')
  }
  if (/unsupported.*(instruction|cpu)|illegal instruction| avx| no kernel image/.test(value)) {
    return tr('Esta compilación de llama.cpp puede no ser compatible con el procesador o la GPU. Usa una compilación compatible con tu hardware.', 'This llama.cpp build may not support this CPU or GPU. Use a build compatible with your hardware.')
  }
  if (/unknown argument|unrecognized option|invalid argument/.test(value)) {
    return tr('La versión de llama-server no reconoce una opción de inicio usada por Wicked AI. Actualiza llama.cpp a una compilación compatible.', 'This llama-server build does not recognize a startup option used by Wicked AI. Update llama.cpp to a compatible build.')
  }
  if (/failed to load model|invalid.*gguf|gguf.*(invalid|corrupt)|unsupported model/.test(value)) {
    return tr('No se pudo cargar el archivo GGUF. Comprueba que la descarga esté completa y que el modelo sea compatible con llama.cpp.', 'The GGUF file could not be loaded. Check that the download is complete and the model is supported by llama.cpp.')
  }
  return ''
}

function waitReady(base: string, proc: ChildProcess, log: () => string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS
  return new Promise((resolve, reject) => {
    let done = false
    const fail = (message: string) => {
      if (done) return
      done = true
      reject(new Error(message))
    }
    proc.once('exit', code => {
      const output = log().trim()
      const lastLines = output.split('\n').slice(-6).join('\n')
      const hint = startupHint(output)
      fail(tr(
        `El modelo local se cerró al cargar (código ${code}).${hint ? `\n\n${hint}` : ''}\n${lastLines}`,
        `The local model closed while loading (code ${code}).${hint ? `\n\n${hint}` : ''}\n${lastLines}`,
      ))
    })
    proc.once('error', error => fail(error.message))
    const poll = async () => {
      if (done) return
      if (Date.now() > deadline) {
        proc.kill()
        return fail(tr('El modelo local tardó demasiado en cargar.', 'The local model took too long to load.'))
      }
      try {
        const res = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2_000) })
        if (res.ok) {
          done = true
          return resolve()
        }
      } catch {
        // still starting
      }
      setTimeout(poll, 500)
    }
    void poll()
  })
}

/** Start (or reuse) llama-server for `model` and return where to reach it. */
export async function localEndpoint(model: string, signal: AbortSignal): Promise<{ base: string; key: string }> {
  // A caller may already have cancelled before model startup begins.
  signal.throwIfAborted()
  if (!server || server.model !== model || server.proc.exitCode !== null || server.proc.signalCode !== null || server.proc.killed) {
    stopLocal()
    const modelName = model.slice(LOCAL_PREFIX.length)
    const fileName = `${modelName}.gguf`
    // Model IDs must resolve to one filename inside the configured models folder.
    // This also protects against malformed IDs persisted in older settings.
    if (!modelName || path.basename(fileName) !== fileName || /[\\/]/.test(modelName)) {
      throw new Error(tr('El identificador del modelo local no es válido.', 'The local model identifier is invalid.'))
    }
    const file = path.join(modelsDir(), fileName)
    let modelIsReadable = false
    try {
      const stat = fs.statSync(file)
      modelIsReadable = stat.isFile() && stat.size > 0
    } catch {
      modelIsReadable = false
    }
    if (!fs.existsSync(serverExe()) || !modelIsReadable) {
      throw new Error(tr(
        `No se encuentra el modelo local. Debe estar en ${file} junto a ${serverExe()}.`,
        `The local model was not found. It must be at ${file} next to ${serverExe()}.`,
      ))
    }
    const port = await freePort()
    const key = randomBytes(24).toString('hex')
    const tune = launchTune()
    const proc = spawn(serverExe(), [
      '-m', file,
      '--host', '127.0.0.1',
      '--port', String(port),
      '--api-key', key,
      '--alias', model,
      '-c', String(tune.ctx),
      '-np', '1',
      '-fa', 'on',
      '--cache-type-k', tune.cache,
      '--cache-type-v', tune.cache,
      // Big batches let the GPU process the prompt even for experts kept in RAM;
      // without mmap those experts stay resident instead of being re-read from disk.
      '-b', String(tune.batch),
      '-ub', String(tune.batch),
      '--load-mode', 'none',
    ], { cwd: path.dirname(serverExe()), windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    let log = ''
    proc.stderr?.on('data', (chunk: Buffer) => { log = (log + chunk.toString()).slice(-8_000) })
    proc.once('exit', code => {
      logLine(`llama-server ${path.basename(file)} terminó (código ${code})`)
      // Clear only this process: an older process must never erase a newer server.
      if (server?.proc === proc) server = null
    })
    const base = `http://127.0.0.1:${port}`
    const ready = waitReady(base, proc, () => log)
    server = { model, base, key, proc, ready }
    ready.catch(() => { if (server?.proc === proc) server = null })
    logLine(`llama-server ${path.basename(file)} en el puerto ${port}`)
  }
  const current = server!
  // Cancelling stops this request from waiting; the model keeps loading for reuse.
  let onAbort: (() => void) | undefined
  const aborted = new Promise<never>((_, reject) => {
    onAbort = () => reject(signal.reason instanceof Error ? signal.reason : new Error('aborted'))
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    await Promise.race([current.ready, aborted])
    signal.throwIfAborted()
    // Do not return credentials for a process that exited during startup.
    if (current.proc.exitCode !== null || current.proc.signalCode !== null || current.proc.killed) {
      throw new Error(tr('El servidor del modelo local se cerró durante el inicio.', 'The local model server exited during startup.'))
    }
    return { base: current.base, key: current.key }
  } finally {
    if (onAbort) signal.removeEventListener('abort', onAbort)
  }
}

export function stopLocal(): void {
  const current = server
  // Drop the reference first so an exit event cannot affect a later server.
  server = null
  if (current && current.proc.exitCode === null && current.proc.signalCode === null && !current.proc.killed) {
    try {
      current.proc.kill()
    } catch (error) {
      logLine(`No se pudo detener llama-server: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}
