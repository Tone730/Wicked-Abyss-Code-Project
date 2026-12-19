import type { Chat, ChatSummary } from './types'

/** Keep history rows useful without loading the full conversation into the renderer. */
export function summarizeChat(chat: Pick<Chat, 'id' | 'title' | 'mode' | 'updatedAt' | 'taskProgress'>): ChatSummary {
  return { id: chat.id, title: chat.title, mode: chat.mode, updatedAt: chat.updatedAt,
    ...(chat.taskProgress ? { taskProgress: { ...chat.taskProgress } } : {}) }
}
