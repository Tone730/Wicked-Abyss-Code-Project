import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { userPath, writeFileAtomic } from './paths'
import { streamMessage } from './deepseek'
import { getApiKey, getSettings } from './settings'

/** Creator + business suite backends: macros, CRM-lite, invoices, flashcards. */

export interface MacroStep { type: 'click' | 'type' | 'key' | 'wait' | 'open'; value: string; x?: number; y?: number }
export interface Macro { id: string; name: string; steps: MacroStep[] }
export interface Contact { id: string; name: string; email: string; company: string; stage: string; notes: string; value: number }
export interface InvoiceItem { description: string; qty: number; price: number }

function loadJson<T>(file: string, fallback: T): T {
  try { return JSON.parse(fs.readFileSync(userPath(file), 'utf8')) as T } catch { return fallback }
}
function saveJson(file: string, value: unknown): void {
  writeFileAtomic(userPath(file), JSON.stringify(value, null, 2))
}

export const listMacros = (): Macro[] => loadJson<Macro[]>('macros.json', [])
export function saveMacro(macro: Macro): Macro[] {
  const all = listMacros().filter(m => m.id !== macro.id)
  all.push({ ...macro, id: macro.id || randomUUID() })
  saveJson('macros.json', all)
  return all
}
export function deleteMacro(id: string): Macro[] {
  const all = listMacros().filter(m => m.id !== id)
  saveJson('macros.json', all)
  return all
}

export const listContacts = (): Contact[] => loadJson<Contact[]>('crm-contacts.json', [])
export function saveContact(contact: Contact): Contact[] {
  const all = listContacts().filter(c => c.id !== contact.id)
  all.push({ ...contact, id: contact.id || randomUUID() })
  saveJson('crm-contacts.json', all)
  return all
}
export function deleteContact(id: string): Contact[] {
  const all = listContacts().filter(c => c.id !== id)
  saveJson('crm-contacts.json', all)
  return all
}

export function invoiceHtml(input: {
  from: string; to: string; number: string; items: InvoiceItem[]; taxRate: number; notes: string
}): string {
  const subtotal = input.items.reduce((sum, item) => sum + item.qty * item.price, 0)
  const tax = subtotal * (input.taxRate / 100)
  const total = subtotal + tax
  const rows = input.items.map(item =>
    `<tr><td>${item.description}</td><td>${item.qty}</td><td>$${item.price.toFixed(2)}</td><td>$${(item.qty * item.price).toFixed(2)}</td></tr>`,
  ).join('')
  return `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${input.number}</title>
<style>body{font-family:system-ui;margin:40px;color:#111}table{width:100%;border-collapse:collapse;margin-top:20px}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left}.total{font-size:20px;font-weight:700;text-align:right;margin-top:16px}</style></head>
<body><h1>Invoice ${input.number}</h1><p><b>From:</b> ${input.from}<br><b>To:</b> ${input.to}<br><b>Date:</b> ${new Date().toLocaleDateString()}</p>
<table><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr>${rows}</table>
<p style="text-align:right">Subtotal: $${subtotal.toFixed(2)}<br>Tax (${input.taxRate}%): $${tax.toFixed(2)}</p>
<p class="total">Total: $${total.toFixed(2)}</p><p>${input.notes}</p></body></html>`
}

export async function aiText(system: string, prompt: string): Promise<string> {
  const result = await streamMessage(getApiKey() ?? '', {
    model: getSettings().model, system,
    messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    effort: getSettings().effort, maxTokens: 4_000,
  }, AbortSignal.timeout(180_000))
  return result.content.filter(b => b.type === 'text').map(b => (b as { text: string }).text).join('\n').trim()
}

export async function grammarCheck(text: string): Promise<string> {
  try {
    const res = await fetch('https://api.languagetool.org/v2/check', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ text: text.slice(0, 20_000), language: 'auto' }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) throw new Error(`LanguageTool ${res.status}`)
    const data = await res.json() as {
      matches?: { message: string; offset: number; length: number; replacements?: { value: string }[] }[]
    }
    const matches = data.matches ?? []
    if (!matches.length) return 'No issues found (LanguageTool public API).'
    return matches.slice(0, 40).map(match =>
      `- "${text.slice(match.offset, match.offset + match.length)}": ${match.message}` +
      (match.replacements?.length ? ` → try: ${match.replacements.slice(0, 3).map(r => r.value).join(', ')}` : ''),
    ).join('\n')
  } catch {
    return aiText('You are a grammar/style editor. List issues with fixes, then give the corrected text.', text)
  }
}

export const CREATOR_PRESETS = [
  { id: 'elevenlabs', name: 'ElevenLabs voices', note: 'Connector preset in Toolbox (your key). Real-time voice uses mic dictation + TTS already in the composer.', docs: 'https://elevenlabs.io/docs' },
  { id: 'piper', name: 'Piper (local TTS)', note: 'pip install piper-tts; fast offline voices.', docs: 'https://github.com/rhasspy/piper' },
  { id: 'xtts', name: 'Coqui XTTS (local voice clone)', note: 'pip install TTS; clone your own voice locally.', docs: 'https://github.com/coqui-ai/TTS' },
  { id: 'demucs', name: 'Demucs stem separation', note: 'pip install demucs; split vocals/drums/bass/other.', docs: 'https://github.com/facebookresearch/demucs' },
  { id: 'playwright', name: 'Playwright browser agent', note: 'npm i -D @playwright/test; session recording + smart form filler via agent tools.', docs: 'https://playwright.dev' },
  { id: 'unity', name: 'Unity', note: 'Unity Hub + MCP preset in Connect tools.', docs: 'https://unity.com' },
  { id: 'unreal', name: 'Unreal Engine', note: 'Epic launcher; Python remote execution for automation.', docs: 'https://www.unrealengine.com' },
  { id: 'godot', name: 'Godot', note: 'Free engine; CLI export presets.', docs: 'https://godotengine.org' },
  { id: 'react-native', name: 'React Native / Expo', note: 'npx create-expo-app; EAS build for APK/IPA.', docs: 'https://expo.dev' },
  { id: 'flutter', name: 'Flutter', note: 'flutter create; flutter build apk.', docs: 'https://flutter.dev' },
  { id: 'zotero', name: 'Zotero citations', note: 'Connector preset pattern; export BibTeX from Zotero desktop.', docs: 'https://www.zotero.org/support/dev/web_api' },
  { id: 'plausible', name: 'Plausible analytics', note: 'Privacy analytics; API with your key.', docs: 'https://plausible.io/docs/stats-api' },
  { id: 'umami', name: 'Umami analytics', note: 'Self-hosted analytics API.', docs: 'https://umami.is/docs/api' },
  { id: 'n8n', name: 'n8n / Make / Zapier', note: 'Automation presets in Toolbox connectors + MCP catalog.', docs: 'https://docs.n8n.io' },
]
