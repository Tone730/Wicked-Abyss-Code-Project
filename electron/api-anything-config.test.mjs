import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { apiAnythingMcpServerConfig } from '../shared/api-anything.ts'

test('API Anything MCP profile uses npx and leaves writes disabled', () => {
  assert.deepEqual(apiAnythingMcpServerConfig(), { command: 'npx', args: ['-y', 'api-anything', 'mcp'], enabled: true })
  assert.equal(apiAnythingMcpServerConfig().args.includes('--allow-writes'), false)
})

test('bundled skill includes authoring, validation, and write-safety references', () => {
  const root = path.join(process.cwd(), 'resources', 'skills', 'api-anything')
  const skill = fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8')
  const authoring = fs.readFileSync(path.join(root, 'references', 'authoring.md'), 'utf8')
  const writes = fs.readFileSync(path.join(root, 'references', 'writes.md'), 'utf8')
  assert.match(skill, /^---\nname: api-anything\ndescription: .+\n---/)
  assert.match(skill, /Writes only on request/)
  assert.match(authoring, /second example/)
  assert.match(authoring, /verify site/)
  assert.match(writes, /--dry/)
  assert.match(writes, /never send it again/)
  assert.ok(fs.existsSync(path.join(root, 'LICENSE')))
})

test('MCP connection test and tool discovery are execution-class tools', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'electron', 'mcp.ts'), 'utf8')
  assert.match(source, /export const mcpTest: Tool = \{\s*kind: 'exec'/)
  assert.match(source, /export const mcpTools: Tool = \{\s*kind: 'exec'/)
})


test('API Anything setup tool is registered in the desktop agent tool catalogue', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'electron', 'tools.ts'), 'utf8')
  assert.match(source, /import \{[^}]*setupApiAnythingMcp[^}]*\} from '\.\/mcp'/)
  assert.match(source, /mcpAdd, setupIdaMcp, setupApiAnythingMcp, mcpList/)
})
