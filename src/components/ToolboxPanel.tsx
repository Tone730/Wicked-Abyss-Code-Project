import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ConnectorInfo, ConnectorPreset } from '@shared/types'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Trash } from './icons'
import { Button, ConfirmButton, Spinner, Toggle, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'

type L = (spanish: string, english: string) => string

/**
 * Toolbox: power-tools toggle, connector catalog + builder + OpenAPI import,
 * and a quick reference of the OSINT/keyless agent tools.
 */
export function ToolboxPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const settings = useApp(s => s.settings)
  const updateSettings = useApp(s => s.updateSettings)
  const toast = useApp(s => s.toast)
  const [presets, setPresets] = useState<ConnectorPreset[]>([])
  const [saved, setSaved] = useState<ConnectorInfo[]>([])
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<ConnectorPreset | null>(null)
  const [key, setKey] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [customName, setCustomName] = useState('')
  const [customAuth, setCustomAuth] = useState<'none' | 'api-key' | 'bearer' | 'basic' | 'oauth2'>('bearer')
  const [specUrl, setSpecUrl] = useState('')
  const [testPath, setTestPath] = useState('/')
  const [testOut, setTestOut] = useState('')
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const [presetList, savedList] = await Promise.all([
      window.abyss.toolbox.presets(),
      window.abyss.toolbox.connectors(),
    ])
    setPresets(presetList)
    setSaved(savedList)
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const filtered = useMemo(
    () => presets.filter(p => !query || `${p.label} ${p.baseUrl}`.toLowerCase().includes(query.toLowerCase())),
    [presets, query],
  )

  const addPreset = async () => {
    if (!selected) return
    const res = await window.abyss.toolbox.connectorSave({
      name: selected.label,
      baseUrl: baseUrl.trim() || selected.baseUrl,
      auth: selected.auth,
      key,
    })
    if (res.ok && res.list) {
      setSaved(res.list)
      setKey('')
      toast('ok', L('Conector guardado (clave cifrada).', 'Connector saved (key encrypted).'))
    } else toast('error', res.error ?? 'Error')
  }

  const addCustom = async () => {
    const res = await window.abyss.toolbox.connectorSave({
      name: customName, baseUrl, auth: customAuth, key,
    })
    if (res.ok && res.list) {
      setSaved(res.list)
      setCustomName('')
      setKey('')
      toast('ok', L('Conector creado.', 'Connector created.'))
    } else toast('error', res.error ?? 'Error')
  }

  const importSpec = async () => {
    setBusy(true)
    const res = await window.abyss.toolbox.openApiImport(specUrl, customName, key)
    setBusy(false)
    if (res.ok && res.list) {
      setSaved(res.list)
      toast('ok', L('API importada desde OpenAPI.', 'API imported from OpenAPI.'))
    } else toast('error', res.error ?? 'Error')
  }

  const test = async (name: string) => {
    setBusy(true)
    const res = await window.abyss.toolbox.connectorCall(name, 'GET', testPath)
    setBusy(false)
    setTestOut(res.ok ? `HTTP ${res.status}\n${res.text}` : res.error ?? 'Error')
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[340px] shrink-0 flex-col border-r border-line">
        <div className="border-b border-line p-3">
          <div className="flex items-center gap-2">
            <p className="m-0 flex-1 text-[12.5px] font-medium text-fg">
              {L('Herramientas avanzadas del sistema', 'System power tools')}
            </p>
            <Toggle
              checked={settings?.powerToolsEnabled ?? false}
              label={L('Herramientas avanzadas', 'Power tools')}
              onChange={value => void updateSettings({ powerToolsEnabled: value })}
            />
          </div>
          <p className="m-0 pt-1 text-[11.5px] leading-relaxed text-fg-4">
            {L('Procesos, registro (solo lectura), servicios, ventanas y entorno. Apagado por defecto.',
              'Processes, registry (read-only), services, windows and environment. Off by default.')}
          </p>
        </div>
        <div className="p-3 pb-1">
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={L('Buscar conectores… (Slack, Stripe, Notion…)', 'Search connectors… (Slack, Stripe, Notion…)')}
            className={cx(inputCls, 'w-full')}
          />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
          {filtered.map(preset => (
            <button
              key={preset.id}
              type="button"
              onClick={() => { setSelected(preset); setBaseUrl(preset.baseUrl); setCustomName('') }}
              className={cx(
                'mb-0.5 block w-full cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left',
                selected?.id === preset.id ? 'bg-accent-soft' : 'bg-transparent hover:bg-hover',
              )}
            >
              <span className="block text-[12.5px] font-medium text-fg">{preset.label}</span>
              <span className="block truncate font-mono text-[10.5px] text-fg-4">{preset.baseUrl}</span>
              <span className="block truncate text-[10.5px] text-fg-3">{L('Necesita', 'Needs')}: {preset.keyLabel}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-2 text-[13px] font-semibold text-fg">
            {selected ? `${L('Añadir', 'Add')} ${selected.label}` : L('Crea tu propio conector', 'Make your own connector')}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {!selected && (
              <>
                <input value={customName} onChange={e => setCustomName(e.target.value)} placeholder={L('Nombre', 'Name')} className={cx(inputCls, 'w-40')} />
                <select
                  value={customAuth}
                  onChange={e => setCustomAuth(e.target.value as typeof customAuth)}
                  className={cx(inputCls, 'cursor-pointer')}
                  aria-label="Auth"
                >
                  <option value="none">{L('Sin auth', 'No auth')}</option>
                  <option value="api-key">API key</option>
                  <option value="bearer">Bearer</option>
                  <option value="basic">Basic</option>
                  <option value="oauth2">OAuth2 token</option>
                </select>
              </>
            )}
            <input
              value={baseUrl}
              onChange={e => setBaseUrl(e.target.value)}
              placeholder="https://api.example.com/v1"
              spellCheck={false}
              className={cx(inputCls, 'min-w-56 flex-1 font-mono')}
            />
            <input
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder={selected?.keyLabel ?? L('Clave/token (cifrado)', 'Key/token (encrypted)')}
              spellCheck={false}
              type="password"
              className={cx(inputCls, 'min-w-44 flex-1 font-mono')}
            />
            <Button variant="primary" onClick={() => void (selected ? addPreset() : addCustom())}>
              {L('Guardar conector', 'Save connector')}
            </Button>
            {selected && (
              <Button variant="ghost" onClick={() => { setSelected(null); setBaseUrl('') }}>
                {L('Personalizado', 'Custom instead')}
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 pt-2">
            <input
              value={specUrl}
              onChange={e => setSpecUrl(e.target.value)}
              placeholder={L('…o importa una especificación OpenAPI/Swagger (URL JSON)', '…or import an OpenAPI/Swagger spec (JSON URL)')}
              spellCheck={false}
              className={cx(inputCls, 'min-w-64 flex-1 font-mono')}
            />
            <Button variant="secondary" disabled={busy || !specUrl.trim()} onClick={() => void importSpec()}>
              {busy ? <Spinner size={13} /> : null} {L('Importar OpenAPI', 'Import OpenAPI')}
            </Button>
          </div>
          {selected && (
            <p className="m-0 pt-2 text-[11.5px] text-fg-4">
              {L('Docs oficiales', 'Official docs')}: {selected.docs}
            </p>
          )}
        </section>

        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-2 text-[13px] font-semibold text-fg">{L('Conectores guardados', 'Saved connectors')} · {saved.length}</h3>
          <div className="flex items-center gap-1.5 pb-2">
            <input value={testPath} onChange={e => setTestPath(e.target.value)} spellCheck={false} className={cx(inputCls, 'w-56 font-mono')} aria-label={L('Ruta de prueba', 'Test path')} />
            <span className="text-[11.5px] text-fg-4">{L('Ruta GET para probar', 'GET path to test with')}</span>
          </div>
          {saved.map(connector => (
            <div key={connector.id} className="flex items-center gap-2 border-b border-line/50 py-1.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-fg-2">
                  {connector.name} <span className="text-fg-4">[{connector.auth}{connector.hasKey ? ', key ✓' : ''}]</span>
                </span>
                <span className="block truncate font-mono text-[10.5px] text-fg-4">
                  {connector.baseUrl}{connector.endpoints.length ? ` · ${connector.endpoints.length} endpoints` : ''}
                </span>
              </span>
              <Button variant="ghost" disabled={busy} onClick={() => void test(connector.name)}>{L('Probar', 'Test')}</Button>
              <ConfirmButton
                label={L('Eliminar', 'Delete')}
                confirmLabel={L('¿Seguro?', 'Sure?')}
                onConfirm={async () => setSaved(await window.abyss.toolbox.connectorRemove(connector.id))}
              >
                <Trash size={13} />
              </ConfirmButton>
            </div>
          ))}
          {saved.length === 0 && (
            <p className="m-0 text-[12px] text-fg-4">
              {L('Elige un preset de la izquierda o crea el tuyo. El agente los usa con connector_call.',
                'Pick a preset on the left or build your own. The agent uses them via connector_call.')}
            </p>
          )}
          {testOut && (
            <pre className="m-0 mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-line px-3 py-2 font-mono text-[11px] text-fg-3">
              {testOut}
            </pre>
          )}
        </section>

        <section className="rounded-xl border border-line p-3">
          <h3 className="m-0 pb-1 text-[13px] font-semibold text-fg">{L('Herramientas del agente', 'Agent tools')}</h3>
          <p className="m-0 text-[12px] leading-relaxed text-fg-3">
            {L(
              'Desktop Commander+: search_replace_files, dir_tree, disk_usage, file_watch, process_start/output, system_detail, window_list, registry_read, service_list, env_read. OSINT público: dns_doh, rdap_lookup, ip_intel, cert_transparency, wayback_lookup, profile_lookup, tech_fingerprint, email_check, phone_format. APIs sin clave: weather, exchange_rates, crypto_prices, qr_code, url_unfurl, rss_read, wikipedia, dictionary, translate_text, geocode, holidays, random_data, public_apis_search.',
              'Desktop Commander+: search_replace_files, dir_tree, disk_usage, file_watch, process_start/output, system_detail, window_list, registry_read, service_list, env_read. Public OSINT: dns_doh, rdap_lookup, ip_intel, cert_transparency, wayback_lookup, profile_lookup, tech_fingerprint, email_check, phone_format. Keyless APIs: weather, exchange_rates, crypto_prices, qr_code, url_unfurl, rss_read, wikipedia, dictionary, translate_text, geocode, holidays, random_data, public_apis_search.',
            )}
          </p>
        </section>
      </div>
    </div>
  )
}
