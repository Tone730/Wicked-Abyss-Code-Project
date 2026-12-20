// Harvested from Tone730/WickedCode (README/architecture hardware targets),
// implemented for Wicked Abyss: conservative hardware profiles (baseline
// 12 GB VRAM / 16 GB RAM), model-fit estimation incl. KV cache, and
// llama.cpp backend selection (NVIDIA CUDA / AMD Vulkan / CPU fallback).
export interface HardwareProfile {
  id: string; label: string; vramGb: number; ramGb: number
  ctx: number; batch: number; cacheType: 'q4_0' | 'q8_0'
  maxParamsB: number; note: string
}
export const HARDWARE_PROFILES: HardwareProfile[] = [
  { id: 'cpu-only', label: 'CPU only / 16 GB RAM', vramGb: 0, ramGb: 16, ctx: 8192, batch: 512, cacheType: 'q4_0', maxParamsB: 8, note: 'Small GGUF quants, CPU offload; expect slow tokens.' },
  { id: '8gb', label: '8 GB VRAM / 16 GB RAM', vramGb: 8, ramGb: 16, ctx: 16384, batch: 1024, cacheType: 'q4_0', maxParamsB: 14, note: 'Q4 7–14B fully on GPU; 30B MoE with partial offload.' },
  { id: '12gb-baseline', label: '12 GB VRAM / 16 GB RAM (WickedCode baseline)', vramGb: 12, ramGb: 16, ctx: 16384, batch: 1024, cacheType: 'q4_0', maxParamsB: 32, note: 'Conservative defaults: weights + KV + buffers + OS overhead accounted.' },
  { id: '16gb', label: '16 GB VRAM / 32 GB RAM', vramGb: 16, ramGb: 32, ctx: 32768, batch: 2048, cacheType: 'q8_0', maxParamsB: 32, note: '30B-class Q4/Q5 on GPU with roomy context.' },
  { id: '24gb+', label: '24 GB+ VRAM / 32 GB+ RAM', vramGb: 24, ramGb: 32, ctx: 65536, batch: 4096, cacheType: 'q8_0', maxParamsB: 70, note: '70B Q4 or 30B Q8 with long context.' },
]
export function profileFor(vramGb: number | null, ramGb: number): HardwareProfile {
  const v = vramGb ?? 0
  if (v >= 24 && ramGb >= 32) return HARDWARE_PROFILES[4]!
  if (v >= 16 && ramGb >= 32) return HARDWARE_PROFILES[3]!
  if (v >= 12) return HARDWARE_PROFILES[2]!
  if (v >= 8) return HARDWARE_PROFILES[1]!
  return HARDWARE_PROFILES[0]!
}
const QUANT_GB_PER_B: Record<string, number> = { Q3: 0.45, Q4: 0.6, Q5: 0.75, Q6: 0.85, Q8: 1.1, F16: 2.2, BF16: 2.2 }
export interface FitEstimate { weightsGb: number; kvGb: number; totalGb: number; fitsVram: boolean; verdict: string }
/** Estimate weights + KV cache + overhead; never promise a fit. */
export function estimateFit(paramsB: number, quant: string, ctx: number, vramGb: number, ramGb: number): FitEstimate {
  const per = QUANT_GB_PER_B[quant.toUpperCase().replace(/_.*$/, '')] ?? 0.6
  const weightsGb = paramsB * per
  // Rough KV: ~0.5 MB/token per 10B params at q8, half at q4 (order-of-magnitude).
  const kvGb = (ctx * paramsB * 0.00005)
  const totalGb = weightsGb + kvGb + 1.0 // compute buffers + runtime overhead
  const fitsVram = vramGb > 0 && totalGb <= vramGb * 0.92
  const verdict = fitsVram
    ? `Fits ${vramGb} GB VRAM (~${totalGb.toFixed(1)} GB incl. KV + overhead).`
    : totalGb <= ramGb * 0.8
      ? `Needs CPU/RAM offload (~${totalGb.toFixed(1)} GB vs ${vramGb} GB VRAM); usable, slower.`
      : `Too big for ${vramGb} GB VRAM / ${ramGb} GB RAM (~${totalGb.toFixed(1)} GB); pick a smaller quant/model.`
  return { weightsGb, kvGb, totalGb, fitsVram, verdict }
}
export type LlamaBackend = 'cuda' | 'vulkan' | 'cpu'
export function recommendBackend(gpuName: string | null): { backend: LlamaBackend; note: string } {
  if (!gpuName) return { backend: 'cpu', note: 'No GPU detected; CPU fallback. Detect hardware at launch — do not assume a backend from vendor alone.' }
  if (/nvidia|geforce|rtx|gtx|quadro/i.test(gpuName)) return { backend: 'cuda', note: 'NVIDIA: CUDA llama.cpp build when driver supports it.' }
  if (/amd|radeon|rx\s?\d/i.test(gpuName)) return { backend: 'vulkan', note: 'AMD on Windows: Vulkan is the broad path; ROCm only where the exact runtime supports it.' }
  if (/intel|arc/i.test(gpuName)) return { backend: 'vulkan', note: 'Intel Arc: Vulkan/SYCL llama.cpp build.' }
  return { backend: 'cpu', note: `Unknown GPU "${gpuName}"; CPU fallback until a backend is verified.` }
}
