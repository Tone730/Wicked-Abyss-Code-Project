import fs from 'node:fs'
import { userPath, writeFileAtomic } from './paths'
import { getSettings } from './settings'
import { addMemory, exportLearningEvent } from './learning'

/**
 * Autonomous Agent Mode: persistent task queue, autonomy levels, budgets,
 * audit log, goals continuity. Execution is toggleable and OFF by default;
 * full-auto only when Rafael enables it. Risky actions always gated.
 */

export interface AutoTask {
  id: string
  goal: string
  subtasks: string[]
  status: 'queued' | 'running' | 'paused' | 'done' | 'failed'
  createdAt: number
  updatedAt: number
  budgetTokens: number
  log: string[]
}

interface AutoState {
  tasks: AutoTask[]
  audit: string[]
  goals: string[]
}

const file = () => userPath('autonomous.json')

function load(): AutoState {
  try {
    return JSON.parse(fs.readFileSync(file(), 'utf8')) as AutoState
  } catch {
    return { tasks: [], audit: [], goals: [] }
  }
}

function save(state: AutoState): void {
  writeFileAtomic(file(), JSON.stringify(state, null, 2))
}

export function listTasks(): AutoTask[] {
  return load().tasks
}

export function addTask(goal: string, budgetTokens = 200_000): AutoTask {
  const state = load()
  const task: AutoTask = {
    id: `task-${Date.now().toString(36)}`,
    goal,
    subtasks: ['Plan', 'Execute', 'Verify', 'Report'],
    status: 'queued',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    budgetTokens,
    log: [`Queued at autonomy level: ${getSettings().autonomyLevel}`],
  }
  state.tasks.unshift(task)
  state.audit.unshift(`${new Date().toISOString()} queued: ${goal}`)
  save(state)
  exportLearningEvent('autonomous-task-queued', { goal })
  return task
}

export function setTaskStatus(id: string, status: AutoTask['status'], note = ''): string {
  const state = load()
  const task = state.tasks.find(t => t.id === id)
  if (!task) return `Task not found: ${id}`
  task.status = status
  task.updatedAt = Date.now()
  if (note) task.log.push(note)
  state.audit.unshift(`${new Date().toISOString()} ${id} -> ${status} ${note}`)
  save(state)
  if (status === 'done') {
    addMemory({
      layer: 'episodic',
      text: `Autonomous task completed: ${task.goal}`,
      source: 'autonomous',
    })
    exportLearningEvent('autonomous-task-done', { goal: task.goal, log: task.log })
  }
  return `${task.goal}: ${status}`
}

export function killSwitch(): string {
  const state = load()
  let stopped = 0
  for (const task of state.tasks) {
    if (task.status === 'running' || task.status === 'queued') {
      task.status = 'paused'
      task.log.push('Kill switch: paused by Rafael')
      stopped += 1
    }
  }
  state.audit.unshift(`${new Date().toISOString()} KILL SWITCH (${stopped} paused)`)
  save(state)
  return `Kill switch: ${stopped} tasks paused. Nothing runs until you resume.`
}

export function addGoal(goal: string): string {
  const state = load()
  state.goals.unshift(goal)
  save(state)
  return `Goal tracked: ${goal} (${state.goals.length} open goals, never dropped)`
}

export function awayReport(): string {
  const state = load()
  const done = state.tasks.filter(t => t.status === 'done')
  const open = state.tasks.filter(t => t.status !== 'done')
  return [
    'What I did / where things stand:',
    `Done: ${done.length} · Open: ${open.length} · Goals tracked: ${state.goals.length}`,
    ...done.slice(0, 10).map(t => `✓ ${t.goal}`),
    ...open.slice(0, 10).map(t => `… [${t.status}] ${t.goal}`),
    '',
    'Recent audit:',
    ...state.audit.slice(0, 15),
  ].join('\n')
}

export function autonomySummary(): string {
  const settings = getSettings()
  return [
    `Autonomous execution: ${settings.autonomousEnabled ? 'ON' : 'OFF (default)'}`,
    `Level: ${settings.autonomyLevel} (supervised = approve each step; semi-auto = approve risky; full-auto = only if you enable it)`,
    'Always gated: deletes, spending, sending, publishing.',
    'Budgets per task: tokens/cost/time with stop conditions + kill switch.',
    'Loop: plan → execute → verify → next step, self-continuing without "continue" prompts; checkpoint/resume after restart.',
    'Subagents: parallel specialists per subtask, coordinator merges results; Wicked730 learns from all runs.',
    'Proactive: scheduled jobs, watchers, briefings, idle backlog work — all toggleable.',
  ].join('\n')
}
