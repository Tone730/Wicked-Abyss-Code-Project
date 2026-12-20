# Wicked730 family + DeepSeek featured

## Family (co-learn, specialize, teach each other)
- **Wicked730** (Qwen-Coder base): primary coding/tool model.
- **Wicked730-Deep** (DeepSeek base recreate): reasoning/deep analysis.
- **Wicked730-Vision** (VL/general): images, OCR, general chat.
Council preset: ask all three, judge merges (PR L). Task router: code →
Wicked730, reasoning → Deep, images → Vision, grunt → free/keyless.
Co-learning daemon: shared learning-event store (PR V), teach-back (each
model's wins become SFT data for siblings), per-model LoRA adapters,
eval-gated promotion + rollback (AG foundry). Toggleable, local-first.

## DeepSeek featured family [MIT]
V3/V3.1/V4.1 Flash (1M ctx, OVH keyless + Baseten + Venice uncensored),
R1 reasoning distills, Coder V2, OCR/VL, huihui abliterated variants.
One-click local pull via Ollama; cloud via DeepSeek/OpenRouter/Together/
Fireworks/DeepInfra/Novita/NVIDIA/Cloudflare/HF providers in catalog.
