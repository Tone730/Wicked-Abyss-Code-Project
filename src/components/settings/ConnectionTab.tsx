import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { useT } from '../../i18n'
import { useLogo } from '../../logos'
import { useApp } from '../../store'
import { CheckCircle, Eye, FolderOpen, Key, Plug } from '../icons'
import { Badge, Button, Spinner, Toggle } from '../ui'
import { PROVIDERS } from '../../../electron/providers'

export function ConnectionTab() {
  const t = useT()
  const { mark } = useLogo()
  const settings = useApp(s => s.settings)
  const setSettingsView = useApp(s => s.setSettingsView)
  const refreshModels = useApp(s => s.refreshModels)
  const toast = useApp(s => s.toast)
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [show, setShow] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!settings) return null
  const connected = settings.connected

  const connect = async () => {
    setChecking(true)
    setError(null)
    const result = await window.abyss.key.set(key)
    setChecking(false)
    if (result.ok && result.settings) {
      setSettingsView(result.settings)
      setKey('')
      setEditing(false)
      void refreshModels()
      toast('ok', t('connection.success'))
    } else {
      setError(result.error ?? 'Error')
    }
  }

  const disconnect = async () => {
    setSettingsView(await window.abyss.key.clear())
    setEditing(false)
  }

  const showForm = editing

  return (
    <div className="flex flex-col gap-4">
      <div className="abyss-border relative overflow-hidden rounded-2xl bg-[linear-gradient(135deg,rgba(123,63,242,0.12),rgba(123,63,242,0.02)_60%)] p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line-2 bg-canvas">
            <img src={mark} alt="" className="h-7 w-7 object-contain" draggable={false} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold text-fg">Wicked Abyss</span>
              {connected ? <Badge tone="ok"><CheckCircle size={12} />{t('connection.status_on')}</Badge> : <Badge tone="warn">{t('connection.status_off')}</Badge>}
            </div>
            <p className="m-0 mt-1 text-[12.5px] text-fg-3">
              {connected && settings.keyHint ? t('connection.key_hint', { hint: settings.keyHint }) : t('connection.api_desc')}
            </p>
          </div>
          {!showForm && (
            connected ? (
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setEditing(true)}>{t('connection.replace')}</Button>
                <Button variant="danger" onClick={() => void disconnect()}>{t('connection.disconnect')}</Button>
              </div>
            ) : (
              <Button variant="primary" onClick={() => setEditing(true)}>
                <Plug size={16} /> {t('connection.connect')}
              </Button>
            )
          )}
        </div>

        <AnimatePresence initial={false}>
          {showForm && (
            <motion.form
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="overflow-hidden"
              onSubmit={e => {
                e.preventDefault()
                if (key.trim() && !checking) void connect()
              }}
            >
              <div className="mt-5 border-t border-line-2 pt-5">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-fg">
                  <Key size={16} className="text-accent-light" /> {t('connection.api_title')}
                </div>
                <p className="m-0 mt-1 text-[12.5px] leading-relaxed text-fg-3">{t('connection.api_desc')}</p>
                <div className="mt-3 flex gap-2">
                  <div className="relative flex-1">
                    <input
                      autoFocus
                      type={show ? 'text' : 'password'}
                      value={key}
                      onChange={e => { setKey(e.target.value); setError(null) }}
                      placeholder={t('connection.placeholder')}
                      spellCheck={false}
                      autoComplete="off"
                      className="h-10 w-full rounded-lg border border-line-2 bg-canvas pl-3 pr-10 font-mono text-[13px] text-fg outline-none transition-colors placeholder:font-sans placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
                    />
                    <button
                      type="button"
                      aria-label={t('connection.show')}
                      onClick={() => setShow(!show)}
                      className="absolute right-1.5 top-1.5 inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-fg-4 hover:text-fg"
                    >
                      <Eye size={16} />
                    </button>
                  </div>
                  <Button variant="primary" type="submit" disabled={!key.trim() || checking} className="h-10">
                    {checking ? <><Spinner size={14} /> {t('connection.checking')}</> : t('connection.save')}
                  </Button>
                  <Button variant="ghost" className="h-10" onClick={() => { setEditing(false); setKey(''); setError(null) }}>{t('common.cancel')}</Button>
                </div>
                {error && <p className="m-0 mt-2.5 text-[12.5px] text-danger">{error}</p>}
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>

      <ProviderKeys />

      <div className="flex items-center gap-4 rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-light">
          <FolderOpen size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[13.5px] font-medium text-fg">{t('connection.workspace')}</p>
          <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('connection.workspace_desc')}</p>
          <p className="m-0 mt-1.5 truncate font-mono text-[12px] text-fg-2">{settings.workspace ?? settings.defaultWorkspace}</p>
        </div>
        <Button variant="secondary" onClick={async () => setSettingsView(await window.abyss.workspace.pick())}>{t('connection.change')}</Button>
      </div>
    </div>
  )
}


function ProviderKeys() {
  const t = useT()
  const settings = useApp(s => s.settings)
  const setSettingsView = useApp(s => s.setSettingsView)
  const toast = useApp(s => s.toast)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!settings) return null

  const save = async (providerId: string) => {
    const value = (drafts[providerId] ?? '').trim()
    if (!value) return
    setBusy(providerId)
    setError(null)
    const result = await window.abyss.key.setProvider(providerId, value)
    setBusy(null)
    if (result.ok && result.settings) {
      setSettingsView(result.settings)
      setDrafts(d => ({ ...d, [providerId]: '' }))
      toast('ok', t('connection.success'))
    } else {
      setError(result.error ?? 'Error')
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
      <p className="m-0 text-[13.5px] font-medium text-fg">{t('connection.providers')}</p>
      <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('connection.providers_desc')}</p>
      <div className="mt-4 flex flex-col gap-2.5">
        {PROVIDERS.map(provider => {
          const hint = settings.providerKeys?.[provider.id]
          return (
            <div key={provider.id} className="flex items-center gap-3">
              <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{provider.label}</span>
              {provider.keyless ? (
                <Badge tone="ok">{t('connection.provider_keyless')}</Badge>
              ) : (
                <>
                  <input
                    type="password"
                    value={drafts[provider.id] ?? ''}
                    onChange={e => setDrafts(d => ({ ...d, [provider.id]: e.target.value }))}
                    placeholder={hint ? t('connection.key_hint', { hint }) : t('connection.placeholder')}
                    spellCheck={false}
                    autoComplete="off"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:font-sans placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
                  />
                  <Button variant="secondary" disabled={!(drafts[provider.id] ?? '').trim() || busy === provider.id}
                    onClick={() => void save(provider.id)}>
                    {busy === provider.id ? t('connection.checking') : t('connection.save')}
                  </Button>
                  {hint && (
                    <Button variant="danger" onClick={async () => setSettingsView(await window.abyss.key.clearProvider(provider.id))}>
                      {t('connection.disconnect')}
                    </Button>
                  )}
                </>
              )}
            </div>
          )
        })}
      </div>
      {error && <p className="m-0 mt-2.5 text-[12.5px] text-danger">{error}</p>}
      <div className="mt-4 flex flex-col gap-2.5">
        <label className="flex items-center gap-3">
          <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{t('connection.custom_url')}</span>
          <input
            defaultValue={settings.customBaseUrl}
            placeholder="http://localhost:9999/v1"
            spellCheck={false}
            onBlur={e => void useApp.getState().updateSettings({ customBaseUrl: e.target.value.trim() })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
          />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{t('connection.fallback')}</span>
          <input
            defaultValue={settings.fallbackModel}
            placeholder="ollama/dolphin3"
            spellCheck={false}
            onBlur={e => void useApp.getState().updateSettings({ fallbackModel: e.target.value.trim() })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
          />
        </label>
        <label className="flex items-center gap-3">
          <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{t('connection.cloudflare_account')}</span>
          <input
            defaultValue={settings.cloudflareAccountId}
            placeholder="0123456789abcdef0123456789abcdef"
            spellCheck={false}
            onBlur={e => void useApp.getState().updateSettings({ cloudflareAccountId: e.target.value.trim() })}
            className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
          />
        </label>
        {([
          ['Azure endpoint', 'azureEndpoint', 'https://my-resource.openai.azure.com'],
          ['Bedrock region', 'bedrockRegion', 'us-east-1'],
          ['Vertex project', 'vertexProject', 'my-gcp-project'],
          ['Vertex location', 'vertexLocation', 'global'],
        ] as const).map(([label, field, placeholder]) => (
          <label key={field} className="flex items-center gap-3">
            <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{label}</span>
            <input
              defaultValue={settings[field]}
              placeholder={placeholder}
              spellCheck={false}
              onBlur={e => void useApp.getState().updateSettings({ [field]: e.target.value.trim() })}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
            />
          </label>
        ))}
      </div>

      <div className="mt-5 border-t border-line-2 pt-4">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[13.5px] font-medium text-fg">{t('connection.image_gen')}</p>
            <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('connection.image_gen_desc')}</p>
          </div>
          <Toggle
            checked={settings.imageGenEnabled}
            label={t('connection.image_gen')}
            onChange={value => void useApp.getState().updateSettings({ imageGenEnabled: value })}
          />
        </div>
        {settings.imageGenEnabled && (
          <div className="mt-3 flex flex-col gap-2.5">
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">AUTOMATIC1111</span>
              <input
                defaultValue={settings.a1111Url}
                placeholder="http://127.0.0.1:7860"
                spellCheck={false}
                onBlur={e => void useApp.getState().updateSettings({ a1111Url: e.target.value.trim() })}
                className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
              />
            </label>
            <label className="flex items-center gap-3">
              <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">ComfyUI</span>
              <input
                defaultValue={settings.comfyUrl}
                placeholder="http://127.0.0.1:8188"
                spellCheck={false}
                onBlur={e => void useApp.getState().updateSettings({ comfyUrl: e.target.value.trim() })}
                className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
              />
            </label>
          </div>
        )}
      </div>

      <div className="mt-5 border-t border-line-2 pt-4">
        <p className="m-0 text-[13.5px] font-medium text-fg">{t('connection.voice')}</p>
        <p className="m-0 mt-0.5 text-[12.5px] text-fg-3">{t('connection.voice_desc')}</p>
        <div className="mt-3 flex flex-col gap-2.5">
          <label className="flex items-center gap-3">
            <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{t('connection.whisper_url')}</span>
            <input
              defaultValue={settings.whisperUrl}
              placeholder="https://api.openai.com/v1"
              spellCheck={false}
              onBlur={e => void useApp.getState().updateSettings({ whisperUrl: e.target.value.trim() })}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
            />
          </label>
          <label className="flex items-center gap-3">
            <span className="w-36 shrink-0 truncate text-[13px] text-fg-2">{t('connection.whisper_model')}</span>
            <input
              defaultValue={settings.whisperModel}
              placeholder="whisper-1"
              spellCheck={false}
              onBlur={e => void useApp.getState().updateSettings({ whisperModel: e.target.value.trim() })}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-[rgba(123,63,242,0.6)]"
            />
          </label>
        </div>
      </div>
    </div>
  )
}
