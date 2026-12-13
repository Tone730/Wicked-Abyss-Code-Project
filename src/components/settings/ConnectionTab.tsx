import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useT } from '../../i18n'
import { useLogo } from '../../logos'
import { useApp } from '../../store'
import { CheckCircle, Eye, FolderOpen, Key, Plug } from '../icons'
import { Badge, Button, Spinner } from '../ui'
import { LOCAL_MODEL_LIBRARY, modelMemoryFit, estimatedInferenceMemoryGb } from '../../../shared/model-library'
import { COMMUNITY_MODEL_CANDIDATES } from '../../../shared/model-discovery'

export function ConnectionTab() {
  const t = useT()
  const { mark } = useLogo()
  const settings = useApp(s => s.settings)
  const setSettingsView = useApp(s => s.setSettingsView)
  const refreshModels = useApp(s => s.refreshModels)
  const toast = useApp(s => s.toast)
  const [editing, setEditing] = useState(false)
  const [key, setKey] = useState('')
  const [compatibleKey, setCompatibleKey] = useState('')
  const [compatibleBaseUrl, setCompatibleBaseUrl] = useState('https://api.openai.com/v1')
  const [compatibleModel, setCompatibleModel] = useState('gpt-4o-mini')
  const [compatibleSaving, setCompatibleSaving] = useState(false)
  const [anthropicKey, setAnthropicKey] = useState('')
  const [anthropicModel, setAnthropicModel] = useState('claude-sonnet-4-5')
  const [anthropicSaving, setAnthropicSaving] = useState(false)
  const [geminiKey, setGeminiKey] = useState('')
  const [geminiModel, setGeminiModel] = useState('gemini-2.5-flash')
  const [geminiSaving, setGeminiSaving] = useState(false)
  const [xaiKey, setXaiKey] = useState('')
  const [xaiModel, setXaiModel] = useState('grok-4.7')
  const [xaiSaving, setXaiSaving] = useState(false)
  const [show, setShow] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [localInfo, setLocalInfo] = useState<Awaited<ReturnType<typeof window.abyss.local.diagnostics>> | null>(null)
  const [localChecking, setLocalChecking] = useState(false)
  const [runtimeBackend, setRuntimeBackend] = useState<'cpu' | 'vulkan' | 'cuda124' | 'cuda135'>('cpu')
  const [hardware, setHardware] = useState<Awaited<ReturnType<typeof window.abyss.pc.info>> | null>(null)
  const [downloadProgress, setDownloadProgress] = useState<Record<string, { receivedBytes: number; totalBytes: number | null; percent: number | null; phase: 'connecting' | 'downloading' | 'verifying' | 'complete' }>>({})

  const checkLocal = async () => {
    setLocalChecking(true)
    try {
      const [diagnostics, pc] = await Promise.all([window.abyss.local.diagnostics(), window.abyss.pc.info()])
      setLocalInfo(diagnostics)
      setHardware(pc)
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setLocalChecking(false)
    }
  }
  useEffect(() => { void checkLocal() }, [])
  useEffect(() => {
    if (settings) {
      setCompatibleBaseUrl(settings.compatibleBaseUrl ?? 'https://api.openai.com/v1')
      setCompatibleModel(settings.compatibleModel ?? 'gpt-4o-mini')
      setAnthropicModel(settings.anthropicModel ?? 'claude-sonnet-4-5')
      setGeminiModel(settings.geminiModel ?? 'gemini-2.5-flash')
      setXaiModel(settings.xaiModel ?? 'grok-4.7')
    }
  }, [settings?.compatibleBaseUrl, settings?.compatibleModel, settings?.anthropicModel, settings?.geminiModel])
  useEffect(() => window.abyss.local.onDownloadProgress(progress => {
    setDownloadProgress(current => ({ ...current, [progress.modelId]: progress }))
  }), [])

  const downloadModel = async (modelId: string) => {
    try {
      const result = await window.abyss.local.download(modelId)
      setLocalInfo(result.diagnostics)
      await refreshModels()
      toast('ok', 'Model downloaded and verified.')
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setDownloadProgress(current => {
        const next = { ...current }
        delete next[modelId]
        return next
      })
    }
  }

  const cancelModelDownload = async (modelId: string) => {
    try {
      await window.abyss.local.cancelDownload(modelId)
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    }
  }

  const installRuntime = async () => {
    try {
      const result = await window.abyss.local.installRuntime(runtimeBackend)
      setLocalInfo(result.diagnostics)
      await refreshModels()
      toast('ok', `Installed llama.cpp ${result.version} (${result.backend.toUpperCase()} runtime).`)
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setDownloadProgress(current => {
        const next = { ...current }
        delete next.__runtime__
        return next
      })
    }
  }

  const runtimeProgress = downloadProgress.__runtime__
  const formatBytes = (bytes: number) => bytes >= 1024 ** 3
    ? `${(bytes / 1024 ** 3).toFixed(2)} GB`
    : `${(bytes / 1024 ** 2).toFixed(1)} MB`

  if (!settings) return null
  const connected = settings.connected

  const connect = async () => {
    setChecking(true)
    setError(null)
    try {
      const result = await window.abyss.key.set(key)
      if (result.ok && result.settings) {
        setSettingsView(result.settings)
        setKey('')
        setEditing(false)
        void refreshModels()
        toast('ok', t('connection.success'))
      } else {
        setError(result.error ?? 'Could not validate the API key.')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setChecking(false)
    }
  }

  const disconnect = async () => {
    try {
      setSettingsView(await window.abyss.key.clear())
      setEditing(false)
      setError(null)
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    }
  }

  const saveCompatibleProvider = async () => {
    setCompatibleSaving(true)
    try {
      const view = await window.abyss.key.setCompatible({ key: compatibleKey, baseUrl: compatibleBaseUrl, model: compatibleModel })
      setSettingsView(view)
      setCompatibleKey('')
      toast('ok', 'OpenAI-compatible provider saved. New chats will use this provider.')
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    } finally {
      setCompatibleSaving(false)
    }
  }
  const clearCompatibleProvider = async () => {
    try {
      setSettingsView(await window.abyss.key.clearCompatible())
      setCompatibleKey('')
      toast('ok', 'OpenAI-compatible provider disconnected.')
    } catch (cause) {
      toast('error', cause instanceof Error ? cause.message : String(cause))
    }
  }
  const saveAnthropicProvider = async () => {
    setAnthropicSaving(true)
    try {
      setSettingsView(await window.abyss.key.setAnthropic({ key: anthropicKey, model: anthropicModel }))
      setAnthropicKey('')
      toast('ok', 'Anthropic connected. New chats will use Claude.')
    } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) }
    finally { setAnthropicSaving(false) }
  }
  const clearAnthropicProvider = async () => {
    try { setSettingsView(await window.abyss.key.clearAnthropic()); setAnthropicKey(''); toast('ok', 'Anthropic disconnected.') }
    catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) }
  }

  const saveGeminiProvider = async () => { setGeminiSaving(true); try { setSettingsView(await window.abyss.key.setGemini({ key: geminiKey, model: geminiModel })); setGeminiKey(''); toast('ok', 'Gemini connected. New chats will use Gemini.') } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } finally { setGeminiSaving(false) } }
  const clearGeminiProvider = async () => { try { setSettingsView(await window.abyss.key.clearGemini()); setGeminiKey(''); toast('ok', 'Gemini disconnected.') } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } }
  const saveXaiProvider = async () => { setXaiSaving(true); try { setSettingsView(await window.abyss.key.setXai({ key: xaiKey, model: xaiModel })); setXaiKey(''); toast('ok', 'Grok connected. New chats will use xAI.') } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } finally { setXaiSaving(false) } }
  const clearXaiProvider = async () => { try { setSettingsView(await window.abyss.key.clearXai()); setXaiKey(''); toast('ok', 'xAI disconnected.') } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } }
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
              <span className="text-[15px] font-semibold text-fg">Wicked AI</span>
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

      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[13.5px] font-medium text-fg">Local model diagnostics</p>
            <p className="m-0 mt-1 text-[12px] text-fg-3">Checks the local runtime and model folder. Choose a CPU, Vulkan, or NVIDIA CUDA build if setup is needed.</p>
          </div>
          {localInfo && (
            <div className="flex flex-wrap items-center gap-2">
              {!downloadProgress.__runtime__ && (
                <select aria-label="llama.cpp runtime type" value={runtimeBackend} onChange={event => setRuntimeBackend(event.target.value as typeof runtimeBackend)} className="h-9 rounded-lg border border-line-2 bg-canvas px-2 text-[12px] text-fg">
                  <option value="cpu">CPU · works without GPU</option>
                  <option value="vulkan">Vulkan · NVIDIA / AMD / Intel</option>
                  <option value="cuda124">CUDA 12.4 · NVIDIA</option>
                  <option value="cuda135">CUDA 13.5 · NVIDIA</option>
                </select>
              )}
              {downloadProgress.__runtime__
                ? <Button variant="danger" onClick={() => void cancelModelDownload('__runtime__')}>Cancel setup</Button>
                 : <Button variant="primary" onClick={() => void installRuntime()}>{localInfo.serverAvailable ? 'Switch to' : 'Install'} {runtimeBackend === 'cpu' ? 'CPU' : runtimeBackend === 'vulkan' ? 'Vulkan' : runtimeBackend === 'cuda124' ? 'CUDA 12.4' : 'CUDA 13.5'} runtime</Button>}
            </div>
          )}
          <Button variant="secondary" disabled={localChecking} onClick={() => void checkLocal()}>
            {localChecking ? <><Spinner size={13} /> Checking</> : 'Refresh'}
          </Button>
        </div>
        {localInfo?.serverAvailable && (
          <p className="m-0 mt-2 text-[11px] text-fg-3">
            Installed runtime: <span className="font-medium text-fg-2">{localInfo.runtimeBackend === 'vulkan' ? 'Vulkan' : localInfo.runtimeBackend === 'cuda124' ? 'NVIDIA CUDA 12.4' : localInfo.runtimeBackend === 'cuda135' ? 'NVIDIA CUDA 13.5' : localInfo.runtimeBackend === 'cpu' ? 'CPU' : 'Existing runtime (backend unknown)'}</span>{localInfo.runtimeVersion ? <span className="text-fg-4"> · llama.cpp {localInfo.runtimeVersion}</span> : null}
          </p>
        )}
        {runtimeProgress && (
          <div className="mt-3">
            <div className="flex items-center justify-between gap-2 text-[11px] text-fg-3">
              <span>{runtimeProgress.phase === 'connecting' ? 'Checking official llama.cpp release…' : runtimeProgress.phase === 'verifying' ? 'Installing runtime…' : `Downloading Windows ${runtimeBackend === 'cpu' ? 'CPU' : runtimeBackend === 'vulkan' ? 'Vulkan' : runtimeBackend === 'cuda124' ? 'CUDA 12.4' : 'CUDA 13.5'} runtime…`}</span>
              <span className="tabular-nums">{runtimeProgress.percent === null ? formatBytes(runtimeProgress.receivedBytes) : `${runtimeProgress.percent}% · ${formatBytes(runtimeProgress.receivedBytes)}`}{runtimeProgress.totalBytes ? ` / ${formatBytes(runtimeProgress.totalBytes!)}` : ''}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
              <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${runtimeProgress.percent ?? 3}%` }} />
            </div>
          </div>
        )}
        {hardware && (
          <div className="mt-4 rounded-xl border border-line p-3">
            <p className="m-0 text-[12px] font-medium text-fg">Detected hardware</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div><p className="m-0 text-[10.5px] text-fg-4">System memory</p><p className="m-0 mt-0.5 text-[12px] text-fg">{hardware.ramGb} GB RAM</p></div>
              <div><p className="m-0 text-[10.5px] text-fg-4">Processor</p><p className="m-0 mt-0.5 text-[12px] text-fg">{hardware.cpu}</p></div>
              <div><p className="m-0 text-[10.5px] text-fg-4">Graphics</p><p className="m-0 mt-0.5 text-[12px] text-fg">{hardware.gpu ? `${hardware.gpu}${hardware.vramGb ? ` · ${hardware.vramGb} GB VRAM` : ''}` : 'No graphics adapter detected'}</p></div>
            </div>
            <p className="m-0 mt-2 text-[10.5px] text-fg-4">Model memory guidance is approximate; actual performance depends on available RAM, VRAM, context size, and other running apps.</p>
          </div>
        )}
        {localInfo && (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line p-3">
              <p className="m-0 text-[12px] text-fg-3">llama-server</p>
              <p className={`m-0 mt-1 text-[13px] font-medium ${localInfo.serverAvailable ? 'text-success' : 'text-danger'}`}>
                {localInfo.serverAvailable ? 'Found' : 'Not found'}
              </p>
              <p className="m-0 mt-1 break-all font-mono text-[10.5px] text-fg-4">{localInfo.serverPath}</p>
            </div>
            <div className="rounded-xl border border-line p-3">
              <p className="m-0 text-[12px] text-fg-3">GGUF model files</p>
              <p className="m-0 mt-1 text-[13px] font-medium text-fg">{localInfo.modelCount} found</p>
              <p className="m-0 mt-1 text-[10.5px] text-fg-4">{localInfo.modelsDirectoryAvailable ? 'Model folder available' : 'Model folder not found'}</p>
              <p className="m-0 mt-1 text-[10.5px] text-fg-4">{localInfo.modelStorageFreeBytes === null ? 'Free model storage: unavailable' : `Free storage on model volume: ${formatBytes(localInfo.modelStorageFreeBytes)}`}</p>
              {localInfo.models.length > 0 && <p className="m-0 mt-2 break-words font-mono text-[10.5px] text-fg-3">{localInfo.models.join(', ')}</p>}
              {localInfo.emptyModels.length > 0 && <p className="m-0 mt-2 text-[11px] text-danger">Empty or unreadable files: {localInfo.emptyModels.join(', ')}</p>}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0"><p className="m-0 text-[13.5px] font-semibold text-fg">xAI Grok · API</p><p className="m-0 mt-1 text-[12px] text-fg-3">Grok models through xAI’s Responses API with function calling and optional provider-hosted search.</p></div>
          {settings.providerMode === "xai" && settings.connected ? <Badge tone="ok">Active · {settings.keyHint ? "••••" + settings.keyHint : "Connected"}</Badge> : <Badge tone="neutral">Not active</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-fg-3">Grok model identifier<input value={xaiModel} onChange={e => setXaiModel(e.target.value)} placeholder="grok-4.7" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 text-[12px] text-fg outline-none focus:border-accent" /></label>
          <label className="text-[11px] text-fg-3">xAI API key<input type="password" value={xaiKey} onChange={e => setXaiKey(e.target.value)} placeholder="xai-..." autoComplete="off" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12px] text-fg outline-none focus:border-accent" /></label>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex items-start gap-2 rounded-lg border border-line p-3 text-[11px] text-fg-3">
            <input type="checkbox" checked={settings.xaiWebSearch === true} onChange={async e => { try { setSettingsView(await window.abyss.settings.update({ xaiWebSearch: e.target.checked })) } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } }} className="mt-0.5 accent-[var(--accent)]" />
            <span><strong className="text-fg">Enable xAI Web Search</strong><br />Allow Grok to search the web. May incur xAI usage charges.</span>
          </label>
          <label className="flex items-start gap-2 rounded-lg border border-line p-3 text-[11px] text-fg-3">
            <input type="checkbox" checked={settings.xaiXSearch === true} onChange={async e => { try { setSettingsView(await window.abyss.settings.update({ xaiXSearch: e.target.checked })) } catch (cause) { toast('error', cause instanceof Error ? cause.message : String(cause)) } }} className="mt-0.5 accent-[var(--accent)]" />
            <span><strong className="text-fg">Enable X Search</strong><br />Allow Grok to search public X posts. May incur xAI usage charges.</span>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="primary" disabled={!xaiKey.trim() || !xaiModel.trim() || xaiSaving} onClick={() => void saveXaiProvider()}>{xaiSaving ? <><Spinner size={13} /> Saving</> : "Save and use Grok"}</Button>{settings.providerMode === "xai" && settings.connected && <Button variant="danger" onClick={() => void clearXaiProvider()}>Disconnect xAI</Button>}</div>
        <p className="m-0 mt-2 text-[10.5px] text-fg-4">Uses xAI API access at api.x.ai. Usage and billing are managed by xAI; the key is encrypted locally. Both search options are off by default and only run when enabled here.</p>
      </div>
      <div className="min-w-0"><p className="m-0 text-[13.5px] font-semibold text-fg">Google Gemini · Native API</p><p className="m-0 mt-1 text-[12px] text-fg-3">Direct Gemini streaming API with image input and function calling.</p></div>
          {settings.providerMode === "gemini" && settings.connected ? <Badge tone="ok">Active · {settings.keyHint ? "••••" + settings.keyHint : "Connected"}</Badge> : <Badge tone="neutral">Not active</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-fg-3">Gemini model identifier<input value={geminiModel} onChange={e => setGeminiModel(e.target.value)} placeholder="gemini-2.5-flash" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 text-[12px] text-fg outline-none focus:border-accent" /></label>
          <label className="text-[11px] text-fg-3">Google AI API key<input type="password" value={geminiKey} onChange={e => setGeminiKey(e.target.value)} placeholder="AIza..." autoComplete="off" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12px] text-fg outline-none focus:border-accent" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="primary" disabled={!geminiKey.trim() || !geminiModel.trim() || geminiSaving} onClick={() => void saveGeminiProvider()}>{geminiSaving ? <><Spinner size={13} /> Saving</> : "Save and use Gemini"}</Button>{settings.providerMode === "gemini" && settings.connected && <Button variant="danger" onClick={() => void clearGeminiProvider()}>Disconnect Gemini</Button>}</div>
        <p className="m-0 mt-2 text-[10.5px] text-fg-4">The API key is encrypted with your operating system account. Google AI API access and billing are managed by Google.</p>
      </div>
      <div className="min-w-0"><p className="m-0 text-[13.5px] font-semibold text-fg">Anthropic Claude · Native API</p><p className="m-0 mt-1 text-[12px] text-fg-3">Direct Claude Messages API connection with streaming and native tool calls.</p></div>
          {settings.providerMode === 'anthropic' && settings.connected ? <Badge tone="ok">Active · {settings.keyHint ? '••••' + settings.keyHint : 'Connected'}</Badge> : <Badge tone="neutral">Not active</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-fg-3">Claude model identifier<input value={anthropicModel} onChange={e => setAnthropicModel(e.target.value)} placeholder="claude-sonnet-4-5" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 text-[12px] text-fg outline-none focus:border-accent" /></label>
          <label className="text-[11px] text-fg-3">Anthropic API key<input type="password" value={anthropicKey} onChange={e => setAnthropicKey(e.target.value)} placeholder="sk-ant-..." autoComplete="off" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12px] text-fg outline-none focus:border-accent" /></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button variant="primary" disabled={!anthropicKey.trim() || !anthropicModel.trim() || anthropicSaving} onClick={() => void saveAnthropicProvider()}>{anthropicSaving ? <><Spinner size={13} /> Saving</> : 'Save and use Claude'}</Button>{settings.providerMode === 'anthropic' && settings.connected && <Button variant="danger" onClick={() => void clearAnthropicProvider()}>Disconnect Anthropic</Button>}</div>
        <p className="m-0 mt-2 text-[10.5px] text-fg-4">The API key is encrypted with your operating system account. Claude API billing and access are managed by Anthropic. Model capabilities may vary.</p>
      </div>
            <p className="m-0 text-[13.5px] font-semibold text-fg">OpenAI-compatible providers</p>
            <p className="m-0 mt-1 text-[12px] text-fg-3">Connect compatible services and self-hosted endpoints. Remote URLs must use HTTPS; localhost may use HTTP.</p>
          </div>
          {settings.providerMode === "openai-compatible" && settings.connected ? <Badge tone="ok">Active · {settings.keyHint ? "••••" + settings.keyHint : "Connected"}</Badge> : <Badge tone="neutral">Not active</Badge>}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[11px] text-fg-3">Base URL
            <input value={compatibleBaseUrl} onChange={e => setCompatibleBaseUrl(e.target.value)} placeholder="https://api.openai.com/v1" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 text-[12px] text-fg outline-none focus:border-accent" />
          </label>
          <label className="text-[11px] text-fg-3">Model identifier
            <input value={compatibleModel} onChange={e => setCompatibleModel(e.target.value)} placeholder="gpt-4o-mini" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 text-[12px] text-fg outline-none focus:border-accent" />
          </label>
          <label className="text-[11px] text-fg-3 sm:col-span-2">API key
            <input type="password" value={compatibleKey} onChange={e => setCompatibleKey(e.target.value)} placeholder="Paste provider API key" autoComplete="off" spellCheck={false} className="mt-1 h-10 w-full rounded-lg border border-line-2 bg-canvas px-3 font-mono text-[12px] text-fg outline-none focus:border-accent" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" disabled={!compatibleKey.trim() || !compatibleBaseUrl.trim() || !compatibleModel.trim() || compatibleSaving} onClick={() => void saveCompatibleProvider()}>{compatibleSaving ? <><Spinner size={13} /> Saving</> : "Save and use provider"}</Button>
          {settings.providerMode === "openai-compatible" && settings.connected && <Button variant="danger" onClick={() => void clearCompatibleProvider()}>Disconnect compatible provider</Button>}
        </div>
        <p className="m-0 mt-2 text-[10.5px] text-fg-4">Credentials are encrypted with your operating system account and never sent to the renderer after saving. This adapter supports the Chat Completions-compatible API shape; provider-specific features may differ.</p>
      </div>
      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="m-0 text-[13.5px] font-medium text-fg">Keyless model library</p>
            <p className="m-0 mt-1 text-[12px] leading-relaxed text-fg-3">These open-weight GGUF models run locally through llama.cpp. No API key or cloud account is needed. Model files are downloaded separately and are not bundled with Wicked AI.</p>
          </div>
          <Badge tone="ok">No API key</Badge>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3">
          {LOCAL_MODEL_LIBRARY.map(model => {
            const installed = Boolean(localInfo?.models.includes(model.id))
            const selected = settings.model === model.id
            const runtimeReady = Boolean(localInfo?.serverAvailable)
            const progress = downloadProgress[model.id]
            const memoryFit = hardware ? modelMemoryFit(model, hardware.ramGb, hardware.vramGb) : null
            return (
              <div key={model.id} className="rounded-xl border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="m-0 text-[13px] font-semibold text-fg">{model.name}</p>
                  <Badge tone={model.style === 'Abliterated' ? 'warn' : 'accent'}>{model.style}</Badge>
                  {installed && <Badge tone="ok">Installed</Badge>}
                  {selected && <Badge tone="ok">Selected</Badge>}
                </div>
                <p className="m-0 mt-1 text-[11.5px] text-fg-3">{model.parameters} parameters · {model.quantization} · about {model.approximateDownloadGb} GB download · {model.license}</p>
                <p className="m-0 mt-1 text-[12px] text-fg-3">{model.description} Plan for roughly {model.minimumMemoryGb} GB or more of available memory.</p>
                {memoryFit && <p className={`m-0 mt-1 text-[11px] ${memoryFit === 'comfortable' ? 'text-success' : 'text-danger'}`}>{memoryFit === 'comfortable' ? 'Estimated memory fit' : 'May exceed available memory'} · about {estimatedInferenceMemoryGb(hardware!.ramGb, hardware!.vramGb)} GB usable for inference after system reserves</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => void window.abyss.app.openExternal(model.repository)}>Model files & license</Button>
                  {installed ? (
                    !selected && (runtimeReady
                      ? <Button variant="primary" onClick={async () => {
                          try {
                            setSettingsView(await window.abyss.settings.update({ model: model.id }))
                            await refreshModels()
                            toast('ok', 'Local model selected.')
                          } catch (cause) {
                            toast('error', cause instanceof Error ? cause.message : String(cause))
                          }
                        }}>Use this model</Button>
                      : <span className="self-center text-[11px] text-fg-4">Install llama.cpp to use this model</span>)
                  ) : downloadProgress[model.id] ? (
                    <Button variant="danger" onClick={() => void cancelModelDownload(model.id)}>Cancel download</Button>
                  ) : (
                    <Button variant="primary" onClick={() => void downloadModel(model.id)}>Download model</Button>
                  )}
                </div>
                {progress && (
                  <div className="mt-3">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-fg-3">
                      <span>{progress.phase === 'connecting' ? 'Connecting to model host…' : progress.phase === 'verifying' ? 'Verifying GGUF file…' : 'Downloading model…'}</span>
                      <span className="tabular-nums">{progress.percent === null ? formatBytes(progress.receivedBytes) : `${progress.percent}% · ${formatBytes(progress.receivedBytes)}`}{progress.totalBytes ? ` / ${formatBytes(progress.totalBytes!)}` : ''}</span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                      <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${progress.percent ?? 3}%` }} />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <p className="m-0 mt-3 text-[11px] leading-relaxed text-fg-4">Downloads now install directly into the local models folder, show transfer progress, and verify the GGUF header before making the file available. Cancelled or failed downloads are removed automatically. Read each model card and license before use.</p>
      </div>

      <div className="rounded-2xl border border-line bg-[rgba(255,255,255,0.015)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-[13.5px] font-semibold text-fg">Community model discovery</p>
            <p className="m-0 mt-1 text-[12px] leading-relaxed text-fg-3">Newer abliterated and uncensored community variants. These are discovery leads, not verified one-click downloads. Check the model card, license, exact GGUF file, and runtime support before downloading.</p>
          </div>
          <Badge tone="warn">Discovery only</Badge>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3">
          {COMMUNITY_MODEL_CANDIDATES.map(candidate => (
            <div key={candidate.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <p className="m-0 text-[13px] font-semibold text-fg">{candidate.name}</p>
                <Badge tone={candidate.style === 'Abliterated' ? 'warn' : 'accent'}>{candidate.style}</Badge>
                <Badge tone="neutral">{candidate.parameters}</Badge>
              </div>
              <p className="m-0 mt-1 text-[11.5px] text-fg-3">Base family: {candidate.baseFamily}</p>
              <p className="m-0 mt-1 text-[12px] text-fg-3">{candidate.notes}</p>
              <p className="m-0 mt-1 text-[11px] text-fg-3">License: {candidate.licenseHint}</p>
              <p className="m-0 mt-1 text-[11px] text-fg-3">Runtime: {candidate.runtimeNotes}</p>
              <p className="m-0 mt-1 text-[10.5px] text-fg-4">Source reviewed {candidate.sourceCheckedAt} · discovery only; no compatibility or performance claim.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => void window.abyss.app.openExternal(candidate.repository)}>Open Hugging Face model</Button>
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => void window.abyss.app.openExternal('https://huggingface.co/models?other=abliterated&sort=downloads')}>Browse Hugging Face abliterated models</Button>
          <Button variant="ghost" onClick={() => void window.abyss.app.openExternal('https://www.abliteratedmodels.org/')}>Browse community index</Button>
        </div>
      </div>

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
