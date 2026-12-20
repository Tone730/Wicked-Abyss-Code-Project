import assert from 'node:assert/strict'
import { evaluateCommand, classifyShellCommand } from './operator-policy.ts'
import { createComputerUseController } from './computer-use.ts'
import { AcpAgentClient, createAcpLineDecoder, launchApprovedAcpAgent } from './acp-client.ts'
import { profileFor, estimateFit, recommendBackend } from './hardware-profiles.ts'

// operator policy tiers
assert.equal(evaluateCommand({ executable: 'git', args: ['status'], cwd: '/w', workspaceRoot: '/w', purpose: 'check' }).approval, 'none')
assert.equal(evaluateCommand({ executable: 'git', args: ['push'], cwd: '/w', workspaceRoot: '/w', purpose: 'ship' }).risk, 'network')
assert.equal(classifyShellCommand('rm -rf /important', '/w', '/w').allowed, false)
assert.equal(classifyShellCommand('npm install', '/w', '/w').approval, 'per-command')
assert.equal(classifyShellCommand('curl https://example.com --api-key abc', '/w', '/w').allowed, false)
assert.equal(classifyShellCommand('ls -la', '/w', '/w').risk, 'read')

// computer-use scopes + emergency stop
{
  const performed = []
  const host = {
    captureScreen: async () => 'png', accessibilityTree: async () => [],
    classify: async () => ({ requiresConfirmation: false }),
    perform: async a => { performed.push(a.kind); return 'ok' }, stop: async () => {},
  }
  const broker = { request: async () => true, confirmExternalAction: async () => false }
  const c = createComputerUseController(host, broker)
  assert.equal((await c.execute({ kind: 'screenshot' })).status, 'unavailable')
  await c.start(['screen-read'])
  assert.equal((await c.execute({ kind: 'screenshot' })).status, 'completed')
  assert.equal((await c.execute({ kind: 'click', x: 1, y: 2 })).status, 'denied')
  await c.grant('input-control'); await c.grant('external-actions')
  assert.equal((await c.execute({ kind: 'click', x: 1, y: 2 })).status, 'completed')
  assert.equal((await c.execute({ kind: 'purchase', target: 'x' })).status, 'denied') // confirm=false
  assert.equal((await c.execute({ kind: 'open-url', url: 'file:///etc/passwd' })).status, 'denied')
  assert.equal((await c.execute({ kind: 'emergency-stop' })).status, 'stopped')
  assert.deepEqual(performed, ['click'])
}

// ACP client over fake transport + decoder + exact-approval launcher
{
  const sent = []; const listeners = new Set()
  const transport = {
    send: m => sent.push(m),
    onMessage: l => { listeners.add(l); return () => listeners.delete(l) },
    onClose: () => () => {}, close: () => {},
  }
  const respond = (i, result) => { for (const l of listeners) l({ jsonrpc: '2.0', id: sent[i].id, result }) }
  const client = new AcpAgentClient(transport)
  const init = client.initialize()
  assert.equal(sent[0].method, 'initialize'); assert.equal(sent[0].params.protocolVersion, 2)
  respond(0, { protocolVersion: 2, capabilities: {}, info: { name: 'goose' } })
  await init
  const sess = client.newSession('/workspace/project'); respond(1, { sessionId: 's1' }); await sess
  const prompt = client.prompt('Review this.'); respond(2, { stopReason: 'end_turn' }); await prompt
  client.close()
  const msgs = []; const decode = createAcpLineDecoder(m => msgs.push(m))
  decode('{"jsonrpc":"2.0","id":1,'); decode('"result":{}}\n')
  assert.equal(msgs.length, 1)
  assert.throws(() => launchApprovedAcpAgent(
    { command: process.execPath, args: ['-e', '1'], cwd: process.cwd() },
    { command: process.execPath, args: ['-e', '2'], cwd: process.cwd() }), /exact/)
}

// hardware profiles / fit / backend
assert.equal(profileFor(12, 16).id, '12gb-baseline')
assert.equal(profileFor(null, 16).id, 'cpu-only')
assert.equal(estimateFit(30, 'Q4_K_M', 16384, 12, 16).fitsVram, false)
assert.equal(estimateFit(8, 'Q4', 8192, 12, 16).fitsVram, true)
assert.equal(recommendBackend('NVIDIA GeForce RTX 4070').backend, 'cuda')
assert.equal(recommendBackend('AMD Radeon RX 7800 XT').backend, 'vulkan')
assert.equal(recommendBackend(null).backend, 'cpu')

console.log('wickedcode-harvest.test.mjs: all assertions passed')
