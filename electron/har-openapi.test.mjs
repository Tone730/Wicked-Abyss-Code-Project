import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { analyzeHarToOpenApi } from '../shared/har-openapi.ts'

test('HAR conversion builds a conservative OpenAPI draft and normalizes identifiers', () => {
  const result = analyzeHarToOpenApi({ log: { entries: [
    { request: { method: 'GET', url: 'https://example.test/api/users/123?active=true' }, response: { status: 200, headers: [{ name: 'content-type', value: 'application/json' }] } },
    { request: { method: 'GET', url: 'https://example.test/api/users/456?active=false' }, response: { status: 200 } },
    { request: { method: 'POST', url: 'https://example.test/api/users', postData: { text: '{"email":"private@example.test"}' } }, response: { status: 201 } },
  ] } }, 'Example API')
  assert.equal(result.operations, 2)
  assert.equal(result.spec.openapi, '3.0.3')
  assert.ok(result.spec.paths['/api/users/{id}'].get)
  assert.equal(result.spec.paths['/api/users/{id}'].get['x-har-sample-count'], 2)
  assert.match(result.warnings.join(' '), /Request body samples/)
  assert.equal(JSON.stringify(result.spec).includes('private@example.test'), false)
})

test('HAR conversion excludes credential values and sensitive query parameter names', () => {
  const result = analyzeHarToOpenApi({ log: { entries: [{
    request: { method: 'GET', url: 'https://example.test/private?api_key=secret&limit=5', headers: [{ name: 'Authorization', value: 'Bearer secret' }] },
    response: { status: 200 },
  }] } })
  const serialized = JSON.stringify(result.spec)
  assert.equal(serialized.includes('secret'), false)
  assert.equal(serialized.includes('api_key'), false)
  assert.match(result.warnings.join(' '), /Authentication/)
  assert.match(result.warnings.join(' '), /Sensitive query/)
})

test('HAR conversion rejects invalid input and oversized captures', () => {
  assert.throws(() => analyzeHarToOpenApi({}), /valid HAR/)
  assert.throws(() => analyzeHarToOpenApi({ log: { entries: Array(10001).fill({}) } }), /10,000/)
})

test('path parameter names remain unique when multiple URL segments are normalized', () => {
  const result = analyzeHarToOpenApi({ log: { entries: [{ request: { method: 'GET', url: 'https://example.test/orgs/12/users/34' }, response: { status: 200 } }] } })
  const operation = result.spec.paths['/orgs/{id}/users/{id2}'].get
  assert.deepEqual(operation.parameters.filter(item => item.in === 'path').map(item => item.name), ['id', 'id2'])
})

test('native HAR tool is registered with workspace size and path checks', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'electron', 'tools.ts'), 'utf8')
  assert.match(source, /name: 'har_to_openapi'/)
  assert.match(source, /25 \* 1024 \* 1024/)
  assert.match(source, /harToOpenApi/)
  assert.match(source, /different file from the original HAR capture/)
})
