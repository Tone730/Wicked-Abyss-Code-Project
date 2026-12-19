import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import fg from 'fast-glob'
import type { ToolSchema } from './deepseek'
import { tr } from './i18n'
import { expandHome } from './paths'
import { isPathInside } from './path-boundary'
import { readGameProjectManifest } from './game-project-manifest'
import { readContainedProjectFile } from './contained-project-file'
import { resolveContainedScanFile } from './contained-scan-file'
import { openInBrowser, browserRead, browserEval, browserClick, browserConsole } from './browser'
import { findUi, readUi } from './library'
import { readWebKit } from './webkit'
import { findWebRefs } from './webrepos'
import { listTemplates, useTemplate } from './webtemplates'
import { buildPage, pageJunk, pageProblems } from './webbuild'
import { readSkill, saveSkill, listSkills, deleteSkill } from './skills'
import { remember, forget, listKnowledgeTool, usageStats, exportTraining } from './store'
import { mcpAdd, setupIdaMcp, setupApiAnythingMcp, mcpList, mcpRemove, mcpTest, mcpTools, mcpCall } from './mcp'
import { osintLookup, osintCatalog } from './osint'
import { findFile } from './locate'
import { webFetch, webSearch } from './web'
import { buildAsciiPlayerHtml, buildAsciiRenderFilters, parseAsciiSequence, parseFfmpegShowInfoTimestamp, videoFrameToAscii } from '../shared/video-ascii'
import { formatSubtitles, parseSubtitles } from '../shared/subtitles'
import { analyzeObjBounds, analyzeMtlMaterials, analyzeObjLod, analyzeObjMaterials, analyzeObjTopology, analyzeObjUvs, parseMtlTexturePath, inspectTextureImage, transformObjUvs, cleanupObjMesh, transformObjMesh, generateCollisionProxy, generateGameMesh, validateObj, type GameMeshShape } from '../shared/game-assets'
import { auditFiveMManifest, auditFiveMServerEvents, auditFiveMNui, auditRobloxScripts, detectFiveMFrameworks, extractLuaHandlerContext, inspectGameProjectManifest, maskLuaStrings, stripLuaComments } from '../shared/game-project'
import { analyzeFiveMResourceGraph } from '../shared/fivem-dependencies'
import { auditFiveMServerConfig } from '../shared/fivem-server-config'
import { analyzeHarToOpenApi } from '../shared/har-openapi'
import { validateOpenApiDocument } from '../shared/openapi-validation'
import { analyzeProjectInventory, formatProjectInventory } from '../shared/project-inventory'
import { discoverRobloxToolchain } from '../shared/roblox-toolchain'
import { analyzeRobloxRemoteContracts } from '../shared/roblox-remotes'
import { inspectFileType } from '../shared/file-intelligence'
import { inspectZipArchive } from '../shared/archive-inspection'
import { previewZipEntry } from '../shared/archive-preview'
import { previewOfficeDocument } from '../shared/office-preview'

export type ToolKind = 'read' | 'write' | 'exec' | 'control'

export interface ToolContext {
  workspace: string
  signal: AbortSignal
  onOutput(chunk: string): void
}

export interface ToolResult {
  text: string
  isError?: boolean
}

export interface Tool {
  schema: ToolSchema
  kind: ToolKind
  /** Paths the call touches, used to decide whether it stays inside the workspace. */
  paths(input: Record<string, unknown>, workspace: string): string[]
  run(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>
}

const MAX_RESULT_CHARS = 30_000
const MAX_READ_LINES = 2_000
const MAX_LINE_CHARS = 2_000
const IGNORE = ['**/node_modules/**', '**/.git/**', '**/.venv/**', '**/__pycache__/**', '**/.next/**']
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|ico)$/i

// ── helpers ─────────────────────────────────────────────────────────────────

class ToolError extends Error {}

async function writeTextAtomically(destination: string, content: string, overwrite: boolean): Promise<void> {
  const parent = path.dirname(destination)
  const staging = await fs.promises.mkdtemp(path.join(parent, '.wicked-write-'))
  const staged = path.join(staging, 'output')
  const backup = path.join(staging, 'previous')
  let movedOriginal = false
  let preserveStaging = false
  try {
    await fs.promises.writeFile(staged, content, { encoding: 'utf8', flag: 'wx' })
    const existing = await fs.promises.stat(destination).catch(() => null)
    if (existing && !overwrite) throw new ToolError(`Output already exists: ${destination}`)
    if (existing) {
      await fs.promises.rename(destination, backup)
      movedOriginal = true
    }
    try {
      await fs.promises.rename(staged, destination)
    } catch (error) {
      if (movedOriginal) {
        try {
          await fs.promises.rename(backup, destination)
          movedOriginal = false
        } catch (restoreError) {
          preserveStaging = true
          throw new ToolError(`New export failed and the previous file could not be restored automatically. Your previous file is preserved at ${backup}. Rename it back to ${destination}. Restore error: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`)
        }
      }
      throw error
    }
    if (movedOriginal) await fs.promises.rm(backup, { force: true }).catch(() => {})
  } finally {
    if (!preserveStaging) await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
  }
}


async function commitBinaryAtomically(staged: string, destination: string, overwrite: boolean, stagingRoot: string): Promise<void> {
  const backup = path.join(stagingRoot, 'previous-output')
  const existing = await fs.promises.stat(destination).catch(() => null)
  if (existing && !overwrite) throw new ToolError(`Output already exists: ${destination}`)
  let movedOriginal = false
  if (existing) { await fs.promises.rename(destination, backup); movedOriginal = true }
  try {
    await fs.promises.rename(staged, destination)
  } catch (error) {
    if (movedOriginal) {
      try { await fs.promises.rename(backup, destination); movedOriginal = false }
      catch (restoreError) { throw new ToolError(`Render failed; previous output is preserved at ${backup}. Restore it to ${destination}. ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`) }
    }
    throw error
  }
  if (movedOriginal) await fs.promises.rm(backup, { force: true }).catch(() => {})
}

function str(input: Record<string, unknown>, key: string, required = true): string {
  const value = input[key]
  if (typeof value === 'string' && (value.length > 0 || !required)) return value
  if (!required && (value === undefined || value === null)) return ''
  throw new ToolError(tr(`Falta el parámetro "${key}" (texto).`, `Missing the "${key}" parameter (text).`))
}

function num(input: Record<string, unknown>, key: string): number | undefined {
  const value = input[key]
  if (value === undefined || value === null) return undefined
  const n = typeof value === 'string' ? Number(value) : value
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new ToolError(tr(`El parámetro "${key}" debe ser un número.`, `The "${key}" parameter must be a number.`))
  return n
}

export function resolvePath(p: string, workspace: string): string {
  return path.resolve(workspace, expandHome(p.trim()))
}

export function isInside(target: string, root: string): boolean {
  return isPathInside(target, root)
}

function isLexicallyInside(target: string, root: string): boolean {
  const relative = path.relative(path.resolve(root), path.resolve(target))
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

function truncate(text: string, limit = MAX_RESULT_CHARS): string {
  if (text.length <= limit) return text
  const head = Math.floor(limit * 0.3)
  const tail = limit - head
  const omitted = text.length - limit
  return `${text.slice(0, head)}\n\n… [${tr(`${omitted} caracteres omitidos`, `${omitted} characters omitted`)}] …\n\n${text.slice(-tail)}`
}

function isBinary(buf: Buffer): boolean {
  const sample = buf.subarray(0, 8_000)
  return sample.includes(0)
}

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g
function stripAnsi(text: string): string {
  return text.replace(ANSI, '')
}

function toPosix(p: string): string {
  return p.split(path.sep).join('/')
}

// ── shell ───────────────────────────────────────────────────────────────────

let shellCache: { file: string; name: string } | null = null

/** PowerShell 7 when installed, otherwise Windows PowerShell; bash elsewhere. */
export function shell(): { file: string; name: string } {
  if (shellCache) return shellCache
  if (process.platform !== 'win32') {
    shellCache = { file: '/bin/bash', name: 'bash' }
  } else {
    const probe = spawnSync('where.exe', ['pwsh.exe'], { windowsHide: true, encoding: 'utf8' })
    const pwsh = probe.status === 0 ? probe.stdout.split(/\r?\n/)[0]?.trim() : ''
    shellCache = pwsh ? { file: pwsh, name: 'PowerShell 7 (pwsh)' } : { file: 'powershell.exe', name: 'Windows PowerShell 5.1' }
  }
  return shellCache
}

function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/**
 * Open a real console window on the desktop and run the command there.
 * The window stays open (-NoExit) so the user can see it and keep using it.
 */
function openVisibleWindow(command: string, cwd: string): Promise<void> {
  const file = path.join(os.tmpdir(), `abyss-win-${process.pid}-${Date.now()}.ps1`)
  const script = [
    "try { $Host.UI.RawUI.WindowTitle = 'AbyssCode' } catch {}",
    `$ErrorActionPreference = 'Continue'`,
    `Set-Location -LiteralPath ${psQuote(cwd)}`,
    command,
  ].join('\r\n')
  fs.writeFileSync(file, `\uFEFF${script}`, 'utf8')
  const launch = [
    'Start-Process',
    '-FilePath', psQuote(shell().file),
    '-WorkingDirectory', psQuote(cwd),
    '-WindowStyle', 'Normal',
    '-ArgumentList', `'-NoExit','-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-File',${psQuote(file)}`,
  ].join(' ')
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', launch], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let err = ''
    child.stderr?.on('data', (data: Buffer) => { err += data.toString('utf8') })
    child.on('error', reject)
    child.on('close', code => {
      if (code === 0) resolve()
      else reject(new Error(err.trim() || `Start-Process terminó con código ${code}`))
    })
  })
}

function spawnShell(command: string, cwd: string): ChildProcess {
  const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', TERM: 'dumb', CI: process.env.CI ?? '' }
  if (process.platform !== 'win32') {
    return spawn(shell().file, ['-lc', command], { cwd, env, detached: true })
  }
  const script = [
    "$ProgressPreference = 'SilentlyContinue'",
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$OutputEncoding = [System.Text.Encoding]::UTF8',
    command,
    '$__abyssOk = $?',
    'if ($LASTEXITCODE -is [int] -and $LASTEXITCODE -ne 0) { exit $LASTEXITCODE }',
    'if (-not $__abyssOk) { exit 1 }',
  ].join('\n')
  const encoded = Buffer.from(script, 'utf16le').toString('base64')
  const args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass']
  if (encoded.length < 24_000) {
    args.push('-EncodedCommand', encoded)
  } else {
    // Very long scripts go through a temporary file to stay under the command-line limit.
    const file = path.join(os.tmpdir(), `abyss-${process.pid}-${Date.now()}.ps1`)
    fs.writeFileSync(file, `﻿${script}`, 'utf8')
    args.push('-File', file)
  }
  return spawn(shell().file, args, { cwd, env, windowsHide: true })
}

function killTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })
  } else {
    try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
  }
}

interface Background {
  child: ChildProcess
  command: string
  output: string
  read: number
  exitCode: number | null
}

const background = new Map<string, Background>()
let backgroundSeq = 0

function jobState(job: Background): string {
  return job.exitCode === null
    ? tr('sigue en marcha', 'still running')
    : tr(`terminó con código ${job.exitCode}`, `finished with code ${job.exitCode}`)
}

function noSuchJob(): string {
  return tr('No existe ese proceso en segundo plano.', 'There is no such background process.')
}

function moreText(count: number): string {
  return tr(`… y ${count} más`, `… and ${count} more`)
}

export function stopAllBackground(): void {
  for (const job of background.values()) killTree(job.child)
  background.clear()
}

// ── tools ───────────────────────────────────────────────────────────────────

const inspectFile: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_file',
    description: 'Identify an arbitrary file by its content signature, not just its extension. Reports detected format, MIME type, category, confidence, size, and safe next-step guidance. Reads only a bounded header; never executes or modifies the file.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'File path, absolute or relative to the workspace.' } },
      required: ['path'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`File not found or not a regular file: ${file}`)
    const handle = await fs.promises.open(file, 'r')
    let sample: Buffer
    try {
      const buffer = Buffer.alloc(Math.min(64 * 1024, stat.size))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0)
      sample = buffer.subarray(0, bytesRead)
    } finally {
      await handle.close()
    }
    if (ctx.signal.aborted) throw new ToolError('File inspection was cancelled.')
    const report = inspectFileType(sample, file)
    const extension = path.extname(file) || '(none)'
    const lines = [
      `File: ${path.basename(file)}`,
      `Path: ${file}`,
      `Size: ${stat.size} bytes (${(stat.size / 1048576).toFixed(2)} MiB)`,
      `Extension: ${extension}`,
      `Detected format: ${report.format}`,
      `MIME: ${report.mime}`,
      `Category: ${report.category}`,
      `Detection confidence: ${report.confidence}`,
      `Handling: ${report.note}`,
      'Inspection read at most the first 64 KiB. The file was not executed, extracted, or modified.',
    ]
    if (report.confidence === 'text-encoding' && stat.size > 0) {
      const preview = sample.toString('utf8').replace(/\u0000/g, '').slice(0, 4_000)
      lines.push('', 'Text preview (first 4,000 characters maximum):', preview)
    }
    return { text: lines.join('\n') }
  },
}


const inspectArchive: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_archive',
    description: 'Safely inspect ZIP archive entries, sizes, compression methods, encrypted entries, symbolic links, and unsafe paths. Reads metadata only; never extracts or executes archive contents.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'ZIP archive path, absolute or relative to the workspace.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Archive not found or not a regular file: ${file}`)
    if (stat.size > 256 * 1024 * 1024) throw new ToolError('Archive exceeds the 256 MiB metadata-inspection read limit.')
    const handle = await fs.promises.open(file, 'r')
    let data: Buffer
    try {
      data = Buffer.alloc(stat.size)
      const { bytesRead } = await handle.read(data, 0, data.length, 0)
      data = data.subarray(0, bytesRead)
    } finally { await handle.close() }
    if (ctx.signal.aborted) throw new ToolError('Archive inspection was cancelled.')
    const report = inspectZipArchive(data)
    const lines = [
      `Archive: ${path.basename(file)}`,
      `Size: ${stat.size} bytes`,
      `Entries: ${report.entries.length}`,
      `Central directory: ${report.centralDirectoryBytes} bytes`,
      `Declared uncompressed total: ${report.totalUncompressedBytes} bytes`,
      '',
      ...report.entries.slice(0, 500).map(e => `${e.unsafePath ? '[UNSAFE PATH] ' : ''}${e.symlink ? '[SYMLINK] ' : ''}${e.directory ? '[DIR] ' : '[FILE] '}${e.name} — ${e.uncompressedSize} bytes; compressed ${e.compressedSize}; method ${e.method}${e.encrypted ? '; encrypted' : ''}`),
      ...(report.entries.length > 500 ? [`… ${report.entries.length - 500} more entries omitted.`] : []),
      '',
      'Warnings:',
      ...(report.warnings.length ? report.warnings : ['None detected in central-directory metadata.']),
      '',
      'Metadata only: no decompression, extraction, writes, or execution occurred.',
    ]
    return { text: lines.join('\n') }
  },
}


const previewArchiveEntry: Tool = {
  kind: 'read',
  schema: {
    name: 'preview_archive_entry',
    description: 'Preview one explicitly named ZIP text entry in memory. Enforces size and compression-ratio limits, rejects unsafe paths, links, encryption, and binary content, and verifies CRC. Never writes or executes archive contents.',
    input_schema: { type: 'object', properties: {
      path: { type: 'string', description: 'ZIP archive path, absolute or relative to the workspace.' },
      entry: { type: 'string', description: 'Exact entry name as shown by inspect_archive.' },
    }, required: ['path', 'entry'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const entry = str(input, 'entry')
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Archive not found or not a regular file: ${file}`)
    if (stat.size > 256 * 1024 * 1024) throw new ToolError('Archive exceeds the 256 MiB preview read limit.')
    const handle = await fs.promises.open(file, 'r')
    let data: Buffer
    try {
      data = Buffer.alloc(stat.size)
      const { bytesRead } = await handle.read(data, 0, data.length, 0)
      data = data.subarray(0, bytesRead)
    } finally { await handle.close() }
    if (ctx.signal.aborted) throw new ToolError('Archive preview was cancelled.')
    const preview = previewZipEntry(data, entry)
    return { text: [
      `Archive entry: ${preview.name}`,
      `Uncompressed bytes: ${preview.bytes}`,
      'Preview is in-memory only; no files were written or executed.',
      '',
      preview.text,
    ].join('\\n') }
  },
}
\n
const previewOfficeDocumentTool: Tool = {
  kind: 'read',
  schema: {
    name: 'preview_office_document',
    description: 'Extract bounded text from DOCX, PPTX, or XLSX in memory. Reads document paragraphs, slide text, spreadsheet cells, and formula text without executing macros, formulas, scripts, or embedded objects. No files are written.',
    input_schema: { type: 'object', properties: {
      path: { type: 'string', description: 'Office document path inside the current workspace.' },
    }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const format = path.extname(file).slice(1).toLowerCase()
    if (!['docx', 'pptx', 'xlsx'].includes(format)) throw new ToolError('Supported formats are DOCX, PPTX, and XLSX. Legacy binary Office files are not supported.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const fileReal = await fs.promises.realpath(file).catch(() => null)
    if (!fileReal || !isInside(fileReal, workspaceReal)) throw new ToolError('Office document must resolve to a file inside the current workspace.')
    const stat = await fs.promises.stat(fileReal)
    if (!stat.isFile() || stat.size > 256 * 1024 * 1024) throw new ToolError('Office document must be a regular file no larger than 256 MiB.')
    const data = await fs.promises.readFile(fileReal)
    if (ctx.signal.aborted) throw new ToolError('Office document preview was cancelled.')
    let preview
    try { preview = previewOfficeDocument(data, format as 'docx' | 'pptx' | 'xlsx') }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    return { text: [
      'Office document: ' + path.basename(file),
      'Format: ' + preview.format.toUpperCase(),
      'Parts processed: ' + preview.parts,
      'Truncated: ' + (preview.truncated ? 'yes (1 MiB output cap)' : 'no'),
      'Safety: in-memory text extraction only; macros, formulas, scripts, and embedded objects were not executed.',
      '',
      preview.text || '(No readable text found.)',
    ].join('\\n') }
  },
}

const readFile: Tool = {
  kind: 'read',
  schema: {
    name: 'read_file',
    description: 'Read a text file. Returns numbered lines (like `cat -n`). Use offset/limit for large files. Always read a file before editing it.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path, absolute or relative to the workspace.' },
        offset: { type: 'number', description: 'First line to read (1-based). Optional.' },
        limit: { type: 'number', description: `Number of lines to read (max ${MAX_READ_LINES}). Optional.` },
      },
      required: ['path'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat) throw new ToolError(tr(`No existe el archivo: ${file}`, `File not found: ${file}`))
    if (stat.isDirectory()) throw new ToolError(tr(`${file} es una carpeta. Usa list_dir.`, `${file} is a folder. Use list_dir.`))
    if (IMAGE_EXT.test(file)) {
      return {
        text: tr(
          `${file} es una imagen (${stat.size} bytes). Pide al usuario que la adjunte en el chat si necesitas verla.`,
          `${file} is an image (${stat.size} bytes). Ask the user to attach it in the chat if you need to see it.`,
        ),
      }
    }
    if (stat.size > 20 * 1024 * 1024) {
      const mb = (stat.size / 1048576).toFixed(1)
      throw new ToolError(tr(
        `El archivo pesa ${mb} MB; es demasiado grande para leerlo entero. Usa grep o run_command.`,
        `The file is ${mb} MB, too large to read in full. Use grep or run_command.`,
      ))
    }
    const buf = await fs.promises.readFile(file)
    if (isBinary(buf)) {
      return { text: tr(`${file} es un archivo binario (${stat.size} bytes); no se puede mostrar como texto.`, `${file} is a binary file (${stat.size} bytes); use inspect_file to identify it and choose a compatible parser.`) }
    }
    const lines = buf.toString('utf8').split(/\r?\n/)
    const start = Math.max(1, Math.floor(num(input, 'offset') ?? 1))
    const count = Math.min(MAX_READ_LINES, Math.max(1, Math.floor(num(input, 'limit') ?? MAX_READ_LINES)))
    const slice = lines.slice(start - 1, start - 1 + count)
    const width = String(start + slice.length).length
    const body = slice
      .map((line, i) => `${String(start + i).padStart(width)}\t${line.length > MAX_LINE_CHARS ? `${line.slice(0, MAX_LINE_CHARS)}…` : line}`)
      .join('\n')
    const next = start + slice.length
    const more = next - 1 < lines.length
      ? `\n\n[${tr(`Archivo de ${lines.length} líneas. Quedan más: usa offset=${next}.`, `File has ${lines.length} lines. There is more: use offset=${next}.`)}]`
      : ''
    return { text: truncate((body || tr('(archivo vacío)', '(empty file)')) + more) }
  },
}

const writeFile: Tool = {
  kind: 'write',
  schema: {
    name: 'write_file',
    description: 'Create a file or overwrite it completely. Parent folders are created. Prefer edit_file for changes to existing files.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path, absolute or relative to the workspace.' },
        content: { type: 'string', description: 'Full file content.' },
      },
      required: ['path', 'content'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const content = str(input, 'content', false)
    // An HTML page full of "Tool 1" and placeholder links is not a page. Refuse it
    // and say why, so the model fixes it instead of shipping the template.
    if (/\.html?$/i.test(file)) {
      const junk = pageJunk(content)
      if (junk.length > 0) {
        throw new ToolError(tr(
          `No he escrito la página: ${junk.join(', ')}. Eso no es una página terminada. Usa build_page para la base y cambia los textos, sin dejar huecos ni enlaces inventados.`,
          `I did not write the page: it ${junk.join(', ')}. That is not a finished page. Use build_page for the base and change the words, without placeholders or invented links.`,
        ))
      }
    }
    const existed = fs.existsSync(file)
    await fs.promises.mkdir(path.dirname(file), { recursive: true })
    await fs.promises.writeFile(file, content, 'utf8')
    const lines = content === '' ? 0 : content.split(/\r?\n/).length
    const thin = /\.html?$/i.test(file) ? pageProblems(content) : []
    const note = thin.length > 0
      ? tr(`\nAviso: la página aún ${thin.join(', ')}. Complétala antes de darla por terminada.`, `\nNote: the page still ${thin.join(', ')}. Finish it before calling it done.`)
      : ''
    return {
      text: (existed
        ? tr(`Sobrescrito: ${file} (${lines} líneas).`, `Overwritten: ${file} (${lines} lines).`)
        : tr(`Creado: ${file} (${lines} líneas).`, `Created: ${file} (${lines} lines).`)) + note,
    }
  },
}

const editFile: Tool = {
  kind: 'write',
  schema: {
    name: 'edit_file',
    description: 'Replace an exact string in a file. old_string must match the file exactly (including indentation) and be unique unless replace_all is true. Read the file first.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path, absolute or relative to the workspace.' },
        old_string: { type: 'string', description: 'Exact text to replace.' },
        new_string: { type: 'string', description: 'Replacement text.' },
        replace_all: { type: 'boolean', description: 'Replace every occurrence. Optional.' },
      },
      required: ['path', 'old_string', 'new_string'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const oldString = str(input, 'old_string')
    const newString = str(input, 'new_string', false)
    if (oldString === newString) {
      throw new ToolError(tr('old_string y new_string son iguales; no hay nada que cambiar.', 'old_string and new_string are the same; there is nothing to change.'))
    }
    const original = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (original === null) throw new ToolError(tr(`No existe el archivo: ${file}`, `File not found: ${file}`))
    // Files saved with CRLF still match edits the model writes with LF.
    const crlf = original.includes('\r\n')
    const text = crlf ? original.replace(/\r\n/g, '\n') : original
    const needle = oldString.replace(/\r\n/g, '\n')
    const replacement = newString.replace(/\r\n/g, '\n')
    const count = text.split(needle).length - 1
    if (count === 0) {
      throw new ToolError(tr(
        'No se encontró old_string en el archivo. Vuelve a leerlo y copia el texto exacto.',
        'old_string was not found in the file. Read it again and copy the exact text.',
      ))
    }
    if (count > 1 && input.replace_all !== true) {
      throw new ToolError(tr(
        `old_string aparece ${count} veces. Añade más contexto para que sea único o usa replace_all.`,
        `old_string appears ${count} times. Add more context to make it unique or use replace_all.`,
      ))
    }
    const updated = input.replace_all === true ? text.split(needle).join(replacement) : text.replace(needle, () => replacement)
    if (/\.html?$/i.test(file)) {
      const before = new Set(pageJunk(text))
      const introduced = pageJunk(updated).filter(problem => !before.has(problem))
      if (introduced.length > 0) {
        throw new ToolError(tr(
          `La edición dejaría la página con ${introduced.join(', ')}. No metas texto de relleno ni enlaces inventados.`,
          `The edit would leave the page with ${introduced.join(', ')}. Do not add filler text or invented links.`,
        ))
      }
    }
    await fs.promises.writeFile(file, crlf ? updated.replace(/\n/g, '\r\n') : updated, 'utf8')
    const changes = input.replace_all === true ? count : 1
    return {
      text: tr(
        `Editado: ${file} (${changes} ${changes === 1 ? 'cambio' : 'cambios'}).`,
        `Edited: ${file} (${changes} ${changes === 1 ? 'change' : 'changes'}).`,
      ),
    }
  },
}

const listDir: Tool = {
  kind: 'read',
  schema: {
    name: 'list_dir',
    description: 'List the entries of a folder (files and subfolders with sizes).',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Folder path. Defaults to the workspace.' } },
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path', false) || '.', ws)],
  async run(input, ctx) {
    const dir = resolvePath(str(input, 'path', false) || '.', ctx.workspace)
    const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => null)
    if (!entries) throw new ToolError(tr(`No se puede abrir la carpeta: ${dir}`, `Cannot open the folder: ${dir}`))
    entries.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name))
    const lines: string[] = []
    for (const entry of entries.slice(0, 500)) {
      if (entry.isDirectory()) {
        lines.push(`${entry.name}/`)
      } else {
        const size = await fs.promises.stat(path.join(dir, entry.name)).then(s => s.size).catch(() => 0)
        lines.push(`${entry.name}  (${size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`})`)
      }
    }
    if (entries.length > 500) lines.push(moreText(entries.length - 500))
    return { text: `${dir}\n${lines.join('\n') || tr('(carpeta vacía)', '(empty folder)')}` }
  },
}

const globTool: Tool = {
  kind: 'read',
  schema: {
    name: 'glob',
    description: 'Find files by glob pattern, e.g. "**/*.lua" or "src/**/*.ts". node_modules and .git are skipped. Newest first.',
    input_schema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Glob pattern.' },
        path: { type: 'string', description: 'Folder to search in. Defaults to the workspace.' },
      },
      required: ['pattern'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path', false) || '.', ws)],
  async run(input, ctx) {
    const cwd = resolvePath(str(input, 'path', false) || '.', ctx.workspace)
    const files = await fg(str(input, 'pattern'), { cwd, ignore: IGNORE, dot: true, onlyFiles: true, stats: true, suppressErrors: true, followSymbolicLinks: false })
    const canonicalCwd = await fs.promises.realpath(cwd).catch(() => null)
    if (!canonicalCwd) throw new ToolError(`Cannot resolve scan folder: ${cwd}`)
    const contained = []
    for (const file of files) {
      const resolved = await resolveContainedScanFile(canonicalCwd, file.path)
      if (resolved) contained.push(file)
    }
    contained.sort((a, b) => (b.stats?.mtimeMs ?? 0) - (a.stats?.mtimeMs ?? 0))
    const shown = contained.slice(0, 200).map(f => f.path)
    const more = contained.length > 200 ? `\n${moreText(contained.length - 200)}` : ''
    return { text: shown.length ? `${shown.join('\n')}${more}` : tr('Sin resultados.', 'No results.') }
  },
}

const grepTool: Tool = {
  kind: 'read',
  schema: {
    name: 'grep',
    description: 'Search file contents with a regular expression (JavaScript syntax). Returns "file:line: text" matches.',
    input_schema: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Regular expression.' },
        path: { type: 'string', description: 'File or folder to search. Defaults to the workspace.' },
        glob: { type: 'string', description: 'Only search files matching this glob, e.g. "**/*.py". Optional.' },
        ignore_case: { type: 'boolean', description: 'Case-insensitive search. Optional.' },
      },
      required: ['pattern'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path', false) || '.', ws)],
  async run(input, ctx) {
    let regex: RegExp
    try {
      regex = new RegExp(str(input, 'pattern'), input.ignore_case === true ? 'i' : '')
    } catch (error) {
      throw new ToolError(tr(`Expresión regular no válida: ${(error as Error).message}`, `Invalid regular expression: ${(error as Error).message}`))
    }
    const target = resolvePath(str(input, 'path', false) || '.', ctx.workspace)
    const stat = await fs.promises.stat(target).catch(() => null)
    if (!stat) throw new ToolError(tr(`No existe: ${target}`, `Not found: ${target}`))
    const canonicalTarget = await fs.promises.realpath(target).catch(() => null)
    if (!canonicalTarget) throw new ToolError(`Cannot resolve search target: ${target}`)
    const base = stat.isDirectory() ? canonicalTarget : path.dirname(canonicalTarget)
    const files = stat.isDirectory()
      ? await fg(str(input, 'glob', false) || '**/*', { cwd: canonicalTarget, ignore: IGNORE, dot: true, onlyFiles: true, suppressErrors: true, followSymbolicLinks: false })
      : [path.basename(canonicalTarget)]
    const matches: string[] = []
    let scanned = 0
    for (const rel of files) {
      if (ctx.signal.aborted || matches.length >= 200 || scanned >= 20_000) break
      const resolved = await resolveContainedScanFile(base, rel)
      if (!resolved) continue
      const file = resolved.path
      const size = resolved.size
      if (size === 0 || size > 2 * 1024 * 1024 || IMAGE_EXT.test(file)) continue
      const buf = await fs.promises.readFile(file).catch(() => null)
      if (!buf || isBinary(buf)) continue
      scanned++
      const lines = buf.toString('utf8').split(/\r?\n/)
      for (let i = 0; i < lines.length && matches.length < 200; i++) {
        if (regex.test(lines[i]!)) matches.push(`${toPosix(rel)}:${i + 1}: ${lines[i]!.trim().slice(0, 300)}`)
      }
    }
    if (matches.length === 0) return { text: tr('Sin coincidencias.', 'No matches.') }
    const limit = matches.length >= 200 ? `\n… ${tr('(límite de 200 resultados)', '(200 result limit)')}` : ''
    return { text: truncate(matches.join('\n') + limit) }
  },
}

const runCommand: Tool = {
  kind: 'exec',
  schema: {
    name: 'run_command',
    description:
      'Run a shell command on the user\'s computer. On Windows the shell is PowerShell. ' +
      'By default it runs hidden and returns the output here: use that to compile, test, install and check results. ' +
      'Set visible=true to open a real console window on the user\'s desktop that stays open. Use visible=true whenever the user wants to see, open or launch something on their PC (an app, a game, a script, "run it on my PC", "open it"). ' +
      'For servers or long-running processes whose output you need to read, set background=true, then use command_output and stop_command.',
    input_schema: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'The command or script to run.' },
        cwd: { type: 'string', description: 'Working folder. Defaults to the workspace.' },
        timeout_seconds: { type: 'number', description: 'Maximum run time (default 120, max 900). Ignored in background mode.' },
        background: { type: 'boolean', description: 'Start the process hidden and return immediately. Optional.' },
        visible: { type: 'boolean', description: 'Open a real window on the user\'s desktop and leave it open. Use when they want to see or launch something on their PC.' },
      },
      required: ['command'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'cwd', false) || '.', ws)],
  async run(input, ctx) {
    const command = str(input, 'command')
    const cwd = resolvePath(str(input, 'cwd', false) || '.', ctx.workspace)
    if (!fs.existsSync(cwd)) throw new ToolError(tr(`La carpeta de trabajo no existe: ${cwd}`, `The working folder does not exist: ${cwd}`))

    if (input.visible === true) {
      if (process.platform !== 'win32') throw new ToolError(tr('Abrir una ventana en el escritorio solo está disponible en Windows.', 'Opening a desktop window is only available on Windows.'))
      try {
        await openVisibleWindow(command, cwd)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new ToolError(tr(`No se pudo abrir la ventana: ${message}`, `Could not open the window: ${message}`))
      }
      const text = tr(
        'Abierto en una ventana de PowerShell en el escritorio del usuario. La ventana se queda abierta.',
        'Opened in a PowerShell window on the user\'s desktop. The window stays open.',
      )
      ctx.onOutput(text)
      return { text }
    }

    if (input.background === true) {
      const id = `bg${++backgroundSeq}`
      const child = spawnShell(command, cwd)
      const job: Background = { child, command, output: '', read: 0, exitCode: null }
      background.set(id, job)
      const collect = (data: Buffer) => {
        job.output = (job.output + stripAnsi(data.toString('utf8'))).slice(-200_000)
      }
      child.stdout?.on('data', collect)
      child.stderr?.on('data', collect)
      child.on('close', code => { job.exitCode = code ?? -1 })
      child.on('error', error => { job.output += `\n${error.message}`; job.exitCode = -1 })
      await new Promise(resolve => setTimeout(resolve, 4_000))
      job.read = job.output.length
      ctx.onOutput(job.output)
      return {
        text: truncate(tr(
          `Proceso en segundo plano ${id} (${jobState(job)}).\nSalida inicial:\n${job.output || '(sin salida todavía)'}`,
          `Background process ${id} (${jobState(job)}).\nFirst output:\n${job.output || '(no output yet)'}`,
        )),
      }
    }

    const timeout = Math.min(900, Math.max(1, num(input, 'timeout_seconds') ?? 120)) * 1000
    return await new Promise<ToolResult>(resolve => {
      const child = spawnShell(command, cwd)
      let output = ''
      let timedOut = false
      const collect = (data: Buffer) => {
        const text = stripAnsi(data.toString('utf8'))
        output = (output + text).slice(-400_000)
        ctx.onOutput(text)
      }
      child.stdout?.on('data', collect)
      child.stderr?.on('data', collect)
      const timer = setTimeout(() => { timedOut = true; killTree(child) }, timeout)
      const onAbort = () => killTree(child)
      ctx.signal.addEventListener('abort', onAbort, { once: true })
      child.on('error', error => {
        clearTimeout(timer)
        resolve({ text: tr(`No se pudo ejecutar el comando: ${error.message}`, `Could not run the command: ${error.message}`), isError: true })
      })
      child.on('close', code => {
        clearTimeout(timer)
        ctx.signal.removeEventListener('abort', onAbort)
        const seconds = timeout / 1000
        const status = ctx.signal.aborted
          ? tr('Cancelado por el usuario.', 'Cancelled by the user.')
          : timedOut
            ? tr(`Tiempo agotado tras ${seconds} s; el proceso se detuvo.`, `Timed out after ${seconds} s; the process was stopped.`)
            : tr(`Código de salida: ${code ?? -1}`, `Exit code: ${code ?? -1}`)
        const shown = output.trimEnd() || tr('(sin salida)', '(no output)')
        resolve({ text: truncate(`${shown}\n\n${status}`), isError: timedOut || (code ?? 0) !== 0 })
      })
    })
  },
}

const registerMediaAsset: Tool = {
  kind: 'write',
  schema: {
    name: 'register_media_asset',
    description: "Register a source or generated file in a Wicked AI media project's project.json manifest. Keeps a searchable record of extracted frames, ASCII sequences/players, subtitle tracks, media assets, and final exports. Updates only the manifest.",
    input_schema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: 'Media project root containing project.json.' },
        file: { type: 'string', description: 'Existing file path inside the project folder.' },
        stage: { type: 'string', enum: ['source', 'frame', 'ascii', 'subtitle', 'asset', 'export'], description: 'Pipeline stage for this file.' },
        kind: { type: 'string', description: 'File kind, e.g. video, image, html-player, ascii-sequence, srt, vtt, audio, model.' },
        description: { type: 'string', description: 'Optional note describing this asset or its role.' },
      },
      required: ['project', 'file', 'stage', 'kind'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'project'), ws), resolvePath(str(input, 'file'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'project'), ctx.workspace)
    const file = resolvePath(str(input, 'file'), ctx.workspace)
    const stage = str(input, 'stage')
    const kind = str(input, 'kind').trim()
    const description = str(input, 'description', false).trim()
    if (!['source', 'frame', 'ascii', 'subtitle', 'asset', 'export'].includes(stage)) throw new ToolError('Unsupported media project stage.')
    if (!/^[a-z0-9][a-z0-9._-]{0,47}$/i.test(kind)) throw new ToolError('Asset kind must be a short identifier (letters, numbers, dot, underscore, hyphen).')
    if (description.length > 500) throw new ToolError('Asset description must be 500 characters or fewer.')
    const [realRoot, realFile] = await Promise.all([
      fs.promises.realpath(root).catch(() => null),
      fs.promises.realpath(file).catch(() => null),
    ])
    if (!realRoot || !realFile) throw new ToolError('Project folder or asset file could not be resolved.')
    const relative = path.relative(realRoot, realFile)
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new ToolError('Registered asset must resolve to a file inside the media project folder.')
    const manifestPath = path.join(realRoot, 'project.json')
    const [manifestSource, stat] = await Promise.all([
      readContainedProjectFile(realRoot, 'project.json'),
      fs.promises.stat(realFile).catch(() => null),
    ])
    if (manifestSource === null) throw new ToolError('Wicked AI project.json not found. Create a media project first.')
    if (!stat?.isFile()) throw new ToolError(`Asset file not found: ${file}`)
    let manifest: { schemaVersion?: number; application?: string; assets?: Array<Record<string, unknown>> }
    try { manifest = JSON.parse(manifestSource) } catch { throw new ToolError('Project manifest contains invalid JSON; refusing to replace it.') }
    if (manifest.schemaVersion !== 1 || manifest.application !== 'Wicked AI' || !Array.isArray(manifest.assets)) {
      throw new ToolError('Project manifest format is not recognized; refusing to modify it.')
    }
    const record = {
      path: relative.split(path.sep).join('/'),
      stage,
      kind,
      description,
      sizeBytes: stat.size,
      registeredAt: new Date().toISOString(),
    }
    const index = manifest.assets.findIndex(asset => asset.path === record.path)
    if (index >= 0) manifest.assets[index] = record
    else manifest.assets.push(record)
    await writeTextAtomically(manifestPath, JSON.stringify(manifest, null, 2) + '\n', true)
    return { text: `Registered media project asset: ${record.path}\nStage: ${stage} | Kind: ${kind} | Size: ${stat.size} bytes\nManifest now tracks ${manifest.assets.length} asset(s).` }
  },
}

const createMediaProject: Tool = {
  kind: 'write',
  schema: {
    name: 'create_media_project',
    description: 'Create a non-destructive local media project workspace with organized source, frames, ASCII, subtitles, assets, and exports folders plus a project manifest. Refuses to overwrite an existing folder.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'New project folder path, absolute or relative to workspace.' },
        name: { type: 'string', description: 'Project display name.' },
        description: { type: 'string', description: 'Optional project description.' },
        frame_rate: { type: 'number', description: 'Optional target frame rate (1–120, default 30).' },
        width: { type: 'number', description: 'Optional target width in pixels (160–7680, default 1920).' },
        height: { type: 'number', description: 'Optional target height in pixels (90–4320, default 1080).' },
      },
      required: ['path', 'name'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    const name = str(input, 'name').trim()
    const description = str(input, 'description', false).trim()
    if (!name || name.length > 100) throw new ToolError('Project name must contain 1–100 characters.')
    if (description.length > 1000) throw new ToolError('Project description must be 1000 characters or fewer.')
    const frameRate = num(input, 'frame_rate') ?? 30
    const width = Math.round(num(input, 'width') ?? 1920)
    const height = Math.round(num(input, 'height') ?? 1080)
    if (frameRate < 1 || frameRate > 120) throw new ToolError('Target frame rate must be 1–120.')
    if (width < 160 || width > 7680 || height < 90 || height > 4320) throw new ToolError('Project dimensions are outside supported bounds.')
    if (await fs.promises.stat(root).catch(() => null)) throw new ToolError(`Project folder already exists; choose a new path: ${root}`)
    const staging = `${root}.wicked-project-tmp-${process.pid}`
    if (await fs.promises.stat(staging).catch(() => null)) throw new ToolError('A previous interrupted project creation uses the staging path. Inspect it before retrying.')
    const folders = ['source', 'frames', 'ascii', 'subtitles', 'assets', 'exports']
    try {
      await fs.promises.mkdir(staging, { recursive: false })
      for (const folder of folders) await fs.promises.mkdir(path.join(staging, folder))
      const manifest = {
        schemaVersion: 1,
        application: 'Wicked AI',
        project: { name, description, createdAt: new Date().toISOString() },
        settings: { frameRate, width, height, pixelAspectRatio: '1:1' },
        folders: Object.fromEntries(folders.map(folder => [folder, folder])),
        workflow: ['inspect_media_file', 'extract_video_frames', 'frames_to_ascii', 'subtitle_validate', 'subtitle_convert', 'subtitle_burn_in'],
        assets: [],
      }
      await fs.promises.writeFile(path.join(staging, 'project.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' })
      if (await fs.promises.stat(root).catch(() => null)) throw new ToolError('Project folder appeared during creation; refusing to replace it.')
      await fs.promises.rename(staging, root)
    } catch (error) {
      await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
      if (error instanceof ToolError) throw error
      throw new ToolError(`Could not create media project: ${error instanceof Error ? error.message : String(error)}`)
    }
    return { text: `Created Wicked AI media project: ${root}\nFolders: ${folders.join(', ')}\nManifest: project.json\nTarget: ${width}×${height} at ${frameRate} FPS. Originals are kept in source; rendered work belongs in exports.` }
  },
}

const inspectMediaFile: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_media_file',
    description: 'Inspect video/audio file metadata with ffprobe before editing. Reports duration, container, size, video dimensions/frame rate/codec, audio streams, and embedded subtitle streams. Read-only; requires ffprobe on PATH.',
    input_schema: {
      type: 'object',
      properties: { path: { type: 'string', description: 'Media file path, absolute or relative to workspace.' } },
      required: ['path'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const stat = await fs.promises.stat(file).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Media file not found: ${file}`)
    const child = spawn('ffprobe', [
      '-v', 'error', '-show_entries',
      'format=filename,format_name,duration,size:stream=index,codec_type,codec_name,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,channel_layout',
      '-of', 'json', file,
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    const stdout: Buffer[] = []
    let stdoutBytes = 0
    let stderr = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      stdoutBytes += chunk.length
      if (stdoutBytes > 2 * 1024 * 1024) { killTree(child); return }
      stdout.push(chunk)
    })
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000) })
    let exitCode = -1
    try {
      exitCode = await new Promise<number>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve(code ?? -1))
      })
    } catch (error) {
      throw new ToolError(`Could not start ffprobe: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      ctx.signal.removeEventListener('abort', abort)
    }
    if (ctx.signal.aborted) throw new ToolError('Media inspection was cancelled.')
    if (exitCode !== 0) throw new ToolError(`ffprobe failed (exit ${exitCode}). Is FFmpeg/ffprobe installed? ${stderr.trim()}`)
    let metadata: { format?: Record<string, string>; streams?: Array<Record<string, string | number>> }
    try { metadata = JSON.parse(Buffer.concat(stdout).toString('utf8')) } catch { throw new ToolError('ffprobe returned invalid metadata JSON.') }
    const format = metadata.format ?? {}
    const streams = metadata.streams ?? []
    const seconds = Number(format.duration)
    const lines = [
      `File: ${path.basename(file)}`,
      `Container: ${format.format_name ?? 'unknown'}`,
      `Duration: ${Number.isFinite(seconds) ? `${seconds.toFixed(2)} seconds` : 'unknown'}`,
      `Size: ${(stat.size / 1048576).toFixed(2)} MiB`,
      ...streams.map(stream => {
        const type = String(stream.codec_type ?? 'unknown').toUpperCase()
        if (type === 'VIDEO') return `Video stream ${stream.index}: ${stream.codec_name ?? 'unknown'} | ${stream.width ?? '?'}×${stream.height ?? '?'} | avg FPS ${stream.avg_frame_rate ?? stream.r_frame_rate ?? 'unknown'}`
        if (type === 'AUDIO') return `Audio stream ${stream.index}: ${stream.codec_name ?? 'unknown'} | ${stream.sample_rate ?? '?'} Hz | ${stream.channels ?? '?'} channels ${stream.channel_layout ?? ''}`
        if (type === 'SUBTITLES') return `Subtitle stream ${stream.index}: ${stream.codec_name ?? 'unknown'}`
        return `Stream ${stream.index}: ${type} / ${stream.codec_name ?? 'unknown'}`
      }),
    ]
    return { text: lines.join('\n') }
  },
}

const videoToAscii: Tool = {
  kind: 'write',
  schema: {
    name: 'video_to_ascii',
    description: 'Convert video into animated ASCII frames using FFmpeg. Export editable frame text (.txt) or a self-contained offline HTML player (.html) with play/pause, seek, speed controls, and dark/light/green themes.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Source video path.' },
        output: { type: 'string', description: 'Destination .txt or .html file.' },
        width: { type: 'number', description: 'Character columns (20–240, default 100).' },
        height: { type: 'number', description: 'Character rows (8–120, default 40).' },
        fps: { type: 'number', description: 'Frames sampled per second (1–15, default 6).' },
        max_frames: { type: 'number', description: 'Maximum frames (1–600, default 180).' },
        ramp: { type: 'string', description: 'Dark-to-light character ramp.' },
        theme: { type: 'string', enum: ['dark', 'light', 'green'], description: 'HTML player theme; applies only to .html output.' },
        title: { type: 'string', description: 'Optional HTML player title.' },
        overwrite: { type: 'boolean', description: 'Allow replacing existing output. Default false.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const source = resolvePath(str(input, 'input'), ctx.workspace)
    const destination = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.(mp4|mov|mkv|webm|avi|m4v|mpeg|mpg)$/i.test(source)) throw new ToolError('Input must be a supported video file (MP4, MOV, MKV, WebM, AVI, M4V, MPEG).')
    const extension = path.extname(destination).toLowerCase()
    if (!['.txt', '.html'].includes(extension)) throw new ToolError('Output must use .txt or .html.')
    const stat = await fs.promises.stat(source).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Video file not found: ${source}`)
    const width = Math.round(num(input, 'width') ?? 100)
    const height = Math.round(num(input, 'height') ?? 40)
    const fps = num(input, 'fps') ?? 6
    const maxFrames = Math.round(num(input, 'max_frames') ?? 180)
    const ramp = str(input, 'ramp', false) || '@%#*+=-:. '
    if (width < 20 || width > 240 || height < 8 || height > 120) throw new ToolError('ASCII dimensions must be width 20–240 and height 8–120.')
    if (fps < 1 || fps > 15) throw new ToolError('FPS must be between 1 and 15.')
    if (maxFrames < 1 || maxFrames > 600) throw new ToolError('Maximum frames must be between 1 and 600.')
    if (ramp.length < 2 || ramp.length > 128) throw new ToolError('Character ramp must contain 2–128 characters.')
    const existing = await fs.promises.stat(destination).catch(() => null)
    if (existing && input.overwrite !== true) throw new ToolError(`Output already exists; set overwrite=true to replace it: ${destination}`)
    if (!fs.existsSync(path.dirname(destination))) throw new ToolError(`Output folder does not exist: ${path.dirname(destination)}`)
    const frameBytes = width * height
    const frames: string[] = []
    let pending: Uint8Array = new Uint8Array(0)
    let stderr = ''
    let totalBytes = 0
    const child = spawn('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', source,
      '-vf', `fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=gray`,
      '-frames:v', String(maxFrames), '-an', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    child.stdout?.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length
      if (totalBytes > frameBytes * maxFrames + frameBytes) { killTree(child); return }
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk
      while (pending.length >= frameBytes && frames.length < maxFrames) {
        const frame = pending.subarray(0, frameBytes)
        frames.push(videoFrameToAscii(frame, width, height, ramp))
        pending = pending.subarray(frameBytes)
        if (frames.length % 30 === 0) ctx.onOutput(`Converted ${frames.length}/${maxFrames} frames…\n`)
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-6000) })
    let exitCode = -1
    try {
      exitCode = await new Promise<number>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve(code ?? -1))
      })
    } catch (error) {
      throw new ToolError(`Could not start FFmpeg: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      ctx.signal.removeEventListener('abort', abort)
    }
    if (ctx.signal.aborted) throw new ToolError('Video-to-ASCII conversion was cancelled.')
    if (exitCode !== 0) throw new ToolError(`FFmpeg failed (exit ${exitCode}). Is FFmpeg installed and on PATH? ${stderr.trim()}`)
    if (!frames.length) throw new ToolError('FFmpeg produced no video frames.')
    const output = extension === '.html'
      ? buildAsciiPlayerHtml({ frames, fps, title: str(input, 'title', false) || path.basename(source), theme: (str(input, 'theme', false) || 'dark') as 'dark' | 'light' | 'green' })
      : `WICKED AI — VIDEO TO ASCII\nSource: ${path.basename(source)}\nGrid: ${width}x${height} characters | Sample rate: ${fps} fps | Frames: ${frames.length}\nRamp: ${ramp}\n\n${frames.map((frame, index) => `FRAME ${String(index + 1).padStart(4, '0')}\n${frame}`).join('\n\n')}\n`
    await writeTextAtomically(destination, output, input.overwrite === true)
    return { text: `Created animated ASCII ${extension === '.html' ? 'player' : 'frame sequence'}: ${destination}\nFrames: ${frames.length} | Grid: ${width}x${height} | Sample rate: ${fps} fps\n${extension === '.html' ? 'The standalone HTML includes playback, seeking, speed, and theme controls and works offline.' : 'The text file is editable and can be exported to a playback page by selecting .html output.'}` }
  },
}

const extractVideoFrames: Tool = {
  kind: 'write',
  schema: {
    name: 'extract_video_frames',
    description: "Extract PNG or JPEG still frames from a video with FFmpeg. Captures each sampled frame's actual post-filter presentation timestamp from FFmpeg showinfo in frames.json, with a nominal fallback only if a timestamp is unavailable. Creates a new folder and never overwrites an existing folder.",
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Source video path.' },
        output_dir: { type: 'string', description: 'New destination folder; must not already exist.' },
        fps: { type: 'number', description: 'Sampling rate from 0.1 to 10 frames per second (default 1).' },
        width: { type: 'number', description: 'Optional output width in pixels (160–3840); aspect ratio is preserved.' },
        max_frames: { type: 'number', description: 'Maximum extracted frames (1–2000, default 300).' },
        format: { type: 'string', enum: ['png', 'jpg'], description: 'Frame image format (default png).' },
      },
      required: ['input', 'output_dir'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output_dir'), ws)],
  async run(input, ctx) {
    const source = resolvePath(str(input, 'input'), ctx.workspace)
    const destination = resolvePath(str(input, 'output_dir'), ctx.workspace)
    if (!/\.(mp4|mov|mkv|webm|avi|m4v|mpeg|mpg)$/i.test(source)) throw new ToolError('Input must be a supported video file.')
    const stat = await fs.promises.stat(source).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Video file not found: ${source}`)
    if (await fs.promises.stat(destination).catch(() => null)) throw new ToolError(`Output folder already exists; choose a new folder: ${destination}`)
    const fps = num(input, 'fps') ?? 1
    const maxFrames = Math.round(num(input, 'max_frames') ?? 300)
    const width = num(input, 'width')
    const format = str(input, 'format', false) || 'png'
    if (fps < 0.1 || fps > 10) throw new ToolError('Extraction FPS must be between 0.1 and 10.')
    if (maxFrames < 1 || maxFrames > 2000) throw new ToolError('Maximum frames must be between 1 and 2000.')
    if (width !== undefined && (!Number.isInteger(width) || width < 160 || width > 3840)) throw new ToolError('Width must be an integer from 160 to 3840.')
    if (!['png', 'jpg'].includes(format)) throw new ToolError('Frame format must be png or jpg.')
    const temporary = `${destination}.wicked-tmp-${process.pid}`
    await fs.promises.mkdir(temporary, { recursive: false })
    const pattern = path.join(temporary, `frame-%05d.${format}`)
    const filters = [`fps=${fps}`, ...(width ? [`scale=${Math.round(width)}:-2`] : [])]
    const args = ['-nostdin', '-hide_banner', '-nostats', '-loglevel', 'info', '-i', source, '-vf', [...filters.slice(0, 1), 'showinfo', ...filters.slice(1)].join(','), '-frames:v', String(maxFrames)]
    if (format === 'jpg') args.push('-q:v', '2')
    args.push(pattern)
    const child = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    let stderr = ''
    let showInfoBuffer = ''
    const sampledTimestamps: number[] = []
    child.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8')
      stderr = (stderr + text).slice(-6000)
      showInfoBuffer += text
      const lines = showInfoBuffer.split('\n')
      showInfoBuffer = lines.pop() ?? ''
      for (const line of lines) {
        const timestamp = parseFfmpegShowInfoTimestamp(line)
        if (timestamp !== null) sampledTimestamps.push(timestamp)
      }
    })
    let exitCode = -1
    try {
      exitCode = await new Promise<number>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve(code ?? -1))
      })
    } catch (error) {
      await fs.promises.rm(temporary, { recursive: true, force: true })
      throw new ToolError(`Could not start FFmpeg: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      ctx.signal.removeEventListener('abort', abort)
    }
    if (ctx.signal.aborted) {
      await fs.promises.rm(temporary, { recursive: true, force: true })
      throw new ToolError('Video frame extraction was cancelled; temporary files were removed.')
    }
    if (exitCode !== 0) {
      await fs.promises.rm(temporary, { recursive: true, force: true })
      throw new ToolError(`FFmpeg frame extraction failed (exit ${exitCode}). Check FFmpeg installation and codec support. ${stderr.trim()}`)
    }
    const names = (await fs.promises.readdir(temporary)).filter(name => new RegExp(`^frame-\\d{5}\\.${format}$`).test(name)).sort()
    if (!names.length) {
      await fs.promises.rm(temporary, { recursive: true, force: true })
      throw new ToolError('FFmpeg completed but produced no image frames.')
    }
    const finalTimestamp = parseFfmpegShowInfoTimestamp(showInfoBuffer)
    if (finalTimestamp !== null) sampledTimestamps.push(finalTimestamp)
    const manifest = {
      source: path.basename(source), format, samplingFps: fps, timestampSource: sampledTimestamps.length >= names.length ? 'ffmpeg-showinfo-presentation-timestamp' : 'nominal-fallback',
      frames: names.map((name, index) => ({ file: name, index: index + 1, timestampMs: sampledTimestamps[index] !== undefined ? Math.round(sampledTimestamps[index] * 1000) : Math.round(index * 1000 / fps) })),
      note: sampledTimestamps.length >= names.length ? 'Frame timestamps are taken from FFmpeg showinfo after the sampling filter.' : 'Some FFmpeg presentation timestamps were unavailable; missing entries use nominal sampling positions.',
    }
    try {
      await fs.promises.writeFile(path.join(temporary, 'frames.json'), JSON.stringify(manifest, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
      if (await fs.promises.stat(destination).catch(() => null)) throw new ToolError('Output folder appeared during extraction; refusing to replace it.')
      await fs.promises.rename(temporary, destination)
    } catch (error) {
      await fs.promises.rm(temporary, { recursive: true, force: true }).catch(() => {})
      if (error instanceof ToolError) throw error
      throw new ToolError(`Could not finalize extracted frames: ${error instanceof Error ? error.message : String(error)}`)
    }
    return { text: `Extracted ${names.length} frames to ${destination}\nFormat: ${format.toUpperCase()} | Sampling: ${fps} fps\nRecorded actual FFmpeg presentation timestamps where available in frames.json. The folder can be used by image-to-ASCII, asset-production, motion-design, and editing workflows.` }
  },
}

const asciiPlayerExport: Tool = {
  kind: 'write',
  schema: {
    name: 'ascii_player_export',
    description: 'Turn an existing editable animated ASCII .txt sequence into a standalone offline HTML player with play/pause, frame seeking, speed controls, and selectable themes.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Animated ASCII sequence .txt file.' },
        output: { type: 'string', description: 'Destination .html file.' },
        fps: { type: 'number', description: 'Optional playback FPS override (0.1–30); defaults to the sequence sample rate.' },
        theme: { type: 'string', enum: ['dark', 'light', 'green'], description: 'Player color theme.' },
        title: { type: 'string', description: 'Optional player title.' },
        overwrite: { type: 'boolean', description: 'Allow replacing an existing HTML file. Default false.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const outputPath = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.txt$/i.test(sourcePath) || !/\.html?$/i.test(outputPath)) throw new ToolError('Input must be .txt and output must be .html.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`ASCII sequence not found: ${sourcePath}`)
    let parsed
    try { parsed = parseAsciiSequence(source) } catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const fps = num(input, 'fps') ?? parsed.fps
    if (fps < 0.1 || fps > 30) throw new ToolError('Playback FPS must be between 0.1 and 30.')
    if (!fs.existsSync(path.dirname(outputPath))) throw new ToolError('Output folder does not exist.')
    const existing = await fs.promises.stat(outputPath).catch(() => null)
    if (existing && input.overwrite !== true) throw new ToolError(`Output already exists: ${outputPath}`)
    let html: string
    try {
      html = buildAsciiPlayerHtml({ frames: parsed.frames, fps, title: str(input, 'title', false) || path.basename(sourcePath), theme: (str(input, 'theme', false) || 'dark') as 'dark' | 'light' | 'green' })
    } catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    await writeTextAtomically(outputPath, html, input.overwrite === true)
    return { text: `Exported ${parsed.frames.length} ASCII frames as an offline HTML player: ${outputPath} (${fps} FPS).` }
  },
}


const asciiSequenceRender: Tool = {
  kind: 'write',
  schema: {
    name: 'ascii_sequence_render',
    description: 'Render a numbered ASCII .txt animation sequence into a real animated GIF or MP4 using FFmpeg drawtext. Requires a monospace font file and the relevant FFmpeg filters/encoder; keeps the editable text master and writes a separate video.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Editable ASCII animation .txt sequence.' },
        output: { type: 'string', description: 'New .gif or .mp4 destination.' },
        fps: { type: 'number', description: 'Optional render FPS override (0.1–30); defaults to sequence FPS.' },
        width: { type: 'number', description: 'Output canvas width (320–3840, default 1280).' },
        height: { type: 'number', description: 'Output canvas height (180–2160, default 720).' },
        font_size: { type: 'number', description: 'Monospace font size (8–64, default 18).' },
        font_file: { type: 'string', description: 'Optional monospace TTF/OTF font path.' },
        foreground: { type: 'string', description: 'Foreground RGB hex color, default #e7edf7.' },
        background: { type: 'string', description: 'Background RGB hex color, default #0b0e14.' },
        overwrite: { type: 'boolean', description: 'Allow replacing existing output. Default false.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws), ...(typeof input.font_file === 'string' && input.font_file ? [resolvePath(input.font_file, ws)] : [])],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const destination = resolvePath(str(input, 'output'), ctx.workspace)
    const extension = path.extname(destination).toLowerCase()
    if (!/\.txt$/i.test(sourcePath) || !['.gif', '.mp4'].includes(extension)) throw new ToolError('ASCII input must be .txt and output must be .gif or .mp4.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`ASCII sequence not found: ${sourcePath}`)
    let parsed: { frames: string[]; fps: number }
    try { parsed = parseAsciiSequence(source) } catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const fps = num(input, 'fps') ?? parsed.fps
    const width = Math.round(num(input, 'width') ?? 1280)
    const height = Math.round(num(input, 'height') ?? 720)
    const fontSize = Math.round(num(input, 'font_size') ?? 18)
    const foreground = str(input, 'foreground', false) || '#e7edf7'
    const background = str(input, 'background', false) || '#0b0e14'
    if (fps < 0.1 || fps > 30) throw new ToolError('Render FPS must be between 0.1 and 30.')
    if (width < 320 || width > 3840 || height < 180 || height > 2160) throw new ToolError('Render canvas must be 320–3840 by 180–2160 pixels.')
    if (fontSize < 8 || fontSize > 64) throw new ToolError('Font size must be 8–64.')
    if (!/^#[0-9a-f]{6}$/i.test(foreground) || !/^#[0-9a-f]{6}$/i.test(background)) throw new ToolError('Colors must be six-digit RGB hex values.')
    if (await fs.promises.stat(destination).catch(() => null) && input.overwrite !== true) throw new ToolError(`Output already exists: ${destination}`)
    if (!fs.existsSync(path.dirname(destination))) throw new ToolError('Output folder does not exist.')
    const candidates = process.platform === 'win32'
      ? [path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'consola.ttf'), path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'lucon.ttf'), path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts', 'cour.ttf')]
      : process.platform === 'darwin'
        ? ['/System/Library/Fonts/Menlo.ttc', '/System/Library/Fonts/Monaco.ttf']
        : ['/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', '/usr/share/fonts/truetype/liberation2/LiberationMono-Regular.ttf']
    const fontArg = str(input, 'font_file', false)
    const fontFile = fontArg ? resolvePath(fontArg, ctx.workspace) : candidates.find(candidate => fs.existsSync(candidate))
    if (!fontFile || !fs.existsSync(fontFile)) throw new ToolError('No monospace font file found. Install one or pass font_file explicitly.')
    const filterProbe = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 4000, windowsHide: true })
    const filterText = filterProbe.stdout || ''
    if (filterProbe.error || filterProbe.status !== 0 || !/\bdrawtext\b/.test(filterText)) throw new ToolError('FFmpeg drawtext filter is unavailable in this installation.')
    if (extension === '.gif' && (!/\bpalettegen\b/.test(filterText) || !/\bpaletteuse\b/.test(filterText))) throw new ToolError('FFmpeg palettegen filter is required for GIF export.')
    if (extension === '.mp4') {
      const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 4000, windowsHide: true })
      if (encoders.error || encoders.status !== 0 || !/\blibx264\b/.test(encoders.stdout || '')) throw new ToolError('FFmpeg libx264 encoder is required for MP4 export.')
    }
    const stagingRoot = await fs.promises.mkdtemp(path.join(path.dirname(destination), '.wicked-ascii-render-'))
    const outputTemp = path.join(stagingRoot, `rendered${extension}`)
    let preserveStagingForRecovery = false
    try {
      const splitFrames = parsed.frames.map(frame => frame.replace(/\r/g, '').split('\n'))
      const rows = Math.max(...splitFrames.map(frame => frame.length))
      const cols = Math.max(...splitFrames.flatMap(frame => frame.map(line => [...line].length)))
      if (rows > 120 || cols > 240) throw new ToolError('ASCII sequence exceeds 240 columns or 120 rows.')
      for (let index = 0; index < splitFrames.length; index++) {
        const textFrame = Array.from({ length: rows }, (_, row) => (splitFrames[index]![row] ?? '').padEnd(cols, ' ')).join('\n')
        await fs.promises.writeFile(path.join(stagingRoot, `frame-${String(index + 1).padStart(4, '0')}.txt`), textFrame, { encoding: 'utf8', flag: 'wx' })
      }
      const drawFilters = buildAsciiRenderFilters(parsed.frames.length, fps, fontFile, fontSize, foreground)
      const duration = (parsed.frames.length / fps).toFixed(6)
      const colorInput = `color=c=0x${background.slice(1)}:s=${width}x${height}:r=${fps}:d=${duration}`
      const args = ['-y', '-nostdin', '-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', colorInput]
      if (extension === '.gif') args.push('-filter_complex', `${drawFilters},split[base][palette];[palette]palettegen=stats_mode=diff[pal];[base][pal]paletteuse=dither=sierra2_4a`, '-t', duration, '-loop', '0', outputTemp)
      else args.push('-vf', drawFilters, '-t', duration, '-r', String(fps), '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputTemp)
      const child = spawn('ffmpeg', args, { cwd: stagingRoot, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
      const abort = () => killTree(child)
      ctx.signal.addEventListener('abort', abort, { once: true })
      let stderr = ''
      child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-6000) })
      let exitCode = -1
      try {
        exitCode = await new Promise<number>((resolve, reject) => {
          child.once('error', reject)
          child.once('close', code => resolve(code ?? -1))
        })
      } finally { ctx.signal.removeEventListener('abort', abort) }
      if (ctx.signal.aborted) throw new ToolError('ASCII rendering was cancelled; staged output was removed.')
      if (exitCode !== 0) throw new ToolError(`FFmpeg ASCII render failed (exit ${exitCode}). ${stderr.trim()}`)
      const rendered = await fs.promises.stat(outputTemp).catch(() => null)
      if (!rendered?.isFile() || rendered.size < 256) throw new ToolError('FFmpeg did not produce a credible render file.')
      await commitBinaryAtomically(outputTemp, destination, input.overwrite === true, stagingRoot)
      return { text: `Rendered ${parsed.frames.length} ASCII frames to ${destination} (${extension.slice(1).toUpperCase()})\\nFPS: ${fps} | Canvas: ${width}x${height} | Font: ${path.basename(fontFile)} | Size: ${rendered.size} bytes\\nEditable .txt source preserved.` }
    } catch (error) {
      if (error instanceof ToolError) {
        if (error.message.includes('previous output is preserved at')) preserveStagingForRecovery = true
        throw error
      }
      throw new ToolError(`ASCII render failed: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (!preserveStagingForRecovery) await fs.promises.rm(stagingRoot, { recursive: true, force: true }).catch(() => {})
    }
  },
}

const framesToAscii: Tool = {
  kind: 'write',
  schema: {
    name: 'frames_to_ascii',
    description: 'Convert a folder previously created by extract_video_frames into an animated ASCII sequence or standalone offline HTML player. Reads frames.json and reuses the extracted images instead of decoding the source video again.',
    input_schema: {
      type: 'object',
      properties: {
        input_dir: { type: 'string', description: 'Folder created by extract_video_frames containing frames.json and numbered frames.' },
        output: { type: 'string', description: 'Destination .txt or .html file.' },
        width: { type: 'number', description: 'Character columns (20–240, default 100).' },
        height: { type: 'number', description: 'Character rows (8–120, default 40).' },
        fps: { type: 'number', description: 'Playback FPS (0.1–15; defaults to manifest sampling FPS clamped to this range).' },
        max_frames: { type: 'number', description: 'Maximum frames to convert (1–600, default 180).' },
        ramp: { type: 'string', description: 'Dark-to-light character ramp.' },
        theme: { type: 'string', enum: ['dark', 'light', 'green'], description: 'HTML player theme.' },
        overwrite: { type: 'boolean', description: 'Allow replacing existing output. Default false.' },
      },
      required: ['input_dir', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input_dir'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const inputDir = resolvePath(str(input, 'input_dir'), ctx.workspace)
    const destination = resolvePath(str(input, 'output'), ctx.workspace)
    if (!['.txt', '.html'].includes(path.extname(destination).toLowerCase())) throw new ToolError('Output must use .txt or .html.')
    const realInputDir = await fs.promises.realpath(inputDir).catch(() => null)
    if (!realInputDir) throw new ToolError('Frame folder could not be resolved.')
    const manifestSource = await readContainedProjectFile(realInputDir, 'frames.json')
    if (manifestSource === null) throw new ToolError('frames.json not found inside the frame folder. Use extract_video_frames to create a numbered frame folder first.')
    let manifest: { format?: string; samplingFps?: number; frames?: Array<{ file?: string }> }
    try { manifest = JSON.parse(manifestSource) } catch { throw new ToolError('frames.json is not valid JSON.') }
    const format = manifest.format
    if (!['png', 'jpg'].includes(String(format))) throw new ToolError('Frame manifest has an unsupported image format.')
    const names = (manifest.frames ?? []).map(frame => frame.file ?? '')
    if (!names.length || names.length > 2000 || names.some((name, index) => name !== `frame-${String(index + 1).padStart(5, '0')}.${format}`)) {
      throw new ToolError('Frame manifest is empty, too large, or does not contain a contiguous numbered frame sequence.')
    }
    const maxFrames = Math.round(num(input, 'max_frames') ?? 180)
    const width = Math.round(num(input, 'width') ?? 100)
    const height = Math.round(num(input, 'height') ?? 40)
    const fps = num(input, 'fps') ?? Math.max(0.1, Math.min(15, manifest.samplingFps ?? 6))
    const ramp = str(input, 'ramp', false) || '@%#*+=-:. '
    if (maxFrames < 1 || maxFrames > 600) throw new ToolError('Maximum frames must be between 1 and 600.')
    if (width < 20 || width > 240 || height < 8 || height > 120) throw new ToolError('ASCII dimensions must be width 20–240 and height 8–120.')
    if (fps < 0.1 || fps > 15) throw new ToolError('Playback FPS must be between 0.1 and 15.')
    if (ramp.length < 2 || ramp.length > 128) throw new ToolError('Character ramp must contain 2–128 characters.')
    const count = Math.min(maxFrames, names.length)
    for (const name of names.slice(0, count)) {
      const realFrame = await fs.promises.realpath(path.join(realInputDir, name)).catch(() => null)
      const stat = realFrame ? await fs.promises.stat(realFrame).catch(() => null) : null
      if (!realFrame || !isPathInside(realFrame, realInputDir) || !stat?.isFile()) throw new ToolError(`Frame image is missing or resolves outside the frame folder: ${name}`)
    }
    if (!fs.existsSync(path.dirname(destination))) throw new ToolError('Output folder does not exist.')
    if (await fs.promises.stat(destination).catch(() => null) && input.overwrite !== true) throw new ToolError(`Output already exists: ${destination}`)
    const frameBytes = width * height
    const frames: string[] = []
    let pending: Uint8Array = new Uint8Array(0)
    let stderr = ''
    const pattern = path.join(realInputDir, `frame-%05d.${format}`)
    const child = spawn('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-framerate', String(fps), '-start_number', '1', '-i', pattern,
      '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=gray`,
      '-frames:v', String(count), '-an', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    let totalBytes = 0
    child.stdout?.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length
      if (totalBytes > frameBytes * count + frameBytes) { killTree(child); return }
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk
      while (pending.length >= frameBytes && frames.length < count) {
        frames.push(videoFrameToAscii(pending.subarray(0, frameBytes), width, height, ramp))
        pending = pending.subarray(frameBytes)
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-5000) })
    let exitCode = -1
    try {
      exitCode = await new Promise<number>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve(code ?? -1))
      })
    } catch (error) {
      throw new ToolError(`Could not start FFmpeg: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      ctx.signal.removeEventListener('abort', abort)
    }
    if (ctx.signal.aborted) throw new ToolError('Frame-to-ASCII conversion was cancelled.')
    if (exitCode !== 0) throw new ToolError(`FFmpeg could not convert the extracted frames (exit ${exitCode}). ${stderr.trim()}`)
    if (!frames.length) throw new ToolError('No ASCII frames were produced from the extraction folder.')
    const extension = path.extname(destination).toLowerCase()
    const output = extension === '.html'
      ? buildAsciiPlayerHtml({ frames, fps, title: path.basename(inputDir), theme: (str(input, 'theme', false) || 'dark') as 'dark' | 'light' | 'green' })
      : `WICKED AI — EXTRACTED FRAMES TO ASCII\nSource folder: ${path.basename(inputDir)}\nGrid: ${width}x${height} | FPS: ${fps} | Frames: ${frames.length}\nRamp: ${ramp}\n\n${frames.map((frame, index) => `FRAME ${String(index + 1).padStart(4, '0')}\n${frame}`).join('\n\n')}\n`
    await writeTextAtomically(destination, output, input.overwrite === true)
    return { text: `Converted ${frames.length} previously extracted images to animated ASCII: ${destination}\n${extension === '.html' ? 'Standalone offline HTML player created.' : 'Editable ASCII frame sequence created.'}` }
  },
}

const imageToAscii: Tool = {
  kind: 'write',
  schema: {
    name: 'image_to_ascii',
    description: 'Convert a still image into editable ASCII art using FFmpeg. Supports PNG, JPEG, WebP, GIF, BMP and TIFF. Preserves aspect ratio inside a configurable character grid and writes a .txt file.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Source image path, absolute or relative to the workspace.' },
        output: { type: 'string', description: 'Destination .txt path, absolute or relative to the workspace.' },
        width: { type: 'number', description: 'Character columns (default 100, range 20–240).' },
        height: { type: 'number', description: 'Character rows (default 40, range 8–120).' },
        ramp: { type: 'string', description: 'Dark-to-light character ramp (default @%#*+=-:. ).' },
        overwrite: { type: 'boolean', description: 'Allow replacing an existing output file. Default false.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const source = resolvePath(str(input, 'input'), ctx.workspace)
    const destination = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.(png|jpe?g|webp|gif|bmp|tiff?)$/i.test(source)) throw new ToolError('Input must be PNG, JPEG, WebP, GIF, BMP or TIFF.')
    if (!/\.txt$/i.test(destination)) throw new ToolError('Output must use the .txt extension.')
    const stat = await fs.promises.stat(source).catch(() => null)
    if (!stat?.isFile()) throw new ToolError(`Image file not found: ${source}`)
    const width = Math.round(num(input, 'width') ?? 100)
    const height = Math.round(num(input, 'height') ?? 40)
    const ramp = str(input, 'ramp', false) || '@%#*+=-:. '
    if (width < 20 || width > 240 || height < 8 || height > 120) throw new ToolError('ASCII dimensions must be width 20–240 and height 8–120.')
    if (ramp.length < 2 || ramp.length > 128) throw new ToolError('Character ramp must contain 2–128 characters.')
    const existing = await fs.promises.stat(destination).catch(() => null)
    if (existing && input.overwrite !== true) throw new ToolError(`Output already exists; set overwrite=true to replace it: ${destination}`)
    if (!fs.existsSync(path.dirname(destination))) throw new ToolError(`Output folder does not exist: ${path.dirname(destination)}`)
    const child = spawn('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', source, '-frames:v', '1',
      '-vf', `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=gray`,
      '-an', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1',
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    const chunks: Buffer[] = []
    let bytes = 0
    let stderr = ''
    child.stdout?.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes <= width * height + 1) chunks.push(chunk)
      else killTree(child)
    })
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-4000) })
    const exitCode = await new Promise<number>((resolve, reject) => {
      child.once('error', reject)
      child.once('close', code => resolve(code ?? -1))
    }).finally(() => ctx.signal.removeEventListener('abort', abort))
    if (ctx.signal.aborted) throw new ToolError('Image-to-ASCII conversion was cancelled.')
    if (exitCode !== 0) throw new ToolError(`FFmpeg failed (exit ${exitCode}). Is FFmpeg installed and on PATH? ${stderr.trim()}`)
    const pixels = Buffer.concat(chunks)
    if (pixels.length !== width * height) throw new ToolError(`FFmpeg returned an incomplete image frame (${pixels.length}/${width * height} bytes).`)
    const art = videoFrameToAscii(pixels, width, height, ramp)
    const output = `WICKED AI — IMAGE TO ASCII\nSource: ${path.basename(source)}\nGrid: ${width}x${height} characters\nRamp: ${ramp}\n\n${art}\n`
    const temporary = `${destination}.wicked-tmp`
    try {
      await fs.promises.writeFile(temporary, output, { flag: 'wx' })
      if (input.overwrite === true) await fs.promises.rm(destination, { force: true })
      await fs.promises.rename(temporary, destination)
    } catch (error) {
      await fs.promises.rm(temporary, { force: true }).catch(() => {})
      throw error
    }
    return { text: `Created ASCII image: ${destination}\nGrid: ${width}x${height} characters. The output is editable plain text.` }
  },
}

const subtitleValidate: Tool = {
  kind: 'read',
  schema: {
    name: 'subtitle_validate',
    description: 'Validate an SRT or WebVTT subtitle file. Reports valid cue count, malformed timestamps, missing text, out-of-order cues, and overlapping cues without modifying the file.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Subtitle file path, absolute or relative to the workspace.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\.(srt|vtt)$/i.test(file)) throw new ToolError('Subtitle file must use .srt or .vtt.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Subtitle file not found: ${file}`)
    const result = parseSubtitles(source)
    const summary = [
      `Format: ${result.format.toUpperCase()} | Valid cues: ${result.cues.length} | Overlaps: ${result.overlaps}`,
      result.errors.length ? `Issues:\n- ${result.errors.join('\n- ')}` : 'No structural or timestamp errors found.',
    ]
    return { text: summary.join('\n') }
  },
}

const subtitleConvert: Tool = {
  kind: 'write',
  schema: {
    name: 'subtitle_convert',
    description: 'Convert subtitle files between SRT and WebVTT while preserving cue timing, text, and WebVTT cue settings where possible. Validates the source before writing.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Source .srt or .vtt path.' },
        output: { type: 'string', description: 'Destination .srt or .vtt path; extension selects format.' },
        overwrite: { type: 'boolean', description: 'Allow replacing an existing output file. Default false.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const outputPath = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.(srt|vtt)$/i.test(sourcePath) || !/\.(srt|vtt)$/i.test(outputPath)) throw new ToolError('Both subtitle paths must use .srt or .vtt.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Subtitle file not found: ${sourcePath}`)
    const parsed = parseSubtitles(source)
    if (parsed.errors.length) throw new ToolError(`Source subtitles contain errors; fix them before conversion:\n- ${parsed.errors.join('\n- ')}`)
    const format = path.extname(outputPath).slice(1).toLowerCase() as 'srt' | 'vtt'
    const existing = await fs.promises.stat(outputPath).catch(() => null)
    if (existing && input.overwrite !== true) throw new ToolError(`Output already exists; set overwrite=true to replace it: ${outputPath}`)
    if (!fs.existsSync(path.dirname(outputPath))) throw new ToolError(`Output folder does not exist: ${path.dirname(outputPath)}`)
    const temporary = `${outputPath}.wicked-tmp`
    try {
      await fs.promises.writeFile(temporary, formatSubtitles(parsed.cues, format), { flag: 'wx' })
      if (input.overwrite === true) await fs.promises.rm(outputPath, { force: true })
      await fs.promises.rename(temporary, outputPath)
    } catch (error) {
      await fs.promises.rm(temporary, { force: true }).catch(() => {})
      throw error
    }
    return { text: `Converted ${parsed.cues.length} cues: ${sourcePath} → ${outputPath} (${format.toUpperCase()}).` }
  },
}

function escapeFfmpegFilterPath(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/,/g, '\\,').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

const subtitleBurnIn: Tool = {
  kind: 'write',
  schema: {
    name: 'subtitle_burn_in',
    description: 'Render SRT or WebVTT captions permanently into a video using FFmpeg/libass. Validates cues first, supports readable typography/placement controls, preserves the original file, and writes a new H.264 video.',
    input_schema: {
      type: 'object',
      properties: {
        video: { type: 'string', description: 'Source video path.' },
        subtitles: { type: 'string', description: 'SRT or WebVTT subtitle file.' },
        output: { type: 'string', description: 'New output video path (.mp4, .mkv, or .mov).' },
        font_name: { type: 'string', description: 'Installed font family name (default Arial).' },
        font_size: { type: 'number', description: 'Caption font size (12–64, default 28).' },
        margin_v: { type: 'number', description: 'Vertical bottom margin in pixels (0–200, default 36).' },
        alignment: { type: 'number', description: 'ASS alignment: 2 bottom-center, 5 middle-center, 8 top-center (default 2).' },
        outline: { type: 'number', description: 'Text outline thickness (0–6, default 2).' },
      },
      required: ['video', 'subtitles', 'output'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'video'), ws), resolvePath(str(input, 'subtitles'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const video = resolvePath(str(input, 'video'), ctx.workspace)
    const subtitlePath = resolvePath(str(input, 'subtitles'), ctx.workspace)
    const output = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.(mp4|mov|mkv|webm|avi|m4v)$/i.test(video)) throw new ToolError('Source must be a supported video file.')
    if (!/\.(srt|vtt)$/i.test(subtitlePath)) throw new ToolError('Subtitle input must be .srt or .vtt.')
    if (!/\.(mp4|mkv|mov)$/i.test(output)) throw new ToolError('Output must use .mp4, .mkv, or .mov.')
    const [videoStat, subtitleSource] = await Promise.all([
      fs.promises.stat(video).catch(() => null),
      fs.promises.readFile(subtitlePath, 'utf8').catch(() => null),
    ])
    if (!videoStat?.isFile()) throw new ToolError(`Video file not found: ${video}`)
    if (subtitleSource === null) throw new ToolError(`Subtitle file not found: ${subtitlePath}`)
    const parsed = parseSubtitles(subtitleSource)
    if (parsed.errors.length) throw new ToolError(`Subtitle file must be corrected before rendering:\n- ${parsed.errors.join('\n- ')}`)
    const fontSize = Math.round(num(input, 'font_size') ?? 28)
    const marginV = Math.round(num(input, 'margin_v') ?? 36)
    const alignment = Math.round(num(input, 'alignment') ?? 2)
    const outline = num(input, 'outline') ?? 2
    const fontName = str(input, 'font_name', false) || 'Arial'
    if (fontSize < 12 || fontSize > 64) throw new ToolError('Font size must be 12–64.')
    if (marginV < 0 || marginV > 200) throw new ToolError('Vertical margin must be 0–200.')
    if (![2, 5, 8].includes(alignment)) throw new ToolError('Alignment must be 2 (bottom), 5 (middle), or 8 (top).')
    if (outline < 0 || outline > 6) throw new ToolError('Outline thickness must be 0–6.')
    if (!/^[\p{L}\p{N} _-]{1,48}$/u.test(fontName)) throw new ToolError('Font name contains unsupported characters.')
    if (await fs.promises.stat(output).catch(() => null)) throw new ToolError(`Output already exists; choose a new filename: ${output}`)
    if (!fs.existsSync(path.dirname(output))) throw new ToolError('Output folder does not exist.')
    const tempRoot = await fs.promises.mkdtemp(path.join(path.dirname(output), '.wicked-subtitles-'))
    const srtFile = path.join(tempRoot, 'captions.srt')
    const outputTemp = path.join(tempRoot, `rendered${path.extname(output)}`)
    try {
      await fs.promises.writeFile(srtFile, formatSubtitles(parsed.cues, 'srt'), 'utf8')
    } catch (error) {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
      throw new ToolError(`Could not stage subtitle track: ${error instanceof Error ? error.message : String(error)}`)
    }
    const style = `FontName=${fontName},FontSize=${fontSize},PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,BorderStyle=1,Outline=${outline},Shadow=1,Alignment=${alignment},MarginV=${marginV}`
    const filter = `subtitles=filename='${escapeFfmpegFilterPath(srtFile)}':force_style='${style}'`
    const args = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-i', video, '-vf', filter, '-map', '0:v:0', '-map', '0:a?', '-map_metadata', '0', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-c:a', 'aac', '-b:a', '192k', '-y', outputTemp]
    const child = spawn('ffmpeg', args, { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] })
    const abort = () => killTree(child)
    ctx.signal.addEventListener('abort', abort, { once: true })
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-8000) })
    let exitCode = -1
    let spawnError: Error | null = null
    try {
      exitCode = await new Promise<number>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', code => resolve(code ?? -1))
      })
    } catch (error) {
      spawnError = error instanceof Error ? error : new Error(String(error))
    } finally {
      ctx.signal.removeEventListener('abort', abort)
    }
    if (spawnError) {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
      throw new ToolError(`Could not start FFmpeg: ${spawnError.message}`)
    }
    if (ctx.signal.aborted) {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
      throw new ToolError('Subtitle rendering was cancelled; temporary output was removed.')
    }
    if (exitCode !== 0) {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
      throw new ToolError(`FFmpeg subtitle rendering failed (exit ${exitCode}). This requires FFmpeg with the subtitles/libass filter and an H.264 encoder. ${stderr.trim()}`)
    }
    const rendered = await fs.promises.stat(outputTemp).catch(() => null)
    if (!rendered?.isFile() || rendered.size < 1024) {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
      throw new ToolError('FFmpeg reported success but did not produce a valid-sized video output.')
    }
    try {
      // A same-volume hard link publishes the completed file atomically and fails
      // if another process creates the destination after our initial existence check.
      await fs.promises.link(outputTemp, output)
      await fs.promises.unlink(outputTemp)
    } catch (error) {
      throw new ToolError(`Could not safely finalize rendered video without replacing an existing file: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      await fs.promises.rm(tempRoot, { recursive: true, force: true })
    }
    return { text: `Rendered ${parsed.cues.length} subtitle cues into a new video: ${output}\nStyle: ${fontName}, ${fontSize}px, alignment ${alignment}. Original video and subtitle files were preserved. Review the rendered result before delivery.` }
  },
}

const mediaCapabilities: Tool = {
  kind: 'read',
  schema: {
    name: 'media_capabilities',
    description: 'Check which optional local creative backends are installed and available on PATH, including FFmpeg, ffprobe, Blender, ImageMagick, yt-dlp, whisper.cpp CLI, and Python. Does not install or modify anything.',
    input_schema: { type: 'object', properties: {} },
  },
  paths: () => [],
  async run() {
    const candidates: Array<{ name: string; binary: string; args: string[]; purpose: string }> = [
      { name: 'FFmpeg', binary: 'ffmpeg', args: ['-version'], purpose: 'video conversion, frame extraction, image/video ASCII' },
      { name: 'FFprobe', binary: 'ffprobe', args: ['-version'], purpose: 'media metadata and stream inspection' },
      { name: 'Blender', binary: 'blender', args: ['--version'], purpose: '3D scenes, rendering, and asset processing' },
      { name: 'ImageMagick', binary: 'magick', args: ['-version'], purpose: 'image transforms and batch asset processing' },
      { name: 'yt-dlp', binary: 'yt-dlp', args: ['--version'], purpose: 'user-authorized media source retrieval' },
      { name: 'whisper.cpp', binary: 'whisper-cli', args: ['--help'], purpose: 'local speech transcription when model files are installed' },
      { name: 'Python', binary: process.platform === 'win32' ? 'python' : 'python3', args: ['--version'], purpose: 'local creative and data-processing scripts' },
    ]
    const results = candidates.map(candidate => {
      const probe = spawnSync(candidate.binary, candidate.args, { encoding: 'utf8', timeout: 2500, windowsHide: true })
      const available = !probe.error && probe.status === 0
      const firstLine = (probe.stdout || probe.stderr || '').split(/\r?\n/)[0]?.trim() ?? ''
      return `- ${candidate.name}: ${available ? `available (${firstLine.slice(0, 100) || 'version detected'})` : 'not detected'} — ${candidate.purpose}`
    })
    const subtitleFilters = spawnSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', timeout: 3000, windowsHide: true })
    const subtitleFilterAvailable = !subtitleFilters.error && subtitleFilters.status === 0 && /\bsubtitles\b/.test(subtitleFilters.stdout || '')
    const filterList = subtitleFilters.stdout || ''
    const drawtextAvailable = !subtitleFilters.error && subtitleFilters.status === 0 && /\bdrawtext\b/.test(filterList)
    const gifPaletteAvailable = !subtitleFilters.error && subtitleFilters.status === 0 && /\bpalettegen\b/.test(filterList) && /\bpaletteuse\b/.test(filterList)
    const encoders = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 3000, windowsHide: true })
    const h264Available = !encoders.error && encoders.status === 0 && /\blibx264\b/.test(encoders.stdout || '')
    const availableCount = results.filter(line => line.includes(': available')).length
    return { text: `Local creative backends: ${availableCount}/${candidates.length} detected\n${results.join('\n')}\n- FFmpeg subtitles/libass filter: ${subtitleFilterAvailable ? 'available' : 'not detected'}\n- FFmpeg drawtext filter: ${drawtextAvailable ? 'available' : 'not detected'}\n- FFmpeg GIF palette filters: ${gifPaletteAvailable ? 'available' : 'not detected'}\n- FFmpeg libx264 encoder: ${h264Available ? 'available' : 'not detected'}\n\nAnimated ASCII HTML playback is built into Wicked AI and works offline. Subtitle burn-in requires both FFmpeg subtitle filter and an H.264 encoder. This is a PATH/filter check only; it does not verify optional model weights, codecs, GPU support, or full runtime compatibility.` }
  },
}

const inspectGameProject: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_game_project',
    description: 'Inspect a game project and identify Roblox/Rojo, FiveM, RedM, and common 3D asset structures. Reports manifests, likely engine, source files, and missing expected files without changing anything.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Project folder, absolute or relative to workspace. Defaults to workspace.' } } },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path', false) || '.', ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path', false) || '.', ctx.workspace)
    const stat = await fs.promises.stat(root).catch(() => null)
    if (!stat?.isDirectory()) throw new ToolError(`Project folder not found: ${root}`)
    const files = await fg(['**/*'], { cwd: root, ignore: IGNORE, dot: true, onlyFiles: true, suppressErrors: true, followSymbolicLinks: false })
    const names = new Set(files.map(file => file.replace(/\\/g, '/')))
    const has = (name: string) => names.has(name)
    const engines: string[] = []
    if (has('fxmanifest.lua') || has('__resource.lua')) {
      const manifest = has('fxmanifest.lua') ? await readGameProjectManifest(root) : ''
      engines.push(/game\s*['"]rdr3['"]|rdr3_warning/i.test(manifest) ? 'RedM / Red Dead Redemption 2' : 'FiveM / GTA V')
    }
    if (has('default.project.json') || files.some(file => /\.rbxlx?$/i.test(file)) || files.some(file => /\.server\.lua$|\.client\.lua$/.test(file))) engines.push('Roblox / Luau (verify Rojo mapping)')
    if (files.some(file => /\.(obj|fbx|gltf|glb|blend|ydr|ydd|yft|ytd|rpf)$/i.test(file))) engines.push('3D or game asset content detected')
    const missing: string[] = []
    if (engines.some(engine => engine.startsWith('FiveM')) && !has('fxmanifest.lua')) missing.push('fxmanifest.lua (legacy __resource.lua detected)')
    if (engines.some(engine => engine.startsWith('RedM')) && !has('fxmanifest.lua')) missing.push('fxmanifest.lua')
    if (has('fxmanifest.lua') && !has('client.lua') && !has('client/main.lua')) missing.push('client-side script')
    if (has('fxmanifest.lua') && !has('server.lua') && !has('server/main.lua')) missing.push('server-side script')
    if (engines.some(engine => engine.startsWith('Roblox')) && !has('default.project.json')) missing.push('default.project.json (Rojo project mapping)')
    const shown = files.slice(0, 160)
    return { text: [
      `Project: ${root}`,
      `Detected: ${engines.length ? engines.join('; ') : 'Unknown / generic project'}`,
      `Files scanned: ${files.length}`,
      missing.length ? `Review: ${missing.join('; ')}` : 'No obvious expected-file gaps detected from filename inspection.',
      'Files:',
      ...shown.map(file => `- ${file}`),
      files.length > shown.length ? `… and ${files.length - shown.length} more` : '',
      'Detection is heuristic; inspect manifests and runtime configuration before assuming compatibility.',
    ].filter(Boolean).join('\n') }
  },
}

const validateGameProject: Tool = {
  kind: 'read',
  schema: {
    name: 'validate_game_project',
    description: 'Validate a Roblox/Rojo, FiveM, or RedM project manifest and the local files it references. Checks JSON structure, platform target, script/UI paths, and missing files; does not launch the game or guarantee engine compatibility.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Project folder path, relative to workspace or absolute.' },
        engine: { type: 'string', enum: ['auto', 'roblox', 'fivem', 'redm'], description: 'Expected engine; auto-detect by manifest when omitted.' },
      },
      required: ['path'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    const stat = await fs.promises.stat(root).catch(() => null)
    if (!stat?.isDirectory()) throw new ToolError(`Game project folder not found: ${root}`)
    const requested = str(input, 'engine', false) || 'auto'
    const [rojo, cfx] = await Promise.all([
      readGameProjectManifest(root, 'default.project.json').then(value => value || undefined),
      readGameProjectManifest(root, 'fxmanifest.lua').then(value => value || undefined),
    ])
    const parsed = inspectGameProjectManifest(requested as 'auto' | 'roblox' | 'fivem' | 'redm', { rojo, cfx })
    const engine = parsed.engine
    const issues = [...parsed.issues]
    const checked = new Set<string>()
    const rootReal = await fs.promises.realpath(root).catch(() => root)
    const resolveSafeReference = async (relative: string): Promise<string | null> => {
      const target = path.resolve(root, relative)
      if (!isInside(target, root)) {
        issues.push(`Path escapes project folder: ${relative}`)
        return null
      }
      const real = await fs.promises.realpath(target).catch(() => null)
      if (!real) return null
      if (!isInside(real, rootReal)) {
        issues.push(`Referenced path resolves outside project folder (symbolic link): ${relative}`)
        return null
      }
      return real
    }
    const exists = async (relative: string) => {
      if (relative.startsWith('@')) return true
      if (/[?*[{]/.test(relative)) {
        const matches = await fg(relative.replace(/\\\\/g, '/'), {
          cwd: root, onlyFiles: true, ignore: IGNORE, suppressErrors: true,
          followSymbolicLinks: false, unique: true,
        })
        let safeMatches = 0
        for (const match of matches) {
          const real = await resolveSafeReference(match)
          if (real) { checked.add(match); safeMatches++ }
        }
        if (!safeMatches) issues.push(`No safe files match manifest pattern: ${relative}`)
        return safeMatches > 0
      }
      const real = await resolveSafeReference(relative)
      if (!real) {
        const target = path.resolve(root, relative)
        const found = await fs.promises.lstat(target).catch(() => null)
        if (found?.isSymbolicLink()) issues.push(`Referenced path is missing or resolves outside project folder: ${relative}`)
        else issues.push(`Referenced file or folder is missing: ${relative}`)
        return false
      }
      checked.add(relative)
      return true
    }
    for (const ref of parsed.references) await exists(ref)
    const fivemAudit = cfx !== undefined && (engine === 'fivem' || engine === 'redm') ? auditFiveMManifest(cfx) : null
    const manifestFindings = fivemAudit?.findings ?? []
    const serverEventReports: Array<{ file: string; events: number; findings: Array<{ severity: 'review'; event: string; line: number; message: string }> }> = []
    if (fivemAudit && cfx) {
      const manifestSource = stripLuaComments(cfx)
      const serverFiles = new Set<string>()
      for (const match of manifestSource.matchAll(/\bserver_script\s+['"]([^'"]+)['"]/gi)) serverFiles.add(match[1]!)
      for (const block of manifestSource.matchAll(/\bserver_scripts\s*\{([^}]*)\}/gi)) {
        for (const item of block[1]!.matchAll(/['"]([^'"]+\.lua)['"]/gi)) serverFiles.add(item[1]!)
      }
      const expandedServerFiles = new Set<string>()
      for (const file of serverFiles) {
        if (/[?*[{]/.test(file)) {
          const matches = await fg(file.replace(/\\/g, '/'), {
            cwd: root, onlyFiles: true, ignore: IGNORE, suppressErrors: true,
            followSymbolicLinks: false, unique: true,
          })
          for (const match of matches) expandedServerFiles.add(match)
        } else expandedServerFiles.add(file)
      }
      for (const file of [...expandedServerFiles].slice(0, 40)) {
        if (!isInside(path.resolve(root, file), root)) continue
        const target = await resolveSafeReference(file)
        if (!target) continue
        const info = await fs.promises.stat(target).catch(() => null)
        if (!info?.isFile() || info.size > 256 * 1024 || !/\.lua$/i.test(file)) continue
        const source = await fs.promises.readFile(target, 'utf8').catch(() => '')
        const report = auditFiveMServerEvents(source)
        if (report.events.length) serverEventReports.push({ file, events: report.events.length, findings: report.findings })
      }
    }
    return { text: [
      `Project: ${root}`,
      `Engine: ${engine.toUpperCase()}`,
      `Manifest references checked: ${checked.size}`,
      fivemAudit ? `FiveM manifest: fx_version=${fivemAudit.fxVersion ?? 'missing'}, game=${fivemAudit.game ?? 'missing'}` : '',
      fivemAudit ? `Manifest directives: ${fivemAudit.directives.join(', ') || 'none'}` : '',
      issues.length ? `Path/manifest issues ( ${issues.length} ):\n- ${issues.join('\n- ')}` : 'Manifest references and local paths passed these checks.',
      manifestFindings.length ? `Static manifest findings:\n- ${manifestFindings.map(item => `[${item.severity.toUpperCase()}] ${item.message}`).join('\n- ')}` : fivemAudit ? 'Static FiveM manifest checks passed.' : '',
      serverEventReports.length ? 'Server event security review:\n' + serverEventReports.map(report => '- ' + report.file + ': ' + report.events + ' remote event(s)' + (report.findings.length ? '\n' + report.findings.map(item => '  [REVIEW] line ' + item.line + ' ' + item.event + ': ' + item.message).join('\n') : '; no obvious heuristic warnings')).join('\n') : fivemAudit ? 'No server-side remote event registrations found in declared Lua server scripts (or no bounded server script could be read).' : '',
      'Static inspection only: this does not execute Lua, resolve runtime exports, validate game natives, launch FXServer, or guarantee in-game compatibility.',
    ].filter(Boolean).join('\n') }
  },
}



const auditRobloxRemoteContractsTool: Tool = {
  kind: 'read',
  schema: {
    name: 'audit_roblox_remote_contracts',
    description: 'Match literal Roblox RemoteEvent/RemoteFunction declarations, client sends, server handlers, and response listeners across a local Luau project. Reports unmatched contracts and duplicate declarations. Read-only static heuristic; does not execute scripts or connect to Roblox.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Roblox/Rojo project folder inside the current workspace.' } }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isInside(root, ctx.workspace)) throw new ToolError('Roblox remote analysis must stay inside the current workspace.')
    const stat = await fs.promises.stat(root).catch(() => null)
    if (!stat?.isDirectory()) throw new ToolError('Roblox project folder not found.')
    const rootReal = await fs.promises.realpath(root)
    const files = await fg(['**/*.lua', '**/*.luau'], { cwd: root, ignore: IGNORE, onlyFiles: true, dot: true, suppressErrors: true, followSymbolicLinks: false, unique: true })
    const inputs: Array<{ path: string; source: string }> = []
    for (const file of files.slice(0, 80)) {
      const absolute = path.resolve(root, file)
      if (!isInside(absolute, root)) continue
      const real = await fs.promises.realpath(absolute).catch(() => null)
      if (!real || !isInside(real, rootReal)) continue
      const info = await fs.promises.stat(real).catch(() => null)
      if (!info?.isFile() || info.size > 256 * 1024) continue
      inputs.push({ path: file, source: await fs.promises.readFile(real, 'utf8').catch(() => '') })
    }
    const contracts = analyzeRobloxRemoteContracts(inputs)
    const findings = contracts.flatMap(item => item.findings.map(f => '- [' + f.severity.toUpperCase() + '] ' + item.name + ': ' + f.message))
    return { text: [
      'Project: ' + root,
      'Luau files scanned: ' + inputs.length + '/' + Math.min(files.length, 80) + ' (maximum 80 files, 256 KiB each)',
      'Literal remote contracts found: ' + contracts.length,
      ...contracts.map(item => '- ' + item.name + (item.kind ? ' (' + item.kind + ')' : '') + ': ' + item.declarations.length + ' declaration(s), ' + item.operations.length + ' operation(s)'),
      findings.length ? 'Contract review findings:\n' + findings.join('\n') : 'No unmatched or duplicate literal remote contracts detected.',
      files.length > 80 ? 'File scan capped at 80 files.' : '',
      'Static heuristic only: dynamic instance names, indirect aliases, module-returned remotes, metatables, and control flow may not be resolved. Findings require manual review; no scripts are executed and no Roblox service is contacted.',
    ].filter(Boolean).join('\n') }
  },
}

const auditRobloxProject: Tool = {
  kind: 'read',
  schema: {
    name: 'audit_roblox_project',
    description: 'Run a bounded, read-only Luau project audit for RemoteEvent/RemoteFunction trust boundaries, DataStore error handling, dynamic code loading, and outbound HTTP. Does not execute scripts or connect to Roblox.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Roblox/Rojo project folder, relative to workspace or absolute.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    const rootStat = await fs.promises.stat(root).catch(() => null)
    if (!rootStat?.isDirectory()) throw new ToolError(`Roblox project folder not found: ${root}`)
    const rootReal = await fs.promises.realpath(root).catch(() => root)
    const files = await fg(['**/*.lua', '**/*.luau'], { cwd: root, ignore: IGNORE, onlyFiles: true, dot: true, suppressErrors: true, followSymbolicLinks: false, unique: true })
    const findings: Array<{ file?: string; severity: string; line: number; rule: string; message: string }> = []
    let handlers = 0
    let datastoreCalls = 0
    let scanned = 0
    let focusAcquired = false
    let focusReleased = false
    let resourceStopCleanup = false
    for (const file of files.slice(0, 80)) {
      if (!isInside(path.resolve(root, file), root)) continue
      const target = await fs.promises.realpath(path.join(root, file)).catch(() => null)
      if (!target || !isInside(target, rootReal)) continue
      const info = await fs.promises.stat(target).catch(() => null)
      if (!info?.isFile() || info.size > 256 * 1024) continue
      const source = await fs.promises.readFile(target, 'utf8').catch(() => '')
      const report = auditRobloxScripts(source, file)
      scanned++
      handlers += report.remoteHandlers.length
      datastoreCalls += report.datastoreCalls.length
      findings.push(...report.findings.map(item => ({ ...item, file: item.file ?? file })))
    }
    return { text: [
      `Project: ${root}`,
      `Luau files scanned: ${scanned}/${Math.min(files.length, 80)} (maximum 80 files, 256 KiB each)`,
      `Remote server handlers: ${handlers}`,
      `DataStore calls: ${datastoreCalls}`,
      findings.length ? `Static review findings (${findings.length}):\n${findings.slice(0, 100).map(item => `- [${item.severity.toUpperCase()}] ${item.file}:${item.line} ${item.rule}: ${item.message}`).join('\n')}` : 'No heuristic findings in the scanned files.',
      files.length > 80 ? 'File scan was capped at 80 files.' : '',
      'Static heuristic only: it does not parse full Luau control flow, prove vulnerabilities, run scripts, inspect live Roblox places, or guarantee security.',
    ].filter(Boolean).join('\n') }
  },
}

const auditFiveMNuiProject: Tool = {
  kind: 'read',
  schema: {
    name: 'audit_fivem_nui',
    description: 'Audit a FiveM/RedM resource NUI bridge: callback responses, browser endpoint matching, duplicate callback registrations, focus lifecycle cleanup, and strict-mode configuration. Read-only; never contacts a server.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'FiveM/RedM resource folder, relative to workspace or absolute.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    const rootStat = await fs.promises.stat(root).catch(() => null)
    if (!rootStat?.isDirectory()) throw new ToolError(`FiveM resource folder not found: ${root}`)
    const [workspaceReal, rootReal] = await Promise.all([fs.promises.realpath(ctx.workspace), fs.promises.realpath(root)])
    if (!isInside(rootReal, workspaceReal)) throw new ToolError('NUI audit root resolves outside the current workspace.')
    const manifest = await readGameProjectManifest(root)
    const files = await fg(['**/*.lua', '**/*.js', '**/*.ts'], { cwd: root, ignore: IGNORE, onlyFiles: true, dot: true, suppressErrors: true, followSymbolicLinks: false, unique: true })
    const callbacks: Array<{ name: string; file: string; line: number; responds: boolean }> = []
    const endpoints: Array<{ name: string; file: string; line: number }> = []
    const findings: Array<{ file?: string; severity: string; line: number; rule: string; message: string }> = []
    let scanned = 0
    let focusAcquired = false
    let focusReleased = false
    let resourceStopCleanup = false
    for (const file of files.slice(0, 80)) {
      if (!isInside(path.resolve(root, file), root)) continue
      const target = await fs.promises.realpath(path.join(root, file)).catch(() => null)
      if (!target || !isInside(target, rootReal)) continue
      const info = await fs.promises.stat(target).catch(() => null)
      if (!info?.isFile() || info.size > 256 * 1024) continue
      const source = await fs.promises.readFile(target, 'utf8').catch(() => '')
      const isLua = file.toLowerCase().endsWith('.lua')
      const luaLifecycleCode = isLua ? maskLuaStrings(stripLuaComments(source)) : ''
      const luaLifecycleDeclarations = isLua ? stripLuaComments(source) : ''
      if (isLua && /SetNuiFocus\s*\(\s*true\s*,/i.test(luaLifecycleCode)) focusAcquired = true
      if (isLua && /SetNuiFocus\s*\(\s*false\s*,/i.test(luaLifecycleCode)) focusReleased = true
      const stopHandlers = [...luaLifecycleCode.matchAll(/\bAddEventHandler\s*\(/gi)]
      for (let index = 0; index < stopHandlers.length; index++) {
        const handler = stopHandlers[index]!
        const declaration = luaLifecycleDeclarations.slice(handler.index + handler[0].length)
        if (!/^\s*(['"])onResourceStop\1\s*,/i.test(declaration)) continue
        // Inspect only this event handler's function body. Looking ahead to the
        // next AddEventHandler call can accidentally borrow a focus release
        // from unrelated code that happens to appear later in the file.
        const handlerCode = extractLuaHandlerContext(luaLifecycleCode, handler.index)
        if (/SetNuiFocus\s*\(\s*false\s*,/i.test(handlerCode)) resourceStopCleanup = true
      }
      const report = auditFiveMNui(source, file, isLua ? manifest : '')
      scanned++
      callbacks.push(...report.callbacks.map(item => ({ ...item, file })))
      endpoints.push(...report.fetchEndpoints.map(item => ({ ...item, file })))
      findings.push(...report.findings)
    }
    const callbackLocations = new Map<string, typeof callbacks>()
    for (const callback of callbacks) {
      const locations = callbackLocations.get(callback.name) ?? []
      locations.push(callback)
      callbackLocations.set(callback.name, locations)
    }
    for (const [name, locations] of callbackLocations) {
      if (locations.length > 1) findings.push({
        file: locations[1]!.file, severity: 'review', line: locations[1]!.line,
        rule: 'fivem.nui.duplicate-callback',
        message: `NUI callback "${name}" is registered more than once in the scanned source; verify the intended handler and avoid registration collisions.`,
      })
    }
    if (focusAcquired && !focusReleased) findings.push({
      severity: 'review', line: 1, rule: 'fivem.nui.focus-release',
      message: 'SetNuiFocus(true, ...) was found but no SetNuiFocus(false, ...) release was found in the scanned source; verify every close, error, and teardown path releases focus.',
    })
    if (focusAcquired && focusReleased && !resourceStopCleanup) findings.push({
      severity: 'review', line: 1, rule: 'fivem.nui.resource-stop-cleanup',
      message: 'NUI focus acquire/release calls exist, but no onResourceStop handler with SetNuiFocus(false, ...) was found; verify resource shutdown cannot leave the cursor or focus stuck.',
    })
    const registered = new Set(callbacks.map(item => item.name))
    for (const endpoint of endpoints) {
      if (!registered.has(endpoint.name)) findings.push({
        file: endpoint.file, severity: 'review', line: endpoint.line, rule: 'fivem.nui.unmatched-endpoint',
        message: `Browser bridge calls "${endpoint.name}" but no matching RegisterNUICallback was found in the scanned Lua source.`,
      })
    }
    return { text: [
      `Resource: ${root}`,
      `NUI/source files scanned: ${scanned}/${Math.min(files.length, 80)} (maximum 80 files, 256 KiB each)`,
      `Lua NUI callbacks: ${callbacks.length}`,
      `Browser bridge endpoints: ${endpoints.length}`,
      findings.length ? `Static NUI review findings (${findings.length}):\n${findings.slice(0, 100).map(item => `- [${item.severity.toUpperCase()}] ${item.file ?? 'fxmanifest.lua'}:${item.line} ${item.rule}: ${item.message}`).join('\n')}` : 'No heuristic NUI findings in the scanned files.',
      files.length > 80 ? 'File scan was capped at 80 files.' : '',
      'Static heuristic only: it does not parse complete Lua/JavaScript control flow, verify runtime NUI behavior, or connect to FXServer. Focus and callback findings are review prompts, not proof of a defect.',
    ].filter(Boolean).join('\n') }
  },
}



const analyzeFiveMResourceGraphTool: Tool = {
  kind: 'read',
  schema: {
    name: 'analyze_fivem_resource_dependencies',
    description: 'Build a read-only dependency graph for local FiveM/RedM resources from fxmanifest.lua dependency, dependencies, and provide declarations. Reports missing dependencies, duplicate resource names, and cycles. Does not connect to or modify a server.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Resources directory or server project folder inside the current workspace.' } }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isInside(root, ctx.workspace)) throw new ToolError('Resource dependency scan must stay inside the current workspace.')
    const rootStat = await fs.promises.stat(root).catch(() => null)
    if (!rootStat?.isDirectory()) throw new ToolError(`Resource folder not found: ${root}`)
    const [workspaceReal, rootReal] = await Promise.all([fs.promises.realpath(ctx.workspace), fs.promises.realpath(root)])
    if (!isInside(rootReal, workspaceReal)) throw new ToolError('Resource dependency scan root resolves outside the current workspace.')
    const manifests = await fg(['**/fxmanifest.lua'], {
      cwd: root, onlyFiles: true, dot: true,
      ignore: [...IGNORE, '**/cache/**', '**/logs/**', '**/server-data/**', '**/node_modules/**'],
      followSymbolicLinks: false, suppressErrors: true, unique: true,
    })
    const inputs: Array<{ path: string; manifest: string }> = []
    for (const relative of manifests.slice(0, 500)) {
      const absolute = path.resolve(root, relative)
      if (!isInside(absolute, root)) continue
      const real = await fs.promises.realpath(absolute).catch(() => null)
      if (!real || !isInside(real, rootReal)) continue
      const stat = await fs.promises.stat(real).catch(() => null)
      if (!stat?.isFile() || stat.size > 128 * 1024) continue
      const manifest = await fs.promises.readFile(real, 'utf8').catch(() => '')
      inputs.push({ path: path.dirname(relative), manifest })
    }
    const graph = analyzeFiveMResourceGraph(inputs)
    const lines = [
      `Project: ${root}`,
      `Resources analyzed: ${graph.resources.length}/${Math.min(manifests.length, 500)} (maximum 500 manifests, 128 KiB each)`,
      `Dependency edges: ${graph.edges.length}`,
      ...graph.resources.map(resource => `- ${resource.name}: ${resource.dependencies.length ? resource.dependencies.join(', ') : 'no declared dependencies'}${resource.provides.length ? `; provides ${resource.provides.join(', ')}` : ''}`),
      graph.missingDependencies.length ? 'Missing dependencies:\n' + graph.missingDependencies.map(item => `- ${item.resource} requires ${item.dependency}`).join('\n') : 'No missing declared dependencies found in the scanned resource set.',
      graph.ambiguousDependencies.length ? 'Ambiguous dependencies (multiple local providers; resolve manually):\n' + graph.ambiguousDependencies.map(item => `- ${item.resource} requires ${item.dependency}; candidates: ${item.candidates.join(', ')}`).join('\n') : '',
      graph.duplicateNames.length ? 'Duplicate resource folder names:\n- ' + graph.duplicateNames.join('\n- ') : '',
      graph.cycles.length ? 'Dependency cycles:\n' + graph.cycles.map(cycle => '- ' + cycle.join(' -> ')).join('\n') : 'No dependency cycles detected.',
      graph.capped || manifests.length > 500 ? 'Manifest scan capped at 500 resources.' : '',
      'Static manifest analysis only: dynamic dependencies, server.cfg ordering, runtime exports, conditional manifests, and actual server availability are not evaluated. No server is contacted.',
    ]
    return { text: lines.filter(Boolean).join('\n') }
  },
}

const detectFiveMFrameworkTool: Tool = {
  kind: 'read',
  schema: {
    name: 'detect_fivem_framework',
    description: 'Identify likely FiveM/RedM frameworks (Qbox, QBCore, ESX, ox_core, VORP, RSG, or standalone) from bounded local file paths and source markers. Read-only; does not connect to a server or execute resource code.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Resource or server project folder, relative to workspace or absolute.' } }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isInside(root, ctx.workspace)) throw new ToolError('Framework scan must stay inside the current workspace.')
    const rootStat = await fs.promises.stat(root).catch(() => null)
    if (!rootStat?.isDirectory()) throw new ToolError(`FiveM project folder not found: ${root}`)
    const [workspaceReal, rootReal] = await Promise.all([fs.promises.realpath(ctx.workspace), fs.promises.realpath(root)])
    if (!isInside(rootReal, workspaceReal)) throw new ToolError('Framework scan root resolves outside the current workspace.')
    const candidates = await fg(['**/fxmanifest.lua', '**/*.lua', '**/*.json', '**/*.cfg', '**/*.md'], {
      cwd: root, onlyFiles: true, dot: true, ignore: [...IGNORE, '**/cache/**', '**/logs/**', '**/server-data/**'],
      followSymbolicLinks: false, suppressErrors: true, unique: true,
    })
    const scanned: Array<{ path: string; source?: string }> = []
    for (const relative of candidates.slice(0, 200)) {
      const absolute = path.resolve(root, relative)
      if (!isInside(absolute, root)) continue
      const real = await fs.promises.realpath(absolute).catch(() => null)
      if (!real || !isInside(real, rootReal)) continue
      const stat = await fs.promises.stat(real).catch(() => null)
      if (!stat?.isFile() || stat.size > 256 * 1024) continue
      const source = await fs.promises.readFile(real, 'utf8').catch(() => '')
      scanned.push({ path: relative, source })
    }
    const report = detectFiveMFrameworks(scanned)
    return { text: [
      `Project: ${root}`,
      `Files inspected: ${scanned.length}/${Math.min(candidates.length, 200)} (maximum 200 files, 256 KiB each)`,
      report.length ? 'Framework signals:' : 'No known framework markers detected.',
      ...report.map(item => `- ${item.framework} (${item.confidence} confidence): ${item.evidence.join(', ')}`),
      candidates.length > 200 ? 'Scan capped at 200 files.' : '',
      'Detection is heuristic: mixed-framework resources, renamed exports, wrappers, and dynamically loaded integrations may be missed. Verify dependencies and runtime exports before generating framework-specific code.',
      'Read-only: no server connection, script execution, installation, or resource modification.',
    ].filter(Boolean).join('\\n') }
  },
}

const auditFiveMServerConfigTool: Tool = {
  kind: 'read',
  schema: {
    name: 'audit_fivem_server_config',
    description: 'Audit a local FiveM/RedM server.cfg for duplicate resource starts, missing local resources, unsafe settings, invalid limits/endpoints, duplicate settings, and inline secrets. Secret values are never returned. Read-only; never connects to a server.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Path to server.cfg or the server-data folder inside the current workspace.' } }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const requested = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isInside(requested, ctx.workspace)) throw new ToolError('Server configuration audit must stay inside the current workspace.')
    const stat = await fs.promises.stat(requested).catch(() => null)
    const config = stat?.isDirectory() ? path.join(requested, 'server.cfg') : requested
    const real = await fs.promises.realpath(config).catch(() => null)
    if (!real || !isInside(real, ctx.workspace)) throw new ToolError('server.cfg was not found inside the current workspace.')
    const info = await fs.promises.stat(real).catch(() => null)
    if (!info?.isFile() || info.size > 1024 * 1024) throw new ToolError('server.cfg must be a regular file no larger than 1 MiB.')
    const source = await fs.promises.readFile(real, 'utf8')
    const resourcesRoot = path.join(path.dirname(real), 'resources')
    const resourceNames = new Set<string>()
    const resourcesReal = await fs.promises.realpath(resourcesRoot).catch(() => null)
    if (resourcesReal && isInside(resourcesReal, ctx.workspace)) {
      const manifests = await fg(['**/fxmanifest.lua'], { cwd: resourcesRoot, onlyFiles: true, dot: true, ignore: IGNORE, followSymbolicLinks: false, suppressErrors: true, unique: true })
      for (const relative of manifests.slice(0, 500)) {
        const manifest = await fs.promises.realpath(path.join(resourcesRoot, relative)).catch(() => null)
        if (manifest && isInside(manifest, resourcesReal)) resourceNames.add(path.basename(path.dirname(relative)))
      }
    }
    const report = auditFiveMServerConfig(source, resourceNames)
    const lines = [
      'Config: ' + real,
      'Resource start commands: ' + report.resources.length,
      'Local resource manifests discovered: ' + resourceNames.size + ' (maximum 500)',
      report.resources.length ? 'Startup order:' : 'No ensure/start resource commands found.',
      ...report.resources.map(item => '- line ' + item.line + ': ' + item.command + ' ' + item.name),
      report.execFiles.length ? 'Included configuration files (not recursively evaluated):' : '',
      ...report.execFiles.map(item => '- line ' + item.line + ': ' + item.path),
      report.findings.length ? 'Configuration findings (' + report.findings.length + '):\n' + report.findings.map(item => '- [' + item.severity.toUpperCase() + '] line ' + item.line + ' ' + item.rule + ': ' + item.message).join('\n') : 'No heuristic configuration findings.',
      'Read-only static audit. Secret values are redacted; exec files are listed but not opened, commands are not executed, and no server is contacted.',
    ]
    return { text: lines.filter(Boolean).join('\n') }
  },
}

const scaffoldGameProject: Tool = {
  kind: 'write',
  schema: {
    name: 'scaffold_game_project',
    description: 'Create a starter Roblox/Rojo, FiveM, or RedM resource with real manifest and source files. Creates new files only and refuses to overwrite existing files. Does not install game tools or claim in-game testing.',
    input_schema: {
      type: 'object',
      properties: {
        engine: { type: 'string', enum: ['roblox', 'fivem', 'redm'], description: 'Target platform.' },
        path: { type: 'string', description: 'New project folder path relative to workspace or absolute.' },
        name: { type: 'string', description: 'Project/resource name.' },
        include_nui: { type: 'boolean', description: 'For FiveM only: include a small NUI page and callbacks.' },
      },
      required: ['engine', 'path', 'name'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const engine = str(input, 'engine')
    if (!['roblox', 'fivem', 'redm'].includes(engine)) throw new ToolError('engine must be roblox, fivem, or redm.')
    if (engine === 'redm' && input.include_nui === true) throw new ToolError('This starter keeps RedM UI out until a RedM-specific NUI compatibility target is selected.')
    const root = resolvePath(str(input, 'path'), ctx.workspace)
    const rawName = str(input, 'name')
    const name = rawName.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48)
    if (!name) throw new ToolError('Project name must contain letters or numbers.')
    if (fs.existsSync(root)) throw new ToolError(`Refusing to overwrite existing project folder: ${root}`)
    const title = rawName.replace(/[<>]/g, '').slice(0, 80)
    const files: Record<string, string> = {}
    if (engine === 'roblox') {
      files['default.project.json'] = JSON.stringify({
        name: title,
        tree: {
          $className: 'DataModel',
          ReplicatedStorage: { $className: 'ReplicatedStorage', Shared: { $path: 'src/shared' } },
          ServerScriptService: { $className: 'ServerScriptService', Server: { $path: 'src/server' } },
          StarterPlayer: { $className: 'StarterPlayer', StarterPlayerScripts: { $className: 'StarterPlayerScripts', Client: { $path: 'src/client' } } },
        },
      }, null, 2) + '\n'
      files['src/shared/Config.lua'] = 'local Config = {}\n\nConfig.Debug = true\nConfig.ProjectName = ' + JSON.stringify(title) + '\n\nreturn Config\n'
      files['src/server/main.server.lua'] = 'local ReplicatedStorage = game:GetService("ReplicatedStorage")\nlocal Config = require(ReplicatedStorage.Shared.Config)\n\nprint(("[%s] Server initialized"):format(Config.ProjectName))\n'
      files['src/client/main.client.lua'] = 'local Players = game:GetService("Players")\nlocal player = Players.LocalPlayer\n\nprint(("Client ready for %s"):format(player.Name))\n'
      files['README.md'] = `# ${title}\n\nRoblox Luau starter mapped for Rojo. Open in Roblox Studio after syncing with Rojo.\n\n## Structure\n- \`src/shared\`: shared configuration and modules\n- \`src/server\`: server-authoritative gameplay code\n- \`src/client\`: client presentation and input\n\n## Safety\nKeep currency, inventory, permissions, and rewards server-authoritative. Validate all RemoteEvent/RemoteFunction payloads.\n`
    } else {
      const gameName = engine === 'redm' ? 'rdr3' : 'gta5'
      const warning = engine === 'redm' ? "rdr3_warning 'I acknowledge that this is a prerelease version of RedM, and I am aware my resources may become incompatible when RedM is updated.'\n" : ''
      const nui = engine === 'fivem' && input.include_nui === true
      files['fxmanifest.lua'] = `fx_version 'cerulean'\ngame '${gameName}'\n${warning}lua54 'yes'\n\nauthor 'Wicked AI'\ndescription '${title.replace(/'/g, '')}'\nversion '1.0.0'\n\nshared_script 'config.lua'\nclient_script 'client.lua'\nserver_script 'server.lua'\n${nui ? "\nui_page 'html/index.html'\nfiles { 'html/index.html' }\n" : ''}`
      files['config.lua'] = `Config = {}\nConfig.Debug = true\nConfig.ResourceName = '${name}'\n`
      files['client.lua'] = `CreateThread(function()\n    print(('[${name}] client initialized'))\nend)\n${nui ? `\nRegisterCommand('${name}_ui', function()\n    SetNuiFocus(true, true)\n    SendNUIMessage({ action = 'open' })\nend, false)\n\nRegisterNUICallback('close', function(_, cb)\n    SetNuiFocus(false, false)\n    cb({ ok = true })\nend)\n\nAddEventHandler('onResourceStop', function(resource)\n    if resource == GetCurrentResourceName() then SetNuiFocus(false, false) end\nend)\n` : ''}`
      files['server.lua'] = `AddEventHandler('onResourceStart', function(resource)\n    if resource ~= GetCurrentResourceName() then return end\n    print(('[${name}] server initialized'))\nend)\n`
      if (nui) files['html/index.html'] = `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{margin:0;background:#10131b;color:#f4f6fb;font:16px system-ui;display:none;min-height:100vh;place-items:center}.panel{padding:2rem;border:1px solid #343b4c;border-radius:16px;background:#191f2b}button{padding:.7rem 1rem;border:0;border-radius:8px;cursor:pointer}</style></head><body><main class="panel"><h1>${title}</h1><p>Starter NUI is ready for your UI design.</p><button id="close">Close</button></main><script>document.getElementById('close').addEventListener('click',()=>fetch('https://${name}/close',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})}).then(()=>{document.body.style.display='none'}));window.addEventListener('message',e=>{if(e.data?.action==='open')document.body.style.display='grid'});</script></body></html>\n`
      files['README.md'] = `# ${title}\n\nStarter ${engine === 'redm' ? 'RedM / Red Dead Redemption 2' : 'FiveM / GTA V'} resource.\n\n## Install\n1. Place this folder in your server resources directory.\n2. Add \`ensure ${name}\` to server.cfg.\n3. Review config.lua and the manifest before starting the resource.\n${nui ? '\nThe NUI starter uses a close callback and resets focus when the resource stops. Replace its UI with your finished design.' : ''}\n## Compatibility\nThis is a standalone Lua starter. Framework-specific ESX/QBCore/Qbox integrations must be added and tested against the server versions you actually run.\n`
    }
    const created: string[] = []
    try {
      for (const [relative, content] of Object.entries(files)) {
        const target = path.join(root, relative)
        if (!isInside(target, root)) throw new ToolError('Generated file path escaped the project folder.')
        await fs.promises.mkdir(path.dirname(target), { recursive: true })
        await fs.promises.writeFile(target, content, { flag: 'wx' })
        created.push(relative)
      }
    } catch (error) {
      for (const relative of created.reverse()) await fs.promises.rm(path.join(root, relative), { force: true }).catch(() => {})
      throw new ToolError(`Scaffold failed and its newly-created folder was cleaned up: ${error instanceof Error ? error.message : String(error)}`)
    }
    return { text: `Created ${engine.toUpperCase()} starter at ${root}\nFiles:\n- ${created.join('\n- ')}\nNo existing files were overwritten. Install Rojo/Roblox Studio or a FiveM/RedM test server separately to validate runtime behavior.` }
  },
}

const generateGameMeshTool: Tool = {
  kind: 'write',
  schema: {
    name: 'generate_game_mesh',
    description: 'Generate a real editable low-poly 3D mesh as Wavefront OBJ plus MTL material file. Shapes: box, cylinder, cone, sphere, torus, plane, stairs, low-poly rock. Suitable as a starter mesh for Blender, Roblox Studio import, and further FiveM/RedM asset work; does not produce native YDR/YDD/FBX.',
    input_schema: {
      type: 'object',
      properties: {
        output: { type: 'string', description: 'Destination .obj path; matching .mtl is created beside it.' },
        shape: { type: 'string', enum: ['box', 'cylinder', 'cone', 'sphere', 'torus', 'plane', 'stairs', 'low_poly_rock'], description: 'Procedural base mesh shape.' },
        width: { type: 'number', description: 'X dimension (default 1).' },
        depth: { type: 'number', description: 'Y dimension (default width).' },
        height: { type: 'number', description: 'Z dimension (default width).' },
        segments: { type: 'number', description: 'Radial detail 6–96 for curved shapes (default 24).' },
        overwrite: { type: 'boolean', description: 'Allow replacing existing OBJ/MTL files. Default false.' },
      },
      required: ['output', 'shape'],
    },
  },
  paths: (input, ws) => {
    const output = resolvePath(str(input, 'output'), ws)
    return [output, output.replace(/\.obj$/i, '.mtl')]
  },
  async run(input, ctx) {
    const output = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.obj$/i.test(output)) throw new ToolError('Output must use .obj extension.')
    const material = output.replace(/\.obj$/i, '.mtl')
    if (!fs.existsSync(path.dirname(output))) throw new ToolError('Output folder does not exist.')
    const existing = [output, material].filter(file => fs.existsSync(file))
    if (existing.length && input.overwrite !== true) throw new ToolError(`Refusing to overwrite existing mesh files: ${existing.join(', ')}`)
    let mesh
    try {
      mesh = generateGameMesh({
        shape: str(input, 'shape') as GameMeshShape,
        width: num(input, 'width'),
        depth: num(input, 'depth'),
        height: num(input, 'height'),
        segments: num(input, 'segments'),
        name: path.parse(output).name,
      })
    } catch (error) {
      throw new ToolError(error instanceof Error ? error.message : String(error))
    }
    const staging = await fs.promises.mkdtemp(path.join(path.dirname(output), '.wicked-mesh-'))
    const objTemp = path.join(staging, 'asset.obj')
    const mtlTemp = path.join(staging, 'asset.mtl')
    const backups = [
      { file: output, backup: path.join(staging, 'previous.obj') },
      { file: material, backup: path.join(staging, 'previous.mtl') },
    ]
    const moved: typeof backups = []
    const published: string[] = []
    let preserveStaging = false
    try {
      await fs.promises.writeFile(objTemp, mesh.obj, { flag: 'wx' })
      await fs.promises.writeFile(mtlTemp, mesh.mtl, { flag: 'wx' })
      for (const item of backups) {
        const exists = await fs.promises.stat(item.file).catch(() => null)
        if (!exists) continue
        if (input.overwrite !== true) throw new ToolError(`Refusing to overwrite existing mesh file: ${item.file}`)
        await fs.promises.rename(item.file, item.backup)
        moved.push(item)
      }
      // Hard-link publication is atomic and cannot overwrite a file created after
      // the initial existence check. If either half fails, roll back the pair.
      await fs.promises.link(mtlTemp, material)
      published.push(material)
      await fs.promises.link(objTemp, output)
      published.push(output)
    } catch (error) {
      await Promise.all(published.map(file => fs.promises.unlink(file).catch(() => {})))
      const restoreErrors: string[] = []
      for (const item of [...moved].reverse()) {
        try { await fs.promises.rename(item.backup, item.file) }
        catch (restoreError) { restoreErrors.push(`${item.backup} -> ${item.file}: ${restoreError instanceof Error ? restoreError.message : String(restoreError)}`) }
      }
      if (restoreErrors.length) {
        preserveStaging = true
        throw new ToolError(`Mesh export failed and prior files could not all be restored. Backups remain in ${staging}. ${restoreErrors.join('; ')}`)
      }
      throw new ToolError(`Could not write mesh pair: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      if (!preserveStaging) await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
    }
    await Promise.all([fs.promises.unlink(objTemp).catch(() => {}), fs.promises.unlink(mtlTemp).catch(() => {})])
    await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
    return { text: `Generated ${str(input, 'shape')} mesh: ${output}\nVertices: ${mesh.vertices} | Faces: ${mesh.faces}\nMaterial: ${material}\nImport OBJ into Blender or Roblox Studio for further modeling. For FiveM/RedM, convert and validate in the appropriate game asset pipeline; this is not a native YDR/YDD export.` }
  },
}


const generateCollisionProxyTool: Tool = {
  kind: 'write',
  schema: {
    name: 'generate_collision_proxy',
    description: 'Create a separate axis-aligned box, ellipsoid sphere, or cylinder collision proxy OBJ+MTL around an existing valid OBJ mesh. Preserves the source. This is a simple starter collider, not a convex decomposition or native game collision export.',
    input_schema: {
      type: 'object',
      properties: {
        input: { type: 'string', description: 'Source OBJ path.' },
        output: { type: 'string', description: 'Destination collision OBJ path; matching MTL is created beside it.' },
        shape: { type: 'string', enum: ['box', 'sphere', 'cylinder'], description: 'Proxy primitive; defaults to box.' },
      },
      required: ['input', 'output'],
    },
  },
  paths: (input, ws) => {
    const output = resolvePath(str(input, 'output'), ws)
    return [resolvePath(str(input, 'input'), ws), output, output.replace(/\\.obj$/i, '.mtl')]
  },
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const output = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\\.obj$/i.test(sourcePath) || !/\\.obj$/i.test(output)) throw new ToolError('Both source and output must use the .obj extension.')
    if (!fs.existsSync(path.dirname(output))) throw new ToolError('Output folder does not exist.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Source mesh not found: ${sourcePath}`)
    let proxy
    try { proxy = generateCollisionProxy(source, path.parse(output).name, (input.shape === 'sphere' || input.shape === 'cylinder' ? input.shape : 'box')) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const material = output.replace(/\\.obj$/i, '.mtl')
    const staging = await fs.promises.mkdtemp(path.join(path.dirname(output), '.wicked-collision-'))
    const objTemp = path.join(staging, 'proxy.obj'), mtlTemp = path.join(staging, 'proxy.mtl')
    try {
      await fs.promises.writeFile(objTemp, proxy.obj, { flag: 'wx' })
      await fs.promises.writeFile(mtlTemp, proxy.mtl, { flag: 'wx' })
      await fs.promises.link(mtlTemp, material)
      try { await fs.promises.link(objTemp, output) }
      catch (error) { await fs.promises.unlink(material).catch(() => {}); throw error }
    } catch (error) {
      throw new ToolError(`Could not publish collision proxy (existing files are never overwritten): ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
    }
    return { text: `Created separate ${input.shape === 'sphere' || input.shape === 'cylinder' ? input.shape : 'box'} collision proxy: ${output}\\nMaterial: ${material}\\nVertices: ${proxy.vertices} | Faces: ${proxy.faces}\\nThe source mesh was not changed. Curved proxies are conservatively expanded to contain the source bounding box; they may be loose for irregular meshes. This is not convex decomposition or a native game collision export.` }
  },
}

const validateGameMesh: Tool = {
  kind: 'read',
  schema: {
    name: 'validate_game_mesh',
    description: 'Validate Wavefront OBJ vertices, faces, UV coordinates, face normals, and all referenced indices before importing into Blender, Roblox Studio, or a game asset pipeline.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'OBJ file path.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\.obj$/i.test(file)) throw new ToolError('Mesh validation currently supports Wavefront .obj files.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Mesh file not found: ${file}`)
    const result = validateObj(source)
    return { text: `OBJ: ${file}\nVertices: ${result.vertices} | Faces: ${result.faces} | UVs: ${result.textureCoordinates} | Normals: ${result.normals}\n${result.errors.length ? `Issues:\n- ${result.errors.join('\n- ')}` : 'Basic OBJ structure and face indices are valid.'}\nThis checks OBJ structure and referenced indices, not UV seam quality, shading quality, scale, topology suitability, rigging, collision, or target-game import compatibility.` }
  },
}


const transformGameMesh: Tool = {
  kind: 'write',
  schema: {
    name: 'transform_game_mesh',
    description: 'Create a transformed OBJ copy: optionally center its bounding box at the origin and/or uniformly scale its largest dimension to a target size. Uniform scaling preserves face winding and normal direction. Source is never overwritten.',
    input_schema: { type: 'object', properties: { input: { type: 'string', description: 'Source OBJ path.' }, output: { type: 'string', description: 'New destination OBJ path.' }, center_at_origin: { type: 'boolean', description: 'Move the bounding-box center to (0,0,0).' }, target_size: { type: 'number', description: 'Optional positive target size for the largest bounding-box dimension, in output coordinate units.' } }, required: ['input', 'output'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const outputPath = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.obj$/i.test(sourcePath) || !/\.obj$/i.test(outputPath)) throw new ToolError('Mesh transform currently supports Wavefront .obj files only.')
    if (path.resolve(sourcePath) === path.resolve(outputPath)) throw new ToolError('Choose a different output path; the source mesh is never overwritten.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError('Source mesh not found: ' + sourcePath)
    let transformed
    try { transformed = transformObjMesh(source, { centerAtOrigin: input.center_at_origin === true, targetSize: typeof input.target_size === 'number' ? input.target_size : undefined }) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true })
    const temporary = outputPath + '.' + process.pid + '.' + Date.now() + '.tmp'
    try {
      await fs.promises.writeFile(temporary, transformed.obj, { flag: 'wx' })
      await fs.promises.link(temporary, outputPath)
      await fs.promises.rm(temporary, { force: true })
    } catch (error) {
      await fs.promises.rm(temporary, { force: true }).catch(() => {})
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('Output already exists; choose a new destination.')
      throw error
    }
    return { text: 'Transformed OBJ copy: ' + outputPath + '\nUniform scale factor: ' + transformed.scale.toFixed(6) + '\nOrigin offset applied: (' + transformed.offset.join(', ') + ')\nSource preserved. Largest dimension is scaled uniformly; normals and UV coordinates are retained.' }
  },
}


const cleanupGameMesh: Tool = {
  kind: 'write',
  schema: {
    name: 'cleanup_game_mesh',
    description: 'Create a cleaned OBJ copy by welding exactly coincident vertex positions and removing faces collapsed by that weld. UV and normal references are preserved. No approximate welding, hole filling, decimation, or native game export.',
    input_schema: { type: 'object', properties: { input: { type: 'string', description: 'Source OBJ path.' }, output: { type: 'string', description: 'Destination OBJ path; must differ from source.' } }, required: ['input', 'output'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'input'), ws), resolvePath(str(input, 'output'), ws)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'input'), ctx.workspace)
    const outputPath = resolvePath(str(input, 'output'), ctx.workspace)
    if (!/\.obj$/i.test(sourcePath) || !/\.obj$/i.test(outputPath)) throw new ToolError('Mesh cleanup currently supports Wavefront .obj files only.')
    if (path.resolve(sourcePath) === path.resolve(outputPath)) throw new ToolError('Choose a different output path; the source mesh is never overwritten.')
    const source = await fs.promises.readFile(sourcePath, 'utf8').catch(() => null)
    if (source === null) throw new ToolError('Source mesh not found: ' + sourcePath)
    let cleaned
    try { cleaned = cleanupObjMesh(source) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const validation = validateObj(cleaned.obj)
    if (validation.errors.length) throw new ToolError('Cleaned mesh did not pass validation: ' + validation.errors.slice(0, 5).join('; '))
    await fs.promises.mkdir(path.dirname(outputPath), { recursive: true })
    const temporary = outputPath + '.' + process.pid + '.' + Date.now() + '.tmp'
    try {
      await fs.promises.writeFile(temporary, cleaned.obj, { flag: 'wx' })
      // Hard-link publication is atomic and fails if the destination already exists.
      await fs.promises.link(temporary, outputPath)
      await fs.promises.rm(temporary, { force: true })
    } catch (error) {
      await fs.promises.rm(temporary, { force: true }).catch(() => {})
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('Output already exists; choose a new destination to avoid overwriting files.')
      throw error
    }
    return { text: 'Cleaned OBJ copy: ' + outputPath + '\nMerged exact duplicate vertices: ' + cleaned.mergedVertices + '\nRemoved collapsed faces: ' + cleaned.removedFaces + '\nRemaining vertices: ' + validation.vertices + ' | Faces: ' + validation.faces + '\nOriginal preserved. No approximate welding, hole filling, decimation, or native game conversion.' }
  },
}


const inspectGameMeshBounds: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_game_mesh_bounds',
    description: 'Inspect a valid Wavefront OBJ mesh bounding box, dimensions, center, and topology summary. Reports source units without guessing whether they are meters, centimeters, or game units.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'OBJ file path.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\\.obj$/i.test(file)) throw new ToolError('Bounds inspection currently supports Wavefront .obj files.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Mesh file not found: ${file}`)
    let bounds
    try { bounds = analyzeObjBounds(source) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const topology = analyzeObjTopology(source)
    const fmt = (values: number[]) => values.map(value => Number(value.toFixed(4))).join(', ')
    return { text: `OBJ bounds: ${file}\\nVertices: ${bounds.vertices} | Faces: ${topology.faces}\\nMinimum: (${fmt(bounds.min)})\\nMaximum: (${fmt(bounds.max)})\\nDimensions: (${fmt(bounds.dimensions)})\\nCenter: (${fmt(bounds.center)})\\nTopology: ${topology.connectedComponents} connected island(s), ${topology.boundaryEdges} boundary edge(s), ${topology.nonManifoldEdges} non-manifold edge(s), ${topology.isolatedVertices} unreferenced vertex/vertices.\\nDimensions use the coordinate units stored in the OBJ; this tool does not infer target-game scale or engine compatibility.` }
  },
}


const generateGameMeshLods: Tool = {
  kind: 'write',
  schema: {
    name: 'generate_game_mesh_lods',
    description: 'Use an installed Blender CLI to create real decimated OBJ LOD meshes from a source OBJ. Each level is exported separately with material assignments where supported. Requires Blender with the built-in OBJ importer/exporter; source mesh is never modified. Review silhouette, UV seams, normals, and material boundaries before shipping.',
    input_schema: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Source Wavefront OBJ path.' },
        output_dir: { type: 'string', description: 'New destination folder for LOD OBJ/MTL files and a manifest. Must not already exist.' },
        ratios: { type: 'array', items: { type: 'number' }, description: 'Optional keep ratios between 0 and 1, e.g. [0.75, 0.5, 0.25, 0.1].' },
      },
      required: ['path', 'output_dir'],
    },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws), resolvePath(str(input, 'output_dir'), ws)],
  async run(input, ctx) {
    const source = resolvePath(str(input, 'path'), ctx.workspace)
    const output = resolvePath(str(input, 'output_dir'), ctx.workspace)
    if (!/\.obj$/i.test(source)) throw new ToolError('LOD generation currently supports Wavefront .obj sources.')
    if (!isInside(source, ctx.workspace) || !isInside(output, ctx.workspace)) throw new ToolError('Source and output must stay inside the active workspace.')
    if (!fs.existsSync(source)) throw new ToolError('Source OBJ file not found: ' + source)
    if (!fs.statSync(source).isFile()) throw new ToolError('Source path must be a file.')
    if (fs.existsSync(output)) throw new ToolError('Output folder already exists; choose a new destination.')
    const ratios = Array.isArray(input.ratios) ? input.ratios : [0.75, 0.5, 0.25, 0.1]
    if (!ratios.length || ratios.length > 8 || ratios.some(value => typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value >= 1)) {
      throw new ToolError('Provide 1–8 finite keep ratios greater than 0 and less than 1.')
    }
    const levels = [...new Set(ratios as number[])].sort((a, b) => b - a)
    const blender = spawnSync('blender', ['--version'], { encoding: 'utf8', timeout: 4000, windowsHide: true })
    if (blender.error || blender.status !== 0) throw new ToolError('Blender was not detected on PATH. Install Blender or add its executable to PATH, then retry.')
    const parent = path.dirname(output)
    if (!fs.existsSync(parent)) throw new ToolError('Output parent folder does not exist.')
    const staging = await fs.promises.mkdtemp(path.join(parent, '.wicked-lod-'))
    const exportDir = path.join(staging, 'exports')
    const scriptPath = path.join(staging, 'generate_lods.py')
    await fs.promises.mkdir(exportDir)
    const script = [
      "import bpy, json, os, sys",
      "args = sys.argv[sys.argv.index('--') + 1:]",
      "source, out_dir, ratio_text = args",
      "ratios = [float(item) for item in ratio_text.split(',') if item]",
      "os.makedirs(out_dir, exist_ok=True)",
      "if hasattr(bpy.ops.wm, 'obj_import'):",
      "    bpy.ops.wm.obj_import(filepath=source)",
      "else:",
      "    bpy.ops.import_scene.obj(filepath=source)",
      "base_objects = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']",
      "if not base_objects:",
      "    raise RuntimeError('The OBJ importer did not create any mesh objects.')",
      "manifest = {'source': source, 'blender_version': bpy.app.version_string, 'levels': []}",
      "for index, ratio in enumerate(ratios, 1):",
      "    duplicates = []",
      "    for original in base_objects:",
      "        duplicate = original.copy()",
      "        duplicate.data = original.data.copy()",
      "        duplicate.name = original.name + '_LOD' + str(index)",
      "        original.users_collection[0].objects.link(duplicate)",
      "        duplicates.append(duplicate)",
      "    for duplicate in duplicates:",
      "        bpy.ops.object.select_all(action='DESELECT')",
      "        duplicate.select_set(True)",
      "        bpy.context.view_layer.objects.active = duplicate",
      "        modifier = duplicate.modifiers.new(name='WickedLODDecimate', type='DECIMATE')",
      "        modifier.decimate_type = 'COLLAPSE'",
      "        modifier.ratio = ratio",
      "        bpy.ops.object.modifier_apply(modifier=modifier.name)",
      "    bpy.ops.object.select_all(action='DESELECT')",
      "    for duplicate in duplicates:",
      "        duplicate.select_set(True)",
      "    bpy.context.view_layer.objects.active = duplicates[0]",
      "    stem = 'LOD' + str(index) + '_' + str(round(ratio * 100)) + 'pct'",
      "    obj_path = os.path.join(out_dir, stem + '.obj')",
      "    if hasattr(bpy.ops.wm, 'obj_export'):",
      "        bpy.ops.wm.obj_export(filepath=obj_path, export_selected_objects=True, export_materials=True)",
      "    else:",
      "        bpy.ops.export_scene.obj(filepath=obj_path, use_selection=True, use_materials=True)",
      "    manifest['levels'].append({'name': stem, 'keep_ratio': ratio, 'mesh_objects': len(duplicates), 'polygons_after_decimation': sum(len(obj.data.polygons) for obj in duplicates), 'obj': os.path.basename(obj_path)})",
      "    for duplicate in duplicates:",
      "        bpy.data.objects.remove(duplicate, do_unlink=True)",
      "with open(os.path.join(out_dir, 'lod-manifest.json'), 'w', encoding='utf-8') as handle:",
      "    json.dump(manifest, handle, indent=2)",
      "print('WICKED_LOD_RESULT=' + json.dumps(manifest))",
    ].join('\n')
    await fs.promises.writeFile(scriptPath, script, { encoding: 'utf8', flag: 'wx' })
    let stdout = ''
    let stderr = ''
    let aborted = false
    const child = spawn('blender', ['--background', '--factory-startup', '--python', scriptPath, '--', source, exportDir, levels.join(',')], {
      cwd: parent, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    })
    const abort = () => { aborted = true; child.kill() }
    ctx.signal.addEventListener('abort', abort, { once: true })
    try {
      const code = await new Promise<number>((resolve, reject) => {
        child.stdout?.on('data', (chunk: Buffer) => { stdout = (stdout + chunk.toString('utf8')).slice(-12000) })
        child.stderr?.on('data', (chunk: Buffer) => { stderr = (stderr + chunk.toString('utf8')).slice(-12000) })
        child.once('error', reject)
        child.once('close', value => resolve(value ?? -1))
      })
      if (aborted || ctx.signal.aborted) throw new ToolError('Blender LOD generation was cancelled. Source mesh remains unchanged.')
      if (code !== 0) throw new ToolError('Blender LOD generation failed (exit ' + code + '). ' + (stderr || stdout).slice(-5000))
      const files = await fs.promises.readdir(exportDir)
      const objFiles = files.filter(name => /\.obj$/i.test(name))
      if (objFiles.length !== levels.length || !files.includes('lod-manifest.json')) throw new ToolError('Blender finished without producing every expected OBJ level and manifest. No output was published.')
      await fs.promises.mkdir(output)
      try {
        for (const name of files) await fs.promises.rename(path.join(exportDir, name), path.join(output, name))
      } catch (error) {
        await fs.promises.rm(output, { recursive: true, force: true })
        throw error
      }
      const manifest = JSON.parse(await fs.promises.readFile(path.join(output, 'lod-manifest.json'), 'utf8')) as { levels: Array<{ name: string; polygons_after_decimation: number; obj: string }> }
      const summary = manifest.levels.map(level => level.name + ': ' + level.polygons_after_decimation.toLocaleString() + ' polygons → ' + level.obj).join('\n')
      return { text: 'Generated Blender-decimated LOD meshes in: ' + output + '\n' + summary + '\nEach level is a separate OBJ; Blender also writes MTL files when materials are supported. Source OBJ was not modified. Inspect every level for silhouette loss, UV seams, normals, material boundaries, and target-game import requirements before use.' }
    } finally {
      ctx.signal.removeEventListener('abort', abort)
      await fs.promises.rm(staging, { recursive: true, force: true }).catch(() => {})
    }
  },
}

const analyzeGameMeshLod: Tool = {
  kind: 'read',
  schema: {
    name: 'analyze_game_mesh_lod',
    description: 'Estimate triangle budgets for a game-mesh LOD chain from an OBJ without modifying it. Reports current triangulated complexity and configurable target ratios; does not generate decimated geometry.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Wavefront OBJ path.' }, ratios: { type: 'array', items: { type: 'number' }, description: 'Optional reduction ratios between 0 and 1, such as [0.75, 0.5, 0.25, 0.1].' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\.obj$/i.test(file)) throw new ToolError('LOD analysis currently supports Wavefront .obj files.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError('Mesh file not found: ' + file)
    const ratios = Array.isArray(input.ratios) ? input.ratios.map(value => {
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new ToolError('Every LOD ratio must be a finite number.')
      return value
    }) : undefined
    let report
    try { report = analyzeObjLod(source, ratios) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const levels = report.levels.map((level, index) => 'LOD' + (index + 1) + ': ' + level.targetTriangles.toLocaleString() + ' triangles (' + Math.round(level.ratio * 100) + '% target, ' + level.reductionPercent + '% reduction)').join('\n')
    return { text: 'LOD budget analysis: ' + file + '\nVertices: ' + report.vertices.toLocaleString() + ' | OBJ faces: ' + report.faces.toLocaleString() + ' | triangulated triangles: ' + report.triangles.toLocaleString() + '\nSuggested budgets:\n' + levels + '\nNotes:\n- ' + report.notes.join('\n- ') + '\nThe source mesh is unchanged. This tool estimates budgets only; it does not create decimated LOD meshes.' }
  },
}


const inspectGameMeshMaterials: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_game_mesh_materials',
    description: 'Inspect OBJ material assignments and parse referenced MTL files for common color, shading, opacity and texture-map directives. Reports missing MTL files. Texture-map values are shown as authored and are not resolved or validated.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Wavefront OBJ path.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\.obj$/i.test(file)) throw new ToolError('Material inspection supports Wavefront .obj files only.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError('Mesh file not found: ' + file)
    const report = analyzeObjMaterials(source)
    const usage = report.materialUsage.length
      ? report.materialUsage.map(item => '- ' + item.name + ': ' + item.faces + ' face(s)').join('\n')
      : 'No material assignments found.'
    const mtlReports: string[] = []
    const missingLibraries: string[] = []
    for (const library of report.materialLibraries) {
      const libraryPath = path.resolve(path.dirname(file), library)
      if (!isInside(libraryPath, ctx.workspace)) {
        mtlReports.push(library + ': skipped (path resolves outside the workspace)')
        continue
      }
      const mtlSource = await fs.promises.readFile(libraryPath, 'utf8').catch(() => null)
      if (mtlSource === null) { missingLibraries.push(library); continue }
      const materials = analyzeMtlMaterials(mtlSource)
      const materialDetails: string[] = []
      for (const material of materials) {
        const props = Object.entries(material.properties).flatMap(([key, values]) => values.map(value => '    ' + key + ' ' + value))
        const maps: string[] = []
        for (const map of material.textureMaps) {
          const parsed = parseMtlTexturePath(map.directive, map.value)
          if (!parsed.path) { maps.push('    ' + map.directive + ': missing filename in map directive'); continue }
          const texturePath = path.resolve(path.dirname(libraryPath), parsed.path)
          if (!isInside(texturePath, ctx.workspace)) { maps.push('    ' + map.directive + ': skipped (path resolves outside workspace): ' + parsed.path); continue }
          const realTexturePath = await fs.promises.realpath(texturePath).catch(() => null)
          if (!realTexturePath) { maps.push('    ' + map.directive + ': MISSING — ' + parsed.path); continue }
          const realWorkspacePath = await fs.promises.realpath(ctx.workspace).catch(() => path.resolve(ctx.workspace))
          if (!isInside(realTexturePath, realWorkspacePath)) { maps.push('    ' + map.directive + ': skipped (resolved symlink leaves workspace): ' + parsed.path); continue }
          const stat = await fs.promises.stat(realTexturePath).catch(() => null)
          maps.push('    ' + map.directive + ': ' + (stat?.isFile() ? 'found' : 'MISSING or not a file') + ' — ' + parsed.path)
        }
        materialDetails.push('  ' + material.name + '\n' + [...props, ...maps].join('\n'))
      }
      mtlReports.push(library + ':\n' + (materialDetails.join('\n') || '  No supported material records found.'))
    }
    return { text: 'OBJ material report: ' + file + '\nMaterial libraries: ' + (report.materialLibraries.join(', ') || 'none referenced') + '\nUsed materials:\n' + usage + '\nFaces without material: ' + report.facesWithoutMaterial + '\nObjects: ' + (report.objects.join(', ') || 'none named') + '\nGroups: ' + (report.groups.join(', ') || 'none named') + '\nMTL details:\n' + (mtlReports.join('\n') || 'No readable MTL libraries.') + '\nMissing MTL libraries: ' + (missingLibraries.join(', ') || 'none') + '\nTexture map paths are resolved relative to each MTL file and checked for file existence; paths outside the workspace are skipped. Image decoding, dimensions, and engine compatibility are not checked.' }
  },
}


const inspectTextureImageTool: Tool = {
  kind: 'read',
  schema: { name: 'inspect_texture_image', description: 'Inspect PNG, JPEG, DDS, BMP, and WebP texture headers for dimensions and basic format metadata. Does not decode pixels or guarantee game-engine compatibility.', input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Texture image file path.' } }, required: ['path'] } },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    const data = await fs.promises.readFile(file).catch(() => null)
    if (!data) throw new ToolError('Texture image not found: ' + file)
    let report
    try { report = inspectTextureImage(data) } catch (error) { throw new ToolError('Could not inspect texture image: ' + (error instanceof Error ? error.message : String(error))) }
    const lines = ['Texture image: ' + file, 'Format: ' + report.format, 'Dimensions: ' + report.width + ' × ' + report.height, 'Bit depth: ' + (report.bitDepth ?? 'not reported')]
    if (report.colorType !== undefined) lines.push('PNG color type: ' + report.colorType)
    if (report.channels !== undefined) lines.push('Channels: ' + report.channels)
    lines.push('Compression/pixel format: ' + (report.compression ?? 'not reported'))
    lines.push('Header metadata only; pixels, color profiles, mipmap contents, alpha correctness, and engine import compatibility are not validated.')
    return { text: lines.join('\n') }
  },
}

const transformGameMeshUvs: Tool = {
  kind: 'write',
  schema: {
    name: 'transform_game_mesh_uvs',
    description: 'Create a separate Wavefront OBJ copy with a global UV scale and offset. Preserves UV seams and allows coordinates outside 0..1 for intentional tiling; does not unwrap, pack, clamp, or overwrite the source.',
    input_schema: { type:'object', properties: { input:{type:'string',description:'Source OBJ path.'}, output:{type:'string',description:'New destination OBJ path.'}, scale_u:{type:'number',description:'U scale; finite and non-zero. Default 1.'}, scale_v:{type:'number',description:'V scale; finite and non-zero. Default 1.'}, offset_u:{type:'number',description:'U offset. Default 0.'}, offset_v:{type:'number',description:'V offset. Default 0.'} }, required:['input','output'] },
  },
  paths: (input, ws) => [resolvePath(str(input,'input'),ws), resolvePath(str(input,'output'),ws)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input,'input'),ctx.workspace), outputPath = resolvePath(str(input,'output'),ctx.workspace)
    if (!/\.obj$/i.test(sourcePath) || !/\.obj$/i.test(outputPath)) throw new ToolError('UV transform currently supports Wavefront .obj files only.')
    if (path.resolve(sourcePath) === path.resolve(outputPath)) throw new ToolError('Choose a different output path; the source mesh is never overwritten.')
    const source = await fs.promises.readFile(sourcePath,'utf8').catch(() => null)
    if (source === null) throw new ToolError('Source mesh not found: ' + sourcePath)
    let result
    try { result = transformObjUvs(source, { scaleU: typeof input.scale_u === 'number' ? input.scale_u : undefined, scaleV: typeof input.scale_v === 'number' ? input.scale_v : undefined, offsetU: typeof input.offset_u === 'number' ? input.offset_u : undefined, offsetV: typeof input.offset_v === 'number' ? input.offset_v : undefined }) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    await fs.promises.mkdir(path.dirname(outputPath),{recursive:true})
    const temporary = outputPath + '.' + process.pid + '.' + Date.now() + '.tmp'
    try { await fs.promises.writeFile(temporary,result.obj,{flag:'wx'}); await fs.promises.link(temporary,outputPath); await fs.promises.rm(temporary,{force:true}) }
    catch (error) { await fs.promises.rm(temporary,{force:true}).catch(() => {}); if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('Output already exists; choose a new destination.'); throw error }
    const before = result.boundsBefore ? 'U '+result.boundsBefore.min[0]+'..'+result.boundsBefore.max[0]+', V '+result.boundsBefore.min[1]+'..'+result.boundsBefore.max[1] : 'none'
    const after = result.boundsAfter ? 'U '+result.boundsAfter.min[0]+'..'+result.boundsAfter.max[0]+', V '+result.boundsAfter.min[1]+'..'+result.boundsAfter.max[1] : 'none'
    return { text:'Transformed UV OBJ copy: '+outputPath+'\nTexture coordinates changed: '+result.coordinates+'\nBounds before: '+before+'\nBounds after: '+after+'\nSource preserved. UVs were transformed uniformly per coordinate record; inspect seams and texture appearance in the target application.' }
  },
}

const inspectGameMeshUvs: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_game_mesh_uvs',
    description: 'Inspect Wavefront OBJ UV assignments, missing per-corner coordinates, out-of-range UVs and zero-area UV triangles. Diagnostic only; does not unwrap or repair UVs.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Wavefront OBJ path.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\.obj$/i.test(file)) throw new ToolError('UV inspection supports Wavefront .obj files only.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError('Mesh file not found: ' + file)
    let report
    try { report = analyzeObjUvs(source) } catch (error) { throw new ToolError('Could not inspect OBJ UVs: ' + (error instanceof Error ? error.message : String(error))) }
    const bounds = report.uvBounds ? 'U ' + report.uvBounds.min[0] + '..' + report.uvBounds.max[0] + ', V ' + report.uvBounds.min[1] + '..' + report.uvBounds.max[1] : 'none'
    return { text: 'OBJ UV report: ' + file + '\nTexture coordinates: ' + report.textureCoordinates + '\nFaces: ' + report.faces + ' | Face corners: ' + report.corners + '\nCorners without UV: ' + report.cornersWithoutUv + ' | Faces with no UVs: ' + report.facesWithoutUv + '\nReferenced UVs outside 0..1: ' + report.outOfRangeReferences + '\nZero-area UV triangles: ' + report.degenerateUvTriangles + '\nReferenced UV bounds: ' + bounds + '\nNotes:\n- ' + report.notes.join('\n- ') + '\nUVs outside 0..1 can be intentional for tiling or atlases. This report does not unwrap, repair, or prove engine compatibility.' }
  },
}


const analyzeGameMeshTopology: Tool = {
  kind: 'read',
  schema: {
    name: 'analyze_game_mesh_topology',
    description: 'Analyze a Wavefront OBJ mesh for open boundary edges, non-manifold edges, inconsistent face winding, and disconnected mesh islands. Useful before Roblox, FiveM, RedM, collision, and Blender workflows; it does not prove engine compatibility.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'OBJ file path.' } }, required: ['path'] },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!/\\.obj$/i.test(file)) throw new ToolError('Topology analysis currently supports Wavefront .obj files.')
    const source = await fs.promises.readFile(file, 'utf8').catch(() => null)
    if (source === null) throw new ToolError(`Mesh file not found: ${file}`)
    const report = analyzeObjTopology(source)
    const notes = [
      report.boundaryEdges ? `Open boundary edges: ${report.boundaryEdges}` : 'No open boundary edges detected.',
      report.nonManifoldEdges ? `Non-manifold edges: ${report.nonManifoldEdges}` : 'No edges shared by more than two faces detected.',
      report.inconsistentWindingEdges ? `Inconsistent adjacent-face winding edges: ${report.inconsistentWindingEdges}` : 'No adjacent-face winding conflicts detected.',
      `Connected mesh islands: ${report.connectedComponents}`,
      `Unreferenced vertices: ${report.isolatedVertices}`,
      `Invalid or malformed faces skipped: ${report.invalidFaces}`,
    ]
    return { text: `Topology report: ${file}\\nVertices: ${report.vertices} | Faces: ${report.faces}\\n- ${notes.join('\\n- ')}\\nInterpretation: open boundaries can be intentional for planes/sheets; closed collision or solid meshes generally need zero boundary and non-manifold edges. Multiple islands may be intentional. Review the target engine's scale, normals, collision and import rules separately.` }
  },
}


const RE_CASE_ROOT = '.wicked/re-cases'
const RE_CASE_ID = /^[a-z0-9][a-z0-9_-]{2,47}$/

function reCasePaths(id: string, workspace: string) {
  if (!RE_CASE_ID.test(id)) throw new ToolError('Case id must be 3–48 lowercase letters, numbers, hyphens, or underscores.')
  const root = resolvePath(RE_CASE_ROOT, workspace)
  const directory = path.resolve(root, id)
  if (!isInside(directory, root) || !isInside(directory, workspace)) throw new ToolError('Case directory must stay inside the workspace.')
  return { directory, metadata: path.join(directory, 'case.json'), notes: path.join(directory, 'notes.md') }
}

async function hashReCaseSource(file: string): Promise<string> {
  const hash = createHash('sha256')
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
  return hash.digest('hex')
}

async function assertReCaseStorageInside(paths: ReturnType<typeof reCasePaths>, workspace: string) {
  const workspaceReal = await fs.promises.realpath(workspace)
  const directoryReal = await fs.promises.realpath(paths.directory).catch(() => null)
  if (!directoryReal || !isInside(directoryReal, workspaceReal)) throw new ToolError('Case storage must resolve to a directory inside the workspace.')
  for (const file of [paths.metadata, paths.notes]) {
    const fileReal = await fs.promises.realpath(file).catch(() => null)
    if (!fileReal || !isInside(fileReal, directoryReal)) throw new ToolError('Case files must resolve inside their case directory.')
    const stat = await fs.promises.stat(fileReal)
    if (!stat.isFile()) throw new ToolError('Case metadata and notes must be regular files.')
  }
}

const listReCases: Tool = {
  kind: 'read',
  schema: {
    name: 'list_re_cases',
    description: 'List reverse-engineering cases in the current workspace, showing source provenance, creation date, and summary. Read-only; ignores malformed or unsafe case entries and never follows paths outside the workspace.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  paths: (_input, ws) => [resolvePath(RE_CASE_ROOT, ws)],
  async run(_input, ctx) {
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const root = resolvePath(RE_CASE_ROOT, ctx.workspace)
    const rootStat = await fs.promises.lstat(root).catch(() => null)
    if (!rootStat) return { text: 'No reverse-engineering cases have been created in this workspace.' }
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new ToolError('Reverse-engineering case root must be a real directory inside the workspace.')
    const rootReal = await fs.promises.realpath(root)
    if (!isInside(rootReal, workspaceReal)) throw new ToolError('Reverse-engineering case root resolves outside the workspace.')
    const entries = await fs.promises.readdir(root, { withFileTypes: true })
    const cases: Array<{ id: string; title: string; createdAt: string; sourcePath: string; sizeBytes: number; sha256: string; summary: string }> = []
    let skipped = 0
    for (const entry of entries) {
      if (!entry.isDirectory() || !RE_CASE_ID.test(entry.name)) { skipped++; continue }
      const directory = path.join(root, entry.name)
      const directoryReal = await fs.promises.realpath(directory).catch(() => null)
      if (!directoryReal || !isInside(directoryReal, rootReal)) { skipped++; continue }
      const metadataPath = path.join(directory, 'case.json')
      const notesPath = path.join(directory, 'notes.md')
      const metadataReal = await fs.promises.realpath(metadataPath).catch(() => null)
      const notesReal = await fs.promises.realpath(notesPath).catch(() => null)
      if (!metadataReal || !notesReal || !isInside(metadataReal, directoryReal) || !isInside(notesReal, directoryReal)) { skipped++; continue }
      try {
        const [metadataStat, notesStat, raw] = await Promise.all([
          fs.promises.stat(metadataReal), fs.promises.stat(notesReal), fs.promises.readFile(metadataReal, 'utf8'),
        ])
        if (!metadataStat.isFile() || !notesStat.isFile()) { skipped++; continue }
        const record = JSON.parse(raw)
        if (record?.id !== entry.name || typeof record?.title !== 'string' || typeof record?.source?.path !== 'string') { skipped++; continue }
        cases.push({
          id: entry.name, title: record.title,
          createdAt: typeof record.createdAt === 'string' ? record.createdAt : 'unknown',
          sourcePath: record.source.path,
          sizeBytes: Number.isSafeInteger(record.source.sizeBytes) && record.source.sizeBytes >= 0 ? record.source.sizeBytes : 0,
          sha256: typeof record.source.sha256 === 'string' ? record.source.sha256 : 'not recorded',
          summary: typeof record.summary === 'string' ? record.summary : '',
        })
      } catch { skipped++ }
    }
    cases.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    const lines = cases.map(item => [
      item.title + ' [' + item.id + ']',
      '  Created: ' + item.createdAt,
      '  Source: ' + item.sourcePath + ' (' + item.sizeBytes + ' bytes)',
      '  SHA-256: ' + item.sha256,
      '  Summary: ' + item.summary.replace(/\s+/g, ' ').slice(0, 400),
    ].join('\n'))
    return { text: [
      'Reverse-engineering cases: ' + cases.length,
      ...lines,
      skipped ? 'Skipped unsafe or malformed entries: ' + skipped : '',
      cases.length ? 'Use read_re_case, verify_re_case_source, add_re_case_note, or export_re_case_report with a listed case id.' : 'No valid case records were found.',
    ].filter(Boolean).join('\n\n') }
  },
}

const createReCase: Tool = {
  kind: 'write',
  schema: {
    name: 'create_re_case',
    description: 'Create a non-overwriting reverse-engineering case in .wicked/re-cases with source-file provenance, a summary, and an empty notes log. The source binary is only statted, never changed or executed.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Unique case id: 3–48 lowercase letters, digits, hyphens, or underscores.' },
      title: { type: 'string', description: 'Short case title.' },
      source_path: { type: 'string', description: 'Existing local source file, relative to workspace or absolute inside it.' },
      summary: { type: 'string', description: 'Initial purpose or analysis summary.' },
    }, required: ['id', 'title', 'source_path', 'summary'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).directory, resolvePath(str(input, 'source_path'), ws)],
  async run(input, ctx) {
    const id = str(input, 'id')
    const title = str(input, 'title').trim()
    const summary = str(input, 'summary').trim()
    if (!title || title.length > 240) throw new ToolError('Case title must contain 1–240 characters.')
    if (!summary || summary.length > 8000) throw new ToolError('Case summary must contain 1–8,000 characters.')
    const source = resolvePath(str(input, 'source_path'), ctx.workspace)
    if (!isLexicallyInside(source, ctx.workspace)) throw new ToolError('Source file must be inside the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const sourceReal = await fs.promises.realpath(source).catch(() => null)
    if (!sourceReal || !isInside(sourceReal, workspaceReal)) throw new ToolError('Source file must resolve to a regular file inside the workspace; external symlink targets are not allowed.')
    const stat = await fs.promises.stat(sourceReal).catch(() => null)
    if (!stat?.isFile()) throw new ToolError('Source path must identify an existing regular file inside the workspace.')
    const sha256 = await hashReCaseSource(sourceReal)
    const paths = reCasePaths(id, ctx.workspace)
    await fs.promises.mkdir(path.dirname(paths.directory), { recursive: true })
    const caseRootReal = await fs.promises.realpath(path.dirname(paths.directory))
    if (!isInside(caseRootReal, workspaceReal)) throw new ToolError('Case storage directory must resolve inside the workspace.')
    await fs.promises.mkdir(paths.directory, { recursive: false }).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError(`Case "${id}" already exists; no files were overwritten.`)
      throw error
    })
    const record = {
      schemaVersion: 1, id, title, createdAt: new Date().toISOString(),
      source: { path: toPosix(path.relative(ctx.workspace, source)), sizeBytes: stat.size, modifiedAt: stat.mtime.toISOString(), sha256 },
      summary,
      safety: 'Source file was inspected for metadata only; this case manager does not execute or modify source files.',
    }
    try {
      await fs.promises.writeFile(paths.metadata, JSON.stringify(record, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
      await fs.promises.writeFile(paths.notes, `# ${title}\n\nCase created: ${record.createdAt}\n\n## Notes\n\n`, { encoding: 'utf8', flag: 'wx' })
    } catch (error) {
      await fs.promises.rm(paths.directory, { recursive: true, force: true }).catch(() => {})
      throw error
    }
    return { text: `Created reverse-engineering case "${id}".\nMetadata: ${paths.metadata}\nNotes: ${paths.notes}\nSource recorded: ${record.source.path} (${stat.size} bytes). The source file was not modified.` }
  },
}

const addReCaseNote: Tool = {
  kind: 'write',
  schema: {
    name: 'add_re_case_note',
    description: 'Append a timestamped observation or finding to an existing reverse-engineering case. Existing notes are preserved.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Existing case id.' },
      note: { type: 'string', description: 'Observation, hypothesis, or finding to append.' },
      kind: { type: 'string', enum: ['observation', 'finding', 'hypothesis', 'todo'], description: 'Note classification.' },
    }, required: ['id', 'note'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).notes],
  async run(input, ctx) {
    const paths = reCasePaths(str(input, 'id'), ctx.workspace)
    const note = str(input, 'note').trim()
    const kind = str(input, 'kind', false) || 'observation'
    if (!['observation', 'finding', 'hypothesis', 'todo'].includes(kind)) throw new ToolError('Unsupported note kind.')
    if (!note || note.length > 12000) throw new ToolError('Note must contain 1–12,000 characters.')
    await assertReCaseStorageInside(paths, ctx.workspace)
    const metadata = await fs.promises.readFile(paths.metadata, 'utf8').catch(() => '')
    if (!metadata) throw new ToolError('Reverse-engineering case not found.')
    const stamp = new Date().toISOString()
    await fs.promises.appendFile(paths.notes, `\n### ${kind.toUpperCase()} — ${stamp}\n\n${note.replace(/\\r\n/g, '\n')}\n`, { encoding: 'utf8', flag: 'a' })
    return { text: `Appended ${kind} to case "${str(input, 'id')}". Existing notes were preserved.` }
  },
}

const readReCase: Tool = {
  kind: 'read',
  schema: {
    name: 'read_re_case',
    description: 'Read the metadata and accumulated notes for a reverse-engineering case.',
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'Existing case id.' } }, required: ['id'], additionalProperties: false },
  },
  paths: (input, ws) => { const p = reCasePaths(str(input, 'id'), ws); return [p.metadata, p.notes] },
  async run(input, ctx) {
    const paths = reCasePaths(str(input, 'id'), ctx.workspace)
    await assertReCaseStorageInside(paths, ctx.workspace)
    const [metadata, notes] = await Promise.all([
      fs.promises.readFile(paths.metadata, 'utf8').catch(() => null),
      fs.promises.readFile(paths.notes, 'utf8').catch(() => null),
    ])
    if (!metadata || notes === null) throw new ToolError('Reverse-engineering case not found or incomplete.')
    return { text: `Case metadata:\n${metadata}\n\nCase notes:\n${truncate(notes)}` }
  },
}

const exportReCaseReport: Tool = {
  kind: 'write',
  schema: {
    name: 'export_re_case_report',
    description: 'Export a self-contained Markdown report from an existing reverse-engineering case metadata and notes. Creates a new file inside the workspace and refuses to overwrite.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Existing case id.' },
      output_path: { type: 'string', description: 'New Markdown file path inside the workspace.' },
    }, required: ['id', 'output_path'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).metadata, resolvePath(str(input, 'output_path'), ws)],
  async run(input, ctx) {
    const id = str(input, 'id')
    const paths = reCasePaths(id, ctx.workspace)
    await assertReCaseStorageInside(paths, ctx.workspace)
    const [raw, notes] = await Promise.all([
      fs.promises.readFile(paths.metadata, 'utf8').catch(() => null),
      fs.promises.readFile(paths.notes, 'utf8').catch(() => null),
    ])
    if (!raw || notes === null) throw new ToolError('Reverse-engineering case not found or incomplete.')
    let record: any
    try { record = JSON.parse(raw) } catch { throw new ToolError('Case metadata is not valid JSON.') }
    const output = resolvePath(str(input, 'output_path'), ctx.workspace)
    if (!isInside(output, ctx.workspace)) throw new ToolError('Report output must be inside the workspace.')
    await fs.promises.mkdir(path.dirname(output), { recursive: true })
    const parentReal = await fs.promises.realpath(path.dirname(output))
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    if (!isInside(parentReal, workspaceReal)) throw new ToolError('Report output directory must resolve inside the workspace.')
    const markdown = [
      '# ' + String(record.title ?? id),
      '',
      '- Case ID: `' + id + '`',
      '- Created: ' + String(record.createdAt ?? 'unknown'),
      '- Source: `' + String(record.source?.path ?? 'unknown') + '`',
      '- Source size: ' + String(record.source?.sizeBytes ?? 'unknown') + ' bytes',
      '- Source SHA-256: `' + String(record.source?.sha256 ?? 'not recorded') + '`',
      '',
      '## Summary',
      '',
      String(record.summary ?? 'No summary recorded.'),
      '',
      '## Notes',
      '',
      notes.replace(/^# .*?\n(?:\nCase created: .*?\n)?\n## Notes\n*/s, '').trim() || 'No notes recorded.',
      '',
      '## Handling',
      '',
      String(record.safety ?? 'Source handling details were not recorded.'),
      '',
    ].join('\n')
    const handle = await fs.promises.open(output, 'wx').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('Report output already exists; no file was overwritten.')
      throw error
    })
    try { await handle.writeFile(markdown, 'utf8') } finally { await handle.close() }
    return { text: 'Exported case report to ' + output + '. Source files were not copied, changed, or executed.' }
  },
}
const verifyReCaseSource: Tool = {
  kind: 'read',
  schema: {
    name: 'verify_re_case_source',
    description: 'Re-hash the original source file recorded by a reverse-engineering case and compare it with the SHA-256 provenance value. Read-only; never executes or modifies the source.',
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'Existing case id.' } }, required: ['id'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).metadata],
  async run(input, ctx) {
    const id = str(input, 'id')
    const paths = reCasePaths(id, ctx.workspace)
    await assertReCaseStorageInside(paths, ctx.workspace)
    const raw = await fs.promises.readFile(paths.metadata, 'utf8')
    let record: any
    try { record = JSON.parse(raw) } catch { throw new ToolError('Case metadata is not valid JSON.') }
    if (record?.id !== id || typeof record?.source?.path !== 'string' || !/^[a-f0-9]{64}$/i.test(record?.source?.sha256 ?? '')) {
      throw new ToolError('Case metadata is missing a valid source path or SHA-256 provenance hash.')
    }
    const source = resolvePath(record.source.path, ctx.workspace)
    if (!isLexicallyInside(source, ctx.workspace)) throw new ToolError('Recorded source path escapes the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const sourceReal = await fs.promises.realpath(source).catch(() => null)
    if (!sourceReal || !isInside(sourceReal, workspaceReal)) throw new ToolError('Recorded source must resolve inside the workspace; external symlink targets are not allowed.')
    const stat = await fs.promises.stat(sourceReal)
    if (!stat.isFile()) throw new ToolError('Recorded source is no longer a regular file.')
    const actual = await hashReCaseSource(sourceReal)
    const matches = actual.toLowerCase() === record.source.sha256.toLowerCase()
    return { text: [
      'Source integrity for case ' + id + ': ' + (matches ? 'MATCH' : 'MISMATCH'),
      'Recorded SHA-256: ' + record.source.sha256,
      'Current SHA-256:  ' + actual,
      'Current size: ' + stat.size + ' bytes',
      matches ? 'The source content matches the case provenance hash.' : 'The source content has changed since this case was created.',
    ].join('\n') }
  },
}

const analyzeReCase: Tool = {
  kind: 'write',
  schema: {
    name: 'analyze_re_case',
    description: 'Run the bounded static reconstruction dossier against a reverse-engineering case source and save the resulting report as analysis.md inside that case. Requires the original SHA-256 to match; never executes or modifies the source and never overwrites an existing report.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Existing reverse-engineering case id.' },
      max_strings: { type: 'integer', minimum: 0, maximum: 300, description: 'Maximum printable strings to include; defaults to 100.' },
    }, required: ['id'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).directory],
  async run(input, ctx) {
    const id = str(input, 'id')
    const paths = reCasePaths(id, ctx.workspace)
    await assertReCaseStorageInside(paths, ctx.workspace)
    const integrity = await verifyReCaseSource.run({ id }, ctx)
    if (integrity.isError || !integrity.text.includes('integrity for case ' + id + ': MATCH')) {
      throw new ToolError('Static analysis stopped because the recorded source does not match its SHA-256 provenance. Review the case integrity report before proceeding.')
    }
    const raw = await fs.promises.readFile(paths.metadata, 'utf8')
    const record = JSON.parse(raw)
    const dossier = await buildReconstructionDossier.run({
      path: record.source.path,
      max_strings: input.max_strings === undefined ? 100 : Number(input.max_strings),
    }, ctx)
    if (dossier.isError) throw new ToolError('Static reconstruction dossier failed: ' + dossier.text)
    const output = path.join(paths.directory, 'analysis.md')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const directoryReal = await fs.promises.realpath(paths.directory)
    if (!isInside(directoryReal, workspaceReal)) throw new ToolError('Analysis report directory must resolve inside the workspace.')
    const handle = await fs.promises.open(output, 'wx').catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('This case already has an analysis.md report; no existing report was overwritten.')
      throw error
    })
    try {
      await handle.writeFile([
        '# Case analysis: ' + record.title,
        '',
        '- Case ID: ' + id,
        '- Provenance check: SHA-256 MATCH',
        '- Original source: ' + record.source.path,
        '',
        dossier.text,
        '',
      ].join('\\n'), 'utf8')
    } finally { await handle.close() }
    return { text: 'Static analysis completed for case ' + id + '.\\nProvenance: SHA-256 MATCH.\\nSaved dossier: ' + output + '\\nThe original source was read as data only; it was not executed or modified.' }
  },
}

import { discoverGhidra, discoverIda, discoverReverseEngineeringTools } from '../shared/re-tools'
import { inspectBinaryHeader, inspectPeDirectories, inspectPeSecurityPosture, inspectElfMetadata, inspectMachOMetadata, inspectDotNetMetadata } from '../shared/re-binary'
import { extractBinaryStrings } from '../shared/re-strings'

const inspectBinaryHeaderTool: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_binary_header',
    description: 'Read-only static identification of local PE, ELF, and Mach-O executable headers. Reports architecture, bitness, byte order, and basic file type without executing the file.',
    input_schema: { type: 'object', properties: { path: { type: 'string', description: 'Path to a local file in the workspace.' } }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isLexicallyInside(file, ctx.workspace)) throw new ToolError('Binary inspection requires a file inside the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const fileReal = await fs.promises.realpath(file).catch(() => null)
    if (!fileReal || !isInside(fileReal, workspaceReal)) throw new ToolError('Binary inspection rejects external symlink targets.')
    const handle = await fs.promises.open(fileReal, 'r').catch(() => null)
    if (!handle) throw new ToolError(`Binary file not found or unreadable: ${fileReal}`)
    let header: Buffer
    try {
      const stat = await handle.stat()
      if (!stat.isFile()) throw new ToolError('Binary inspection requires a regular file.')
      const maxAnalysisBytes = 256 * 1024 * 1024
      if (stat.size > maxAnalysisBytes) throw new ToolError('Binary inspection is limited to files up to 256 MiB so parsers can safely resolve bounded offsets and architecture slices.')
      header = Buffer.alloc(stat.size)
      let bytesRead = 0
      while (bytesRead < header.length) {
        const read = await handle.read(header, bytesRead, Math.min(1024 * 1024, header.length - bytesRead), bytesRead)
        if (!read.bytesRead) break
        bytesRead += read.bytesRead
      }
      header = header.subarray(0, bytesRead)
    } finally { await handle.close() }
    const report = inspectBinaryHeader(header)
    const directories = report.format === 'PE' ? inspectPeDirectories(header) : null
    const peSecurity = report.format === 'PE' ? inspectPeSecurityPosture(header) : null
    const dotnet = report.format === 'PE' ? inspectDotNetMetadata(header) : null
    const elf = report.format === 'ELF' ? inspectElfMetadata(header) : null
    const machO = report.format === 'Mach-O' ? inspectMachOMetadata(header) : null
    return { text: [
      `Binary header report: ${fileReal}`,
      `Format: ${report.format}`,
      `Architecture: ${report.architecture ?? 'unknown'}`,
      `Bitness: ${report.bitness ? report.bitness + '-bit' : 'unknown'}`,
      `Byte order: ${report.endian ?? 'unknown'}`,
      `File type: ${report.fileType ?? 'unknown'}`,
      ...report.details.map(item => '- ' + item),
      ...(dotnet?.isManaged ? [
        `Managed .NET / CLR assembly: runtime header ${dotnet.runtimeVersion ?? 'unknown'}, metadata ${dotnet.metadataVersion ?? 'unknown'}`,
        `CLR entry-point token: ${dotnet.entryPointToken === null ? 'unavailable' : '0x' + dotnet.entryPointToken.toString(16)}; flags: ${dotnet.clrFlags === null ? 'unknown' : '0x' + dotnet.clrFlags.toString(16)}`,
        `CLR TypeRefs (${dotnet.typeReferences.length}): ${dotnet.typeReferences.map(item => [item.namespace, item.name].filter(Boolean).join('.')).join(', ') || 'none decoded'}`,
        `CLR TypeDefs (${dotnet.typeDefinitions.length}): ${dotnet.typeDefinitions.map(item => [item.namespace, item.name].filter(Boolean).join('.') + ' [flags 0x' + item.flags.toString(16) + ', extends token 0x' + item.extendsToken.toString(16) + ']').join('; ') || 'none decoded'}`,
        `CLR FieldDefs (${dotnet.fieldDefinitions.length}): ${dotnet.fieldDefinitions.map(item => (item.declaringType ? item.declaringType + '::' : '') + item.name + ' [token 0x' + item.token.toString(16) + ', flags 0x' + item.flags.toString(16) + ']').join('; ') || 'none decoded'}`,
        `CLR MethodDefs (${dotnet.methodDefinitions.length}): ${dotnet.methodDefinitions.map(item => (item.declaringType ? item.declaringType + '::' : '') + item.name + ' [token 0x' + item.token.toString(16) + ', RVA 0x' + item.rva.toString(16) + ', flags 0x' + item.flags.toString(16) + ', signature blob #' + item.signatureBlobIndex + '] ' + (item.signature ? item.signature.returnType + ' (' + item.signature.parameterTypes.join(', ') + ')' + (item.signature.complete ? '' : ' [partial]') : 'signature unavailable')).join('; ') || 'none decoded'}`,
        `CLR assembly identity: ${dotnet.assemblyIdentity ? dotnet.assemblyIdentity.name + ' ' + dotnet.assemblyIdentity.version : 'not present or not decoded'}`,
        `CLR assembly references (${dotnet.assemblyReferences.length}): ${dotnet.assemblyReferences.map(item => item.name + ' ' + item.version).join('; ') || 'none decoded'}`,
        ...dotnet.issues.map(item => 'CLR note: ' + item),
        ...dotnet.limitations.map(item => 'CLR limitation: ' + item),
      ] : []),
      ...(elf ? [
        `ELF sections (${elf.sections.length}): ${elf.sections.join(', ') || 'none found'}`,
        `ELF shared-library dependencies (${elf.dependencies.length}): ${elf.dependencies.join(', ') || 'none found'}`,
        `ELF SONAME: ${elf.soname ?? 'not identified'}`,
        `ELF GNU build IDs (${elf.buildIds.length}): ${elf.buildIds.join(', ') || 'not present'}`,
        `ELF GNU ABI tags (${elf.abiTags.length}): ${elf.abiTags.map(tag => tag.os + ' ' + tag.major + '.' + tag.minor + '.' + tag.patch).join('; ') || 'not present'}`,
        `ELF RPATH entries (${elf.rpaths.length}): ${elf.rpaths.join(', ') || 'none found'}`,
        `ELF RUNPATH entries (${elf.runpaths.length}): ${elf.runpaths.join(', ') || 'none found'}`,
        `ELF symbols (${elf.symbols.length}): ${elf.symbols.map(symbol => `${symbol.name} [${symbol.binding} ${symbol.type}${symbol.defined ? '' : ', undefined'}]`).join(', ') || 'none found'}`,
        `ELF unresolved symbols (${elf.symbols.filter(symbol => !symbol.defined).length}): ${elf.symbols.filter(symbol => !symbol.defined).map(symbol => symbol.name).join(', ') || 'none found'}`,
        `ELF defined symbols (${elf.symbols.filter(symbol => symbol.defined).length}): ${elf.symbols.filter(symbol => symbol.defined).map(symbol => symbol.name).join(', ') || 'none found'}`,
        ...elf.issues.map(item => 'ELF note: ' + item),
        ...elf.limitations.map(item => 'ELF limitation: ' + item),
      ] : []),
      ...(machO ? [
        `Mach-O architecture slices (${machO.slices.length}): ${machO.slices.map(slice => slice.architecture + ' (' + slice.metadata.fileType + ', ' + slice.size + ' bytes at offset ' + slice.offset + ')').join('; ') || 'thin binary or none found'}`,
        ...machO.slices.flatMap(slice => [
          `  ${slice.architecture} linked dylibs (${slice.metadata.dylibs.length}): ${slice.metadata.dylibs.join(', ') || 'none found'}`,
          `  ${slice.architecture} UUID: ${slice.metadata.uuid ?? 'not present'}`,
          `  ${slice.architecture} symbols: ${slice.metadata.symbols.length}`,
          ...slice.metadata.issues.map(item => '  ' + slice.architecture + ' note: ' + item),
        ]),
        `Mach-O load commands (${machO.commands.length}): ${machO.commands.join(', ') || 'none found'}`,
        `Linked dylibs (${machO.dylibs.length}): ${machO.dylibs.join(', ') || 'none found'}`,
        `Mach-O runtime search paths (${machO.rpaths.length}): ${machO.rpaths.join(', ') || 'none found'}`,
        `Mach-O UUID: ${machO.uuid ?? 'not present'}`,
        `Mach-O build version: ${machO.buildVersion ? 'platform ' + machO.buildVersion.platform + ', minimum OS ' + machO.buildVersion.minOS + ', SDK ' + machO.buildVersion.sdk + ', tools ' + machO.buildVersion.tools.map(tool => tool.tool + ' ' + tool.version).join(', ') : 'not present'}`,
        `Mach-O symbols (${machO.symbols.length}): ${machO.symbols.map(symbol => `${symbol.name} [${symbol.external ? 'external' : 'local'}, type 0x${symbol.type.toString(16)}, section ${symbol.section}]`).join(', ') || 'none found'}`,
        `Mach-O unresolved external symbols (${machO.symbols.filter(symbol => symbol.external && (symbol.type & 0x0e) === 0).length}): ${machO.symbols.filter(symbol => symbol.external && (symbol.type & 0x0e) === 0).map(symbol => symbol.name).join(', ') || 'none found'}`,
        `Mach-O defined external symbols (${machO.symbols.filter(symbol => symbol.external && (symbol.type & 0x0e) !== 0).length}): ${machO.symbols.filter(symbol => symbol.external && (symbol.type & 0x0e) !== 0).map(symbol => symbol.name).join(', ') || 'none found'}`,
        ...machO.issues.map(item => 'Mach-O note: ' + item),
        ...machO.limitations.map(item => 'Mach-O limitation: ' + item),
      ] : []),
      ...(peSecurity ? [
        `PE subsystem: ${peSecurity.subsystem ?? 'unknown'}`,
        `PE image identity: ${peSecurity.imageIdentity ? peSecurity.imageIdentity.machine + ', COFF timestamp ' + peSecurity.imageIdentity.timestamp + ', linker ' + peSecurity.imageIdentity.linkerVersion + ', image ' + peSecurity.imageIdentity.imageVersion + ', OS ' + peSecurity.imageIdentity.operatingSystemVersion + ', subsystem ' + peSecurity.imageIdentity.subsystemVersion : 'unavailable'}`,
        `PE checksum: ${peSecurity.imageIdentity ? 'stored 0x' + peSecurity.imageIdentity.checksum.stored.toString(16) + ', calculated 0x' + peSecurity.imageIdentity.checksum.calculated.toString(16) + ', match=' + peSecurity.imageIdentity.checksum.matches + ' (non-cryptographic)' : 'unavailable'}`,
        `Declared PE mitigations: ${peSecurity.mitigations.map(item => item.name + ': ' + (item.enabled ? 'enabled' : 'not declared')).join('; ')}`,
        `Writable + executable PE sections: ${peSecurity.writableExecutableSections.join(', ') || 'none identified'}`,
        `Authenticode certificate table: ${peSecurity.authenticode.status} (${peSecurity.authenticode.records.length} bounded record(s); trust not verified)`,
        `PE section permissions: ${peSecurity.sections.map(item => item.name + ' [R=' + item.readable + ' W=' + item.writable + ' X=' + item.executable + ']').join('; ')}`,
        ...peSecurity.issues.map(item => 'PE security note: ' + item),
        ...peSecurity.limitations.map(item => 'PE security limitation: ' + item),
      ] : []),
      ...(directories ? [
        `Imported DLLs (${directories.imports.length}): ${directories.imports.join(', ') || 'none found'}`,
        `Imported functions (${directories.importedFunctions.length}): ${directories.importedFunctions.map(item => item.library + '!' + item.name).join(', ') || 'none found'}`,
        `Delay-load DLLs (${directories.delayImports.length}): ${directories.delayImports.join(', ') || 'none found'}`,
        `Delay-load functions (${directories.delayImportedFunctions.length}): ${directories.delayImportedFunctions.map(item => item.library + '!' + item.name).join(', ') || 'none found'}`,
        `Bound-import modules (${directories.boundImports.length}): ${directories.boundImports.map(item => item.library + ' [timestamp 0x' + item.timestamp.toString(16) + '; forwarders: ' + item.forwarders.map(ref => ref.library + ' @ 0x' + ref.timestamp.toString(16)).join(', ') + ']').join('; ') || 'none found'}`,
        `TLS callbacks (${directories.tls?.callbackRvas.length ?? 0}): ${directories.tls?.callbackRvas.map(value => 'RVA 0x' + value.toString(16)).join(', ') || 'none found'}`,
        `PE resources (${directories.resources.length}): ${directories.resources.map(item => item.type + (item.name ? '/' + item.name : '') + (item.language !== null ? ' [lang ' + item.language + ']' : '') + ' RVA 0x' + item.dataRva.toString(16) + ' (' + item.size + ' bytes, code page ' + item.codePage + ')').join('; ') || 'none found'}`,
        `TLS directory: ${directories.tls ? 'template ' + directories.tls.rawDataSize + ' bytes, zero-fill ' + directories.tls.zeroFillSize + ' bytes, characteristics 0x' + directories.tls.characteristics.toString(16) + ', callbacks RVA ' + (directories.tls.callbackRvas.map(value => '0x' + value.toString(16)).join(', ') || 'none') : 'not present'}`,
        `CodeView/PDB records (${directories.codeView.length}): ${directories.codeView.map(item => item.format + ' ' + item.pdbPath + ' age ' + item.age + (item.guid ? ' GUID ' + item.guid : '')).join('; ') || 'none found'}`,
        `Exported names (${directories.exports.length}): ${directories.exports.join(', ') || 'none found'}`,
        `Exported functions (${directories.exportedFunctions.length}): ${directories.exportedFunctions.map(item => `${item.name ?? '[ordinal-only]'} #${item.ordinal} RVA 0x${item.rva.toString(16)}${item.forwardedTo ? ' -> ' + item.forwardedTo : ''}`).join(', ') || 'none found'}`,
        ...directories.issues.map(item => 'Directory note: ' + item),
        ...directories.limitations.map(item => 'Directory limitation: ' + item),
      ] : []),
      ...report.limitations.map(item => 'Note: ' + item),
      'The file was read as data only; it was not executed or modified.',
    ].join('\n') }
  },
}

const inspectBinaryStringsTool: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_binary_strings',
    description: 'Extract printable ASCII, UTF-16LE, and UTF-16BE strings from a local file without executing or modifying it. Reads at most 32 MiB and caps returned entries.',
    input_schema: { type: 'object', properties: {
      path: { type: 'string', description: 'Path to a local file in the workspace.' },
      min_length: { type: 'integer', minimum: 2, maximum: 64, description: 'Minimum string length; defaults to 4.' },
      max_results: { type: 'integer', minimum: 1, maximum: 2000, description: 'Maximum returned strings; defaults to 500.' },
    }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isLexicallyInside(file, ctx.workspace)) throw new ToolError('String extraction requires a file inside the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const fileReal = await fs.promises.realpath(file).catch(() => null)
    if (!fileReal || !isInside(fileReal, workspaceReal)) throw new ToolError('String extraction requires a file that resolves inside the workspace; external symlink targets are not allowed.')
    const handle = await fs.promises.open(fileReal, 'r').catch(() => null)
    if (!handle) throw new ToolError('File not found or unreadable.')
    let bytes: Buffer
    let fileSize = 0
    try {
      const stat = await handle.stat()
      if (!stat.isFile()) throw new ToolError('String extraction requires a regular file.')
      fileSize = stat.size
      bytes = Buffer.alloc(Math.min(32 * 1024 * 1024, stat.size))
      if (bytes.length) {
        const read = await handle.read(bytes, 0, bytes.length, 0)
        bytes = bytes.subarray(0, read.bytesRead)
      }
    } finally { await handle.close() }
    const report = extractBinaryStrings(bytes, {
      minLength: input.min_length === undefined ? undefined : Number(input.min_length),
      maxResults: input.max_results === undefined ? undefined : Number(input.max_results),
    })
    const lines = report.strings.map(item => '0x' + item.offset.toString(16).padStart(8, '0') + ' [' + item.encoding + '] ' + item.value)
    return { text: [
      'Static strings: ' + fileReal,
      'Bytes scanned: ' + report.bytesScanned + ' of ' + fileSize + (fileSize > report.bytesScanned ? ' (32 MiB scan limit reached)' : ''),
      'Strings returned: ' + report.strings.length + (report.truncated ? ' (result cap reached)' : ''),
      ...(lines.length ? lines : ['No printable strings met the minimum length.']),
      ...report.limitations.map(item => 'Limitation: ' + item),
      'The file was read as data only; it was not executed or modified.',
    ].join('\n') }
  },
}

const buildReconstructionDossier: Tool = {
  kind: 'read',
  schema: {
    name: 'build_reconstruction_dossier',
    description: 'Build a consolidated, read-only reverse-engineering dossier for a local binary: SHA-256 provenance, executable format, architecture, imports/exports, sections, symbols, linked libraries, and printable strings. It does not decompile into original source or execute the file.',
    input_schema: { type: 'object', properties: {
      path: { type: 'string', description: 'Path to a local file inside the workspace.' },
      max_strings: { type: 'integer', minimum: 0, maximum: 300, description: 'Maximum printable strings to include; defaults to 100.' },
    }, required: ['path'], additionalProperties: false },
  },
  paths: (input, ws) => [resolvePath(str(input, 'path'), ws)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'path'), ctx.workspace)
    if (!isLexicallyInside(file, ctx.workspace)) throw new ToolError('Reconstruction analysis requires a file inside the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const fileReal = await fs.promises.realpath(file).catch(() => null)
    if (!fileReal || !isInside(fileReal, workspaceReal)) throw new ToolError('Reconstruction analysis rejects external symlink targets.')
    const handle = await fs.promises.open(fileReal, 'r').catch(() => null)
    if (!handle) throw new ToolError('File not found or unreadable.')
    let bytes: Buffer
    let size = 0
    try {
      const stat = await handle.stat()
      if (!stat.isFile()) throw new ToolError('Reconstruction analysis requires a regular file.')
      size = stat.size
      if (size > 32 * 1024 * 1024) throw new ToolError('File exceeds the 32 MiB static-analysis limit. Analyze a smaller copy or use specialized tooling for larger files.')
      bytes = Buffer.alloc(size)
      if (size) {
        const read = await handle.read(bytes, 0, size, 0)
        bytes = bytes.subarray(0, read.bytesRead)
      }
    } finally { await handle.close() }
    const hash = createHash('sha256').update(bytes).digest('hex')
    const header = inspectBinaryHeader(bytes)
    const pe = header.format === 'PE' ? inspectPeDirectories(bytes) : null
    const peSecurity = header.format === 'PE' ? inspectPeSecurityPosture(bytes) : null
    const dotnet = header.format === 'PE' ? inspectDotNetMetadata(bytes) : null
    const elf = header.format === 'ELF' ? inspectElfMetadata(bytes) : null
    const mach = header.format === 'Mach-O' ? inspectMachOMetadata(bytes) : null
    const strings = extractBinaryStrings(bytes, { minLength: 4, maxResults: input.max_strings === undefined ? 100 : Number(input.max_strings) })
    const lines = [
      '# Reverse-engineering reconstruction dossier',
      '',
      '- File: `' + path.relative(ctx.workspace, fileReal).replaceAll('\\', '/') + '`',
      '- Size: ' + size + ' bytes',
      '- SHA-256: `' + hash + '`',
      '- Format: ' + header.format,
      '- Architecture: ' + (header.architecture ?? 'unknown'),
      '- Bitness: ' + (header.bitness ? header.bitness + '-bit' : 'unknown'),
      '- Byte order: ' + (header.endian ?? 'unknown'),
      '- File type: ' + (header.fileType ?? 'unknown'),
      '',
      '## Header observations',
      ...(header.details.length ? header.details.map(item => '- ' + item) : ['- No additional header details.']),
      '',
      '## Dependencies and exported interfaces',
      ...(peSecurity ? [
        '## PE security posture observations',
        '- Subsystem: ' + (peSecurity.subsystem ?? 'unknown'),
        '- Declared loader mitigations: ' + peSecurity.mitigations.map(item => item.name + ': ' + (item.enabled === null ? 'unknown' : item.enabled ? 'enabled' : 'not declared')).join('; '),
        '- Writable + executable sections: ' + (peSecurity.writableExecutableSections.join(', ') || 'none identified'),
        '- Authenticode certificate table: ' + peSecurity.authenticode.status + ' (' + peSecurity.authenticode.records.length + ' bounded record(s); cryptographic trust not verified)',
        '- Section permissions: ' + peSecurity.sections.map(item => item.name + ' [R=' + item.readable + ' W=' + item.writable + ' X=' + item.executable + ']').join('; '),
        ...peSecurity.issues.map(item => '- PE security parser note: ' + item),
        ...peSecurity.limitations.map(item => '- PE security limitation: ' + item),
        '',
      ] : []),
      ...(dotnet?.isManaged ? [
        '## .NET / CLR metadata observations',
        '- Managed assembly: yes',
        '- CLR metadata version: ' + (dotnet.metadataVersion ?? 'unknown'),
        '- CLR entry-point token: ' + (dotnet.entryPointToken === null ? 'not available' : '0x' + dotnet.entryPointToken.toString(16)),
        '- CLR flags: ' + (dotnet.clrFlags === null ? 'unknown' : '0x' + dotnet.clrFlags.toString(16)),
        '- Metadata streams: ' + (dotnet.streams.map(stream => stream.name + ' (' + stream.size + ' bytes)').join(', ') || 'none identified'),
        '- Metadata table row counts: ' + (dotnet.tableRowCounts.map(table => table.table + '=' + table.rows).join(', ') || 'none identified'),
        '- Type references: ' + (dotnet.typeReferences.map(item => [item.namespace, item.name].filter(Boolean).join('.')).join(', ') || 'none decoded'),
        '- Type definitions: ' + (dotnet.typeDefinitions.map(item => [item.namespace, item.name].filter(Boolean).join('.') + ' [flags 0x' + item.flags.toString(16) + ']').join('; ') || 'none decoded'),
        '- Method definitions: ' + (dotnet.methodDefinitions.map(item => item.name + ' [RVA 0x' + item.rva.toString(16) + ', flags 0x' + item.flags.toString(16) + '] ' + (item.signature ? item.signature.returnType + ' (' + item.signature.parameterTypes.join(', ') + ')' + (item.signature.complete ? '' : ' [partial]') : 'signature unavailable')).join('; ') || 'none decoded'),
        '- Assembly identity: ' + (dotnet.assemblyIdentity ? dotnet.assemblyIdentity.name + ' ' + dotnet.assemblyIdentity.version + (dotnet.assemblyIdentity.culture ? ', culture ' + dotnet.assemblyIdentity.culture : '') : 'not present or not decoded'),
        '- Assembly references: ' + (dotnet.assemblyReferences.map(item => item.name + ' ' + item.version + (item.culture ? ', culture ' + item.culture : '')).join('; ') || 'none decoded'),
        ...dotnet.issues.map(item => '- CLR parser note: ' + item),
        ...dotnet.limitations.map(item => '- CLR limitation: ' + item),
        '',
      ] : []),
      ...(pe ? [
        '- Imported DLLs: ' + (pe.imports.join(', ') || 'none found'),
        '- Imported functions: ' + (pe.importedFunctions.map(item => item.library + '!' + item.name).join(', ') || 'none found'),
        '- Delay-load DLLs: ' + (pe.delayImports.join(', ') || 'none found'),
        '- Delay-load functions: ' + (pe.delayImportedFunctions.map(item => item.library + '!' + item.name).join(', ') || 'none found'),
        '- Bound-import modules: ' + (pe.boundImports.map(item => item.library + ' [timestamp 0x' + item.timestamp.toString(16) + '; forwarders: ' + item.forwarders.map(ref => ref.library + ' @ 0x' + ref.timestamp.toString(16)).join(', ') + ']').join('; ') || 'none found'),
        '- TLS directory: ' + (pe.tls ? 'template ' + pe.tls.rawDataSize + ' bytes, zero-fill ' + pe.tls.zeroFillSize + ' bytes, callbacks ' + (pe.tls.callbackRvas.map(value => 'RVA 0x' + value.toString(16)).join(', ') || 'none') : 'not present'),
        '- CodeView/PDB records: ' + (pe.codeView.map(item => item.format + ' ' + item.pdbPath + ' age ' + item.age + (item.guid ? ' GUID ' + item.guid : '')).join('; ') || 'none found'),
        '- Exported names: ' + (pe.exports.join(', ') || 'none found'),
        '- Exported functions: ' + (pe.exportedFunctions.map(item => (item.name ?? '[ordinal-only]') + ' #' + item.ordinal + ' RVA 0x' + item.rva.toString(16) + (item.forwardedTo ? ' -> ' + item.forwardedTo : '')).join(', ') || 'none found'),
        ...pe.issues.map(item => '- PE parser note: ' + item),
      ] : []),
      ...(elf ? [
        '- ELF sections: ' + (elf.sections.join(', ') || 'none found'),
        '- ELF shared-library dependencies: ' + (elf.dependencies.join(', ') || 'none found'),
        '- ELF SONAME: ' + (elf.soname ?? 'not identified'),
        '- ELF RPATH entries: ' + (elf.rpaths.join(', ') || 'none found'),
        '- ELF RUNPATH entries: ' + (elf.runpaths.join(', ') || 'none found'),
        '- ELF symbols: ' + (elf.symbols.map(item => item.name + ' [' + item.binding + ' ' + item.type + (item.defined ? '' : ', undefined') + ']').join(', ') || 'none found'),
        '- ELF unresolved symbols: ' + (elf.symbols.filter(item => !item.defined).map(item => item.name).join(', ') || 'none found'),
        '- ELF defined symbols: ' + (elf.symbols.filter(item => item.defined).map(item => item.name).join(', ') || 'none found'),
        ...elf.issues.map(item => '- ELF parser note: ' + item),
      ] : []),
      ...(mach ? [
        '- Mach-O container: ' + (mach.slices.length ? 'universal/fat with ' + mach.slices.length + ' parsed architecture slices' : 'thin image'),
        ...mach.slices.flatMap(slice => [
          '- Architecture slice: ' + slice.architecture + ' (' + slice.metadata.fileType + '), offset ' + slice.offset + ', size ' + slice.size + ' bytes',
          '- ' + slice.architecture + ' load commands: ' + (slice.metadata.commands.join(', ') || 'none found'),
          '- ' + slice.architecture + ' linked dylibs: ' + (slice.metadata.dylibs.join(', ') || 'none found'),
          '- ' + slice.architecture + ' runtime search paths: ' + (slice.metadata.rpaths.join(', ') || 'none found'),
          '- ' + slice.architecture + ' UUID: ' + (slice.metadata.uuid ?? 'not present'),
          '- ' + slice.architecture + ' build version: ' + (slice.metadata.buildVersion ? 'platform ' + slice.metadata.buildVersion.platform + ', minimum OS ' + slice.metadata.buildVersion.minOS + ', SDK ' + slice.metadata.buildVersion.sdk : 'not present'),
          '- ' + slice.architecture + ' symbols: ' + (slice.metadata.symbols.map(item => item.name).join(', ') || 'none found'),
          '- ' + slice.architecture + ' unresolved external symbols: ' + (slice.metadata.symbols.filter(item => item.external && (item.type & 0x0e) === 0).map(item => item.name).join(', ') || 'none found'),
          ...slice.metadata.issues.map(item => '- ' + slice.architecture + ' parser note: ' + item),
          ...slice.metadata.limitations.map(item => '- ' + slice.architecture + ' limitation: ' + item),
        ]),
        ...mach.issues.map(item => '- Mach-O container parser note: ' + item),
        '- Mach-O load commands: ' + (mach.commands.join(', ') || 'none found'),
        '- Linked dylibs: ' + (mach.dylibs.join(', ') || 'none found'),
        '- Mach-O runtime search paths: ' + (mach.rpaths.join(', ') || 'none found'),
        '- Mach-O UUID: ' + (mach.uuid ?? 'not present'),
        '- Mach-O build version: ' + (mach.buildVersion ? 'platform ' + mach.buildVersion.platform + ', minimum OS ' + mach.buildVersion.minOS + ', SDK ' + mach.buildVersion.sdk + ', tools ' + mach.buildVersion.tools.map(tool => tool.tool + ' ' + tool.version).join(', ') : 'not present'),
        '- Mach-O symbols: ' + (mach.symbols.map(item => item.name).join(', ') || 'none found'),
        '- Mach-O unresolved external symbols: ' + (mach.symbols.filter(item => item.external && (item.type & 0x0e) === 0).map(item => item.name).join(', ') || 'none found'),
        '- Mach-O defined external symbols: ' + (mach.symbols.filter(item => item.external && (item.type & 0x0e) !== 0).map(item => item.name).join(', ') || 'none found'),
        ...mach.issues.map(item => '- Mach-O parser note: ' + item),
      ] : []),
      '',
      '## Normalized dependency summary',
      ...Array.from(new Set([
        ...(pe?.imports ?? []),
        ...(pe?.delayImports ?? []),
        ...(elf?.dependencies ?? []),
        ...(mach?.dylibs ?? []),
      ])).sort((a, b) => a.localeCompare(b)).map(item => '- Linked dependency: ' + item),
      ...((pe?.importedFunctions ?? []).map(item => '- PE symbol requirement: ' + item.library + '!' + item.name)),
      ...((pe?.delayImportedFunctions ?? []).map(item => '- PE delay-load symbol requirement: ' + item.library + '!' + item.name)),
      ...((elf?.symbols ?? []).filter(item => !item.defined).map(item => '- ELF unresolved symbol: ' + item.name)),
      ...((mach?.symbols ?? []).filter(item => item.external && (item.type & 0x0e) === 0).map(item => '- Mach-O unresolved external symbol: ' + item.name)),
      ...((pe?.imports.length ?? 0) + (elf?.dependencies.length ?? 0) + (mach?.dylibs.length ?? 0) === 0
        ? ['- No linked library dependencies were identified by the available static parsers.']
        : []),
      '- Dependency names are reported as observed; this summary does not resolve runtime library paths or prove that a symbol belongs to a particular library.',
      '',
      '## Printable strings',
      ...strings.strings.map(item => '- 0x' + item.offset.toString(16) + ' [' + item.encoding + '] ' + item.value),
      ...(strings.truncated ? ['- String list truncated at the configured result limit.'] : []),
      '',
      '## Reconstruction guidance',
      '- Preserve this original file and its SHA-256 as immutable evidence.',
      '- Use imports, exports, symbols, strings, resources, and observed inputs/outputs to build a dependency and behavior map.',
      '- Reimplement behavior in clean source with independent tests; do not assume recovered names or strings describe complete behavior.',
      '- Original comments, local variable names, build configuration, and stripped symbols may not exist in the binary and cannot be reliably recreated from static metadata alone.',
      '- This report is static analysis only. It does not execute, patch, unpack, decompile, or modify the input file.',
      '',
      '## Parser limitations',
      ...header.limitations.map(item => '- ' + item),
      ...(pe?.limitations ?? []).map(item => '- ' + item),
      ...(elf?.limitations ?? []).map(item => '- ' + item),
      ...(mach?.limitations ?? []).map(item => '- ' + item),
      ...strings.limitations.map(item => '- ' + item),
    ]
    return { text: lines.join('\\n') }
  },
}

const discoverGhidraTool: Tool = {
  kind: 'read',
  schema: {
    name: 'discover_ghidra',
    description: 'Read-only discovery of a local Ghidra installation using GHIDRA_HOME, PATH, and a small set of common install locations. Reports launcher and headless analyzer presence without starting either program.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  paths: () => [],
  async run() {
    const env = process.env
    const commonRoots = [
      '/opt/ghidra', '/usr/local/ghidra', '/Applications/Ghidra.app/Contents/MacOS',
      env.ProgramFiles ? path.join(env.ProgramFiles, 'Ghidra') : '',
      env['ProgramFiles(x86)'] ? path.join(env['ProgramFiles(x86)']!, 'Ghidra') : '',
      env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs', 'Ghidra') : '',
    ].filter(Boolean)
    for (const parent of [env.ProgramFiles, env['ProgramFiles(x86)'], '/opt', '/usr/local']) {
      if (!parent) continue
      try {
        for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
          if (entry.isDirectory() && /^ghidra(?:[-_ ]|$)/i.test(entry.name)) commonRoots.push(path.join(parent, entry.name))
        }
      } catch { /* A missing or inaccessible optional install root is not an error. */ }
    }
    const report = discoverGhidra({
      platform: process.platform,
      home: env.GHIDRA_HOME,
      pathEntries: (env.PATH ?? '').split(path.delimiter),
      commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    return { text: [
      'Ghidra discovery: ' + (report.installed ? 'possible installation found' : 'not detected'),
      'Installation directory: ' + (report.home ?? 'not identified'),
      'GUI launcher: ' + (report.launcher ?? 'not found'),
      'Headless analyzer: ' + (report.headlessAnalyzer ?? 'not found'),
      ...report.evidence.map(item => '- ' + item),
      ...report.limitations.map(item => 'Note: ' + item),
    ].join('\\n') }
  },
}




const captureReToolInventory: Tool = {
  kind: 'write',
  schema: {
    name: 'capture_re_tool_inventory',
    description: 'Capture a timestamped, read-only presence inventory of dnSpyEx, Detect It Easy, x64dbg, System Informer, Binary Ninja, Ghidra, and IDA into an existing reverse-engineering case. Stores paths and explicit detection limitations; does not launch tools or inspect licenses.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Existing reverse-engineering case id.' },
    }, required: ['id'], additionalProperties: false },
  },
  paths: (input, ws) => [reCasePaths(str(input, 'id'), ws).metadata],
  async run(input, ctx) {
    const id = str(input, 'id')
    const paths = reCasePaths(id, ctx.workspace)
    const caseDirectoryStat = await fs.promises.lstat(paths.directory).catch(() => null)
    if (!caseDirectoryStat) throw new ToolError('Reverse-engineering case not found.')
    if (!caseDirectoryStat.isDirectory() || caseDirectoryStat.isSymbolicLink()) throw new ToolError('Reverse-engineering case storage must be a real directory inside the workspace.')
    await assertReCaseStorageInside(paths, ctx.workspace)
    const raw = await fs.promises.readFile(paths.metadata, 'utf8').catch(() => null)
    if (!raw) throw new ToolError('Reverse-engineering case not found.')
    let record: any
    try { record = JSON.parse(raw) } catch { throw new ToolError('Case metadata is not valid JSON.') }
    if (record?.id !== id) throw new ToolError('Case metadata id does not match the requested case.')
    const env = process.env
    const commonRoots = [
      '/opt', '/usr/local/bin', '/usr/local',
      env.ProgramFiles ?? '', env['ProgramFiles(x86)'] ?? '', env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs') : '',
      env.HOME ? path.join(env.HOME, 'Applications') : '', '/Applications',
    ].filter(Boolean)
    const tools = discoverReverseEngineeringTools({
      platform: process.platform,
      roots: {
        dnspyex: env.DNSPYEX_HOME,
        'detect-it-easy': env.DIE_HOME,
        x64dbg: env.X64DBG_HOME,
        'system-informer': env.SYSTEM_INFORMER_HOME,
        'binary-ninja': env.BINARYNINJA_HOME,
      },
      pathEntries: (env.PATH ?? '').split(path.delimiter),
      commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    const ghidra = discoverGhidra({
      platform: process.platform, home: env.GHIDRA_HOME,
      pathEntries: (env.PATH ?? '').split(path.delimiter), commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    const ida = discoverIda({
      platform: process.platform, home: env.IDA_HOME,
      pathEntries: (env.PATH ?? '').split(path.delimiter), commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    const snapshot = {
      capturedAt: new Date().toISOString(),
      detectionOnly: true,
      tools: [
        ...tools,
        { id: 'ghidra', label: 'Ghidra', installed: ghidra.installed, installationDirectory: ghidra.home, executable: ghidra.launcher ?? ghidra.headlessAnalyzer, evidence: ghidra.evidence, limitations: ghidra.limitations },
        { id: 'ida', label: 'IDA', installed: ida.installed, installationDirectory: ida.home, executable: ida.guiExecutable ?? ida.batchExecutable, evidence: ida.evidence, limitations: ida.limitations },
      ],
      safety: 'Executable presence only. No tool was launched, no sample was opened, and versions, signatures, licenses, plugins, and runtime behavior were not verified.',
    }
    const inventory = Array.isArray(record.toolInventory) ? record.toolInventory.slice(-19) : []
    inventory.push(snapshot)
    record.toolInventory = inventory
    const handle = await fs.promises.open(paths.metadata, 'w')
    try { await handle.writeFile(JSON.stringify(record, null, 2) + '\n', 'utf8') } finally { await handle.close() }
    return { text: [
      'Captured reverse-engineering tool inventory for case ' + id + '.',
      'Timestamp: ' + snapshot.capturedAt,
      'Detected: ' + snapshot.tools.filter(item => item.installed).map(item => item.label).join(', ') || 'none in the checked locations',
      'Not detected: ' + snapshot.tools.filter(item => !item.installed).map(item => item.label).join(', '),
      'Saved snapshots retained: ' + inventory.length,
      snapshot.safety,
    ].join('\\n') }
  },
}

const discoverRobloxToolchainTool: Tool = {
  kind: 'read',
  schema: {
    name: 'discover_roblox_toolchain',
    description: 'Read-only, bounded discovery of Rojo, Rokit, Wally, Lune, Selene, StyLua, Luau Language Server, darklua, Tarmac, rbx-merge, pesde, and Argon. Checks configured roots, PATH, and common locations; never launches or installs tools.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  paths: () => [],
  async run() {
    const env = process.env
    const envKeys = {
      rojo: 'ROJO_HOME', rokit: 'ROKIT_HOME', wally: 'WALLY_HOME', lune: 'LUNE_HOME',
      selene: 'SELENE_HOME', stylua: 'STYLUA_HOME', 'luau-lsp': 'LUAU_LSP_HOME',
      darklua: 'DARKLUA_HOME', tarmac: 'TARMAC_HOME', 'rbx-merge': 'RBX_MERGE_HOME',
      pesde: 'PESDE_HOME', argon: 'ARGON_HOME',
    } as const
    const roots = Object.fromEntries(Object.entries(envKeys).map(([id, key]) => [id, env[key]]))
    const commonRoots = [
      '/opt', '/usr/local/bin', '/usr/local',
      env.ProgramFiles ?? '', env['ProgramFiles(x86)'] ?? '',
      env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs') : '',
      env.HOME ? path.join(env.HOME, '.rokit', 'bin') : '',
      env.HOME ? path.join(env.HOME, '.cargo', 'bin') : '',
      env.HOME ? path.join(env.HOME, 'bin') : '',
      '/Applications',
    ].filter(Boolean)
    const reports = discoverRobloxToolchain({
      platform: process.platform,
      roots,
      pathEntries: (env.PATH ?? '').split(path.delimiter),
      commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    return { text: [
      'Roblox/Luau toolchain discovery (read-only):',
      ...reports.flatMap(report => [
        `## ${report.label}: ${report.installed ? 'possible installation found' : 'not detected'}`,
        `Directory: ${report.installationDirectory ?? 'not identified'}`,
        `Executable: ${report.executable ?? 'not found'}`,
        ...report.evidence.map(item => '- ' + item),
        ...report.limitations.map(item => 'Note: ' + item),
      ]),
      'No executable was launched, no package was installed, and no Roblox Studio or account connection was made.',
    ].join('\\n') }
  },
}

const discoverReverseEngineeringToolsTool: Tool = {
  kind: 'read',
  schema: {
    name: 'discover_reverse_engineering_tools',
    description: 'Read-only, bounded discovery of dnSpyEx, Detect It Easy, x64dbg, System Informer, and Binary Ninja installations. Checks configured home variables, PATH entries, and common roots; never launches tools or samples.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false }
  },
  paths: () => [],
  async run() {
    const env = process.env
    const commonRoots = [
      '/opt', '/usr/local/bin', '/usr/local',
      env.ProgramFiles ?? '', env['ProgramFiles(x86)'] ?? '', env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs') : '',
      env.HOME ? path.join(env.HOME, 'Applications') : '',
      '/Applications',
    ].filter(Boolean)
    const reports = discoverReverseEngineeringTools({
      platform: process.platform,
      roots: {
        dnspyex: env.DNSPYEX_HOME,
        'detect-it-easy': env.DIE_HOME,
        x64dbg: env.X64DBG_HOME,
        'system-informer': env.SYSTEM_INFORMER_HOME,
        'binary-ninja': env.BINARYNINJA_HOME,
      },
      pathEntries: (env.PATH ?? '').split(path.delimiter),
      commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    return { text: [
      'Reverse-engineering tool discovery (read-only):',
      ...reports.flatMap(report => [
        `## ${report.label}: ${report.installed ? 'possible installation found' : 'not detected'}`,
        `Directory: ${report.installationDirectory ?? 'not identified'}`,
        `Executable: ${report.executable ?? 'not found'}`,
        ...report.evidence.map(item => '- ' + item),
        ...report.limitations.map(item => 'Note: ' + item),
      ]),
      'No executable was launched, no sample was opened, and no license or runtime capability was inferred.',
    ].join('\\n') }
  },
}

const discoverIdaTool: Tool = {
  kind: 'read',
  schema: {
    name: 'discover_ida',
    description: 'Read-only discovery of a local IDA installation using IDA_HOME, PATH, and bounded common install locations. Reports GUI and batch executable presence without launching IDA or checking license/decompiler availability.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  paths: () => [],
  async run() {
    const env = process.env
    const commonRoots = [
      '/opt/ida', '/opt/ida-pro', '/usr/local/ida', '/Applications/IDA Professional.app/Contents/MacOS',
      env.ProgramFiles ? path.join(env.ProgramFiles, 'IDA Pro') : '',
      env.ProgramFiles ? path.join(env.ProgramFiles, 'IDA Professional') : '',
      env['ProgramFiles(x86)'] ? path.join(env['ProgramFiles(x86)']!, 'IDA Pro') : '',
      env.LOCALAPPDATA ? path.join(env.LOCALAPPDATA, 'Programs', 'IDA Pro') : '',
    ].filter(Boolean)
    for (const parent of [env.ProgramFiles, env['ProgramFiles(x86)'], '/opt', '/usr/local']) {
      if (!parent) continue
      try {
        for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
          if (entry.isDirectory() && /^ida(?:[ _-]|$)/i.test(entry.name)) commonRoots.push(path.join(parent, entry.name))
        }
      } catch { /* An absent or inaccessible optional install root is not an error. */ }
    }
    const report = discoverIda({
      platform: process.platform,
      home: env.IDA_HOME,
      pathEntries: (env.PATH ?? '').split(path.delimiter),
      commonRoots,
      exists: file => { try { return fs.statSync(file).isFile() } catch { return false } },
    })
    return { text: [
      'IDA discovery: ' + (report.installed ? 'possible installation found' : 'not detected'),
      'Installation directory: ' + (report.home ?? 'not identified'),
      'GUI executable: ' + (report.guiExecutable ?? 'not found'),
      'Batch executable: ' + (report.batchExecutable ?? 'not found'),
      ...report.evidence.map(item => '- ' + item),
      ...report.limitations.map(item => 'Note: ' + item),
    ].join('\\n') }
  },
}


const commandOutput: Tool = {
  kind: 'control',
  schema: {
    name: 'command_output',
    description: 'Read new output from a background process started with run_command(background=true).',
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'Process id, e.g. "bg1".' } }, required: ['id'] },
  },
  paths: () => [],
  async run(input) {
    const job = background.get(str(input, 'id'))
    if (!job) throw new ToolError(noSuchJob())
    const fresh = job.output.slice(job.read)
    job.read = job.output.length
    return {
      text: truncate(tr(
        `${fresh || '(sin salida nueva)'}\n\nEstado: ${jobState(job)}`,
        `${fresh || '(no new output)'}\n\nState: ${jobState(job)}`,
      )),
    }
  },
}

const stopCommand: Tool = {
  kind: 'control',
  schema: {
    name: 'stop_command',
    description: 'Stop a background process started with run_command(background=true).',
    input_schema: { type: 'object', properties: { id: { type: 'string', description: 'Process id, e.g. "bg1".' } }, required: ['id'] },
  },
  paths: () => [],
  async run(input) {
    const id = str(input, 'id')
    const job = background.get(id)
    if (!job) throw new ToolError(noSuchJob())
    killTree(job.child)
    background.delete(id)
    return { text: tr(`Proceso ${id} detenido.`, `Process ${id} stopped.`) }
  },
}


const NETWORK_CASE_ROOT = '.wicked/network-cases'
const NETWORK_CASE_ID = /^[a-z0-9][a-z0-9_-]{2,47}$/
const saveNetworkInvestigationCase: Tool = {
  kind: 'write',
  schema: {
    name: 'save_network_investigation_case',
    description: 'Persist a metadata-only PCAP/PCAPNG investigation as a reusable local case in the current workspace. Records capture SHA-256 provenance when available, packet counts, analyst summary, timeline, and notes. Does not copy or modify the original capture or store packet payloads.',
    input_schema: { type: 'object', properties: {
      id: { type: 'string', description: 'Unique case id: 3–48 lowercase letters, digits, hyphens, or underscores.' },
      title: { type: 'string', description: 'Short investigation title.' },
      source_file_name: { type: 'string', description: 'Original capture filename, or Live capture.' },
      source_sha256: { type: 'string', description: 'Optional SHA-256 of the imported source capture.' },
      source_size_bytes: { type: 'integer', minimum: 0, description: 'Optional original capture size in bytes.' },
      imported_at: { type: 'string', description: 'Capture import timestamp, if available.' },
      packet_count: { type: 'integer', minimum: 0, description: 'Number of packet metadata records analyzed.' },
      summary: { type: 'string', description: 'Analyst-authored summary and interpretation.' },
      timeline: { type: 'string', description: 'Chronological metadata timeline and notable flows.' },
      analyst_notes: { type: 'string', description: 'Analyst observations, hypotheses, and follow-up tasks.' },
    }, required: ['id', 'title', 'source_file_name', 'packet_count', 'summary'], additionalProperties: false },
  },
  paths: (input, ws) => {
    const id = str(input, 'id')
    if (!NETWORK_CASE_ID.test(id)) throw new ToolError('Case id must be 3–48 lowercase letters, numbers, hyphens, or underscores.')
    const root = resolvePath(NETWORK_CASE_ROOT, ws)
    return [root, path.resolve(root, id)]
  },
  async run(input, ctx) {
    const id = str(input, 'id')
    if (!NETWORK_CASE_ID.test(id)) throw new ToolError('Case id must be 3–48 lowercase letters, numbers, hyphens, or underscores.')
    const title = str(input, 'title').trim()
    const sourceFileName = str(input, 'source_file_name').trim()
    const summary = str(input, 'summary').trim()
    const timeline = str(input, 'timeline', false)
    const analystNotes = str(input, 'analyst_notes', false)
    const sha256 = str(input, 'source_sha256', false)
    const size = input.source_size_bytes
    const packetCount = input.packet_count
    if (!title || title.length > 240) throw new ToolError('Case title must contain 1–240 characters.')
    if (!sourceFileName || sourceFileName.length > 512) throw new ToolError('Source filename must contain 1–512 characters.')
    if (!summary || summary.length > 12000 || timeline.length > 24000 || analystNotes.length > 12000) throw new ToolError('Summary, timeline, or notes exceed the supported size.')
    if (!Number.isSafeInteger(packetCount) || Number(packetCount) < 0 || Number(packetCount) > 500000) throw new ToolError('Packet count must be an integer between 0 and 500,000.')
    if (sha256 && !/^[a-f0-9]{64}$/i.test(sha256)) throw new ToolError('Source SHA-256 must contain exactly 64 hexadecimal characters.')
    if (size !== undefined && (!Number.isSafeInteger(size) || Number(size) < 0)) throw new ToolError('Source size must be a non-negative safe integer.')
    const root = resolvePath(NETWORK_CASE_ROOT, ctx.workspace)
    const directory = path.resolve(root, id)
    if (!isInside(directory, root) || !isInside(directory, ctx.workspace)) throw new ToolError('Network case directory must stay inside the workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    await fs.promises.mkdir(root, { recursive: true })
    const rootStat = await fs.promises.lstat(root)
    const rootReal = await fs.promises.realpath(root)
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || !isInside(rootReal, workspaceReal)) {
      throw new ToolError('Network case storage must be a real directory inside the workspace.')
    }
    await fs.promises.mkdir(directory, { recursive: false }).catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new ToolError('Network case ' + id + ' already exists; no files were overwritten.')
      throw error
    })
    const createdAt = new Date().toISOString()
    const record = {
      schemaVersion: 1, id, title, createdAt,
      source: {
        fileName: sourceFileName,
        sha256: sha256 || null,
        sizeBytes: size === undefined ? null : Number(size),
        importedAt: str(input, 'imported_at', false) || null,
      },
      packetCount: Number(packetCount),
      summary, timeline, analystNotes,
      scope: 'Packet metadata only. No packet payloads or original PCAP/PCAPNG bytes are stored in this case.',
    }
    const report = [
      '# ' + title, '', '- Case ID: ' + id, '- Created: ' + createdAt,
      '- Source capture: ' + sourceFileName,
      '- Source SHA-256: ' + (sha256 || 'not available (for example, live capture)'),
      '- Source size: ' + (size === undefined ? 'not recorded' : String(size) + ' bytes'),
      '- Imported: ' + (record.source.importedAt || 'not recorded'),
      '- Packet metadata records analyzed: ' + packetCount, '',
      '## Analyst summary', '', summary,
      '', '## Evidence timeline', '', timeline || 'No timeline supplied.',
      '', '## Analyst notes', '', analystNotes || 'No additional notes supplied.',
      '', '## Scope and handling', '', record.scope, '',
    ].join('\n')
    try {
      await fs.promises.writeFile(path.join(directory, 'case.json'), JSON.stringify(record, null, 2) + '\n', { encoding: 'utf8', flag: 'wx' })
      await fs.promises.writeFile(path.join(directory, 'report.md'), report, { encoding: 'utf8', flag: 'wx' })
    } catch (error) {
      await fs.promises.rm(directory, { recursive: true, force: true }).catch(() => {})
      throw error
    }
    return { text: 'Saved network investigation case ' + id + '.\nCase data: ' + path.join(directory, 'case.json') + '\nReport: ' + path.join(directory, 'report.md') + '\nSource capture bytes were not copied, changed, or executed; only metadata and analyst notes were stored.' }
  },
}
const listNetworkInvestigationCases: Tool = {
  kind: 'read',
  schema: {
    name: 'list_network_investigation_cases',
    description: 'List saved metadata-only network investigation cases in the current workspace. Read-only and rejects unsafe case storage paths.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  paths: (_input, ws) => [resolvePath(NETWORK_CASE_ROOT, ws)],
  async run(_input, ctx) {
    const root = resolvePath(NETWORK_CASE_ROOT, ctx.workspace)
    const rootStat = await fs.promises.lstat(root).catch(() => null)
    if (!rootStat) return { text: 'No network investigation cases have been saved in this workspace.' }
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const rootReal = await fs.promises.realpath(root)
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink() || !isInside(rootReal, workspaceReal)) {
      throw new ToolError('Network case storage must be a real directory inside the workspace.')
    }
    const entries = await fs.promises.readdir(root, { withFileTypes: true })
    const cases: string[] = []
    let skipped = 0
    for (const entry of entries) {
      if (!entry.isDirectory() || !NETWORK_CASE_ID.test(entry.name)) { skipped++; continue }
      const dir = path.join(root, entry.name)
      const real = await fs.promises.realpath(dir).catch(() => null)
      if (!real || !isInside(real, rootReal)) { skipped++; continue }
      try {
        const metadataPath = path.join(dir, 'case.json')
        const metadataReal = await fs.promises.realpath(metadataPath)
        if (!isInside(metadataReal, real) || !(await fs.promises.stat(metadataReal)).isFile()) { skipped++; continue }
        const record = JSON.parse(await fs.promises.readFile(metadataReal, 'utf8'))
        if (record?.id !== entry.name || typeof record?.title !== 'string') { skipped++; continue }
        cases.push(record.title + ' [' + entry.name + '] — ' + String(record.createdAt || 'unknown') + ' — ' + String(record.packetCount ?? 0) + ' packet metadata records — SHA-256: ' + String(record.source?.sha256 || 'not available'))
      } catch { skipped++ }
    }
    return { text: ['Network investigation cases: ' + cases.length, ...cases, skipped ? 'Skipped unsafe or malformed entries: ' + skipped : ''].filter(Boolean).join('\n\n') || 'No valid network investigation cases were found.' }
  },
}


const harToOpenApi: Tool = {
  kind: 'write',
  schema: {
    name: 'har_to_openapi',
    description: 'Convert a local HAR 1.2 capture into a conservative OpenAPI 3.0.3 draft inside the current workspace. Metadata only: never replays requests or copies cookies, authorization values, request bodies, or response samples. Review the draft before generating clients or making calls.',
    input_schema: { type: 'object', properties: {
      har_path: { type: 'string', description: 'Path to a HAR file inside the current workspace.' },
      output_path: { type: 'string', description: 'New JSON output path inside the workspace, e.g. api/openapi.draft.json.' },
      title: { type: 'string', description: 'Optional API title.' },
      overwrite: { type: 'boolean', description: 'Set true only when intentionally replacing an existing draft.' },
    }, required: ['har_path', 'output_path'], additionalProperties: false },
  },
  paths: (input, workspace) => [resolvePath(str(input, 'har_path'), workspace), resolvePath(str(input, 'output_path'), workspace)],
  async run(input, ctx) {
    const sourcePath = resolvePath(str(input, 'har_path'), ctx.workspace)
    const outputPath = resolvePath(str(input, 'output_path'), ctx.workspace)
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    if (!isInside(sourcePath, ctx.workspace) || !isInside(outputPath, ctx.workspace)) throw new ToolError('HAR input and OpenAPI output must stay inside the current workspace.')
    const sourceReal = await fs.promises.realpath(sourcePath)
    if (!isInside(sourceReal, workspaceReal)) throw new ToolError('HAR input resolves outside the workspace.')
    const sourceStat = await fs.promises.stat(sourceReal)
    if (!sourceStat.isFile() || sourceStat.size > 25 * 1024 * 1024) throw new ToolError('HAR input must be a regular file no larger than 25 MiB.')
    const raw = await fs.promises.readFile(sourceReal, 'utf8')
    let parsed: unknown
    try { parsed = JSON.parse(raw) } catch { throw new ToolError('HAR file is not valid JSON.') }
    let analysis
    try { analysis = analyzeHarToOpenApi(parsed, str(input, 'title', false) || path.basename(sourcePath, path.extname(sourcePath))) }
    catch (error) { throw new ToolError(error instanceof Error ? error.message : String(error)) }
    const parent = path.dirname(outputPath)
    if (!isInside(parent, ctx.workspace)) throw new ToolError('OpenAPI output directory must stay inside the workspace.')
    await fs.promises.mkdir(parent, { recursive: true })
    const parentReal = await fs.promises.realpath(parent)
    if (!isInside(parentReal, workspaceReal)) throw new ToolError('OpenAPI output directory resolves outside the workspace.')
    const canonicalOutput = path.resolve(parentReal, path.basename(outputPath))
    const canonicalSource = process.platform === 'win32' ? sourceReal.toLowerCase() : sourceReal
    const canonicalTarget = process.platform === 'win32' ? canonicalOutput.toLowerCase() : canonicalOutput
    if (canonicalSource === canonicalTarget) throw new ToolError('OpenAPI output must be a different file from the original HAR capture.')
    const existing = await fs.promises.lstat(outputPath).catch(() => null)
    if (existing?.isSymbolicLink() || (existing && !existing.isFile())) throw new ToolError('OpenAPI output must be a regular file, not a symlink or directory.')
    const overwrite = input.overwrite === true
    await writeTextAtomically(outputPath, JSON.stringify(analysis.spec, null, 2) + '\\n', overwrite)
    return { text: [
      'OpenAPI draft generated: ' + outputPath,
      'HAR entries read: ' + analysis.entriesRead,
      'Operations: ' + analysis.operations,
      'Origins: ' + (analysis.hosts.join(', ') || 'none'),
      'Skipped entries: ' + analysis.skipped,
      ...analysis.warnings.map(warning => 'Warning: ' + warning),
      'Security: no request replay; credentials, cookies, request bodies, and response samples are not exported.',
      'Next: inspect and complete schemas, auth, pagination, error responses, and write-operation approval before using this draft.',
    ].join('\\n') }
  },
}


const validateOpenApi: Tool = {
  kind: 'read',
  schema: {
    name: 'validate_openapi_json',
    description: 'Validate an OpenAPI 3.0/3.1 JSON document structurally without network access. Checks version, metadata, paths, operation IDs, required path parameters, and responses. Does not resolve external references or contact API servers.',
    input_schema: { type: 'object', properties: { spec_path: { type: 'string', description: 'Path to an OpenAPI JSON file inside the current workspace.' } }, required: ['spec_path'], additionalProperties: false },
  },
  paths: (input, workspace) => [resolvePath(str(input, 'spec_path'), workspace)],
  async run(input, ctx) {
    const file = resolvePath(str(input, 'spec_path'), ctx.workspace)
    if (!isInside(file, ctx.workspace)) throw new ToolError('OpenAPI spec must stay inside the current workspace.')
    const workspaceReal = await fs.promises.realpath(ctx.workspace)
    const fileReal = await fs.promises.realpath(file)
    if (!isInside(fileReal, workspaceReal)) throw new ToolError('OpenAPI spec resolves outside the workspace.')
    const stat = await fs.promises.stat(fileReal)
    if (!stat.isFile() || stat.size > 5 * 1024 * 1024) throw new ToolError('OpenAPI JSON must be a regular file no larger than 5 MiB.')
    let parsed: unknown
    try { parsed = JSON.parse(await fs.promises.readFile(fileReal, 'utf8')) }
    catch { throw new ToolError('OpenAPI spec is not valid JSON.') }
    const report = validateOpenApiDocument(parsed)
    return { text: [
      'OpenAPI structural validation: ' + (report.valid ? 'PASS' : 'FAIL'),
      'Version: ' + (report.version ?? 'missing or invalid'),
      'Paths: ' + report.paths,
      'Operations: ' + report.operations,
      'Errors: ' + report.diagnostics.filter(item => item.severity === 'error').length,
      'Warnings: ' + report.diagnostics.filter(item => item.severity === 'warning').length,
      ...report.diagnostics.map(item => item.severity.toUpperCase() + ' ' + item.location + ': ' + item.message),
      'Scope: local structural checks only; external references, schemas, auth flows, and live server behavior are not resolved or tested.',
    ].join('\\n') }
  },
}



const inspectProjectInventory: Tool = {
  kind: 'read',
  schema: {
    name: 'inspect_project_inventory',
    description: 'Create a read-only structural map of the current workspace: languages, file types, dependency/build manifests, conventional entrypoint candidates, tests, docs, CI, and selected package.json metadata. Skips generated/vendor folders and secret files; never reads source contents, lockfiles, environment files, or executes commands.',
    input_schema: { type: 'object', properties: { max_files: { type: 'integer', minimum: 100, maximum: 20000, description: 'Optional file cap; defaults to 20,000.' } }, additionalProperties: false },
  },
  paths: (_input, workspace) => [workspace],
  async run(input, ctx) {
    const maxFiles = Math.min(20_000, Math.max(100, Math.floor(num(input, 'max_files') ?? 20_000)))
    const files = await fg(['**/*'], {
      cwd: ctx.workspace, onlyFiles: true, dot: true, followSymbolicLinks: false,
      ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**', '**/coverage/**',
        '**/.next/**', '**/.venv/**', '**/venv/**', '**/__pycache__/**', '**/target/**',
        '**/.env', '**/.env.*', '**/*secret*', '**/*credential*', '**/*token*', '**/*key*'],
      suppressErrors: true, unique: true,
    }).then(items => items.slice(0, maxFiles))
    let packageJson: unknown
    if (files.includes('package.json')) {
      try {
        const stat = await fs.promises.stat(path.join(ctx.workspace, 'package.json'))
        if (stat.isFile() && stat.size <= 512 * 1024) packageJson = JSON.parse(await fs.promises.readFile(path.join(ctx.workspace, 'package.json'), 'utf8'))
      } catch { /* malformed or inaccessible package metadata is reported as unavailable */ }
    }
    const inventory = analyzeProjectInventory({ files, packageJson })
    const report = formatProjectInventory(inventory)
    return { text: report + (files.length >= maxFiles ? '\\n\\nInventory was capped at ' + maxFiles + ' files.' : '') }
  },
}

export const TOOLS: Tool[] = [
  inspectFile, inspectArchive, previewArchiveEntry, previewOfficeDocumentTool, readFile, writeFile, editFile, listDir, globTool, grepTool, findFile, runCommand, commandOutput, stopCommand, createMediaProject, registerMediaAsset, inspectMediaFile, videoToAscii, asciiPlayerExport, asciiSequenceRender, extractVideoFrames, framesToAscii, imageToAscii, subtitleValidate, subtitleConvert, subtitleBurnIn, mediaCapabilities, inspectGameProject, validateGameProject, auditRobloxProject, auditRobloxRemoteContractsTool, auditFiveMNuiProject, analyzeFiveMResourceGraphTool, detectFiveMFrameworkTool, auditFiveMServerConfigTool, scaffoldGameProject, generateGameMeshTool, generateCollisionProxyTool, validateGameMesh, cleanupGameMesh, transformGameMesh, inspectGameMeshBounds, inspectGameMeshMaterials, inspectTextureImageTool, transformGameMeshUvs, inspectGameMeshUvs, generateGameMeshLods, analyzeGameMeshLod, analyzeGameMeshTopology, inspectBinaryHeaderTool, inspectBinaryStringsTool, buildReconstructionDossier, discoverGhidraTool, discoverIdaTool, discoverReverseEngineeringToolsTool, discoverRobloxToolchainTool, createReCase, addReCaseNote, readReCase, verifyReCaseSource, exportReCaseReport, listReCases, analyzeReCase, captureReToolInventory, saveNetworkInvestigationCase, listNetworkInvestigationCases, harToOpenApi, validateOpenApi, inspectProjectInventory,
  webSearch, webFetch, osintLookup, osintCatalog,
  openInBrowser, browserRead, browserEval, browserClick, browserConsole,
  findUi, readUi, readSkill, saveSkill, listSkills, deleteSkill, readWebKit, findWebRefs, listTemplates, useTemplate, buildPage,
  remember, forget, listKnowledgeTool, usageStats, exportTraining,
  mcpAdd, setupIdaMcp, setupApiAnythingMcp, mcpList, mcpRemove, mcpTest, mcpTools, mcpCall,
]

export function findTool(name: string): Tool | undefined {
  return TOOLS.find(tool => tool.schema.name === name)
}

/** Run a tool, turning thrown errors into an error result the model can read. */
export async function runTool(tool: Tool, input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult> {
  if ('__invalid_json' in input) {
    return { text: tr('Los argumentos de la herramienta no eran JSON válido. Vuelve a intentarlo.', 'The tool arguments were not valid JSON. Try again.'), isError: true }
  }
  try {
    return await tool.run(input, ctx)
  } catch (error) {
    const message = error instanceof ToolError
      ? error.message
      : tr(`Error inesperado: ${(error as Error).message}`, `Unexpected error: ${(error as Error).message}`)
    return { text: message, isError: true }
  }
}
