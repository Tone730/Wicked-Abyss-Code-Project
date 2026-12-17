export interface ProjectLinePosition {
  line: number
  offset: number
  totalLines: number
}

/** Resolve a one-based line number to a UTF-16 textarea offset. */
export function getProjectLinePosition(content: string, requestedLine: number): ProjectLinePosition {
  const lines = content.split('\n')
  const candidate = Number.isFinite(requestedLine) ? Math.floor(requestedLine) : 1
  const line = Math.min(Math.max(1, candidate), lines.length)
  const offset = lines.slice(0, line - 1).reduce((total, value) => total + value.length + 1, 0)
  return { line, offset, totalLines: lines.length }
}
