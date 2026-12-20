import fs from 'node:fs'
import path from 'node:path'
import { writeNote } from './vault'

/**
 * olliEcode/OpenCode/Freebuff compatibility adopts: Models.dev catalog sync,
 * SKILL.md import, Ollama auto-discovery. MIT/Apache ideas, own code.
 */

export async function modelsDevSync(): Promise<string> {
  const res = await fetch('https://models.dev/api.json', { signal: AbortSignal.timeout(60_000) })
  if (!res.ok) throw new Error(`models.dev ${res.status}`)
  const data = await res.json() as Record<string, { name?: string; models?: Record<string, unknown> }>
  const providers = Object.entries(data)
  const lines = [
    `Models.dev catalog: ${providers.length} providers`,
    ...providers.slice(0, 40).map(([id, provider]) =>
      `- ${id} (${provider.name ?? id}): ${Object.keys(provider.models ?? {}).length} models`),
    '',
    'Use with the universal harness endpoint tester to add any provider as a custom OpenAI-compatible endpoint.',
  ]
  return lines.join('\n')
}

export function importSkillMd(folder: string): string {
  if (!fs.existsSync(folder)) return `Folder not found: ${folder}`
  const found: string[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 4 || found.length > 100) return
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.name === 'SKILL.md' || entry.name.endsWith('.md')) {
        const text = fs.readFileSync(full, 'utf8')
        if (entry.name === 'SKILL.md' || /^---[\s\S]*?name:/.test(text.slice(0, 500))) {
          writeNote({
            folder: 'Snippets/Skills', title: path.basename(path.dirname(full)) || entry.name,
            body: text.slice(0, 50000), tags: ['skill-md', 'imported'], source: full,
          })
          found.push(full)
        }
      }
    }
  }
  walk(folder, 0)
  return found.length
    ? `Imported ${found.length} SKILL.md skills into vault Snippets/Skills:\n${found.join('\n')}`
    : 'No SKILL.md files found in that folder.'
}

export async function ollamaDiscovery(): Promise<string> {
  const candidates = ['http://localhost:11434', 'http://127.0.0.1:11434']
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5_000) })
      if (res.ok) {
        const data = await res.json() as { models?: { name: string }[] }
        return `Ollama discovered at ${base}: ${(data.models ?? []).map(m => m.name).join(', ') || 'no models pulled yet'}`
      }
    } catch { /* next */ }
  }
  return 'Ollama not discovered on localhost:11434. Install from ollama.com, then pull a model in the DX tab.'
}
