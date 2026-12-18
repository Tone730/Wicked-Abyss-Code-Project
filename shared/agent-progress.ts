import type { TaskProgress } from './types'

export function startTaskProgress(now = Date.now()): TaskProgress {
  return { status: 'running', startedAt: now, updatedAt: now, stepsCompleted: 0, checkpoint: 'Turn accepted; planning and execution in progress.' }
}

export function advanceTaskProgress(progress: TaskProgress, checkpoint: string, now = Date.now()): TaskProgress {
  return {
    ...progress,
    status: 'running',
    stepsCompleted: progress.stepsCompleted + 1,
    updatedAt: now,
    checkpoint: checkpoint.trim().slice(0, 500) || 'Model step completed; awaiting next decision.',
  }
}

export function finishTaskProgress(progress: TaskProgress, outcome: 'completed' | 'paused' | 'failed', checkpoint?: string, now = Date.now()): TaskProgress {
  const fallback = outcome === 'completed' ? 'Agent turn completed.'
    : outcome === 'paused' ? 'Execution paused; conversation history is preserved for continuation.'
    : 'Execution failed; inspect the error notice and continue from the saved conversation.'
  return { ...progress, status: outcome, updatedAt: now, checkpoint: (checkpoint?.trim() || fallback).slice(0, 500) }
}

/** Convert a stale in-flight marker after process restart; never claim exact request resumption. */
export function recoverInterruptedTask(progress: TaskProgress, now = Date.now()): TaskProgress {
  if (progress.status !== 'running') return progress
  return {
    ...progress,
    status: 'paused',
    updatedAt: now,
    checkpoint: 'The previous application session ended before this turn completed. Continue from the saved conversation; an in-flight network request cannot be resumed exactly.',
  }
}
