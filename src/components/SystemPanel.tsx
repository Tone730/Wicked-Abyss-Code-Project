import { useEffect, useState } from 'react'
import { useLanguage } from '../i18n'
import { useApp } from '../store'
import { Button, ConfirmButton, Spinner, cx } from './ui'

const inputCls = 'h-8 min-w-0 rounded-lg border border-line-2 bg-canvas px-2.5 text-[12.5px] text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
const areaCls = 'min-h-0 w-full resize-none rounded-lg border border-line-2 bg-canvas px-2.5 py-2 text-[12.5px] leading-relaxed text-fg outline-none placeholder:text-fg-4 focus:border-line-strong'
type L = (spanish: string, english: string) => string

interface VaultData {
  passwords: { id: string; site: string; username: string; password: string; notes: string }[]
  totp: { id: string; label: string; secret: string }[]
  notes: { id: string; title: string; body: string }[]
}

export function SystemPanel() {
  const es = useLanguage() === 'es'
  const L: L = (spanish, english) => (es ? spanish : english)
  const workspace = useApp(s => s.chat?.workspace ?? s.settings?.workspace ?? '')
  const seedComposer = useApp(s => s.seedComposer)
  const toast = useApp(s => s.toast)
  const [section, setSection] = useState<'system' | 'vault' | 'ai'>('system')
  const [out, setOut] = useState('')
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState('')
  const [email, setEmail] = useState('')
  const [presets, setPresets] = useState<{ id: string; name: string; note: string; docs: string }[]>([])
  const [vaultPassword, setVaultPassword] = useState('')
  const [vault, setVault] = useState<VaultData | null>(null)
  const [entry, setEntry] = useState({ site: '', username: '', password: '' })
  const [totpEntry, setTotpEntry] = useState({ label: '', secret: '' })
  const [codes, setCodes] = useState<Record<string, string>>({})
  const [ragText, setRagText] = useState('')
  const [chunkSize, setChunkSize] = useState(800)
  const [promptA, setPromptA] = useState('')
  const [promptB, setPromptB] = useState('')

  useEffect(() => {
    void window.abyss.system.presets().then(rows => setPresets(rows as typeof presets))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async (action: string, value = '') => {
    setBusy(true)
    const res = await window.abyss.system.run(action, workspace, value)
    setBusy(false)
    setOut(res.ok ? res.text ?? '' : `Error: ${res.error}`)
  }

  const saveVault = async (data: VaultData) => {
    await window.abyss.system.vaultSave(vaultPassword, data)
    setVault(data)
    toast('ok', L('Bóveda guardada (cifrada).', 'Vault saved (encrypted).'))
  }

  const chunks = ragText
    ? Array.from({ length: Math.ceil(ragText.length / chunkSize) }, (_, i) =>
        ragText.slice(i * chunkSize, (i + 1) * chunkSize))
    : []

  return (
    <div className="flex h-full min-h-0">
      <div className="flex w-[170px] shrink-0 flex-col gap-1 border-r border-line p-2">
        {([
          ['system', L('Sistema', 'System')],
          ['vault', L('Bóveda', 'Vault')],
          ['ai', 'AI infra'],
        ] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setSection(id)}
            className={cx('cursor-pointer rounded-lg border-0 px-2.5 py-1.5 text-left text-[12.5px]',
              section === id ? 'bg-accent-soft font-semibold text-fg' : 'bg-transparent text-fg-3 hover:bg-hover')}>
            {label}
          </button>
        ))}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto p-3">
        {section === 'system' && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5">
              <Button variant="secondary" disabled={busy} onClick={() => void run('startup')}>{L('Inicio automático', 'Startup items')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void run('tasks')}>{L('Tareas del sistema', 'OS scheduled tasks')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void run('cleanup')}>{L('Limpieza de disco', 'Disk cleanup scan')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void run('duplicates')}>{L('Duplicados', 'Duplicate files')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void run('drivers')}>{L('Drivers/red/WiFi/BT', 'Drivers/network/WiFi/BT')}</Button>
              <Button variant="secondary" disabled={busy} onClick={() => void run('timeline')}>{L('Línea de tiempo', 'Forensic timeline')}</Button>
              {busy && <Spinner size={14} />}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <input value={file} onChange={e => setFile(e.target.value)}
                placeholder={L('Ruta de archivo (foto/doc)', 'File path (photo/doc)')} className={cx(inputCls, 'w-80')} />
              <Button variant="secondary" disabled={!file} onClick={() => void run('scrub', file)}>{L('Quitar EXIF', 'Scrub EXIF')}</Button>
              <Button variant="secondary" disabled={!file} onClick={() => void run('stego', file)}>{L('Detectar estego', 'Stego check')}</Button>
              <ConfirmButton label={L('Triturar', 'Shred')} confirmLabel={L('¿Seguro? Irreversible', 'Sure? Irreversible')}
                onConfirm={() => void run('shred', file)}>{L('Triturar', 'Shred')}</ConfirmButton>
            </div>
            <textarea value={email} onChange={e => setEmail(e.target.value)} rows={3}
              placeholder={L('Pega un correo sospechoso (cabeceras + cuerpo)…', 'Paste a suspicious email (headers + body)…')}
              className={areaCls} />
            <div>
              <Button variant="secondary" disabled={!email.trim()} onClick={() => void run('phishing', email)}>
                {L('Analizar phishing', 'Phishing check')}
              </Button>
            </div>
            {out && <pre className="m-0 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-line p-3 font-mono text-[11.5px] leading-relaxed text-fg-2">{out}</pre>}
          </div>
        )}

        {section === 'vault' && (
          <div className="flex flex-col gap-2">
            {!vault ? (
              <div className="flex gap-1.5">
                <input type="password" value={vaultPassword} onChange={e => setVaultPassword(e.target.value)}
                  placeholder={L('Contraseña de la bóveda', 'Vault password')} className={cx(inputCls, 'w-72')} />
                <Button variant="primary" disabled={!vaultPassword} onClick={async () => {
                  const res = await window.abyss.system.vaultUnlock(vaultPassword)
                  if (res.ok) setVault(res.data as VaultData)
                  else toast('error', res.error ?? 'Error')
                }}>{L('Desbloquear / crear', 'Unlock / create')}</Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <input value={entry.site} onChange={e => setEntry({ ...entry, site: e.target.value })}
                    placeholder="site" className={cx(inputCls, 'w-48')} />
                  <input value={entry.username} onChange={e => setEntry({ ...entry, username: e.target.value })}
                    placeholder={L('usuario', 'username')} className={cx(inputCls, 'w-44')} />
                  <input type="password" value={entry.password} onChange={e => setEntry({ ...entry, password: e.target.value })}
                    placeholder={L('contraseña', 'password')} className={cx(inputCls, 'w-44')} />
                  <Button variant="primary" disabled={!entry.site} onClick={() => void saveVault({
                    ...vault,
                    passwords: [...vault.passwords, { id: crypto.randomUUID(), ...entry, notes: '' }],
                  })}>{L('Añadir', 'Add')}</Button>
                  <Button variant="secondary" onClick={() => { setVault(null); setVaultPassword('') }}>
                    {L('Bloquear', 'Lock')}
                  </Button>
                </div>
                {vault.passwords.map(row => (
                  <div key={row.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                    <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-2">
                      <b className="text-fg">{row.site}</b> · {row.username}
                    </span>
                    <Button variant="secondary" onClick={async () => {
                      await navigator.clipboard.writeText(row.password)
                      toast('ok', L('Contraseña copiada.', 'Password copied.'))
                    }}>{L('Copiar clave', 'Copy password')}</Button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-1.5 pt-2">
                  <input value={totpEntry.label} onChange={e => setTotpEntry({ ...totpEntry, label: e.target.value })}
                    placeholder="TOTP label" className={cx(inputCls, 'w-44')} />
                  <input value={totpEntry.secret} onChange={e => setTotpEntry({ ...totpEntry, secret: e.target.value })}
                    placeholder={L('secreto base32', 'base32 secret')} className={cx(inputCls, 'w-64 font-mono')} />
                  <Button variant="primary" disabled={!totpEntry.secret} onClick={() => void saveVault({
                    ...vault,
                    totp: [...vault.totp, { id: crypto.randomUUID(), ...totpEntry }],
                  })}>{L('Añadir TOTP', 'Add TOTP')}</Button>
                </div>
                {vault.totp.map(row => (
                  <div key={row.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                    <span className="flex-1 text-[12.5px] text-fg-2">{row.label}</span>
                    <span className="font-mono text-[16px] font-bold tracking-widest text-fg">
                      {codes[row.id] ?? '------'}
                    </span>
                    <Button variant="secondary" onClick={async () => {
                      const res = await window.abyss.system.totp(row.secret)
                      setCodes(prev => ({ ...prev, [row.id]: res.code }))
                    }}>{L('Código', 'Code')}</Button>
                  </div>
                ))}
                <p className="m-0 text-[11.5px] text-fg-4">
                  {L('Cifrado local scrypt + AES-256-GCM. Sin la contraseña no hay recuperación.',
                     'Local scrypt + AES-256-GCM encryption. No password, no recovery.')}
                </p>
              </>
            )}
          </div>
        )}

        {section === 'ai' && (
          <div className="flex flex-col gap-3">
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">RAG {L('constructor (chunking)', 'builder (chunking)')}</h3>
              <textarea value={ragText} onChange={e => setRagText(e.target.value)} rows={4}
                placeholder={L('Pega documentos para trocear…', 'Paste documents to chunk…')} className={areaCls} />
              <div className="flex items-center gap-2 pt-2 text-[12px] text-fg-3">
                {L('Tamaño de chunk', 'Chunk size')}
                <input type="range" min={200} max={4000} step={100} value={chunkSize}
                  onChange={e => setChunkSize(Number(e.target.value))} className="accent-[#7b3ff2]" />
                <span className="font-mono">{chunkSize}</span>
                <span>{chunks.length} chunks</span>
                <Button variant="secondary" disabled={!chunks.length} onClick={() => seedComposer(
                  `${L('Indexa estos chunks en mi base vectorial y crea el pipeline RAG', 'Index these chunks into my vector DB and build the RAG pipeline')} (${chunks.length} chunks, ${chunkSize} chars).`,
                )}>{L('Pipeline con agente', 'Pipeline with agent')}</Button>
              </div>
            </section>
            <section className="rounded-xl border border-line p-3">
              <h3 className="m-0 pb-2 text-[12.5px] font-semibold text-fg">
                {L('Prompt A/B + datos sintéticos + observabilidad', 'Prompt A/B + synthetic data + observability')}
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <textarea value={promptA} onChange={e => setPromptA(e.target.value)} rows={3}
                  placeholder="Prompt A" className={areaCls} />
                <textarea value={promptB} onChange={e => setPromptB(e.target.value)} rows={3}
                  placeholder="Prompt B" className={areaCls} />
              </div>
              <div className="flex flex-wrap gap-1.5 pt-2">
                <Button variant="secondary" onClick={() => seedComposer(
                  `${L('Compara estos prompts en el consejo (Council) y dime cuál gana y por qué', 'Compare these prompts in Council mode and tell me which wins and why')}:\nA: ${promptA}\nB: ${promptB}`,
                )}>A/B {L('en Council', 'in Council')}</Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Genera un dataset sintético de 50 ejemplos JSONL para fine-tune sobre este tema: ',
                  'Generate a synthetic dataset of 50 JSONL examples for fine-tuning on this topic: ',
                ))}>{L('Datos sintéticos', 'Synthetic data')}</Button>
                <Button variant="secondary" onClick={() => seedComposer(L(
                  'Muéstrame la traza de la última tarea: pasos, herramientas, coste y latencia por paso.',
                  'Show me the trace of the last task: steps, tools, cost and latency per step.',
                ))}>{L('Traza del agente', 'Agent trace')}</Button>
              </div>
            </section>
            <div className="grid grid-cols-2 gap-2">
              {presets.map(preset => (
                <div key={preset.id} className="rounded-xl border border-line p-3">
                  <p className="m-0 text-[13px] font-semibold text-fg">{preset.name}</p>
                  <p className="m-0 py-1 text-[12px] leading-relaxed text-fg-3">{preset.note}</p>
                  <p className="m-0 truncate font-mono text-[11px] text-fg-4">{preset.docs}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
