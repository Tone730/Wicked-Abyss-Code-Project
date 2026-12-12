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
    id: 'local/Ornith-1.5-9B-uncensored.Q4_K_M',
    name: 'Ornith 1.5 9B Uncensored',
    family: 'Ornith',
    style: 'Uncensored',
    parameters: '9B',
    quantization: 'Q4_K_M',
    approximateDownloadGb: 5.7,
    minimumMemoryGb: 8,
    description: 'A larger general-purpose uncensored model; recommended Q4 quant.',
    repository: 'https://huggingface.co/mradermacher/Ornith-1.5-9B-uncensored-GGUF',
    fileName: 'Ornith-1.5-9B-uncensored.Q4_K_M.gguf',
    license: 'Check upstream model card',
    vision: false,
  },
]

export function installedLibraryModels(installed: string[]): LocalModelRecommendation[] {
  const available = new Set(installed)
  return LOCAL_MODEL_LIBRARY.filter(model => available.has(model.id))
}
