/** Community model leads are deliberately separate from installable GGUF entries. */
export interface CommunityModelCandidate {
  id: string
  name: string
  baseFamily: string
  parameters: string
  style: 'Abliterated' | 'Uncensored'
  repository: string
  notes: string
  status: 'discovery-only'
}

export const COMMUNITY_MODEL_CANDIDATES: CommunityModelCandidate[] = [
  {
    id: 'community/qwen38-27b-abliterated',
    name: 'Huihui Qwen 3.8 27B Abliterated',
    baseFamily: 'Qwen 3.8 27B',
    parameters: '27B',
    style: 'Abliterated',
    repository: 'https://huggingface.co/huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF',
    notes: 'Popular large Qwen-family candidate. Inspect quantization variants and context/runtime requirements on the model card.',
    status: 'discovery-only',
  },
  {
    id: 'community/qwen4-35b-a3b-uncensored',
    name: 'Qwen4 35B A3B Uncensored',
    baseFamily: 'Qwen4 35B A3B',
    parameters: '35B total · 3B active',
    style: 'Uncensored',
    repository: 'https://huggingface.co/OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF',
    notes: 'Mixture-of-experts candidate. Active parameter count is not a substitute for total weight storage or runtime memory.',
    status: 'discovery-only',
  },
  {
    id: 'community/deepseek-v4-flash-abliterated',
    name: 'Huihui DeepSeek V4 Flash Abliterated',
    baseFamily: 'DeepSeek V4 Flash',
    parameters: 'Model-card dependent',
    style: 'Abliterated',
    repository: 'https://huggingface.co/huihui-ai/Huihui-DeepSeek-V4-Flash-abliterated-ds4-GGUF',
    notes: 'Community modification of a DeepSeek-family model. Verify architecture support and exact quantization before considering local installation.',
    status: 'discovery-only',
  },
  {
    id: 'community/qwen38-flash-next-abliterated',
    name: 'Huihui Qwen 3.8 Flash Next Abliterated v2',
    baseFamily: 'Qwen 3.8 Flash Next',
    parameters: 'Model-card dependent',
    style: 'Abliterated',
    repository: 'https://huggingface.co/huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF',
    notes: 'Smaller Flash-family discovery lead; confirm exact parameter count, quantization, and required llama.cpp build on the upstream card.',
    status: 'discovery-only',
  },
]

export function searchCommunityModels(query: string): CommunityModelCandidate[] {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) return [...COMMUNITY_MODEL_CANDIDATES]
  return COMMUNITY_MODEL_CANDIDATES.filter(candidate =>
    [candidate.name, candidate.baseFamily, candidate.parameters, candidate.style, candidate.repository]
      .some(value => value.toLocaleLowerCase().includes(normalized)),
  )
}
