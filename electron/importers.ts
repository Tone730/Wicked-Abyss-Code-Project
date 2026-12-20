import fs from 'node:fs'
import path from 'node:path'
import { writeNote } from './vault'
import { addMemory } from './learning'

/**
 * AI ecosystem importers: ChatGPT/Claude/Gemini chat exports, prompt
 * libraries, ai-plugin.json manifests, Cursor/Windsurf/Continue configs.
 * Everything lands in the vault + learning memory. Official formats only.
 */

export function importChatExport(file: string): string {
  const raw = fs.readFileSync(file, 'utf8')
  let conversations: { title: string; body: string }[] = []
  try {
    const data = JSON.parse(raw) as unknown
    if (Array.isArray(data)) {
      // ChatGPT export: [{title, mapping}] or Claude: [{name, chat_messages}]
      conversations = data.slice(0, 200).map((row, index) => {
        const item = row as Record<string, unknown>
        const title = String(item.title ?? item.name ?? `Imported chat ${index + 1}`)
        let body = ''
        if (item.mapping && typeof item.mapping === 'object') {
          const parts: string[] = []
          for (const node of Object.values(item.mapping as Record<string, unknown>)) {
            const message = (node as { message?: { author?: { role?: string }; content?: { parts?: unknown[] } } }).message
            const text = (message?.content?.parts ?? []).filter(p => typeof p === 'string').join('\n')
            if (text) parts.push(`## ${message?.author?.role ?? 'message'}\n\n${text}`)
          }
          body = parts.join('\n\n')
        } else if (Array.isArray(item.chat_messages)) {
          body = (item.chat_messages as { sender?: string; text?: string }[])
            .map(m => `## ${m.sender ?? 'message'}\n\n${m.text ?? ''}`).join('\n\n')
        } else {
          body = JSON.stringify(item, null, 2).slice(0, 20000)
        }
        return { title, body }
      })
    }
  } catch {
    conversations = [{ title: path.basename(file), body: raw.slice(0, 100000) }]
  }
  let saved = 0
  for (const conversation of conversations) {
    if (!conversation.body.trim()) continue
    writeNote({
      folder: 'Chats/Imported', title: conversation.title,
      body: conversation.body, tags: ['imported', 'chat-export'], source: 'chat-export',
    })
    saved += 1
  }
  addMemory({
    layer: 'episodic',
    text: `Imported ${saved} conversations from ${path.basename(file)} into the vault.`,
    source: 'importer',
  })
  return `Imported ${saved} conversations into vault Chats/Imported.`
}

export function importPromptLibrary(file: string): string {
  const raw = fs.readFileSync(file, 'utf8')
  const prompts: { title: string; body: string }[] = []
  if (file.endsWith('.json')) {
    const data = JSON.parse(raw) as unknown
    const rows = Array.isArray(data) ? data : []
    for (const row of rows.slice(0, 500)) {
      const item = row as Record<string, unknown>
      prompts.push({
        title: String(item.title ?? item.name ?? 'Prompt'),
        body: String(item.prompt ?? item.text ?? item.content ?? ''),
      })
    }
  } else if (file.endsWith('.csv')) {
    for (const line of raw.split('\n').slice(1, 501)) {
      const [title = '', ...rest] = line.split(',')
      if (title.trim()) prompts.push({ title: title.trim(), body: rest.join(',').trim() })
    }
  } else {
    for (const section of raw.split(/^#{1,2}\s+/m).slice(1, 501)) {
      const [title = 'Prompt', ...rest] = section.split('\n')
      prompts.push({ title: title.trim(), body: rest.join('\n').trim() })
    }
  }
  let saved = 0
  for (const prompt of prompts) {
    if (!prompt.body) continue
    writeNote({
      folder: 'Snippets/Prompts', title: prompt.title, body: prompt.body,
      tags: ['prompt-library'], source: 'prompt-import',
    })
    saved += 1
  }
  return `Imported ${saved} prompts into vault Snippets/Prompts.`
}

export async function importAiPlugin(manifestUrl: string): Promise<string> {
  const res = await fetch(manifestUrl, { signal: AbortSignal.timeout(30_000) })
  if (!res.ok) throw new Error(`Manifest fetch ${res.status}`)
  const manifest = await res.json() as {
    name_for_human?: string; description_for_model?: string
    api?: { url?: string }; auth?: { type?: string }
  }
  const name = manifest.name_for_human ?? 'Imported plugin'
  const file = writeNote({
    folder: 'Reports', title: `Plugin manifest: ${name}`,
    body: [
      `Description: ${manifest.description_for_model ?? ''}`,
      `OpenAPI spec: ${manifest.api?.url ?? '(none)'}`,
      `Auth: ${manifest.auth?.type ?? 'none'}`,
      '',
      'Next step: import the OpenAPI spec in Toolbox → Connector builder to generate tools.',
    ].join('\n'),
    tags: ['plugin-manifest'], source: manifestUrl,
  })
  return `Saved manifest summary to ${file}. OpenAPI: ${manifest.api?.url ?? 'none'}`
}

export function importIdeConfigs(workspace: string): string {
  const candidates: [string, string][] = [
    ['.cursorrules', 'Cursor rules'],
    ['.cursor/rules', 'Cursor rules folder'],
    ['.windsurfrules', 'Windsurf rules'],
    ['.continue/config.json', 'Continue config'],
    ['.github/muse-instructions.md', 'Copilot instructions'],
    ['AGENTS.md', 'AGENTS.md'],
    ['.abyssrules', 'Abyss rules'],
  ]
  const found: string[] = []
  for (const [rel, label] of candidates) {
    const full = path.join(workspace, rel)
    if (fs.existsSync(full)) {
      const stat = fs.statSync(full)
      found.push(`${label}: ${rel} (${stat.isDirectory() ? 'folder' : `${stat.size} bytes`})`)
      if (!stat.isDirectory()) {
        writeNote({
          folder: 'Projects/Imported-rules', title: `${label} (${path.basename(workspace)})`,
          body: fs.readFileSync(full, 'utf8').slice(0, 50000),
          tags: ['ide-rules'], source: rel,
        })
      }
    }
  }
  return found.length
    ? `Found and imported to vault:\n${found.join('\n')}`
    : 'No Cursor/Windsurf/Continue/Copilot rule files found in this workspace.'
}

export async function mcpRegistrySearch(query: string): Promise<string> {
  const results: string[] = []
  try {
    const res = await fetch(
      `https://registry.smithery.ai/servers?q=${encodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(30_000) },
    )
    if (res.ok) {
      const data = await res.json() as { servers?: { qualifiedName?: string; description?: string }[] }
      for (const server of (data.servers ?? []).slice(0, 10)) {
        results.push(`Smithery: ${server.qualifiedName} — ${server.description ?? ''}`)
      }
    }
  } catch { /* registry optional */ }
  try {
    const res = await fetch(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`${query} mcp server`)}&sort=stars&per_page=10`,
      { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(30_000) },
    )
    if (res.ok) {
      const data = await res.json() as { items?: { full_name: string; description: string | null; stargazers_count: number }[] }
      for (const item of data.items ?? []) {
        results.push(`GitHub: ${item.full_name} ★${item.stargazers_count} — ${item.description ?? ''}`)
      }
    }
  } catch { /* optional */ }
  return results.join('\n') || 'No MCP servers found (registries unreachable or empty).'
}
