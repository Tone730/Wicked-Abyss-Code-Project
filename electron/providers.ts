import { badgesForModel } from '../shared/model-sync'
/**
 * Model providers. Wicked Abyss speaks two wires:
 *  - "anthropic": Anthropic Messages format (DeepSeek, Anthropic, local llama.cpp)
 *  - "openai": OpenAI Chat Completions format (everyone else)
 *
 * A model id may carry its provider as a prefix: "openrouter/anthropic/claude-sonnet-4"
 * is provider "openrouter", wire model "anthropic/claude-sonnet-4". Ids without a
 * known provider prefix keep the original meaning (DeepSeek cloud, or local/).
 */

export type ProviderWire = 'anthropic' | 'openai'

export interface Provider {
  id: string
  label: string
  wire: ProviderWire
  /** Base URL; chat endpoint is `${baseUrl}/chat/completions` (openai) or `${baseUrl}/v1/messages` (anthropic). */
  baseUrl: string
  /** Local servers need no key. */
  keyless?: boolean
  /** Honest privacy/limit label shown with the provider. */
  privacy?: string
  /** Environment variable that can supply the key instead of Settings. */
  envKey?: string
  /** Curated starter models shown in the picker; any other id works too. */
  models: { id: string; label: string; vision?: boolean }[]
}

export const PROVIDERS: Provider[] = [
  {
    id: 'openai', label: 'OpenAI', wire: 'openai', baseUrl: 'https://api.openai.com/v1', envKey: 'OPENAI_API_KEY',
    models: [
      { id: 'gpt-5', label: 'GPT-5', vision: true },
      { id: 'gpt-5-mini', label: 'GPT-5 Mini', vision: true },
      { id: 'gpt-4.1', label: 'GPT-4.1', vision: true },
      { id: 'o3', label: 'o3', vision: true },
    ],
  },
  {
    id: 'anthropic', label: 'Anthropic', wire: 'anthropic', baseUrl: 'https://api.anthropic.com', envKey: 'ANTHROPIC_API_KEY',
    models: [
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5', vision: true },
      { id: 'claude-opus-4-1', label: 'Claude Opus 4.1', vision: true },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5', vision: true },
    ],
  },
  {
    id: 'openrouter', label: 'OpenRouter', wire: 'openai', baseUrl: 'https://openrouter.ai/api/v1', envKey: 'OPENROUTER_API_KEY',
    models: [
      { id: 'anthropic/claude-sonnet-4.5', label: 'Claude Sonnet 4.5 (OpenRouter)', vision: true },
      { id: 'openai/gpt-5', label: 'GPT-5 (OpenRouter)', vision: true },
      { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (OpenRouter)', vision: true },
      { id: 'deepseek/deepseek-chat-v3.1', label: 'DeepSeek V3.1 (OpenRouter)' },
      { id: 'qwen/qwen3-coder', label: 'Qwen3 Coder (OpenRouter)' },
      { id: 'meta-llama/llama-4-maverick', label: 'Llama 4 Maverick (OpenRouter)', vision: true },
      { id: 'deepseek/deepseek-chat-v3.1:free', label: 'DeepSeek V3.1 Free (OpenRouter)' },
      { id: 'qwen/qwen3-coder:free', label: 'Qwen3 Coder Free (OpenRouter)' },
      { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Free (OpenRouter)' },
      { id: 'google/gemini-2.0-flash-exp:free', label: 'Gemini 2.0 Flash Free (OpenRouter)', vision: true },
      { id: 'mistralai/mistral-small-3.2-24b-instruct:free', label: 'Mistral Small Free (OpenRouter)', vision: true },
      { id: 'openai/gpt-oss-120b:free', label: 'GPT-OSS 120B Free (OpenRouter)' },
    ],
  },
  {
    id: 'gemini', label: 'Google Gemini', wire: 'openai', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', envKey: 'GEMINI_API_KEY',
    models: [
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', vision: true },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', vision: true },
    ],
  },
  {
    id: 'xai', label: 'xAI Grok', wire: 'openai', baseUrl: 'https://api.x.ai/v1', envKey: 'XAI_API_KEY',
    models: [
      { id: 'grok-4', label: 'Grok 4', vision: true },
      { id: 'grok-code-fast-1', label: 'Grok Code Fast' },
    ],
  },
  {
    id: 'groq', label: 'Groq', wire: 'openai', baseUrl: 'https://api.groq.com/openai/v1', envKey: 'GROQ_API_KEY',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B (Groq)' },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Groq)' },
      { id: 'qwen/qwen3-32b', label: 'Qwen3 32B (Groq)' },
      { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Groq)' },
      { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Groq fast)' },
      { id: 'moonshotai/kimi-k2-instruct', label: 'Kimi K2 (Groq)' },
      { id: 'groq/compound', label: 'Groq Compound (agentic, Groq)' },
      { id: 'groq/compound-mini', label: 'Groq Compound Mini (agentic, Groq)' },
    ],
  },
  {
    id: 'together', label: 'Together AI', wire: 'openai', baseUrl: 'https://api.together.xyz/v1', envKey: 'TOGETHER_API_KEY',
    models: [
      { id: 'Qwen/Qwen3-Coder-480B-A35B-Instruct-FP8', label: 'Qwen3 Coder 480B (Together)' },
      { id: 'meta-llama/Llama-4-Maverick-17B-128E-Instruct-FP8', label: 'Llama 4 Maverick (Together)', vision: true },
      { id: 'deepseek-ai/DeepSeek-V3.1', label: 'DeepSeek V3.1 (Together)' },
    ],
  },
  {
    id: 'fireworks', label: 'Fireworks AI', wire: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1', envKey: 'FIREWORKS_API_KEY',
    models: [
      { id: 'accounts/fireworks/models/qwen3-coder-480b-a35b-instruct', label: 'Qwen3 Coder (Fireworks)' },
      { id: 'accounts/fireworks/models/deepseek-v3p1', label: 'DeepSeek V3.1 (Fireworks)' },
    ],
  },
  {
    id: 'mistral', label: 'Mistral (paid API — no free tier)', wire: 'openai', baseUrl: 'https://api.mistral.ai/v1', envKey: 'MISTRAL_API_KEY',
    models: [
      { id: 'mistral-large-latest', label: 'Mistral Large', vision: true },
      { id: 'codestral-latest', label: 'Codestral' },
      { id: 'devstral-medium-latest', label: 'Devstral Medium' },
    ],
  },
  {
    id: 'moonshot', label: 'Moonshot Kimi', wire: 'openai', baseUrl: 'https://api.moonshot.ai/v1', envKey: 'MOONSHOT_API_KEY',
    models: [
      { id: 'kimi-k2-0905-preview', label: 'Kimi K2' },
      { id: 'kimi-latest', label: 'Kimi Latest', vision: true },
    ],
  },
  {
    id: 'cerebras', label: 'Cerebras (trial credit, not standing free)', wire: 'openai', baseUrl: 'https://api.cerebras.ai/v1', envKey: 'CEREBRAS_API_KEY',
    models: [
      { id: 'llama-3.3-70b', label: 'Llama 3.3 70B (Cerebras, very fast)' },
      { id: 'qwen-3-32b', label: 'Qwen3 32B (Cerebras)' },
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (Cerebras)' },
      { id: 'llama-4-scout-17b-16e-instruct', label: 'Llama 4 Scout (Cerebras)', vision: true },
      { id: 'qwen-3-235b-a22b-instruct-2507', label: 'Qwen3 235B (Cerebras)' },
      { id: 'llama3.1-8b', label: 'Llama 3.1 8B (Cerebras)' },
    ],
  },
  {
    id: 'sambanova', label: 'SambaNova (paid — payment at signup, not free)', wire: 'openai', baseUrl: 'https://api.sambanova.ai/v1', envKey: 'SAMBANOVA_API_KEY',
    models: [
      { id: 'Meta-Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B (SambaNova)' },
      { id: 'DeepSeek-V3.1', label: 'DeepSeek V3.1 (SambaNova)' },
      { id: 'DeepSeek-R1', label: 'DeepSeek R1 (SambaNova)' },
      { id: 'Qwen3-32B', label: 'Qwen3 32B (SambaNova)' },
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (SambaNova)' },
    ],
  },
  {
    id: 'zai', label: 'Z.ai GLM (paid — payment at signup, not free)', wire: 'openai', baseUrl: 'https://api.z.ai/api/paas/v4', envKey: 'ZAI_API_KEY',
    models: [
      { id: 'glm-4.7', label: 'GLM 4.7 (Z.ai, paid)' },
      { id: 'glm-4.6', label: 'GLM 4.6 (Z.ai, paid)' },
    ],
  },
  {
    id: 'nvidia', label: 'NVIDIA NIM', wire: 'openai', baseUrl: 'https://integrate.api.nvidia.com/v1', envKey: 'NVIDIA_API_KEY',
    models: [
      { id: 'meta/llama-3.3-70b-instruct', label: 'Llama 3.3 70B (NVIDIA)' },
      { id: 'deepseek-ai/deepseek-r1', label: 'DeepSeek R1 (NVIDIA)' },
      { id: 'qwen/qwen3-coder-480b-a35b-instruct', label: 'Qwen3 Coder 480B (NVIDIA)' },
      { id: 'nvidia/llama-3.1-nemotron-ultra-253b-v1', label: 'Nemotron Ultra 253B (NVIDIA)' },
      { id: 'moonshotai/kimi-k2-instruct', label: 'Kimi K2 (NVIDIA)' },
    ],
  },
  {
    id: 'deepinfra', label: 'DeepInfra', wire: 'openai', baseUrl: 'https://api.deepinfra.com/v1/openai', envKey: 'DEEPINFRA_TOKEN',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3.1', label: 'DeepSeek V3.1 (DeepInfra)' },
      { id: 'Qwen/Qwen3-Coder-480B-A35B-Instruct', label: 'Qwen3 Coder 480B (DeepInfra)' },
      { id: 'meta-llama/Llama-4-Maverick-17B-128E-Instruct-FP8', label: 'Llama 4 Maverick (DeepInfra)', vision: true },
      { id: 'cognitivecomputations/dolphin-2.9.2-qwen2-72b', label: 'Dolphin 2.9.2 Uncensored (DeepInfra)' },
    ],
  },
  {
    id: 'hyperbolic', label: 'Hyperbolic', wire: 'openai', baseUrl: 'https://api.hyperbolic.xyz/v1', envKey: 'HYPERBOLIC_API_KEY',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek V3 (Hyperbolic)' },
      { id: 'Qwen/Qwen3-Coder-480B-A35B-Instruct', label: 'Qwen3 Coder 480B (Hyperbolic)' },
      { id: 'meta-llama/Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B (Hyperbolic)' },
    ],
  },
  {
    id: 'novita', label: 'Novita AI', wire: 'openai', baseUrl: 'https://api.novita.ai/v3/openai', envKey: 'NOVITA_API_KEY',
    models: [
      { id: 'deepseek/deepseek-v3.1', label: 'DeepSeek V3.1 (Novita)' },
      { id: 'qwen/qwen3-coder-480b-a35b-instruct', label: 'Qwen3 Coder 480B (Novita)' },
      { id: 'meta-llama/llama-4-maverick-17b-128e-instruct-fp8', label: 'Llama 4 Maverick (Novita)', vision: true },
    ],
  },
  {
    id: 'perplexity', label: 'Perplexity (web search)', wire: 'openai', baseUrl: 'https://api.perplexity.ai', envKey: 'PERPLEXITY_API_KEY',
    models: [
      { id: 'sonar', label: 'Sonar (Perplexity, searches the web)' },
      { id: 'sonar-pro', label: 'Sonar Pro (Perplexity)' },
      { id: 'sonar-reasoning-pro', label: 'Sonar Reasoning Pro (Perplexity)' },
      { id: 'sonar-deep-research', label: 'Sonar Deep Research (Perplexity)' },
    ],
  },
  {
    id: 'cohere', label: 'Cohere', wire: 'openai', baseUrl: 'https://api.cohere.ai/compatibility/v1', envKey: 'COHERE_API_KEY',
    models: [
      { id: 'command-a-03-2025', label: 'Command A (Cohere)' },
      { id: 'command-r-plus-08-2024', label: 'Command R+ (Cohere)' },
      { id: 'command-r7b-12-2024', label: 'Command R7B (Cohere)' },
    ],
  },
  {
    // Workers AI needs the account id in the URL; set it in Settings -> Connection
    // (or the CLOUDFLARE_ACCOUNT_ID environment variable). {account} is replaced
    // by effectiveProvider() before any request.
    id: 'cloudflare', label: 'Cloudflare Workers AI', wire: 'openai',
    baseUrl: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1', envKey: 'CLOUDFLARE_API_TOKEN',
    models: [
      { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', label: 'Llama 3.3 70B (Cloudflare)' },
      { id: '@cf/qwen/qwen3-30b-a3b-fp8', label: 'Qwen3 30B (Cloudflare)' },
      { id: '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b', label: 'DeepSeek R1 Distill 32B (Cloudflare)' },
      { id: '@cf/openai/gpt-oss-120b', label: 'GPT-OSS 120B (Cloudflare)' },
    ],
  },
  {
    id: 'huggingface', label: 'Hugging Face', wire: 'openai', baseUrl: 'https://router.huggingface.co/v1', envKey: 'HF_TOKEN',
    models: [
      { id: 'Qwen/Qwen3-Coder-480B-A35B-Instruct', label: 'Qwen3 Coder 480B (Hugging Face)' },
      { id: 'deepseek-ai/DeepSeek-V3.1', label: 'DeepSeek V3.1 (Hugging Face)' },
      { id: 'meta-llama/Llama-3.3-70B-Instruct', label: 'Llama 3.3 70B (Hugging Face)' },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Hugging Face)' },
      { id: 'huihui-ai/Qwen3-32B-abliterated', label: 'Qwen3 32B Abliterated (HF)' },
      { id: 'huihui-ai/Llama-3.3-70B-Instruct-abliterated', label: 'Llama 3.3 70B Abliterated (HF)' },
      { id: 'cognitivecomputations/dolphin-2.9.3-mistral-nemo-12b', label: 'Dolphin Nemo 12B (HF)' },
      { id: 'NousResearch/Hermes-4-70B', label: 'Hermes 4 70B (HF)' },
    ],
  },
  {
    id: 'github', label: 'GitHub Models (retired 2026-07-30 — may not work)', wire: 'openai', baseUrl: 'https://models.github.ai/inference', envKey: 'GITHUB_TOKEN',
    models: [
      { id: 'openai/gpt-5', label: 'GPT-5 (GitHub Models)', vision: true },
      { id: 'openai/gpt-4.1', label: 'GPT-4.1 (GitHub Models)', vision: true },
      { id: 'meta/llama-4-maverick-17b-128e-instruct-fp8', label: 'Llama 4 Maverick (GitHub Models)', vision: true },
      { id: 'deepseek/deepseek-r1', label: 'DeepSeek R1 (GitHub Models)' },
      { id: 'xai/grok-3', label: 'Grok 3 (GitHub Models)' },
    ],
  },
  {
    id: 'ollama', label: 'Ollama (local)', wire: 'openai', baseUrl: 'http://localhost:11434/v1', keyless: true,
    models: [
      { id: 'wicked730', label: 'Wicked730 Qwen-Coder (ours, uncensored/abliterated, local)' },
      { id: 'wicked730-deep', label: 'Wicked730-Deep DeepSeek-base (ours, uncensored, local)' },
      { id: 'wicked730-vision', label: 'Wicked730-Vision General (ours, uncensored, local)', vision: true },
      { id: 'deepseek-v3', label: 'DeepSeek V3 Featured (Ollama) [MIT]' },
      { id: 'deepseek-coder-v2', label: 'DeepSeek Coder V2 Featured (Ollama) [MIT]' },
      { id: 'deepseek-r1:70b', label: 'DeepSeek R1 70B Featured (Ollama) [MIT]' },
      { id: 'deepseek-ocr', label: 'DeepSeek OCR (Ollama) [MIT]', vision: true },
      { id: 'qwen3-coder', label: 'Qwen3 Coder (Ollama)' },
      { id: 'llama3.3', label: 'Llama 3.3 (Ollama)' },
      { id: 'deepseek-r1', label: 'DeepSeek R1 (Ollama)' },
      { id: 'gpt-oss:20b', label: 'GPT-OSS 20B (Ollama)' },
      // Uncensored / abliterated builds: pull them first (ollama pull <id>),
      // or load the GGUF in LM Studio / the local models folder. See docs/MODELS_AND_AGENTS.md.
      { id: 'dolphin3', label: 'Dolphin 3 Uncensored (Ollama)' },
      { id: 'dolphin-llama3', label: 'Dolphin Llama 3 Uncensored (Ollama)' },
      { id: 'dolphin-mistral', label: 'Dolphin Mistral Uncensored (Ollama)' },
      { id: 'dolphin-mixtral', label: 'Dolphin Mixtral Uncensored (Ollama)' },
      { id: 'nous-hermes2', label: 'Nous Hermes 2 (Ollama)' },
      { id: 'hermes3', label: 'Hermes 3 (Ollama)' },
      { id: 'wizardlm-uncensored', label: 'WizardLM Uncensored (Ollama)' },
      { id: 'llama2-uncensored', label: 'Llama 2 Uncensored (Ollama)' },
      { id: 'qwen3-abliterated', label: 'Qwen3 Abliterated (Ollama)' },
      { id: 'llama-3.1-abliterated', label: 'Llama 3.1 Abliterated (Ollama)' },
      { id: 'gemma-3-abliterated', label: 'Gemma 3 Abliterated (Ollama)', vision: true },
      { id: 'huihui_ai/qwen3-abliterated', label: 'Huihui Qwen3 Abliterated (Ollama)' },
      { id: 'huihui_ai/llama3.3-abliterated', label: 'Huihui Llama 3.3 Abliterated (Ollama)' },
      { id: 'huihui_ai/deepseek-r1-abliterated', label: 'Huihui DeepSeek R1 Abliterated (Ollama)' },
      { id: 'huihui_ai/gemma3-abliterated', label: 'Huihui Gemma 3 Abliterated (Ollama)', vision: true },
      { id: 'huihui_ai/phi4-abliterated', label: 'Huihui Phi-4 Abliterated (Ollama)' },
      { id: 'huihui_ai/mistral-small-abliterated', label: 'Huihui Mistral Small Abliterated (Ollama)' },
      { id: 'dolphin3:8b', label: 'Dolphin 3 8B Uncensored (Ollama)' },
      { id: 'openhermes', label: 'OpenHermes (Ollama)' },
      { id: 'mythomax', label: 'MythoMax (Ollama)' },
      { id: 'neuraldaredevil', label: 'NeuralDaredevil (Ollama)' },
      { id: 'midnight-miqu', label: 'Midnight Miqu (Ollama)' },
      { id: 'goliath', label: 'Goliath (Ollama)' },
      { id: 'mixtral-uncensored', label: 'Mixtral Uncensored (Ollama)' },
      { id: 'olmo2', label: 'OLMo 2 Truly Open (Ollama) [Apache]' },
      { id: 'smollm2', label: 'SmolLM2 Truly Open (Ollama) [Apache]' },
      { id: 'starcoder2', label: 'StarCoder2 Open Code (Ollama) [BigCode]' },
      { id: 'mistral', label: 'Mistral (Ollama) [Apache]' },
      { id: 'gemma3', label: 'Gemma 3 (Ollama) [Gemma Terms]', vision: true },
      { id: 'llama3.1', label: 'Llama 3.1 (Ollama) [Community]' },
      { id: 'qwen3', label: 'Qwen3 Featured (Ollama) [Apache]' },
      { id: 'qwen3:32b', label: 'Qwen3 32B Featured (Ollama) [Apache]' },
      { id: 'qwen3-coder:30b', label: 'Qwen3-Coder 30B Featured (Ollama) [Apache]' },
      { id: 'qwen2.5vl', label: 'Qwen2.5 VL Vision (Ollama) [Apache]', vision: true },
      { id: 'qwq', label: 'QwQ Reasoning (Ollama) [Apache]' },
      { id: 'gpt-oss:120b', label: 'GPT-OSS 120B (Ollama) [Apache]' },
      { id: 'qwen3:30b', label: 'Qwen3 30B (Ollama)' },
      { id: 'qwen2.5-coder:32b', label: 'Qwen2.5 Coder 32B (Ollama)' },
      { id: 'devstral', label: 'Devstral (Ollama, coding agent)' },
      { id: 'gemma3:27b', label: 'Gemma 3 27B (Ollama)', vision: true },
      { id: 'phi4', label: 'Phi-4 (Ollama)' },
      { id: 'mistral-small', label: 'Mistral Small (Ollama)', vision: true },
      { id: 'deepseek-r1:32b', label: 'DeepSeek R1 32B (Ollama)' },
      { id: 'llava', label: 'LLaVA (Ollama, vision)', vision: true },
      { id: 'nomic-embed-text', label: 'Nomic Embed Text (Ollama, embeddings)' },
    ],
  },
  {
    id: 'lmstudio', label: 'LM Studio (local)', wire: 'openai', baseUrl: 'http://localhost:1234/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'LM Studio loaded model' },
    ],
  },
  {
    id: 'vllm', label: 'vLLM (local)', wire: 'openai', baseUrl: 'http://localhost:8000/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'vLLM served model' },
    ],
  },
  {
    id: 'llamacpp', label: 'llama.cpp server (local)', wire: 'openai', baseUrl: 'http://127.0.0.1:8080/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'llama.cpp loaded model (any GGUF, incl. abliterated)' },
    ],
  },
  {
    id: 'localai', label: 'LocalAI (local)', wire: 'openai', baseUrl: 'http://127.0.0.1:8080/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'LocalAI loaded model' },
    ],
  },
  {
    id: 'jan', label: 'Jan (local)', wire: 'openai', baseUrl: 'http://127.0.0.1:1337/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'Jan loaded model' },
    ],
  },
  {
    id: 'koboldcpp', label: 'KoboldCpp (local)', wire: 'openai', baseUrl: 'http://127.0.0.1:5001/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'KoboldCpp loaded model (any GGUF, incl. abliterated)' },
    ],
  },
  {
    id: 'venice', label: 'Venice AI (uncensored)', wire: 'openai', baseUrl: 'https://api.venice.ai/api/v1', envKey: 'VENICE_API_KEY',
    models: [
      { id: 'venice-uncensored-1-2', label: 'Venice Uncensored 1.2' },
      { id: 'deepseek-v4-1-flash-uncensored', label: 'DeepSeek V4.1 Flash Uncensored (Venice)', vision: true },
      { id: 'obliteratus-kimi-k3-1-pro', label: 'Obliteratus Kimi K3.1 Pro (Venice)', vision: true },
      { id: 'gemma-4-uncensored', label: 'Gemma 4 Uncensored (Venice)' },
      { id: 'olafangensan-glm-4.7-flash-heretic', label: 'GLM 4.7 Flash Heretic (Venice)' },
      { id: 'abliteration-abliterated-model-large-flash', label: 'Abliterated Large Flash (Venice)', vision: true },
      { id: 'qwen3-coder-480b-a35b-instruct-turbo', label: 'Qwen3 Coder 480B Turbo (Venice)' },
    ],
  },
  {
    id: 'abliteration', label: 'Abliteration.ai (abliterated)', wire: 'openai', baseUrl: 'https://api.abliteration.ai/v1', envKey: 'ABLITERATION_API_KEY',
    models: [
      { id: 'abliterated-model', label: 'Abliterated Model' },
      { id: 'abliterated-model-large-flash', label: 'Abliterated Large Flash', vision: true },
      { id: 'abliterated-model-large-v2', label: 'Abliterated Large v2', vision: true },
    ],
  },
  {
    id: 'featherless', label: 'Featherless (open/uncensored)', wire: 'openai', baseUrl: 'https://api.featherless.ai/v1', envKey: 'FEATHERLESS_API_KEY',
    models: [
      { id: 'cognitivecomputations/dolphin-2.9.2-qwen2-72b', label: 'Dolphin 2.9.2 Qwen2 72B (Featherless)' },
      { id: 'NousResearch/Hermes-3-Llama-3.1-405B', label: 'Hermes 3 405B (Featherless)' },
    ],
  },
  {
    // Azure OpenAI v1 API: base URL is https://<resource>.openai.azure.com/openai/v1
    // (set the resource endpoint in Settings -> Connection). Model ids are your
    // deployment names; the starters below assume deployments named like the models.
    id: 'azure', label: 'Azure OpenAI', wire: 'openai',
    baseUrl: 'https://{resource}.openai.azure.com/openai/v1', envKey: 'AZURE_OPENAI_API_KEY',
    models: [
      { id: 'gpt-5', label: 'GPT-5 (Azure deployment)', vision: true },
      { id: 'gpt-5-mini', label: 'GPT-5 Mini (Azure deployment)', vision: true },
      { id: 'gpt-4.1', label: 'GPT-4.1 (Azure deployment)', vision: true },
      { id: 'o3', label: 'o3 (Azure deployment)', vision: true },
    ],
  },
  {
    // Amazon Bedrock OpenAI-compatible Chat Completions on bedrock-runtime.
    // Auth is a Bedrock API key (bearer token) from the Bedrock console;
    // region is set in Settings -> Connection.
    id: 'bedrock', label: 'AWS Bedrock', wire: 'openai',
    baseUrl: 'https://bedrock-runtime.{region}.amazonaws.com/openai/v1', envKey: 'AWS_BEARER_TOKEN_BEDROCK',
    models: [
      { id: 'amazon.nova-pro-v1:0', label: 'Amazon Nova Pro (Bedrock)', vision: true },
      { id: 'amazon.nova-lite-v1:0', label: 'Amazon Nova Lite (Bedrock)', vision: true },
      { id: 'meta.llama3-3-70b-instruct-v1:0', label: 'Llama 3.3 70B (Bedrock)' },
      { id: 'openai.gpt-oss-120b-1:0', label: 'GPT-OSS 120B (Bedrock)' },
      { id: 'us.anthropic.claude-sonnet-4-6', label: 'Claude Sonnet (Bedrock, Converse models may not support Chat Completions)', vision: true },
    ],
  },
  {
    // Google Vertex AI OpenAI-compatible endpoint. Project + location are set
    // in Settings -> Connection; the "key" is a Google OAuth access token
    // (gcloud auth print-access-token), which expires — refresh it when calls 401.
    id: 'vertex', label: 'Google Vertex AI', wire: 'openai',
    baseUrl: 'https://aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/endpoints/openapi',
    envKey: 'VERTEX_ACCESS_TOKEN',
    models: [
      { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro (Vertex)', vision: true },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (Vertex)', vision: true },
      { id: 'meta/llama-3.3-70b-instruct-maas', label: 'Llama 3.3 70B (Vertex MaaS)' },
      { id: 'deepseek-ai/deepseek-r1-0528-maas', label: 'DeepSeek R1 (Vertex MaaS)' },
    ],
  },
  {
    id: 'ai21', label: 'AI21 Jamba ($10 trial credit, 7 days, no card — evaluation only)', wire: 'openai', baseUrl: 'https://api.ai21.com/studio/v1', envKey: 'AI21_API_KEY', privacy: 'Trial credit expires; evaluation use only per AI21 terms',
    models: [
      { id: 'jamba-large', label: 'Jamba Large (AI21)' },
      { id: 'jamba-mini', label: 'Jamba Mini (AI21)' },
    ],
  },
  {
    id: 'reka', label: 'Reka', wire: 'openai', baseUrl: 'https://api.reka.ai/v1', envKey: 'REKA_API_KEY',
    models: [
      { id: 'reka-edge-2603', label: 'Reka Edge (tools + vision)', vision: true },
      { id: 'reka-flash-3', label: 'Reka Flash 3 (no tool calling)' },
    ],
  },
  {
    id: 'upstage', label: 'Upstage Solar', wire: 'openai', baseUrl: 'https://api.upstage.ai/v1', envKey: 'UPSTAGE_API_KEY',
    models: [
      { id: 'solar-pro-4', label: 'Solar Pro 4 (Upstage)' },
      { id: 'solar-mini-4-5', label: 'Solar Mini 4.5 (Upstage)' },
      { id: 'solar-pro2', label: 'Solar Pro 2 (Upstage)' },
    ],
  },
  {
    id: 'minimax', label: 'MiniMax', wire: 'openai', baseUrl: 'https://api.minimax.io/v1', envKey: 'MINIMAX_API_KEY',
    models: [
      { id: 'MiniMax-M4', label: 'MiniMax M4', vision: true },
      { id: 'MiniMax-M4-Highspeed', label: 'MiniMax M4 Highspeed', vision: true },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax M3.1 Flash', vision: true },
      { id: 'MiniMax-M3', label: 'MiniMax M3', vision: true },
    ],
  },
  {
    id: 'stepfun', label: 'StepFun', wire: 'openai', baseUrl: 'https://api.stepfun.ai/v1', envKey: 'STEPFUN_API_KEY',
    models: [
      { id: 'step-5', label: 'Step 5 (StepFun)', vision: true },
      { id: 'step-3.7-flash', label: 'Step 3.7 Flash (StepFun)', vision: true },
      { id: 'step-3.5-flash', label: 'Step 3.5 Flash (StepFun)' },
    ],
  },
  {
    id: 'custom', label: 'Custom endpoint', wire: 'openai', baseUrl: 'http://localhost:9999/v1', keyless: true,
    models: [
      { id: 'local-model', label: 'Custom endpoint model (set URL in Settings)' },
    ],
  },
  {
    id: 'ovh', label: 'OVHcloud AI (No-key · No-signup)', privacy: 'EU hosted; 2 req/min per model; anonymous', wire: 'openai', baseUrl: 'https://oai.endpoints.kepler.ai.cloud.ovh.net/v1', keyless: true,
    models: [
      { id: 'DeepSeek-V4.1-Flash-1017', label: 'DeepSeek V4.1 Flash 1M (OVH keyless)' },
      { id: 'Qwen3.8-27B', label: 'Qwen3.8 27B (OVH keyless)' },
      { id: 'Qwen3.5-397B-A17B', label: 'Qwen3.5 397B (OVH keyless)' },
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (OVH keyless)' },
      { id: 'gpt-oss-20b', label: 'GPT-OSS 20B (OVH keyless)' },
      { id: 'Meta-Llama-3_3-70B-Instruct', label: 'Llama 3.3 70B (OVH keyless)' },
      { id: 'Mistral-Small-3.2-24B-Instruct-2506', label: 'Mistral Small 3.2 (OVH keyless)' },
      { id: 'gemma-4-26b-a4b', label: 'Gemma 4 26B (OVH keyless)' },
      { id: 'qwen3-vl-30b-a3b', label: 'Qwen3 VL 30B (OVH keyless)', vision: true },
      { id: 'Qwen2.5-VL-72B-Instruct', label: 'Qwen2.5 VL 72B (OVH keyless)', vision: true },
      { id: 'nemotron3-nano-30b', label: 'Nemotron 3 Nano 30B (OVH keyless)' },
      { id: 'Qwen3.5-9B', label: 'Qwen3.5 9B (OVH keyless)' },
      { id: 'Qwen3.6-27B', label: 'Qwen3.6 27B (OVH keyless)' },
      { id: 'qwen3.6-35b-a3b', label: 'Qwen3.6 35B A3B (OVH keyless)' },
      { id: 'nemotron3-omni-30b', label: 'Nemotron 3 Omni 30B (OVH keyless)', vision: true },
      { id: 'laguna-xs-2.1', label: 'Laguna XS 2.1 (OVH keyless)' },
      { id: 'Olala-v1.0-mini-7A1B', label: 'Olala Mini (OVH keyless)' },
      { id: 'Olala-v1.0-summarise', label: 'Olala Summarise (OVH keyless)' },
      { id: 'Olala-v1.0-translate', label: 'Olala Translate (OVH keyless)' },
      { id: 'Qwen3Guard-Gen-8B', label: 'Qwen3Guard 8B (OVH keyless)' },
      { id: 'solaria-3', label: 'Solaria 3 (OVH keyless)' },
      { id: 'clef-flash', label: 'Clef Flash (OVH keyless)' },
    ],
  },
  {
    id: 'baseten', label: 'Baseten (starter credit)', wire: 'openai', baseUrl: 'https://inference.baseten.co/v1', envKey: 'BASETEN_API_KEY',
    models: [
      { id: 'deepseek-ai/DeepSeek-V4.1', label: 'DeepSeek V4.1 (Baseten)' },
      { id: 'moonshotai/Kimi-K3', label: 'Kimi K3 (Baseten)' },
      { id: 'zai-org/GLM-5.4', label: 'GLM 5.4 (Baseten)' },
    ],
  },
  {
    id: 'pollinations', label: 'Pollinations (keyless, rate-limited)', wire: 'openai', baseUrl: 'https://text.pollinations.ai/openai', keyless: true,
    models: [
      { id: 'openai', label: 'Pollinations default (keyless)' },
      { id: 'openai-fast', label: 'Pollinations fast (keyless)' },
      { id: 'mistral', label: 'Pollinations Mistral (keyless)' },
      { id: 'openai-large', label: 'GPT Large (Pollinations, keyless)', vision: true },
      { id: 'qwen-coder', label: 'Qwen Coder (Pollinations, keyless)' },
      { id: 'llama', label: 'Llama (Pollinations, keyless)' },
      { id: 'deepseek', label: 'DeepSeek (Pollinations, keyless)' },
    ],
  },
  {
    id: 'kilo', label: 'Kilo Gateway (No-key · No-signup, may train on prompts)', wire: 'openai', baseUrl: 'https://ai-gateway.kilo.ai/api/v1', keyless: true, privacy: 'Free models may train on prompts — non-sensitive only',
    models: [
      { id: 'kilo-auto/free', label: 'Kilo Auto Free router (keyless)' },
      { id: 'openrouter/free', label: 'OpenRouter Free router via Kilo (keyless)' },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra 550B Free (Kilo keyless)' },
      { id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super VL Free (Kilo keyless)', vision: true },
      { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning Free (Kilo keyless)' },
      { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', label: 'Nemotron 3 Nano Omni Free (Kilo keyless)', vision: true },
      { id: 'prime-intellect/intellect-4:free', label: 'INTELLECT-4 Free (Kilo keyless)' },
      { id: 'upstage/solar-mini-4-5-free', label: 'Solar Mini 4.5 Free (Kilo keyless)' },
      { id: 'scaledown/toolcall:free', label: 'Toolcall Free (Kilo keyless)' },
      { id: 'scaledown/toolcall-fast:free', label: 'Toolcall Fast Free (Kilo keyless)' },
      { id: 'recursive/flint-v1.1:free', label: 'Flint 1.1 Free (Kilo keyless)' },
      { id: '~recursive/flint-latest:free', label: 'Flint Latest Free (Kilo keyless)' },
      { id: 'liquid/lfm-3-1.7b:free', label: 'LFM3 1.7B Free (Kilo keyless)' },
      { id: 'stealth/glyph-cluster', label: 'Glyph Cluster Free (Kilo keyless)' },
    ],
  },
  {
    id: 'jarvisclaw', label: 'JarvisClaw (No-key · No-signup router)', wire: 'openai', baseUrl: 'https://api.jarvisclaw.ai/v1', keyless: true, privacy: 'Terms not located — non-sensitive only',
    models: [
      { id: 'auto/free', label: 'JarvisClaw Auto Free (keyless)' },
    ],
  },
  {
    id: 'blockrun', label: 'BlockRun (No-key · No-signup, capacity limits)', wire: 'openai', baseUrl: 'https://blockrun.ai/api/v1', keyless: true, privacy: 'Free hosts may improve service with prompts; 429 capacity = auto-rotate',
    models: [
      { id: 'nvidia/nemotron-3-ultra-550b', label: 'Nemotron 3 Ultra 550B Free (BlockRun keyless)' },
      { id: 'nvidia/nemotron-3-super-120b', label: 'Nemotron 3.5 Super 120B Free (BlockRun keyless)' },
      { id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', label: 'Nemotron 3 Nano Omni Free (BlockRun keyless)', vision: true },
      { id: 'nvidia/nemotron-3.5-lightning', label: 'Nemotron 3.5 Lightning Free (BlockRun keyless)' },
      { id: 'nvidia/nemotron-3.5-bolt', label: 'Nemotron 3.5 Bolt Free (BlockRun keyless)' },
      { id: 'nvidia/minimax-m3.1-flash', label: 'MiniMax M3.1 Flash Free (BlockRun keyless)' },
      { id: 'stepfun/step-5-preview', label: 'Step 5 Preview Free (BlockRun keyless)' },
      { id: 'poolside/laguna-xs-2.1', label: 'Laguna XS 2.1 Free (BlockRun keyless)' },
      { id: 'thinkingmachines/inkling-2-small', label: 'Inkling 2 Small Free (BlockRun keyless)' },
    ],
  },
  {
    id: 'vlmrun', label: 'VLM Run (No-key · No-signup, tight caps)', wire: 'openai', baseUrl: 'https://gateway.vlm.run/v1/openai', keyless: true, privacy: '10/min, 30/hr, 100/day per IP; terms not located — non-sensitive only',
    models: [
      { id: 'qwen/qwen3.5-0.8b', label: 'Qwen3.5 0.8B (VLM Run keyless)' },
    ],
  },
  {
    id: 'flm', label: 'flm (No-key · No-signup, privacy unknown)', wire: 'openai', baseUrl: 'https://flm.stonech.at/v1', keyless: true, privacy: 'Operator/privacy unknown — fallback lane only, non-sensitive',
    models: [
      { id: 'auto', label: 'flm Auto router (keyless, privacy unknown)' },
    ],
  },
  {
    id: 'vireonix', label: 'Vireonix (No-key · ⚠ trains on prompts, non-sensitive only)', wire: 'openai', baseUrl: 'https://vireonix.ai/v1', keyless: true, privacy: 'Prompts/outputs may be retained and trained on — never secrets or private code',
    models: [
      { id: 'auto', label: 'Vireonix Auto (keyless, ⚠ trains on prompts)' },
    ],
  },
  {
    // Official anonymous lane: no Authorization header = anonymous key
    // 0000000000, lowest queue priority. Prompts run on volunteer hardware —
    // non-sensitive only, health-gated last in auto-rotation. Model roster
    // rotates with online workers; live discovery refreshes the picker.
    id: 'aihorde', label: 'AI Horde (No-key · No-signup, volunteer GPUs, slow queue)', wire: 'openai', baseUrl: 'https://oai.aihorde.net/v1', keyless: true, privacy: 'Prompts processed on volunteer hardware — non-sensitive only; anonymous = lowest priority',
    models: [
      { id: 'koboldcpp/gemma-4-12B-it', label: 'Gemma 4 12B (AI Horde keyless, volunteer)' },
      { id: 'koboldcpp/L3-8B-Stheno-v3.4-Q4_K_M', label: 'Stheno 8B (AI Horde keyless, volunteer)' },
      { id: 'koboldcpp/Apertus-v1.5-8B', label: 'Apertus 8B (AI Horde keyless, volunteer)' },
    ],
  },
  {
    // Builder Program: $25 Token Factory credit, 90-day expiry, prototyping
    // only. Official page says no card for AI Cloud credit; Token Factory
    // billing setup may require a bank card / $0 hold — labeled honestly.
    id: 'nebius', label: 'Nebius Token Factory (Builder $25 credit · 90 days · possible card hold)', wire: 'openai', baseUrl: 'https://api.tokenfactory.nebius.com/v1', envKey: 'NEBIUS_API_KEY', privacy: 'Builder credit: prototyping only, expires 90 days; billing setup may require a card',
    models: [
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Nebius Builder credit)' },
      { id: 'moonshotai/Kimi-K2.5', label: 'Kimi K2.5 (Nebius Builder credit)' },
      { id: 'MiniMaxAI/MiniMax-M3', label: 'MiniMax M3 (Nebius Builder credit)', vision: true },
    ],
  },
  {
    // $5/month free credit per team on free-tier-eligible models; payment
    // method required; buying credits ends the monthly free credit.
    id: 'vercel', label: 'Vercel AI Gateway ($5/mo free credit · payment method required)', wire: 'openai', baseUrl: 'https://ai-gateway.vercel.sh/v1', envKey: 'AI_GATEWAY_API_KEY', privacy: 'Free credit: subset of models, lower limits; ends once credits are purchased',
    models: [
      { id: 'nvidia/nemotron-3.5-lightning-free', label: 'Nemotron 3.5 Lightning Free (Vercel Gateway)' },
      { id: 'openai/gpt-5.4-mini', label: 'GPT-5.4 Mini (Vercel Gateway credit)', vision: true },
      { id: 'anthropic/claude-sonnet-4.6', label: 'Claude Sonnet 4.6 (Vercel Gateway credit)', vision: true },
    ],
  },
  {
    id: 'hanzo', label: 'Hanzo AI ($5 trial credit, no card)', wire: 'openai', baseUrl: 'https://api.hanzo.ai/v1', envKey: 'HANZO_API_KEY', privacy: 'Trial credit for new accounts; then pay-as-you-go',
    models: [
      { id: 'enso-auto', label: 'Enso Auto router (Hanzo trial)' },
      { id: 'zen6-coder', label: 'Zen6 Coder (Hanzo trial)' },
      { id: 'zen6', label: 'Zen6 (Hanzo trial)', vision: true },
    ],
  },
  {
    id: 'infercom', label: 'Infercom (€5 free credit · 90 days · no card, EU)', wire: 'openai', baseUrl: 'https://api.infercom.ai/v1', envKey: 'INFERCOM_API_KEY', privacy: 'EU sovereign models processed in Munich; global catalog models processed outside EU',
    models: [
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (Infercom €5 credit)' },
      { id: 'gemma-4-31B-it', label: 'Gemma 4 31B (Infercom €5 credit)', vision: true },
      { id: 'GLM-5.3', label: 'GLM 5.3 (Infercom €5 credit)' },
      { id: 'MiniMax-M3.1-Flash', label: 'MiniMax M3.1 Flash (Infercom €5 credit)' },
    ],
  },
  {
    id: 'regolo', label: 'Regolo (30-day trial · 1M tokens/day · no card, EU)', wire: 'openai', baseUrl: 'https://api.regolo.ai/v1', envKey: 'REGOLO_API_KEY', privacy: 'EU-hosted, zero-data-retention positioning; trial once per subscriber',
    models: [
      { id: 'gpt-oss-120b', label: 'GPT-OSS 120B (Regolo trial)' },
      { id: 'qwen3.8-27b', label: 'Qwen3.8 27B (Regolo trial)' },
      { id: 'glm5.3', label: 'GLM 5.3 (Regolo trial)' },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek V4.1 Flash (Regolo trial)' },
      { id: 'gemma4-31b', label: 'Gemma 4 31B (Regolo trial)', vision: true },
    ],
  },
]

const BY_ID = new Map(PROVIDERS.map(p => [p.id, p]))

export interface ParsedModel {
  provider: Provider | null
  /** Model id as sent on the wire. */
  wireModel: string
}

/** Split "provider/model" when the first segment is a known provider. */
export function parseModelId(id: string): ParsedModel {
  const slash = id.indexOf('/')
  if (slash > 0) {
    const provider = BY_ID.get(id.slice(0, slash))
    if (provider) return { provider, wireModel: id.slice(slash + 1) }
  }
  return { provider: null, wireModel: id }
}

export function providerById(id: string): Provider | undefined {
  return BY_ID.get(id)
}

/**
 * The provider as requests should see it: the custom endpoint URL replaces the
 * placeholder base, and Cloudflare's {account} is filled from Settings (or the
 * CLOUDFLARE_ACCOUNT_ID environment variable, read by the caller).
 */
export interface ProviderOptions {
  customBaseUrl?: string
  cloudflareAccountId?: string
  azureEndpoint?: string
  bedrockRegion?: string
  vertexProject?: string
  vertexLocation?: string
}

export function effectiveProvider(provider: Provider, opts: ProviderOptions = {}): Provider {
  if (provider.id === 'custom' && opts.customBaseUrl) {
    return { ...provider, baseUrl: opts.customBaseUrl }
  }
  if (provider.id === 'azure' && opts.azureEndpoint?.trim()) {
    let endpoint = opts.azureEndpoint.trim().replace(/\/+$/, '')
    if (!endpoint.endsWith('/openai/v1')) endpoint = `${endpoint}/openai/v1`
    return { ...provider, baseUrl: endpoint }
  }
  let baseUrl = provider.baseUrl
  if (baseUrl.includes('{account}')) {
    baseUrl = baseUrl.replace('{account}', (opts.cloudflareAccountId ?? '').trim() || '{account}')
  }
  if (baseUrl.includes('{region}')) {
    baseUrl = baseUrl.replace('{region}', (opts.bedrockRegion ?? '').trim() || 'us-east-1')
  }
  if (baseUrl.includes('{project}')) {
    baseUrl = baseUrl
      .replace('{project}', (opts.vertexProject ?? '').trim() || '{project}')
      .replace('{location}', (opts.vertexLocation ?? '').trim() || 'global')
  }
  return baseUrl === provider.baseUrl ? provider : { ...provider, baseUrl }
}

/** Catalog entries for every provider model, with provider-prefixed ids. */
export function providerCatalog(): { id: string; label: string; vision: boolean; badges: string[] }[] {
  return PROVIDERS.flatMap(p => p.models.map(m => ({
    id: `${p.id}/${m.id}`,
    label: m.label,
    vision: Boolean(m.vision),
    badges: badgesForModel(`${p.id}/${m.id}`, m.label),
  })))
}

export function providerModelInfo(id: string): { id: string; label: string; vision: boolean; badges: string[] } | null {
  const { provider, wireModel } = parseModelId(id)
  if (!provider) return null
  const known = provider.models.find(m => m.id === wireModel)
  return {
    id,
    label: known?.label ?? `${provider.label} ${wireModel}`,
    vision: Boolean(known?.vision) || /vision|vl|gpt-5|claude|gemini|grok-4/i.test(wireModel),
    badges: badgesForModel(id, known?.label ?? ''),
  }
}
