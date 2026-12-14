import { createHash, timingSafeEqual } from 'node:crypto'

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
