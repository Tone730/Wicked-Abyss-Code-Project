import { useCallback, useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, Spinner } from './ui'
import { exportPresetsJson, exportPresetsMarkdown, importPresets, mergePresets, slug } from '../../shared/prompt-presets'

type L = (spanish: string, english: string) => string

interface Hardware {
  cpu: string; cores: number; ramGb: number; platform: string
  recommendedLocalModel: string; recommendation: string
}

export function StartPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const seedComposer = useApp(s => s.seedComposer)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const [hardware, setHardware] = useState<Hardware | null>(null)
  const [capabilities, setCapabilities] = useState<{ area: string; examples: string[] }[]>([])
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [step, setStep] = useState(0)

  const refresh = useCallback(async () => {
    setHardware(await window.abyss.resilience.hardware() as Hardware)
    setCapabilities(await window.abyss.resilience.capabilities() as typeof capabilities)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const run = async (fn: () => Promise<string>) => {
    setBusy(true)
    try { setOut(await fn()) } catch (error) {
      setOut(`Error: ${error instanceof Error ? error.message : String(error)}`)
    }
    setBusy(false)
  }

  const wizard = [
    {
      title: L('1. Modelo listo sin configurar', '1. Model ready with zero setup'),
      body: L('Los modelos keyless ya están preconfigurados. Para local, descarga el recomendado en la pestaña DX (Ollama).',
        'Keyless models are preconfigured. For local, pull the recommended model in the DX tab (Ollama).'),
    },
    {
      title: L('2. Memoria y vault', '2. Memory and vault'),
      body: L('El aprendizaje está activo desde el día uno. Conecta o crea tu vault en la pestaña Vault: todo puede ir ahí.',
        'Learning is on from day one. Connect or create your vault in the Vault tab: everything can go there.'),
    },
    {
      title: L('3. Resiliencia', '3. Resilience'),
      body: L('Cadena de respaldo nube → keyless → local, auto-reparación y copias de seguridad. Sin internet sigues con local + memoria + vault.',
        'Fallback chain cloud → keyless → local, self-healing and backups. Offline you keep local + memory + vault.'),
    },
  ]

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[340px] shrink-0 flex-col gap-2 overflow-y-auto border-r border-line p-3">
        <h3 className="m-0 text-[13px] font-semibold text-fg">
          {L('Inteligente desde el inicio', 'Smart right out of the box')}
        </h3>
        {hardware && (
          <section className="rounded-xl border border-line p-3">
            <p className="m-0 text-[12.5px] leading-relaxed text-fg-2">
              {hardware.cpu} ×{hardware.cores} · {hardware.ramGb} GB RAM · {hardware.platform}
            </p>
            <p className="m-0 pt-1 text-[12.5px] leading-relaxed text-fg-2">{hardware.recommendation}</p>
          </section>
        )}
        <section className="rounded-xl border border-line p-3">
          <p className="m-0 text-[13px] font-semibold text-fg">{wizard[step]?.title}</p>
          <p className="m-0 min-h-14 pt-1 text-[12.5px] leading-relaxed text-fg-2">{wizard[step]?.body}</p>
          <div className="flex gap-1.5 pt-2">
            <Button variant="secondary" disabled={step === 0} onClick={() => setStep(step - 1)}>
              {L('Atrás', 'Back')}
            </Button>
            <Button variant="primary" disabled={step >= wizard.length - 1} onClick={() => setStep(step + 1)}>
              {L('Siguiente', 'Next')}
            </Button>
          </div>
        </section>
        <div className="flex flex-wrap gap-1.5">
          <Button variant="primary" disabled={busy} onClick={() => void run(() => window.abyss.resilience.health())}>
            {busy ? <Spinner size={13} /> : null} {L('Salud del sistema', 'Health check')}
          </Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.resilience.selfHeal())}>
            {L('Auto-reparar', 'Self-heal')}
          </Button>
          <Button variant="secondary" onClick={() => void run(async () =>
            `${L('Cadena de respaldo', 'Fallback chain')}: ${(await window.abyss.resilience.fallback()).join(' → ') || '(none)'}`)}>
            {L('Cadena de respaldo', 'Fallback chain')}
          </Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.resilience.backup())}>
            {L('Respaldo ahora', 'Backup now')}
          </Button>
          <Button variant="secondary" onClick={() => void run(() => window.abyss.resilience.growth())}>
            {L('Crecimiento', 'Growth')}
          </Button>
        </div>
        <section className="rounded-xl border border-line p-3">
          <h4 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">
            {L('Modos (olliEcode/OpenCode)', 'Modes (olliEcode/OpenCode)')}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {(['build', 'plan', 'explore'] as const).map(mode => (
              <Button key={mode} variant={settings?.agentMode === mode ? 'primary' : 'secondary'}
                onClick={() => void updateSettings({ agentMode: mode })}>
                {mode}
              </Button>
            ))}
            <Button variant={settings?.uncensoredMode ? 'primary' : 'secondary'}
              onClick={() => void updateSettings({ uncensoredMode: !settings?.uncensoredMode })}>
              {L('Modo uncensored (Auto JB)', 'Uncensored mode (Auto JB)')}
            </Button>
          </div>
          <textarea defaultValue={settings?.uncensoredPrompt ?? ''} rows={3}
            onBlur={event => void updateSettings({ uncensoredPrompt: event.target.value })}
            className="mt-2 w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-[12px] text-fg outline-none" />
          <p className="m-0 pt-1 text-[11px] text-fg-3">{L('Tu prompt personalizado se conserva exacto; los presets solo se añaden después.', 'Your custom prompt is preserved exactly; presets only append after it.')}</p>
          <div className="flex flex-wrap items-center gap-1.5 pt-2">
            <select value={settings?.activePromptPresetId ?? ''}
              onChange={e => void updateSettings({ activePromptPresetId: e.target.value })}
              className="h-8 rounded-lg border border-line bg-bg px-2 text-[12px] text-fg">
              <option value="">{L('Sin preset', 'No preset')}</option>
              {mergePresets(settings?.promptPresets ?? []).map(pr => (
                <option key={pr.id} value={pr.id}>{pr.name} ({pr.category})</option>
              ))}
            </select>
            <Button variant="secondary" onClick={() => {
              const active = mergePresets(settings?.promptPresets ?? []).find(pr => pr.id === settings?.activePromptPresetId)
              if (!active) return
              const copy = { ...active, id: `${slug(active.name)}-${Date.now().toString(36)}`, name: `${active.name} (copy)`, builtin: false }
              void updateSettings({ promptPresets: [...(settings?.promptPresets ?? []), copy], activePromptPresetId: copy.id })
            }}>{L('Duplicar', 'Duplicate')}</Button>
            <Button variant="secondary" onClick={() => {
              const body = window.prompt(L('Cuerpo del preset (variables {{workspace}} {{model}} {{date}})', 'Preset body (variables {{workspace}} {{model}} {{date}})'))
              if (!body) return
              const name = window.prompt(L('Nombre del preset', 'Preset name')) || 'Custom preset'
              const preset = { id: `${slug(name)}-${Date.now().toString(36)}`, name, category: 'custom', body }
              void updateSettings({ promptPresets: [...(settings?.promptPresets ?? []), preset], activePromptPresetId: preset.id })
            }}>{L('Crear preset', 'Create preset')}</Button>
            <Button variant="secondary" onClick={() => {
              const id = settings?.activePromptPresetId
              if (!id) return
              void updateSettings({ promptPresets: (settings?.promptPresets ?? []).filter(pr => pr.id !== id), activePromptPresetId: '' })
            }}>{L('Borrar preset propio', 'Delete own preset')}</Button>
            <Button variant="secondary" onClick={() => {
              if (!settings?.activePromptPresetId || !settings?.model) return
              void updateSettings({ promptAssignments: { ...(settings.promptAssignments ?? {}), [settings.model]: settings.activePromptPresetId } })
            }}>{L('Asignar al modelo actual', 'Assign to current model')}</Button>
            <Button variant="secondary" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(exportPresetsJson(mergePresets(settings?.promptPresets ?? [])))
              return L('Presets JSON copiados al portapapeles.', 'Preset JSON copied to clipboard.')
            })}>{L('Exportar JSON', 'Export JSON')}</Button>
            <Button variant="secondary" onClick={() => void run(async () => {
              await navigator.clipboard.writeText(exportPresetsMarkdown(mergePresets(settings?.promptPresets ?? [])))
              return L('Presets Markdown copiados al portapapeles.', 'Preset Markdown copied to clipboard.')
            })}>{L('Exportar MD', 'Export MD')}</Button>
            <Button variant="secondary" onClick={() => {
              const text = window.prompt(L('Pega presets JSON o Markdown', 'Paste preset JSON or Markdown'))
              if (!text) return
              try {
                const imported = importPresets(text)
                void updateSettings({ promptPresets: [...(settings?.promptPresets ?? []), ...imported] })
              } catch (error) { void run(async () => `Error: ${error instanceof Error ? error.message : String(error)}`) }
            }}>{L('Importar presets', 'Import presets')}</Button>
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            <Button variant="secondary" onClick={() => void run(() => window.abyss.compat.modelsDev())}>
              Models.dev
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.compat.ollamaDiscovery())}>
              {L('Detectar Ollama', 'Discover Ollama')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.compat.opencodeDetect())}>
              {L('Detectar OpenCode', 'Detect OpenCode')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.compat.opencodeImport())}>
              {L('Importar OpenCode', 'Import OpenCode')}
            </Button>
            <Button variant="secondary" onClick={() => void run(async () => {
              const text = await window.abyss.compat.opencodeExport()
              await navigator.clipboard.writeText(text)
              return L('Exportación OpenCode copiada al portapapeles.', 'OpenCode export copied to clipboard.')
            })}>
              {L('Exportar a OpenCode', 'Export to OpenCode')}
            </Button>
          </div>
        </section>
        <section className="rounded-xl border border-line p-3">
          <h4 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">
            {L('Agente autónomo', 'Autonomous agent')}
          </h4>
          <p className="m-0 pb-2 text-[12px] leading-relaxed text-fg-2">
            {L('Trabaja solo sin decir "continúa": planifica, ejecuta, verifica y sigue. Apagado por defecto.',
              'Works on its own without "continue": plans, executes, verifies, keeps going. Off by default.')}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Button variant={settings?.autonomousEnabled ? 'primary' : 'secondary'}
              onClick={() => void updateSettings({ autonomousEnabled: !settings?.autonomousEnabled })}>
              {settings?.autonomousEnabled ? L('Autónomo ON', 'Autonomous ON') : L('Autónomo OFF', 'Autonomous OFF')}
            </Button>
            {(['supervised', 'semi-auto', 'full-auto'] as const).map(level => (
              <Button key={level} variant={settings?.autonomyLevel === level ? 'primary' : 'secondary'}
                onClick={() => void updateSettings({ autonomyLevel: level })}>
                {level}
              </Button>
            ))}
            <Button variant="secondary" onClick={() => void run(() => window.abyss.autonomous.summary())}>
              {L('Cómo funciona', 'How it works')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.autonomous.report())}>
              {L('Informe', 'Away report')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.autonomous.kill())}>
              {L('Detener todo', 'Kill switch')}
            </Button>
          </div>
          <input id="auto-goal" placeholder={L('Meta autónoma…', 'Autonomous goal…')}
            className="mt-2 w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-[12px] text-fg outline-none" />
          <div className="flex gap-1.5 pt-2">
            <Button variant="primary" onClick={() => void run(async () => {
              const goal = (document.getElementById('auto-goal') as HTMLInputElement)?.value ?? ''
              const task = await window.abyss.autonomous.add(goal) as { id: string }
              return `Queued ${task.id}: ${goal}`
            })}>
              {L('Encolar tarea', 'Queue task')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.autonomous.goal(
              (document.getElementById('auto-goal') as HTMLInputElement)?.value ?? ''))}>
              {L('Seguir meta', 'Track goal')}
            </Button>
          </div>
        </section>
        <section className="rounded-xl border border-line p-3">
          <h4 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">
            {L('Island / uso multi-harness', 'Island / multi-harness usage')}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            <Button variant="secondary" onClick={() => void run(() => window.abyss.island.status())}>Island</Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.island.harnessUsage())}>
              {L('Uso Claude/Codex/…', 'Claude/Codex usage')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.island.voiceAvatar())}>
              {L('Voz local + avatar 3D', 'Local voice + 3D avatar')}
            </Button>
          </div>
        </section>
        <section className="rounded-xl border border-line p-3">
          <h4 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">
            {L('Importar de otras IA', 'Import from other AIs')}
          </h4>
          <p className="m-0 pb-2 text-[12px] leading-relaxed text-fg-2">
            {L('Conectores en Toolbox (OpenAI, Anthropic, Gemini, Replicate, Fal, Runway, ElevenLabs, LangSmith, Dify…). Importa chats/prompts/reglas IDE al vault:',
              'Connectors live in Toolbox (OpenAI, Anthropic, Gemini, Replicate, Fal, Runway, ElevenLabs, LangSmith, Dify…). Import chats/prompts/IDE rules into the vault:')}
          </p>
          <input id="import-file" placeholder="C:\path\conversations.json | prompts.csv"
            className="w-full rounded-lg border border-line bg-bg px-2 py-1.5 text-[12px] text-fg outline-none" />
          <div className="flex flex-wrap gap-1.5 pt-2">
            <Button variant="secondary" onClick={() => void run(() => window.abyss.importers.chatExport(
              (document.getElementById('import-file') as HTMLInputElement)?.value ?? ''))}>
              {L('Chats ChatGPT/Claude', 'ChatGPT/Claude chats')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.importers.promptLibrary(
              (document.getElementById('import-file') as HTMLInputElement)?.value ?? ''))}>
              {L('Librería de prompts', 'Prompt library')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.importers.ideConfigs())}>
              {L('Reglas Cursor/Windsurf', 'Cursor/Windsurf rules')}
            </Button>
            <Button variant="secondary" onClick={() => void run(() => window.abyss.importers.mcpRegistry('filesystem'))}>
              {L('Buscar MCP', 'Search MCP registries')}
            </Button>
          </div>
        </section>
        {out && <pre className="m-0 whitespace-pre-wrap rounded-xl border border-line p-3 text-[12px] leading-relaxed text-fg-2">{out}</pre>}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
          {L('Puedes pedirme…', 'You can ask me to…')}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {capabilities.map(capability => (
            <section key={capability.area} className="rounded-xl border border-line p-3">
              <h4 className="m-0 pb-1 text-[12.5px] font-semibold text-fg">{capability.area}</h4>
              {capability.examples.map(example => (
                <button key={example} type="button" onClick={() => seedComposer(example)}
                  className="block w-full cursor-pointer border-0 bg-transparent px-1 py-1 text-left text-[12.5px] text-fg-2 hover:bg-hover">
                  “{example}”
                </button>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
