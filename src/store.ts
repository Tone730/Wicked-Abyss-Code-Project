import { create } from 'zustand'
import type {
  AgentEvent,
  ApprovalDecision,
  Chat,
  ChatMode,
  ChatSummary,
  ContentBlock,
  ModelInfo,
  PluginInfo,
  SendInput,
  Settings,
  SettingsView,
  VerifierStep,
} from '@shared/types'
import { DEFAULT_LANGUAGE, translate } from './i18n'
import { parsePartialObject } from './partialJson'
import { enqueue, moveQueued, nextQueued, removeQueued, sendNowQueued, type QueuedMessage } from '@shared/queue'
import { planModelSync } from '@shared/model-sync'
import { speak } from './voice'

export type SettingsTab = 'connection' | 'language' | 'plugins' | 'skills' | 'system' | 'logos' | 'usage' | 'credits'
export type PanelTab = 'terminal' | 'git' | 'changes' | 'dev' | 'data' | 'workflow' | 'toolbox' | 'editor' | 'lab' | 'studio' | 'reach' | 'council' | 'design' | 'network' | 'reverse' | 'vuln' | 'seck' | 'creator' | 'system' | 'life' | 'dx' | 'learn' | 'vault' | 'start' | 'models'

export interface Approval {
  requestId: string
  toolUseId: string
  name: string
  input: Record<string, unknown>
  reason: string
}

export interface Live {
  busy: boolean
  /** Assistant message being streamed right now. */
  draft: ContentBlock[] | null
  /** Raw JSON received so far for each tool call in the draft, by block index. */
  draftJson: Record<number, string>
  output: Record<string, string>
  running: Record<string, boolean>
  approvals: Approval[]
  verifier: { name: string; steps: VerifierStep[] } | null
}

export interface Toast {
  id: number
  kind: 'info' | 'ok' | 'error'
  text: string
}

const EMPTY_LIVE: Live = { busy: false, draft: null, draftJson: {}, output: {}, running: {}, approvals: [], verifier: null }
const MAX_OUTPUT = 200_000

interface AppState {
  ready: boolean
  settings: SettingsView | null
  models: ModelInfo[]
  plugins: PluginInfo[]
  chats: ChatSummary[]
  chat: Chat | null
  live: Record<string, Live>
  historyOpen: boolean
  browserOpen: boolean
  /** Width of the browser panel in pixels; the user drags its left edge to change it. */
  browserWidth: number
  settingsOpen: boolean
  settingsTab: SettingsTab
  paletteOpen: boolean
  panelOpen: boolean
  panelTab: PanelTab
  toasts: Toast[]
  composerSeed: { text: string; nonce: number } | null
  queues: Record<string, QueuedMessage[]>
  queuePaused: Record<string, boolean>

  init(): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<void>
  setSettingsView(view: SettingsView): void
  refreshModels(): Promise<void>
  refreshPlugins(): Promise<void>
  setPlugins(list: PluginInfo[]): void
  newChat(mode?: ChatMode): Promise<Chat | null>
  ensureWorkspace(): Promise<boolean>
  openChat(id: string): Promise<void>
  deleteChat(id: string): Promise<void>
  renameChat(id: string, title: string): Promise<void>
  send(input: SendInput): Promise<boolean>
  sendQuickPrompt(): Promise<void>
  startBuildPlugin(): Promise<void>
  stop(): void
  approve(requestId: string, decision: ApprovalDecision): void
  handleEvent(event: AgentEvent): void
  openSettings(tab?: SettingsTab): void
  closeSettings(): void
  setPalette(open: boolean): void
  togglePanel(tab?: PanelTab): void
  setPanelTab(tab: PanelTab): void
  toggleHistory(): void
  toggleBrowser(): void
  closeBrowser(): void
  setBrowserWidth(width: number): void
  toast(kind: Toast['kind'], text: string): void
  dismissToast(id: number): void
  seedComposer(text: string): void
  selectModel(id: string): Promise<void>
  queueRemove(chatId: string, id: string): void
  queueMove(chatId: string, id: string, dir: -1 | 1): void
  queueSendNow(chatId: string, id: string): void
  queueResume(chatId: string): void
  processQueue(chatId: string): Promise<void>
}

let toastSeq = 0
let initialized = false

function liveOf(state: AppState, chatId: string): Live {
  return state.live[chatId] ?? EMPTY_LIVE
}

function loadQueues(): Record<string, QueuedMessage[]> {
  try { return JSON.parse(localStorage.getItem('wicked.queues') ?? '{}') as Record<string, QueuedMessage[]> } catch { return {} }
}
function saveQueues(queues: Record<string, QueuedMessage[]>) {
  try { localStorage.setItem('wicked.queues', JSON.stringify(queues)) } catch { /* attachments too large to persist; queue still lives in memory */ }
}

export const useApp = create<AppState>((set, get) => {
  const patchLive = (chatId: string, fn: (live: Live) => Partial<Live>) =>
    set(state => {
      const current = liveOf(state, chatId)
      return { live: { ...state.live, [chatId]: { ...current, ...fn(current) } } }
    })

  const patchChat = (chatId: string, fn: (chat: Chat) => Partial<Chat>) =>
    set(state => (state.chat && state.chat.id === chatId ? { chat: { ...state.chat, ...fn(state.chat) } } : {}))

  return {
    ready: false,
    settings: null,
    models: [],
    plugins: [],
    chats: [],
    chat: null,
    live: {},
    historyOpen: localStorage.getItem('abyss.history') !== '0',
    browserOpen: false,
    browserWidth: Number(localStorage.getItem('abyss.browserWidth')) || 460,
    settingsOpen: false,
    settingsTab: 'connection',
    paletteOpen: false,
    panelOpen: false,
    panelTab: 'terminal',
    toasts: [],
    composerSeed: null,
    queues: loadQueues(),
    queuePaused: {},

    async init() {
      // React StrictMode mounts twice in development; subscribe to events only once.
      if (initialized) return
      initialized = true
      const api = window.abyss
      const [settings, chats, plugins] = await Promise.all([api.settings.get(), api.chats.list(), api.plugins.list()])
      set({ settings, chats, plugins })
      api.agent.onEvent(event => get().handleEvent(event))
      // The agent's open_in_browser tool shows the panel.
      api.browser.onOpen(() => set({ browserOpen: true }))
      if (settings.workspace) await get().newChat()
      set({ ready: true })
      // The model list may need the network; it fills in after the window is usable.
      void get().refreshModels()
    },

    async updateSettings(patch) {
      const languageChanged = patch.language !== undefined && patch.language !== get().settings?.language
      const settings = await window.abyss.settings.update(patch)
      set({ settings })
      // Plugin names, descriptions and commands come translated from the main process.
      if (languageChanged) await get().refreshPlugins()
    },

    setSettingsView(view) {
      set({ settings: view })
    },

    async refreshModels() {
      set({ models: await window.abyss.models.list() })
    },

    async refreshPlugins() {
      set({ plugins: await window.abyss.plugins.list() })
    },

    setPlugins(list) {
      set({ plugins: list })
    },

    async ensureWorkspace() {
      if (get().settings?.workspace) return true
      const view = await window.abyss.workspace.pick()
      set({ settings: view })
      if (!view.workspace) {
        get().toast('error', translate(view.language ?? DEFAULT_LANGUAGE, 'workspace.required'))
        return false
      }
      return true
    },

    async newChat(mode = 'chat') {
      if (!(await get().ensureWorkspace())) return null
      const current = get().chat
      if (current && mode === 'chat' && current.mode === 'chat' && current.messages.length === 0) return current
      const chat = await window.abyss.chats.create(mode)
      set({ chat })
      return chat
    },

    async openChat(id) {
      if (get().chat?.id === id) return
      const chat = await window.abyss.chats.get(id)
      if (chat) set({ chat })
    },

    async deleteChat(id) {
      const chats = await window.abyss.chats.remove(id)
      set(state => {
        const { [id]: _gone, ...live } = state.live
        return { chats, live }
      })
      if (get().chat?.id === id) {
        set({ chat: null })
        await get().newChat()
      }
    },

    async renameChat(id, title) {
      const clean = title.trim()
      if (!clean) return
      await window.abyss.chats.rename(id, clean)
      set(state => ({ chats: state.chats.map(c => (c.id === id ? { ...c, title: clean } : c)) }))
      patchChat(id, () => ({ title: clean }))
    },

    async send(input) {
      const chat = get().chat ?? (await get().newChat())
      if (!chat) return false
      if (liveOf(get(), chat.id).busy) {
        const queues = { ...get().queues, [chat.id]: enqueue(get().queues[chat.id] ?? [], input) }
        saveQueues(queues); set({ queues })
        get().toast('info', get().settings?.language === 'es' ? 'En cola: se enviará al terminar.' : 'Queued — will send when current run finishes.')
        return true
      }
      const result = await window.abyss.agent.send(chat.id, input)
      if (!result.ok) get().toast('error', result.error ?? translate(get().settings?.language ?? DEFAULT_LANGUAGE, 'composer.send_failed'))
      return result.ok
    },

    async processQueue(chatId) {
      if (get().queuePaused[chatId] || liveOf(get(), chatId).busy) return
      const next = nextQueued(get().queues[chatId] ?? [])
      if (!next) return
      const queues = { ...get().queues, [chatId]: removeQueued(get().queues[chatId] ?? [], next.id) }
      saveQueues(queues); set({ queues })
      const result = await window.abyss.agent.send(chatId, next.input)
      if (!result.ok) {
        const failed = { ...next, status: 'failed' as const, error: result.error }
        const q2 = { ...get().queues, [chatId]: [failed, ...(get().queues[chatId] ?? [])] }
        saveQueues(q2); set({ queues: q2, queuePaused: { ...get().queuePaused, [chatId]: true } })
        get().toast('error', result.error ?? 'Queued message failed — queue paused.')
      }
    },

    queueRemove(chatId, id) {
      const queues = { ...get().queues, [chatId]: removeQueued(get().queues[chatId] ?? [], id) }
      saveQueues(queues); set({ queues })
    },
    queueMove(chatId, id, dir) {
      const queues = { ...get().queues, [chatId]: moveQueued(get().queues[chatId] ?? [], id, dir) }
      saveQueues(queues); set({ queues })
    },
    queueSendNow(chatId, id) {
      const queues = { ...get().queues, [chatId]: sendNowQueued(get().queues[chatId] ?? [], id) }
      saveQueues(queues); set({ queues, queuePaused: { ...get().queuePaused, [chatId]: false } })
      if (liveOf(get(), chatId).busy) void window.abyss.agent.stop(chatId)
      else void get().processQueue(chatId)
    },
    queueResume(chatId) {
      set({ queuePaused: { ...get().queuePaused, [chatId]: false } })
      void get().processQueue(chatId)
    },

    async selectModel(id) {
      const settings = get().settings
      const provider = id.split('/')[0] ?? ''
      const plan = planModelSync(id, {
        hasKey: Boolean(settings?.providerKeys?.[provider]),
        cloudflareAccountId: settings?.cloudflareAccountId,
      })
      await get().updateSettings({ model: id })
      if (plan.requirement === 'ready-keyless' || plan.requirement === 'ready-key') {
        get().toast('ok', `${id} — ${plan.action}`)
      } else if (plan.requirement === 'needs-download') {
        get().toast('info', `Downloading ${id.slice('ollama/'.length)} via Ollama…`)
        const result = await window.abyss.dx.ollamaPull(id.slice('ollama/'.length)) as { ok: boolean; error?: string }
        get().toast(result.ok ? 'ok' : 'error', result.ok ? `${id} ready (local).` : (result.error ?? 'Ollama pull failed — is Ollama running?'))
        if (result.ok) await get().refreshModels()
      } else {
        get().toast('info', plan.action)
        get().openSettings('connection')
      }
    },

    async sendQuickPrompt() {
      const text = await window.abyss.prompts.quick()
      await get().send({ text, attachments: [], kind: 'quick', label: 'Abyss' })
    },

    async startBuildPlugin() {
      set({ settingsOpen: false })
      const chat = await get().newChat('build-plugin')
      if (!chat) return
      const text = await window.abyss.plugins.autoprompt()
      await window.abyss.agent.send(chat.id, { text, attachments: [], kind: 'autoprompt', label: 'Build Plugin' })
    },

    stop() {
      const chat = get().chat
      if (chat) {
        set({ queuePaused: { ...get().queuePaused, [chat.id]: true } })
        void window.abyss.agent.stop(chat.id)
      }
    },

    approve(requestId, decision) {
      void window.abyss.agent.approve(requestId, decision)
    },

    handleEvent(event) {
      const id = event.chatId
      switch (event.type) {
        case 'busy':
          patchLive(id, () => (event.busy ? { busy: true } : { busy: false, draft: null, approvals: [], verifier: null, running: {} }))
          if (!event.busy) {
            void window.abyss.chats.list().then(chats => set({ chats }))
            const finished = get()
            if (finished.settings?.notifyOnFinish && finished.live[id]?.busy !== undefined) {
              finished.toast('ok', finished.settings.language === 'es' ? 'Wicked Abyss terminó.' : 'Wicked Abyss finished.')
              if (finished.settings.notifySound) {
                try {
                  const ctx = new AudioContext()
                  const osc = ctx.createOscillator()
                  const gain = ctx.createGain()
                  osc.frequency.value = 880
                  gain.gain.setValueAtTime(0.08, ctx.currentTime)
                  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
                  osc.connect(gain).connect(ctx.destination)
                  osc.start()
                  osc.stop(ctx.currentTime + 0.4)
                } catch { /* audio unavailable */ }
              }
            }
            // Read the finished answer aloud when TTS is on and this chat is open.
            const state = get()
            if (state.settings?.ttsEnabled && state.chat?.id === id) {
              const last = [...(state.chat?.messages ?? [])].reverse().find(m => m.role === 'assistant')
              const text = (last?.content ?? [])
                .filter((b): b is Extract<ContentBlock, { type: 'text' }> => b.type === 'text')
                .map(b => b.text)
                .join('\n')
              if (text.trim()) speak(text, state.settings.language)
            }
            void get().processQueue(id)
          }
          break
        case 'message':
          patchChat(id, chat => {
            const messages = chat.messages.slice()
            messages[event.index] = event.message
            return { messages }
          })
          if (event.index === 0) void window.abyss.chats.list().then(chats => set({ chats }))
          break
        case 'stream-start':
          patchLive(id, () => ({ draft: [], draftJson: {} }))
          break
        case 'stream-block':
          patchLive(id, live => {
            const draft = (live.draft ?? []).slice()
            draft[event.index] = event.block
            return { draft }
          })
          break
        case 'stream-delta':
          patchLive(id, live => {
            if (!live.draft) return {}
            const draft = live.draft.slice()
            const block = draft[event.index]
            if (block?.type === 'text') draft[event.index] = { ...block, text: block.text + event.text }
            else if (block?.type === 'thinking') draft[event.index] = { ...block, thinking: block.thinking + event.text }
            else if (block?.type === 'tool_use') {
              const json = (live.draftJson[event.index] ?? '') + event.text
              draft[event.index] = { ...block, input: parsePartialObject(json) }
              return { draft, draftJson: { ...live.draftJson, [event.index]: json } }
            }
            return { draft }
          })
          break
        case 'stream-end':
          patchLive(id, () => ({ draft: null, draftJson: {} }))
          break
        case 'tool-start':
          patchLive(id, live => ({ running: { ...live.running, [event.toolUseId]: true }, output: { ...live.output, [event.toolUseId]: '' } }))
          break
        case 'tool-output':
          patchLive(id, live => ({ output: { ...live.output, [event.toolUseId]: ((live.output[event.toolUseId] ?? '') + event.chunk).slice(-MAX_OUTPUT) } }))
          break
        case 'tool-end':
          patchLive(id, live => ({ running: { ...live.running, [event.toolUseId]: false } }))
          patchChat(id, chat => ({ toolMeta: { ...chat.toolMeta, [event.toolUseId]: event.meta } }))
          break
        case 'approval':
          patchLive(id, live => ({ approvals: [...live.approvals, { requestId: event.requestId, toolUseId: event.toolUseId, name: event.name, input: event.input, reason: event.reason }] }))
          break
        case 'approval-done':
          patchLive(id, live => ({ approvals: live.approvals.filter(a => a.requestId !== event.requestId) }))
          break
        case 'verifier':
          patchLive(id, () => ({ verifier: { name: event.name, steps: event.steps } }))
          break
        case 'notice':
          patchChat(id, chat => ({ notices: [...chat.notices, event.notice] }))
          if (event.notice.type === 'verifier') patchLive(id, () => ({ verifier: null }))
          break
        case 'title':
          set(state => ({ chats: state.chats.map(c => (c.id === id ? { ...c, title: event.title } : c)) }))
          patchChat(id, () => ({ title: event.title }))
          break
      }
    },

    openSettings(tab) {
      set(state => ({ settingsOpen: true, settingsTab: tab ?? state.settingsTab }))
    },

    closeSettings() {
      set({ settingsOpen: false })
    },

    setPalette(open) {
      set({ paletteOpen: open })
    },

    toggleHistory() {
      set(state => {
        const historyOpen = !state.historyOpen
        localStorage.setItem('abyss.history', historyOpen ? '1' : '0')
        return { historyOpen }
      })
    },

    toggleBrowser() {
      set(state => ({ browserOpen: !state.browserOpen }))
    },

    togglePanel(tab) {
      set(state => ({
        panelOpen: tab && state.panelTab !== tab ? true : !state.panelOpen,
        panelTab: tab ?? state.panelTab,
      }))
    },

    setPanelTab(tab) {
      set({ panelTab: tab, panelOpen: true })
    },

    closeBrowser() {
      set({ browserOpen: false })
    },

    setBrowserWidth(width) {
      const clean = Math.round(width)
      localStorage.setItem('abyss.browserWidth', String(clean))
      set({ browserWidth: clean })
    },

    toast(kind, text) {
      const id = ++toastSeq
      set(state => ({ toasts: [...state.toasts.slice(-3), { id, kind, text }] }))
      setTimeout(() => get().dismissToast(id), kind === 'error' ? 6_000 : 3_500)
    },

    dismissToast(id) {
      set(state => ({ toasts: state.toasts.filter(t => t.id !== id) }))
    },

    seedComposer(text) {
      set({ composerSeed: { text, nonce: Date.now() } })
    },
  }
})

export function useLive(chatId: string | undefined): Live {
  return useApp(state => (chatId ? state.live[chatId] ?? EMPTY_LIVE : EMPTY_LIVE))
}
