import path from 'node:path'
import { isPathInside } from './path-boundary'

/** Resolve an app asset only when its canonical target stays inside the packaged UI root. */
export function resolveInterfaceFilePath(root: string, pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname)
    const candidate = path.normalize(path.join(root, decoded))
    return isPathInside(candidate, root) ? candidate : null
  } catch {
    return null
  }
}
