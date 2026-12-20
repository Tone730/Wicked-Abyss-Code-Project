# Abyss Model Foundry + Wicked730

Honest scope: fine-tuning/abliterating open weights yes; pretraining a
frontier model from scratch no (compute/data scale). Wicked730 coexists with
every other model — nothing removed, no default-model hijack.

## Base catalog (verify license on the model card before shipping derivatives)
| Base | License (typical) | Fit |
|---|---|---|
| Qwen3 / Qwen3-Coder | Apache 2.0 | Coding, tools, long context — recommended |
| DeepSeek V3/R1 distills | MIT | Reasoning/coding |
| Kimi K2 | Modified MIT | Agentic, long context |
| gpt-oss | Apache 2.0 | OpenAI open weights |
| Llama | Llama Community | Ecosystem, restrictions |
| Mistral | Apache 2.0 (many) | Efficient |
| Gemma | Gemma Terms | Small/multimodal |
| GLM / Yi | Apache/MIT variants | Multilingual |
| Hermes/Dolphin | Base-dependent | Uncensored starting points |
| OLMo/SmolLM/Apertus | Fully open (weights+data+code) | Transparency, smaller |

## Pipeline
Dataset builder (chats/corrections/vault/council winners/tool traces, PR I/V/W)
→ SFT/LoRA/QLoRA configs (Unsloth/Axolotl/LLaMA-Factory/TRL/torchtune presets
generated in Foundry panel) → abliteration helper (Z) → GGUF quantize →
Ollama Modelfile / LM Studio / llama.cpp / vLLM serving → HF upload + model
card → picker as first-class `ollama/wicked730` → benchmark vs base (I) +
council A/B (L) → versioned releases with rollback.

## Learning hooks
Toggleable local-first event export (PR V) feeds Wicked730: chats with any
model (teacher/distillation + shadow learning), images (vision sidecar
caption/OCR), audio, code, errors, feedback. Capability front-loaded via
knowledge packs/RAG/few-shot/adapters to minimize training.

## Compute
Consumer GPU for LoRA/QLoRA on 7-32B; cloud rental presets RunPod/Vast (K)
for full fine-tunes, cost estimated before launch. Training runs external;
AbyssCode generates configs and tracks runs.
