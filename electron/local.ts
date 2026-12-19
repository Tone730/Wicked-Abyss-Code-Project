import { spawn, type ChildProcess } from 'node:child_process'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createHash, randomBytes } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { tr } from './i18n'
import { isPlausibleModelSize, LOCAL_MODEL_LIBRARY } from '../shared/model-library'
import { isSupportedRuntimeAsset, type LocalRuntimeBackend } from '../shared/local-runtime'
import { isCandidateModelFile, isUsableModelFile, localLaunchTune, localModelFileName, localStartupFailureKind } from './local-model-utils'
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
    return localLaunchTune(raw.localTune) ?? fallback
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
const runtimeMetadataPath = () => path.join(localRoot(), 'llama', 'runtime.json')

function installedRuntimeBackend(): LocalRuntimeBackend | null {
  try {
    const metadata = JSON.parse(fs.readFileSync(runtimeMetadataPath(), 'utf8')) as { backend?: LocalRuntimeBackend }
    return metadata.backend && ['cpu', 'vulkan', 'cuda124', 'cuda135'].includes(metadata.backend) ? metadata.backend : null
  } catch {
    return null
  }
}

function installedRuntimeVersion(): string | null {
  try {
    const metadata = JSON.parse(fs.readFileSync(runtimeMetadataPath(), 'utf8')) as { version?: unknown }
    return typeof metadata.version === 'string' && metadata.version.trim() ? metadata.version.trim().slice(0, 80) : null
  } catch {
    return null
  }
}

/** Free bytes on the volume that will hold local model downloads; null when unavailable. */
function modelStorageFreeBytes(): number | null {
  const root = localRoot()
  const directory = modelsDir()
  const probe = fs.existsSync(directory) ? directory : fs.existsSync(root) ? root : path.dirname(root)
  try {
    const stats = fs.statfsSync(probe)
    const free = stats.bavail * stats.bsize
    return Number.isFinite(free) && free >= 0 ? free : null
  } catch {
    return null
  }
}

interface ModelFileCheck {
  id: string
  size: number
  valid: boolean
}

/** Inspect model file metadata only; never reads model contents or changes files. */
function inspectModelFiles(): ModelFileCheck[] {
  try {
    return fs.readdirSync(modelsDir(), { withFileTypes: true })
      .filter(entry => isCandidateModelFile(entry.name, entry.isFile()))
      .map(entry => {
        const file = path.join(modelsDir(), entry.name)
        try {
          const stat = fs.statSync(file)
          return { id: LOCAL_PREFIX + entry.name.slice(0, -'.gguf'.length), size: stat.size, valid: isUsableModelFile(stat.size) }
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
  runtimeBackend: LocalRuntimeBackend | null
  runtimeVersion: string | null
  modelStorageFreeBytes: number | null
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
    runtimeBackend: installedRuntimeBackend(),
    runtimeVersion: installedRuntimeVersion(),
    modelStorageFreeBytes: modelStorageFreeBytes(),
    modelsPath: directory,
    modelsDirectoryAvailable: fs.existsSync(directory),
    modelCount: files.filter(file => file.valid).length,
    models: files.filter(file => file.valid).map(file => file.id),
    emptyModels: files.filter(file => !file.valid).map(file => file.id),
  }
}

/** Installed alternatives ordered from smallest to largest for automatic recovery. */
export function localModelFallbacks(exclude: string): string[] {
  if (!fs.existsSync(serverExe())) return []
  return inspectModelFiles()
    .filter(file => file.valid && file.id !== exclude)
    .sort((a, b) => a.size - b.size)
    .map(file => file.id)
}


/** Install a selected official Windows x64 llama.cpp runtime without requiring a separate installer. */
export async function installLocalRuntime(
  signal: AbortSignal,
  onProgress: (progress: LocalModelDownloadProgress) => void,
  backend: LocalRuntimeBackend = 'cpu',
): Promise<{ version: string; size: number; backend: LocalRuntimeBackend }> {
  if (process.platform !== 'win32' || process.arch !== 'x64') {
    throw new Error('Automatic llama.cpp setup currently supports Windows x64 only.')
  }
  const executable = serverExe()
  const root = localRoot()
  await fs.promises.mkdir(root, { recursive: true })
  const archive = path.join(root, 'llama-runtime-download.zip')
  const staging = path.join(root, 'llama-runtime-staging')
  onProgress({ modelId: '__runtime__', receivedBytes: 0, totalBytes: null, percent: null, phase: 'connecting' })
  try {
    const releaseResponse = await fetch('https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=1', {
      signal,
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'Wicked-AI-Desktop/1.0' },
    })
    if (!releaseResponse.ok) throw new Error(`Could not check the official llama.cpp release (HTTP ${releaseResponse.status}).`)
    const releases = await releaseResponse.json() as { tag_name?: string; assets?: { name: string; browser_download_url: string; size: number; digest?: string | null }[] }[]
    const release = releases[0]
    const asset = release?.assets?.find(item => isSupportedRuntimeAsset(backend, item.name))
    if (!release?.tag_name || !asset || !asset.browser_download_url.startsWith('https://github.com/ggml-org/llama.cpp/releases/download/')) {
      throw new Error('The latest official llama.cpp release does not include the selected Windows x64 runtime package.')
    }
    if (asset.size > 1024 ** 3) throw new Error('The llama.cpp runtime archive exceeds the 1 GB download limit.')
    const response = await fetch(asset.browser_download_url, { signal, redirect: 'follow', headers: { 'user-agent': 'Wicked-AI-Desktop/1.0' } })
    if (!response.ok || !response.body) throw new Error(`The llama.cpp download failed (HTTP ${response.status}).`)
    const totalBytes = Number(response.headers.get('content-length') || asset.size) || null
    let receivedBytes = 0
    const archiveHash = createHash('sha256')
    await fs.promises.rm(archive, { force: true })
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        receivedBytes += chunk.length
        archiveHash.update(chunk)
        onProgress({
          modelId: '__runtime__', receivedBytes, totalBytes,
          percent: totalBytes ? Math.min(99, Math.floor(receivedBytes / totalBytes * 100)) : null,
          phase: 'downloading',
        })
        callback(null, chunk)
      },
    })
    await pipeline(
      Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
      meter,
      fs.createWriteStream(archive, { flags: 'wx' }),
      { signal },
    )
    if (receivedBytes < 1024 * 1024) throw new Error('The llama.cpp runtime archive is unexpectedly small.')
    if (asset.size > 0 && receivedBytes !== asset.size) throw new Error('The llama.cpp runtime download size does not match the official release metadata.')
    const archiveDigest = archiveHash.digest('hex')
    if (asset.digest && /^sha256:[a-f0-9]{64}$/i.test(asset.digest) && archiveDigest.toLowerCase() !== asset.digest.slice(7).toLowerCase()) {
      throw new Error('The llama.cpp runtime SHA-256 checksum does not match the official release metadata.')
    }
    const header = await fs.promises.open(archive, 'r')
    try {
      const signature = Buffer.alloc(4)
      const read = await header.read(signature, 0, 4, 0)
      if (read.bytesRead !== 4 || signature[0] !== 0x50 || signature[1] !== 0x4b) throw new Error('The llama.cpp download is not a valid ZIP archive.')
    } finally {
      await header.close()
    }
    onProgress({ modelId: '__runtime__', receivedBytes, totalBytes, percent: null, phase: 'verifying' })
    await fs.promises.rm(staging, { recursive: true, force: true })
    await fs.promises.mkdir(staging, { recursive: true })
    await fs.promises.mkdir(path.dirname(executable), { recursive: true })
    const quote = (value: string) => "'" + value.replace(/'/g, "''") + "'"
    const script = [
      '$ErrorActionPreference = "Stop"',
      `Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(staging)} -Force`,
      `$exe = Get-ChildItem -LiteralPath ${quote(staging)} -Filter "llama-server.exe" -Recurse | Select-Object -First 1`,
      'if (-not $exe) { throw "llama-server.exe was not found in the official archive" }',
      `$dest = ${quote(path.dirname(executable))}`,
      `$install = ${quote(path.join(staging, 'install'))}`,
      `$backup = ${quote(path.join(staging, 'previous-runtime'))}`,
      'New-Item -ItemType Directory -Path $install -Force | Out-Null',
      'Copy-Item -Path (Join-Path $exe.Directory.FullName "*") -Destination $install -Recurse -Force',
      `[System.IO.File]::WriteAllText((Join-Path $install "runtime.json"), ${quote(JSON.stringify({ backend, version: "RELEASE_TAG", installedAt: "INSTALL_TIME" }))}.Replace("RELEASE_TAG", ${quote(release.tag_name)}).Replace("INSTALL_TIME", ${quote(new Date().toISOString())}), [System.Text.UTF8Encoding]::new($false))`,
      'try { if (Test-Path -LiteralPath $dest) { Move-Item -LiteralPath $dest -Destination $backup }; Move-Item -LiteralPath $install -Destination $dest; if (-not (Test-Path -LiteralPath ' + quote(executable) + ')) { throw "Runtime installation did not produce llama-server.exe" }; if (-not (Test-Path -LiteralPath ' + quote(runtimeMetadataPath()) + ')) { throw "Runtime metadata was not installed" }; if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force } } catch { if (Test-Path -LiteralPath $backup) { if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }; Move-Item -LiteralPath $backup -Destination $dest }; throw }',
    ].join('; ')
    signal.throwIfAborted()
    await new Promise<void>((resolve, reject) => {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], {
        windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'],
      })
      let stderr = ''
      let abortRequested = false
      const onAbort = () => {
        abortRequested = true
        child.kill()
      }
      const cleanup = () => signal.removeEventListener('abort', onAbort)
      child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000) })
      child.once('error', error => { cleanup(); reject(error) })
      child.once('exit', code => {
        cleanup()
        if (abortRequested) reject(new Error('Runtime installation cancelled.'))
        else if (code === 0) resolve()
        else reject(new Error(stderr.trim() || `Runtime extraction failed (exit ${code}).`))
      })
      signal.addEventListener('abort', onAbort, { once: true })
      if (signal.aborted) onAbort()
    })
    const installed = await fs.promises.stat(executable)
    if (!installed.isFile() || installed.size === 0) throw new Error('The llama.cpp runtime did not pass its installation check.')
    const metadata = JSON.parse(await fs.promises.readFile(runtimeMetadataPath(), 'utf8')) as { backend?: string; version?: string }
    if (metadata.backend !== backend || metadata.version !== release.tag_name) {
      throw new Error('The installed llama.cpp runtime metadata did not pass verification.')
    }
    onProgress({ modelId: '__runtime__', receivedBytes, totalBytes, percent: 100, phase: 'complete' })
    logLine(`Installed llama.cpp ${release.tag_name} Windows x64 ${backend} runtime`)
    return { version: release.tag_name, size: receivedBytes, backend }
  } catch (error) {
    await fs.promises.rm(archive, { force: true }).catch(() => undefined)
    await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => undefined)
    throw error
  } finally {
    await fs.promises.rm(archive, { force: true }).catch(() => undefined)
    await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => undefined)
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
  switch (localStartupFailureKind(logText)) {
    case 'memory':
      return tr('Parece que no hay memoria RAM/VRAM suficiente para cargar este modelo. Prueba un modelo más pequeño o reduce el contexto y el batch en Optimizar para tu PC.', 'The model appears to need more RAM/VRAM than is available. Try a smaller model or reduce context and batch in Optimize for your PC.')
    case 'hardware':
      return tr('Esta compilación de llama.cpp puede no ser compatible con el procesador o la GPU. Usa una compilación compatible con tu hardware.', 'This llama.cpp build may not support this CPU or GPU. Use a build compatible with your hardware.')
    case 'option':
      return tr('La versión de llama-server no reconoce una opción de inicio usada por Wicked AI. Actualiza llama.cpp a una compilación compatible.', 'This llama-server build does not recognize a startup option used by Wicked AI. Update llama.cpp to a compatible build.')
    case 'model':
      return tr('No se pudo cargar el archivo GGUF. Comprueba que la descarga esté completa y que el modelo sea compatible con llama.cpp.', 'The GGUF file could not be loaded. Check that the download is complete and the model is supported by llama.cpp.')
    default:
      return ''
  }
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
export async function localEndpoint(model: string, signal: AbortSignal): Promise<{ base: string; key: string; model: string }> {
  // A caller may already have cancelled before model startup begins.
  signal.throwIfAborted()
  if (!server || server.model !== model || server.proc.exitCode !== null || server.proc.signalCode !== null || server.proc.killed) {
    stopLocal()
    // Validate the full prefix and filename before joining any filesystem path.
    // This also protects against malformed IDs persisted in older settings.
    const fileName = localModelFileName(model)
    if (!fileName) {
      throw new Error(tr('El identificador del modelo local no es válido.', 'The local model identifier is invalid.'))
    }
    const file = path.join(modelsDir(), fileName)
    let modelIsReadable = false
    try {
      const stat = fs.statSync(file)
      modelIsReadable = stat.isFile() && isUsableModelFile(stat.size)
    } catch {
      modelIsReadable = false
    }
    if (!fs.existsSync(serverExe())) {
      throw new Error(tr(
        'Falta el runtime local de llama.cpp. Instálalo desde Ajustes > Conexión > Instalar llama.cpp.',
        'The local llama.cpp runtime is missing. Install it from Settings > Connection > Install llama.cpp.',
      ))
    }
    if (!modelIsReadable) {
      throw new Error(tr(
        `No se encuentra el modelo local. Debe estar en ${file}.`,
        `The local model was not found. It must be at ${file}.`,
      ))
    }
    const port = await freePort()
    // Cancellation may arrive while the ephemeral port is being reserved.
    // Check again before spawning llama-server, which can load several GB of model data.
    signal.throwIfAborted()
    const key = randomBytes(24).toString('hex')
    const tune = launchTune()
    const proc = spawn(serverExe(), [
      '-m', file,
      '--host', '127.0.0.1',
      '--port', String(port),
      '--api-key', key,
      '--alias', model,
      '--jinja',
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
    return { base: current.base, key: current.key, model: current.model }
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


export interface LocalModelDownloadProgress {
  modelId: string
  receivedBytes: number
  totalBytes: number | null
  percent: number | null
  phase: 'connecting' | 'downloading' | 'verifying' | 'complete'
}

/** Download one allow-listed GGUF to a temporary file, verify it, then atomically install it. */
export async function downloadLocalModel(
  modelId: string,
  signal: AbortSignal,
  onProgress: (progress: LocalModelDownloadProgress) => void,
): Promise<{ modelId: string; size: number }> {
  const model = LOCAL_MODEL_LIBRARY.find(entry => entry.id === modelId)
  if (!model || !model.fileName.toLowerCase().endsWith('.gguf') || model.id !== LOCAL_PREFIX + model.fileName.slice(0, -5)) {
    throw new Error('This model is not in the approved local model catalogue.')
  }
  const directory = modelsDir()
  await fs.promises.mkdir(directory, { recursive: true })
  const destination = path.join(directory, model.fileName)
  const temporary = destination + '.part'
  try {
    const existing = await fs.promises.stat(destination)
    if (existing.isFile() && existing.size > 0) throw new Error('This model is already installed.')
    throw new Error('A file already exists at this model path. Remove or rename it before downloading.')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await fs.promises.rm(temporary, { force: true })
  signal.throwIfAborted()
  onProgress({ modelId, receivedBytes: 0, totalBytes: null, percent: null, phase: 'connecting' })

  const repositoryPath = model.repository.replace(/^https:\/\/huggingface\.co\//, '')
  if (!repositoryPath || repositoryPath.includes('..') || !/^[-A-Za-z0-9_.]+\/[-A-Za-z0-9_.]+$/.test(repositoryPath)) {
    throw new Error('The model repository address is invalid.')
  }
  const url = `https://huggingface.co/${repositoryPath}/resolve/main/${encodeURIComponent(model.fileName)}?download=true`
  try {
    const response = await fetch(url, { signal, redirect: 'follow', headers: { 'user-agent': 'Wicked-AI-Desktop/1.0' } })
    if (!response.ok || !response.body) {
      throw new Error(response.status === 404
        ? 'The selected model file was not found at its upstream repository.'
        : `The model host returned HTTP ${response.status}.`)
    }
    const totalHeader = Number(response.headers.get('content-length') || 0)
    const totalBytes = Number.isSafeInteger(totalHeader) && totalHeader > 0 ? totalHeader : null
    if (totalBytes && totalBytes > 100 * 1024 ** 3) throw new Error('The model file exceeds the 100 GB download limit.')
    try {
      const disk = await fs.promises.statfs(directory)
      if (totalBytes && disk.bavail * disk.bsize < totalBytes + 512 * 1024 ** 2) {
        throw new Error('There is not enough free disk space. Keep at least 512 MB free after the model download.')
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('not enough free disk space')) throw error
    }

    let receivedBytes = 0
    const progress = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        receivedBytes += chunk.length
        if (receivedBytes > 100 * 1024 ** 3) return callback(new Error('The model download exceeded the 100 GB limit.'))
        onProgress({
          modelId, receivedBytes, totalBytes,
          percent: totalBytes ? Math.min(99, Math.floor(receivedBytes / totalBytes * 100)) : null,
          phase: 'downloading',
        })
        callback(null, chunk)
      },
    })
    await pipeline(
      Readable.fromWeb(response.body as import('node:stream/web').ReadableStream),
      progress,
      fs.createWriteStream(temporary, { flags: 'wx' }),
      { signal },
    )
    if (!isPlausibleModelSize(model, receivedBytes)) {
      throw new Error('The downloaded file is much smaller than the catalogue estimate and appears incomplete. The partial file will be removed; try again.')
    }
    onProgress({ modelId, receivedBytes, totalBytes, percent: null, phase: 'verifying' })
    const handle = await fs.promises.open(temporary, 'r')
    try {
      const header = Buffer.alloc(4)
      await handle.read(header, 0, 4, 0)
      if (header.toString('ascii') !== 'GGUF') throw new Error('The downloaded file is not a valid GGUF model.')
    } finally {
      await handle.close()
    }
    signal.throwIfAborted()
    await fs.promises.rename(temporary, destination)
    onProgress({ modelId, receivedBytes, totalBytes, percent: 100, phase: 'complete' })
    logLine(`Local model installed: ${model.fileName} (${receivedBytes} bytes)`)
    return { modelId, size: receivedBytes }
  } catch (error) {
    await fs.promises.rm(temporary, { force: true }).catch(() => undefined)
    throw error
  }
}
