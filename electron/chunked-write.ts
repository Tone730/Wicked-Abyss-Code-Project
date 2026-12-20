import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
export const CHUNK_CHARS = 32_768
export function chunkContent(content: string, size = CHUNK_CHARS): string[] {
  if (!content) return ['']
  const chunks: string[] = []
  for (let i = 0; i < content.length; i += size) chunks.push(content.slice(i, i + size))
  return chunks
}
export function placeholderProblems(content: string): string[] {
  const out: string[] = []
  if (/\b(TODO|FIXME|PLACEHOLDER|Lorem ipsum)\b/i.test(content)) out.push('placeholder text')
  if (/<!--\s*(rest|remaining|continued)[^>]*-->/i.test(content)) out.push('continuation placeholder')
  if (/\.\.\.\s*$/.test(content.trim())) out.push('ends with truncation ellipsis')
  return out
}
export async function writeFileChunked(file: string, content: string): Promise<{ bytes: number; sha256: string; chunks: number; problems: string[] }> {
  await fs.promises.mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.wicked-tmp`
  const chunks = chunkContent(content)
  const handle = await fs.promises.open(tmp, 'w')
  try { for (const chunk of chunks) await handle.write(chunk, null, 'utf8'); await handle.sync() }
  finally { await handle.close() }
  // Verify completeness before replacing the real file; auto-repair by rewriting once on mismatch.
  let written = await fs.promises.readFile(tmp, 'utf8')
  if (written !== content) {
    await fs.promises.writeFile(tmp, content, 'utf8')
    written = await fs.promises.readFile(tmp, 'utf8')
    if (written !== content) { await fs.promises.rm(tmp, { force: true }); throw new Error(`Write verification failed for ${file}: content mismatch after repair`) }
  }
  await fs.promises.rename(tmp, file)
  const sha256 = crypto.createHash('sha256').update(content, 'utf8').digest('hex')
  return { bytes: Buffer.byteLength(content, 'utf8'), sha256, chunks: chunks.length, problems: placeholderProblems(content) }
}
