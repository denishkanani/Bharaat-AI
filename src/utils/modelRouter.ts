import type {
  CapabilityCheckResult,
  EngineHealthItem,
  HardwareFitResult,
  HardwareProfile,
  LocalModelEntry,
  ModelCapabilitySpec,
  RouteAttemptRecord,
  RouteCandidateEval,
  RouterDecision,
  RouterEngineKind,
  RouterMetricRecord,
  RouterMetricsSummary,
  RouterPolicy,
  RouterTaskType,
  TaskDetectionResult,
} from '../types/bharat';
import { inferModelFamily } from './modelOrchestrator';

export const ROUTER_TASK_META: Record<
  RouterTaskType,
  { label: string; pipelineLabel: string; targetModelClass: string }
> = {
  text_general: {
    label: 'Text Question',
    pipelineLabel: 'General LLM',
    targetModelClass: 'General Open-Weight LLM',
  },
  math_reasoning: {
    label: 'Complex Math & Reasoning',
    pipelineLabel: 'Reasoning Model + Deterministic Verifier',
    targetModelClass: 'Specialized Reasoning LLM',
  },
  coding: {
    label: 'Programming & Code',
    pipelineLabel: 'Coding Model + Isolated Sandbox',
    targetModelClass: 'Specialized Coding LLM',
  },
  vision: {
    label: 'Image Understanding',
    pipelineLabel: 'Vision-Language Model (VLM)',
    targetModelClass: 'Multimodal Vision Model',
  },
  image_generation: {
    label: 'Image Creation',
    pipelineLabel: 'Self-Hosted Diffusion Engine (ComfyUI)',
    targetModelClass: 'Image Generation Model (Flux / SDXL)',
  },
  video_understanding: {
    label: 'Video Understanding',
    pipelineLabel: 'FFmpeg Keyframes + VLM + Whisper Pipeline',
    targetModelClass: 'Video Understanding Pipeline',
  },
  video_generation: {
    label: 'Video Creation',
    pipelineLabel: 'Self-Hosted Video Diffusion (ComfyUI)',
    targetModelClass: 'Video Generation Model (Wan2.1 / CogVideoX)',
  },
  audio_stt: {
    label: 'Audio Recognition & Speech',
    pipelineLabel: 'Speech Recognition Engine (Faster-Whisper)',
    targetModelClass: 'Speech-to-Text Model',
  },
  document_rag: {
    label: 'Document Question (RAG)',
    pipelineLabel: 'Hybrid BM25 / Vector RAG + LLM',
    targetModelClass: 'RAG Retrieval + Open-Weight LLM',
  },
};

export const ALL_ROUTER_TASKS: RouterTaskType[] = [
  'text_general',
  'math_reasoning',
  'coding',
  'vision',
  'image_generation',
  'video_understanding',
  'video_generation',
  'audio_stt',
  'document_rag',
];

/**
 * Authoritative capability matrix for Bharat AI's self-hosted open-weight ecosystem.
 * Strict policy: a task is listed ONLY if the model or pipeline genuinely supports it.
 */
export const MODEL_CAPABILITY_REGISTRY: ModelCapabilitySpec[] = [
  {
    id: 'qwen2.5:3b',
    name: 'Qwen 2.5 3B Instruct',
    family: 'Qwen',
    engine: 'ollama',
    parameters: '3.1B',
    supportedTasks: ['text_general', 'document_rag'],
    minVramGb: 2.5,
    minRamGb: 4,
    requiresGpu: false,
    contextWindow: 32768,
    notes: 'Lightweight CPU/GPU general LLM for fast Q&A, drafting, translation, and RAG synthesis.',
  },
  {
    id: 'qwen2.5:7b',
    name: 'Qwen 2.5 7B Instruct',
    family: 'Qwen',
    engine: 'ollama',
    parameters: '7.6B',
    supportedTasks: ['text_general', 'document_rag', 'coding'],
    minVramGb: 5.5,
    minRamGb: 8,
    requiresGpu: false,
    contextWindow: 131072,
    notes: 'Balanced multilingual general LLM with strong document comprehension and Indic support.',
  },
  {
    id: 'llama3.2:3b',
    name: 'Llama 3.2 3B Instruct',
    family: 'Llama',
    engine: 'ollama',
    parameters: '3.2B',
    supportedTasks: ['text_general', 'document_rag'],
    minVramGb: 2.4,
    minRamGb: 4,
    requiresGpu: false,
    contextWindow: 131072,
    notes: 'Compact open-weight Llama model suited for CPU-only hosts and low-latency summarization.',
  },
  {
    id: 'llama3.3:70b',
    name: 'Llama 3.3 70B Instruct',
    family: 'Llama',
    engine: 'ollama',
    parameters: '70B',
    supportedTasks: ['text_general', 'math_reasoning', 'coding', 'document_rag'],
    minVramGb: 42,
    minRamGb: 48,
    requiresGpu: true,
    contextWindow: 131072,
    notes: 'Flagship multi-GPU general, reasoning, and long-document open-weight LLM.',
  },
  {
    id: 'mistral-nemo:12b',
    name: 'Mistral Nemo 12B',
    family: 'Mistral',
    engine: 'ollama',
    parameters: '12B',
    supportedTasks: ['text_general', 'document_rag', 'math_reasoning'],
    minVramGb: 8,
    minRamGb: 12,
    requiresGpu: false,
    contextWindow: 128000,
    notes: '128k-context open-weight model for translation, RAG synthesis, and structured analysis.',
  },
  {
    id: 'gemma2:9b',
    name: 'Gemma 2 9B Instruct',
    family: 'Gemma',
    engine: 'ollama',
    parameters: '9.2B',
    supportedTasks: ['text_general', 'document_rag'],
    minVramGb: 6.4,
    minRamGb: 10,
    requiresGpu: false,
    contextWindow: 8192,
    notes: 'High-clarity general LLM for explanations, writing, and knowledge Q&A.',
  },
  {
    id: 'deepseek-r1:14b',
    name: 'DeepSeek-R1 Distill 14B',
    family: 'DeepSeek',
    engine: 'ollama',
    parameters: '14.8B',
    supportedTasks: ['math_reasoning', 'coding', 'text_general', 'document_rag'],
    minVramGb: 9.8,
    minRamGb: 14,
    requiresGpu: false,
    contextWindow: 65536,
    notes: 'Specialized multi-step mathematical and logical reasoning model (private CoT suppressed).',
  },
  {
    id: 'deepseek-r1:7b',
    name: 'DeepSeek-R1 Distill 7B',
    family: 'DeepSeek',
    engine: 'ollama',
    parameters: '7.6B',
    supportedTasks: ['math_reasoning', 'coding', 'text_general'],
    minVramGb: 5.2,
    minRamGb: 8,
    requiresGpu: false,
    contextWindow: 65536,
    notes: 'Compact specialized mathematical and logical reasoner for 8 GB VRAM / 16 GB RAM hosts.',
  },
  {
    id: 'qwen2.5-coder:7b',
    name: 'Qwen 2.5 Coder 7B',
    family: 'Qwen',
    engine: 'ollama',
    parameters: '7.6B',
    supportedTasks: ['coding', 'text_general'],
    minVramGb: 5.5,
    minRamGb: 8,
    requiresGpu: false,
    contextWindow: 131072,
    notes: 'Dedicated multi-language coding engine for Python, JS/TS, Java, C++, C#, SQL, HTML, CSS.',
  },
  {
    id: 'codestral:22b',
    name: 'Codestral 22B',
    family: 'Mistral',
    engine: 'ollama',
    parameters: '22B',
    supportedTasks: ['coding'],
    minVramGb: 14.2,
    minRamGb: 18,
    requiresGpu: true,
    contextWindow: 32768,
    notes: 'Repository-scale code generation, debugging, optimization, and unit-test specialist.',
  },
  {
    id: 'qwen2.5-vl:7b',
    name: 'Qwen 2.5 VL 7B',
    family: 'Qwen',
    engine: 'ollama',
    parameters: '7.8B',
    supportedTasks: ['vision', 'text_general', 'document_rag'],
    minVramGb: 6.2,
    minRamGb: 10,
    requiresGpu: false,
    contextWindow: 32768,
    notes: 'Native vision-language model for OCR, object recognition, visual QA, and multi-image comparison.',
  },
  {
    id: 'llama3.2-vision:11b',
    name: 'Llama 3.2 Vision 11B',
    family: 'Llama',
    engine: 'ollama',
    parameters: '11B',
    supportedTasks: ['vision', 'text_general'],
    minVramGb: 7.9,
    minRamGb: 12,
    requiresGpu: true,
    contextWindow: 131072,
    notes: 'Multimodal image reasoning, chart parsing, and visual document understanding.',
  },
  {
    id: 'gemma3:12b',
    name: 'Gemma 3 12B Multimodal',
    family: 'Gemma',
    engine: 'ollama',
    parameters: '12B',
    supportedTasks: ['vision', 'text_general', 'document_rag'],
    minVramGb: 8.5,
    minRamGb: 12,
    requiresGpu: false,
    contextWindow: 131072,
    notes: 'Open-weight vision and long-context multimodal reasoning model.',
  },
  {
    id: 'comfyui:flux1-schnell',
    name: 'Flux.1 Schnell (ComfyUI)',
    family: 'Flux / SDXL',
    engine: 'comfyui',
    parameters: '12B DiT',
    supportedTasks: ['image_generation'],
    minVramGb: 8,
    minRamGb: 12,
    requiresGpu: true,
    contextWindow: 512,
    notes: 'Self-hosted text-to-image, image-to-image, inpainting, outpainting, and upscaling workflow.',
  },
  {
    id: 'comfyui:wan2.1-video',
    name: 'Wan2.1 Video Diffusion (ComfyUI)',
    family: 'Wan / CogVideoX',
    engine: 'comfyui',
    parameters: '1.3B–14B',
    supportedTasks: ['video_generation'],
    minVramGb: 12,
    minRamGb: 16,
    requiresGpu: true,
    contextWindow: 512,
    notes: 'Self-hosted text-to-video and image-to-video synthesis pipeline via ComfyUI.',
  },
  {
    id: 'pipeline:ffmpeg-video-vlm',
    name: 'FFmpeg Keyframe + VLM Video Pipeline',
    family: 'FFmpeg + VLM',
    engine: 'ffmpeg_pipeline',
    parameters: 'FFmpeg + VLM',
    supportedTasks: ['video_understanding'],
    minVramGb: 0,
    minRamGb: 2,
    requiresGpu: false,
    contextWindow: 32768,
    notes: 'Extracts keyframes, scenes, and audio natively via FFmpeg, then feeds frames to local Vision VLM.',
  },
  {
    id: 'whisper:faster-whisper-medium',
    name: 'Faster-Whisper Medium STT',
    family: 'Whisper',
    engine: 'whisper',
    parameters: '769M',
    supportedTasks: ['audio_stt'],
    minVramGb: 2.5,
    minRamGb: 4,
    requiresGpu: false,
    contextWindow: 448,
    notes: 'Private multilingual speech recognition, language detection, and audio translation.',
  },
];

export const DEFAULT_ROUTER_POLICY: RouterPolicy = {
  mode: 'auto',
  manualModelId: null,
  maxRetries: 2,
  enforceCapabilityCheck: true,
  enforceHardwareCheck: true,
};

export interface TaskDetectionInput {
  prompt: string;
  attachments?: Array<{ kind?: string; mimeType?: string; name?: string }>;
  knowledgeRagEnabled?: boolean;
  hasRagContext?: boolean;
}

const IMAGE_CREATE_RE =
  /\b(create|generate|draw|render|design|paint|make|synthesize)\b.{0,35}\b(image|picture|photo|illustration|poster|logo|artwork|portrait|wallpaper|icon|sketch)\b|\b(text-to-image|inpaint|outpaint|upscale image|remove background from image)\b/i;

const VIDEO_CREATE_RE =
  /\b(create|generate|render|produce|make|animate|synthesize)\b.{0,35}\b(video|clip|animation|reel|movie|footage|motion)\b|\b(text-to-video|image-to-video|wan2\.1|cogvideo)\b/i;

const VIDEO_UNDERSTAND_RE =
  /\b(summarize this video|analyze.*video|video qa|scene detection|extract keyframes|detect scenes|subtitle.*video|track objects in video)\b/i;

const AUDIO_STT_RE =
  /\b(transcribe|speech-to-text|speech recognition|audio transcription|translate audio|detect spoken language|voice recording)\b/i;

const CODING_RE =
  /\b(debug|refactor|unit test|code|function|algorithm|sql query|regex|api endpoint|typescript|javascript|python|java|c\+\+|c#|html|css|sql|react|node\.js|stack trace|compile|binary heap|linked list|sorting|syntax error|repository|dockerfile|kubernetes)\b|\b(write|fix|explain|optimize|implement)\b.{0,30}\b(code|function|script|class|program|query|algorithm|bug|error|component|api|test)\b/i;

const MATH_REASONING_RE =
  /\b(solve|prove|theorem|proof|derivative|integral|differential equation|matrix|eigenvalue|quadratic|polynomial|probability|combinatorics|syllogism|logical deduction|logic puzzle|induction|calculus|algebra|linear programming|optimize.*subject to|verify.*step[- ]by[- ]step)\b|(\d+\s*x\^?\d|\b\d+\s*[\^/*+-]\s*\d+\s*=)/i;

const DOCUMENT_RAG_RE =
  /\b(knowledge vault|based on (my|the|these) document|from the pdf|in this document|document question|uploaded doc|policy doc|according to the report|summarize the document|rag)\b/i;

const VISION_TEXT_RE =
  /\b(ocr|read text from image|object recognition|compare.*images|image classification|describe this image|what is in this photo|visual qa)\b/i;

/**
 * Automatically identifies the user's task across all 9 modality & reasoning pipelines.
 */
export function detectTaskType(input: TaskDetectionInput): TaskDetectionResult {
  const prompt = (input.prompt || '').trim();
  const atts = input.attachments ?? [];
  const signals: string[] = [];

  const hasVideoAtt = atts.some(
    (a) => a.kind === 'video' || (a.mimeType ?? '').startsWith('video/')
  );
  const hasAudioAtt = atts.some(
    (a) => a.kind === 'audio' || (a.mimeType ?? '').startsWith('audio/')
  );
  const hasImageAtt = atts.some(
    (a) => a.kind === 'image' || (a.mimeType ?? '').startsWith('image/')
  );
  const hasDocAtt = atts.some(
    (a) =>
      a.kind === 'document' ||
      a.mimeType === 'application/pdf' ||
      /\.(pdf|docx?|txt|md|csv)$/i.test(a.name ?? '')
  );
  const hasCodeAtt = atts.some(
    (a) =>
      a.kind === 'code' ||
      /\.(py|js|jsx|ts|tsx|java|cpp|cc|h|cs|sql|html|css|rs|go)$/i.test(a.name ?? '')
  );

  let taskType: RouterTaskType = 'text_general';
  let confidence = 0.78;

  // Priority 1: Explicit media uploads bind directly to their native modality pipelines
  if (hasVideoAtt) {
    taskType = 'video_understanding';
    confidence = 0.99;
    signals.push('Uploaded video attachment detected');
  } else if (hasAudioAtt) {
    taskType = 'audio_stt';
    confidence = 0.99;
    signals.push('Uploaded audio attachment detected');
  } else if (hasImageAtt) {
    if (VIDEO_CREATE_RE.test(prompt)) {
      taskType = 'video_generation';
      confidence = 0.94;
      signals.push('Image attachment + image-to-video creation intent');
    } else if (IMAGE_CREATE_RE.test(prompt)) {
      taskType = 'image_generation';
      confidence = 0.93;
      signals.push('Image attachment + image editing / generation intent');
    } else {
      taskType = 'vision';
      confidence = 0.98;
      signals.push('Uploaded image attachment detected');
    }
  } else if (hasDocAtt || input.knowledgeRagEnabled || input.hasRagContext) {
    taskType = 'document_rag';
    confidence = hasDocAtt ? 0.96 : 0.92;
    if (hasDocAtt) signals.push('Document attachment detected');
    if (input.knowledgeRagEnabled || input.hasRagContext) {
      signals.push('Knowledge Vault RAG retrieval enabled');
    }
  } else if (hasCodeAtt) {
    taskType = 'coding';
    confidence = 0.96;
    signals.push('Source code file attachment detected');
  } else if (VIDEO_CREATE_RE.test(prompt)) {
    taskType = 'video_generation';
    confidence = 0.95;
    signals.push('Matched video generation prompt intent');
  } else if (IMAGE_CREATE_RE.test(prompt)) {
    taskType = 'image_generation';
    confidence = 0.95;
    signals.push('Matched image generation prompt intent');
  } else if (VIDEO_UNDERSTAND_RE.test(prompt)) {
    taskType = 'video_understanding';
    confidence = 0.91;
    signals.push('Matched video analysis / scene pipeline keywords');
  } else if (AUDIO_STT_RE.test(prompt)) {
    taskType = 'audio_stt';
    confidence = 0.91;
    signals.push('Matched speech recognition / audio transcription keywords');
  } else if (VISION_TEXT_RE.test(prompt)) {
    taskType = 'vision';
    confidence = 0.9;
    signals.push('Matched visual analysis / OCR keywords');
  } else if (DOCUMENT_RAG_RE.test(prompt)) {
    taskType = 'document_rag';
    confidence = 0.9;
    signals.push('Matched document QA / Knowledge Vault intent');
  } else if (CODING_RE.test(prompt)) {
    taskType = 'coding';
    confidence = 0.92;
    signals.push('Matched programming language or software engineering keywords');
  } else if (MATH_REASONING_RE.test(prompt)) {
    taskType = 'math_reasoning';
    confidence = 0.93;
    signals.push('Matched mathematical formula, proof, or logical deduction intent');
  } else {
    taskType = 'text_general';
    confidence = 0.84;
    signals.push('General natural-language conversation or knowledge question');
  }

  const meta = ROUTER_TASK_META[taskType];
  return {
    taskType,
    label: meta.label,
    pipelineLabel: meta.pipelineLabel,
    confidence,
    signals,
  };
}

/**
 * Resolves a model capability spec from the registry or constructs a conservative
 * spec for a dynamically installed Ollama/vLLM model tag.
 * NEVER claims unsupported modalities (e.g. never claims a text LLM can generate images/video).
 */
export function resolveModelCapabilitySpec(
  modelId: string,
  installedEntry?: LocalModelEntry
): ModelCapabilitySpec {
  const exact = MODEL_CAPABILITY_REGISTRY.find(
    (m) => m.id.toLowerCase() === modelId.toLowerCase()
  );
  if (exact) return exact;

  const lower = modelId.toLowerCase();
  const supportedTasks: RouterTaskType[] = ['text_general', 'document_rag'];

  if (/(coder|codestral|starcoder|deepseek-coder|devstral)/i.test(lower)) {
    supportedTasks.push('coding');
  }
  if (/(deepseek-r1|qwq|qwen3|o1|reason|r1)/i.test(lower)) {
    supportedTasks.push('math_reasoning', 'coding');
  }
  if (/(vl|vision|llava|minicpm-v|gemma3|pixtral|moondream)/i.test(lower)) {
    supportedTasks.push('vision');
  }

  // Estimate memory footprint from tag or actual installed byte size
  let estGb = 5.5;
  if (installedEntry?.sizeBytes && installedEntry.sizeBytes > 0) {
    estGb = Number(((installedEntry.sizeBytes / 1024 ** 3) * 1.2).toFixed(1));
  } else {
    const paramMatch = lower.match(/(\d+(?:\.\d+)?)b\b/);
    if (paramMatch) {
      estGb = Number((Number(paramMatch[1]) * 0.72).toFixed(1));
    }
  }

  return {
    id: modelId,
    name: modelId,
    family: inferModelFamily(modelId),
    engine: installedEntry?.provider ?? 'ollama',
    parameters: installedEntry?.parameterSize || 'Local Tag',
    supportedTasks: Array.from(new Set(supportedTasks)),
    minVramGb: estGb,
    minRamGb: Math.max(4, Math.ceil(estGb * 1.25)),
    requiresGpu: estGb >= 20,
    contextWindow: 32768,
    notes: 'Dynamically discovered local open-weight model with conservative capability detection.',
  };
}

/**
 * Strictly checks whether a model genuinely supports a task.
 * Never claims support unless verified in the model's capability specification.
 */
export function checkModelCapability(
  modelId: string,
  taskType: RouterTaskType,
  installedEntry?: LocalModelEntry
): CapabilityCheckResult {
  const spec = resolveModelCapabilitySpec(modelId, installedEntry);
  const supported = spec.supportedTasks.includes(taskType);
  const taskLabel = ROUTER_TASK_META[taskType].label;

  return {
    modelId: spec.id,
    taskType,
    supported,
    supportedTasks: spec.supportedTasks,
    reason: supported
      ? `${spec.name} is verified to support ${taskLabel}.`
      : `${spec.name} does NOT support ${taskLabel}. Verified capabilities: ${spec.supportedTasks
          .map((t) => ROUTER_TASK_META[t].label)
          .join(', ')}.`,
  };
}

/**
 * Evaluates whether the host hardware can run a candidate model or pipeline.
 */
export function checkHardwareFit(
  spec: ModelCapabilitySpec,
  hardware: HardwareProfile
): HardwareFitResult {
  if (spec.engine === 'ffmpeg_pipeline') {
    const fits = hardware.totalRamGb >= spec.minRamGb;
    return {
      compatible: fits,
      status: fits ? 'fit' : 'constrained',
      reason: fits
        ? `CPU pipeline fits (${hardware.cpuCores} cores, ${hardware.totalRamGb.toFixed(1)} GB RAM).`
        : `Low system RAM (${hardware.totalRamGb.toFixed(1)} GB < ${spec.minRamGb} GB).`,
      requiredVramGb: spec.minVramGb,
      requiredRamGb: spec.minRamGb,
    };
  }

  if (spec.requiresGpu && !hardware.hasGpu) {
    return {
      compatible: false,
      status: 'incompatible',
      reason: `Requires dedicated GPU (${spec.minVramGb} GB VRAM), but no GPU is detected on host.`,
      requiredVramGb: spec.minVramGb,
      requiredRamGb: spec.minRamGb,
    };
  }

  if (hardware.hasGpu && hardware.vramTotalGb >= spec.minVramGb) {
    const headroom = hardware.vramFreeGb > 0 ? hardware.vramFreeGb : hardware.vramTotalGb;
    if (headroom >= spec.minVramGb) {
      return {
        compatible: true,
        status: 'fit',
        reason: `Fits GPU VRAM (${headroom.toFixed(1)} GB available >= ${spec.minVramGb} GB required).`,
        requiredVramGb: spec.minVramGb,
        requiredRamGb: spec.minRamGb,
      };
    }
    return {
      compatible: true,
      status: 'constrained',
      reason: `GPU total VRAM (${hardware.vramTotalGb.toFixed(1)} GB) fits, though free VRAM is tight (${headroom.toFixed(1)} GB).`,
      requiredVramGb: spec.minVramGb,
      requiredRamGb: spec.minRamGb,
    };
  }

  if (hardware.hasGpu && spec.requiresGpu && hardware.vramTotalGb < spec.minVramGb) {
    return {
      compatible: false,
      status: 'incompatible',
      reason: `Insufficient GPU VRAM (${hardware.vramTotalGb.toFixed(1)} GB < ${spec.minVramGb} GB required).`,
      requiredVramGb: spec.minVramGb,
      requiredRamGb: spec.minRamGb,
    };
  }

  // CPU / Unified memory offload path for non-GPU-mandatory models
  if (hardware.totalRamGb >= spec.minRamGb) {
    const tight = hardware.freeRamGb > 0 && hardware.freeRamGb < spec.minRamGb * 0.75;
    return {
      compatible: true,
      status: tight ? 'constrained' : 'fit',
      reason: tight
        ? `CPU RAM total (${hardware.totalRamGb.toFixed(1)} GB) suffices, but free RAM (${hardware.freeRamGb.toFixed(1)} GB) is constrained.`
        : `Fits CPU RAM offload (${hardware.totalRamGb.toFixed(1)} GB >= ${spec.minRamGb} GB required; slower without GPU).`,
      requiredVramGb: spec.minVramGb,
      requiredRamGb: spec.minRamGb,
    };
  }

  return {
    compatible: false,
    status: 'incompatible',
    reason: `Requires ${spec.minRamGb} GB RAM or ${spec.minVramGb} GB VRAM (host has ${hardware.totalRamGb.toFixed(1)} GB RAM, ${hardware.vramTotalGb.toFixed(1)} GB VRAM).`,
    requiredVramGb: spec.minVramGb,
    requiredRamGb: spec.minRamGb,
  };
}

function checkCandidateAvailability(
  spec: ModelCapabilitySpec,
  engines: EngineHealthItem[],
  installedModels: LocalModelEntry[]
): { available: boolean; reason: string; resolvedEngine: RouterEngineKind } {
  const byId = new Map(engines.map((e) => [e.id, e]));

  if (spec.engine === 'ffmpeg_pipeline') {
    const ffmpeg = byId.get('ffmpeg');
    return {
      available: Boolean(ffmpeg?.online),
      reason: ffmpeg?.online
        ? 'Local FFmpeg runtime online'
        : 'Local FFmpeg binary unavailable',
      resolvedEngine: 'ffmpeg_pipeline',
    };
  }

  if (spec.engine === 'comfyui') {
    const comfy = byId.get('comfyui');
    return {
      available: Boolean(comfy?.online),
      reason: comfy?.online
        ? 'Local ComfyUI server online'
        : 'ComfyUI server offline (workflow JSON export ready)',
      resolvedEngine: 'comfyui',
    };
  }

  if (spec.engine === 'whisper') {
    const whisper = byId.get('whisper');
    return {
      available: Boolean(whisper?.online),
      reason: whisper?.online
        ? 'Local Faster-Whisper STT online'
        : 'Faster-Whisper server offline',
      resolvedEngine: 'whisper',
    };
  }

  // LLM / VLM via Ollama or vLLM
  const installed = installedModels.find(
    (m) => m.name.toLowerCase() === spec.id.toLowerCase()
  );
  if (installed) {
    return {
      available: true,
      reason: `Installed locally on ${installed.provider}`,
      resolvedEngine: installed.provider,
    };
  }

  const ollamaOnline = Boolean(byId.get('ollama')?.online);
  const vllmOnline = Boolean(byId.get('vllm')?.online);
  if (ollamaOnline || vllmOnline) {
    return {
      available: false,
      reason: `Engine online, but "${spec.id}" is not pulled yet`,
      resolvedEngine: spec.engine,
    };
  }

  return {
    available: false,
    reason: 'Ollama / vLLM offline',
    resolvedEngine: spec.engine,
  };
}

/**
 * Primary task preference ordering so specialized models outrank generic fallbacks
 * (e.g. DeepSeek-R1 for math_reasoning, Qwen2.5-Coder for coding, Qwen2.5-VL for vision).
 */
function taskSpecializationBonus(spec: ModelCapabilitySpec, taskType: RouterTaskType): number {
  if (spec.supportedTasks[0] === taskType) return 30;
  if (spec.supportedTasks.includes(taskType)) return 14;
  return -100;
}

export interface PlanModelRouteParams {
  input: TaskDetectionInput;
  hardware: HardwareProfile;
  engines: EngineHealthItem[];
  installedModels: LocalModelEntry[];
  policy: RouterPolicy;
}

/**
 * Executes the complete Central AI Model Router decision flow:
 * 1. Detect task type
 * 2. Evaluate model capabilities (strictly honest)
 * 3. Check model availability
 * 4. Check host hardware requirements
 * 5. Select best compatible model (or validate manual override) + fallback chain
 */
export function planModelRoute(params: PlanModelRouteParams): RouterDecision {
  const { input, hardware, engines, installedModels, policy } = params;
  const detection = detectTaskType(input);
  const requestId = `rt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Combine authoritative registry + any extra locally installed Ollama/vLLM models
  const candidateMap = new Map<string, ModelCapabilitySpec>();
  for (const spec of MODEL_CAPABILITY_REGISTRY) {
    candidateMap.set(spec.id.toLowerCase(), spec);
  }
  for (const m of installedModels) {
    const key = m.name.toLowerCase();
    if (!candidateMap.has(key)) {
      candidateMap.set(key, resolveModelCapabilitySpec(m.name, m));
    }
  }
  if (policy.mode === 'manual' && policy.manualModelId) {
    const key = policy.manualModelId.toLowerCase();
    if (!candidateMap.has(key)) {
      const installed = installedModels.find((m) => m.name.toLowerCase() === key);
      candidateMap.set(key, resolveModelCapabilitySpec(policy.manualModelId, installed));
    }
  }

  const evaluations: RouteCandidateEval[] = Array.from(candidateMap.values()).map((spec) => {
    const installed = installedModels.find(
      (m) => m.name.toLowerCase() === spec.id.toLowerCase()
    );
    const capabilityCheck = checkModelCapability(spec.id, detection.taskType, installed);
    const hardwareFit = checkHardwareFit(spec, hardware);
    const avail = checkCandidateAvailability(spec, engines, installedModels);

    let score = 0;
    if (capabilityCheck.supported) score += 100;
    score += taskSpecializationBonus(spec, detection.taskType);
    if (avail.available) score += 60;
    if (hardwareFit.status === 'fit') score += 35;
    else if (hardwareFit.status === 'constrained') score += 15;
    else score -= 45;

    const eligible =
      capabilityCheck.supported &&
      (!policy.enforceHardwareCheck || hardwareFit.compatible);

    return {
      modelId: spec.id,
      modelName: spec.name,
      engine: avail.resolvedEngine,
      available: avail.available,
      availabilityReason: avail.reason,
      capabilityCheck,
      hardwareFit,
      score,
      eligible,
    };
  });

  evaluations.sort((a, b) => b.score - a.score);

  const capableCandidates = evaluations.filter((e) => e.capabilityCheck.supported);
  const eligibleCandidates = evaluations.filter((e) => e.eligible);

  // Manual override mode with strict honest capability checking
  if (policy.mode === 'manual' && policy.manualModelId) {
    const manualEval = evaluations.find(
      (e) => e.modelId.toLowerCase() === policy.manualModelId!.toLowerCase()
    );

    if (manualEval) {
      if (!manualEval.capabilityCheck.supported && policy.enforceCapabilityCheck) {
        return {
          requestId,
          timestamp: Date.now(),
          mode: 'manual',
          detection,
          hardware,
          selectedModel: null,
          fallbackChain: eligibleCandidates.slice(0, 3),
          evaluatedCandidates: evaluations,
          manualOverrideApplied: false,
          manualOverrideRejectedReason: manualEval.capabilityCheck.reason,
          canExecuteNow: false,
          summary: `Manual selection "${manualEval.modelId}" rejected: ${manualEval.capabilityCheck.reason}`,
        };
      }

      if (!manualEval.hardwareFit.compatible && policy.enforceHardwareCheck) {
        return {
          requestId,
          timestamp: Date.now(),
          mode: 'manual',
          detection,
          hardware,
          selectedModel: manualEval,
          fallbackChain: eligibleCandidates
            .filter((e) => e.modelId !== manualEval.modelId)
            .slice(0, 3),
          evaluatedCandidates: evaluations,
          manualOverrideApplied: true,
          manualOverrideRejectedReason: `Hardware check failed: ${manualEval.hardwareFit.reason}`,
          canExecuteNow: false,
          summary: `Manual selection "${manualEval.modelId}" exceeds host hardware limits (${manualEval.hardwareFit.reason}).`,
        };
      }

      return {
        requestId,
        timestamp: Date.now(),
        mode: 'manual',
        detection,
        hardware,
        selectedModel: manualEval,
        fallbackChain: eligibleCandidates
          .filter((e) => e.modelId !== manualEval.modelId)
          .slice(0, 3),
        evaluatedCandidates: evaluations,
        manualOverrideApplied: true,
        canExecuteNow: manualEval.available && manualEval.capabilityCheck.supported,
        summary: `Manual override active -> ${manualEval.modelName} (${manualEval.availabilityReason}; ${manualEval.hardwareFit.status}).`,
      };
    }
  }

  // Auto mode: prefer available + eligible, otherwise best eligible recommendation, otherwise best capable model
  const bestAvailableEligible = eligibleCandidates.find((e) => e.available);
  const selected =
    bestAvailableEligible ?? eligibleCandidates[0] ?? capableCandidates[0] ?? null;

  const fallbackChain = (eligibleCandidates.length > 0 ? eligibleCandidates : capableCandidates)
    .filter((e) => e.modelId !== selected?.modelId)
    .slice(0, 3);

  const canExecuteNow = Boolean(
    selected &&
      selected.available &&
      selected.capabilityCheck.supported &&
      (!policy.enforceHardwareCheck || selected.hardwareFit.compatible)
  );

  const summary = selected
    ? canExecuteNow
      ? `Auto-routed ${detection.label} -> ${selected.modelName} on ${selected.engine} (${selected.hardwareFit.status}).`
      : `Detected ${detection.label} -> recommended ${selected.modelName} (${selected.availabilityReason}; hardware: ${selected.hardwareFit.status}).`
    : `No compatible open-weight model found for ${detection.label}.`;

  return {
    requestId,
    timestamp: Date.now(),
    mode: 'auto',
    detection,
    hardware,
    selectedModel: selected,
    fallbackChain,
    evaluatedCandidates: evaluations,
    manualOverrideApplied: false,
    canExecuteNow,
    summary,
  };
}

export interface RetryExecutionResult<T> {
  ok: boolean;
  data?: T;
  usedCandidate?: RouteCandidateEval;
  attempts: RouteAttemptRecord[];
  retries: number;
  error?: string;
}

export class NonRetryableRouteError extends Error {
  readonly retryable = false;
  constructor(message: string) {
    super(message);
    this.name = 'NonRetryableRouteError';
  }
}

/**
 * Executes a routed request across a ranked candidate list with bounded retries
 * and automatic failover when a candidate hits transient failures.
 */
export async function executeWithRetryAndFailover<T>(
  candidates: RouteCandidateEval[],
  executor: (candidate: RouteCandidateEval, attemptNumber: number) => Promise<T>,
  options: { maxRetries: number; baseDelayMs?: number } = { maxRetries: 2 }
): Promise<RetryExecutionResult<T>> {
  const maxRetries = Math.min(3, Math.max(0, Math.floor(options.maxRetries)));
  const baseDelayMs = options.baseDelayMs ?? 120;
  const attempts: RouteAttemptRecord[] = [];
  let retries = 0;

  if (candidates.length === 0) {
    return {
      ok: false,
      attempts,
      retries: 0,
      error: 'No eligible model candidates available to execute.',
    };
  }

  for (const candidate of candidates) {
    for (let tryIdx = 0; tryIdx <= maxRetries; tryIdx++) {
      if (tryIdx > 0) {
        retries += 1;
        const delay = baseDelayMs * Math.pow(2, tryIdx - 1);
        await new Promise((r) => setTimeout(r, delay));
      }

      const t0 = Date.now();
      try {
        const data = await executor(candidate, tryIdx + 1);
        attempts.push({
          attempt: attempts.length + 1,
          modelId: candidate.modelId,
          engine: candidate.engine,
          status: 'success',
          durationMs: Date.now() - t0,
        });
        return {
          ok: true,
          data,
          usedCandidate: candidate,
          attempts,
          retries,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Execution failed';
        const isNonRetryable = err instanceof NonRetryableRouteError;
        attempts.push({
          attempt: attempts.length + 1,
          modelId: candidate.modelId,
          engine: candidate.engine,
          status: isNonRetryable ? 'fatal_error' : 'retryable_error',
          durationMs: Date.now() - t0,
          error: message,
        });
        if (isNonRetryable) {
          return {
            ok: false,
            attempts,
            retries,
            error: message,
          };
        }
      }
    }
  }

  const lastError = attempts[attempts.length - 1]?.error || 'All model candidates failed.';
  return {
    ok: false,
    attempts,
    retries,
    error: lastError,
  };
}

/**
 * Computes real aggregated performance metrics from recorded router executions.
 */
export function summarizeRouterMetrics(records: RouterMetricRecord[]): RouterMetricsSummary {
  const byTask = {} as RouterMetricsSummary['byTask'];
  for (const t of ALL_ROUTER_TASKS) {
    byTask[t] = { count: 0, successCount: 0, avgLatencyMs: 0 };
  }

  const taskLatencySums: Record<string, number> = {};
  const modelMap = new Map<
    string,
    { count: number; successCount: number; latencySum: number; retries: number }
  >();

  let successCount = 0;
  let degradedCount = 0;
  let failedCount = 0;
  let rejectedCapabilityCount = 0;
  let totalRetries = 0;
  let totalLatency = 0;

  for (const r of records) {
    totalLatency += r.latencyMs;
    totalRetries += r.retries;
    if (r.status === 'success') successCount += 1;
    else if (r.status === 'degraded_tools_only' || r.status === 'offline') degradedCount += 1;
    else if (r.status === 'rejected_capability') rejectedCapabilityCount += 1;
    else failedCount += 1;

    const tb = byTask[r.taskType];
    if (tb) {
      tb.count += 1;
      if (r.status === 'success') tb.successCount += 1;
      taskLatencySums[r.taskType] = (taskLatencySums[r.taskType] ?? 0) + r.latencyMs;
    }

    const mEntry = modelMap.get(r.selectedModel) ?? {
      count: 0,
      successCount: 0,
      latencySum: 0,
      retries: 0,
    };
    mEntry.count += 1;
    if (r.status === 'success') mEntry.successCount += 1;
    mEntry.latencySum += r.latencyMs;
    mEntry.retries += r.retries;
    modelMap.set(r.selectedModel, mEntry);
  }

  for (const t of ALL_ROUTER_TASKS) {
    const count = byTask[t].count;
    byTask[t].avgLatencyMs = count > 0 ? Math.round((taskLatencySums[t] ?? 0) / count) : 0;
  }

  const byModel = Array.from(modelMap.entries())
    .map(([model, stats]) => ({
      model,
      count: stats.count,
      successRate: stats.count > 0 ? Math.round((stats.successCount / stats.count) * 100) : 0,
      avgLatencyMs: stats.count > 0 ? Math.round(stats.latencySum / stats.count) : 0,
      retries: stats.retries,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalRequests: records.length,
    successCount,
    degradedCount,
    failedCount,
    rejectedCapabilityCount,
    totalRetries,
    avgLatencyMs: records.length > 0 ? Math.round(totalLatency / records.length) : 0,
    byTask,
    byModel,
  };
}
