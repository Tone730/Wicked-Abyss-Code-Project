export interface DeepSeekRequestBodyInput {
  model: string
  system: string
  messages: unknown[]
  tools?: unknown[]
  effort: 'off' | 'low' | 'high' | 'max'
  maxTokens: number
}

export interface DeepSeekRequestTarget {
  local: boolean
  model?: string
  nativeAnthropic?: boolean
}

/** Build the request payload for DeepSeek's Anthropic-compatible endpoint or local llama.cpp. */
export function buildDeepSeekRequestBody(req: DeepSeekRequestBodyInput, target: DeepSeekRequestTarget): string {
  if (target.nativeAnthropic) {
    const thinking = {
      thinking: { type: req.effort === 'off' ? 'disabled' : 'enabled' },
      ...req.effort === 'off' ? {} : { output_config: { effort: req.effort } },
    }
    return JSON.stringify({
      model: req.model,
      stream: true,
      max_tokens: req.maxTokens,
      system: req.system,
      messages: req.messages,
      ...thinking,
      ...(req.tools?.length ? { tools: req.tools } : {}),
    })
  }

  // Local models get no thinking options: llama-server follows the model's own chat template.
  const thinking = target.local ? {} : {
    thinking: { type: req.effort === 'off' ? 'disabled' : 'enabled' },
    ...req.effort === 'off' ? {} : { output_config: { effort: req.effort } },
  }
  return JSON.stringify({
    model: target.model ?? req.model,
    stream: true,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: req.messages,
    ...thinking,
    ...req.tools && req.tools.length > 0 ? { tools: req.tools } : {},
  })
}
