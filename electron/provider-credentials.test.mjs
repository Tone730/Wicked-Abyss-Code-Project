import test from 'node:test'
import assert from 'node:assert/strict'
import { createProviderCredentialVault } from '../shared/provider-credentials.ts'

function fixture() {
  let stored = null
  const storage = {
    read: () => stored,
    write: value => { stored = value },
    remove: () => { stored = null },
  }
  const cipher = {
    encrypt: value => 'sealed:' + [...value].reverse().join(''),
    decrypt: value => {
      if (!value.startsWith('sealed:')) throw new Error('bad ciphertext')
      return [...value.slice(7)].reverse().join('')
    },
  }
  return { vault: createProviderCredentialVault(storage, cipher), storage }
}

test('provider credentials are encrypted at rest and isolated by provider', () => {
  const { vault, storage } = fixture()
  vault.set('openai', 'openai-secret-token')
  vault.set('anthropic', 'anthropic-secret-token')
  assert.equal(vault.get('openai'), 'openai-secret-token')
  assert.equal(vault.get('anthropic'), 'anthropic-secret-token')
  assert.equal(vault.get('gemini'), null)
  assert.ok(storage.read().startsWith('sealed:'))
  assert.doesNotMatch(storage.read(), /openai-secret-token|anthropic-secret-token/)
  assert.deepEqual(vault.list().filter(item => item.configured), [
    { provider: 'openai', configured: true, keyHint: 'oken' },
    { provider: 'anthropic', configured: true, keyHint: 'oken' },
  ])
})

test('removing one provider preserves other credentials and removing last clears storage', () => {
  const { vault, storage } = fixture()
  vault.set('openai', 'openai-secret-token')
  vault.set('xai', 'xai-secret-token')
  vault.set('openai', null)
  assert.equal(vault.get('openai'), null)
  assert.equal(vault.get('xai'), 'xai-secret-token')
  vault.set('xai', null)
  assert.equal(storage.read(), null)
})

test('invalid providers, short keys, control characters, and oversized keys are rejected', () => {
  const { vault } = fixture()
  assert.throws(() => vault.get('not-a-provider'), /Unsupported/)
  assert.throws(() => vault.set('openai', 'short'), /8–4096/)
  assert.throws(() => vault.set('openai', 'valid-key\nwith-line-break'), /printable/)
  assert.throws(() => vault.set('openai', 'x'.repeat(4097)), /8–4096/)
})

test('corrupt ciphertext is rejected without exposing its contents', () => {
  const { vault, storage } = fixture()
  storage.write('not-encrypted-secret')
  assert.throws(() => vault.get('openai'), /could not be decrypted/)
})
