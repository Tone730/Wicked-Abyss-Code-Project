import assert from 'node:assert/strict'
import test from 'node:test'
import { parseReviewerVerdict } from './reviewer-verdict.ts'

const steps = [{ tool: 'read_file', summary: 'src/main.ts' }]
const invalid = 'Reviewer did not provide a valid final verdict.'

test('accepts a single approval on the final line', () => {
  const result = parseReviewerVerdict('Reviewed the changes.\nNo issues found.\nVEREDICTO: APROBADO', steps, invalid)
  assert.equal(result.verdict, 'ok')
  assert.equal(result.report, 'Reviewed the changes.\nNo issues found.')
  assert.equal(result.steps, steps)
})

test('accepts a correction verdict on the final line', () => {
  const result = parseReviewerVerdict('Found a bug.\nVEREDICTO: CORREGIR', steps, invalid)
  assert.equal(result.verdict, 'fix')
  assert.equal(result.report, 'Found a bug.')
})

test('rejects a missing, misspelled, or non-final verdict', () => {
  for (const response of [
    'Looks good.',
    'VEREDICTO: APROVADO',
    'VEREDICTO: APROBADO\nMore commentary after the verdict.',
  ]) {
    assert.equal(parseReviewerVerdict(response, steps, invalid).verdict, 'error', response)
  }
})

test('rejects duplicate verdicts, including an approval followed by correction', () => {
  const response = 'VEREDICTO: APROBADO\nVEREDICTO: CORREGIR'
  assert.equal(parseReviewerVerdict(response, steps, invalid).verdict, 'error')
})

test('rejects quoted or embedded approval text', () => {
  for (const response of [
    '> VEREDICTO: APROBADO',
    'The text says VEREDICTO: APROBADO',
    '`VEREDICTO: APROBADO`',
  ]) {
    assert.equal(parseReviewerVerdict(response, steps, invalid).verdict, 'error', response)
  }
})

test('uses a fallback report for an empty response and handles whitespace', () => {
  assert.equal(parseReviewerVerdict('', steps, invalid).report, invalid)
  assert.equal(parseReviewerVerdict('  \n  ', steps, invalid).verdict, 'error')
  assert.equal(parseReviewerVerdict('Summary.\r\nVEREDICTO: APROBADO\r\n', steps, invalid).verdict, 'ok')
})
