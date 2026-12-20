import { safeStorage } from 'electron'
import fs from 'node:fs'
import { createProviderCredentialVault, type ProviderCredentialId } from '../shared/provider-credentials'
import { userPath, writeFileAtomic } from './paths'

const CREDENTIAL_FILE = () => userPath('provider-credentials.bin')

const vault = createProviderCredentialVault({
  read() {
    try { return fs.readFileSync(CREDENTIAL_FILE(), 'utf8') } catch { return null }
  },
  write(ciphertext) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS-backed credential encryption is not available on this computer.')
    }
    writeFileAtomic(CREDENTIAL_FILE(), ciphertext)
  },
  remove() {
    try { fs.rmSync(CREDENTIAL_FILE(), { force: true }) } catch { /* already absent */ }
  },
}, {
  encrypt(plaintext) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS-backed credential encryption is not available on this computer.')
    }
    return safeStorage.encryptString(plaintext).toString('base64')
  },
  decrypt(ciphertext) {
    if (!safeStorage.isEncryptionAvailable()) {
      throw new Error('OS-backed credential encryption is not available on this computer.')
    }
    return safeStorage.decryptString(Buffer.from(ciphertext, 'base64'))
  },
})

export function getProviderCredential(provider: ProviderCredentialId): string | null {
  return vault.get(provider)
}

export function setProviderCredential(provider: ProviderCredentialId, key: string | null): void {
  vault.set(provider, key)
}

export function listProviderCredentials() {
  return vault.list()
}
