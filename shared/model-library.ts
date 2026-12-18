/** Curated keyless GGUF models for the local llama.cpp runtime. */
export interface LocalModelRecommendation {
  id: string
  name: string
  family: string
  style: 'Abliterated' | 'Uncensored'
  parameters: string
  quantization: string
  approximateDownloadGb: number
  minimumMemoryGb: number
  description: string
  repository: string
  fileName: string
  license: string
  vision: boolean
}

export const LOCAL_MODEL_LIBRARY: LocalModelRecommendation[] = [
  {
    id: 'local/Huihui-Qwen3.5-4B-abliterated.Q4_K_M',
    name: 'Huihui Qwen 3.5 4B Abliterated',
    family: 'Qwen 3.5',
    style: 'Abliterated',
    parameters: '4B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 2.71,
    minimumMemoryGb: 5,
    description: 'Smallest starter option; useful when memory is limited.',
    repository: 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF',
    fileName: 'Huihui-Qwen3.5-4B-abliterated.Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Ornith-1.5-9B-Uncensored-Q4_K_M',
    name: 'Ornith 1.5 9B Uncensored',
    family: 'Ornith',
    style: 'Uncensored',
    parameters: '9B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.7,
    minimumMemoryGb: 8,
    description: 'A larger general-purpose uncensored model; recommended Q4 quant.',
    repository: 'https://huggingface.co/zaakirio/Ornith-1.5-9B-Uncensored-GGUF',
    fileName: 'Ornith-1.5-9B-Uncensored-Q4_K_M.gguf',
    license: 'MIT',
    vision: false,
  },
  {
    id: 'local/qwen3-8b-abliterated-Q4_K_M',
    name: 'Qwen3 8B Abliterated',
    family: 'Qwen3',
    style: 'Abliterated',
    parameters: '8B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.03,
    minimumMemoryGb: 8,
    description: 'Balanced mid-size backup with a widely supported Qwen3 architecture.',
    repository: 'https://huggingface.co/richardyoung/Qwen3-8B-Abliterated-GGUF',
    fileName: 'qwen3-8b-abliterated-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Qwen3-4B-Instruct-2507-heretic-Q4_K_M',
    name: 'Qwen3 4B Heretic',
    family: 'Qwen3',
    style: 'Uncensored',
    parameters: '4B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 2.5,
    minimumMemoryGb: 5,
    description: 'Compact Heretic-tuned Qwen3 option; a lightweight keyless backup for modest PCs.',
    repository: 'https://huggingface.co/bartowski/p-e-w_Qwen3-4B-Instruct-2507-heretic-GGUF',
    fileName: 'Qwen3-4B-Instruct-2507-heretic-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Qwen3.5-9B-RANA-abliterated-Q4_K_M',
    name: 'Qwen3.5 9B RANA Abliterated',
    family: 'Qwen3.5',
    style: 'Abliterated',
    parameters: '9B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.63,
    minimumMemoryGb: 10,
    description: 'Abliterated Qwen3.5 model with published quantization and functional-check details; requires a recent llama.cpp build.',
    repository: 'https://huggingface.co/abliterant/Qwen3.5-9B-RANA-abliterated-GGUF',
    fileName: 'Qwen3.5-9B-RANA-abliterated-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/qwen3-14b-abliterated-Q4_K_M',
    name: 'Qwen3 14B Abliterated',
    family: 'Qwen3',
    style: 'Abliterated',
    parameters: '14B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 9,
    minimumMemoryGb: 13,
    description: 'Larger reasoning and tool-use option; Q4_K_M is the smaller published quantization.',
    repository: 'https://huggingface.co/RootMonsteR/Qwen3-14B-Abliterated-GGUF',
    fileName: 'qwen3-14b-abliterated-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M',
    name: 'Qwen2.5 Coder 7B Abliterated',
    family: 'Qwen2.5 Coder',
    style: 'Abliterated',
    parameters: '7B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 4.68,
    minimumMemoryGb: 7,
    description: 'Code-focused abliterated model for programming, debugging, and local development tasks.',
    repository: 'https://huggingface.co/bartowski/Qwen2.5-Coder-7B-Instruct-abliterated-GGUF',
    fileName: 'Qwen2.5-Coder-7B-Instruct-abliterated-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/meta-llama-3.1-8b-instruct-abliterated.Q4_K_M',
    name: 'Llama 3.1 8B Abliterated',
    family: 'Llama 3.1',
    style: 'Abliterated',
    parameters: '8B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 4.92,
    minimumMemoryGb: 8,
    description: 'General-purpose abliterated Llama model; uses the Meta Llama 3.1 community licence.',
    repository: 'https://huggingface.co/mlabonne/Meta-Llama-3.1-8B-Instruct-abliterated-GGUF',
    fileName: 'meta-llama-3.1-8b-instruct-abliterated.Q4_K_M.gguf',
    license: 'Llama 3.1 Community License',
    vision: false,
  },
  {
    id: 'local/Huihui-Qwen3.5-9B-abliterated.Q4_K_M',
    name: 'Huihui Qwen3.5 9B Abliterated',
    family: 'Qwen3.5',
    style: 'Abliterated',
    parameters: '9B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.63,
    minimumMemoryGb: 10,
    description: 'Larger Qwen3.5 abliterated model; requires a recent llama.cpp build with Qwen3.5 support.',
    repository: 'https://huggingface.co/mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF',
    fileName: 'Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/NeuralDaredevil-8B-abliterated-Q4_K_M',
    name: 'NeuralDaredevil 8B Abliterated',
    family: 'Llama 3',
    style: 'Abliterated',
    parameters: '8B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 4.92,
    minimumMemoryGb: 8,
    description: 'Established Llama-family abliterated model with a documented chat prompt format and several GGUF quantizations.',
    repository: 'https://huggingface.co/bartowski/NeuralDaredevil-8B-abliterated-GGUF',
    fileName: 'NeuralDaredevil-8B-abliterated-Q4_K_M.gguf',
    license: 'Other (see model card)',
    vision: false,
  },
  {
    id: 'local/gemma-4-12B-it-uncensored-Q4_K_M',
    name: 'Gemma 4 12B Uncensored',
    family: 'Gemma 4',
    style: 'Uncensored',
    parameters: '12B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 7.4,
    minimumMemoryGb: 11,
    description: 'Abliterated Gemma 4 model. Requires llama.cpp with Gemma4Unified support (2026-06-04 or newer).',
    repository: 'https://huggingface.co/TrevorJS/gemma-4-12B-it-uncensored-GGUF',
    fileName: 'gemma-4-12B-it-uncensored-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/gemma-4-E4B-it-uncensored-Q4_K_M',
    name: 'Gemma 4 E4B Uncensored',
    family: 'Gemma 4',
    style: 'Uncensored',
    parameters: '4B (E4B mixture)',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.34,
    minimumMemoryGb: 8,
    description: 'Compact Gemma 4 uncensored model; recent llama.cpp with Gemma4Unified support required. Vision/audio projector files are not included, so this entry is text-only.',
    repository: 'https://huggingface.co/TrevorJS/gemma-4-E4B-it-uncensored-GGUF',
    fileName: 'gemma-4-E4B-it-uncensored-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/gemma-4-26B-A4B-it-uncensored-Q4_K_M',
    name: 'Gemma 4 26B A4B Uncensored',
    family: 'Gemma 4 MoE',
    style: 'Uncensored',
    parameters: '26B (4B active)',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 16.8,
    minimumMemoryGb: 21,
    description: 'Higher-capacity Gemma 4 mixture-of-experts model. Requires recent Gemma4Unified llama.cpp; allow extra memory for context and runtime overhead.',
    repository: 'https://huggingface.co/TrevorJS/gemma-4-26B-A4B-it-uncensored-GGUF',
    fileName: 'gemma-4-26B-A4B-it-uncensored-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/big-Qwen2.5-7B-Instruct-Q4_K_M',
    name: 'Qwen 2.5 7B Abliterated v2',
    family: 'Qwen 2.5',
    style: 'Abliterated',
    parameters: '7B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 4.7,
    minimumMemoryGb: 7,
    description: 'Older Qwen architecture for broader llama.cpp compatibility.',
    repository: 'https://huggingface.co/NuevaTechLLC/Qwen2.5-7B-Instruct-abliterated-v2-GGUF',
    fileName: 'big-Qwen2.5-7B-Instruct-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Qwen3.5-0.8B-abliterated-Q4_K_M',
    name: 'Qwen3.5 0.8B Abliterated',
    family: 'Qwen3.5',
    style: 'Abliterated',
    parameters: '0.8B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 0.517,
    minimumMemoryGb: 2,
    description: 'Ultra-lightweight keyless backup for low-memory PCs; its embedded Qwen3.5 chat template uses llama.cpp Jinja mode.',
    repository: 'https://huggingface.co/xdchinza/Qwen3.5-0.8B-abliterated-GGUF',
    fileName: 'Qwen3.5-0.8B-abliterated-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
  {
    id: 'local/Spark-X2.6-4B-abliterated-FIT-BALANCED-3G-Q4_K_M',
    name: 'Spark X2.6 4B Abliterated FIT',
    family: 'Spark X2.6',
    style: 'Abliterated',
    parameters: '4B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 2.7,
    minimumMemoryGb: 5,
    description: 'Balanced 3G-fit quantization of the Spark X2.6 abliterated model; compact general-purpose backup.',
    repository: 'https://huggingface.co/SC117/Spark-X2.6-4B-abliterated-FIT-GGUF',
    fileName: 'Spark-X2.6-4B-abliterated-FIT-BALANCED-3G-Q4_K_M.gguf',
    license: 'Apache-2.0',
    vision: false,
  },
]

/** Reject obviously truncated GGUF transfers while allowing approximate upstream size metadata. */
export function isPlausibleModelSize(model: LocalModelRecommendation, bytes: number): boolean {
  return Number.isSafeInteger(bytes) && bytes >= model.approximateDownloadGb * 1024 ** 3 * 0.7
}

export function installedLibraryModels(installed: string[]): LocalModelRecommendation[] {
  const available = new Set(installed)
  return LOCAL_MODEL_LIBRARY.filter(model => available.has(model.id))
}


/** Estimate memory available to inference after reserving capacity for the OS and display. */
export function estimatedInferenceMemoryGb(ramGb: number, vramGb: number | null): number {
  const systemMemory = Number.isFinite(ramGb) && ramGb > 0 ? Math.max(0, ramGb - 4) : 0
  const usableVram = vramGb !== null && Number.isFinite(vramGb) && vramGb > 0
    ? Math.max(0, vramGb - 2) * 0.75
    : 0
  return Math.round((systemMemory + usableVram) * 10) / 10
}

/** Conservative estimate; never count all installed RAM/VRAM as free for model weights. */
export function modelMemoryFit(model: LocalModelRecommendation, ramGb: number, vramGb: number | null): 'comfortable' | 'tight' {
  return estimatedInferenceMemoryGb(ramGb, vramGb) >= model.minimumMemoryGb ? 'comfortable' : 'tight'
}
