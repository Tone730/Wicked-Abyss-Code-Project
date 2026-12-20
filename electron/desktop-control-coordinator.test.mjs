import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { DesktopControlCoordinator } from './desktop-control-coordinator.ts'
import { readDesktopAuditRecords } from './desktop-control-audit.ts'

async function setup() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-desktop-coordinator-'))
  return {
    auditPath: path.join(directory, 'audit.jsonl'),
    coordinator: new DesktopControlCoordinator(path.join(directory, 'audit.jsonl'), 5_000),
  }
}

const enabled = { enabled: true, sessionApproved: true }

test('requests require a fresh action-specific decision', async () => {
  const { coordinator } = await setup()
  const result = await coordinator.request('capture-1', 'capture-screen', enabled, 10_000)
  assert.equal(result.status, 'approval-required')
  if (result.status === 'approval-required') {
    assert.equal(result.action, 'capture-screen')
    assert.match(result.reason, /private information/)
  }
})

test('untrusted action names and malformed permission contexts are rejected', async () => {
  const { coordinator } = await setup()
  await assert.rejects(
    coordinator.request('bad-action', 'run-command', enabled, 1_000),
    /valid desktop action/
  )
  await assert.rejects(
    coordinator.request('bad-context', 'click', { enabled: 'yes', sessionApproved: true }, 1_000),
    /valid desktop permission context/
  )
})

test('disabled desktop control is blocked and audited', async () => {
  const { coordinator, auditPath } = await setup()
  const result = await coordinator.request('click-1', 'click', { enabled: false, sessionApproved: false })
  assert.equal(result.status, 'blocked')
  assert.equal((await readDesktopAuditRecords(auditPath))[0]?.outcome, 'blocked')
})

test('a session grant never bypasses per-action approval', async () => {
  const { coordinator } = await setup()
  const result = await coordinator.request('key-1', 'press-key', enabled)
  assert.equal(result.status, 'approval-required')
})

test('approval is bound to the exact action and is one-use', async () => {
  const { coordinator } = await setup()
  await coordinator.request('click-1', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('click-1', 'type-text', true, 1_100), false)
  assert.equal(await coordinator.decide('click-1', 'click', true, 1_100), false)
})

test('an invalid approval action cannot mint or retain a grant', async () => {
  const { coordinator } = await setup()
  await coordinator.request('invalid-decision', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('invalid-decision', 'run-command', true, 1_100), false)
  assert.equal(await coordinator.consumeApproval('invalid-decision', 'click', 1_200), false)
})

test('audit persistence failure revokes the newly issued approval ticket', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-desktop-coordinator-audit-failure-'))
  const auditPath = path.join(directory, 'audit-directory')
  await fs.mkdir(auditPath)
  const coordinator = new DesktopControlCoordinator(auditPath, 5_000)
  await coordinator.request('audit-failure', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('audit-failure', 'click', true, 1_100), false)
  assert.equal(await coordinator.consumeApproval('audit-failure', 'click', 1_200), false)
})

test('denial does not mint an execution grant', async () => {
  const { coordinator } = await setup()
  await coordinator.request('click-2', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('click-2', 'click', false, 1_100), false)
  assert.equal(await coordinator.consumeApproval('click-2', 'click', 1_200), false)
})

test('approved ticket is consumed before execution and cannot be replayed', async () => {
  const { coordinator, auditPath } = await setup()
  await coordinator.request('type-1', 'type-text', enabled, 1_000)
  assert.equal(await coordinator.decide('type-1', 'type-text', true, 1_100), true)
  assert.equal(await coordinator.consumeApproval('type-1', 'type-text', 1_200), true)
  assert.equal(await coordinator.consumeApproval('type-1', 'type-text', 1_201), false)
  assert.equal(await coordinator.recordResult('type-1', 'type-text', true, 1_300), true)
  assert.equal(await coordinator.recordResult('type-1', 'type-text', true, 1_301), false)
  const outcomes = (await readDesktopAuditRecords(auditPath)).map(item => item.outcome)
  assert.deepEqual(outcomes, ['approved', 'blocked', 'completed'])
})

test('generic chat grant strings cannot be used as an approval decision', async () => {
  const { coordinator } = await setup()
  await coordinator.request('click-3', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('click-3', 'click', 'allow-chat', 1_100), false)
  assert.equal(await coordinator.consumeApproval('click-3', 'click', 1_200), false)
})

test('expired pending approval cannot create a ticket', async () => {
  const { coordinator } = await setup()
  await coordinator.request('click-4', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('click-4', 'click', true, 6_001), false)
  assert.equal(await coordinator.consumeApproval('click-4', 'click', 6_002), false)
})

test('cancellation revokes pending and approved tickets', async () => {
  const { coordinator } = await setup()
  await coordinator.request('click-5', 'click', enabled, 1_000)
  assert.equal(await coordinator.cancel('click-5', 1_100), true)
  assert.equal(await coordinator.decide('click-5', 'click', true, 1_200), false)
  await coordinator.request('click-6', 'click', enabled, 2_000)
  assert.equal(await coordinator.decide('click-6', 'click', true, 2_100), true)
  assert.equal(await coordinator.cancel('click-6', 2_200), true)
  assert.equal(await coordinator.consumeApproval('click-6', 'click', 2_300), false)
})

test('cancellation does not erase tracking for an action already in flight', async () => {
  const { coordinator, auditPath } = await setup()
  await coordinator.request('running-1', 'click', enabled, 1_000)
  assert.equal(await coordinator.decide('running-1', 'click', true, 1_100), true)
  assert.equal(await coordinator.consumeApproval('running-1', 'click', 1_200), true)
  assert.equal(await coordinator.cancel('running-1', 1_250), false)
  assert.equal(await coordinator.recordResult('running-1', 'click', true, 1_300), true)
  const outcomes = (await readDesktopAuditRecords(auditPath)).map(item => item.outcome)
  assert.deepEqual(outcomes, ['approved', 'completed'])
})

test('emergency stop revokes queued grants, blocks new requests, and retains active execution tracking', async () => {
  const { coordinator, auditPath } = await setup()
  await coordinator.request('click-7', 'click', enabled, 1_000)
  await coordinator.request('key-7', 'press-key', enabled, 1_000)
  assert.equal(await coordinator.decide('key-7', 'press-key', true, 1_100), true)
  assert.equal(await coordinator.consumeApproval('key-7', 'press-key', 1_150), true)
  await coordinator.emergencyStop(1_200)
  assert.equal(coordinator.isEmergencyStopped(), true)
  assert.equal(await coordinator.consumeApproval('key-7', 'press-key', 1_300), false)
  assert.equal(await coordinator.recordResult('key-7', 'press-key', true, 1_350), true)
  assert.equal((await coordinator.request('click-8', 'click', enabled, 1_400)).status, 'blocked')
  const outcomes = (await readDesktopAuditRecords(auditPath)).map(item => item.outcome)
  assert.deepEqual(outcomes, ['approved', 'emergency-stop', 'emergency-stop', 'blocked', 'completed', 'blocked'])
})

test('process termination is surfaced only as a containment action', async () => {
  const { coordinator } = await setup()
  assert.deepEqual(
    await coordinator.request('stop-1', 'stop-process', { enabled: false, sessionApproved: false }),
    { status: 'containment-action', action: 'stop-process' }
  )
})

test('expired approval prompts are pruned before the queue capacity check', async () => {
  const { coordinator } = await setup()
  for (let index = 0; index < 100; index += 1) {
    const result = await coordinator.request(`queued-${index}`, 'click', enabled, 1_000)
    assert.equal(result.status, 'approval-required')
  }
  const admitted = await coordinator.request('after-expiry', 'capture-screen', enabled, 7_001)
  assert.equal(admitted.status, 'approval-required')
  assert.equal(await coordinator.decide('queued-0', 'click', true, 7_002), false)
})
