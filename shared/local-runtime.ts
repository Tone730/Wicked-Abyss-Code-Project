/** Exact official Windows x64 llama.cpp release asset names supported by the installer. */
export type LocalRuntimeBackend = 'cpu' | 'vulkan' | 'cuda124' | 'cuda135'

const RUNTIME_ASSETS: Record<LocalRuntimeBackend, RegExp> = {
  cpu: /^llama-b\d+-bin-win-cpu-x64\.zip$/i,
  vulkan: /^llama-b\d+-bin-win-vulkan-x64\.zip$/i,
  cuda124: /^llama-b\d+-bin-win-cuda-12\.4-x64\.zip$/i,
  cuda135: /^llama-b\d+-bin-win-cuda-13\.5-x64\.zip$/i,
}

export function isSupportedRuntimeAsset(backend: LocalRuntimeBackend, name: string): boolean {
  return RUNTIME_ASSETS[backend].test(name)
}

export function runtimeBackendLabel(backend: LocalRuntimeBackend): string {
  switch (backend) {
    case 'cpu': return 'CPU'
    case 'vulkan': return 'Vulkan'
    case 'cuda124': return 'CUDA 12.4'
    case 'cuda135': return 'CUDA 13.5'
  }
}
