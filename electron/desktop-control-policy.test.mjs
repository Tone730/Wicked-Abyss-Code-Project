import assert from 'node:assert/strict'
import test from 'node:test'
import { decideDesktopPermission, DesktopApprovalLedger } from './desktop-control-policy.ts'

const enabled = { enabled: true, sessionApproved: true }

test('desktop control is disabled by default', () => {
  const result = decideDesktopPermission('capture-screen', { enabled: false, sessionApproved: false })
  assert.equal(result.allowed, false)
  assert.match(result.reason, /disabled/)
})

test('screen capture always requires fresh per-action approval', () => {
  const result = decideDesktopPermission('capture-screen', enabled)
  assert.equal(result.allowed, false)
  assert.equal(result.approval, 'per-action')
})

test('mouse and keyboard actions cannot inherit a session grant', () => {
  for (const action of ['move-pointer', 'click', 'type-text', 'press-key', 'scroll']) {
    const result = decideDesktopPermission(action, enabled)
    assert.equal(result.allowed, false, action)
    assert.equal(result.approval, 'per-action', action)
  }
})

test('starting a process always requires fresh per-action approval', () => {
  const result = decideDesktopPermission('start-process', enabled)
  assert.equal(result.allowed, false)
  assert.equal(result.approval, 'per-action')
})

test('emergency stop blocks all actions except stopping a process', () => {
  const context = { ...enabled, emergencyStopped: true }
  for (const action of ['capture-screen', 'move-pointer', 'click', 'type-text', 'press-key', 'scroll', 'start-process']) {
    assert.equal(decideDesktopPermission(action, context).allowed, false, action)
  }
  assert.equal(decideDesktopPermission('stop-process', context).allowed, true)
})

test('stop-process is always permitted as a containment action', () => {
  assert.equal(decideDesktopPermission('stop-process', { enabled: false, sessionApproved: false }).allowed, true)
})


test('approval tickets are bound to a request and one action', () => {
  const ledger = new DesktopApprovalLedger()
  ledger.issue('request-1', 'click', 1_000)
  assert.equal(ledger.consume('request-1', 'click', 1_001), true)
  assert.equal(ledger.consume('request-1', 'click', 1_002), false)
})

test('an action mismatch burns the ticket instead of allowing replay', () => {
  const ledger = new DesktopApprovalLedger()
  ledger.issue('request-2', 'type-text', 1_000)
  assert.equal(ledger.consume('request-2', 'click', 1_001), false)
  assert.equal(ledger.consume('request-2', 'type-text', 1_002), false)
})

test('expired approval tickets are rejected and consumed', () => {
  const ledger = new DesktopApprovalLedger(1_000)
  ledger.issue('request-3', 'capture-screen', 5_000)
  assert.equal(ledger.consume('request-3', 'capture-screen', 6_001), false)
  assert.equal(ledger.size, 0)
})

test('duplicate request IDs cannot mint multiple tickets', () => {
  const ledger = new DesktopApprovalLedger()
  ledger.issue('request-4', 'click', 10_000)
  assert.throws(() => ledger.issue('request-4', 'press-key', 10_001), /already exists/)
})

test('tickets can be revoked and cleared during cancellation or emergency stop', () => {
  const ledger = new DesktopApprovalLedger()
  ledger.issue('request-5', 'click', 1_000)
  assert.equal(ledger.revoke('request-5'), true)
  ledger.issue('request-6', 'scroll', 1_000)
  ledger.clear()
  assert.equal(ledger.size, 0)
  assert.equal(ledger.consume('request-6', 'scroll', 1_001), false)
})

test('approval lifetime is bounded to prevent stale grants', () => {
  assert.throws(() => new DesktopApprovalLedger(0), /lifetime/)
  assert.throws(() => new DesktopApprovalLedger(120_001), /lifetime/)
})

test('invalid actions and timestamps cannot create approval tickets', () => {
  const ledger = new DesktopApprovalLedger()
  assert.throws(() => ledger.issue('request-7', 'not-a-desktop-action', 1_000), /valid desktop action/)
  assert.throws(() => ledger.issue('request-8', 'click', Number.NaN), /timestamp/)
})

test('non-finite consumption timestamps fail closed and burn the ticket', () => {
  const ledger = new DesktopApprovalLedger()
  ledger.issue('request-9', 'click', 1_000)
  assert.equal(ledger.consume('request-9', 'click', Number.NaN), false)
  assert.equal(ledger.consume('request-9', 'click', 1_001), false)
})
