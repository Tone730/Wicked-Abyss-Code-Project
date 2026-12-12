import path from 'node:path'

export async function resolve(specifier, context, nextResolve) {
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier)) {
    try {
      return await nextResolve(specifier + '.ts', context)
    } catch {
      // Fall through so Node can produce its normal resolution error.
    }
  }
  return nextResolve(specifier, context)
}
