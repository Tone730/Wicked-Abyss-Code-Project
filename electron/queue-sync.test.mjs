import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { enqueue, moveQueued, nextQueued, removeQueued, sendNowQueued } from '../shared/queue.ts'
import { badgesForModel, planModelSync } from '../shared/model-sync.ts'
import { chunkContent, placeholderProblems, writeFileChunked } from './chunked-write.ts'
import { PROVIDERS, providerCatalog } from './providers.ts'

const input = text => ({ text, attachments: [] })
test('queue: order, reorder, send-now, remove', () => {
  let q = enqueue(enqueue(enqueue([], input('a')), input('b')), input('c'))
  assert.equal(nextQueued(q).input.text, 'a')
  q = moveQueued(q, q[2].id, -1); assert.deepEqual(q.map(x => x.input.text), ['a','c','b'])
  q = sendNowQueued(q, q[2].id); assert.deepEqual(q.map(x => x.input.text), ['b','a','c'])
  q = removeQueued(q, q[0].id); assert.deepEqual(q.map(x => x.input.text), ['a','c'])
})
test('model sync: keyless instant, key, download, retired, paid', () => {
  assert.equal(planModelSync('blockrun/nvidia/nemotron-3.5-lightning').requirement, 'ready-keyless')
  assert.equal(planModelSync('groq/openai/gpt-oss-120b').requirement, 'needs-key')
  assert.equal(planModelSync('groq/openai/gpt-oss-120b', { hasKey: true }).requirement, 'ready-key')
  assert.equal(planModelSync('ollama/wicked730').requirement, 'needs-download')
  assert.equal(planModelSync('ollama/wicked730', { installedLocal: ['wicked730:latest'] }).requirement, 'ready-keyless')
  assert.equal(planModelSync('github/openai/gpt-5').requirement, 'retired')
  assert.equal(planModelSync('zai/glm-4.7').requirement, 'paid')
  assert.ok(badgesForModel('vireonix/auto').some(b => b.includes('trains')))
  assert.ok(badgesForModel('kilo/kilo-auto/free').includes('No-key'))
})
test('chunked write: large content verified, placeholders flagged', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wicked-'))
  const file = path.join(dir, 'index.html')
  const content = '<html>' + 'x'.repeat(200_000) + '</html>'
  const result = await writeFileChunked(file, content)
  assert.equal(fs.readFileSync(file, 'utf8'), content)
  assert.ok(result.chunks > 1 && result.sha256.length === 64)
  assert.ok(chunkContent(content).join('') === content)
  assert.ok(placeholderProblems('TODO finish this').length > 0)
})
test('labels: keyless lanes present, honest paid/retired labels, badges', () => {
  const ids = PROVIDERS.map(p => p.id)
  for (const id of ['ovh','kilo','blockrun','vlmrun','flm','vireonix','jarvisclaw','pollinations']) assert.ok(ids.includes(id), id)
  const label = id => PROVIDERS.find(p => p.id === id).label
  assert.match(label('sambanova'), /not free/i); assert.match(label('zai'), /not free/i)
  assert.match(label('github'), /retired/i); assert.match(label('mistral'), /no free tier/i)
  assert.match(label('vireonix'), /trains on prompts/i)
  const catalog = providerCatalog()
  assert.ok(catalog.filter(m => m.id.startsWith('ovh/')).length >= 20)
  assert.ok(catalog.filter(m => m.id.startsWith('kilo/')).length >= 14)
  assert.ok(catalog.filter(m => m.id.startsWith('blockrun/')).length >= 9)
  assert.ok(catalog.find(m => m.id === 'blockrun/nvidia/nemotron-3.5-lightning').badges.includes('No-signup'))
})
