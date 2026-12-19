import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { findTool, runTool } from './tools.ts'

async function withWorkspace(fn) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-network-case-'))
  try { await fn(workspace) } finally { await fs.rm(workspace, { recursive: true, force: true }) }
}

async function invoke(name, input, workspace) {
  const tool = findTool(name)
  assert.ok(tool, 'tool ' + name + ' is registered')
  return runTool(tool, input, { workspace, signal: new AbortController().signal, onOutput() {} })
}

const sample = {
  id: 'dns-review-01',
  title: 'DNS investigation',
  source_file_name: 'sample.pcapng',
  source_sha256: 'a'.repeat(64),
  source_size_bytes: 4096,
  imported_at: '2026-12-12T12:00:00.000Z',
  packet_count: 12,
  summary: 'Observed a DNS lookup followed by expected HTTPS traffic.',
  timeline: '12:00:01 DNS query example.test\\n12:00:02 TLS connection to resolved endpoint',
  analyst_notes: 'Confirm the endpoint against the known-good application baseline.',
}

test('saves a reusable metadata-only network case with capture provenance', async () => {
  await withWorkspace(async workspace => {
    const result = await invoke('save_network_investigation_case', sample, workspace)
    assert.match(result.text, /Saved network investigation case dns-review-01/)
    const dir = path.join(workspace, '.wicked/network-cases/dns-review-01')
    const record = JSON.parse(await fs.readFile(path.join(dir, 'case.json'), 'utf8'))
    const report = await fs.readFile(path.join(dir, 'report.md'), 'utf8')
    assert.equal(record.source.sha256, sample.source_sha256)
    assert.equal(record.source.sizeBytes, 4096)
    assert.equal(record.packetCount, 12)
    assert.match(report, /Observed a DNS lookup/)
    assert.match(report, /No packet payloads or original PCAP/)
    assert.deepEqual((await fs.readdir(dir)).sort(), ['case.json', 'report.md'])
  })
})

test('refuses duplicate ids, traversal ids, and malformed provenance', async () => {
  await withWorkspace(async workspace => {
    await invoke('save_network_investigation_case', sample, workspace)
    const duplicate = await invoke('save_network_investigation_case', sample, workspace)
    assert.equal(duplicate.isError, true)
    assert.match(duplicate.text, /already exists/)
    const traversal = await invoke('save_network_investigation_case', { ...sample, id: '../escape' }, workspace)
    assert.equal(traversal.isError, true)
    const invalidHash = await invoke('save_network_investigation_case', { ...sample, id: 'dns-review-02', source_sha256: 'not-a-hash' }, workspace)
    assert.equal(invalidHash.isError, true)
  })
})

test('lists saved network cases and rejects a case root symlink escaping the workspace', async () => {
  await withWorkspace(async workspace => {
    await invoke('save_network_investigation_case', sample, workspace)
    const listed = await invoke('list_network_investigation_cases', {}, workspace)
    assert.match(listed.text, /Network investigation cases: 1/)
    assert.match(listed.text, /DNS investigation \[dns-review-01\]/)
  })
  await withWorkspace(async workspace => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-network-outside-'))
    try {
      await fs.mkdir(path.join(workspace, '.wicked'))
      await fs.symlink(outside, path.join(workspace, '.wicked/network-cases'), 'dir')
      const result = await invoke('list_network_investigation_cases', {}, workspace)
      assert.equal(result.isError, true)
      assert.match(result.text, /real directory inside the workspace/)
    } finally { await fs.rm(outside, { recursive: true, force: true }) }
  })
})
