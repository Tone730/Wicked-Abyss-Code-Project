import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { appendDesktopAuditRecord, readDesktopAuditRecords } from './desktop-control-audit.ts'

async function temporaryDirectory() {
  return fs.mkdtemp(path.join(os.tmpdir(), 'wicked-desktop-audit-'))
}

const record = (requestId, outcome = 'completed') => ({
  timestamp: 1_800_000_000_000,
  requestId,
  action: 'click',
  outcome,
})

test('creates a durable minimal audit record', async () => {
  const dir = await temporaryDirectory()
  const file = path.join(dir, 'audit.jsonl')
  await appendDesktopAuditRecord(file, record('req-1'))
  assert.deepEqual(await readDesktopAuditRecords(file), [record('req-1')])
})

test('drops arbitrary fields so typed text and command payloads are never persisted', async () => {
  const dir = await temporaryDirectory()
  const file = path.join(dir, 'audit.jsonl')
  await appendDesktopAuditRecord(file, { ...record('req-2'), typedText: 'secret', command: 'whoami' })
  const raw = await fs.readFile(file, 'utf8')
  assert.equal(raw.includes('secret'), false)
  assert.equal(raw.includes('whoami'), false)
  assert.deepEqual(await readDesktopAuditRecords(file), [record('req-2')])
})

test('rejects invalid actions, outcomes, timestamps, and request identifiers', async () => {
  const dir = await temporaryDirectory()
  const file = path.join(dir, 'audit.jsonl')
  for (const bad of [
    { ...record('x'), action: 'execute-shell' },
    { ...record('x'), outcome: 'maybe' },
    { ...record('x'), timestamp: Infinity },
    { ...record(' '), requestId: ' ' },
    { ...record('x'), requestId: 'x'.repeat(201) },
  ]) await assert.rejects(appendDesktopAuditRecord(file, bad), /Invalid desktop audit record/)
})

test('serializes concurrent appends without losing records', async () => {
  const dir = await temporaryDirectory()
  const file = path.join(dir, 'audit.jsonl')
  await Promise.all(Array.from({ length: 40 }, (_, i) => appendDesktopAuditRecord(file, record(`req-${i}`))))
  assert.equal((await readDesktopAuditRecords(file)).length, 40)
})

test('bounds retained history to the newest 2,000 records', async () => {
  const dir = await temporaryDirectory()
  const file = path.join(dir, 'audit.jsonl')
  for (let i = 0; i < 2_005; i++) await appendDesktopAuditRecord(file, record(`req-${i}`))
  const records = await readDesktopAuditRecords(file)
  assert.equal(records.length, 2_000)
  assert.equal(records[0].requestId, 'req-5')
  assert.equal(records.at(-1).requestId, 'req-2004')
})

test('rejects symlink targets and oversized existing logs', async () => {
  const dir = await temporaryDirectory()
  const target = path.join(dir, 'target.jsonl')
  const link = path.join(dir, 'link.jsonl')
  await fs.writeFile(target, '')
  await fs.symlink(target, link)
  await assert.rejects(appendDesktopAuditRecord(link, record('symlink')), /regular file/)
  const large = path.join(dir, 'large.jsonl')
  await fs.writeFile(large, 'x'.repeat(1024 * 1024 + 1))
  await assert.rejects(appendDesktopAuditRecord(large, record('large')), /size limit/)
  assert.deepEqual(await readDesktopAuditRecords(large), [])
})
