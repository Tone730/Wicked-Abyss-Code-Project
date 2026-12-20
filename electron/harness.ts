import { PROVIDERS } from './providers'
import { modelReady } from './settings'

/**
 * Universal model harness: any OpenAI-compatible endpoint tester, capability
 * probe, tool-call repair for weaker open models, free-model aggregator.
 */

export async function probeEndpoint(baseUrl: string, apiKey: string): Promise<string> {
  const base = baseUrl.replace(/\/$/, '')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (apiKey) headers.authorization = `Bearer ${apiKey}`
  const lines: string[] = [`Endpoint: ${base}`]
  try {
    const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(30_000) })
    if (res.ok) {
      const data = await res.json() as { data?: { id: string }[] }
      lines.push(`Models: ${(data.data ?? []).slice(0, 20).map(m => m.id).join(', ') || '(empty list)'}`)
    } else {
      lines.push(`GET /models: HTTP ${res.status}`)
    }
  } catch (error) {
    lines.push(`GET /models failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  const model = 'default'
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST', headers,
      body: JSON.stringify({
        model, max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }],
      }),
      signal: AbortSignal.timeout(60_000),
    })
    lines.push(res.ok
      ? 'Chat completions: OK (pick a real model id from the list above)'
      : `Chat completions: HTTP ${res.status} (often just needs a real model id)`)
  } catch (error) {
    lines.push(`Chat failed: ${error instanceof Error ? error.message : String(error)}`)
  }
  lines.push('Capabilities to verify per model: tool calling, vision, context length, JSON mode — test in Council/benchmark.')
  return lines.join('\n')
}

/** Repair common malformed tool calls from weaker open models. */
export function repairToolCall(raw: string): { name: string; args: Record<string, unknown> } | null {
  const text = raw.trim()
  const candidates = [
    text,
    text.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim(),
    text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1),
  ]
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>
      const name = String(parsed.name ?? parsed.tool ?? parsed.function ?? '')
      if (!name) continue
      let args = (parsed.arguments ?? parsed.args ?? parsed.parameters ?? {}) as unknown
      if (typeof args === 'string') {
        try { args = JSON.parse(args) } catch { args = { value: args } }
      }
      return { name, args: (args ?? {}) as Record<string, unknown> }
    } catch { /* try next */ }
  }
  const fnMatch = /([a-zA-Z_][\w]*)\s*\((\{[\s\S]*\})\)/.exec(text)
  if (fnMatch) {
    try {
      return { name: fnMatch[1] ?? '', args: JSON.parse(fnMatch[2] ?? '{}') as Record<string, unknown> }
    } catch { return null }
  }
  return null
}

export function freeAggregator(): string {
  const lines: string[] = ['Free/keyless models ready right now:']
  let count = 0
  for (const provider of PROVIDERS) {
    const ready = provider.models.filter(model => modelReady(`${provider.id}/${model.id}`))
    if (!ready.length) continue
    const badge = provider.keyless ? 'keyless' : 'free/keyed'
    lines.push(`\n${provider.label} [${badge}]`)
    for (const model of ready.slice(0, 12)) {
      lines.push(`- ${provider.id}/${model.id} — ${model.label}`)
      count += 1
    }
  }
  lines.push(`\n${count} ready models. Rotation/failover: fallback chain (Start panel) + router rules (Reach panel) + council context carry-over.`)
  return lines.join('\n')
}
