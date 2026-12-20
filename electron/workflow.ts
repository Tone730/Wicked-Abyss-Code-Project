import { spawn } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes, randomUUID, scryptSync } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {
  ParallelResult, ProfileInfo, ScheduledTask, Settings, TestRunResult,
} from '../shared/types'
import { streamMessage } from './deepseek'
import { tr } from './i18n'
import { userPath, writeFileAtomic } from './paths'
import {
  exportCredentials, getApiKey, getSettings, importCredentials, modelReady, updateSettings,
} from './settings'

/**
 * Workflow tools: parallel multi-model runs, scheduled agent tasks,
 * test runner, encrypted settings backup, and settings profiles.
 */

// ── parallel runs ────────────────────────────────────────────────────────────

export async function runParallel(prompt: string, models: string[], workspace: string): Promise<ParallelResult[]> {
  const picked = [...new Set(models.map(m => m.trim()).filter(Boolean))].slice(0, 3)
  if (picked.length < 2) throw new Error(tr('Elige 2 o 3 modelos para comparar.', 'Pick 2 or 3 models to compare.'))
  const apiKey = getApiKey() ?? ''
  return Promise.all(picked.map(async model => {
    const started = Date.now()
    if (!modelReady(model)) {
      return {
        model, text: '', ms: 0, tokensIn: 0, tokensOut: 0,
        error: tr('Modelo no conectado (falta clave o configuración).', 'Model not connected (missing key or configuration).'),
      }
    }
    try {
      const result = await streamMessage(apiKey, {
        model,
        system: `You are Wicked Abyss, a coding assistant. Workspace: ${workspace}. Answer the request directly and completely. You have no tools in this comparison run, so do not claim to have edited files.`,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
        effort: getSettings().effort,
        maxTokens: 4_000,
      }, AbortSignal.timeout(300_000))
      return {
        model,
        text: result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim(),
        ms: Date.now() - started,
        tokensIn: result.usage.input,
        tokensOut: result.usage.output,
      }
    } catch (error) {
      return {
        model, text: '', ms: Date.now() - started, tokensIn: 0, tokensOut: 0,
        error: error instanceof Error ? error.message : String(error),
      }
    }
  }))
}

// ── cron + scheduled tasks ───────────────────────────────────────────────────

function cronField(field: string, value: number, min: number, max: number): boolean {
  return field.split(',').some(part => {
    const [range, stepRaw] = part.split('/')
    const step = stepRaw ? Number(stepRaw) : 1
    if (!step || step < 1) return false
    let lo = min
    let hi = max
    if (range !== '*') {
      const [a, b] = range!.split('-').map(Number)
      if (a === undefined || Number.isNaN(a)) return false
      lo = a
      hi = b ?? a
    }
    return value >= lo && value <= hi && (value - lo) % step === 0
  })
}

export function nextCronRun(expr: string, from = new Date()): number | null {
  const parts = expr.trim().split(/\s+/)
  if (parts.length !== 5) return null
  const date = new Date(from)
  date.setSeconds(0, 0)
  date.setMinutes(date.getMinutes() + 1)
  for (let i = 0; i < 60 * 24 * 366; i++) {
    if (
      cronField(parts[0]!, date.getMinutes(), 0, 59)
      && cronField(parts[1]!, date.getHours(), 0, 23)
      && cronField(parts[2]!, date.getDate(), 1, 31)
      && cronField(parts[3]!, date.getMonth() + 1, 1, 12)
      && cronField(parts[4]!, date.getDay(), 0, 6)
    ) return date.getTime()
    date.setMinutes(date.getMinutes() + 1)
  }
  return null
}

const TASKS_FILE = () => userPath('scheduled-tasks.json')

export function listScheduledTasks(): ScheduledTask[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(TASKS_FILE(), 'utf8')) as ScheduledTask[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveTasks(tasks: ScheduledTask[]): ScheduledTask[] {
  writeFileAtomic(TASKS_FILE(), JSON.stringify(tasks, null, 2))
  return tasks
}

export function addScheduledTask(name: string, cron: string, prompt: string, model: string): ScheduledTask[] {
  const nextRun = nextCronRun(cron)
  if (!nextRun) throw new Error(tr('Expresión cron no válida (5 campos).', 'Invalid cron expression (5 fields).'))
  if (!prompt.trim()) throw new Error(tr('El prompt es obligatorio.', 'The prompt is required.'))
  const tasks = listScheduledTasks()
  tasks.push({
    id: randomUUID(),
    name: name.trim().slice(0, 60) || 'Task',
    cron: cron.trim(),
    prompt: prompt.trim(),
    model: model.trim(),
    enabled: true,
    lastRun: null,
    nextRun,
    lastResult: '',
  })
  return saveTasks(tasks)
}

export function updateScheduledTask(id: string, patch: Partial<ScheduledTask>): ScheduledTask[] {
  return saveTasks(listScheduledTasks().map(task => {
    if (task.id !== id) return task
    const next = { ...task, ...patch, id: task.id }
    if (patch.cron) next.nextRun = nextCronRun(patch.cron)
    return next
  }))
}

export function removeScheduledTask(id: string): ScheduledTask[] {
  return saveTasks(listScheduledTasks().filter(task => task.id !== id))
}

/** Tasks due now; marks them run and computes the next slot. */
export function claimDueTasks(now = Date.now()): ScheduledTask[] {
  if (!getSettings().scheduledTasksEnabled) return []
  const tasks = listScheduledTasks()
  const due = tasks.filter(task => task.enabled && task.nextRun !== null && task.nextRun <= now)
  if (due.length === 0) return []
  saveTasks(tasks.map(task => due.some(d => d.id === task.id)
    ? { ...task, lastRun: now, nextRun: nextCronRun(task.cron, new Date(now)) }
    : task))
  return due
}

export function recordTaskResult(id: string, result: string): void {
  updateScheduledTask(id, { lastResult: result.slice(0, 500) })
}

// ── test runner ──────────────────────────────────────────────────────────────

export function detectTestRunner(workspace: string): { runner: string; command: string } | null {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(workspace, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    if (deps.vitest) return { runner: 'vitest', command: 'npx vitest run --reporter=basic' }
    if (deps.jest) return { runner: 'jest', command: 'npx jest --ci' }
    if (pkg.scripts?.test && !/no test specified/.test(pkg.scripts.test)) {
      return { runner: 'npm test', command: 'npm test' }
    }
  } catch { /* no package.json */ }
  const hasPytest = ['pytest.ini', 'pyproject.toml', 'setup.cfg'].some(f => fs.existsSync(path.join(workspace, f)))
    || fs.existsSync(path.join(workspace, 'tests'))
  if (hasPytest) return { runner: 'pytest', command: 'python -m pytest -q' }
  return null
}

export function runTests(workspace: string): Promise<TestRunResult> {
  const detected = detectTestRunner(workspace)
  if (!detected) {
    return Promise.resolve({
      runner: '', command: '', exitCode: null, passed: 0, failed: 0,
      output: tr('No se detectó vitest, jest ni pytest en esta carpeta.', 'No vitest, jest or pytest detected in this folder.'),
      failures: [],
    })
  }
  return new Promise(resolve => {
    const child = spawn(detected.command, {
      cwd: workspace, shell: true, windowsHide: true,
      env: { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1' },
    })
    let output = ''
    const timer = setTimeout(() => child.kill(), 600_000)
    child.stdout?.on('data', d => { output += d })
    child.stderr?.on('data', d => { output += d })
    child.on('error', error => {
      clearTimeout(timer)
      resolve({ ...detected, exitCode: null, passed: 0, failed: 0, output: error.message, failures: [error.message] })
    })
    child.on('close', code => {
      clearTimeout(timer)
      const clean = output.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
      const passed = Number(/(\d+)\s+passed/i.exec(clean)?.[1] ?? 0)
      const failed = Number(/(\d+)\s+failed/i.exec(clean)?.[1] ?? 0)
      const failures = clean.split(/\r?\n/)
        .filter(line => /FAIL|✕|✗|AssertionError|Error:|FAILED/.test(line))
        .slice(0, 60)
      resolve({
        ...detected,
        exitCode: code,
        passed,
        failed: failed || (code !== 0 && failures.length ? failures.length : 0),
        output: clean.slice(-24_000),
        failures,
      })
    })
  })
}

// ── encrypted backup + profiles ──────────────────────────────────────────────

interface BackupPayload {
  app: 'abysscode-backup'
  version: 1
  exportedAt: string
  settings: Settings
  credentials: { apiKey: string | null; providerKeys: Record<string, string> }
}

export function exportBackup(password: string): string {
  if (password.length < 8) throw new Error(tr('La contraseña necesita 8+ caracteres.', 'The password needs 8+ characters.'))
  const payload: BackupPayload = {
    app: 'abysscode-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: getSettings(),
    credentials: exportCredentials(),
  }
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = scryptSync(password, salt, 32)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()])
  return JSON.stringify({
    app: 'abysscode-backup', version: 1,
    salt: salt.toString('base64'), iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'), body: body.toString('base64'),
  }, null, 2)
}

export function importBackup(text: string, password: string): void {
  const parsed = JSON.parse(text) as { app?: string; salt: string; iv: string; tag: string; body: string }
  if (parsed.app !== 'abysscode-backup') throw new Error(tr('No es una copia de Wicked Abyss.', 'That is not an Wicked Abyss backup.'))
  const key = scryptSync(password, Buffer.from(parsed.salt, 'base64'), 32)
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(parsed.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(parsed.tag, 'base64'))
  let plain: string
  try {
    plain = Buffer.concat([
      decipher.update(Buffer.from(parsed.body, 'base64')),
      decipher.final(),
    ]).toString('utf8')
  } catch {
    throw new Error(tr('Contraseña incorrecta o archivo dañado.', 'Wrong password or damaged file.'))
  }
  const payload = JSON.parse(plain) as BackupPayload
  updateSettings(payload.settings)
  importCredentials(payload.credentials)
}

const PROFILES_FILE = () => userPath('profiles.json')

interface StoredProfile { name: string; settings: Settings; savedAt: number }

function readProfiles(): StoredProfile[] {
  try {
    const parsed = JSON.parse(fs.readFileSync(PROFILES_FILE(), 'utf8')) as StoredProfile[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function listProfiles(): ProfileInfo[] {
  return readProfiles().map(p => ({ name: p.name, savedAt: p.savedAt, model: p.settings.model }))
}

export function saveProfile(name: string): ProfileInfo[] {
  const clean = name.trim().slice(0, 60)
  if (!clean) throw new Error(tr('El perfil necesita un nombre.', 'The profile needs a name.'))
  const profiles = readProfiles().filter(p => p.name.toLowerCase() !== clean.toLowerCase())
  profiles.push({ name: clean, settings: getSettings(), savedAt: Date.now() })
  writeFileAtomic(PROFILES_FILE(), JSON.stringify(profiles, null, 2))
  return listProfiles()
}

export function applyProfile(name: string): void {
  const profile = readProfiles().find(p => p.name === name)
  if (!profile) throw new Error(tr('Ese perfil no existe.', 'That profile does not exist.'))
  updateSettings(profile.settings)
}

export function deleteProfile(name: string): ProfileInfo[] {
  writeFileAtomic(PROFILES_FILE(), JSON.stringify(readProfiles().filter(p => p.name !== name), null, 2))
  return listProfiles()
}
