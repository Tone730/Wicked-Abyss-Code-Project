import { createHash, timingSafeEqual } from 'node:crypto'

const TRUSTED_INSTALLER_HOSTS = new Set([
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
])

/** GitHub release assets may redirect to GitHub's dedicated asset hosts only. */
export function isTrustedInstallerUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && TRUSTED_INSTALLER_HOSTS.has(url.hostname.toLowerCase())
  } catch {
    return false
  }
}

/** Verify a GitHub release asset digest before the installer is ever launched. */
export function verifySha256Digest(bytes: Uint8Array, digest: string | null | undefined): boolean {
  if (!digest || !/^sha256:[a-f0-9]{64}$/i.test(digest)) return false
  try {
    const expected = Buffer.from(digest.slice('sha256:'.length), 'hex')
    const actual = createHash('sha256').update(bytes).digest()
    return expected.length === actual.length && timingSafeEqual(expected, actual)
  } catch {
    return false
  }
}

/** Read a response incrementally and cancel as soon as its byte budget is exceeded. */
export async function readBoundedResponse(response: Response, maxBytes: number): Promise<Buffer> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid download size limit.')
  const declared = Number(response.headers.get('content-length') ?? 0)
  if (declared > maxBytes) {
    await response.body?.cancel()
    throw new Error('Installer download exceeds the allowed size.')
  }
  if (!response.body) throw new Error('Installer download has no response body.')
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new Error('Installer download exceeds the allowed size.')
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  if (total === 0) throw new Error('Installer download is empty.')
  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk)), total)
}

/** Parse the embedded build commit, including PowerShell's UTF-8 BOM output. */
export function parseBuildCommit(raw: string): string {
  try {
    const data = JSON.parse(raw.replace(/^\uFEFF/, '')) as { commit?: string }
    return (data.commit ?? '').trim()
  } catch {
    return ''
  }
}

/** Return the first actual line of a commit message. */
export function firstCommitMessageLine(message: string): string {
  return message.split('\n')[0] ?? ''
}

/** Keep the updater's installer asset selection consistent with published filenames. */
export function isInstallerAssetName(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}\.exe$/i.test(name)
}
