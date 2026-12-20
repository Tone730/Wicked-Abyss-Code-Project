import { modelsDevSync } from './compat'
import { hfSearch } from './modelhub'
import { instantHealth } from './instant'
import { writeNote } from './vault'

/**
 * Self-updating catalogs (opt-in): Models.dev + Hugging Face abliterated
 * discovery + keyless endpoint health, with a what-changed digest saved
 * to the vault. Dead endpoints are flagged for demotion, never silently kept.
 */

export async function refreshCatalogs(): Promise<string> {
  const sections: string[] = [`# Catalog refresh ${new Date().toISOString().slice(0, 10)}`]
  try {
    sections.push('## Models.dev\n' + await modelsDevSync())
  } catch (error) {
    sections.push(`## Models.dev\nUnreachable: ${error instanceof Error ? error.message : String(error)}`)
  }
  try {
    const models = await hfSearch('abliterated', 10)
    sections.push('## Top abliterated (Hugging Face)\n' +
      models.map(m => `- ${m.id} ↓${m.downloads.toLocaleString()} ♥${m.likes}${m.gguf ? ' GGUF' : ''}`).join('\n'))
  } catch (error) {
    sections.push(`## Hugging Face\nUnreachable: ${error instanceof Error ? error.message : String(error)}`)
  }
  sections.push('## Keyless health\n' + await instantHealth())
  const digest = sections.join('\n\n')
  try {
    const file = writeNote({
      folder: 'Research', title: `Catalog digest ${new Date().toISOString().slice(0, 10)}`,
      body: digest, tags: ['catalog', 'research-digest'], source: 'self-updating-catalogs',
    })
    return `${digest}\n\nSaved digest to vault: ${file}`
  } catch {
    return digest
  }
}
