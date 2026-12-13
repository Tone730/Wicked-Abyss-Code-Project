export type ProviderKind = 'openai' | 'anthropic' | 'gemini' | 'xai' | 'deepseek' | 'openai-compatible' | 'local'
export type ModelFeature = 'text' | 'streaming' | 'vision' | 'audio-input' | 'audio-output' | 'video-input' | 'image-generation' | 'video-generation' | 'tools' | 'json-schema' | 'web-search' | 'computer-use' | 'mcp' | 'embeddings' | 'code-execution'
export interface ModelCapability {
  provider: ProviderKind; modelId: string; features: ModelFeature[]; contextTokens?: number
  estimatedInputCostPerMillion?: number; estimatedOutputCostPerMillion?: number
  latencyClass?: 'fast' | 'balanced' | 'deep'; configured: boolean
  source: 'provider-metadata' | 'user-config' | 'local-runtime'
}
export interface RoutingRequest {
  required: ModelFeature[]; minimumContextTokens?: number
  privacy?: 'any' | 'prefer-local' | 'local-only'; budget?: 'any' | 'prefer-low-cost' | 'free-only'
  latency?: 'any' | 'prefer-fast' | 'prefer-deep'
}
export interface RoutingCandidate { model: ModelCapability; score: number; reasons: string[] }
export function routeModels(models: ModelCapability[], request: RoutingRequest): RoutingCandidate[] {
  const results: RoutingCandidate[] = []
  for (const model of models) {
    if (!model.configured) continue
    if (request.required.some(feature => !model.features.includes(feature))) continue
    if (request.minimumContextTokens && (model.contextTokens ?? 0) < request.minimumContextTokens) continue
    if (request.privacy === 'local-only' && !(model.provider === 'local' && model.source === 'local-runtime')) continue
    if (request.budget === 'free-only' && !(model.provider === 'local' && model.source === 'local-runtime') &&
      ((model.estimatedInputCostPerMillion ?? Number.POSITIVE_INFINITY) > 0 ||
       (model.estimatedOutputCostPerMillion ?? Number.POSITIVE_INFINITY) > 0)) continue
    let score = 100
    const reasons = ['Supports all required capabilities', 'Configured and available']
    if (model.provider === 'local' && model.source === 'local-runtime') {
      score += request.privacy === 'prefer-local' ? 35 : 10
      if (request.budget === 'prefer-low-cost' || request.budget === 'free-only') score += 30
      reasons.push('Local execution; prompts remain on this device')
    } else if (model.provider === 'local') {
      score -= 5
      reasons.push('Configured as local, but local execution has not been verified by the runtime')
    } else if (request.privacy === 'prefer-local') {
      score -= 25
      reasons.push('Remote provider; data leaves this device')
    }
    if (request.budget === 'prefer-low-cost') {
      const input = model.estimatedInputCostPerMillion, output = model.estimatedOutputCostPerMillion
      if (input !== undefined && output !== undefined) {
        score -= Math.min(30, input * 2 + output * 4); reasons.push('Cost estimate used when supplied')
      } else { score -= 8; reasons.push('Pricing metadata unavailable; no cost claim made') }
    }
    if (request.latency === 'prefer-fast') score += model.latencyClass === 'fast' ? 15 : model.latencyClass === 'deep' ? -10 : 0
    if (request.latency === 'prefer-deep') score += model.latencyClass === 'deep' ? 15 : model.latencyClass === 'fast' ? -5 : 0
    if (model.source === 'local-runtime') reasons.push('Capabilities declared by the local runtime')
    results.push({ model, score, reasons })
  }
  return results.sort((a, b) => b.score - a.score || a.model.modelId.localeCompare(b.model.modelId))
}
