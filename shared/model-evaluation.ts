/** Reproducible, local-first model evaluation records. No model is downloaded or run by this module. */
export interface ModelEvaluationRecord {
  modelId: string
  revision: string
  quantization: string
  runtime: string
  hardware: string
  promptSetId: string
  promptSetVersion: string
  sampling: { temperature: number; topP: number; maxTokens: number }
  startedAt: string
  metrics: {
    timeToFirstTokenMs?: number
    tokensPerSecond?: number
    peakMemoryMb?: number
    errorRate?: number
  }
  scores: Record<string, number>
  notes?: string
}

export interface EvaluationValidation {
  ok: boolean
  errors: string[]
}

const nonEmpty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0

export function validateModelEvaluationRecord(value: unknown): EvaluationValidation {
  const errors: string[] = []
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: ['record must be an object'] }
  }
  const record = value as Partial<ModelEvaluationRecord>
  for (const field of ['modelId', 'revision', 'quantization', 'runtime', 'hardware', 'promptSetId', 'promptSetVersion'] as const) {
    if (!nonEmpty(record[field])) errors.push(`${field} must be a non-empty string`)
  }
  if (!nonEmpty(record.startedAt) || Number.isNaN(Date.parse(record.startedAt))) {
    errors.push('startedAt must be a valid ISO-compatible date string')
  }
  const sampling = record.sampling
  if (!sampling || !Number.isFinite(sampling.temperature) || sampling.temperature < 0 ||
      !Number.isFinite(sampling.topP) || sampling.topP <= 0 || sampling.topP > 1 ||
      !Number.isInteger(sampling.maxTokens) || sampling.maxTokens <= 0) {
    errors.push('sampling must include temperature >= 0, topP in (0, 1], and positive integer maxTokens')
  }
  const metrics = record.metrics ?? {}
  for (const [name, metric] of Object.entries(metrics)) {
    if (!['timeToFirstTokenMs', 'tokensPerSecond', 'peakMemoryMb', 'errorRate'].includes(name)) {
      errors.push(`unsupported metric: ${name}`)
    } else if (typeof metric !== 'number' || !Number.isFinite(metric) || metric < 0) {
      errors.push(`${name} must be a finite non-negative number`)
    }
  }
  if (typeof record.scores !== 'object' || record.scores === null || Array.isArray(record.scores)) {
    errors.push('scores must be a named numeric score map')
  } else {
    for (const [name, score] of Object.entries(record.scores)) {
      if (!name.trim() || typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
        errors.push(`score "${name}" must be a number from 0 to 100`)
      }
    }
  }
  return { ok: errors.length === 0, errors }
}
