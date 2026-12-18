import test from 'node:test'
import assert from 'node:assert/strict'
import { officialIdaMcpServerConfig } from '../shared/ida-mcp.ts'

test('official IDA MCP preset uses the Hex-Rays stdio server without installing or launching it', () => {
  assert.deepEqual(officialIdaMcpServerConfig(), {
    command: 'uvx',
    args: ['--exclude-newer=1s', 'ida-mcp', 'stdio', '--agent=wicked-ai'],
    enabled: true,
  })
})

test('IDA MCP agent label is normalized and bounded', () => {
  const config = officialIdaMcpServerConfig(' Wicked AI / Desktop ')
  assert.equal(config.args.at(-1), '--agent=wicked-ai---desktop')
  assert.ok(config.args.at(-1).length <= 55)
})

test('IDA MCP preset never includes an API key, remote URL, or shell command string', () => {
  const config = officialIdaMcpServerConfig()
  assert.equal(config.command, 'uvx')
  assert.equal('url' in config, false)
  assert.equal(config.args.some(arg => /token|password|secret/i.test(arg)), false)
})
