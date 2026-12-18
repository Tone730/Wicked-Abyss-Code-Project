import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'

const root = path.join(process.cwd(), 'resources', 'skills')
const expected = [
  'web-pages',
  'web-craft',
  'ui-ux-craft',
  'ascii-art-studio',
  'fivem-nui',
  'image-art-direction',
  'video-editing',
  'visual-qa',
  'asset-production',
  'motion-design',
  'audio-production',
  '3d-production',
  'brand-typography',
  'product-design',
  'subtitle-captioning',
  'game-development',
  'data-visualization',
  'accessibility-audit',
  'workflow-automation',
  'roblox-development',
  'roblox-luau',
  'roblox-studio-engineering',
  'windows-reverse-engineering',
  'dotnet-assembly-analysis',
  'binary-tooling-triage',
  'fivem-development',
  'fivem-resource-authoring',
  'fivem-native-engineering',
  'fivem-resource-security',
  'fivem-server-operations',
  'fivem-clothing-assets',
  'redm-rdr2-development',
  'blender-modeling',
  'procedural-modeling',
  'game-asset-pipeline',
  'game-character-rigging',
  'game-ui-hud',
  'world-building',
  'media-production-pipeline',
  'multi-provider-agent-engineering',
  'api-anything',
  'reverse-api-engineer',
  'traffic-to-openapi',
  'openapi-client-generation',
  'mcp-openapi-bridge',
  'universal-reconstruction',
]

test('bundled specialist skills exist, have valid frontmatter, and contain actionable workflows', () => {
  for (const name of expected) {
    const file = path.join(root, name, 'SKILL.md')
    assert.ok(fs.existsSync(file), `missing bundled skill: ${name}`)
    const source = fs.readFileSync(file, 'utf8')
    assert.match(source, /^---\nname: [a-z0-9-]+\ndescription: .+\n---\n/m, `invalid frontmatter: ${name}`)
    assert.ok(source.length > 400, `skill is too short to be useful: ${name}`)
    assert.match(source, /\n#{1,3} .+/, `missing actionable guidance: ${name}`)
  }
})

test('specialist skill names are unique', () => {
  const names = expected.map(name => {
    const source = fs.readFileSync(path.join(root, name, 'SKILL.md'), 'utf8')
    return source.match(/^name: (.+)$/m)?.[1]?.trim()
  })
  assert.equal(new Set(names).size, names.length)
})


test('API Anything is discoverable in the bundled skill routing and remains website-scoped', () => {
  const skill = fs.readFileSync(path.join(root, 'api-anything', 'SKILL.md'), 'utf8')
  assert.match(skill, /turn a site into an API/i)
  assert.match(skill, /Writes only on request/)
  const implementation = fs.readFileSync(path.join(process.cwd(), 'electron', 'skills.ts'), 'utf8')
  assert.match(implementation, /load api-anything/i)
  assert.match(implementation, /no convierte arbitrariamente ejecutables o binarios en APIs/i)
})


test('Reverse API Engineer skill is bundled with capture privacy and generated-code verification guidance', () => {
  const dir = path.join(root, 'reverse-api-engineer')
  const skill = fs.readFileSync(path.join(dir, 'SKILL.md'), 'utf8')
  assert.match(skill, /--dry-run/)
  assert.match(skill, /Verify the client/)
  assert.match(skill, /Captures can contain cookies and tokens/)
  assert.ok(fs.existsSync(path.join(dir, 'references', 'sessions.md')))
  assert.ok(fs.existsSync(path.join(dir, 'references', 'setup.md')))
  assert.ok(fs.existsSync(path.join(dir, 'references', 'troubleshooting.md')))
  assert.ok(fs.existsSync(path.join(dir, 'LICENSE')))
})


test('API engineering skills cover the complete capture-to-client and protocol-bridge workflow', () => {
  for (const name of ['traffic-to-openapi', 'openapi-client-generation', 'mcp-openapi-bridge']) {
    const source = fs.readFileSync(path.join(root, name, 'SKILL.md'), 'utf8')
    assert.match(source, /^---\nname: [a-z0-9-]+\ndescription: .+\n---\n/m)
    assert.ok(source.length > 700, name)
    assert.match(source, /Boundaries/)
  }
  const docs = fs.readFileSync(path.join(process.cwd(), 'docs', 'API-ENGINEERING.md'), 'utf8')
  assert.match(docs, /Integration status/)
  assert.match(docs, /Dedicated native API Engineering UI.*Not implemented yet/)
})

test('universal reconstruction skill uses evidence-based, authorized workflows across artifact types', () => {
  const skill = fs.readFileSync(path.join(root, 'universal-reconstruction', 'SKILL.md'), 'utf8')
  assert.match(skill, /evidence inventory/i)
  assert.match(skill, /clean-room/i)
  assert.match(skill, /parity report/i)
  assert.match(skill, /Do not bypass DRM/i)
})
