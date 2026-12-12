/** Pure helpers shared by local model discovery and startup validation. */
export const LOCAL_MODEL_PREFIX = 'local/'

export type LocalStartupFailureKind = 'memory' | 'hardware' | 'option' | 'model' | 'unknown'

/** Classify llama.cpp startup output without exposing raw logs as a verdict. */
export function localStartupFailureKind(logText: string): LocalStartupFailureKind {
  const value = logText.toLowerCase()
  if (/out of memory|cuda.*alloc|failed to allocate|not enough memory|bad_alloc/.test(value)) return 'memory'
  if (/unsupported.*(instruction|cpu)|illegal instruction|no kernel image|(?:cpu|processor|hardware).{0,40}\\bavx(?:2|512)?\\b/.test(value)) return 'hardware'
  if (/unknown argument|unrecognized option|invalid argument/.test(value)) return 'option'
  if (/failed to load model|invalid.*gguf|gguf.*(invalid|corrupt)|unsupported model/.test(value)) return 'model'
  return 'unknown'
}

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
