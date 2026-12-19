/** Resolve the folder shown for the active chat, falling back only for legacy/empty values. */
export function resolveChatWorkspace(chatWorkspace: string | null | undefined, settingsWorkspace: string | null | undefined, defaultWorkspace: string): string {
  return chatWorkspace?.trim() || settingsWorkspace?.trim() || defaultWorkspace
}
