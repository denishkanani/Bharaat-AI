import type {
  AgentApprovalGatePolicy,
  AgentExecutionMode,
  AgentMemoryItem,
  AgentMemoryKind,
  AgentRoleId,
  AgentRunRecord,
  AgentScheduleCadence,
  AgentScheduleItem,
  AgentSystemState,
  AgentToolStep,
  AgentWorkspaceFile,
  BackendArchitectureSummary,
  ChatVisualAsset,
  CodeLanguage,
  CustomBenchmarkSuite,
  DatasetPreprocessConfig,
  DeepResearchReport,
  DocumentIntelligenceResult,
  EngineHealthItem,
  EvalAutoPolicy,
  EvalCase,
  EvalCaseResult,
  EvalDomainId,
  EvalExecutionMode,
  EvalQuestion,
  EvalSuiteType,
  EvalTriggerSource,
  FineTuneConfig,
  GroundingSource,
  HardwareProfile,
  IntelligenceEvalReport,
  LocalModelEntry,
  ManagedDatasetRecord,
  MessageAttachment,
  ModelCapabilitySpec,
  OptimizationProfile,
  PerformanceDashboardState,
  PerformanceMetricSample,
  PreparedDatasetResult,
  RagChunkRecord,
  RagChunkStrategy,
  RagDocumentRecord,
  RagEmbeddingModelId,
  RagFileFormat,
  RagKnowledgeBase,
  RagMetadataFilter,
  RagPipelineRunResult,
  RagPipelineStageMetric,
  RagQueryLogItem,
  RagRerankerModelId,
  RagSearchMode,
  RagVectorBackend,
  RagVisibility,
  RouteAttemptRecord,
  RouterDecision,
  RouterMetricRecord,
  RouterMetricsSummary,
  RouterPolicy,
  RuntimeEngineSettings,
  DatabaseInspectionView,
  DeploymentReadinessView,
  HardwareArchitecturePlanView,
  MachineHardwareSpecsView,
  PromptInjectionTestResult,
  SecurityOverviewResponse,
  TrainingExperimentRun,
  TrainingHardwareRuntime,
  TrainingJobConfig,
  TrainingPipelineType,
  UploadGuardTestResult,
  VerifiableReasoningSummary,
  VideoProbeInfo,
} from '../types/bharat';

export interface StreamChatPayload {
  messages: Array<{
    role: 'user' | 'assistant';
    content: string;
    attachments?: MessageAttachment[];
  }>;
  modelName?: string;
  routingMode?: 'auto' | 'manual';
  systemInstruction: string;
  webSearch: boolean;
  agentMode: boolean;
  mathSolver: boolean;
  knowledgeRag?: boolean;
  ragSummary?: string;
}

export interface StreamChatCallbacks {
  onDelta: (text: string) => void;
  onReasoningSummary: (summary: VerifiableReasoningSummary) => void;
  onSources: (sources: GroundingSource[]) => void;
  onVisuals?: (visuals: ChatVisualAsset[]) => void;
  onAgentSteps: (steps: AgentToolStep[]) => void;
  onDone: (modelName?: string) => void;
  onError: (message: string) => void;
}

export async function streamBharatChat(
  payload: StreamChatPayload,
  callbacks: StreamChatCallbacks,
  signal?: AbortSignal
): Promise<void> {
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { error?: string };
      if (data?.error) errMsg = data.error;
    } catch {
      // keep default error
    }
    callbacks.onError(errMsg);
    return;
  }

  const reader = response.body?.getReader();
  if (!reader) {
    callbacks.onError('Streaming response body is unavailable.');
    return;
  }

  const decoder = new TextDecoder();
  let buffer = '';
  let finished = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() ?? '';

      for (const block of lines) {
        const dataLine = block.split('\n').find((l) => l.startsWith('data: '));
        if (!dataLine) continue;

        try {
          const event = JSON.parse(dataLine.slice(6)) as {
            type: string;
            text?: string;
            summary?: VerifiableReasoningSummary;
            sources?: GroundingSource[];
            visuals?: ChatVisualAsset[];
            steps?: AgentToolStep[];
            model?: string;
            message?: string;
          };

          if (event.type === 'delta' && event.text) {
            callbacks.onDelta(event.text);
          } else if (event.type === 'reasoning_summary' && event.summary) {
            callbacks.onReasoningSummary(event.summary);
          } else if (event.type === 'sources' && Array.isArray(event.sources)) {
            callbacks.onSources(event.sources);
          } else if (event.type === 'visuals' && Array.isArray(event.visuals)) {
            callbacks.onVisuals?.(event.visuals);
          } else if (event.type === 'agent_steps' && Array.isArray(event.steps)) {
            callbacks.onAgentSteps(event.steps);
          } else if (event.type === 'error') {
            finished = true;
            callbacks.onError(event.message || 'Local inference failed.');
            return;
          } else if (event.type === 'done') {
            finished = true;
            callbacks.onDone(event.model);
            return;
          }
        } catch {
          // Ignore malformed partial SSE frames
        }
      }
    }

    if (!finished) {
      callbacks.onDone();
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      callbacks.onDone();
      return;
    }
    callbacks.onError(err instanceof Error ? err.message : 'Connection interrupted.');
  }
}

export async function fetchEnginesStatus(): Promise<{
  engines: EngineHealthItem[];
  models: LocalModelEntry[];
}> {
  const res = await fetch('/api/engines/status');
  if (!res.ok) throw new Error(`Failed to fetch engine status (${res.status})`);
  return (await res.json()) as { engines: EngineHealthItem[]; models: LocalModelEntry[] };
}

export async function pullOllamaModel(name: string): Promise<{ ok: boolean; model: string }> {
  const res = await fetch('/api/engines/ollama/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; model?: string; error?: string };
  if (!res.ok) throw new Error(data.error || `Failed to pull model (${res.status})`);
  return { ok: true, model: data.model || name };
}

export async function deleteOllamaModel(name: string): Promise<void> {
  const res = await fetch(`/api/engines/ollama/model/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Failed to delete model (${res.status})`);
  }
}

export async function embedTexts(texts: string[], model = 'nomic-embed-text'): Promise<number[][]> {
  const response = await fetch('/api/ai/embed', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts, model }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Local embedding request failed (${response.status})`);
  }
  const data = (await response.json()) as { embeddings: number[][] };
  return data.embeddings ?? [];
}

export async function transcribeAudioBlob(
  mimeType: string,
  base64Data: string,
  task: 'transcribe' | 'translate' = 'transcribe'
): Promise<{
  text: string;
  language: string;
  segments: Array<{ start: number; end: number; text: string }>;
}> {
  const response = await fetch('/api/ai/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mimeType, data: base64Data, task }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || `Transcription failed (${response.status})`);
  }
  const data = (await response.json()) as {
    text?: string;
    language?: string;
    segments?: Array<{ start: number; end: number; text: string }>;
  };
  return {
    text: data.text ?? '',
    language: data.language ?? 'auto',
    segments: data.segments ?? [],
  };
}

export async function synthesizeSpeech(
  text: string,
  voiceName = 'af_bella'
): Promise<{ mimeType: string; data: string }> {
  const response = await fetch('/api/ai/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voiceName }),
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string; fallback?: string };
    throw new Error(data.error || `Speech synthesis failed (${response.status})`);
  }
  return (await response.json()) as { mimeType: string; data: string };
}

export interface SandboxExecutionResponse {
  language: CodeLanguage;
  executed: boolean;
  runtime: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  sqlTables?: Array<{ columns: string[]; rows: Array<Array<string | number | null>> }>;
  notice?: string;
}

export async function runSandboxCode(
  language: CodeLanguage,
  code: string
): Promise<SandboxExecutionResponse> {
  const res = await fetch('/api/code/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language, code }),
  });
  const json = (await res.json().catch(() => ({}))) as SandboxExecutionResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Sandbox execution failed (${res.status})`);
  return json;
}

export async function generateSampleVideoClip(): Promise<VideoProbeInfo> {
  const res = await fetch('/api/media/video/sample', { method: 'POST' });
  const data = (await res.json().catch(() => ({}))) as VideoProbeInfo & { error?: string };
  if (!res.ok) throw new Error(data.error || 'Failed to generate sample video');
  return data;
}

export async function uploadVideoClip(filename: string, data: string): Promise<VideoProbeInfo> {
  const res = await fetch('/api/media/video/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, data }),
  });
  const json = (await res.json().catch(() => ({}))) as VideoProbeInfo & { error?: string };
  if (!res.ok) throw new Error(json.error || 'Failed to upload video');
  return json;
}

export async function editVideoClip(payload: {
  fileId: string;
  startSec: number;
  endSec: number;
  filter:
    | 'none'
    | 'grayscale'
    | 'sepia'
    | 'high-contrast'
    | 'mirror'
    | 'enhance'
    | 'chroma-bg-remove';
  resolution: 'original' | '1080p' | '720p' | '480p' | 'square' | 'vertical';
  speed: 0.5 | 1 | 1.5 | 2;
  interpolateFps?: boolean;
}): Promise<VideoProbeInfo> {
  const res = await fetch('/api/media/video/edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as VideoProbeInfo & { error?: string };
  if (!res.ok) throw new Error(json.error || 'FFmpeg video editing failed');
  return json;
}

export async function detectScenes(
  fileId: string,
  threshold = 0.28
): Promise<{
  durationSec: number;
  cutsSec: number[];
  segments: Array<{ index: number; startSec: number; endSec: number }>;
}> {
  const res = await fetch('/api/media/video/scenes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, threshold }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    durationSec: number;
    cutsSec: number[];
    segments: Array<{ index: number; startSec: number; endSec: number }>;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Scene detection failed');
  return json;
}

export async function splitScenes(
  fileId: string,
  segments: Array<{ startSec: number; endSec: number }>
): Promise<VideoProbeInfo[]> {
  const res = await fetch('/api/media/video/split', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, segments }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    clips?: VideoProbeInfo[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Scene splitting failed');
  return json.clips ?? [];
}

export async function mergeVideoClips(
  fileIdA: string,
  fileIdB: string,
  transition: 'fade' | 'wipeleft' | 'slideright' | 'dissolve' | 'circleopen' = 'fade'
): Promise<VideoProbeInfo> {
  const res = await fetch('/api/media/video/merge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileIdA, fileIdB, transition }),
  });
  const json = (await res.json().catch(() => ({}))) as VideoProbeInfo & { error?: string };
  if (!res.ok) throw new Error(json.error || 'Video merge failed');
  return json;
}

export async function muxVideoSubtitles(
  fileId: string,
  srtContent: string
): Promise<{ video: VideoProbeInfo; srtFileId: string; srtDownloadUrl: string }> {
  const res = await fetch('/api/media/video/subtitles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, srtContent }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    video: VideoProbeInfo;
    srtFileId: string;
    srtDownloadUrl: string;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Subtitle muxing failed');
  return json;
}

export async function replaceVideoAudio(
  fileId: string,
  audioFilename: string,
  audioData: string
): Promise<VideoProbeInfo> {
  const res = await fetch('/api/media/video/replace-audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, audioFilename, audioData }),
  });
  const json = (await res.json().catch(() => ({}))) as VideoProbeInfo & { error?: string };
  if (!res.ok) throw new Error(json.error || 'Audio replacement failed');
  return json;
}

export async function extractVideoAudio(
  fileId: string
): Promise<{ audioFileId: string; streamUrl: string; sizeBytes: number }> {
  const res = await fetch('/api/media/video/extract-audio', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    audioFileId: string;
    streamUrl: string;
    sizeBytes: number;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Audio extraction failed');
  return json;
}

export async function extractVideoKeyframes(
  fileId: string,
  count = 4
): Promise<Array<{ timestampSec: number; dataUrl: string; base64: string }>> {
  const res = await fetch('/api/media/video/keyframes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileId, count }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    frames?: Array<{ timestampSec: number; dataUrl: string; base64: string }>;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Keyframe extraction failed');
  return json.frames ?? [];
}

export async function denoiseAudioTrack(payload?: {
  data?: string;
  filename?: string;
}): Promise<{
  originalUrl: string;
  cleanedUrl: string;
  originalBytes: number;
  cleanedBytes: number;
  filterChain: string;
}> {
  const res = await fetch('/api/media/audio/denoise', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as {
    originalUrl: string;
    cleanedUrl: string;
    originalBytes: number;
    cleanedBytes: number;
    filterChain: string;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || 'Audio noise reduction failed');
  return json;
}

export async function dispatchComfyGeneration(payload: {
  mode:
    | 'text-to-image'
    | 'image-to-image'
    | 'inpainting'
    | 'outpainting'
    | 'bg-remove'
    | 'enhance'
    | 'upscale'
    | 'text-to-video'
    | 'image-to-video';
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
}): Promise<{
  queued: boolean;
  promptId?: string;
  workflow: Record<string, unknown>;
  message?: string;
  error?: string;
}> {
  const res = await fetch('/api/media/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    queued: boolean;
    promptId?: string;
    workflow: Record<string, unknown>;
    message?: string;
    error?: string;
  };
  return json;
}

export async function dispatchFineTuneJob(
  config: FineTuneConfig
): Promise<{ queued: boolean; jobId?: string; message: string }> {
  const res = await fetch('/api/training/dispatch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const json = (await res.json().catch(() => ({}))) as {
    queued?: boolean;
    jobId?: string;
    message?: string;
    error?: string;
  };
  return {
    queued: Boolean(json.queued),
    jobId: json.jobId,
    message: json.message || json.error || 'Training dispatch response received.',
  };
}

export async function runModelEvaluation(
  cases: EvalCase[],
  modelName?: string
): Promise<{ model: string; results: EvalCaseResult[] }> {
  const res = await fetch('/api/eval/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cases, modelName }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    model?: string;
    results?: EvalCaseResult[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || `Evaluation failed (${res.status})`);
  }
  return {
    model: json.model || 'local-model',
    results: json.results ?? [],
  };
}

export interface RouterStateResponse {
  hardware: HardwareProfile;
  engines: EngineHealthItem[];
  installedModels: LocalModelEntry[];
  capabilityRegistry: ModelCapabilitySpec[];
  policy: RouterPolicy;
  metrics: {
    records: RouterMetricRecord[];
    summary: RouterMetricsSummary;
  };
}

export async function fetchRouterState(refresh = false): Promise<RouterStateResponse> {
  const res = await fetch(`/api/router/state${refresh ? '?refresh=1' : ''}`);
  const json = (await res.json().catch(() => ({}))) as RouterStateResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to load router state (${res.status})`);
  return json;
}

export async function saveRouterPolicy(patch: Partial<RouterPolicy>): Promise<RouterPolicy> {
  const res = await fetch('/api/router/policy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const json = (await res.json().catch(() => ({}))) as { policy: RouterPolicy; error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to update router policy (${res.status})`);
  return json.policy;
}

export async function inspectRouterDecision(payload: {
  prompt: string;
  attachments?: Array<{ kind?: string; mimeType?: string; name?: string }>;
  knowledgeRagEnabled?: boolean;
  policyOverride?: Partial<RouterPolicy>;
  hardwareOverride?: HardwareProfile;
}): Promise<{
  decision: RouterDecision;
  engines: EngineHealthItem[];
  installedModels: LocalModelEntry[];
}> {
  const res = await fetch('/api/router/inspect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    decision: RouterDecision;
    engines: EngineHealthItem[];
    installedModels: LocalModelEntry[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Route inspection failed (${res.status})`);
  return json;
}

export async function executeRouterRequest(payload: {
  prompt: string;
  attachments?: Array<{ kind?: string; mimeType?: string; name?: string }>;
  knowledgeRagEnabled?: boolean;
  policyOverride?: Partial<RouterPolicy>;
  hardwareOverride?: HardwareProfile;
}): Promise<{
  ok: boolean;
  decision: RouterDecision;
  attempts: RouteAttemptRecord[];
  retries: number;
  latencyMs: number;
  outputText: string;
  workflowJson?: Record<string, unknown>;
  metric: RouterMetricRecord;
  error?: string;
}> {
  const res = await fetch('/api/router/execute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok: boolean;
    decision: RouterDecision;
    attempts: RouteAttemptRecord[];
    retries: number;
    latencyMs: number;
    outputText: string;
    workflowJson?: Record<string, unknown>;
    metric: RouterMetricRecord;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Route execution failed (${res.status})`);
  return json;
}

export async function clearRouterMetricsApi(): Promise<void> {
  const res = await fetch('/api/router/metrics', { method: 'DELETE' });
  if (!res.ok) throw new Error(`Failed to clear metrics (${res.status})`);
}

// --- Section 4: AI Intelligence Evaluation Engine APIs ---

export interface IntelligenceEvalStateResponse {
  bankVersion: string;
  methodologyNote: string;
  policy: EvalAutoPolicy;
  questionBank: EvalQuestion[];
  customSuites: CustomBenchmarkSuite[];
  reports: IntelligenceEvalReport[];
}

export async function fetchIntelligenceEvalState(): Promise<IntelligenceEvalStateResponse> {
  const res = await fetch('/api/eval/intelligence/state');
  const json = (await res.json().catch(() => ({}))) as IntelligenceEvalStateResponse & {
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to load evaluation engine (${res.status})`);
  return json;
}

export async function saveEvalAutoPolicy(patch: Partial<EvalAutoPolicy>): Promise<EvalAutoPolicy> {
  const res = await fetch('/api/eval/intelligence/policy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const json = (await res.json().catch(() => ({}))) as { policy: EvalAutoPolicy; error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to save auto-eval policy (${res.status})`);
  return json.policy;
}

export async function runIntelligenceEvalApi(payload: {
  modelName?: string;
  modelVersion?: string;
  suiteType: EvalSuiteType;
  customSuiteId?: string;
  trigger?: EvalTriggerSource;
  executionMode: EvalExecutionMode;
  submittedAnswers?: Record<string, string>;
}): Promise<IntelligenceEvalReport> {
  const res = await fetch('/api/eval/intelligence/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    report: IntelligenceEvalReport;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Evaluation run failed (${res.status})`);
  return json.report;
}

export async function deleteIntelligenceEvalReport(id: string): Promise<void> {
  const res = await fetch(`/api/eval/intelligence/reports/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to delete report (${res.status})`);
}

export async function createCustomBenchmarkSuiteApi(payload: {
  name: string;
  description?: string;
  questions: Array<{
    domain: EvalDomainId;
    subtopic?: string;
    title: string;
    prompt: string;
    referenceSolution: string;
    expectedKeywords: string[];
    expectedNumber?: number;
  }>;
}): Promise<CustomBenchmarkSuite> {
  const res = await fetch('/api/eval/intelligence/suites', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    suite: CustomBenchmarkSuite;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to create custom suite (${res.status})`);
  return json.suite;
}

export async function deleteCustomBenchmarkSuiteApi(id: string): Promise<void> {
  const res = await fetch(`/api/eval/intelligence/suites/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to delete custom suite (${res.status})`);
}

// --- Section 5: Custom Model Training Environment APIs ---

export interface TrainingStudioStateResponse {
  runtime: TrainingHardwareRuntime;
  experiments: TrainingExperimentRun[];
}

export async function fetchTrainingStudioState(
  refresh = false
): Promise<TrainingStudioStateResponse> {
  const res = await fetch(`/api/training/state${refresh ? '?refresh=1' : ''}`);
  const json = (await res.json().catch(() => ({}))) as TrainingStudioStateResponse & {
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to load training runtime (${res.status})`);
  return json;
}

export async function prepareTrainingDatasetApi(payload: {
  pipeline: TrainingPipelineType;
  datasetName: string;
  rawText: string;
  preprocess: DatasetPreprocessConfig;
}): Promise<PreparedDatasetResult> {
  const res = await fetch('/api/training/datasets/prepare', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    prepared: PreparedDatasetResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Dataset preparation failed (${res.status})`);
  return json.prepared;
}

export async function startTrainingRunApi(
  config: TrainingJobConfig
): Promise<TrainingExperimentRun> {
  const res = await fetch('/api/training/runs/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  const json = (await res.json().catch(() => ({}))) as {
    run: TrainingExperimentRun;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Training run failed (${res.status})`);
  return json.run;
}

export async function inferTrainedCheckpointApi(payload: {
  runId: string;
  query: string;
  candidates?: string[];
}): Promise<{
  pipeline: TrainingPipelineType;
  modelVersion: string;
  predictions: Array<{ label: string; score: number }>;
}> {
  const res = await fetch(`/api/training/runs/${encodeURIComponent(payload.runId)}/infer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: payload.query, candidates: payload.candidates }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    pipeline: TrainingPipelineType;
    modelVersion: string;
    predictions: Array<{ label: string; score: number }>;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Checkpoint inference failed (${res.status})`);
  return json;
}

export async function exportTrainingBundleApi(runId: string): Promise<{
  filename: string;
  bundle: Record<string, unknown>;
}> {
  const res = await fetch(`/api/training/runs/${encodeURIComponent(runId)}/export`);
  const json = (await res.json().catch(() => ({}))) as {
    filename: string;
    bundle: Record<string, unknown>;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Model export failed (${res.status})`);
  return json;
}

export async function deleteTrainingRunApi(runId: string): Promise<void> {
  const res = await fetch(`/api/training/runs/${encodeURIComponent(runId)}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Failed to delete experiment (${res.status})`);
}

// --- Section 6: Advanced RAG & Knowledge Engine APIs ---

export interface RagStudioStateResponse {
  knowledgeBases: RagKnowledgeBase[];
  documents: RagDocumentRecord[];
  queryLogs: RagQueryLogItem[];
}

function authHeaders(idToken: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

export async function fetchRagStateApi(idToken: string): Promise<RagStudioStateResponse> {
  const res = await fetch('/api/rag/state', {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const json = (await res.json().catch(() => ({}))) as RagStudioStateResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to load RAG workspace (${res.status})`);
  return json;
}

export async function createKnowledgeBaseApi(
  idToken: string,
  payload: {
    name: string;
    description?: string;
    embeddingModel: RagEmbeddingModelId;
    vectorBackend: RagVectorBackend;
    rerankerModel: RagRerankerModelId;
    defaultVisibility: RagVisibility;
  }
): Promise<RagKnowledgeBase> {
  const res = await fetch('/api/rag/kbs', {
    method: 'POST',
    headers: authHeaders(idToken),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    knowledgeBase: RagKnowledgeBase;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to create knowledge base (${res.status})`);
  return json.knowledgeBase;
}

export async function deleteKnowledgeBaseApi(idToken: string, kbId: number): Promise<void> {
  const res = await fetch(`/api/rag/kbs/${kbId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error || `Failed to delete knowledge base (${res.status})`);
  }
}

export async function uploadRagDocumentApi(
  idToken: string,
  payload: {
    kbId: number;
    title?: string;
    filename: string;
    fileFormat?: RagFileFormat;
    base64Data?: string;
    plainText?: string;
    category: string;
    department: string;
    tags: string[];
    visibility: RagVisibility;
    allowedEmails: string[];
    chunkSizeChars: number;
    overlapChars: number;
    chunkStrategy: RagChunkStrategy;
  }
): Promise<{ document: RagDocumentRecord; stages: RagPipelineStageMetric[] }> {
  const res = await fetch('/api/rag/documents/upload', {
    method: 'POST',
    headers: authHeaders(idToken),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    document: RagDocumentRecord;
    stages: RagPipelineStageMetric[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Document upload failed (${res.status})`);
  return json;
}

export async function updateRagDocumentPermissionsApi(
  idToken: string,
  docId: number,
  payload: { visibility: RagVisibility; allowedEmails: string[] }
): Promise<RagDocumentRecord> {
  const res = await fetch(`/api/rag/documents/${docId}/permissions`, {
    method: 'PATCH',
    headers: authHeaders(idToken),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    document: RagDocumentRecord;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to update permissions (${res.status})`);
  return json.document;
}

export async function deleteRagDocumentApi(idToken: string, docId: number): Promise<void> {
  const res = await fetch(`/api/rag/documents/${docId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error || `Failed to delete document (${res.status})`);
  }
}

export async function runRagQueryApi(
  idToken: string,
  payload: {
    query: string;
    filter?: RagMetadataFilter;
    searchMode: RagSearchMode;
    topK: number;
    rerankerEnabled: boolean;
    maxContextTokens: number;
    hybridAlpha: number;
  }
): Promise<RagPipelineRunResult> {
  const res = await fetch('/api/rag/query', {
    method: 'POST',
    headers: authHeaders(idToken),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    result: RagPipelineRunResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `RAG query failed (${res.status})`);
  return json.result;
}

export async function extractLocalRagFileApi(payload: {
  filename: string;
  fileFormat?: RagFileFormat;
  base64Data?: string;
  plainText?: string;
  embeddingModel?: string;
  chunkSizeChars?: number;
  overlapChars?: number;
  chunkStrategy?: RagChunkStrategy;
}): Promise<{
  format: RagFileFormat;
  cleanedContent: string;
  rawCharCount: number;
  cleanCharCount: number;
  contentHash: string;
  embeddingDim: number;
  embeddingProvider: string;
  chunks: Array<{
    chunkIndex: number;
    content: string;
    tokenCount: number;
    pageOrSection: string;
    embedding: number[];
  }>;
  stages: RagPipelineStageMetric[];
}> {
  const res = await fetch('/api/rag/extract-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    format: RagFileFormat;
    cleanedContent: string;
    rawCharCount: number;
    cleanCharCount: number;
    contentHash: string;
    embeddingDim: number;
    embeddingProvider: string;
    chunks: Array<{
      chunkIndex: number;
      content: string;
      tokenCount: number;
      pageOrSection: string;
      embedding: number[];
    }>;
    stages: RagPipelineStageMetric[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `File extraction failed (${res.status})`);
  return json;
}

export async function runLocalRagQueryApi(payload: {
  query: string;
  chunks: RagChunkRecord[];
  principal: { uid: string | null; email: string | null };
  filter?: RagMetadataFilter;
  searchMode: RagSearchMode;
  topK: number;
  rerankerEnabled: boolean;
  rerankerModel: string;
  embeddingModel: string;
  vectorBackend: string;
  maxContextTokens: number;
  hybridAlpha: number;
}): Promise<RagPipelineRunResult> {
  const res = await fetch('/api/rag/query-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    result: RagPipelineRunResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `RAG query failed (${res.status})`);
  return json.result;
}

// --- Section 7: AI Agent System Orchestration APIs ---

function makeOptionalAuthHeaders(token?: string | null): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function fetchAgentSystemStateApi(token?: string | null): Promise<AgentSystemState> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch('/api/agents/state', { headers });
  const json = (await res.json().catch(() => ({}))) as AgentSystemState & { error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to load agent state (${res.status})`);
  return json;
}

export async function startAgentRunApi(
  payload: {
    goal: string;
    mode: AgentExecutionMode;
    approvalPolicy?: Partial<AgentApprovalGatePolicy>;
    datasetText?: string;
    codeSnippet?: string;
    codeLanguage?: 'python' | 'javascript' | 'sql';
    targetFileToDelete?: string;
    simulateTransientFailure?: boolean;
    modelName?: string;
  },
  token?: string | null
): Promise<AgentRunRecord> {
  const res = await fetch('/api/agents/runs', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { run: AgentRunRecord; error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to start agent run (${res.status})`);
  return json.run;
}

export async function decideAgentApprovalApi(
  runId: string,
  payload: { stepId: string; decision: 'approved' | 'rejected'; note?: string },
  token?: string | null
): Promise<AgentRunRecord> {
  const res = await fetch(`/api/agents/runs/${encodeURIComponent(runId)}/approve`, {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { run: AgentRunRecord; error?: string };
  if (!res.ok) throw new Error(json.error || `Approval action failed (${res.status})`);
  return json.run;
}

export async function recoverAgentStepApi(
  runId: string,
  payload: { stepId: string; action: 'retry' | 'skip' },
  token?: string | null
): Promise<AgentRunRecord> {
  const res = await fetch(`/api/agents/runs/${encodeURIComponent(runId)}/recover`, {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as { run: AgentRunRecord; error?: string };
  if (!res.ok) throw new Error(json.error || `Recovery action failed (${res.status})`);
  return json.run;
}

export async function cancelAgentRunApi(
  runId: string,
  token?: string | null
): Promise<AgentRunRecord> {
  const res = await fetch(`/api/agents/runs/${encodeURIComponent(runId)}/cancel`, {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
  });
  const json = (await res.json().catch(() => ({}))) as { run: AgentRunRecord; error?: string };
  if (!res.ok) throw new Error(json.error || `Cancel failed (${res.status})`);
  return json.run;
}

export async function readAgentFileApi(
  name: string
): Promise<{ name: string; content: string; sizeBytes: number }> {
  const res = await fetch(`/api/agents/files/${encodeURIComponent(name)}`);
  const json = (await res.json().catch(() => ({}))) as {
    file: { name: string; content: string; sizeBytes: number };
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to read file (${res.status})`);
  return json.file;
}

export async function writeAgentFileApi(
  name: string,
  content: string
): Promise<AgentWorkspaceFile> {
  const res = await fetch('/api/agents/files', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, content }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    file: AgentWorkspaceFile;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to save file (${res.status})`);
  return json.file;
}

export async function deleteAgentFileApi(name: string): Promise<void> {
  const res = await fetch(`/api/agents/files/${encodeURIComponent(name)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const json = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(json.error || `Failed to delete file (${res.status})`);
  }
}

export async function createAgentMemoryApi(
  payload: {
    kind: AgentMemoryKind;
    scope: string;
    agentRole: AgentRoleId;
    key: string;
    content: string;
    tags: string[];
  },
  token?: string | null
): Promise<AgentMemoryItem> {
  const res = await fetch('/api/agents/memories', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    memory: AgentMemoryItem;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to save memory (${res.status})`);
  return json.memory;
}

export async function deleteAgentMemoryApi(
  id: string,
  token?: string | null
): Promise<void> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/agents/memories/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`Failed to delete memory (${res.status})`);
}

export async function createAgentScheduleApi(
  payload: {
    name: string;
    goal: string;
    mode: AgentExecutionMode;
    cadence: AgentScheduleCadence;
    requireApproval: boolean;
  },
  token?: string | null
): Promise<AgentScheduleItem> {
  const res = await fetch('/api/agents/schedules', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    schedule: AgentScheduleItem;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to create schedule (${res.status})`);
  return json.schedule;
}

export async function toggleAgentScheduleApi(
  id: string,
  enabled: boolean,
  token?: string | null
): Promise<AgentScheduleItem> {
  const res = await fetch(`/api/agents/schedules/${encodeURIComponent(id)}/toggle`, {
    method: 'PATCH',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify({ enabled }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    schedule: AgentScheduleItem;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to toggle schedule (${res.status})`);
  return json.schedule;
}

export async function triggerAgentScheduleApi(
  id: string,
  token?: string | null
): Promise<{ schedule: AgentScheduleItem; run: AgentRunRecord }> {
  const res = await fetch(`/api/agents/schedules/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
  });
  const json = (await res.json().catch(() => ({}))) as {
    schedule: AgentScheduleItem;
    run: AgentRunRecord;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to run schedule (${res.status})`);
  return json;
}

export async function deleteAgentScheduleApi(
  id: string,
  token?: string | null
): Promise<void> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/agents/schedules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`Failed to delete schedule (${res.status})`);
}

/* ============================================================================
 * SECTION 8, 9 & 10 CLIENT API HELPERS
 * ============================================================================ */

export async function fetchPerformanceState(): Promise<PerformanceDashboardState> {
  const res = await fetch('/api/performance/state');
  const json = (await res.json().catch(() => ({}))) as PerformanceDashboardState & {
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to load performance state (${res.status})`);
  return json;
}

export async function updateOptimizationProfileApi(
  patch: Partial<OptimizationProfile>,
  token?: string | null
): Promise<PerformanceDashboardState> {
  const res = await fetch('/api/performance/optimization', {
    method: 'PUT',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(patch),
  });
  const json = (await res.json().catch(() => ({}))) as PerformanceDashboardState & {
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to update optimization (${res.status})`);
  return json;
}

export async function autoOptimizeHardwareApi(
  token?: string | null
): Promise<PerformanceDashboardState> {
  const res = await fetch('/api/performance/auto-optimize', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
  });
  const json = (await res.json().catch(() => ({}))) as PerformanceDashboardState & {
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Auto-optimize failed (${res.status})`);
  return json;
}

export async function runPerformanceBenchmarkApi(
  prompt?: string,
  token?: string | null
): Promise<{ sample: PerformanceMetricSample; state: PerformanceDashboardState }> {
  const res = await fetch('/api/performance/benchmark', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify({ prompt }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    sample: PerformanceMetricSample;
    state: PerformanceDashboardState;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Benchmark failed (${res.status})`);
  return json;
}

export async function clearPerformanceMetricsApi(): Promise<void> {
  await fetch('/api/performance/metrics', { method: 'DELETE' });
}

export async function fetchManagedDatasetsApi(): Promise<ManagedDatasetRecord[]> {
  const res = await fetch('/api/datasets');
  const json = (await res.json().catch(() => ({}))) as {
    datasets?: ManagedDatasetRecord[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to load datasets (${res.status})`);
  return json.datasets ?? [];
}

export async function createManagedDatasetApi(
  payload: {
    name: string;
    description: string;
    format: 'jsonl' | 'csv' | 'txt';
    pipelineType: TrainingPipelineType;
    rawContent: string;
  },
  token?: string | null
): Promise<{ dataset: ManagedDatasetRecord; errors: string[] }> {
  const res = await fetch('/api/datasets', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    dataset: ManagedDatasetRecord;
    errors: string[];
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to create dataset (${res.status})`);
  return json;
}

export async function deleteManagedDatasetApi(
  id: string,
  token?: string | null
): Promise<void> {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api/datasets/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`Failed to delete dataset (${res.status})`);
}

export async function runDeepResearchApi(
  query: string,
  depth: 'quick' | 'standard' | 'comprehensive',
  token?: string | null
): Promise<DeepResearchReport> {
  const res = await fetch('/api/research/deep', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify({ query, depth }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    report: DeepResearchReport;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Deep research failed (${res.status})`);
  return json.report;
}

export async function analyzeDocumentIntelligenceApi(
  payload: {
    filename: string;
    mimeType?: string;
    rawText?: string;
    base64Data?: string;
    question?: string;
  },
  token?: string | null
): Promise<DocumentIntelligenceResult> {
  const res = await fetch('/api/documents/analyze', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    result: DocumentIntelligenceResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Document analysis failed (${res.status})`);
  return json.result;
}

export async function fetchEngineSettingsApi(): Promise<RuntimeEngineSettings> {
  const res = await fetch('/api/settings/engines');
  const json = (await res.json().catch(() => ({}))) as {
    settings: RuntimeEngineSettings;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to load settings (${res.status})`);
  return json.settings;
}

export async function updateEngineSettingsApi(
  patch: Partial<RuntimeEngineSettings>,
  token?: string | null
): Promise<RuntimeEngineSettings> {
  const res = await fetch('/api/settings/engines', {
    method: 'PUT',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(patch),
  });
  const json = (await res.json().catch(() => ({}))) as {
    settings: RuntimeEngineSettings;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to save settings (${res.status})`);
  return json.settings;
}

export async function fetchBackendArchitectureApi(): Promise<BackendArchitectureSummary> {
  const res = await fetch('/api/backend/architecture');
  const json = (await res.json().catch(() => ({}))) as {
    architecture: BackendArchitectureSummary;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to inspect backend (${res.status})`);
  return json.architecture;
}

export interface LocalAuthSessionResponse {
  token: string;
  user: {
    uid: string;
    email: string;
    displayName: string;
    role: 'admin' | 'developer' | 'member';
  };
}

export async function registerLocalAuthApi(payload: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<LocalAuthSessionResponse> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as LocalAuthSessionResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Registration failed (${res.status})`);
  return json;
}

export async function loginLocalAuthApi(payload: {
  email: string;
  password: string;
}): Promise<LocalAuthSessionResponse> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as LocalAuthSessionResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Login failed (${res.status})`);
  return json;
}

export async function fetchHardwareInspectionApi(): Promise<{
  specs: MachineHardwareSpecsView;
  architecture: HardwareArchitecturePlanView;
}> {
  const res = await fetch('/api/ops/hardware');
  const json = (await res.json().catch(() => ({}))) as {
    specs: MachineHardwareSpecsView;
    architecture: HardwareArchitecturePlanView;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Hardware probe failed (${res.status})`);
  return json;
}

export async function fetchDatabaseInspectionApi(): Promise<DatabaseInspectionView> {
  const res = await fetch('/api/ops/database');
  const json = (await res.json().catch(() => ({}))) as {
    database: DatabaseInspectionView;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Database inspection failed (${res.status})`);
  return json.database;
}

export async function fetchSecurityOverviewApi(
  token?: string | null
): Promise<SecurityOverviewResponse> {
  const res = await fetch('/api/ops/security', {
    headers: makeOptionalAuthHeaders(token),
  });
  const json = (await res.json().catch(() => ({}))) as SecurityOverviewResponse & { error?: string };
  if (!res.ok) throw new Error(json.error || `Failed to load security status (${res.status})`);
  return json;
}

export async function testPromptInjectionGuardApi(
  prompt: string,
  token?: string | null
): Promise<PromptInjectionTestResult> {
  const res = await fetch('/api/ops/security/test-injection', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify({ prompt }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    result: PromptInjectionTestResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Scan failed (${res.status})`);
  return json.result;
}

export async function testUploadGuardApi(
  payload: {
    filename: string;
    mimeType: string;
    sizeBytes: number;
    category: 'document' | 'image' | 'video' | 'audio' | 'dataset';
    base64Header?: string;
  },
  token?: string | null
): Promise<UploadGuardTestResult> {
  const res = await fetch('/api/ops/security/test-upload', {
    method: 'POST',
    headers: makeOptionalAuthHeaders(token),
    body: JSON.stringify(payload),
  });
  const json = (await res.json().catch(() => ({}))) as {
    result: UploadGuardTestResult;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Upload test failed (${res.status})`);
  return json.result;
}

export async function fetchDeploymentReadinessApi(): Promise<DeploymentReadinessView> {
  const res = await fetch('/api/ops/deployment');
  const json = (await res.json().catch(() => ({}))) as {
    deployment: DeploymentReadinessView;
    error?: string;
  };
  if (!res.ok) throw new Error(json.error || `Failed to inspect deployment (${res.status})`);
  return json.deployment;
}






