export type ModelRequirement = 'ready-keyless' | 'ready-key' | 'needs-key' | 'needs-download' | 'needs-account-id' | 'retired' | 'paid'
export interface ModelSyncPlan { requirement: ModelRequirement; provider: string; action: string; badges: string[] }
const KEYLESS = new Set(['ovh','kilo','jarvisclaw','blockrun','vlmrun','flm','vireonix','pollinations','aihorde','ollama','lmstudio','vllm','llamacpp','localai','jan','koboldcpp','custom'])
const LOCAL = new Set(['ollama','lmstudio','vllm','llamacpp','localai','jan','koboldcpp','local'])
export function badgesForModel(id: string, label = ''): string[] {
  const provider = id.split('/')[0] ?? ''
  const text = `${id} ${label}`.toLowerCase(); const badges: string[] = []
  if (KEYLESS.has(provider) && !LOCAL.has(provider)) badges.push('No-key','No-signup')
  if (LOCAL.has(provider)) badges.push('Local')
  if (/:free\b|free \(| free\b/.test(text)) badges.push('Free')
  if (/abliterated|uncensored|dolphin|hermes|wizardlm|mythomax/.test(text)) badges.push('Uncensored')
  if (/abliterated/.test(text)) badges.push('Abliterated')
  if (/\[apache\]|apache-2/.test(text)) badges.push('Apache-2.0')
  if (/\[mit\]/.test(text)) badges.push('MIT')
  if (provider === 'vireonix') badges.push('⚠ trains on prompts — non-sensitive only')
  if (provider === 'kilo') badges.push('⚠ may train on prompts')
  if (provider === 'flm') badges.push('⚠ privacy unknown')
  if (provider === 'sambanova' || provider === 'zai') badges.push('Paid — not free')
  if (provider === 'github') badges.push('Retired 2026-07-30')
  if (provider === 'mistral') badges.push('Paid API — no free tier')
  if (provider === 'aihorde') badges.push('⚠ volunteer hardware — non-sensitive only')
  if (provider === 'nebius') badges.push('Builder credit · 90 days · possible card hold')
  if (provider === 'vercel') badges.push('$5/mo free credit · payment method required')
  if (provider === 'hanzo') badges.push('$5 trial credit · no card')
  if (provider === 'infercom') badges.push('€5 credit · 90 days · no card')
  if (provider === 'regolo') badges.push('30-day trial · 1M tokens/day · no card')
  if (provider === 'ai21') badges.push('$10 trial · 7 days · evaluation only')
  return [...new Set(badges)]
}
export function planModelSync(id: string, opts: { hasKey?: boolean; installedLocal?: string[]; cloudflareAccountId?: string } = {}): ModelSyncPlan {
  const provider = id.split('/')[0] ?? ''; const wire = id.slice(provider.length + 1)
  const badges = badgesForModel(id)
  if (provider === 'github') return { requirement:'retired', provider, action:'GitHub Models retired 2026-07-30 — pick another model', badges }
  if (provider === 'sambanova' || provider === 'zai') return { requirement:'paid', provider, action:'Paid provider (payment at signup) — key required, not free', badges }
  if (LOCAL.has(provider)) {
    const installed = (opts.installedLocal ?? []).some(m => m === wire || m.startsWith(`${wire}:`))
    return installed || provider !== 'ollama'
      ? { requirement:'ready-keyless', provider, action:'Local model ready', badges }
      : { requirement:'needs-download', provider, action:`Auto-pull ${wire} via Ollama`, badges }
  }
  if (KEYLESS.has(provider)) return { requirement:'ready-keyless', provider, action:'Keyless — ready instantly, auto-rotation on rate limit', badges }
  if (provider === 'cloudflare' && !opts.cloudflareAccountId) return { requirement:'needs-account-id', provider, action:'Add Cloudflare Account ID + token in Settings → Connection', badges }
  return opts.hasKey
    ? { requirement:'ready-key', provider, action:'Key saved — ready', badges }
    : { requirement:'needs-key', provider, action:`Add ${provider} API key in Settings → Connection`, badges }
}
