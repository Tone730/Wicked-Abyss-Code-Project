export const PROVIDER_CREDENTIAL_IDS = [
  'deepseek',
  'openai',
  'anthropic',
  'gemini',
  'xai',
  'openai-compatible',
] as const

export type ProviderCredentialId = typeof PROVIDER_CREDENTIAL_IDS[number]

export interface ProviderCredentialSummary {
  provider: ProviderCredentialId
  configured: boolean
  keyHint: string | null
}

export interface CredentialCipher {
  encrypt(plaintext: string): string
  decrypt(ciphertext: string): string
}

export interface CredentialStorage {
  read(): string | null
  write(ciphertext: string): void
  remove(): void
}

/**
 * Creates an encrypted, provider-isolated credential vault.
 * The storage adapter receives ciphertext only; plaintext exists only in memory.
 */
export function createProviderCredentialVault(storage: CredentialStorage, cipher: CredentialCipher) {
  const validProvider = (value: string): value is ProviderCredentialId =>
    (PROVIDER_CREDENTIAL_IDS as readonly string[]).includes(value)

  function readAll(): Partial<Record<ProviderCredentialId, string>> {
    const ciphertext = storage.read()
    if (!ciphertext) return {}
    let parsed: unknown
    try {
      parsed = JSON.parse(cipher.decrypt(ciphertext))
    } catch {
      throw new Error('Provider credentials could not be decrypted or were corrupted.')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Provider credential vault has an invalid format.')
    }
    const record = parsed as { version?: unknown; credentials?: unknown }
    if (record.version !== 1 || !record.credentials || typeof record.credentials !== 'object' || Array.isArray(record.credentials)) {
      throw new Error('Provider credential vault has an unsupported format.')
    }
    const credentials: Partial<Record<ProviderCredentialId, string>> = {}
    for (const [provider, value] of Object.entries(record.credentials)) {
      if (!validProvider(provider) || typeof value !== 'string' || value.length < 8 || value.length > 4096 || /[\u0000-\u001f\u007f]/u.test(value)) continue
      credentials[provider] = value
    }
    return credentials
  }

  function writeAll(credentials: Partial<Record<ProviderCredentialId, string>>): void {
    if (Object.keys(credentials).length === 0) {
      storage.remove()
      return
    }
    const plaintext = JSON.stringify({ version: 1, credentials })
    storage.write(cipher.encrypt(plaintext))
  }

  return {
    get(provider: ProviderCredentialId): string | null {
      if (!validProvider(provider)) throw new Error('Unsupported AI provider.')
      return readAll()[provider] ?? null
    },
    set(provider: ProviderCredentialId, key: string | null): void {
      if (!validProvider(provider)) throw new Error('Unsupported AI provider.')
      const credentials = readAll()
      if (key === null) {
        delete credentials[provider]
      } else {
        const normalized = key.trim()
        if (normalized.length < 8 || normalized.length > 4096 || /[\u0000-\u001f\u007f]/u.test(normalized)) {
          throw new Error('API credentials must be 8–4096 printable characters.')
        }
        credentials[provider] = normalized
      }
      writeAll(credentials)
    },
    list(): ProviderCredentialSummary[] {
      const credentials = readAll()
      return PROVIDER_CREDENTIAL_IDS.map(provider => {
        const key = credentials[provider] ?? null
        return { provider, configured: Boolean(key), keyHint: key ? key.slice(-4) : null }
      })
    },
  }
}
