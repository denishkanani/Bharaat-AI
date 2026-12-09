import { execFile } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type {
  EngineHealthItem,
  HardwareProfile,
  LocalModelEntry,
  RouteAttemptRecord,
  RouteCandidateEval,
  RouterDecision,
  RouterMetricRecord,
  RouterMetricsSummary,
  RouterPolicy,
} from '../types/bharat.ts';
import {
  DEFAULT_ROUTER_POLICY,
  MODEL_CAPABILITY_REGISTRY,
  NonRetryableRouteError,
  executeWithRetryAndFailover,
  planModelRoute,
  summarizeRouterMetrics,
  type TaskDetectionInput,
} from '../utils/modelRouter.ts';
import { solveMathFromPrompt } from '../utils/mathEngine.ts';
import { redactPrivateChainOfThought, verifyLogicalStatement } from '../utils/modelOrchestrator.ts';
import { buildComfyWorkflowJson, getEngineConfig, probeAllEngines } from './localInference.ts';

const execFileAsync = promisify(execFile);

const SAFE_MODEL_ID_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;
const MAX_METRICS_ENTRIES = 200;

let cachedHardware: { value: HardwareProfile; expiresAt: number } | null = null;
let currentPolicy: RouterPolicy = { ...DEFAULT_ROUTER_POLICY };
const metricsLog: RouterMetricRecord[] = [];

/**
 * Probes real host CPU, RAM, and NVIDIA GPU (via safe execFile without a shell).
 */
export async function probeHostHardware(forceRefresh = false): Promise<HardwareProfile> {
  if (!forceRefresh && cachedHardware && Date.now() < cachedHardware.expiresAt) {
    return cachedHardware.value;
  }

  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'Host CPU';
  const cpuCores = Math.max(1, cpus.length);
  const totalRamGb = Number((os.totalmem() / 1024 ** 3).toFixed(1));
  const freeRamGb = Number((os.freemem() / 1024 ** 3).toFixed(1));

  let hasGpu = false;
  let gpuName: string | null = null;
  let vramTotalGb = 0;
  let vramFreeGb = 0;

  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits'],
      { timeout: 1500, maxBuffer: 64 * 1024 }
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const parts = firstLine.split(',').map((p) => p.trim());
      if (parts.length >= 3) {
        const totalMb = Number(parts[1]);
        const freeMb = Number(parts[2]);
        if (Number.isFinite(totalMb) && totalMb > 0) {
          hasGpu = true;
          gpuName = parts[0] || 'NVIDIA GPU';
          vramTotalGb = Number((totalMb / 1024).toFixed(1));
          vramFreeGb = Number(((Number.isFinite(freeMb) ? freeMb : totalMb) / 1024).toFixed(1));
        }
      }
    }
  } catch {
    // No NVIDIA GPU / nvidia-smi available in this host container
  }

  const profile: HardwareProfile = {
    cpuModel,
    cpuCores,
    totalRamGb,
    freeRamGb,
    hasGpu,
    gpuName,
    vramTotalGb,
    vramFreeGb,
    platform: `${os.platform()} ${os.arch()}`,
    isSimulated: false,
  };

  cachedHardware = { value: profile, expiresAt: Date.now() + 15000 };
  return profile;
}

export function getRouterPolicy(): RouterPolicy {
  return { ...currentPolicy };
}

export function updateRouterPolicy(patch: Partial<RouterPolicy>): RouterPolicy {
  const next: RouterPolicy = { ...currentPolicy };
  if (patch.mode === 'auto' || patch.mode === 'manual') {
    next.mode = patch.mode;
  }
  if (patch.manualModelId === null || patch.manualModelId === '') {
    next.manualModelId = null;
  } else if (typeof patch.manualModelId === 'string' && SAFE_MODEL_ID_RE.test(patch.manualModelId.trim())) {
    next.manualModelId = patch.manualModelId.trim();
  }
  if (typeof patch.maxRetries === 'number' && Number.isFinite(patch.maxRetries)) {
    next.maxRetries = Math.min(3, Math.max(0, Math.floor(patch.maxRetries)));
  }
  if (typeof patch.enforceCapabilityCheck === 'boolean') {
    next.enforceCapabilityCheck = patch.enforceCapabilityCheck;
  }
  if (typeof patch.enforceHardwareCheck === 'boolean') {
    next.enforceHardwareCheck = patch.enforceHardwareCheck;
  }
  currentPolicy = next;
  return { ...currentPolicy };
}

export function recordRouterMetric(entry: Omit<RouterMetricRecord, 'id' | 'timestamp'>): RouterMetricRecord {
  const record: RouterMetricRecord = {
    id: `metric-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: Date.now(),
    ...entry,
  };
  metricsLog.unshift(record);
  if (metricsLog.length > MAX_METRICS_ENTRIES) {
    metricsLog.length = MAX_METRICS_ENTRIES;
  }
  return record;
}

export function getRouterMetrics(): {
  records: RouterMetricRecord[];
  summary: RouterMetricsSummary;
} {
  return {
    records: [...metricsLog],
    summary: summarizeRouterMetrics(metricsLog),
  };
}

export function clearRouterMetrics(): void {
  metricsLog.length = 0;
}

export async function getCentralRouterState(forceRefresh = false): Promise<{
  hardware: HardwareProfile;
  engines: EngineHealthItem[];
  installedModels: LocalModelEntry[];
  capabilityRegistry: typeof MODEL_CAPABILITY_REGISTRY;
  policy: RouterPolicy;
  metrics: { records: RouterMetricRecord[]; summary: RouterMetricsSummary };
}> {
  const [hardware, status] = await Promise.all([
    probeHostHardware(forceRefresh),
    probeAllEngines(),
  ]);
  return {
    hardware,
    engines: status.engines,
    installedModels: status.models,
    capabilityRegistry: MODEL_CAPABILITY_REGISTRY,
    policy: getRouterPolicy(),
    metrics: getRouterMetrics(),
  };
}

export async function inspectCentralRoute(params: {
  input: TaskDetectionInput;
  policyOverride?: Partial<RouterPolicy>;
  hardwareOverride?: HardwareProfile;
}): Promise<{
  decision: RouterDecision;
  engines: EngineHealthItem[];
  installedModels: LocalModelEntry[];
}> {
  const [hostHardware, status] = await Promise.all([
    probeHostHardware(),
    probeAllEngines(),
  ]);

  const effectivePolicy: RouterPolicy = {
    ...currentPolicy,
    ...(params.policyOverride ?? {}),
  };

  if (
    effectivePolicy.manualModelId &&
    !SAFE_MODEL_ID_RE.test(effectivePolicy.manualModelId)
  ) {
    effectivePolicy.manualModelId = null;
  }

  const hardware = params.hardwareOverride
    ? { ...params.hardwareOverride, isSimulated: true }
    : hostHardware;

  const decision = planModelRoute({
    input: params.input,
    hardware,
    engines: status.engines,
    installedModels: status.models,
    policy: effectivePolicy,
  });

  return { decision, engines: status.engines, installedModels: status.models };
}

export interface CentralRouteExecutionResponse {
  ok: boolean;
  decision: RouterDecision;
  attempts: RouteAttemptRecord[];
  retries: number;
  latencyMs: number;
  outputText: string;
  workflowJson?: Record<string, unknown>;
  metric: RouterMetricRecord;
  error?: string;
}

async function callLocalLlmOnce(candidate: RouteCandidateEval, prompt: string): Promise<string> {
  const cfg = getEngineConfig();
  if (candidate.engine === 'ollama') {
    const res = await fetch(`${cfg.ollamaUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: candidate.modelId,
        messages: [
          {
            role: 'system',
            content:
              'Return concise explanations and verifiable conclusions. Never expose private chain-of-thought.',
          },
          { role: 'user', content: prompt },
        ],
        stream: false,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (res.status === 400 || res.status === 404) {
      throw new NonRetryableRouteError(`Ollama rejected model "${candidate.modelId}" (HTTP ${res.status}).`);
    }
    if (!res.ok) {
      throw new Error(`Ollama transient error (HTTP ${res.status})`);
    }
    const json = (await res.json()) as { message?: { content?: string } };
    return redactPrivateChainOfThought(json.message?.content ?? '').cleanAnswer;
  }

  const res = await fetch(`${cfg.vllmUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: candidate.modelId,
      messages: [
        {
          role: 'system',
          content:
            'Return concise explanations and verifiable conclusions. Never expose private chain-of-thought.',
        },
        { role: 'user', content: prompt },
      ],
      stream: false,
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (res.status === 400 || res.status === 404) {
    throw new NonRetryableRouteError(`vLLM rejected model "${candidate.modelId}" (HTTP ${res.status}).`);
  }
  if (!res.ok) {
    throw new Error(`vLLM transient error (HTTP ${res.status})`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return redactPrivateChainOfThought(json.choices?.[0]?.message?.content ?? '').cleanAnswer;
}

/**
 * End-to-end execution through the Central AI Model Router:
 * detects task -> validates capability & hardware -> routes with retry/failover -> records metric.
 */
export async function executeCentralRoute(params: {
  input: TaskDetectionInput;
  policyOverride?: Partial<RouterPolicy>;
  hardwareOverride?: HardwareProfile;
  source?: RouterMetricRecord['source'];
}): Promise<CentralRouteExecutionResponse> {
  const tStart = Date.now();
  const source = params.source ?? 'router_console';
  const { decision } = await inspectCentralRoute(params);
  const policy: RouterPolicy = { ...currentPolicy, ...(params.policyOverride ?? {}) };
  const prompt = (params.input.prompt || '').trim();

  // 1. Strict Capability Mismatch Rejection (never claim support when unsupported)
  if (!decision.selectedModel || !decision.selectedModel.capabilityCheck.supported) {
    const errMsg =
      decision.manualOverrideRejectedReason ||
      `No compatible model supports ${decision.detection.label}.`;
    const latencyMs = Date.now() - tStart;
    const metric = recordRouterMetric({
      source,
      taskType: decision.detection.taskType,
      mode: decision.mode,
      selectedModel: policy.manualModelId || 'none',
      engine: 'local_tools',
      status: 'rejected_capability',
      attempts: 0,
      retries: 0,
      latencyMs,
      hardwareStatus: decision.selectedModel?.hardwareFit.status ?? 'incompatible',
      capabilityVerified: false,
      error: errMsg,
    });
    return {
      ok: false,
      decision,
      attempts: [],
      retries: 0,
      latencyMs,
      outputText: errMsg,
      metric,
      error: errMsg,
    };
  }

  const selected = decision.selectedModel;

  // 2. Image / Video Creation -> Self-Hosted ComfyUI Pipeline
  if (
    decision.detection.taskType === 'image_generation' ||
    decision.detection.taskType === 'video_generation'
  ) {
    const isVideo = decision.detection.taskType === 'video_generation';
    const hasImageAtt = Boolean(params.input.attachments?.some((a) => a.kind === 'image'));
    const mode = isVideo ? (hasImageAtt ? 'image-to-video' : 'text-to-video') : 'text-to-image';
    const workflow = buildComfyWorkflowJson({
      mode,
      prompt: prompt || 'High-contrast architectural editorial scene',
      negativePrompt: 'blurry, artifacts, distorted',
      width: isVideo ? 512 : 1024,
      height: isVideo ? 320 : 1024,
      steps: isVideo ? 20 : 8,
      cfgScale: 3.5,
      seed: Math.floor(Math.random() * 1e9),
      checkpoint: '',
    });

    if (!selected.available) {
      const latencyMs = Date.now() - tStart;
      const msg = `Routed to ${selected.modelName} (${mode}). Local ComfyUI server is currently offline — generated ready-to-import ComfyUI workflow JSON without substituting paid cloud APIs.`;
      const metric = recordRouterMetric({
        source,
        taskType: decision.detection.taskType,
        mode: decision.mode,
        selectedModel: selected.modelId,
        engine: 'comfyui',
        status: 'offline',
        attempts: 0,
        retries: 0,
        latencyMs,
        hardwareStatus: selected.hardwareFit.status,
        capabilityVerified: true,
        error: 'ComfyUI offline',
      });
      return {
        ok: true,
        decision,
        attempts: [],
        retries: 0,
        latencyMs,
        outputText: msg,
        workflowJson: workflow,
        metric,
      };
    }

    const cfg = getEngineConfig();
    const runRes = await executeWithRetryAndFailover(
      [selected],
      async () => {
        const up = await fetch(`${cfg.comfyUrl}/prompt`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: workflow }),
          signal: AbortSignal.timeout(5000),
        });
        if (!up.ok) throw new Error(`ComfyUI HTTP ${up.status}`);
        return (await up.json()) as { prompt_id?: string };
      },
      { maxRetries: policy.maxRetries, baseDelayMs: 120 }
    );

    const latencyMs = Date.now() - tStart;
    const metric = recordRouterMetric({
      source,
      taskType: decision.detection.taskType,
      mode: decision.mode,
      selectedModel: selected.modelId,
      engine: 'comfyui',
      status: runRes.ok ? 'success' : 'failed',
      attempts: runRes.attempts.length,
      retries: runRes.retries,
      latencyMs,
      hardwareStatus: selected.hardwareFit.status,
      capabilityVerified: true,
      error: runRes.error,
    });
    return {
      ok: runRes.ok,
      decision,
      attempts: runRes.attempts,
      retries: runRes.retries,
      latencyMs,
      outputText: runRes.ok
        ? `Dispatched ${mode} workflow to local ComfyUI (Job ID: ${runRes.data?.prompt_id || 'queued'}).`
        : `ComfyUI dispatch failed after ${runRes.attempts.length} attempt(s): ${runRes.error}`,
      workflowJson: workflow,
      metric,
      error: runRes.error,
    };
  }

  // 3. Video Understanding -> Local FFmpeg Keyframe + VLM Pipeline
  if (decision.detection.taskType === 'video_understanding') {
    const latencyMs = Date.now() - tStart;
    const ffmpegOnline = selected.available;
    const outputText = ffmpegOnline
      ? `Routed to ${selected.modelName}. Local FFmpeg runtime is online for scene detection, frame extraction, and audio separation; open Media Studio to process uploaded video files or pair extracted frames with a local Vision VLM.`
      : 'Local FFmpeg video pipeline is unavailable.';
    const metric = recordRouterMetric({
      source,
      taskType: 'video_understanding',
      mode: decision.mode,
      selectedModel: selected.modelId,
      engine: 'ffmpeg_pipeline',
      status: ffmpegOnline ? 'success' : 'offline',
      attempts: 1,
      retries: 0,
      latencyMs,
      hardwareStatus: selected.hardwareFit.status,
      capabilityVerified: true,
    });
    return {
      ok: ffmpegOnline,
      decision,
      attempts: [
        {
          attempt: 1,
          modelId: selected.modelId,
          engine: 'ffmpeg_pipeline',
          status: ffmpegOnline ? 'success' : 'offline',
          durationMs: latencyMs,
        },
      ],
      retries: 0,
      latencyMs,
      outputText,
      metric,
    };
  }

  // 4. Audio Recognition -> Local Faster-Whisper STT
  if (decision.detection.taskType === 'audio_stt') {
    const latencyMs = Date.now() - tStart;
    const outputText = selected.available
      ? `Routed to ${selected.modelName}. Local Faster-Whisper server is online and ready for transcription, language detection, and translation.`
      : `Routed to ${selected.modelName}. Local Faster-Whisper server is currently offline — start Faster-Whisper via Model Registry Docker Compose or use Media Studio's local FFmpeg FFT denoiser.`;
    const metric = recordRouterMetric({
      source,
      taskType: 'audio_stt',
      mode: decision.mode,
      selectedModel: selected.modelId,
      engine: 'whisper',
      status: selected.available ? 'success' : 'offline',
      attempts: selected.available ? 1 : 0,
      retries: 0,
      latencyMs,
      hardwareStatus: selected.hardwareFit.status,
      capabilityVerified: true,
      error: selected.available ? undefined : 'Whisper server offline',
    });
    return {
      ok: true,
      decision,
      attempts: [],
      retries: 0,
      latencyMs,
      outputText,
      metric,
    };
  }

  // 5. LLM / Reasoning / Coding / Vision / Document RAG -> Local Tools + Open-Weight LLM with Retry/Failover
  const mathSolved = prompt ? solveMathFromPrompt(prompt) : null;
  const logicSolved = prompt ? verifyLogicalStatement(prompt) : { detected: false, conclusion: '', verificationSteps: [] };

  const liveCandidates = [selected, ...decision.fallbackChain].filter(
    (c) => c.available && c.capabilityCheck.supported && (c.engine === 'ollama' || c.engine === 'vllm')
  );

  if (liveCandidates.length === 0) {
    const parts: string[] = [];
    if (mathSolved) {
      parts.push(`Local Math Solver (${mathSolved.expression}): ${mathSolved.formattedAnswer}`);
    }
    if (logicSolved.detected) {
      parts.push(`Deterministic Logic Verifier: ${logicSolved.conclusion}`);
    }
    parts.push(
      `Selected target model: ${selected.modelName} (${selected.availabilityReason}). Start Ollama or vLLM locally to stream open-weight inference — no paid cloud API is substituted.`
    );

    const latencyMs = Date.now() - tStart;
    const hasDeterministicOutput = Boolean(mathSolved || logicSolved.detected);
    const metric = recordRouterMetric({
      source,
      taskType: decision.detection.taskType,
      mode: decision.mode,
      selectedModel: selected.modelId,
      engine: hasDeterministicOutput ? 'local_tools' : selected.engine,
      status: hasDeterministicOutput ? 'degraded_tools_only' : 'offline',
      attempts: 0,
      retries: 0,
      latencyMs,
      hardwareStatus: selected.hardwareFit.status,
      capabilityVerified: true,
      error: 'Local LLM server offline',
    });

    return {
      ok: true,
      decision,
      attempts: [],
      retries: 0,
      latencyMs,
      outputText: parts.join('\n\n'),
      metric,
    };
  }

  const runRes = await executeWithRetryAndFailover(
    liveCandidates,
    (candidate) => callLocalLlmOnce(candidate, prompt || 'Respond concisely.'),
    { maxRetries: policy.maxRetries, baseDelayMs: 120 }
  );

  const latencyMs = Date.now() - tStart;
  const used = runRes.usedCandidate ?? selected;
  const metric = recordRouterMetric({
    source,
    taskType: decision.detection.taskType,
    mode: decision.mode,
    selectedModel: used.modelId,
    engine: used.engine,
    status: runRes.ok ? 'success' : 'failed',
    attempts: runRes.attempts.length,
    retries: runRes.retries,
    latencyMs,
    hardwareStatus: used.hardwareFit.status,
    capabilityVerified: true,
    error: runRes.error,
  });

  return {
    ok: runRes.ok,
    decision,
    attempts: runRes.attempts,
    retries: runRes.retries,
    latencyMs,
    outputText: runRes.ok
      ? runRes.data || '(Empty response)'
      : `Inference failed after ${runRes.attempts.length} attempt(s): ${runRes.error}`,
    metric,
    error: runRes.error,
  };
}
