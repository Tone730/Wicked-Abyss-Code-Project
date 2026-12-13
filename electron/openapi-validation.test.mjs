import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { validateOpenApiDocument } from '../shared/openapi-validation.ts'

test('validates a well-formed OpenAPI 3.0 draft', () => {
  const result = validateOpenApiDocument({
    openapi: '3.0.3', info: { title: 'Example', version: '1.0.0' },
    servers: [{ url: 'https://example.test' }],
    paths: { '/users/{id}': { get: { operationId: 'getUser', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'OK' } } } } },
  })
  assert.equal(result.valid, true)
  assert.equal(result.operations, 1)
  assert.equal(result.diagnostics.length, 0)
})

test('reports missing path parameters, responses, and duplicate operation IDs', () => {
  const result = validateOpenApiDocument({
    openapi: '3.1.0', info: { title: 'Example', version: '1' },
    paths: {
      '/users/{id}': { get: { operationId: 'same', responses: {} } },
      '/teams/{id}': { get: { operationId: 'same', responses: { '200': { description: 'OK' } }, parameters: [{ name: 'id', in: 'path', required: false }] } },
    },
  })
  assert.equal(result.valid, false)
  assert.ok(result.diagnostics.some(item => /Missing required path parameter/.test(item.message)))
  assert.ok(result.diagnostics.some(item => /at least one response/.test(item.message)))
  assert.ok(result.diagnostics.some(item => /unique/.test(item.message)))
  assert.ok(result.diagnostics.some(item => /required: true/.test(item.message)))
})

test('rejects invalid document roots and unsupported versions', () => {
  assert.equal(validateOpenApiDocument(null).valid, false)
  const result = validateOpenApiDocument({ openapi: '2.0', info: {}, paths: {} })
  assert.equal(result.valid, false)
  assert.ok(result.diagnostics.some(item => item.location === 'openapi'))
})

test('validator tool is registered and remains offline with workspace bounds', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'electron', 'tools.ts'), 'utf8')
  assert.match(source, /name: 'validate_openapi_json'/)
  assert.match(source, /5 \* 1024 \* 1024/)
  assert.match(source, /validateOpenApiDocument/)
})

test('accepts path parameters declared at path-item level', () => {
  const result = validateOpenApiDocument({
    openapi: '3.0.3', info: { title: 'Example', version: '1' },
    paths: { '/users/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      get: { operationId: 'getUser', responses: { '200': { description: 'OK' } } },
    } },
  })
  assert.equal(result.valid, true)
})
