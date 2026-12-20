# Free providers for regular use + building (verified 2026-12-20)

Paste keys into Settings → Connection (encrypted per provider). Models are
first-class for everyday chat/coding, council and router/failover — not just
teaching. Badges: No-key / Free / Key.

| Provider | Access | Highlights | Limits/privacy |
|---|---|---|---|
| OVHcloud | No-key anonymous | 33 models: DeepSeek V4.1 Flash 1M, Qwen3.8, GPT-OSS, Llama 3.3 70B, VL | Anonymous rate limits; hosted EU |
| Pollinations | No-key | openai-fast etc. | Rate-limited; rotating roster |
| Groq | Free key | 11 models, GPT-OSS 120B/20B, Qwen3.8-27B, Whisper | Free-tier rate limits |
| Google Gemini | Free key | 75 models, Flash 1M, Gemma 4, image/TTS/embed | Free tier may use data — labeled |
| OpenRouter | Free key | 14 :free models, Nemotron Ultra 1M, GLM-5.3 free | 50/day free; some train on data |
| Cloudflare Workers AI | Free key | 54 models, GPT-OSS, Llama 3.3, GLM, DeepSeek, FLUX | 10k Neurons/day, zero-retention |
| NVIDIA NIM | Free key | 33 models, Nemotron Ultra, GLM-Flash, Kimi | ~40 RPM prototyping; listed≠enabled |
| Cohere | Trial key | 40 models, Command A+, North Mini Code, Embed/Rerank | Trial limits |
| Baseten | Starter credit | DeepSeek V4.1, Kimi K3, GLM 5.4 | Finite credit, then paid |

NOT free (do not prompt signup): Z.ai, SambaNova (payment at signup,
Rafael firsthand). Retired/gone: GitHub Models, Mistral free tier.

Router/failover: fallback chain (Start) + router rules (Reach) rotate across
free providers on rate limits with context carry-over (L). Council presets can
mix free models. Usage/quota: Settings → Usage + provider dashboards.

## Open-source / open-weights local models (one-click Ollama pull)
Truly open (weights+data+code): OLMo, SmolLM, Apertus, EuroLLM, StarCoder.
Permissive open-weights: Qwen [Apache], DeepSeek [MIT], Mistral [Apache],
Phi [MIT], gpt-oss [Apache], GLM, Kimi, Gemma [Gemma Terms], Llama [Community].
License badges in picker labels; filter by searching license name.
