import test from 'node:test'
import assert from 'node:assert/strict'
import { startTaskProgress, advanceTaskProgress, finishTaskProgress, recoverInterruptedTask } from '../shared/agent-progress.ts'
import { summarizeChat } from '../shared/chat-summary.ts'

test('task progress starts with a durable running checkpoint', () => {
  const progress = startTaskProgress(100)
  assert.deepEqual(progress, { status: 'running', startedAt: 100, updatedAt: 100, stepsCompleted: 0, checkpoint: 'Turn accepted; planning and execution in progress.' })
})

test('model steps increment progress and bound checkpoint text', () => {
  const started = startTaskProgress(100)
  const next = advanceTaskProgress(started, '  Tool result received.  ', 200)
  assert.equal(next.stepsCompleted, 1)
  assert.equal(next.checkpoint, 'Tool result received.')
  assert.equal(next.updatedAt, 200)
  assert.equal(advanceTaskProgress(next, 'x'.repeat(900), 300).checkpoint.length, 500)
})

test('completion, stop, and failure remain distinct outcomes', () => {
  const progress = startTaskProgress(100)
  assert.equal(finishTaskProgress(progress, 'completed', undefined, 200).status, 'completed')
  assert.equal(finishTaskProgress(progress, 'paused', undefined, 200).status, 'paused')
  assert.equal(finishTaskProgress(progress, 'failed', undefined, 200).status, 'failed')
})

test('restart recovery pauses stale running tasks without changing terminal states', () => {
  const progress = startTaskProgress(100)
  const recovered = recoverInterruptedTask(progress, 500)
  assert.equal(recovered.status, 'paused')
  assert.equal(recovered.startedAt, 100)
  assert.equal(recovered.updatedAt, 500)
  assert.match(recovered.checkpoint, /cannot be resumed exactly/)
  assert.equal(recoverInterruptedTask(finishTaskProgress(progress, 'completed'), 600).status, 'completed')
  assert.equal(recoverInterruptedTask(finishTaskProgress(progress, 'failed'), 600).status, 'failed')
})


test('chat history summaries retain the latest durable task status and checkpoint', () => {
  const chat = {
    id: 'chat-id', title: 'Build a project', mode: 'chat', updatedAt: 900,
    taskProgress: finishTaskProgress(startTaskProgress(100), 'paused', 'Waiting for the next session.', 800),
  }
  const summary = summarizeChat(chat)
  assert.equal(summary.id, chat.id)
  assert.equal(summary.updatedAt, 900)
  assert.equal(summary.taskProgress?.status, 'paused')
  assert.equal(summary.taskProgress?.checkpoint, 'Waiting for the next session.')
  assert.equal(summary.taskProgress?.stepsCompleted, 0)
})

test('chat history summaries omit progress for chats that have never run a task', () => {
  const summary = summarizeChat({ id: 'chat-id', title: '', mode: 'chat', updatedAt: 1 })
  assert.equal(Object.hasOwn(summary, 'taskProgress'), false)
})
