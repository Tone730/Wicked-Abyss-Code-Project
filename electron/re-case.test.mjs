import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { findTool, runTool } from './tools.ts'

async function withWorkspace(fn) {
  const workspace = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-re-case-'))
  try {
    await fs.writeFile(path.join(workspace, 'sample.bin'), Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
    await fn(workspace)
  } finally {
    await fs.rm(workspace, { recursive: true, force: true })
  }
}

async function invoke(name, input, workspace) {
  const tool = findTool(name)
  assert.ok(tool, `tool ${name} is registered`)
  return runTool(tool, input, { workspace, signal: new AbortController().signal, onOutput() {} })
}

test('creates a persistent reverse-engineering case without changing its source', async () => {
  await withWorkspace(async workspace => {
    const source = path.join(workspace, 'sample.bin')
    const before = await fs.readFile(source)
    const result = await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    assert.match(result.text, /Created reverse-engineering case/)
    const metadata = JSON.parse(await fs.readFile(path.join(workspace, '.wicked/re-cases/sample-analysis/case.json'), 'utf8'))
    assert.equal(metadata.source.path, 'sample.bin')
    assert.equal(metadata.source.sizeBytes, 4)
    assert.equal(metadata.source.sha256, createHash('sha256').update(before).digest('hex'))
    assert.equal(metadata.summary, 'Initial static review.')
    assert.match(await fs.readFile(path.join(workspace, '.wicked/re-cases/sample-analysis/notes.md'), 'utf8'), /## Notes/)
    assert.deepEqual(await fs.readFile(source), before)
  })
})

test('appends case notes and reads the accumulated report', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    await invoke('add_re_case_note', { id: 'sample-analysis', kind: 'finding', note: 'Found a valid ELF magic value.' }, workspace)
    await invoke('add_re_case_note', { id: 'sample-analysis', note: 'Check architecture next.' }, workspace)
    const result = await invoke('read_re_case', { id: 'sample-analysis' }, workspace)
    assert.match(result.text, /Found a valid ELF magic value/)
    assert.match(result.text, /Check architecture next/)
    assert.match(result.text, /FINDING/)
    assert.match(result.text, /OBSERVATION/)
  })
})

test('refuses duplicate case ids and traversal ids', async () => {
  await withWorkspace(async workspace => {
    const input = { id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.' }
    await invoke('create_re_case', input, workspace)
    const duplicate = await invoke('create_re_case', input, workspace)
    assert.equal(duplicate.isError, true)
    const traversal = await invoke('read_re_case', { id: '../outside' }, workspace)
    assert.equal(traversal.isError, true)
  })
})

test('refuses source paths outside the workspace', async () => {
  await withWorkspace(async workspace => {
    const result = await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: path.join(os.tmpdir(), 'outside.bin'), summary: 'No outside reads.',
    }, workspace)
    assert.equal(result.isError, true)
  })
})


test('rejects source symlinks that resolve outside the workspace', async () => {
  await withWorkspace(async workspace => {
    const outside = path.join(os.tmpdir(), `wicked-outside-${process.pid}.bin`)
    await fs.writeFile(outside, Buffer.from([1, 2, 3]))
    try {
      await fs.symlink(outside, path.join(workspace, 'linked.bin'))
      const result = await invoke('create_re_case', {
        id: 'linked-analysis', title: 'Linked source', source_path: 'linked.bin', summary: 'Must remain inside.',
      }, workspace)
      assert.equal(result.isError, true)
      assert.match(result.text, /external symlink targets/)
    } finally {
      await fs.rm(outside, { force: true })
    }
  })
})


test('rejects case folders redirected outside the workspace', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    const caseDirectory = path.join(workspace, '.wicked/re-cases/sample-analysis')
    const externalDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-external-case-'))
    const displacedDirectory = path.join(workspace, 'case-backup')
    try {
      await fs.rename(caseDirectory, displacedDirectory)
      await fs.symlink(externalDirectory, caseDirectory, 'dir')
      const read = await invoke('read_re_case', { id: 'sample-analysis' }, workspace)
      assert.equal(read.isError, true)
      assert.match(read.text, /inside the workspace/)
    } finally {
      await fs.rm(caseDirectory, { recursive: true, force: true })
      await fs.rename(displacedDirectory, caseDirectory).catch(() => {})
      await fs.rm(externalDirectory, { recursive: true, force: true })
    }
  })
})

test('verifies source integrity and detects changed source bytes', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    const intact = await invoke('verify_re_case_source', { id: 'sample-analysis' }, workspace)
    assert.match(intact.text, /integrity for case sample-analysis: MATCH/)
    await fs.writeFile(path.join(workspace, 'sample.bin'), Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00]))
    const changed = await invoke('verify_re_case_source', { id: 'sample-analysis' }, workspace)
    assert.match(changed.text, /integrity for case sample-analysis: MISMATCH/)
    assert.match(changed.text, /source content has changed/)
  })
})

test('exports a Markdown case report without overwriting existing files', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    await invoke('add_re_case_note', {
      id: 'sample-analysis', kind: 'finding', note: 'Found a stable header signature.',
    }, workspace)
    const output = path.join(workspace, 'reports/sample-analysis.md')
    const exported = await invoke('export_re_case_report', {
      id: 'sample-analysis', output_path: 'reports/sample-analysis.md',
    }, workspace)
    assert.match(exported.text, /Exported case report/)
    const report = await fs.readFile(output, 'utf8')
    assert.match(report, /# Sample analysis/)
    assert.match(report, /Initial static review/)
    assert.match(report, /Found a stable header signature/)
    const duplicate = await invoke('export_re_case_report', {
      id: 'sample-analysis', output_path: 'reports/sample-analysis.md',
    }, workspace)
    assert.equal(duplicate.isError, true)
    assert.match(duplicate.text, /already exists/)
  })
})


test('lists reverse-engineering cases with provenance and stable ordering', async () => {
  await withWorkspace(async workspace => {
    const first = { id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.' }
    await invoke('create_re_case', first, workspace)
    await invoke('create_re_case', {
      id: 'second-analysis', title: 'Second analysis', source_path: 'sample.bin', summary: 'Follow-up review.',
    }, workspace)
    const result = await invoke('list_re_cases', {}, workspace)
    assert.match(result.text, /Reverse-engineering cases: 2/)
    assert.ok(result.text.includes('Sample analysis [sample-analysis]'))
    assert.ok(result.text.includes('Second analysis [second-analysis]'))
    assert.match(result.text, /SHA-256:/)
    assert.match(result.text, /Use read_re_case, verify_re_case_source/)
  })
})

test('returns an empty inventory and rejects a case root symlink escaping the workspace', async () => {
  await withWorkspace(async workspace => {
    const empty = await invoke('list_re_cases', {}, workspace)
    assert.match(empty.text, /No reverse-engineering cases/)
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'wicked-re-cases-outside-'))
    try {
      await fs.mkdir(path.join(workspace, '.wicked'))
      await fs.symlink(outside, path.join(workspace, '.wicked/re-cases'), 'dir')
      const unsafe = await invoke('list_re_cases', {}, workspace)
      assert.equal(unsafe.isError, true)
      assert.match(unsafe.text, /real directory inside the workspace/)
    } finally {
      await fs.rm(outside, { recursive: true, force: true })
    }
  })
})


test('runs a provenance-gated static dossier and stores it inside the case', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    const result = await invoke('analyze_re_case', { id: 'sample-analysis', max_strings: 10 }, workspace)
    assert.match(result.text, /Provenance: SHA-256 MATCH/)
    const report = await fs.readFile(path.join(workspace, '.wicked/re-cases/sample-analysis/analysis.md'), 'utf8')
    assert.match(report, /Case analysis: Sample analysis/)
    assert.match(report, /Provenance check: SHA-256 MATCH/)
    assert.match(report, /Reverse-engineering reconstruction dossier/)
    const duplicate = await invoke('analyze_re_case', { id: 'sample-analysis' }, workspace)
    assert.equal(duplicate.isError, true)
    assert.match(duplicate.text, /no existing report was overwritten/)
  })
})

test('blocks dossier generation when case source provenance no longer matches', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'sample-analysis', title: 'Sample analysis', source_path: 'sample.bin', summary: 'Initial static review.',
    }, workspace)
    await fs.writeFile(path.join(workspace, 'sample.bin'), Buffer.from([1, 2, 3, 4, 5]))
    const result = await invoke('analyze_re_case', { id: 'sample-analysis' }, workspace)
    assert.equal(result.isError, true)
    assert.match(result.text, /does not match its SHA-256 provenance/)
    await assert.rejects(fs.access(path.join(workspace, '.wicked/re-cases/sample-analysis/analysis.md')))
  })
})


test('captures a bounded reverse-engineering tool inventory in the case metadata', async () => {
  await withWorkspace(async workspace => {
    await invoke('create_re_case', {
      id: 'tool-inventory', title: 'Tool inventory', source_path: 'sample.bin', summary: 'Record analysis environment.',
    }, workspace)
    const sourceBefore = await fs.readFile(path.join(workspace, 'sample.bin'))
    const result = await invoke('capture_re_tool_inventory', { id: 'tool-inventory' }, workspace)
    assert.match(result.text, /Captured reverse-engineering tool inventory/)
    assert.match(result.text, /Executable presence only/)
    const metadata = JSON.parse(await fs.readFile(path.join(workspace, '.wicked/re-cases/tool-inventory/case.json'), 'utf8'))
    assert.equal(metadata.toolInventory.length, 1)
    const snapshot = metadata.toolInventory[0]
    assert.equal(snapshot.detectionOnly, true)
    assert.ok(Number.isFinite(Date.parse(snapshot.capturedAt)))
    assert.deepEqual(snapshot.tools.map(item => item.id), ['dnspyex', 'detect-it-easy', 'x64dbg', 'system-informer', 'binary-ninja', 'ghidra', 'ida'])
    assert.ok(snapshot.tools.every(item => Array.isArray(item.limitations)))
    assert.match(snapshot.safety, /No tool was launched/)
    assert.deepEqual(await fs.readFile(path.join(workspace, 'sample.bin')), sourceBefore)
  })
})

test('refuses to capture an inventory for a missing case', async () => {
  await withWorkspace(async workspace => {
    const result = await invoke('capture_re_tool_inventory', { id: 'missing-case' }, workspace)
    assert.equal(result.isError, true)
    assert.match(result.text, /case not found/i)
  })
})
