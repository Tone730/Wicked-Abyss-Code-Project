/**
 * No-install / instant models: verified keyless endpoints, free-tier hub,
 * in-app model guidance. Honest labels: no-key vs free-tier-key vs download.
 */

export interface InstantOption {
  name: string
  kind: 'no-key' | 'free-tier' | 'in-app-download' | 'local'
  detail: string
  limits: string
  privacy: string
}

export const INSTANT_OPTIONS: InstantOption[] = [
  {
    name: 'Pollinations (openai-fast etc.)', kind: 'no-key',
    detail: 'Keyless OpenAI-compatible endpoint, preconfigured. Verified responding anonymously during development.',
    limits: 'Rate-limited anonymous tier; model roster rotates',
    privacy: 'Third-party hosted; do not send secrets',
  },
  {
    name: 'OVHcloud / Kilo / BlockRun / JarvisClaw / VLM Run / flm / AI Horde (keyless)', kind: 'no-key',
    detail: 'Verified anonymous gateways preconfigured with paced auto-rotation on rate limits. Kilo free models may train on prompts; flm privacy unknown; AI Horde runs on volunteer hardware (non-sensitive, last lane); Vireonix trains on prompts (non-sensitive only, never auto-rotated).',
    limits: 'Per-IP/per-model caps; BlockRun capacity 429s rotate to next lane',
    privacy: 'Third-party hosted; no secrets or private code',
  },
  {
    name: 'WebLLM / WebGPU in-app models', kind: 'in-app-download',
    detail: 'Small Llama/Qwen/Phi/Gemma variants run inside Wicked Abyss via WebGPU; weights cached after first approved download, offline after.',
    limits: 'Download size shown before approval; small-model quality; needs WebGPU',
    privacy: 'Fully local after download',
  },
  {
    name: 'Transformers.js ONNX (CPU fallback)', kind: 'in-app-download',
    detail: 'CPU inference for small chat/embedding models when WebGPU unavailable.',
    limits: 'Slower; small models only; optional dependency, lazy-loaded',
    privacy: 'Fully local after download',
  },
  {
    name: 'Groq free tier', kind: 'free-tier',
    detail: 'Very fast Llama/Qwen/GPT-OSS; free API key from console.groq.com',
    limits: 'Daily/request rate limits on free tier',
    privacy: 'Groq hosted; check retention settings',
  },
  {
    name: 'OpenRouter free models', kind: 'free-tier',
    detail: ':free model variants with one key',
    limits: 'Low daily caps; some free models may train on data — labeled per model',
    privacy: 'Varies by underlying provider; read per-model policy',
  },
  {
    name: 'Google AI Studio (Gemini)', kind: 'free-tier',
    detail: 'Generous free quota, huge context',
    limits: 'Rate limits; free-tier data may be used for improvement',
    privacy: 'Free tier: prompts may be reviewed/used — label honestly',
  },
  {
    name: 'Cerebras (trial credit — payment method may be required; SambaNova/Z.ai paid at signup)', kind: 'free-tier',
    detail: 'Fast inference; not a standing free tier',
    limits: 'Rate/token caps',
    privacy: 'Hosted; check provider policy',
  },
  {
    name: 'Cloudflare Workers AI', kind: 'free-tier',
    detail: 'Daily free neuron allowance with account + token',
    limits: 'Daily allowance',
    privacy: 'Cloudflare hosted',
  },
  {
    name: 'GitHub Models (RETIRED 2026-07-30)', kind: 'free-tier',
    detail: 'Retired — do not sign up; preset kept for existing tokens only',
    limits: 'Closed to new customers',
    privacy: 'GitHub/Microsoft hosted',
  },
  {
    name: 'Cohere trial (Mistral API is paid — no free tier)', kind: 'free-tier',
    detail: 'Free experimentation keys',
    limits: 'Trial/rate caps',
    privacy: 'Hosted; check policy',
  },
  {
    name: 'Nebius / Vercel / Hanzo / Infercom / Regolo / AI21 (trial credits)', kind: 'free-tier',
    detail: 'Easy-signup credit lanes preconfigured: Nebius Builder $25/90d (possible card hold), Vercel $5/mo (payment method required), Hanzo $5 no card, Infercom €5/90d no card, Regolo 30-day 1M tokens/day no card, AI21 $10/7d evaluation only.',
    limits: 'Credits expire; check each label in the picker before signup',
    privacy: 'Hosted; Infercom/Regolo EU positioning',
  },
  {
    name: 'Ollama local models', kind: 'local',
    detail: 'One-click pull in DX tab; uncensored/abliterated GGUF via Models tab',
    limits: 'Your hardware; download sizes shown',
    privacy: 'Fully local',
  },
]

export async function instantHealth(): Promise<string> {
  const lines: string[] = []
  try {
    const res = await fetch('https://text.pollinations.ai/models', { signal: AbortSignal.timeout(20_000) })
    if (res.ok) {
      const data = await res.json() as { name: string; tier?: string }[]
      lines.push(`Pollinations: reachable, ${data.length} models listed (${data.slice(0, 8).map(m => `${m.name}[${m.tier ?? '?'}]`).join(', ')})`)
    } else {
      lines.push(`Pollinations: HTTP ${res.status}`)
    }
  } catch {
    lines.push('Pollinations: unreachable right now (local/free-tier options unaffected).')
  }
  lines.push('llm7.io checked during development: now usage-based paid tiers — not shipped as keyless.')
  lines.push('Recommended starter: Pollinations openai-fast (zero setup) → add Groq/Gemini free keys → Ollama local for privacy/uncensored.')
  return lines.join('\n')
}
