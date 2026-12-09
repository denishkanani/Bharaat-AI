import type {
  EngineHealthItem,
  FineTuneConfig,
  LocalEngineProvider,
  LocalModelEntry,
  RuntimeEngineSettings,
} from '../types/bharat.ts';
import { checkFfmpegAvailable } from './ffmpegMedia.ts';

function normalizeEngineUrl(raw: string | undefined, fallback: string): string {
  const candidate = (raw ?? '').trim() || fallback;
  if (!candidate) return '';
  try {
    const u = new URL(candidate);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    if (
      u.hostname === '169.254.169.254' ||
      u.hostname === 'metadata.google.internal' ||
      u.hostname === 'fd00:ec2::254'
    ) {
      return '';
    }
    return u.origin + u.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const runtimeOverrides: Partial<RuntimeEngineSettings> = {
  defaultTemperature: 0.4,
  defaultMaxTokens: 2048,
};

export function getEngineConfig() {
  return {
    ollamaUrl: normalizeEngineUrl(
      runtimeOverrides.ollamaUrl ?? process.env.OLLAMA_BASE_URL,
      'http://127.0.0.1:11434'
    ),
    vllmUrl: normalizeEngineUrl(
      runtimeOverrides.vllmUrl ?? process.env.VLLM_BASE_URL,
      'http://127.0.0.1:8000'
    ),
    comfyUrl: normalizeEngineUrl(
      runtimeOverrides.comfyUrl ?? process.env.COMFYUI_BASE_URL,
      'http://127.0.0.1:8188'
    ),
    whisperUrl: normalizeEngineUrl(
      runtimeOverrides.whisperUrl ?? process.env.WHISPER_BASE_URL,
      'http://127.0.0.1:8001'
    ),
    ttsUrl: normalizeEngineUrl(
      runtimeOverrides.ttsUrl ?? process.env.TTS_BASE_URL,
      'http://127.0.0.1:8880'
    ),
    searxngUrl: normalizeEngineUrl(
      runtimeOverrides.searxngUrl ?? process.env.SEARXNG_BASE_URL,
      ''
    ),
    trainerUrl: normalizeEngineUrl(
      runtimeOverrides.trainerUrl ?? process.env.TRAINER_BASE_URL,
      ''
    ),
    defaultTemperature: runtimeOverrides.defaultTemperature ?? 0.4,
    defaultMaxTokens: runtimeOverrides.defaultMaxTokens ?? 2048,
  };
}

export function updateRuntimeEngineSettings(
  patch: Partial<RuntimeEngineSettings>
): RuntimeEngineSettings {
  const urlFields = [
    'ollamaUrl',
    'vllmUrl',
    'comfyUrl',
    'whisperUrl',
    'ttsUrl',
    'searxngUrl',
    'trainerUrl',
  ] as const;

  for (const field of urlFields) {
    if (typeof patch[field] === 'string') {
      const val = patch[field]!.trim();
      if (!val) {
        runtimeOverrides[field] = '';
      } else {
        const normalized = normalizeEngineUrl(val, '');
        if (!normalized) {
          throw new Error(`Invalid or blocked endpoint URL for ${field}. Only safe http/https URLs are permitted.`);
        }
        runtimeOverrides[field] = normalized;
      }
    }
  }

  if (typeof patch.defaultTemperature === 'number' && Number.isFinite(patch.defaultTemperature)) {
    runtimeOverrides.defaultTemperature = Math.max(
      0,
      Math.min(2, Math.round(patch.defaultTemperature * 100) / 100)
    );
  }
  if (typeof patch.defaultMaxTokens === 'number' && Number.isFinite(patch.defaultMaxTokens)) {
    runtimeOverrides.defaultMaxTokens = Math.max(
      128,
      Math.min(32768, Math.round(patch.defaultMaxTokens))
    );
  }

  return getEngineConfig();
}

async function probeHttp(url: string, timeoutMs = 1500): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function listLocalModels(): Promise<LocalModelEntry[]> {
  const cfg = getEngineConfig();
  const models: LocalModelEntry[] = [];

  if (cfg.ollamaUrl) {
    try {
      const res = await probeHttp(`${cfg.ollamaUrl}/api/tags`, 1800);
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{
            name: string;
            size?: number;
            modified_at?: string;
            details?: {
              parameter_size?: string;
              quantization_level?: string;
              family?: string;
            };
          }>;
        };
        for (const m of data.models ?? []) {
          models.push({
            name: m.name,
            provider: 'ollama',
            sizeBytes: m.size,
            parameterSize: m.details?.parameter_size,
            quantization: m.details?.quantization_level,
            family: m.details?.family,
            modifiedAt: m.modified_at,
          });
        }
      }
    } catch {
      // Ollama offline
    }
  }

  if (cfg.vllmUrl) {
    try {
      const res = await probeHttp(`${cfg.vllmUrl}/v1/models`, 1800);
      if (res.ok) {
        const data = (await res.json()) as {
          data?: Array<{ id: string; owned_by?: string }>;
        };
        for (const m of data.data ?? []) {
          models.push({
            name: m.id,
            provider: 'vllm',
            family: m.owned_by || 'OpenAI-Compatible Local',
          });
        }
      }
    } catch {
      // vLLM offline
    }
  }

  return models;
}

export async function probeAllEngines(): Promise<{
  engines: EngineHealthItem[];
  models: LocalModelEntry[];
}> {
  const cfg = getEngineConfig();

  const [models, comfyCheck, whisperCheck, ttsCheck, searxCheck, trainerCheck, ffmpegCheck] =
    await Promise.all([
      listLocalModels(),
      (async () => {
        if (!cfg.comfyUrl) return false;
        try {
          const r = await probeHttp(`${cfg.comfyUrl}/system_stats`, 1200);
          return r.ok;
        } catch {
          return false;
        }
      })(),
      (async () => {
        if (!cfg.whisperUrl) return false;
        try {
          const r = await probeHttp(`${cfg.whisperUrl}/health`, 1200);
          return r.ok;
        } catch {
          return false;
        }
      })(),
      (async () => {
        if (!cfg.ttsUrl) return false;
        try {
          const r = await probeHttp(`${cfg.ttsUrl}/health`, 1200);
          return r.ok;
        } catch {
          return false;
        }
      })(),
      (async () => {
        if (!cfg.searxngUrl) return false;
        try {
          const r = await probeHttp(`${cfg.searxngUrl}/config`, 1200);
          return r.ok;
        } catch {
          return false;
        }
      })(),
      (async () => {
        if (!cfg.trainerUrl) return false;
        try {
          const r = await probeHttp(`${cfg.trainerUrl}/health`, 1200);
          return r.ok;
        } catch {
          return false;
        }
      })(),
      checkFfmpegAvailable(),
    ]);

  const ollamaModels = models.filter((m) => m.provider === 'ollama').map((m) => m.name);
  const vllmModels = models.filter((m) => m.provider === 'vllm').map((m) => m.name);

  let ollamaOnline = ollamaModels.length > 0;
  if (!ollamaOnline && cfg.ollamaUrl) {
    try {
      const r = await probeHttp(`${cfg.ollamaUrl}/api/version`, 1200);
      if (r.ok) {
        const j = (await r.json().catch(() => null)) as { version?: string } | null;
        ollamaOnline = Boolean(j && typeof j.version === 'string');
      }
    } catch {
      ollamaOnline = false;
    }
  }

  let vllmOnline = vllmModels.length > 0;
  if (!vllmOnline && cfg.vllmUrl) {
    try {
      const r = await probeHttp(`${cfg.vllmUrl}/v1/models`, 1200);
      if (r.ok) {
        const j = (await r.json().catch(() => null)) as { data?: unknown } | null;
        vllmOnline = Boolean(j && Array.isArray(j.data));
      }
    } catch {
      vllmOnline = false;
    }
  }

  const engines: EngineHealthItem[] = [
    {
      id: 'ffmpeg',
      name: 'FFmpeg Local Media Runtime',
      capability: 'Video editing, audio extraction & frame sampling',
      endpoint: '/usr/bin/ffmpeg',
      online: ffmpegCheck.online,
      detail: ffmpegCheck.online ? ffmpegCheck.version : 'Not installed in container',
    },
    {
      id: 'ollama',
      name: 'Ollama Local Runtime',
      capability: 'Open-weight LLM, Vision, Reasoning & Embeddings',
      endpoint: cfg.ollamaUrl || 'Unconfigured',
      online: ollamaOnline,
      detail: ollamaOnline
        ? `${ollamaModels.length} local model${ollamaModels.length === 1 ? '' : 's'} installed`
        : 'Start Ollama locally or set OLLAMA_BASE_URL',
      models: ollamaModels,
    },
    {
      id: 'vllm',
      name: 'vLLM / llama.cpp Server',
      capability: 'High-throughput OpenAI-compatible GPU inference',
      endpoint: cfg.vllmUrl || 'Unconfigured',
      online: vllmOnline,
      detail: vllmOnline
        ? `${vllmModels.length} served model${vllmModels.length === 1 ? '' : 's'}`
        : 'Start vLLM/llama-server or set VLLM_BASE_URL',
      models: vllmModels,
    },
    {
      id: 'comfyui',
      name: 'ComfyUI Diffusion Engine',
      capability: 'Open-weight Image (Flux/SDXL) & Video (Wan2.1) gen',
      endpoint: cfg.comfyUrl || 'Unconfigured',
      online: comfyCheck,
      detail: comfyCheck
        ? 'Connected to local ComfyUI workflow server'
        : 'Start ComfyUI or set COMFYUI_BASE_URL',
    },
    {
      id: 'whisper',
      name: 'Faster-Whisper STT',
      capability: 'Private multilingual speech-to-text',
      endpoint: cfg.whisperUrl || 'Unconfigured',
      online: whisperCheck,
      detail: whisperCheck
        ? 'Connected to local Whisper server'
        : 'Offline (browser Web Speech fallback available)',
    },
    {
      id: 'tts',
      name: 'Kokoro-82M / Piper TTS',
      capability: 'Local neural text-to-speech',
      endpoint: cfg.ttsUrl || 'Unconfigured',
      online: ttsCheck,
      detail: ttsCheck
        ? 'Connected to local TTS server'
        : 'Offline (browser SpeechSynthesis fallback available)',
    },
    {
      id: 'searxng',
      name: 'SearXNG Private Metasearch',
      capability: 'Self-hosted web research (falls back to Wikipedia/arXiv)',
      endpoint: cfg.searxngUrl || 'Open Wikipedia & arXiv active',
      online: searxCheck || true,
      detail: searxCheck
        ? 'Connected to private SearXNG instance'
        : 'Using open zero-key Wikipedia & arXiv retrieval',
    },
    {
      id: 'trainer',
      name: 'Axolotl / Unsloth Fine-Tuning Worker',
      capability: 'QLoRA, LoRA, SFT & DPO training dispatch',
      endpoint: cfg.trainerUrl || 'Script export mode',
      online: trainerCheck,
      detail: trainerCheck
        ? 'Connected to remote GPU training worker'
        : 'Offline (exports ready-to-run axolotl.yaml & train_qlora.py)',
    },
  ];

  return { engines, models };
}

export async function embedWithLocalOllama(
  texts: string[],
  model = 'nomic-embed-text'
): Promise<number[][]> {
  const cfg = getEngineConfig();
  if (!cfg.ollamaUrl) {
    throw new Error('OLLAMA_BASE_URL is not configured.');
  }

  const res = await fetch(`${cfg.ollamaUrl}/api/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input: texts }),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(
      `Ollama embedding request failed (HTTP ${res.status}). Ensure "${model}" is pulled via "ollama pull ${model}".`
    );
  }

  const data = (await res.json()) as { embeddings?: number[][] };
  if (!Array.isArray(data.embeddings) || data.embeddings.length === 0) {
    throw new Error('Ollama returned empty embeddings.');
  }
  return data.embeddings;
}

export async function selectActiveLocalModel(requestedModel?: string): Promise<{
  provider: LocalEngineProvider;
  model: string;
  baseUrl: string;
} | null> {
  const cfg = getEngineConfig();
  const models = await listLocalModels();
  if (models.length === 0) return null;

  if (requestedModel) {
    const exact = models.find((m) => m.name === requestedModel);
    if (exact) {
      return {
        provider: exact.provider,
        model: exact.name,
        baseUrl: exact.provider === 'ollama' ? cfg.ollamaUrl : cfg.vllmUrl,
      };
    }
  }

  const first = models[0];
  return {
    provider: first.provider,
    model: first.name,
    baseUrl: first.provider === 'ollama' ? cfg.ollamaUrl : cfg.vllmUrl,
  };
}

export type ComfyPipelineMode =
  | 'text-to-image'
  | 'image-to-image'
  | 'inpainting'
  | 'outpainting'
  | 'bg-remove'
  | 'enhance'
  | 'upscale'
  | 'text-to-video'
  | 'image-to-video';

const STYLE_PROMPT_SUFFIXES: Record<string, string> = {
  photorealistic: 'photorealistic, 35mm lens, natural light, crisp detail, realistic textures',
  architectural: 'architectural photography, orthographic balance, warm stone and timber lighting',
  editorial: 'editorial studio illustration, clean line work, tactile paper grain, refined palette',
  technical: 'clean technical isometric schematic, high contrast diagram, sharp typography',
  cinematic: 'cinematic film still, anamorphic depth of field, subtle atmospheric lighting',
  product: 'minimalist commercial product photography, softbox rim light, clean seamless backdrop',
};

export function buildComfyWorkflowJson(params: {
  mode: ComfyPipelineMode;
  prompt: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfgScale: number;
  seed: number;
  checkpoint: string;
  denoiseStrength?: number;
  stylePreset?: string;
  referenceFilename?: string;
  maskFilename?: string;
}): Record<string, unknown> {
  const styleSuffix =
    params.stylePreset && STYLE_PROMPT_SUFFIXES[params.stylePreset]
      ? `, ${STYLE_PROMPT_SUFFIXES[params.stylePreset]}`
      : '';
  const styledPrompt = `${params.prompt}${styleSuffix}`.trim();
  const negPrompt = params.negativePrompt || 'blurry, artifacts, deformed, low quality';
  const denoise = Math.min(1, Math.max(0.15, Number(params.denoiseStrength) || 0.72));

  if (params.mode === 'bg-remove') {
    return {
      '1': {
        class_type: 'LoadImage',
        inputs: { image: params.referenceFilename || 'input_subject.png' },
      },
      '2': {
        class_type: 'BiRefNetRMBG',
        inputs: {
          model: 'BiRefNet-general',
          image: ['1', 0],
          mask_blur: 0,
          mask_offset: 0,
        },
      },
      '3': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'bharat_ai_bg_removed', images: ['2', 0] },
      },
    };
  }

  if (params.mode === 'upscale') {
    return {
      '1': {
        class_type: 'LoadImage',
        inputs: { image: params.referenceFilename || 'input_image.png' },
      },
      '2': {
        class_type: 'UpscaleModelLoader',
        inputs: { model_name: params.checkpoint || '4x-UltraSharp.pth' },
      },
      '3': {
        class_type: 'ImageUpscaleWithModel',
        inputs: { upscale_model: ['2', 0], image: ['1', 0] },
      },
      '4': {
        class_type: 'SaveImage',
        inputs: { filename_prefix: 'bharat_ai_upscaled_4x', images: ['3', 0] },
      },
    };
  }

  if (params.mode === 'text-to-video' || params.mode === 'image-to-video') {
    const isI2V = params.mode === 'image-to-video';
    const workflow: Record<string, unknown> = {
      '1': {
        class_type: 'CheckpointLoaderSimple',
        inputs: {
          ckpt_name:
            params.checkpoint ||
            (isI2V ? 'wan2.1_i2v_480p_14B_fp8.safetensors' : 'wan2.1_t2v_1.3B_bf16.safetensors'),
        },
      },
      '2': {
        class_type: 'CLIPTextEncode',
        inputs: { text: styledPrompt, clip: ['1', 1] },
      },
      '3': {
        class_type: 'CLIPTextEncode',
        inputs: { text: negPrompt, clip: ['1', 1] },
      },
      '4': isI2V
        ? {
            class_type: 'WanImageToVideo',
            inputs: {
              width: params.width,
              height: params.height,
              length: 49,
              batch_size: 1,
              positive: ['2', 0],
              negative: ['3', 0],
              vae: ['1', 2],
              start_image: ['8', 0],
            },
          }
        : {
            class_type: 'EmptyHunyuanLatentVideo',
            inputs: { width: params.width, height: params.height, length: 49, batch_size: 1 },
          },
      '5': {
        class_type: 'KSampler',
        inputs: {
          seed: params.seed,
          steps: params.steps,
          cfg: params.cfgScale,
          sampler_name: 'uni_pc',
          scheduler: 'simple',
          denoise: 1,
          model: ['1', 0],
          positive: ['2', 0],
          negative: ['3', 0],
          latent_image: ['4', isI2V ? 2 : 0],
        },
      },
      '6': {
        class_type: 'VAEDecode',
        inputs: { samples: ['5', 0], vae: ['1', 2] },
      },
      '7': {
        class_type: 'SaveAnimatedWEBP',
        inputs: {
          filename_prefix: isI2V ? 'bharat_ai_i2v' : 'bharat_ai_t2v',
          fps: 16,
          images: ['6', 0],
        },
      },
    };
    if (isI2V) {
      workflow['8'] = {
        class_type: 'LoadImage',
        inputs: { image: params.referenceFilename || 'start_frame.png' },
      };
    }
    return workflow;
  }

  if (params.mode === 'image-to-image' || params.mode === 'enhance') {
    return {
      '1': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: params.checkpoint || 'flux1-dev-fp8.safetensors' },
      },
      '2': {
        class_type: 'LoadImage',
        inputs: { image: params.referenceFilename || 'source_image.png' },
      },
      '3': {
        class_type: 'VAEEncode',
        inputs: { pixels: ['2', 0], vae: ['1', 2] },
      },
      '4': {
        class_type: 'CLIPTextEncode',
        inputs: { text: styledPrompt, clip: ['1', 1] },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: { text: negPrompt, clip: ['1', 1] },
      },
      '6': {
        class_type: 'KSampler',
        inputs: {
          seed: params.seed,
          steps: params.steps,
          cfg: params.cfgScale,
          sampler_name: 'euler',
          scheduler: 'normal',
          denoise: params.mode === 'enhance' ? Math.min(0.45, denoise) : denoise,
          model: ['1', 0],
          positive: ['4', 0],
          negative: ['5', 0],
          latent_image: ['3', 0],
        },
      },
      '7': {
        class_type: 'VAEDecode',
        inputs: { samples: ['6', 0], vae: ['1', 2] },
      },
      '8': {
        class_type: 'SaveImage',
        inputs: {
          filename_prefix: params.mode === 'enhance' ? 'bharat_ai_enhanced' : 'bharat_ai_i2i',
          images: ['7', 0],
        },
      },
    };
  }

  if (params.mode === 'inpainting' || params.mode === 'outpainting') {
    const isOutpaint = params.mode === 'outpainting';
    return {
      '1': {
        class_type: 'CheckpointLoaderSimple',
        inputs: { ckpt_name: params.checkpoint || 'sd_xl_base_1.0_inpainting.safetensors' },
      },
      '2': {
        class_type: 'LoadImage',
        inputs: { image: params.referenceFilename || 'source_image.png' },
      },
      '3': isOutpaint
        ? {
            class_type: 'ImagePadForOutpaint',
            inputs: { image: ['2', 0], left: 256, top: 128, right: 256, bottom: 128, feathering: 40 },
          }
        : {
            class_type: 'LoadImageMask',
            inputs: { image: params.maskFilename || 'inpaint_mask.png', channel: 'alpha' },
          },
      '4': {
        class_type: 'VAEEncodeForInpaint',
        inputs: {
          pixels: isOutpaint ? ['3', 0] : ['2', 0],
          mask: isOutpaint ? ['3', 1] : ['3', 0],
          vae: ['1', 2],
          grow_mask_by: 6,
        },
      },
      '5': {
        class_type: 'CLIPTextEncode',
        inputs: { text: styledPrompt, clip: ['1', 1] },
      },
      '6': {
        class_type: 'CLIPTextEncode',
        inputs: { text: negPrompt, clip: ['1', 1] },
      },
      '7': {
        class_type: 'KSampler',
        inputs: {
          seed: params.seed,
          steps: params.steps,
          cfg: params.cfgScale,
          sampler_name: 'dpmpp_2m',
          scheduler: 'karras',
          denoise,
          model: ['1', 0],
          positive: ['5', 0],
          negative: ['6', 0],
          latent_image: ['4', 0],
        },
      },
      '8': {
        class_type: 'VAEDecode',
        inputs: { samples: ['7', 0], vae: ['1', 2] },
      },
      '9': {
        class_type: 'SaveImage',
        inputs: {
          filename_prefix: isOutpaint ? 'bharat_ai_outpaint' : 'bharat_ai_inpaint',
          images: ['8', 0],
        },
      },
    };
  }

  // Default: text-to-image (Flux / SDXL)
  return {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed: params.seed,
        steps: params.steps,
        cfg: params.cfgScale,
        sampler_name: 'euler',
        scheduler: 'simple',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: params.checkpoint || 'flux1-schnell-fp8.safetensors' },
    },
    '5': {
      class_type: 'EmptyLatentImage',
      inputs: { width: params.width, height: params.height, batch_size: 1 },
    },
    '6': {
      class_type: 'CLIPTextEncode',
      inputs: { text: styledPrompt, clip: ['4', 1] },
    },
    '7': {
      class_type: 'CLIPTextEncode',
      inputs: { text: negPrompt, clip: ['4', 1] },
    },
    '8': {
      class_type: 'VAEDecode',
      inputs: { samples: ['3', 0], vae: ['4', 2] },
    },
    '9': {
      class_type: 'SaveImage',
      inputs: { filename_prefix: 'bharat_ai_t2i', images: ['8', 0] },
    },
  };
}

export async function dispatchFineTuneToLocalWorker(
  config: FineTuneConfig
): Promise<{ queued: boolean; jobId?: string; message: string }> {
  const cfg = getEngineConfig();
  if (!cfg.trainerUrl) {
    return {
      queued: false,
      message:
        'TRAINER_BASE_URL is not configured. Download the generated axolotl.yaml or train_qlora.py script and dataset.jsonl to run training directly on your local GPU.',
    };
  }

  try {
    const res = await fetch(`${cfg.trainerUrl}/jobs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return {
        queued: false,
        message: `Local training worker returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as { jobId?: string; status?: string };
    return {
      queued: true,
      jobId: data.jobId || `job-${Date.now()}`,
      message: `Dispatched fine-tuning job to ${cfg.trainerUrl}.`,
    };
  } catch (err) {
    return {
      queued: false,
      message: `Could not reach training worker at ${cfg.trainerUrl}: ${
        err instanceof Error ? err.message : 'connection refused'
      }`,
    };
  }
}
