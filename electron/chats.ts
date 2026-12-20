import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Chat, ChatMode, ChatSummary } from '../shared/types'
import { summarizeChat } from '../shared/chat-summary'
import { recoverInterruptedTask } from '../shared/agent-progress'
import { ensureDir, userPath, writeFileAtomic } from './paths'

const DIR = () => ensureDir(userPath('chats'))
const INDEX = () => path.join(DIR(), 'index.json')
const ID = /^[a-f0-9-]{36}$/

const cache = new Map<string, Chat>()
let index: ChatSummary[] | null = null

function fileOf(id: string): string {
  if (!ID.test(id)) throw new Error('Id de chat no válido')
  return path.join(DIR(), `${id}.json`)
}

function summary(chat: Chat): ChatSummary {
  return summarizeChat(chat)
}

function rebuildIndex(): ChatSummary[] {
  const out: ChatSummary[] = []
  for (const name of fs.readdirSync(DIR())) {
    const id = name.replace(/\.json$/, '')
    if (!ID.test(id)) continue
    const chat = load(id)
    if (chat) out.push(summary(chat))
  }
  return out
}

function loadIndex(): ChatSummary[] {
  if (index) return index
  try {
    const parsed = JSON.parse(fs.readFileSync(INDEX(), 'utf8'))
    index = Array.isArray(parsed) ? parsed : rebuildIndex()
    // Upgrade older indexes with the durable progress already stored in each chat file.
    let changed = false
    index = index.map(entry => {
      const chat = load(entry.id)
      if (!chat) return entry
      const upgraded = summary(chat)
      if (JSON.stringify(entry) !== JSON.stringify(upgraded)) changed = true
      return upgraded
    })
    if (changed) writeFileAtomic(INDEX(), JSON.stringify(index))
  } catch {
    index = rebuildIndex()
  }
  return index!
}

function writeIndex(): void {
  writeFileAtomic(INDEX(), JSON.stringify(loadIndex()))
}

export function listChats(): ChatSummary[] {
  return [...loadIndex()].sort((a, b) => b.updatedAt - a.updatedAt)
}

export function load(id: string): Chat | null {
  const cached = cache.get(id)
  if (cached) return cached
  try {
    const chat = JSON.parse(fs.readFileSync(fileOf(id), 'utf8')) as Chat
    chat.toolMeta ??= {}
    chat.notices ??= []
    // A process crash/restart can leave a persisted task marked as running.
    // Convert that stale lease into a resumable pause; conversation history remains intact.
    if (chat.taskProgress?.status === 'running') {
      chat.taskProgress = recoverInterruptedTask(chat.taskProgress)
      writeFileAtomic(fileOf(id), JSON.stringify(chat))
    }
    cache.set(id, chat)
    return chat
  } catch {
    return null
  }
}

export function save(chat: Chat): void {
  chat.updatedAt = Date.now()
  cache.set(chat.id, chat)
  writeFileAtomic(fileOf(chat.id), JSON.stringify(chat))
  const list = loadIndex()
  const at = list.findIndex(c => c.id === chat.id)
  if (at >= 0) list[at] = summary(chat)
  else list.push(summary(chat))
  writeIndex()
}

export function create(mode: ChatMode, workspace: string): Chat {
  const now = Date.now()
  const chat: Chat = {
    id: randomUUID(),
    title: mode === 'build-plugin' ? 'Build Plugin' : '',
    mode,
    createdAt: now,
    updatedAt: now,
    workspace,
    messages: [],
    toolMeta: {},
    notices: [],
  }
  cache.set(chat.id, chat)
  return chat
}

/** A chat is written to disk only once it has its first message. */
export function isSaved(id: string): boolean {
  return loadIndex().some(c => c.id === id)
}

export function remove(id: string): void {
  cache.delete(id)
  fs.rmSync(fileOf(id), { force: true })
  index = loadIndex().filter(c => c.id !== id)
  writeIndex()
}

export function rename(id: string, title: string): Chat | null {
  const chat = load(id)
  if (!chat) return null
  chat.title = title.trim().slice(0, 80)
  if (isSaved(id)) save(chat)
  return chat
}
