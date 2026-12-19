import assert from 'node:assert/strict'
import test from 'node:test'
import { decideDesktopPermission, isFreshDesktopApproval } from './desktop-control-policy.ts'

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

test('only explicit allow-once is accepted as a fresh approval', () => {
  assert.equal(isFreshDesktopApproval('allow-once'), true)
  assert.equal(isFreshDesktopApproval('allow'), true)
  assert.equal(isFreshDesktopApproval('allow-chat'), false)
  for (const value of ['allow-chat', 'deny', true, null, undefined]) {
    assert.equal(isFreshDesktopApproval(value), false)
  }
})

import { authorizeDesktopAction } from './desktop-control-policy.ts'

test('one-time approval authorizes exactly the requested action boundary', () => {
  const result = authorizeDesktopAction('click', enabled, 'allow')
  assert.equal(result.allowed, true)
  assert.equal(result.approval, 'per-action')
})

test('one-time approval cannot bypass disabled desktop control', () => {
  const result = authorizeDesktopAction('click', { enabled: false, sessionApproved: false }, 'allow-once')
  assert.equal(result.allowed, false)
})

test('one-time approval cannot bypass emergency stop', () => {
  const result = authorizeDesktopAction('click', { ...enabled, emergencyStopped: true }, 'allow-once')
  assert.equal(result.allowed, false)
})

test('one-time approval does not change the default deny decision', () => {
  assert.equal(authorizeDesktopAction('click', enabled, undefined).allowed, false)
})
