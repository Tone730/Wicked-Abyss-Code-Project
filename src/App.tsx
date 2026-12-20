import { AnimatePresence, motion } from 'framer-motion'
import { useEffect } from 'react'
import { BottomPanel } from './components/BottomPanel'
import { BrowserPanel } from './components/BrowserPanel'
import { ChatView } from './components/ChatView'
import { CommandPalette } from './components/CommandPalette'
import { HistoryPanel } from './components/HistoryPanel'
import { Rail } from './components/Rail'
import { SettingsModal } from './components/settings/SettingsModal'
import { Toasts } from './components/Toasts'
import { useLanguage } from './i18n'
import { useLogo } from './logos'
import { useApp } from './store'

function Splash() {
  const { mark } = useLogo()
  return (
    <div className="flex h-full items-center justify-center bg-canvas">
      <img src={mark} alt="" className="pulse-dot h-14 w-14 object-contain" draggable={false} />
    </div>
  )
}

export function App() {
  const ready = useApp(s => s.ready)
  const historyOpen = useApp(s => s.historyOpen)
  const browserOpen = useApp(s => s.browserOpen)
  const panelOpen = useApp(s => s.panelOpen)
  const theme = useApp(s => s.settings?.theme ?? 'abyss')
  const highContrast = useApp(s => s.settings?.highContrast ?? false)
  const dyslexiaFont = useApp(s => s.settings?.dyslexiaFont ?? false)
  const language = useLanguage()
  const init = useApp(s => s.init)

  useEffect(() => { void init() }, [init])
  useEffect(() => { document.documentElement.lang = language }, [language])
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast)
    document.documentElement.classList.toggle('dyslexia-font', dyslexiaFont)
  }, [highContrast, dyslexiaFont])

  // Keyboard shortcuts: Ctrl+K palette, Ctrl+N new chat, Ctrl+H history,
  // Ctrl+B browser panel, Ctrl+, settings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const app = useApp.getState()
      const key = e.key.toLowerCase()
      if (key === 'k') { e.preventDefault(); app.setPalette(!app.paletteOpen) }
      else if (key === 'n') { e.preventDefault(); void app.newChat() }
      else if (key === 'h') { e.preventDefault(); app.toggleHistory() }
      else if (key === 'b') { e.preventDefault(); app.toggleBrowser() }
      else if (key === ',') { e.preventDefault(); app.openSettings() }
      else if (key === '`') { e.preventDefault(); app.togglePanel() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  if (!ready) return <Splash />

  return (
    <div className="flex h-full gap-1.5 bg-canvas p-1.5">
      <Rail />
      <AnimatePresence initial={false}>
        {historyOpen && (
          <motion.div
            key="history"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 264, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="h-full shrink-0 overflow-hidden"
          >
            <HistoryPanel />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <ChatView />
        {panelOpen && <BottomPanel />}
      </div>
      <AnimatePresence initial={false}>
        {browserOpen && <BrowserPanel key="browser" />}
      </AnimatePresence>
      <SettingsModal />
      <CommandPalette />
      <Toasts />
    </div>
  )
}
