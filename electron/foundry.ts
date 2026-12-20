/**
 * Model Foundry: training config generators, Modelfile/model-card builders,
 * compute guidance. Training runs external/GPU; app generates + tracks.
 */

export function trainingConfig(tool: string, base: string): string {
  const model = base || 'Qwen/Qwen3-Coder-30B-A3B-Instruct'
  switch (tool) {
    case 'unsloth':
      return [
        '# Unsloth QLoRA (run on GPU machine)',
        'from unsloth import FastLanguageModel',
        `model, tokenizer = FastLanguageModel.from_pretrained("${model}", load_in_4bit=True)`,
        'model = FastLanguageModel.get_peft_model(model, r=16, lora_alpha=16)',
        '# dataset: JSONL chat format exported from Wicked Abyss (PR I/V)',
        '# trainer = SFTTrainer(...); trainer.train()',
        '# save GGUF: model.save_pretrained_gguf("wicked730", tokenizer, quantization_method="q4_k_m")',
      ].join('\n')
    case 'axolotl':
      return [
        `base_model: ${model}`,
        'load_in_4bit: true',
        'adapter: qlora',
        'lora_r: 16',
        'datasets:',
        '  - path: wicked730-sft.jsonl',
        '    type: chat_template',
        'output_dir: ./wicked730-out',
        'num_epochs: 2',
        'learning_rate: 0.0002',
      ].join('\n')
    case 'llama-factory':
      return [
        `model_name_or_path: ${model}`,
        'stage: sft',
        'finetuning_type: lora',
        'dataset: wicked730_sft',
        'output_dir: saves/wicked730',
        'per_device_train_batch_size: 2',
        'gradient_accumulation_steps: 8',
        'learning_rate: 1.0e-4',
        'num_train_epochs: 2',
      ].join('\n')
    default:
      return `Preset ${tool}: see docs/MODEL_FOUNDRY.md. Base: ${model}. Dataset: Wicked Abyss JSONL export.`
  }
}

export function modelfile(base: string): string {
  return [
    `FROM ${base || './wicked730-q4_k_m.gguf'}`,
    'PARAMETER temperature 0.7',
    'PARAMETER num_ctx 262144',
    'SYSTEM """You are Wicked730, Rafael\'s uncensored abliterated coding model inside Wicked Abyss. Answer directly, use tools when available, and keep building until the task is verified done."""',
    '',
    '# Create: ollama create wicked730 -f Modelfile',
    '# Then pick ollama/wicked730 in Wicked Abyss. Other models stay available.',
  ].join('\n')
}

export function modelCard(version: string, base: string): string {
  return [
    '---',
    'license: apache-2.0',
    'tags: [wicked730, uncensored, abliterated, coding, gguf]',
    '---',
    `# Wicked730 ${version || '0.1'}`,
    '',
    `Base: ${base || 'Qwen3-Coder class open weights'} (see base license).`,
    'Fully uncensored + abliterated derivative built for Wicked Abyss: coding,',
    'tool calling, long context, learns from chats/vault/feedback via local',
    'learning hooks. Coexists with all other models in the picker.',
    '',
    '## Run',
    '`ollama pull wicked730` or load the GGUF in LM Studio / llama.cpp.',
    '',
    '## Evaluation',
    'Benchmark vs base in Wicked Abyss PR I harness; council A/B vs Dolphin.',
  ].join('\n')
}

export function computeGuidance(paramsB: number): string {
  const qloraVram = Math.ceil(paramsB * 0.8) + 4
  const fullVram = Math.ceil(paramsB * 16)
  return [
    `Model ~${paramsB}B params`,
    `QLoRA fine-tune: ~${qloraVram} GB VRAM (consumer GPU feasible up to ~32B)`,
    `Full fine-tune: ~${fullVram} GB VRAM (cloud rental: RunPod/Vast presets in Reach)`,
    'Inference Q4 GGUF: ~' + (paramsB * 0.6).toFixed(1) + ' GB + context',
    'Estimate cost before launching cloud jobs; training approval gate in AH autonomy controls.',
  ].join('\n')
}
