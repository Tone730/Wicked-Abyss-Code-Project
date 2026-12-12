import path from 'node:path'

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'electron') {
    const mock = [
      "export const app = { getPath: name => name === 'documents' ? process.cwd() : process.env.TMPDIR || '/tmp', setPath() {}, isPackaged: false };",
      "export class WebContentsView {}",
      "export const session = {};",
      "export const shell = {};",
    ].join(' ')
    return { url: 'data:text/javascript,' + encodeURIComponent(mock), shortCircuit: true }
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && !path.extname(specifier)) {
    try {
      return await nextResolve(specifier + '.ts', context)
    } catch {
      // Fall through so Node can produce its normal resolution error.
    }
  }
  return nextResolve(specifier, context)
}
