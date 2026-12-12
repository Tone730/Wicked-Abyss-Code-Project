/** Pure helpers shared by local model discovery and startup validation. */
export const LOCAL_MODEL_PREFIX = 'local/'

export function isCandidateModelFile(name: string, isFile: boolean): boolean {
  return isFile && name.toLowerCase().endsWith('.gguf') && !/mmproj|imatrix/i.test(name)
}

export function isUsableModelFile(size: number): boolean {
  return Number.isSafeInteger(size) && size > 0
}

/** Return the GGUF filename for a local model ID, or null if the ID is unsafe. */
export function localModelFileName(model: string): string | null {
  if (!model.startsWith(LOCAL_MODEL_PREFIX)) return null
  const name = model.slice(LOCAL_MODEL_PREFIX.length)
  if (!name || name === '.' || name === '..' || /[\\/\0]/.test(name) || name.includes('..')) return null
  return name.toLowerCase().endsWith('.gguf') ? null : `${name}.gguf`
}
