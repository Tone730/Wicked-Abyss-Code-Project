import type { SendInput } from './types'
export type QueueStatus = 'queued' | 'sending' | 'paused' | 'failed'
export interface QueuedMessage { id: string; input: SendInput; status: QueueStatus; createdAt: number; error?: string }
let seq = 0
export function enqueue(list: QueuedMessage[], input: SendInput): QueuedMessage[] {
  return [...list, { id: `q${Date.now()}-${++seq}`, input, status: 'queued', createdAt: Date.now() }]
}
export function removeQueued(list: QueuedMessage[], id: string) { return list.filter(q => q.id !== id) }
export function editQueued(list: QueuedMessage[], id: string, text: string) {
  return list.map(q => q.id === id ? { ...q, input: { ...q.input, text }, status: 'queued' as const } : q)
}
export function moveQueued(list: QueuedMessage[], id: string, dir: -1 | 1) {
  const i = list.findIndex(q => q.id === id); const j = i + dir
  if (i < 0 || j < 0 || j >= list.length) return list
  const next = list.slice(); [next[i], next[j]] = [next[j]!, next[i]!]; return next
}
export function sendNowQueued(list: QueuedMessage[], id: string) {
  const item = list.find(q => q.id === id); if (!item) return list
  return [item, ...list.filter(q => q.id !== id)]
}
export function nextQueued(list: QueuedMessage[]) { return list.find(q => q.status === 'queued' || q.status === 'failed') ?? null }
