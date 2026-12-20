import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { Tool } from './tools'
import { getSettings } from './settings'
import { addMemory, exportLearningEvent } from './learning'
import * as chats from './chats'

/**
 * Obsidian vault deep integration. Works whether or not Obsidian is
 * installed/running: direct Markdown file access, plain files Rafael owns.
 * Universal ingestion, health/repair, RAG search, templates, digest.
 */

export function detectVaults(): string[] {
  const found = new Set<string>()
  const configPaths = [
    path.join(os.homedir(), 'AppData', 'Roaming', 'obsidian', 'obsidian.json'),
    path.join(os.homedir(), '.config', 'obsidian', 'obsidian.json'),
    path.join(os.homedir(), 'Library', 'Application Support', 'obsidian', 'obsidian.json'),
  ]
  for (const config of configPaths) {
    try {
      const data = JSON.parse(fs.readFileSync(config, 'utf8')) as {
        vaults?: Record<string, { path: string }>
      }
      for (const vault of Object.values(data.vaults ?? {})) {
        if (vault.path && fs.existsSync(vault.path)) found.add(vault.path)
      }
    } catch { /* not installed */ }
  }
  for (const base of [os.homedir(), path.join(os.homedir(), 'Documents')]) {
    try {
      for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue
        const candidate = path.join(base, entry.name)
        if (fs.existsSync(path.join(candidate, '.obsidian'))) found.add(candidate)
      }
    } catch { /* unreadable */ }
  }
  const configured = getSettings().obsidianVaultPath
  if (configured && fs.existsSync(configured)) found.add(configured)
  return [...found]
}

export function vaultRoot(): string {
  const configured = getSettings().obsidianVaultPath
  if (configured) return configured
  return detectVaults()[0] ?? path.join(os.homedir(), 'Documents', 'AbyssVault')
}

export function ensureVault(): string {
  const root = vaultRoot()
  for (const dir of ['', 'Chats', 'Projects', 'Research', 'Clips', 'Daily', 'Templates', 'Snippets', 'Reports']) {
    fs.mkdirSync(path.join(root, dir), { recursive: true })
  }
  return root
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'note'
}

export function writeNote(input: {
  folder: string; title: string; body: string; tags?: string[]; source?: string
}): string {
  const root = ensureVault()
  const folder = path.join(root, input.folder.replace(/\.\./g, ''))
  fs.mkdirSync(folder, { recursive: true })
  const file = path.join(folder, `${slug(input.title)}.md`)
  const frontmatter = [
    '---',
    `title: "${input.title.replace(/"/g, "'")}"`,
    `created: ${new Date().toISOString()}`,
    `source: ${input.source ?? 'abysscode'}`,
    `tags: [${(input.tags ?? ['abysscode']).join(', ')}]`,
    '---',
    '',
  ].join('\n')
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  if (existing && existing.includes(input.body.slice(0, 120))) return file
  fs.writeFileSync(file, existing ? `${existing}\n\n${input.body}` : `${frontmatter}# ${input.title}\n\n${input.body}`)
  exportLearningEvent('vault-note', { file, title: input.title })
  return file
}

export function ingestChat(chatId: string): string {
  const chat = chats.load(chatId)
  if (!chat) return 'Chat not found.'
  const body = chat.messages.map(message => {
    const text = message.content
      .filter(b => b.type === 'text')
      .map(b => (b as { text: string }).text)
      .join('\n')
    return `## ${message.role}\n\n${text}`
  }).join('\n\n')
  const file = writeNote({
    folder: 'Chats', title: chat.title || `Chat ${chatId.slice(0, 8)}`,
    body, tags: ['abysscode', 'chat'], source: `chat:${chatId}`,
  })
  addMemory({
    layer: 'episodic',
    text: `Chat "${chat.title}" saved to vault (${chat.messages.length} messages).`,
    source: 'vault-ingest', project: chat.workspace,
  })
  return `Saved to ${file}`
}

export function ingestText(kind: string, title: string, body: string): string {
  const folders: Record<string, string> = {
    research: 'Research', clip: 'Clips', report: 'Reports',
    snippet: 'Snippets', project: 'Projects', daily: 'Daily',
  }
  const file = writeNote({
    folder: folders[kind] ?? 'Clips', title, body,
    tags: ['abysscode', kind], source: kind,
  })
  return `Saved to ${file}`
}

export function dailyNote(text: string): string {
  const date = new Date().toISOString().slice(0, 10)
  return ingestText('daily', date, `- ${new Date().toLocaleTimeString()} ${text}`)
}

interface NoteInfo { file: string; title: string; links: string[]; tags: string[]; mtime: number; text: string }

export function listNotes(root = vaultRoot()): NoteInfo[] {
  const notes: NoteInfo[] = []
  const walk = (dir: string, depth: number) => {
    if (depth > 8 || notes.length > 5000) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.name === '.obsidian' || entry.name === '.git') continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (entry.name.endsWith('.md')) {
        try {
          const text = fs.readFileSync(full, 'utf8')
          notes.push({
            file: path.relative(root, full),
            title: entry.name.replace(/\.md$/, ''),
            links: [...text.matchAll(/\[\[([^\]|#]+)/g)].map(m => (m[1] ?? '').trim()),
            tags: [...text.matchAll(/#([\w/-]+)/g)].map(m => m[1] ?? ''),
            mtime: fs.statSync(full).mtimeMs,
            text: text.slice(0, 20000),
          })
        } catch { /* unreadable */ }
      }
    }
  }
  if (fs.existsSync(root)) walk(root, 0)
  return notes
}

export function vaultHealth(): string {
  const root = vaultRoot()
  const notes = listNotes(root)
  const titles = new Set(notes.map(n => n.title.toLowerCase()))
  const linked = new Set<string>()
  const broken: string[] = []
  for (const note of notes) {
    for (const link of note.links) {
      linked.add(link.toLowerCase())
      if (!titles.has(link.toLowerCase())) broken.push(`${note.file} → [[${link}]]`)
    }
  }
  const orphans = notes.filter(n => !linked.has(n.title.toLowerCase()) && n.links.length === 0)
  const byTitle = new Map<string, number>()
  for (const note of notes) byTitle.set(note.title.toLowerCase(), (byTitle.get(note.title.toLowerCase()) ?? 0) + 1)
  const duplicates = [...byTitle.entries()].filter(([, n]) => n > 1).map(([t]) => t)
  const tagCounts = new Map<string, number>()
  for (const note of notes) for (const tag of note.tags) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1)
  return [
    `Vault: ${root}`,
    `Notes: ${notes.length}`,
    `Broken wikilinks: ${broken.length}`,
    ...broken.slice(0, 20).map(b => `  ${b}`),
    `Orphan notes (no links in/out): ${orphans.length}`,
    ...orphans.slice(0, 10).map(n => `  ${n.file}`),
    `Duplicate titles: ${duplicates.join(', ') || 'none'}`,
    `Top tags: ${[...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t, n]) => `#${t}×${n}`).join(' ')}`,
    `Gap topics (linked but no note): ${[...new Set(broken.map(b => b.split('[[')[1]?.replace(']]', '') ?? ''))].slice(0, 15).join(', ') || 'none'}`,
  ].join('\n')
}

export function vaultSearch(query: string, limit = 8): { file: string; title: string; snippet: string; score: number }[] {
  const terms = query.toLowerCase().split(/\W+/).filter(t => t.length > 2)
  return listNotes()
    .map(note => {
      const text = note.text.toLowerCase()
      const score = terms.reduce((sum, term) => sum + (text.split(term).length - 1), 0)
        + (terms.some(t => note.title.toLowerCase().includes(t)) ? 5 : 0)
      const firstHit = terms.map(t => text.indexOf(t)).filter(i => i >= 0).sort((a, b) => a - b)[0] ?? 0
      return {
        file: note.file, title: note.title, score,
        snippet: note.text.slice(Math.max(0, firstHit - 80), firstHit + 320).replace(/\s+/g, ' '),
      }
    })
    .filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
}

export function vaultDigest(days = 7): string {
  const since = Date.now() - days * 86_400_000
  const notes = listNotes().filter(n => n.mtime >= since).sort((a, b) => b.mtime - a.mtime)
  const related: string[] = []
  const all = listNotes()
  for (const note of notes.slice(0, 10)) {
    const shared = all.filter(other =>
      other.file !== note.file && other.tags.some(tag => note.tags.includes(tag)))
    if (shared.length) {
      related.push(`${note.title} relates to: ${shared.slice(0, 4).map(s => `[[${s.title}]]`).join(', ')}`)
    }
  }
  return [
    `Vault digest (last ${days} days): ${notes.length} notes changed.`,
    ...notes.slice(0, 25).map(n => `- ${n.file} (${new Date(n.mtime).toLocaleDateString()})`),
    related.length ? `\nConnection suggestions:\n${related.join('\n')}` : '',
  ].join('\n')
}

export function vaultBackup(): string {
  const root = ensureVault()
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dest = path.join(root, '..', `${path.basename(root)}-backup-${stamp}`)
  fs.cpSync(root, dest, {
    recursive: true,
    filter: src => !src.includes(`${path.sep}.git${path.sep}`),
  })
  return `Backup snapshot: ${dest}`
}

export function vaultTemplates(): { name: string; file: string }[] {
  const root = ensureVault()
  const dir = path.join(root, 'Templates')
  const defaults: Record<string, string> = {
    'project.md': '# {{title}}\n\n## Goal\n\n## Stack\n\n## Decisions\n\n## Next steps\n',
    'prompt.md': '# Prompt: {{title}}\n\n## System\n\n## User\n\n## Notes\n',
    'skill.md': '# Skill: {{title}}\n\n## When to use\n\n## Steps\n\n## Examples\n',
    'daily.md': '# {{date}}\n\n## Focus\n\n## Done\n\n## Learned\n',
  }
  for (const [name, body] of Object.entries(defaults)) {
    const file = path.join(dir, name)
    if (!fs.existsSync(file)) fs.writeFileSync(file, body)
  }
  return fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(name => ({
    name, file: path.join(dir, name),
  }))
}

export function dataviewQuery(expression: string): string {
  const notes = listNotes()
  const tagMatch = expression.match(/tag[:#]([\w/-]+)/i)
  const folderMatch = expression.match(/folder:([\w/-]+)/i)
  let rows = notes
  if (tagMatch) rows = rows.filter(n => n.tags.includes(tagMatch[1] ?? ''))
  if (folderMatch) rows = rows.filter(n => n.file.startsWith(folderMatch[1] ?? ''))
  return rows.slice(0, 50).map(n =>
    `${n.file} | tags: ${n.tags.join(', ') || '-'} | links: ${n.links.length} | ${new Date(n.mtime).toLocaleDateString()}`,
  ).join('\n') || 'No notes matched. Try tag:abysscode or folder:Chats'
}

export function importFolder(sourceDir: string, kind: string): string {
  const root = ensureVault()
  const dest = path.join(root, 'Imports', slug(path.basename(sourceDir)))
  let count = 0
  const walk = (dir: string, depth: number) => {
    if (depth > 6 || count > 2000) return
    let entries: fs.Dirent[]
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full, depth + 1)
      else if (/\.(md|txt|html)$/i.test(entry.name)) {
        const rel = path.relative(sourceDir, full)
        const target = path.join(dest, rel.replace(/\.(txt|html)$/i, '.md'))
        fs.mkdirSync(path.dirname(target), { recursive: true })
        let text = fs.readFileSync(full, 'utf8')
        if (/\.html$/i.test(entry.name)) {
          text = text.replace(/<script[\s\S]*?<\/script>/gi, '')
            .replace(/<style[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
        }
        fs.writeFileSync(target, `---\nsource: import-${kind}\nimported: ${new Date().toISOString()}\ntags: [imported, ${kind}]\n---\n\n${text}`)
        count += 1
      }
    }
  }
  walk(sourceDir, 0)
  return `Imported ${count} notes from ${sourceDir} (${kind}) into ${dest}.`
}

const str = (input: Record<string, unknown>, key: string): string => String(input[key] ?? '')

export const VAULT_TOOLS: Tool[] = [
  {
    schema: {
      name: 'vault_search',
      description: 'Search the Obsidian vault (Markdown, works without Obsidian running) and return cited snippets.',
      input_schema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
    },
    kind: 'read', paths: () => [],
    run: async input => {
      const rows = vaultSearch(str(input, 'query'))
      return {
        text: rows.length
          ? rows.map(r => `[[${r.title}]] (${r.file})\n${r.snippet}`).join('\n\n')
          : 'No vault notes matched.',
      }
    },
  },
  {
    schema: {
      name: 'vault_save',
      description: 'Save a note into the Obsidian vault with frontmatter/tags (universal ingestion).',
      input_schema: {
        type: 'object',
        properties: {
          title: { type: 'string' }, body: { type: 'string' },
          folder: { type: 'string' },
        },
        required: ['title', 'body'],
      },
    },
    kind: 'write', paths: () => [],
    run: async input => ({
      text: `Saved to ${writeNote({
        folder: str(input, 'folder') || 'Clips',
        title: str(input, 'title'), body: str(input, 'body'),
      })}`,
    }),
  },
]
