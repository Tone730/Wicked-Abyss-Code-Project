import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import fg from 'fast-glob'
import type { CodebaseHit, CodebaseStatus } from '../shared/types'
import { tr } from './i18n'
import { ensureDir, userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'
import type { Tool } from './tools'

/**
 * Local codebase intelligence.
 *
 * Embedding backends, in order:
 *  1. Ollama (`/api/embed`, falling back to `/api/embeddings`) when a local
 *     Ollama server answers — model from Settings.embeddingModel.
 *  2. transformers.js when the optional `@huggingface/transformers` package is
 *     installed and embeddingModel is `transformers:<model-id>`. It is loaded
 *     lazily and never bundled: its ONNX runtime is exactly the kind of native
 *     dependency that can break the Windows build, so Wicked Abyss does not ship it.
 *  3. A built-in signed-hashing embedding (token unigrams + bigrams). Weaker
 *     than a real model, but fully offline and always available.
 *
 * The index (chunks + vectors) lives in userData, never in the workspace.
 */

interface Chunk {
  path: string
  startLine: number
  endLine: number
  text: string
  vector: number[]
}

interface IndexFile {
  workspace: string
  backend: string
  model: string
  updatedAt: number
  files: number
  chunks: Chunk[]
}

const IGNORE = [
  '**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**',
  '**/.next/**', '**/__pycache__/**', '**/.venv/**', '**/target/**',
  '**/coverage/**', '**/*.min.js', '**/*.map', '**/pnpm-lock.yaml',
  '**/package-lock.json', '**/yarn.lock', '**/Cargo.lock',
]
const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.txt', '.py',
  '.rs', '.go', '.java', '.kt', '.c', '.h', '.cpp', '.hpp', '.cs', '.rb', '.php',
  '.swift', '.lua', '.html', '.css', '.scss', '.vue', '.svelte', '.toml', '.yaml',
  '.yml', '.xml', '.sql', '.sh', '.ps1', '.bat', '.env.example', '.gitignore',
])
const MAX_FILES = 1_500
const MAX_FILE_BYTES = 512 * 1024
const MAX_CHUNKS = 8_000
const CHUNK_LINES = 80
const CHUNK_OVERLAP = 15
const HASH_DIMS = 384

function indexFile(workspace: string): string {
  const key = createHash('sha256').update(path.resolve(workspace).toLowerCase()).digest('hex').slice(0, 24)
  return path.join(ensureDir(userPath('codebase')), `${key}.json`)
}

function loadIndex(workspace: string): IndexFile | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(indexFile(workspace), 'utf8')) as IndexFile
    return Array.isArray(parsed.chunks) ? parsed : null
  } catch {
    return null
  }
}

// ── embeddings ───────────────────────────────────────────────────────────────

function tokens(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9_$][a-z0-9_$-]{1,40}/g) ?? []
}

function hashEmbed(text: string): number[] {
  const vector = new Array<number>(HASH_DIMS).fill(0)
  const words = tokens(text)
  const add = (term: string, weight: number) => {
    let h = 2166136261
    for (let i = 0; i < term.length; i++) {
      h ^= term.charCodeAt(i)
      h = Math.imul(h, 16777619)
    }
    const at = Math.abs(h) % HASH_DIMS
    vector[at]! += (h & 1 ? 1 : -1) * weight
  }
  for (let i = 0; i < words.length; i++) {
    add(words[i]!, 1)
    if (words[i + 1]) add(`${words[i]} ${words[i + 1]}`, 0.6)
  }
  return normalize(vector)
}

function normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0)) || 1
  return vector.map(v => Math.round((v / norm) * 10_000) / 10_000)
}

async function ollamaEmbed(texts: string[], model: string, timeoutMs: number): Promise<number[][] | null> {
  const base = getSettings().ollamaUrl.replace(/\/+$/, '')
  try {
    const res = await fetch(`${base}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model, input: texts }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res.ok) {
      const data = await res.json() as { embeddings?: number[][] }
      if (Array.isArray(data.embeddings) && data.embeddings.length === texts.length) {
        return data.embeddings.map(normalize)
      }
    }
  } catch { /* older Ollama or not running: try the single-text endpoint */ }
  try {
    const out: number[][] = []
    for (const text of texts) {
      const res = await fetch(`${base}/api/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, prompt: text }),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) return null
      const data = await res.json() as { embedding?: number[] }
      if (!Array.isArray(data.embedding)) return null
      out.push(normalize(data.embedding))
    }
    return out
  } catch {
    return null
  }
}

type Extractor = (texts: string[], opts: Record<string, unknown>) => Promise<{ tolist(): number[][] }>
let extractor: Extractor | null | undefined

async function transformersEmbed(texts: string[], model: string): Promise<number[][] | null> {
  try {
    if (extractor === undefined) {
      // Optional peer: resolved at runtime only when the user installed it.
      const specifier = '@huggingface/transformers'
      const mod = await import(/* @vite-ignore */ specifier) as {
        pipeline(task: string, model: string): Promise<Extractor>
      }
      extractor = await mod.pipeline('feature-extraction', model)
    }
    if (!extractor) return null
    const result = await extractor(texts, { pooling: 'mean', normalize: true })
    return result.tolist().map(normalize)
  } catch {
    extractor = null
    return null
  }
}

interface Embedder {
  backend: string
  model: string
  embed(texts: string[]): Promise<number[][]>
}

async function pickEmbedder(probe: string): Promise<Embedder> {
  const wanted = getSettings().embeddingModel.trim() || 'nomic-embed-text'
  if (wanted.startsWith('transformers:')) {
    const model = wanted.slice('transformers:'.length) || 'Xenova/all-MiniLM-L6-v2'
    const first = await transformersEmbed([probe], model)
    if (first) {
      return {
        backend: 'transformers.js',
        model,
        embed: async texts => (await transformersEmbed(texts, model)) ?? texts.map(hashEmbed),
      }
    }
  } else {
    const first = await ollamaEmbed([probe], wanted, 4_000)
    if (first) {
      return {
        backend: 'ollama',
        model: wanted,
        embed: async texts => {
          const out: number[][] = []
          for (let i = 0; i < texts.length; i += 32) {
            const batch = texts.slice(i, i + 32)
            out.push(...((await ollamaEmbed(batch, wanted, 60_000)) ?? batch.map(hashEmbed)))
          }
          return out
        },
      }
    }
  }
  return { backend: 'local-hash', model: 'hashing-384', embed: async texts => texts.map(hashEmbed) }
}

async function embedQuery(index: IndexFile, query: string): Promise<number[] | null> {
  if (index.backend === 'ollama') return (await ollamaEmbed([query], index.model, 10_000))?.[0] ?? null
  if (index.backend === 'transformers.js') return (await transformersEmbed([query], index.model))?.[0] ?? null
  return hashEmbed(query)
}

// ── indexing + search ────────────────────────────────────────────────────────

export function codebaseStatus(workspace: string): CodebaseStatus {
  const index = loadIndex(workspace)
  return {
    workspace,
    indexed: Boolean(index),
    files: index?.files ?? 0,
    chunks: index?.chunks.length ?? 0,
    backend: index?.backend ?? '',
    model: index?.model ?? '',
    updatedAt: index?.updatedAt ?? null,
  }
}

export async function indexCodebase(workspace: string, onProgress?: (line: string) => void): Promise<CodebaseStatus> {
  if (!getSettings().codebaseEnabled) {
    throw new Error(tr('El índice de código está desactivado en el panel Dev.', 'Codebase indexing is off in the Dev panel.'))
  }
  const root = path.resolve(workspace)
  const files = (await fg('**/*', {
    cwd: root, ignore: IGNORE, dot: true, onlyFiles: true, suppressErrors: true,
  }).catch(() => [] as string[]))
    .filter(file => TEXT_EXT.has(path.extname(file).toLowerCase()) || /(^|\/)(dockerfile|makefile|readme)$/i.test(file))
    .sort()
    .slice(0, MAX_FILES)

  const raw: Omit<Chunk, 'vector'>[] = []
  let usedFiles = 0
  for (const rel of files) {
    if (raw.length >= MAX_CHUNKS) break
    const full = path.join(root, rel)
    const stat = await fs.promises.stat(full).catch(() => null)
    if (!stat?.isFile() || stat.size > MAX_FILE_BYTES || stat.size === 0) continue
    const buf = await fs.promises.readFile(full).catch(() => null)
    if (!buf || buf.subarray(0, 8_000).includes(0)) continue
    const lines = buf.toString('utf8').split(/\r?\n/)
    usedFiles++
    for (let start = 0; start < lines.length && raw.length < MAX_CHUNKS; start += CHUNK_LINES - CHUNK_OVERLAP) {
      const slice = lines.slice(start, start + CHUNK_LINES)
      const text = slice.join('\n').trim()
      if (text.length < 20) continue
      raw.push({
        path: rel.split(path.sep).join('/'),
        startLine: start + 1,
        endLine: Math.min(lines.length, start + slice.length),
        text: text.slice(0, 6_000),
      })
      if (start + CHUNK_LINES >= lines.length) break
    }
  }
  if (raw.length === 0) throw new Error(tr('No hay archivos de código para indexar en esta carpeta.', 'There are no code files to index in this folder.'))

  const embedder = await pickEmbedder(raw[0]!.text.slice(0, 500))
  onProgress?.(`Embedding ${raw.length} chunks from ${usedFiles} files with ${embedder.backend} (${embedder.model})…`)
  const vectors: number[][] = []
  for (let i = 0; i < raw.length; i += 64) {
    vectors.push(...await embedder.embed(raw.slice(i, i + 64).map(c => `${c.path}\n${c.text}`)))
  }
  const index: IndexFile = {
    workspace: root,
    backend: embedder.backend,
    model: embedder.model,
    updatedAt: Date.now(),
    files: usedFiles,
    chunks: raw.map((chunk, i) => ({ ...chunk, vector: vectors[i] ?? hashEmbed(chunk.text) })),
  }
  writeFileAtomic(indexFile(root), JSON.stringify(index))
  return codebaseStatus(root)
}

function cosine(a: number[], b: number[]): number {
  const n = Math.min(a.length, b.length)
  let sum = 0
  for (let i = 0; i < n; i++) sum += a[i]! * b[i]!
  return sum
}

export async function searchCodebase(workspace: string, query: string, limit = 8): Promise<CodebaseHit[]> {
  let index = loadIndex(workspace)
  if (!index) {
    await indexCodebase(workspace)
    index = loadIndex(workspace)
  }
  if (!index) return []
  const queryVector = await embedQuery(index, query)
  const queryTokens = new Set(tokens(query))
  return index.chunks
    .map(chunk => {
      const semantic = queryVector && queryVector.length === chunk.vector.length
        ? cosine(queryVector, chunk.vector)
        : 0
      const chunkTokens = new Set(tokens(`${chunk.path} ${chunk.text}`))
      let overlap = 0
      for (const token of queryTokens) if (chunkTokens.has(token)) overlap++
      const lexical = queryTokens.size ? overlap / queryTokens.size : 0
      return { chunk, score: semantic + lexical * 0.35 }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, Math.min(30, limit)))
    .map(({ chunk, score }) => ({
      path: chunk.path,
      startLine: chunk.startLine,
      endLine: chunk.endLine,
      score: Math.round(score * 1000) / 1000,
      snippet: chunk.text.slice(0, 2_400),
    }))
}

/** Markdown context block with the most relevant chunks, for @codebase. */
export async function codebaseContext(workspace: string, query: string): Promise<string> {
  const hits = await searchCodebase(workspace, query || 'project overview architecture entry points', 8)
  if (hits.length === 0) return ''
  const status = codebaseStatus(workspace)
  const parts = [
    `# Codebase context (auto-picked, ${status.backend}/${status.model})`,
    'Most relevant files for the request, found by semantic search over the local index:',
  ]
  for (const hit of hits) {
    parts.push(`\n## ${hit.path}:${hit.startLine}-${hit.endLine} (score ${hit.score})\n\`\`\`\n${hit.snippet}\n\`\`\``)
  }
  return parts.join('\n').slice(0, 28_000)
}

// ── agent tools ──────────────────────────────────────────────────────────────

const P = { type: 'string' }
function schema(name: string, description: string, properties: Record<string, unknown>, required: string[] = []) {
  return { name, description, input_schema: { type: 'object', properties, required } }
}

export const codebaseIndexTool: Tool = {
  schema: schema('codebase_index',
    'Build or refresh the local semantic index of the workspace (embeddings via Ollama when available, transformers.js when installed, otherwise a built-in local embedder). Run before semantic_search on a new project.',
    {}),
  kind: 'write',
  paths: () => [],
  async run(_input, ctx) {
    const status = await indexCodebase(ctx.workspace, line => ctx.onOutput(`${line}\n`))
    return { text: `Indexed ${status.files} files / ${status.chunks} chunks with ${status.backend} (${status.model}).` }
  },
}

export const semanticSearchTool: Tool = {
  schema: schema('semantic_search',
    'Semantic search over the indexed codebase: describe what you are looking for in plain words ("where are provider keys encrypted", "retry logic for model calls") and get the most relevant file chunks with line numbers. Auto-indexes on first use.',
    { query: P, limit: { type: 'number' } }, ['query']),
  kind: 'read',
  paths: () => [],
  async run(input, ctx) {
    const query = String(input.query ?? '').trim()
    if (!query) return { text: 'query is required', isError: true }
    const hits = await searchCodebase(ctx.workspace, query, Number(input.limit) || 8)
    if (hits.length === 0) return { text: 'No matches in the codebase index.' }
    return {
      text: hits.map(hit =>
        `## ${hit.path}:${hit.startLine}-${hit.endLine} (score ${hit.score})\n${hit.snippet}`,
      ).join('\n\n').slice(0, 28_000),
    }
  },
}

export const CODEBASE_TOOLS: Tool[] = [codebaseIndexTool, semanticSearchTool]
