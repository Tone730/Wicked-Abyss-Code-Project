import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { Chat, ChatMode, ChatSummary } from '../shared/types'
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
  return { id: chat.id, title: chat.title, mode: chat.mode, updatedAt: chat.updatedAt }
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

/** Branch a chat: copy it (optionally only the first N messages) into a new chat. */
export function branch(id: string, upToMessage?: number): Chat | null {
  const source = load(id)
  if (!source) return null
  const messages = typeof upToMessage === 'number' && upToMessage > 0
    ? source.messages.slice(0, upToMessage)
    : [...source.messages]
  const copy: Chat = {
    ...structuredClone(source),
    id: randomUUID(),
    title: source.title ? `${source.title} (branch)` : '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages,
  }
  save(copy)
  return copy
}

function messageText(message: Chat['messages'][number]): string {
  return message.content
    .map(block => {
      if (block.type === 'text') return (block as { text: string }).text
      if (block.type === 'tool_use') return `[tool: ${(block as { name: string }).name}]`
      if (block.type === 'tool_result') return '[tool result]'
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

export function exportChat(id: string, format: 'markdown' | 'json'): string | null {
  const chat = load(id)
  if (!chat) return null
  if (format === 'json') return JSON.stringify({ app: 'abysscode-chat', version: 1, chat }, null, 2)
  const lines = [`# ${chat.title || 'Wicked Abyss chat'}`, '', `Exported ${new Date().toISOString()} · workspace: ${chat.workspace}`, '']
  for (const message of chat.messages) {
    lines.push(`## ${message.role === 'user' ? 'You' : 'Wicked Abyss'}`, '', messageText(message), '')
  }
  return lines.join('\n')
}

export function importChat(text: string): Chat | null {
  try {
    const parsed = JSON.parse(text) as { chat?: Chat } & Partial<Chat>
    const source = (parsed.chat ?? parsed) as Chat
    if (!source || !Array.isArray(source.messages)) return null
    const chat: Chat = {
      id: randomUUID(),
      title: String(source.title ?? '').slice(0, 80),
      mode: source.mode === 'build-plugin' ? 'build-plugin' : 'chat',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      workspace: String(source.workspace ?? ''),
      messages: source.messages,
      toolMeta: source.toolMeta ?? {},
      notices: [],
    }
    save(chat)
    return chat
  } catch {
    return null
  }
}

export interface ChatSearchHit {
  id: string
  title: string
  updatedAt: number
  snippet: string
}

/** Full-text search across saved chats (titles + message text). */
export function searchChats(query: string): ChatSearchHit[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return []
  const hits: ChatSearchHit[] = []
  for (const summary of listChats()) {
    const chat = load(summary.id)
    if (!chat) continue
    if (chat.title.toLowerCase().includes(needle)) {
      hits.push({ id: chat.id, title: chat.title, updatedAt: chat.updatedAt, snippet: chat.title })
      continue
    }
    for (const message of chat.messages) {
      const text = messageText(message)
      const at = text.toLowerCase().indexOf(needle)
      if (at >= 0) {
        hits.push({
          id: chat.id, title: chat.title, updatedAt: chat.updatedAt,
          snippet: text.slice(Math.max(0, at - 60), at + needle.length + 80).replace(/\s+/g, ' '),
        })
        break
      }
    }
    if (hits.length >= 50) break
  }
  return hits
}
