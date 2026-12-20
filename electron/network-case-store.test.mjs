import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { appendNetworkCaseNote, exportNetworkCasePackage, listNetworkCases, readNetworkCase, saveNetworkCase, verifyNetworkCase } from './network-case-store.ts'

async function withTemp(fn) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-network-store-'))
  try { await fn(root) } finally { await fs.rm(root, { recursive: true, force: true }) }
}

const input = {
  id: 'case-2026-01',
  title: 'Gateway traffic review',
  sourceFileName: 'office.pcapng',
  sourceSha256: 'b'.repeat(64),
  sourceSizeBytes: 8192,
  sourceModifiedAt: '2026-12-12T11:00:00.000Z',
  importedAt: '2026-12-12T11:02:00.000Z',
  packetCount: 25,
  summary: 'Observed routine DNS and TLS metadata in the bounded sample.',
  timeline: '11:00:01 DNS query service.example.test\n11:00:02 TLS session to resolved endpoint',
  analystNotes: 'Compare the destination with the approved service inventory.',
}

test('persists case metadata and a readable report without raw capture bytes', async () => {
  await withTemp(async userData => {
    const saved = await saveNetworkCase(userData, input)
    assert.equal(saved.id, input.id)
    const folder = path.join(userData, 'network-investigation-cases', input.id)
    const record = JSON.parse(await fs.readFile(path.join(folder, 'case.json'), 'utf8'))
    const report = await fs.readFile(path.join(folder, 'report.md'), 'utf8')
    assert.equal(record.source.sha256, input.sourceSha256)
    assert.equal(record.source.sizeBytes, input.sourceSizeBytes)
    assert.equal(record.packetCount, 25)
    assert.match(report, /Observed routine DNS and TLS metadata/)
    assert.match(report, /No packet payloads or original PCAP/)
    assert.deepEqual((await fs.readdir(folder)).sort(), ['case.json', 'integrity.json', 'report.md'])
    assert.equal((await listNetworkCases(userData)).length, 1)
  })
})

test('does not overwrite duplicate cases and validates ids, hashes, and sizes', async () => {
  await withTemp(async userData => {
    await saveNetworkCase(userData, input)
    await assert.rejects(saveNetworkCase(userData, input), /already exists/)
    await assert.rejects(saveNetworkCase(userData, { ...input, id: '../escape' }), /Invalid network case id/)
    await assert.rejects(saveNetworkCase(userData, { ...input, id: 'case-2026-02', sourceSha256: 'bad' }), /SHA-256/)
    await assert.rejects(saveNetworkCase(userData, { ...input, id: 'case-2026-03', sourceSizeBytes: -1 }), /Source size/)
    await assert.rejects(fs.access(path.join(userData, 'escape')))
  })
})

test('rejects a storage root symlink and skips unsafe case entries', async () => {
  await withTemp(async userData => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-network-outside-'))
    try {
      await fs.symlink(outside, path.join(userData, 'network-investigation-cases'), 'dir')
      await assert.rejects(listNetworkCases(userData), /real directory inside app data/)
      await assert.rejects(saveNetworkCase(userData, input), /real directory inside app data/)
    } finally { await fs.rm(outside, { recursive: true, force: true }) }
  })
})


test('opens saved cases, appends dated notes, verifies hashes, and exports a complete metadata package', async () => {
  await withTemp(async userData => {
    await saveNetworkCase(userData, input)
    const opened = await readNetworkCase(userData, input.id)
    assert.equal(opened.title, input.title)
    assert.match(opened.report, /Evidence timeline/)
    const appended = await appendNetworkCaseNote(userData, input.id, 'Confirmed with the system owner.')
    assert.match(appended.analystNotes, /Confirmed with the system owner/)
    assert.match(appended.report, /Confirmed with the system owner/)
    const verified = await verifyNetworkCase(userData, input.id)
    assert.equal(verified.valid, true)
    assert.equal(verified.checks.find(item => item.name === 'Append-only analyst note log')?.entries, 1)
    const exported = await exportNetworkCasePackage(userData, input.id)
    const bundle = JSON.parse(exported.content)
    assert.equal(bundle.case.id, input.id)
    assert.equal(bundle.appendedNotes.length, 1)
    assert.match(bundle.packageScope, /Original PCAP/)
    assert.match(exported.fileName, /network-case-case-/)
  })
})

test('detects tampering with saved case report content', async () => {
  await withTemp(async userData => {
    await saveNetworkCase(userData, input)
    const reportPath = path.join(userData, 'network-investigation-cases', input.id, 'report.md')
    await fs.appendFile(reportPath, '\\nTampered after save.\\n')
    const verified = await verifyNetworkCase(userData, input.id)
    assert.equal(verified.valid, false)
    assert.equal(verified.checks.find(item => item.name === 'Report SHA-256')?.valid, false)
  })
})

test('rejects invalid appended notes and unsafe case identifiers on read', async () => {
  await withTemp(async userData => {
    await saveNetworkCase(userData, input)
    await assert.rejects(appendNetworkCaseNote(userData, input.id, '   '), /note of 1/)
    await assert.rejects(readNetworkCase(userData, '../escape'), /Invalid network case id/)
    await assert.rejects(exportNetworkCasePackage(userData, '../escape'), /Invalid network case id/)
  })
})
