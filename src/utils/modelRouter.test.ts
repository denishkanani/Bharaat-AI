import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ROUTER_POLICY,
  NonRetryableRouteError,
  checkHardwareFit,
  checkModelCapability,
  detectTaskType,
  executeWithRetryAndFailover,
  planModelRoute,
  resolveModelCapabilitySpec,
  summarizeRouterMetrics,
} from './modelRouter';
import type { EngineHealthItem, HardwareProfile, LocalModelEntry, RouterMetricRecord } from '../types/bharat';

const CPU_HOST_16GB: HardwareProfile = {
  cpuModel: 'Test CPU',
  cpuCores: 8,
  totalRamGb: 16,
  freeRamGb: 10,
  hasGpu: false,
  gpuName: null,
  vramTotalGb: 0,
  vramFreeGb: 0,
  platform: 'linux',
};

const GPU_HOST_24GB: HardwareProfile = {
  cpuModel: 'Test Workstation CPU',
  cpuCores: 16,
  totalRamGb: 64,
  freeRamGb: 48,
  hasGpu: true,
  gpuName: 'RTX 4090 24GB',
  vramTotalGb: 24,
  vramFreeGb: 22,
  platform: 'linux',
};

const ALL_ENGINES_ONLINE: EngineHealthItem[] = [
  { id: 'ollama', name: 'Ollama', capability: 'LLM', endpoint: 'http://127.0.0.1:11434', online: true, detail: 'online' },
  { id: 'vllm', name: 'vLLM', capability: 'LLM', endpoint: 'http://127.0.0.1:8000', online: false, detail: 'offline' },
  { id: 'comfyui', name: 'ComfyUI', capability: 'Gen', endpoint: 'http://127.0.0.1:8188', online: true, detail: 'online' },
  { id: 'whisper', name: 'Whisper', capability: 'STT', endpoint: 'http://127.0.0.1:8001', online: true, detail: 'online' },
  { id: 'ffmpeg', name: 'FFmpeg', capability: 'Video', endpoint: '/usr/bin/ffmpeg', online: true, detail: 'online' },
  { id: 'tts', name: 'TTS', capability: 'TTS', endpoint: 'http://127.0.0.1:8880', online: false, detail: 'offline' },
  { id: 'searxng', name: 'SearXNG', capability: 'Web', endpoint: 'open', online: true, detail: 'online' },
  { id: 'trainer', name: 'Trainer', capability: 'Train', endpoint: 'none', online: false, detail: 'offline' },
];

const INSTALLED_MODELS: LocalModelEntry[] = [
  { name: 'qwen2.5:7b', provider: 'ollama' },
  { name: 'qwen2.5-coder:7b', provider: 'ollama' },
  { name: 'deepseek-r1:14b', provider: 'ollama' },
  { name: 'qwen2.5-vl:7b', provider: 'ollama' },
];

test('detectTaskType classifies all 9 required task modalities accurately', () => {
  assert.equal(detectTaskType({ prompt: 'Explain the history of monsoon winds in India.' }).taskType, 'text_general');
  assert.equal(detectTaskType({ prompt: 'Solve 3x^2 - 12x + 9 = 0 and prove the minimum via derivative.' }).taskType, 'math_reasoning');
  assert.equal(detectTaskType({ prompt: 'Write a TypeScript binary heap with push and pop.' }).taskType, 'coding');
  assert.equal(
    detectTaskType({
      prompt: 'What objects are in this photo?',
      attachments: [{ kind: 'image', mimeType: 'image/png', name: 'scene.png' }],
    }).taskType,
    'vision'
  );
  assert.equal(detectTaskType({ prompt: 'Create a photorealistic image of a coastal lighthouse at dusk.' }).taskType, 'image_generation');
  assert.equal(
    detectTaskType({
      prompt: 'Summarize the actions in this clip.',
      attachments: [{ kind: 'video', mimeType: 'video/mp4', name: 'demo.mp4' }],
    }).taskType,
    'video_understanding'
  );
  assert.equal(detectTaskType({ prompt: 'Generate a cinematic 5-second video of rain over Mumbai streets.' }).taskType, 'video_generation');
  assert.equal(
    detectTaskType({
      prompt: 'Transcribe this meeting clip.',
      attachments: [{ kind: 'audio', mimeType: 'audio/wav', name: 'voice.wav' }],
    }).taskType,
    'audio_stt'
  );
  assert.equal(
    detectTaskType({
      prompt: 'What does the contract say about termination notice?',
      attachments: [{ kind: 'document', mimeType: 'application/pdf', name: 'contract.pdf' }],
    }).taskType,
    'document_rag'
  );
});

test('checkModelCapability enforces strict honesty and never falsely claims unsupported tasks', () => {
  assert.equal(checkModelCapability('qwen2.5-coder:7b', 'coding').supported, true);
  assert.equal(checkModelCapability('qwen2.5-coder:7b', 'image_generation').supported, false);
  assert.equal(checkModelCapability('qwen2.5-coder:7b', 'vision').supported, false);
  assert.equal(checkModelCapability('deepseek-r1:14b', 'math_reasoning').supported, true);
  assert.equal(checkModelCapability('deepseek-r1:14b', 'audio_stt').supported, false);
  assert.equal(checkModelCapability('qwen2.5-vl:7b', 'vision').supported, true);
  assert.equal(checkModelCapability('whisper:faster-whisper-medium', 'audio_stt').supported, true);
  assert.equal(checkModelCapability('whisper:faster-whisper-medium', 'coding').supported, false);
});

test('checkHardwareFit distinguishes GPU requirements vs CPU RAM fit accurately', () => {
  const llama70 = resolveModelCapabilitySpec('llama3.3:70b');
  const qwen3b = resolveModelCapabilitySpec('qwen2.5:3b');
  const flux = resolveModelCapabilitySpec('comfyui:flux1-schnell');

  assert.equal(checkHardwareFit(llama70, CPU_HOST_16GB).compatible, false);
  assert.equal(checkHardwareFit(flux, CPU_HOST_16GB).compatible, false);
  assert.equal(checkHardwareFit(qwen3b, CPU_HOST_16GB).compatible, true);
  assert.equal(checkHardwareFit(flux, GPU_HOST_24GB).compatible, true);
  assert.equal(checkHardwareFit(llama70, GPU_HOST_24GB).compatible, false);
});

test('planModelRoute auto-selects specialized models and rejects incompatible manual overrides', () => {
  const mathDecision = planModelRoute({
    input: { prompt: 'Prove that sqrt(2) is irrational and solve x^2 - 5x + 6 = 0' },
    hardware: GPU_HOST_24GB,
    engines: ALL_ENGINES_ONLINE,
    installedModels: INSTALLED_MODELS,
    policy: DEFAULT_ROUTER_POLICY,
  });
  assert.equal(mathDecision.detection.taskType, 'math_reasoning');
  assert.equal(mathDecision.selectedModel?.modelId, 'deepseek-r1:14b');
  assert.equal(mathDecision.canExecuteNow, true);

  // Manual override selecting a coding-only model for image creation must be rejected honestly
  const rejectedManual = planModelRoute({
    input: { prompt: 'Create a high-res image of Himalayan mountains' },
    hardware: GPU_HOST_24GB,
    engines: ALL_ENGINES_ONLINE,
    installedModels: INSTALLED_MODELS,
    policy: {
      ...DEFAULT_ROUTER_POLICY,
      mode: 'manual',
      manualModelId: 'qwen2.5-coder:7b',
    },
  });
  assert.equal(rejectedManual.detection.taskType, 'image_generation');
  assert.equal(rejectedManual.selectedModel, null);
  assert.equal(rejectedManual.canExecuteNow, false);
  assert.match(rejectedManual.manualOverrideRejectedReason || '', /does NOT support Image Creation/i);
});

test('executeWithRetryAndFailover retries transient failures, fails over to backup, and stops on fatal errors', async () => {
  const decision = planModelRoute({
    input: { prompt: 'Write a Python quicksort function' },
    hardware: GPU_HOST_24GB,
    engines: ALL_ENGINES_ONLINE,
    installedModels: INSTALLED_MODELS,
    policy: DEFAULT_ROUTER_POLICY,
  });

  const candidates = [decision.selectedModel!, ...decision.fallbackChain].slice(0, 2);
  let calls = 0;
  const res = await executeWithRetryAndFailover(
    candidates,
    async (cand) => {
      calls += 1;
      if (cand.modelId === candidates[0].modelId) {
        throw new Error('503 temporary backend overload');
      }
      return `answered-by:${cand.modelId}`;
    },
    { maxRetries: 1, baseDelayMs: 5 }
  );

  assert.equal(res.ok, true);
  assert.equal(res.data, `answered-by:${candidates[1].modelId}`);
  assert.equal(res.retries, 1);
  assert.equal(calls, 3); // primary try 1 + primary retry 1 + fallback try 1

  // Fatal non-retryable error halts immediately without retrying
  let fatalCalls = 0;
  const fatalRes = await executeWithRetryAndFailover(
    candidates,
    async () => {
      fatalCalls += 1;
      throw new NonRetryableRouteError('Unsupported capability');
    },
    { maxRetries: 2, baseDelayMs: 5 }
  );
  assert.equal(fatalRes.ok, false);
  assert.equal(fatalCalls, 1);
  assert.equal(fatalRes.retries, 0);
});

test('summarizeRouterMetrics computes real aggregates across tasks and models', () => {
  const records: RouterMetricRecord[] = [
    {
      id: 'm1',
      timestamp: 1000,
      source: 'chat',
      taskType: 'coding',
      mode: 'auto',
      selectedModel: 'qwen2.5-coder:7b',
      engine: 'ollama',
      status: 'success',
      attempts: 1,
      retries: 0,
      latencyMs: 240,
      hardwareStatus: 'fit',
      capabilityVerified: true,
    },
    {
      id: 'm2',
      timestamp: 2000,
      source: 'router_console',
      taskType: 'coding',
      mode: 'auto',
      selectedModel: 'qwen2.5-coder:7b',
      engine: 'ollama',
      status: 'failed',
      attempts: 2,
      retries: 1,
      latencyMs: 560,
      hardwareStatus: 'fit',
      capabilityVerified: true,
      error: 'timeout',
    },
    {
      id: 'm3',
      timestamp: 3000,
      source: 'router_console',
      taskType: 'image_generation',
      mode: 'manual',
      selectedModel: 'qwen2.5-coder:7b',
      engine: 'ollama',
      status: 'rejected_capability',
      attempts: 0,
      retries: 0,
      latencyMs: 4,
      hardwareStatus: 'fit',
      capabilityVerified: false,
    },
  ];

  const summary = summarizeRouterMetrics(records);
  assert.equal(summary.totalRequests, 3);
  assert.equal(summary.successCount, 1);
  assert.equal(summary.failedCount, 1);
  assert.equal(summary.rejectedCapabilityCount, 1);
  assert.equal(summary.totalRetries, 1);
  assert.equal(summary.byTask.coding.count, 2);
  assert.equal(summary.byTask.coding.avgLatencyMs, 400);
});
