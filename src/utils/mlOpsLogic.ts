import type { EvalCase, FineTuneConfig } from '../types/bharat';

/**
 * Extracts <think>...</think> reasoning traces emitted by open-weight reasoning models
 * (DeepSeek-R1, Qwen3, QwQ) into separate thought and answer strings.
 */
export function parseThinkTags(rawText: string): { thought: string; answer: string } {
  if (!rawText.includes('<think>')) {
    return { thought: '', answer: rawText };
  }

  const thoughts: string[] = [];
  let remaining = rawText;

  // Closed <think>...</think> blocks
  remaining = remaining.replace(/<think>([\s\S]*?)<\/think>/gi, (_match, inner: string) => {
    const trimmed = inner.trim();
    if (trimmed) thoughts.push(trimmed);
    return '';
  });

  // Unclosed <think>... block while streaming
  const openIdx = remaining.search(/<think>/i);
  if (openIdx !== -1) {
    const partialThought = remaining.slice(openIdx + 7).trim();
    if (partialThought) thoughts.push(partialThought);
    remaining = remaining.slice(0, openIdx);
  }

  return {
    thought: thoughts.join('\n\n'),
    answer: remaining.trimStart(),
  };
}

export interface DatasetValidationSummary {
  validRows: number;
  invalidRows: Array<{ line: number; reason: string }>;
  estimatedTokens: number;
  formatDetected: 'chat-messages' | 'alpaca-instruct' | 'mixed' | 'empty';
}

/**
 * Validates JSONL fine-tuning datasets supporting ChatML (`messages`) and Alpaca (`instruction`/`output`) schemas.
 */
export function validateJsonlDataset(rawJsonl: string): DatasetValidationSummary {
  const lines = rawJsonl
    .split(/\r?\n/)
    .map((l, idx) => ({ text: l.trim(), line: idx + 1 }))
    .filter((item) => item.text.length > 0);

  if (lines.length === 0) {
    return { validRows: 0, invalidRows: [], estimatedTokens: 0, formatDetected: 'empty' };
  }

  let validRows = 0;
  let chatCount = 0;
  let alpacaCount = 0;
  let totalChars = 0;
  const invalidRows: Array<{ line: number; reason: string }> = [];

  for (const item of lines) {
    try {
      const parsed = JSON.parse(item.text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        invalidRows.push({ line: item.line, reason: 'Line must be a JSON object' });
        continue;
      }

      if (Array.isArray(parsed.messages) && parsed.messages.length >= 2) {
        const hasValidMsgs = parsed.messages.every(
          (m) =>
            m &&
            typeof m === 'object' &&
            typeof (m as { role?: unknown }).role === 'string' &&
            typeof (m as { content?: unknown }).content === 'string'
        );
        if (!hasValidMsgs) {
          invalidRows.push({ line: item.line, reason: 'Each message needs string role and content' });
          continue;
        }
        validRows++;
        chatCount++;
        totalChars += item.text.length;
      } else if (
        typeof parsed.instruction === 'string' &&
        parsed.instruction.trim().length > 0 &&
        typeof parsed.output === 'string' &&
        parsed.output.trim().length > 0
      ) {
        validRows++;
        alpacaCount++;
        totalChars += item.text.length;
      } else {
        invalidRows.push({
          line: item.line,
          reason: 'Expected `messages` array (>=2 turns) or `instruction` + `output` strings',
        });
      }
    } catch {
      invalidRows.push({ line: item.line, reason: 'Invalid JSON syntax' });
    }
  }

  const formatDetected =
    validRows === 0
      ? 'empty'
      : chatCount > 0 && alpacaCount > 0
      ? 'mixed'
      : chatCount > 0
      ? 'chat-messages'
      : 'alpaca-instruct';

  return {
    validRows,
    invalidRows,
    estimatedTokens: Math.ceil(totalChars / 4),
    formatDetected,
  };
}

export interface VramEstimate {
  weightsGb: number;
  optimizerAndGradsGb: number;
  activationsGb: number;
  totalGb: number;
  recommendedGpu: string;
}

/**
 * Deterministic VRAM estimator for local open-weight LLM training & fine-tuning.
 */
export function estimateTrainingVramGb(config: Pick<
  FineTuneConfig,
  'baseParamsBillions' | 'method' | 'loraRank' | 'batchSize' | 'seqLength'
>): VramEstimate {
  const paramsB = Math.max(0.5, config.baseParamsBillions);
  const seqFactor = (config.seqLength / 2048) * Math.max(1, config.batchSize);

  let weightsGb = 0;
  let optimizerAndGradsGb = 0;
  let activationsGb = 0;

  switch (config.method) {
    case 'qlora-4bit':
      weightsGb = paramsB * 0.55; // 4-bit NF4 + double quant overhead
      optimizerAndGradsGb = paramsB * 0.08 * (config.loraRank / 16);
      activationsGb = 1.4 + seqFactor * 0.45 * Math.sqrt(paramsB);
      break;
    case 'lora-16bit':
      weightsGb = paramsB * 2.0; // BF16 weights
      optimizerAndGradsGb = paramsB * 0.14 * (config.loraRank / 16);
      activationsGb = 1.8 + seqFactor * 0.55 * Math.sqrt(paramsB);
      break;
    case 'dpo':
      weightsGb = paramsB * 1.1; // 4-bit policy + ref adapter overhead
      optimizerAndGradsGb = paramsB * 0.16 * (config.loraRank / 16);
      activationsGb = 2.2 + seqFactor * 0.75 * Math.sqrt(paramsB);
      break;
    case 'full-sft':
      weightsGb = paramsB * 2.0;
      optimizerAndGradsGb = paramsB * 12.0; // AdamW FP32 states + grads
      activationsGb = 3.0 + seqFactor * 0.9 * Math.sqrt(paramsB);
      break;
  }

  const round1 = (n: number) => Number(n.toFixed(1));
  const totalGb = round1(weightsGb + optimizerAndGradsGb + activationsGb);

  let recommendedGpu = '1x RTX 3060 / 4060 Ti (12–16 GB)';
  if (totalGb > 80) recommendedGpu = '2x–4x H100 / A100 (80 GB) with FSDP / DeepSpeed ZeRO-3';
  else if (totalGb > 48) recommendedGpu = '1x A100 / H100 (80 GB)';
  else if (totalGb > 24) recommendedGpu = '1x A6000 / L40S (48 GB)';
  else if (totalGb > 16) recommendedGpu = '1x RTX 3090 / 4090 (24 GB)';

  return {
    weightsGb: round1(weightsGb),
    optimizerAndGradsGb: round1(optimizerAndGradsGb),
    activationsGb: round1(activationsGb),
    totalGb,
    recommendedGpu,
  };
}

export function generateAxolotlYaml(config: FineTuneConfig): string {
  const isQlosa = config.method === 'qlora-4bit' || config.method === 'dpo';
  const adapterBlock =
    config.method === 'full-sft'
      ? ''
      : `adapter: ${isQlosa ? 'qlora' : 'lora'}
lora_r: ${config.loraRank}
lora_alpha: ${config.loraAlpha}
lora_dropout: 0.05
lora_target_linear: true`;

  return `# Bharat AI — Self-Hosted Open-Weight Fine-Tuning Spec (Axolotl)
base_model: ${config.baseModel}
model_type: AutoModelForCausalLM
tokenizer_type: AutoTokenizer

load_in_4bit: ${isQlosa}
bf16: auto
tf32: false
gradient_checkpointing: true
flash_attention: true

${adapterBlock}

datasets:
  - path: ./dataset.jsonl
    type: chat_template

output_dir: ./outputs/${config.jobName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}
sequence_len: ${config.seqLength}
sample_packing: true
micro_batch_size: ${config.batchSize}
gradient_accumulation_steps: 4
num_epochs: ${config.epochs}
optimizer: paged_adamw_8bit
lr_scheduler: cosine
learning_rate: ${config.learningRate}
warmup_ratio: 0.05
logging_steps: 5
save_strategy: epoch
`;
}

export function generateQlokaPythonScript(config: FineTuneConfig): string {
  const is4Bit = config.method === 'qlora-4bit' || config.method === 'dpo';
  return `# Bharat AI — Local Open-Weight Fine-Tuning Script (PyTorch + PEFT + TRL)
# Install: pip install torch transformers peft trl datasets bitsandbytes accelerate

import torch
from datasets import load_dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
from peft import LoraConfig
from trl import SFTTrainer, SFTConfig

BASE_MODEL = "${config.baseModel}"
DATASET_PATH = "dataset.jsonl"
OUTPUT_DIR = "./outputs/${config.jobName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}"

tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)
if tokenizer.pad_token is None:
    tokenizer.pad_token = tokenizer.eos_token

bnb_config = ${
    is4Bit
      ? `BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
)`
      : 'None'
  }

model = AutoModelForCausalLM.from_pretrained(
    BASE_MODEL,
    quantization_config=bnb_config,
    device_map="auto",
    torch_dtype=torch.bfloat16,
)

peft_config = ${
    config.method === 'full-sft'
      ? 'None'
      : `LoraConfig(
    r=${config.loraRank},
    lora_alpha=${config.loraAlpha},
    lora_dropout=0.05,
    target_modules="all-linear",
    task_type="CAUSAL_LM",
)`
  }

dataset = load_dataset("json", data_files=DATASET_PATH, split="train")

trainer = SFTTrainer(
    model=model,
    train_dataset=dataset,
    peft_config=peft_config,
    args=SFTConfig(
        output_dir=OUTPUT_DIR,
        num_train_epochs=${config.epochs},
        per_device_train_batch_size=${config.batchSize},
        gradient_accumulation_steps=4,
        learning_rate=${config.learningRate},
        max_length=${config.seqLength},
        bf16=True,
        logging_steps=5,
        save_strategy="epoch",
    ),
)

trainer.train()
trainer.save_model(OUTPUT_DIR)
print(f"Saved fine-tuned Bharat AI model to {OUTPUT_DIR}")
`;
}

export function generateSelfHostedComposeYaml(): string {
  return `# Bharat AI — Complete Self-Hosted Open-Weight Multimodal AI Stack
# Run: docker compose up -d
# Zero paid third-party AI APIs — 100% open-weight local models.

services:
  ollama:
    image: ollama/ollama:latest
    container_name: bharat-ollama
    ports:
      - "11434:11434"
    volumes:
      - ollama_data:/root/.ollama
    restart: unless-stopped
    # Uncomment for NVIDIA GPU acceleration:
    # deploy:
    #   resources:
    #     reservations:
    #       devices:
    #         - driver: nvidia
    #           count: all
    #           capabilities: [gpu]

  comfyui:
    image: yanwk/comfyui-boot:cu124-slim
    container_name: bharat-comfyui
    ports:
      - "8188:8188"
    volumes:
      - comfy_models:/root/ComfyUI/models
      - comfy_output:/root/ComfyUI/output
    restart: unless-stopped

  faster-whisper:
    image: fedirz/faster-whisper-server:latest-cpu
    container_name: bharat-whisper
    ports:
      - "8001:8000"
    environment:
      - WHISPER__MODEL=Systran/faster-whisper-medium
    restart: unless-stopped

  kokoro-tts:
    image: ghcr.io/remsky/kokoro-fastapi-cpu:latest
    container_name: bharat-kokoro-tts
    ports:
      - "8880:8880"
    restart: unless-stopped

  searxng:
    image: searxng/searxng:latest
    container_name: bharat-searxng
    ports:
      - "8080:8080"
    environment:
      - SEARXNG_BASE_URL=http://127.0.0.1:8080/
    restart: unless-stopped

volumes:
  ollama_data:
  comfy_models:
  comfy_output:
`;
}

/**
 * Deterministic model evaluation assertion grader.
 */
export function evaluateCaseOutput(evalCase: EvalCase, modelOutput: string): boolean {
  const cleaned = modelOutput.trim();
  if (!cleaned) return false;

  if (evalCase.matchType === 'contains') {
    return cleaned.toLowerCase().includes(evalCase.expected.trim().toLowerCase());
  }

  if (evalCase.matchType === 'regex') {
    try {
      const re = new RegExp(evalCase.expected, 'i');
      return re.test(cleaned);
    } catch {
      return false;
    }
  }

  if (evalCase.matchType === 'numeric') {
    const target = Number(evalCase.expected);
    if (!Number.isFinite(target)) return false;
    const nums = cleaned.match(/-?\d+(?:\.\d+)?/g);
    if (!nums) return false;
    return nums.some((n) => Math.abs(Number(n) - target) <= 1e-4);
  }

  return false;
}
