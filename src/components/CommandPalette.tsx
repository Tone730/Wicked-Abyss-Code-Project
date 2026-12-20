import { useEffect, useMemo, useRef, useState } from 'react'
import type { AccessMode, ThemeId } from '@shared/types'
import { useT } from '../i18n'
import { useApp, type SettingsTab } from '../store'
import { stopSpeaking } from '../voice'
import { Search } from './icons'
import { Dialog, cx } from './ui'

interface PaletteAction {
  id: string
  label: string
  hint?: string
  run(): void
}

export const THEMES: { id: ThemeId; label: string; swatch: string }[] = [
  { id: 'abyss', label: 'Wicked Abyss', swatch: '#7b3ff2' },
  { id: 'crimson', label: 'Crimson', swatch: '#e63b52' },
  { id: 'emerald', label: 'Emerald', swatch: '#0fa968' },
  { id: 'ocean', label: 'Ocean', swatch: '#1f7ae0' },
  { id: 'amber', label: 'Amber', swatch: '#d98a06' },
  { id: 'mono', label: 'Mono', swatch: '#8a8a96' },
  { id: 'cyberpunk', label: 'Cyberpunk', swatch: '#00e5ff' },
]

/** Ctrl+K: jump to chats, settings, models, themes and toggles by typing. */
export function CommandPalette() {
  const t = useT()
  const open = useApp(s => s.paletteOpen)
  const setPalette = useApp(s => s.setPalette)
  const settings = useApp(s => s.settings)
  const models = useApp(s => s.models)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setIndex(0)
      requestAnimationFrame(() => input.current?.focus())
    }
  }, [open])

  const actions = useMemo<PaletteAction[]>(() => {
    const app = useApp.getState()
    const close = () => setPalette(false)
    const list: PaletteAction[] = [
      { id: 'new-chat', label: t('palette.new_chat'), hint: 'Ctrl+N', run: () => { close(); void app.newChat() } },
      { id: 'history', label: t('palette.history'), hint: 'Ctrl+H', run: () => { close(); app.toggleHistory() } },
      { id: 'browser', label: t('palette.browser'), hint: 'Ctrl+B', run: () => { close(); app.toggleBrowser() } },
      { id: 'build-plugin', label: t('palette.build_plugin'), run: () => { close(); void app.startBuildPlugin() } },
      { id: 'panel-terminal', label: t('panel.terminal'), hint: 'Ctrl+`', run: () => { close(); app.togglePanel('terminal') } },
      { id: 'panel-git', label: t('panel.git'), run: () => { close(); app.togglePanel('git') } },
      { id: 'panel-changes', label: t('panel.changes'), run: () => { close(); app.togglePanel('changes') } },
      {
        id: 'tts',
        label: settings?.ttsEnabled ? t('palette.tts_off') : t('palette.tts_on'),
        run: () => {
          close()
          if (settings?.ttsEnabled) stopSpeaking()
          void app.updateSettings({ ttsEnabled: !settings?.ttsEnabled })
        },
      },
    ]
    const tabs: SettingsTab[] = ['connection', 'language', 'plugins', 'skills', 'system', 'logos', 'usage', 'credits']
    for (const tab of tabs) {
      list.push({
        id: `settings-${tab}`,
        label: `${t('palette.settings')}: ${t(`settings.tab.${tab}` as never)}`,
        run: () => { close(); app.openSettings(tab) },
      })
    }
    for (const mode of ['ask', 'auto-edit', 'full'] as AccessMode[]) {
      list.push({
        id: `access-${mode}`,
        label: `${t('access.title')}: ${t(`access.${mode}` as never)}`,
        hint: settings?.access === mode ? '●' : undefined,
        run: () => { close(); void app.updateSettings({ access: mode }) },
      })
    }
    for (const theme of THEMES) {
      list.push({
        id: `theme-${theme.id}`,
        label: `${t('palette.theme')}: ${theme.label}`,
        hint: settings?.theme === theme.id ? '●' : undefined,
        run: () => { close(); void app.updateSettings({ theme: theme.id }) },
      })
    }
    for (const model of models) {
      list.push({
        id: `model-${model.id}`,
        label: `${t('model.title')}: ${model.label}`,
        hint: settings?.model === model.id ? '●' : model.id,
        run: () => { close(); void app.updateSettings({ model: model.id }) },
      })
    }
    return list
  }, [models, settings, setPalette, t])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions.slice(0, 40)
    return actions.filter(a => a.label.toLowerCase().includes(q) || (a.hint ?? '').toLowerCase().includes(q)).slice(0, 40)
  }, [actions, query])

  useEffect(() => setIndex(0), [query])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setIndex(i => Math.min(i + 1, shown.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex(i => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); shown[index]?.run() }
  }

  return (
    <Dialog open={open} onClose={() => setPalette(false)} width={560}>
      <div className="flex max-h-[70vh] w-full flex-col">
        <div className="flex items-center gap-2.5 border-b border-line px-4">
          <Search size={17} className="shrink-0 text-fg-4" />
          <input
            ref={input}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t('palette.placeholder')}
            className="h-12 min-w-0 flex-1 border-0 bg-transparent text-[14.5px] text-fg outline-none placeholder:text-fg-4"
          />
          <kbd className="rounded-md border border-line-2 bg-panel px-1.5 py-0.5 font-mono text-[11px] text-fg-4">Esc</kbd>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {shown.length === 0 ? (
            <p className="m-0 px-3 py-4 text-[13px] text-fg-3">{t('palette.empty')}</p>
          ) : (
            shown.map((action, i) => (
              <button
                key={action.id}
                type="button"
                onMouseEnter={() => setIndex(i)}
                onClick={action.run}
                className={cx(
                  'flex w-full cursor-pointer items-center gap-3 rounded-lg border-0 px-3 py-2 text-left text-[13.5px]',
                  i === index ? 'bg-accent-soft text-fg' : 'bg-transparent text-fg-2',
                )}
              >
                <span className="min-w-0 flex-1 truncate">{action.label}</span>
                {action.hint && <span className="shrink-0 font-mono text-[11px] text-fg-4">{action.hint}</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </Dialog>
  )
}
