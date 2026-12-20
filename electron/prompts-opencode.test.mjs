import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { migrateSettings } from './settings.ts'
import { detectOpenCode, exportToOpenCode, planPresetImport } from './opencode-import.ts'
import { applyPromptVariables, exportPresetsJson, exportPresetsMarkdown, importPresets, mergePresets } from '../shared/prompt-presets.ts'

test('John custom prompt survives migration exactly, even >8000 chars', () => {
  const lewis = `hey lewis. ${'custom prompt body '.repeat(600)}END-EXACT`
  const migrated = migrateSettings({ uncensoredPrompt: lewis, uncensoredMode: true })
  assert.equal(migrated.uncensoredPrompt, lewis)
  const again = migrateSettings(migrated)
  assert.equal(again.uncensoredPrompt, lewis)
})

test('preset library: builtins, custom wins, variables, import/export round-trip', () => {
  const merged = mergePresets([{ id: 'coding-senior', name: 'Mine', category: 'custom', body: 'hi {{user}} in {{workspace}}' }])
  assert.ok(merged.length >= 16)
  assert.equal(merged.find(p => p.id === 'coding-senior').name, 'Mine')
  assert.equal(applyPromptVariables('hi {{user}} in {{workspace}}', { user: 'John', workspace: 'C:/x' }), 'hi John in C:/x')
  const json = exportPresetsJson(merged.slice(0, 3))
  assert.equal(importPresets(json).length, 3)
  const md = exportPresetsMarkdown(merged.slice(0, 2))
  assert.equal(importPresets(md).length, 2)
  assert.equal(importPresets(md)[0].body, merged[0].body)
})

test('OpenCode fixture import preserves agents/commands/skills, never overwrites', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-home-'))
  const dir = path.join(home, '.config', 'opencode')
  fs.mkdirSync(path.join(dir, 'agent'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'command'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'skills', 'demo'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'opencode.json'), JSON.stringify({
    model: 'ovh/qwen3.6-35b-a3b', theme: 'tokyonight',
    agent: { lewis: { prompt: 'hey lewis. custom agent prompt', model: 'ovh/qwen3.6-35b-a3b', mode: 'primary' } },
    command: { ship: { template: 'Ship it: $ARGUMENTS', description: 'ship' } },
    mcp: { fs: { type: 'local', command: ['npx', '-y', '@modelcontextprotocol/server-filesystem'] } },
    provider: { ovh: { models: { 'qwen3.6-35b-a3b': {} } } },
    permission: { bash: 'ask' }, keybinds: { leader: 'ctrl+x' },
  }))
  fs.writeFileSync(path.join(dir, 'agent', 'reviewer.md'), '---\ndescription: Reviewer\nmodel: groq/gpt-oss-120b\n---\nReview strictly.')
  fs.writeFileSync(path.join(dir, 'command', 'fix.md'), '---\ndescription: Fix\n---\nFix $ARGUMENTS')
  fs.writeFileSync(path.join(dir, 'skills', 'demo', 'SKILL.md'), '---\nname: demo\n---\nDo demo things.')
  const found = detectOpenCode(undefined, home)
  assert.ok(found.presets.some(p => p.body.includes('hey lewis')))
  assert.ok(found.presets.some(p => p.body.includes('Review strictly')))
  assert.ok(found.presets.some(p => p.body.includes('Ship it')))
  assert.equal(found.assignments['ovh/qwen3.6-35b-a3b'], 'opencode-lewis')
  assert.equal(found.mcpServers[0].name, 'fs')
  assert.equal(found.skills.length, 1)
  assert.equal(found.theme, 'tokyonight')
  // Existing preset with same id but different body is preserved; import gets new id.
  const existing = [{ id: 'opencode-lewis', name: 'Mine', category: 'custom', body: 'DO NOT OVERWRITE' }]
  const plan = planPresetImport(existing, found.presets)
  assert.ok(plan.added.some(p => p.id.startsWith('opencode-lewis-imported')))
  assert.ok(!plan.added.some(p => p.body === 'DO NOT OVERWRITE'))
  // Round-trip export
  const exported = exportToOpenCode(found.presets)
  assert.ok(JSON.stringify(exported).includes('hey lewis'))
  assert.ok(Object.keys(exported.files).some(f => f.startsWith('agent/')))
})
