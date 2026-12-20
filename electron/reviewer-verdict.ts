import type { VerifierStep } from '../shared/types'

export interface ReviewerVerdict {
  verdict: 'ok' | 'fix' | 'error'
  report: string
  steps: VerifierStep[]
}

/**
 * Fail-closed parser for the reviewer's final verdict.
 * Exactly one standalone verdict must be the final non-empty line.
 */
export function parseReviewerVerdict(text: string, steps: VerifierStep[], invalidReport: string): ReviewerVerdict {
  const lines = text.trim().split(/\r?\n/)
  const finalLine = lines.at(-1)?.trim() ?? ''
  const verdictPattern = /^VEREDICTO:\s*(APROBADO|CORREGIR)$/i
  const verdictLines = lines.filter(line => verdictPattern.test(line.trim()))
  const match = verdictLines.length === 1 ? verdictPattern.exec(finalLine) : null
  const report = (match ? lines.slice(0, -1) : lines).join('\n').trim()

  if (!match) {
    return { verdict: 'error', report: report || invalidReport, steps }
  }

  return { verdict: match[1]!.toUpperCase() === 'APROBADO' ? 'ok' : 'fix', report, steps }
}
