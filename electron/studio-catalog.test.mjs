import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIOS, STUDIO_STATUS_LABEL } from '../src/studios/catalog.ts'

test('studio catalog has unique stable IDs and truthful status labels', () => {
  const ids = STUDIOS.map(studio => studio.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const studio of STUDIOS) assert.ok(STUDIO_STATUS_LABEL[studio.status], studio.id)
})

test('reverse engineering studio describes implemented offline analysis without claiming external integrations', () => {
  const studio = STUDIOS.find(item => item.id === 'reverse-engineering')
  assert.ok(studio)
  assert.equal(studio.status, 'foundation')
  assert.match(studio.capabilities.join(' '), /PE, ELF, and Mach-O/)
  assert.match(studio.capabilities.join(' '), /read-only Ghidra and IDA installation discovery/i)
  assert.match(studio.launchPrompt, /Do not execute samples/)
  assert.match(studio.launchPrompt, /Detect Ghidra and IDA only through their read-only discovery helpers/)
})

test('defensive security studio describes available evidence workflow and explicit limits', () => {
  const studio = STUDIOS.find(item => item.id === 'defensive-security')
  assert.ok(studio)
  assert.equal(studio.status, 'foundation')
  assert.match(studio.capabilities.join(' '), /PCAP\/PCAPNG/)
  assert.match(studio.launchPrompt, /Never execute unknown samples/)
  assert.match(studio.launchPrompt, /YARA\/Sigma authoring.*unavailable/)
})

test('reverse engineering studio does not claim IDA launch or scripting integration before verification', () => { const studio = STUDIOS.find(item => item.id === 'reverse-engineering'); assert.ok(studio); assert.match(studio.launchPrompt, /read-only discovery helpers/); assert.match(studio.capabilities.join(' '), /opt-in official Hex-Rays IDA MCP connector preset/); })

test('IDA MCP capability is described as opt-in and not a connected live adapter', () => {
  const studio = STUDIOS.find(item => item.id === 'reverse-engineering')
  assert.ok(studio)
  assert.match(studio.capabilities.join(' '), /opt-in official Hex-Rays IDA MCP connector preset/)
  assert.match(studio.capabilities.join(' '), /live analysis adapter requires user prerequisites/)
  assert.match(studio.launchPrompt, /explicit opt-in/)
  assert.match(studio.launchPrompt, /mcp_test succeeds/)
})


test('API Engineering studio is experimental and accurately separates bundled guidance from installed integrations', () => {
  const studio = STUDIOS.find(item => item.id === 'api-engineering')
  assert.ok(studio)
  assert.equal(studio.status, 'experimental')
  assert.match(studio.capabilities.join(' '), /API Anything/)
  assert.match(studio.capabilities.join(' '), /HAR\/mitmproxy capture curation/)
  assert.match(studio.launchPrompt, /Treat captures as secrets/)
  assert.match(studio.launchPrompt, /do not claim optional CLIs are installed/)
})

test('API Engineering advertises native offline HAR conversion with explicit redaction', () => {
  const studio = STUDIOS.find(item => item.id === 'api-engineering')
  assert.ok(studio)
  assert.match(studio.capabilities.join(' '), /Native offline HAR-to-OpenAPI/)
  assert.match(studio.launchPrompt, /har_to_openapi/)
  assert.match(studio.launchPrompt, /without replaying requests/)
})

test('API Engineering advertises offline OpenAPI structural validation', () => {
  const studio = STUDIOS.find(item => item.id === 'api-engineering')
  assert.ok(studio)
  assert.match(studio.capabilities.join(' '), /OpenAPI 3.0\/3.1 structural validation/)
  assert.match(studio.launchPrompt, /validate_openapi_json/)
})
