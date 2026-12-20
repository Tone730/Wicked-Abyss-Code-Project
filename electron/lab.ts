import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import fg from 'fast-glob'
import type { EvalSuite, KanbanCard, LabWorkflow, WorkflowRun } from '../shared/types'
import * as chats from './chats'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { ensureDir, userPath, writeFileAtomic } from './paths'
import { getApiKey, getSettings, modelReady } from './settings'
import { runParallel } from './workflow'

/**
 * Agent lab: visual workflows, benchmark/eval, fine-tune helpers,
 * kanban + time tracking, project backups, document chat.
 */

function store<T>(name: string, fallback: T): { read(): T; write(value: T): T } {
  const file = () => userPath(name)
  return {
    read() {
      try {
        return JSON.parse(fs.readFileSync(file(), 'utf8')) as T
      } catch {
        return fallback
      }
    },
    write(value: T) {
      writeFileAtomic(file(), JSON.stringify(value, null, 2))
      return value
    },
  }
}

// ── visual workflows ─────────────────────────────────────────────────────────

const workflowsStore = store<LabWorkflow[]>('lab-workflows.json', [])
const runsStore = store<WorkflowRun[]>('lab-workflow-runs.json', [])

export const WORKFLOW_TEMPLATES: LabWorkflow[] = [
  {
    id: 'tpl-review-fix', name: 'Review → fix → verify',
    nodes: [
      { id: 'n1', kind: 'prompt', label: 'Review', text: 'Review the current project changes and list the real problems, worst first.' },
      { id: 'n2', kind: 'condition', label: 'Problems?', text: 'problem|bug|error|fail' },
      { id: 'n3', kind: 'prompt', label: 'Fix plan', text: 'Given the review above, write the exact fix plan with files and steps.' },
      { id: 'n4', kind: 'prompt', label: 'Verify', text: 'Write the test/check commands that would prove the fixes work.' },
    ],
  },
  {
    id: 'tpl-research', name: 'Research → outline → draft',
    nodes: [
      { id: 'n1', kind: 'prompt', label: 'Research notes', text: 'Collect the key facts and trade-offs about the topic in the input.' },
      { id: 'n2', kind: 'loop', label: 'Refine ×2', text: '2' },
      { id: 'n3', kind: 'prompt', label: 'Draft', text: 'Write the final document from the notes above, structured and concrete.' },
    ],
  },
]

export function listWorkflows(): LabWorkflow[] {
  const saved = workflowsStore.read()
  return [...WORKFLOW_TEMPLATES, ...saved]
}

export function saveWorkflow(workflow: LabWorkflow): LabWorkflow[] {
  const saved = workflowsStore.read().filter(w => w.id !== workflow.id)
  saved.push({ ...workflow, id: workflow.id || randomUUID(), nodes: workflow.nodes.slice(0, 40) })
  workflowsStore.write(saved)
  return listWorkflows()
}

export function deleteWorkflow(id: string): LabWorkflow[] {
  workflowsStore.write(workflowsStore.read().filter(w => w.id !== id))
  return listWorkflows()
}

export function workflowRuns(): WorkflowRun[] {
  return runsStore.read().slice(-30).reverse()
}

async function askModel(model: string, system: string, text: string): Promise<string> {
  const result = await streamMessage(getApiKey() ?? '', {
    model,
    system,
    messages: [{ role: 'user', content: [{ type: 'text', text }] }],
    effort: getSettings().effort,
    maxTokens: 4_000,
  }, AbortSignal.timeout(300_000))
  return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim()
}

/**
 * Run a workflow: prompt nodes call the model with the running context,
 * condition nodes skip the rest when the pattern is absent, loop nodes
 * repeat the previous prompt node N times refining its output.
 */
export async function runWorkflow(id: string, input: string, workspace: string): Promise<WorkflowRun> {
  const workflow = listWorkflows().find(w => w.id === id)
  if (!workflow) throw new Error(tr('Ese flujo no existe.', 'That workflow does not exist.'))
  const model = getSettings().model
  if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const started = Date.now()
  const steps: WorkflowRun['steps'] = []
  let context = input
  let lastPrompt: LabWorkflow['nodes'][number] | null = null
  try {
    for (const node of workflow.nodes) {
      if (node.kind === 'condition') {
        const pass = new RegExp(node.text || '.', 'i').test(context)
        steps.push({ label: node.label, kind: node.kind, output: pass ? 'condition met — continuing' : 'condition not met — stopping' })
        if (!pass) break
        continue
      }
      if (node.kind === 'loop') {
        const times = Math.min(5, Math.max(1, Number(node.text) || 2))
        for (let i = 0; i < times && lastPrompt; i++) {
          const output = await askModel(model,
            `You are one step in an Wicked Abyss workflow. Workspace: ${workspace}. Improve the previous output; return only the improved version.`,
            `Step: ${lastPrompt.label}\nInstruction: ${lastPrompt.text}\n\nPrevious output:\n${context}`)
          context = output
          steps.push({ label: `${node.label} (${i + 1}/${times})`, kind: node.kind, output })
        }
        continue
      }
      // prompt node
      lastPrompt = node
      const output = await askModel(model,
        `You are one step in an Wicked Abyss workflow. Workspace: ${workspace}. Do this step only; be concrete.`,
        `Step: ${node.label}\nInstruction: ${node.text}\n\nContext so far:\n${context}`)
      context = output
      steps.push({ label: node.label, kind: node.kind, output })
    }
    const run: WorkflowRun = {
      id: randomUUID(), workflowId: id, name: workflow.name,
      startedAt: started, ms: Date.now() - started, ok: true, steps,
    }
    runsStore.write([...runsStore.read(), run].slice(-100))
    return run
  } catch (error) {
    const run: WorkflowRun = {
      id: randomUUID(), workflowId: id, name: workflow.name,
      startedAt: started, ms: Date.now() - started, ok: false, steps,
      error: error instanceof Error ? error.message : String(error),
    }
    runsStore.write([...runsStore.read(), run].slice(-100))
    return run
  }
}

// ── benchmark + eval ─────────────────────────────────────────────────────────

const suitesStore = store<EvalSuite[]>('lab-eval-suites.json', [])

export function listSuites(): EvalSuite[] {
  return suitesStore.read()
}

export function saveSuite(suite: EvalSuite): EvalSuite[] {
  const saved = suitesStore.read().filter(s => s.id !== suite.id)
  saved.push({ ...suite, id: suite.id || randomUUID(), cases: suite.cases.slice(0, 50) })
  return suitesStore.write(saved)
}

export function deleteSuite(id: string): EvalSuite[] {
  return suitesStore.write(suitesStore.read().filter(s => s.id !== id))
}

export interface BenchmarkRow {
  model: string
  ms: number
  tokensIn: number
  tokensOut: number
  passed: number
  total: number
  error?: string
  outputs: { name: string; pass: boolean; text: string }[]
}

export async function runBenchmark(
  suiteId: string, models: string[], workspace: string,
): Promise<BenchmarkRow[]> {
  const suite = listSuites().find(s => s.id === suiteId)
  if (!suite) throw new Error(tr('Esa suite no existe.', 'That suite does not exist.'))
  const rows = new Map<string, BenchmarkRow>()
  for (const testCase of suite.cases) {
    const results = await runParallel(testCase.prompt, models, workspace)
    for (const result of results) {
      const row = rows.get(result.model) ?? {
        model: result.model, ms: 0, tokensIn: 0, tokensOut: 0,
        passed: 0, total: 0, outputs: [],
      }
      const pass = !result.error
        && (!testCase.contains || result.text.toLowerCase().includes(testCase.contains.toLowerCase()))
        && (!testCase.regex || new RegExp(testCase.regex, 'i').test(result.text))
      row.ms += result.ms
      row.tokensIn += result.tokensIn
      row.tokensOut += result.tokensOut
      row.total += 1
      if (pass) row.passed += 1
      if (result.error) row.error = result.error
      row.outputs.push({ name: testCase.name, pass, text: result.text.slice(0, 2000) })
      rows.set(result.model, row)
    }
  }
  return [...rows.values()].sort((a, b) => b.passed - a.passed || a.ms - b.ms)
}

// ── fine-tune helpers ────────────────────────────────────────────────────────

/** Export chats as JSONL chat-format training data. */
export function datasetJsonl(): string {
  const lines: string[] = []
  for (const summary of chats.listChats()) {
    const chat = chats.load(summary.id)
    if (!chat || chat.messages.length < 2) continue
    const messages = chat.messages
      .map(message => ({
        role: message.role,
        content: message.content
          .filter(b => b.type === 'text')
          .map(b => (b as { text: string }).text)
          .join('\n')
          .trim(),
      }))
      .filter(m => m.content)
    if (messages.length >= 2) lines.push(JSON.stringify({ messages }))
  }
  return lines.join('\n')
}

export function writeModelfile(workspace: string, name: string, base: string, system: string, temperature: number): string {
  const clean = name.trim().replace(/[^\w.-]+/g, '-').toLowerCase() || 'abyss-model'
  const file = path.join(workspace, `Modelfile.${clean}`)
  writeFileAtomic(file, [
    `FROM ${base.trim() || 'llama3.3'}`,
    '',
    `SYSTEM """${system.trim() || 'You are Wicked Abyss, a helpful coding assistant.'}"""`,
    '',
    `PARAMETER temperature ${Math.min(2, Math.max(0, temperature || 0.7))}`,
    'PARAMETER num_ctx 8192',
    '',
    `# Create it with: ollama create ${clean} -f ${path.basename(file)}`,
    '',
  ].join('\n'))
  return file
}

// ── kanban + time ────────────────────────────────────────────────────────────

const kanbanStore = store<KanbanCard[]>('lab-kanban.json', [])

export function listKanban(): KanbanCard[] {
  return kanbanStore.read()
}

export function saveKanban(cards: KanbanCard[]): KanbanCard[] {
  return kanbanStore.write(cards.slice(0, 500))
}

// ── project backups ──────────────────────────────────────────────────────────

export interface BackupInfo { name: string; createdAt: number; files: number }

function backupRoot(workspace: string): string {
  const key = Buffer.from(workspace).toString('base64url').slice(0, 40)
  return ensureDir(userPath(path.join('project-backups', key)))
}

export function listBackups(workspace: string): BackupInfo[] {
  const root = backupRoot(workspace)
  return fs.readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => {
      const metaFile = path.join(root, entry.name, '.abyss-backup.json')
      let files = 0
      try { files = (JSON.parse(fs.readFileSync(metaFile, 'utf8')) as { files: number }).files } catch { /* old */ }
      return { name: entry.name, createdAt: fs.statSync(path.join(root, entry.name)).mtimeMs, files }
    })
    .sort((a, b) => b.createdAt - a.createdAt)
}

export async function createBackup(workspace: string): Promise<BackupInfo> {
  const name = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const dest = ensureDir(path.join(backupRoot(workspace), name))
  const files = await fg('**/*', {
    cwd: workspace, onlyFiles: true, dot: true,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/dist-electron/**'],
  })
  let copied = 0
  for (const rel of files.slice(0, 20000)) {
    const target = path.join(dest, rel)
    ensureDir(path.dirname(target))
    try {
      fs.copyFileSync(path.join(workspace, rel), target)
      copied++
    } catch { /* skip unreadable */ }
  }
  writeFileAtomic(path.join(dest, '.abyss-backup.json'), JSON.stringify({ workspace, files: copied, createdAt: Date.now() }))
  return { name, createdAt: Date.now(), files: copied }
}

export async function restoreBackup(workspace: string, name: string): Promise<number> {
  const source = path.join(backupRoot(workspace), path.basename(name))
  if (!fs.existsSync(source)) throw new Error(tr('Esa copia no existe.', 'That backup does not exist.'))
  const files = await fg('**/*', { cwd: source, onlyFiles: true, dot: true, ignore: ['.abyss-backup.json'] })
  let restored = 0
  for (const rel of files) {
    const target = path.join(workspace, rel)
    ensureDir(path.dirname(target))
    fs.copyFileSync(path.join(source, rel), target)
    restored++
  }
  return restored
}

// ── document chat + spreadsheet analysis ─────────────────────────────────────

interface DocChunk { file: string; text: string }

async function loadDocs(workspace: string, folder: string): Promise<DocChunk[]> {
  const root = path.resolve(workspace, folder || '.')
  const files = await fg('**/*.{txt,md,markdown,csv,json,pdf,log}', {
    cwd: root, onlyFiles: true,
    ignore: ['**/node_modules/**', '**/.git/**'],
  }).catch(() => [] as string[])
  const chunks: DocChunk[] = []
  for (const rel of files.slice(0, 200)) {
    const file = path.join(root, rel)
    let text = ''
    try {
      if (fs.statSync(file).size > 4 * 1024 * 1024) continue
      const raw = fs.readFileSync(file)
      text = rel.toLowerCase().endsWith('.pdf')
        // Naive PDF text: strings between BT/ET plus literal (text) operands.
        // Good enough for simple PDFs; scanned PDFs need OCR (not bundled).
        ? [...raw.toString('latin1').matchAll(/\(([^()]{2,})\)/g)].map(m => m[1]).join(' ')
        : raw.toString('utf8')
    } catch { continue }
    for (let i = 0; i < text.length; i += 3000) {
      chunks.push({ file: rel, text: text.slice(i, i + 3000) })
      if (chunks.length > 2000) break
    }
  }
  return chunks
}

export async function askDocs(workspace: string, folder: string, question: string): Promise<string> {
  const chunks = await loadDocs(workspace, folder)
  if (!chunks.length) {
    throw new Error(tr('No hay documentos de texto/PDF en esa carpeta.', 'No text/PDF documents in that folder.'))
  }
  const terms = question.toLowerCase().split(/\W+/).filter(t => t.length > 2)
  const scored = chunks
    .map(chunk => ({
      chunk,
      score: terms.reduce((sum, term) => sum + (chunk.text.toLowerCase().split(term).length - 1), 0),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
  const model = getSettings().model
  if (!modelReady(model)) {
    return scored.map(({ chunk }) => `## ${chunk.file}\n${chunk.text.slice(0, 800)}`).join('\n\n')
  }
  return askModel(model,
    'Answer using ONLY the document excerpts. Cite the file name for each fact. If the excerpts do not answer it, say so.',
    `Question: ${question}\n\n${scored.map(({ chunk }) => `## ${chunk.file}\n${chunk.text}`).join('\n\n').slice(0, 40_000)}`)
}

export function analyzeCsv(workspace: string, rel: string): string {
  const file = path.resolve(workspace, rel)
  const text = fs.readFileSync(file, 'utf8')
  const lines = text.trim().split(/\r?\n/)
  if (lines.length < 2) return 'CSV needs a header row plus data.'
  const split = (line: string) => line.split(',').map(cell => cell.trim().replace(/^"|"$/g, ''))
  const header = split(lines[0]!)
  const rows = lines.slice(1, 5001).map(split)
  const columns = header.map((name, index) => {
    const values = rows.map(row => row[index] ?? '')
    const numbers = values.map(Number).filter(n => !Number.isNaN(n) && values[values.indexOf(String(n))] !== '')
    const numeric = values.filter(v => v !== '' && !Number.isNaN(Number(v))).map(Number)
    const unique = new Set(values).size
    if (numeric.length > values.length / 2) {
      const sorted = [...numeric].sort((a, b) => a - b)
      const mean = numeric.reduce((a, b) => a + b, 0) / numeric.length
      return `${name}: numeric, min ${sorted[0]}, max ${sorted.at(-1)}, mean ${mean.toFixed(2)}, median ${sorted[Math.floor(sorted.length / 2)]}, ${unique} unique`
    }
    const top = [...values.reduce((map, v) => map.set(v, (map.get(v) ?? 0) + 1), new Map<string, number>())]
      .sort((a, b) => b[1] - a[1]).slice(0, 3)
    return `${name}: text, ${unique} unique, top: ${top.map(([v, n]) => `${v} (${n})`).join(', ')}`
  })
  return `${rel}: ${rows.length} rows × ${header.length} columns\n${columns.join('\n')}`
}

// ── docs generation ──────────────────────────────────────────────────────────

function gitLog(workspace: string): Promise<string> {
  return new Promise(resolve => {
    execFile('git', ['log', '--oneline', '-50'], { cwd: workspace, windowsHide: true }, (_error, stdout) => {
      resolve(stdout || '')
    })
  })
}

export async function generateDoc(
  workspace: string, kind: 'readme' | 'changelog' | 'api' | 'architecture',
): Promise<string> {
  const model = getSettings().model
  if (!modelReady(model)) throw new Error(tr('Conecta un modelo primero.', 'Connect a model first.'))
  const files = await fg('**/*', {
    cwd: workspace, onlyFiles: true,
    ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**'],
  }).catch(() => [] as string[])
  let pkg = ''
  try { pkg = fs.readFileSync(path.join(workspace, 'package.json'), 'utf8').slice(0, 4000) } catch { /* none */ }
  const prompts: Record<typeof kind, string> = {
    readme: 'Write a complete README.md for this project: what it is, install, usage, scripts, structure, license placeholder. Only facts supported by the file list/package.json.',
    changelog: 'Write a CHANGELOG.md (Keep a Changelog style) grouping these commits by Added/Changed/Fixed. Do not invent versions or dates.',
    api: 'Write API documentation (Markdown) for the public surface implied by the file list: modules, endpoints/functions if evident, examples. Mark uncertain parts as TODO instead of inventing.',
    architecture: 'Write an architecture overview with a Mermaid flowchart (```mermaid graph TD) of the main components and how data flows, based only on the file list.',
  }
  return askModel(model, 'You write precise developer documentation in Markdown.',
    `${prompts[kind]}\n\nFiles:\n${files.slice(0, 300).join('\n')}\n\npackage.json:\n${pkg}\n\nRecent commits:\n${await gitLog(workspace)}`)
}
