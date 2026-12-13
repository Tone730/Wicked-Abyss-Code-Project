/** Community model leads are deliberately separate from installable GGUF entries. */
export interface CommunityModelCandidate {
  id: string
  name: string
  baseFamily: string
  parameters: string
  style: 'Abliterated' | 'Uncensored'
  repository: string
  notes: string
  licenseStatus: 'verify-upstream' | 'reported-upstream'
  licenseHint: string
  runtimeNotes: string
  sourceCheckedAt: string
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
    notes: 'Community abliterated derivative. Confirm the derivative repository license separately from the base model and inspect the exact file variant.',
    licenseStatus: 'verify-upstream',
    licenseHint: 'Base family reports Apache 2.0; derivative license must be checked on this repository.',
    runtimeNotes: 'GGUF variants differ. Some reported hybrid-attention variants require a non-stock llama.cpp fork; do not assume universal compatibility.',
    sourceCheckedAt: '2026-12-13',
    status: 'discovery-only',
  },
  {
    id: 'community/qwen4-35b-a3b-uncensored',
    name: 'Qwen4 35B A3B Uncensored',
    baseFamily: 'Qwen4 35B A3B',
    parameters: '35B-class MoE · 3B active (upstream metadata needs reconciliation)',
    style: 'Uncensored',
    repository: 'https://huggingface.co/OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF',
    notes: 'Community report describes 3B active parameters; repository metadata may report a different total. Treat parameter labels as provisional until the exact config and GGUF metadata agree.',
    licenseStatus: 'reported-upstream',
    licenseHint: 'Apache 2.0 is reported for the base family; verify the derivative card and redistribution terms.',
    runtimeNotes: 'Reported Q4_K_M file is roughly 36 GB, with larger Q6/Q8 variants. Separate vision projector and runtime-specific support may be required.',
    sourceCheckedAt: '2026-12-13',
    status: 'discovery-only',
  },
  {
    id: 'community/deepseek-v4-flash-abliterated',
    name: 'Huihui DeepSeek V4 Flash Abliterated',
    baseFamily: 'DeepSeek V4 Flash',
    parameters: 'Model-card dependent',
    style: 'Abliterated',
    repository: 'https://huggingface.co/huihui-ai/Huihui-DeepSeek-V4-Flash-abliterated-ds4-GGUF',
    notes: 'Community modification of a DeepSeek-family model. Check the repository for exact model lineage, license, and file revisions.',
    licenseStatus: 'verify-upstream',
    licenseHint: 'Not independently verified; inspect the derivative and base-model terms.',
    runtimeNotes: 'The repository describes DS4-specific quantizations and an antirez/ds4 inference path; stock llama.cpp compatibility is not established.',
    sourceCheckedAt: '2026-12-13',
    status: 'discovery-only',
  },
  {
    id: 'community/qwen38-flash-next-abliterated',
    name: 'Huihui Qwen 3.8 Flash Next Abliterated v2',
    baseFamily: 'Qwen 3.8 Flash Next',
    parameters: '3B base (reported; inspect artifact metadata)',
    style: 'Abliterated',
    repository: 'https://huggingface.co/huihui-ai/Huihui-Qwen3.8-Flash-Next-abliterated-v2-GGUF',
    notes: 'The base is reported as 3B, but repository artifact sizes and variants are unusual. Do not infer a small download or low memory requirement from the base parameter label.',
    licenseStatus: 'reported-upstream',
    licenseHint: 'Qwen Community License 1.0 is reported; review its terms and the derivative repository metadata.',
    runtimeNotes: 'Manual file-level review required. Confirm architecture support, quantization, auxiliary heads, and actual download size before considering installation.',
    sourceCheckedAt: '2026-12-13',
    status: 'discovery-only',
  },
]

export function searchCommunityModels(query: string): CommunityModelCandidate[] {
  const normalized = query.trim().toLocaleLowerCase()
  if (!normalized) return [...COMMUNITY_MODEL_CANDIDATES]
  return COMMUNITY_MODEL_CANDIDATES.filter(candidate =>
    [candidate.name, candidate.baseFamily, candidate.parameters, candidate.style, candidate.repository,
      candidate.licenseHint, candidate.runtimeNotes]
      .some(value => value.toLocaleLowerCase().includes(normalized)),
  )
}
