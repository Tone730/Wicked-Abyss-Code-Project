/**
 * Uncensored/abliterated model hub: live Hugging Face discovery (verified
 * repos only), GGUF quant browsing, model cards, abliteration helper for
 * open weights Rafael controls.
 */

export interface HfModel {
  id: string
  downloads: number
  likes: number
  pipeline: string
  gguf: boolean
  updated: string
}

export async function hfSearch(query: string, limit = 25): Promise<HfModel[]> {
  const res = await fetch(
    `https://huggingface.co/api/models?search=${encodeURIComponent(query)}&sort=downloads&direction=-1&limit=${limit}`,
    { signal: AbortSignal.timeout(30_000) },
  )
  if (!res.ok) throw new Error(`Hugging Face ${res.status}`)
  const data = await res.json() as {
    id: string; downloads?: number; likes?: number
    pipeline_tag?: string; tags?: string[]; lastModified?: string
  }[]
  return data.map(model => ({
    id: model.id,
    downloads: model.downloads ?? 0,
    likes: model.likes ?? 0,
    pipeline: model.pipeline_tag ?? '',
    gguf: (model.tags ?? []).some(tag => tag.toLowerCase().includes('gguf'))
      || model.id.toLowerCase().includes('gguf'),
    updated: (model.lastModified ?? '').slice(0, 10),
  }))
}

export async function hfFiles(repo: string): Promise<string> {
  const res = await fetch(
    `https://huggingface.co/api/models/${repo.split('/').map(encodeURIComponent).join('/')}`,
    { signal: AbortSignal.timeout(30_000) },
  )
  if (!res.ok) throw new Error(`Hugging Face ${res.status}`)
  const data = await res.json() as {
    cardData?: { license?: string }
    siblings?: { rfilename: string }[]
    config?: { max_position_embeddings?: number }
  }
  const files = (data.siblings ?? []).map(s => s.rfilename)
  const gguf = files.filter(f => f.toLowerCase().endsWith('.gguf'))
  const lines = [
    `Repo: ${repo}`,
    `License: ${data.cardData?.license ?? 'see model card'}`,
    `Context: ${data.config?.max_position_embeddings ?? 'see model card'}`,
    '',
    gguf.length ? `GGUF quants (${gguf.length}):` : 'No GGUF files in this repo.',
    ...gguf.slice(0, 40).map(f => {
      const match = /(Q\d(?:_[A-Z0-9]+)?|IQ\d_[A-Z]+|F16|BF16)/i.exec(f)
      return `- ${f}${match ? ` [${match[1]}]` : ''}`
    }),
    '',
    'VRAM guidance: Q4 ≈ 0.6 GB per 1B params, Q5 ≈ 0.75, Q8 ≈ 1.1, F16 ≈ 2.2 (plus context).',
    `Run: ollama pull hf.co/${repo}  (or download GGUF for LM Studio / llama.cpp)`,
  ]
  return lines.join('\n')
}

export const MODEL_CARDS: {
  name: string; family: string; strengths: string; limits: string
  settings: string; run: string
}[] = [
  {
    name: 'Dolphin (various)', family: 'Dolphin / Llama / Mistral / Qwen',
    strengths: 'Uncensored general chat + coding, steerable system prompt',
    limits: 'Quality tracks base model size; smaller variants weak at tools',
    settings: 'temp 0.7, strong persona system prompt works well',
    run: 'ollama pull dolphin3 · dolphin-llama3 · dolphin-mixtral',
  },
  {
    name: 'Hermes / OpenHermes', family: 'Nous Hermes',
    strengths: 'Tool calling, structured output, agentic tasks',
    limits: 'Less roleplay-tuned than Dolphin/MythoMax',
    settings: 'temp 0.6 for tools, JSON mode friendly',
    run: 'ollama pull hermes3 · HF NousResearch repos',
  },
  {
    name: 'Huihui abliterated series', family: 'Qwen / DeepSeek / GLM abliterated',
    strengths: 'Refusal direction removed, base capability mostly preserved, GGUF available',
    limits: 'Community builds — check downloads/likes and card before trusting',
    settings: 'temp 0.7; keep system prompt direct',
    run: 'HF search "huihui abliterated" in this panel → GGUF → Ollama/LM Studio',
  },
  {
    name: 'WizardLM Uncensored / MythoMax / NeuralDaredevil', family: 'Classic uncensored',
    strengths: 'Roleplay/creative writing classics',
    limits: 'Older bases, shorter context, weaker coding',
    settings: 'temp 0.8-1.0 creative',
    run: 'ollama pull wizardlm-uncensored · HF GGUF repos',
  },
  {
    name: 'Midnight Miqu / Goliath', family: 'Large merges',
    strengths: 'High-quality long-form writing (large VRAM)',
    limits: '70B-120B class; needs serious GPU or heavy quant',
    settings: 'temp 0.8, long context',
    run: 'HF GGUF quants; check VRAM guidance first',
  },
  {
    name: 'Wicked730 (ours)', family: 'Wicked Abyss foundry',
    strengths: 'Built for Rafael: uncensored + abliterated, learns from everything',
    limits: 'In active development (PR AG foundry)',
    settings: 'Foundry presets',
    run: 'Model Foundry panel (PR AG)',
  },
]

export function abliterationGuide(): string {
  return [
    'Abliteration helper — for open weights you own/control, run locally:',
    '',
    '1. Check Python: python --version (3.10+ recommended), GPU with enough VRAM for the base model.',
    '2. Known open tooling (verify current repo before installing):',
    '   - github.com/Sumandora/remove-refusals-with-transformers',
    '   - github.com/jim-plus/llm-abliteration',
    '   - Heretic (automated abliteration) — search Hugging Face/GitHub for current release',
    '3. Typical flow: load base model → collect refusal-direction activations → orthogonalize → save → quantize GGUF → Ollama Modelfile.',
    '4. Evaluate: compare refusal rate + capability vs base (PR I benchmark harness), then add to catalog.',
    '5. Respect the base model license when sharing derivatives.',
    '',
    'Wicked Abyss does not bundle abliteration code; this is a guide + presets for your own models.',
  ].join('\n')
}
