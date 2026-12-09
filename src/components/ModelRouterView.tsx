import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Route,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type {
  HardwareProfile,
  RouteAttemptRecord,
  RouterDecision,
  RouterMetricRecord,
  RouterPolicy,
  RouterTaskType,
} from '../types/bharat';
import {
  ALL_ROUTER_TASKS,
  DEFAULT_ROUTER_POLICY,
  ROUTER_TASK_META,
} from '../utils/modelRouter';
import {
  clearRouterMetricsApi,
  executeRouterRequest,
  fetchRouterState,
  inspectRouterDecision,
  saveRouterPolicy,
  type RouterStateResponse,
} from '../services/api';

interface ModelRouterViewProps {
  onPolicySynced?: (policy: RouterPolicy) => void;
}

type SimulatedAttachmentKind = 'none' | 'image' | 'video' | 'audio' | 'document';
type HardwareSimPreset = 'host' | 'gpu16' | 'gpu48';

interface RouterPresetScenario {
  id: string;
  label: string;
  taskType: RouterTaskType;
  prompt: string;
  attachment: SimulatedAttachmentKind;
  ragEnabled?: boolean;
}

const ROUTER_SCENARIOS: RouterPresetScenario[] = [
  {
    id: 'sc-text',
    label: 'Text Question',
    taskType: 'text_general',
    prompt: 'Explain the seasonal drivers of the Indian southwest monsoon clearly.',
    attachment: 'none',
  },
  {
    id: 'sc-math',
    label: 'Complex Math',
    taskType: 'math_reasoning',
    prompt: 'Solve 2x^2 - 7x + 3 = 0 and verify the discriminant, roots, and vertex.',
    attachment: 'none',
  },
  {
    id: 'sc-code',
    label: 'Programming',
    taskType: 'coding',
    prompt: 'Implement a thread-safe LRU cache in Python with O(1) get and put.',
    attachment: 'none',
  },
  {
    id: 'sc-vision',
    label: 'Image Upload',
    taskType: 'vision',
    prompt: 'Identify the structural components and read all text labels in this uploaded schematic.',
    attachment: 'image',
  },
  {
    id: 'sc-img-gen',
    label: 'Image Creation',
    taskType: 'image_generation',
    prompt: 'Create a photorealistic architectural image of a sunlit stone courtyard in Jaipur.',
    attachment: 'none',
  },
  {
    id: 'sc-vid-und',
    label: 'Video Upload',
    taskType: 'video_understanding',
    prompt: 'Detect scene boundaries and summarize key actions in this uploaded video clip.',
    attachment: 'video',
  },
  {
    id: 'sc-vid-gen',
    label: 'Video Creation',
    taskType: 'video_generation',
    prompt: 'Generate a smooth 5-second cinematic video of monsoon clouds moving over Western Ghats.',
    attachment: 'none',
  },
  {
    id: 'sc-audio',
    label: 'Audio Upload',
    taskType: 'audio_stt',
    prompt: 'Transcribe this recorded voice note and detect the spoken language.',
    attachment: 'audio',
  },
  {
    id: 'sc-doc-rag',
    label: 'Document Question',
    taskType: 'document_rag',
    prompt: 'Based on my Knowledge Vault architecture document, summarize how Bharat AI avoids paid APIs.',
    attachment: 'document',
    ragEnabled: true,
  },
];

function buildAttachmentDescriptor(kind: SimulatedAttachmentKind) {
  if (kind === 'image') return [{ kind: 'image', mimeType: 'image/png', name: 'uploaded_frame.png' }];
  if (kind === 'video') return [{ kind: 'video', mimeType: 'video/mp4', name: 'uploaded_clip.mp4' }];
  if (kind === 'audio') return [{ kind: 'audio', mimeType: 'audio/wav', name: 'voice_recording.wav' }];
  if (kind === 'document') return [{ kind: 'document', mimeType: 'application/pdf', name: 'specification.pdf' }];
  return [];
}

function buildSimulatedHardware(preset: HardwareSimPreset): HardwareProfile | undefined {
  if (preset === 'gpu16') {
    return {
      cpuModel: 'What-If Workstation (16-Core)',
      cpuCores: 16,
      totalRamGb: 32,
      freeRamGb: 24,
      hasGpu: true,
      gpuName: 'RTX 4080 16GB (Simulated)',
      vramTotalGb: 16,
      vramFreeGb: 14.5,
      platform: 'linux x64',
      isSimulated: true,
    };
  }
  if (preset === 'gpu48') {
    return {
      cpuModel: 'What-If Inference Node (32-Core)',
      cpuCores: 32,
      totalRamGb: 128,
      freeRamGb: 96,
      hasGpu: true,
      gpuName: 'L40S / A6000 48GB (Simulated)',
      vramTotalGb: 48,
      vramFreeGb: 44,
      platform: 'linux x64',
      isSimulated: true,
    };
  }
  return undefined;
}

function formatTimeShort(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '-';
  }
}

export function ModelRouterView({ onPolicySynced }: ModelRouterViewProps) {
  const [state, setState] = useState<RouterStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Policy state
  const [policy, setPolicy] = useState<RouterPolicy>(DEFAULT_ROUTER_POLICY);
  const [savingPolicy, setSavingPolicy] = useState(false);

  // Interactive bench state
  const [prompt, setPrompt] = useState(ROUTER_SCENARIOS[1].prompt);
  const [attachmentKind, setAttachmentKind] = useState<SimulatedAttachmentKind>('none');
  const [ragEnabled, setRagEnabled] = useState(false);
  const [hardwarePreset, setHardwarePreset] = useState<HardwareSimPreset>('host');

  const [inspecting, setInspecting] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [decision, setDecision] = useState<RouterDecision | null>(null);
  const [executionOutput, setExecutionOutput] = useState<{
    ok: boolean;
    outputText: string;
    attempts: RouteAttemptRecord[];
    retries: number;
    latencyMs: number;
    workflowJson?: Record<string, unknown>;
    error?: string;
  } | null>(null);

  // Capability matrix task filter
  const [matrixTaskFilter, setMatrixTaskFilter] = useState<'all' | RouterTaskType>('all');

  const loadState = useCallback(
    async (forceRefresh = false) => {
      if (forceRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const data = await fetchRouterState(forceRefresh);
        setState(data);
        setPolicy(data.policy);
        onPolicySynced?.(data.policy);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load router state.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onPolicySynced]
  );

  useEffect(() => {
    void loadState(false);
  }, [loadState]);

  const runInspect = useCallback(
    async (overrides?: {
      prompt?: string;
      attachment?: SimulatedAttachmentKind;
      rag?: boolean;
      policy?: RouterPolicy;
      hwPreset?: HardwareSimPreset;
    }) => {
      setInspecting(true);
      setError(null);
      try {
        const p = overrides?.prompt ?? prompt;
        const att = overrides?.attachment ?? attachmentKind;
        const rag = overrides?.rag ?? ragEnabled;
        const pol = overrides?.policy ?? policy;
        const hw = buildSimulatedHardware(overrides?.hwPreset ?? hardwarePreset);

        const res = await inspectRouterDecision({
          prompt: p,
          attachments: buildAttachmentDescriptor(att),
          knowledgeRagEnabled: rag,
          policyOverride: pol,
          hardwareOverride: hw,
        });
        setDecision(res.decision);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Route inspection failed.');
      } finally {
        setInspecting(false);
      }
    },
    [prompt, attachmentKind, ragEnabled, policy, hardwarePreset]
  );

  // Run initial inspection once state finishes loading
  useEffect(() => {
    if (state && !decision) {
      void runInspect();
    }
  }, [state, decision, runInspect]);

  const handleUpdatePolicy = async (patch: Partial<RouterPolicy>) => {
    const optimistic: RouterPolicy = { ...policy, ...patch };
    if (optimistic.mode === 'manual' && !optimistic.manualModelId) {
      optimistic.manualModelId =
        state?.installedModels[0]?.name || state?.capabilityRegistry[0]?.id || 'qwen2.5-coder:7b';
    }
    setPolicy(optimistic);
    setSavingPolicy(true);
    try {
      const saved = await saveRouterPolicy(optimistic);
      setPolicy(saved);
      onPolicySynced?.(saved);
      await runInspect({ policy: saved });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update router policy.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleSelectScenario = (sc: RouterPresetScenario) => {
    setPrompt(sc.prompt);
    setAttachmentKind(sc.attachment);
    setRagEnabled(Boolean(sc.ragEnabled));
    setExecutionOutput(null);
    void runInspect({
      prompt: sc.prompt,
      attachment: sc.attachment,
      rag: Boolean(sc.ragEnabled),
    });
  };

  const handleExecuteRoute = async () => {
    setExecuting(true);
    setError(null);
    try {
      const res = await executeRouterRequest({
        prompt,
        attachments: buildAttachmentDescriptor(attachmentKind),
        knowledgeRagEnabled: ragEnabled,
        policyOverride: policy,
        hardwareOverride: buildSimulatedHardware(hardwarePreset),
      });
      setDecision(res.decision);
      setExecutionOutput({
        ok: res.ok,
        outputText: res.outputText,
        attempts: res.attempts,
        retries: res.retries,
        latencyMs: res.latencyMs,
        workflowJson: res.workflowJson,
        error: res.error,
      });
      const updated = await fetchRouterState(false);
      setState(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Routed execution failed.');
    } finally {
      setExecuting(false);
    }
  };

  const handleClearMetrics = async () => {
    try {
      await clearRouterMetricsApi();
      const updated = await fetchRouterState(false);
      setState(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear metrics.');
    }
  };

  const handleDownloadWorkflow = () => {
    if (!executionOutput?.workflowJson) return;
    const blob = new Blob([JSON.stringify(executionOutput.workflowJson, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharat-routed-workflow-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const allSelectableModels = useMemo(() => {
    if (!state) return [];
    const seen = new Set<string>();
    const list: Array<{ id: string; label: string }> = [];
    for (const m of state.installedModels) {
      seen.add(m.name.toLowerCase());
      list.push({ id: m.name, label: `${m.name} (Installed · ${m.provider})` });
    }
    for (const c of state.capabilityRegistry) {
      if (!seen.has(c.id.toLowerCase())) {
        list.push({ id: c.id, label: `${c.name} (${c.id})` });
      }
    }
    return list;
  }, [state]);

  const filteredCapabilities = useMemo(() => {
    if (!state) return [];
    if (matrixTaskFilter === 'all') return state.capabilityRegistry;
    return state.capabilityRegistry.filter((c) => c.supportedTasks.includes(matrixTaskFilter));
  }, [state, matrixTaskFilter]);

  if (loading && !state) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
        <div className="flex items-center gap-2 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
          <Loader2 className="h-4 w-4 animate-spin text-[#2D4FE0] dark:text-[#7B97FF]" />
          <span>Probing host hardware, open-weight capabilities, and engine availability...</span>
        </div>
      </div>
    );
  }

  const hw = state?.hardware;
  const metricsSummary = state?.metrics.summary;
  const metricRecords: RouterMetricRecord[] = state?.metrics.records ?? [];
  const onlineEngines = state?.engines.filter((e) => e.online).length ?? 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]"
            style={{ textWrap: 'balance' }}
          >
            Intelligent Model Router
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Automatically classifies text, math, coding, vision, image/video generation, video analysis, audio STT, and document RAG tasks—checking live availability, hardware fit, and verified capabilities before routing.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadState(true)}
          disabled={refreshing}
          className="inline-flex h-9 items-center gap-2 self-start rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3.5 text-xs font-medium text-[#141413] transition-colors hover:border-[#2D4FE0] hover:text-[#2D4FE0] disabled:opacity-50 dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] dark:hover:border-[#5B7CFA] whitespace-nowrap shrink-0 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Probing...' : 'Probe Hardware & Engines'}</span>
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Host Hardware & Availability Overview Strip */}
      {hw && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Host Compute</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {hw.cpuCores} CPU Cores
            </div>
            <div className="mt-0.5 truncate text-xs text-[#73716B] dark:text-[#7D8595]">
              {hw.platform} · {hw.cpuModel}
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Host Memory (RAM)</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {hw.freeRamGb} / {hw.totalRamGb} GB
            </div>
            <div className="mt-0.5 text-xs text-[#73716B] dark:text-[#7D8595]">
              Available for CPU offload
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">GPU Acceleration</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {hw.hasGpu ? `${hw.vramTotalGb} GB VRAM` : 'CPU Only'}
            </div>
            <div className="mt-0.5 truncate text-xs text-[#73716B] dark:text-[#7D8595]">
              {hw.hasGpu ? hw.gpuName : 'No NVIDIA GPU detected'}
            </div>
          </div>

          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Live Local Engines</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {onlineEngines} / {state?.engines.length ?? 0} Online
            </div>
            <div className="mt-0.5 text-xs text-[#73716B] dark:text-[#7D8595]">
              {state?.installedModels.length ?? 0} pulled LLM/VLM tags
            </div>
          </div>
        </div>
      )}

      {/* Routing Mode & Global Policy Controls */}
      <section
        aria-label="Router policy configuration"
        className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              <SlidersHorizontal className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <span>Routing Policy</span>
            </div>

            <div
              role="tablist"
              aria-label="Routing mode"
              className="inline-flex rounded-lg bg-[#F3F1EC] p-1 dark:bg-[#1B1F28]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={policy.mode === 'auto'}
                onClick={() => void handleUpdatePolicy({ mode: 'auto', manualModelId: null })}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  policy.mode === 'auto'
                    ? 'bg-[#FFFFFF] text-[#141413] shadow-2xs dark:bg-[#262C39] dark:text-[#F4F5F7]'
                    : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0]'
                }`}
              >
                Auto Router
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={policy.mode === 'manual'}
                onClick={() =>
                  void handleUpdatePolicy({
                    mode: 'manual',
                    manualModelId: policy.manualModelId || 'qwen2.5-coder:7b',
                  })
                }
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  policy.mode === 'manual'
                    ? 'bg-[#FFFFFF] text-[#141413] shadow-2xs dark:bg-[#262C39] dark:text-[#F4F5F7]'
                    : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0]'
                }`}
              >
                Manual Selection
              </button>
            </div>

            {policy.mode === 'manual' && (
              <div className="flex items-center gap-2">
                <label htmlFor="manual-router-model" className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                  Pinned Model:
                </label>
                <select
                  id="manual-router-model"
                  value={policy.manualModelId || ''}
                  onChange={(e) => void handleUpdatePolicy({ manualModelId: e.target.value })}
                  className="h-8 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 text-xs font-medium text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  {allSelectableModels.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
            <label className="flex items-center gap-2">
              <span>Max Retries</span>
              <select
                aria-label="Maximum automatic retries"
                value={policy.maxRetries}
                onChange={(e) => void handleUpdatePolicy({ maxRetries: Number(e.target.value) })}
                className="h-8 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2 font-mono text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value={0}>0</option>
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.enforceCapabilityCheck}
                onChange={(e) =>
                  void handleUpdatePolicy({ enforceCapabilityCheck: e.target.checked })
                }
                className="rounded border-[#CCC8BC]"
              />
              <span>Strict Capability Guard</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={policy.enforceHardwareCheck}
                onChange={(e) =>
                  void handleUpdatePolicy({ enforceHardwareCheck: e.target.checked })
                }
                className="rounded border-[#CCC8BC]"
              />
              <span>Hardware Fit Guard</span>
            </label>

            {savingPolicy && (
              <span className="font-mono text-[11px] text-[#2D4FE0] dark:text-[#7B97FF]">
                Saving...
              </span>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Task Router & Live Dispatch Bench */}
      <section
        aria-label="Interactive model router bench"
        className="grid gap-5 lg:grid-cols-12"
      >
        {/* Left: Task Input & 9 Modality Scenarios */}
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E] lg:col-span-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Route Inspector & Live Dispatcher
            </h2>
            <p className="mt-0.5 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
              Test automatic task detection across all 9 modalities or run requests directly through the router.
            </p>
          </div>

          {/* 9 One-Click Task Scenarios */}
          <div>
            <div className="mb-2 text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
              Quick Modality Scenarios
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ROUTER_SCENARIOS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => handleSelectScenario(sc)}
                  className="rounded-lg border border-[#E2DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#3A3936] transition-colors hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#D5DAE5] dark:hover:border-[#5B7CFA] whitespace-nowrap"
                >
                  {sc.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="router-test-prompt"
              className="block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]"
            >
              User Request Prompt
            </label>
            <textarea
              id="router-test-prompt"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter any text, math, programming, image/video creation, or document question..."
              className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="router-attachment-kind"
                className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]"
              >
                Uploaded Modality
              </label>
              <select
                id="router-attachment-kind"
                value={attachmentKind}
                onChange={(e) => setAttachmentKind(e.target.value as SimulatedAttachmentKind)}
                className="h-9 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value="none">Text Prompt Only</option>
                <option value="image">Image Upload (PNG/JPG)</option>
                <option value="video">Video Upload (MP4)</option>
                <option value="audio">Audio Upload (WAV/MP3)</option>
                <option value="document">Document Upload (PDF)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="router-hardware-preset"
                className="mb-1 block text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]"
              >
                Hardware Profile Check
              </label>
              <select
                id="router-hardware-preset"
                value={hardwarePreset}
                onChange={(e) => {
                  const next = e.target.value as HardwareSimPreset;
                  setHardwarePreset(next);
                  void runInspect({ hwPreset: next });
                }}
                className="h-9 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value="host">Real Host Hardware</option>
                <option value="gpu16">What-If: 16 GB GPU</option>
                <option value="gpu48">What-If: 48 GB Multi-GPU</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-[#4B4A46] dark:text-[#B1B7C4] cursor-pointer">
            <input
              type="checkbox"
              checked={ragEnabled}
              onChange={(e) => setRagEnabled(e.target.checked)}
              className="rounded border-[#CCC8BC]"
            />
            <span>Knowledge Vault RAG Context Active</span>
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleExecuteRoute()}
              disabled={executing || inspecting}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 text-xs font-medium text-white transition-colors hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] dark:hover:bg-[#718EFF] whitespace-nowrap"
            >
              {executing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{executing ? 'Routing & Executing...' : 'Route & Execute'}</span>
            </button>

            <button
              type="button"
              onClick={() => void runInspect()}
              disabled={inspecting || executing}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3.5 text-xs font-medium text-[#141413] transition-colors hover:border-[#2D4FE0] hover:text-[#2D4FE0] disabled:opacity-50 dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] whitespace-nowrap"
            >
              <Route className="h-3.5 w-3.5" />
              <span>{inspecting ? 'Inspecting...' : 'Inspect Decision'}</span>
            </button>
          </div>
        </div>

        {/* Right: Multi-Stage Routing Decision & Collected Output */}
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E] lg:col-span-7">
          <div className="flex items-center justify-between gap-2 border-b border-[#ECE9E0] pb-3 dark:border-[#232730]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Routing Decision Pipeline
              </h2>
              <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                {decision
                  ? `${decision.mode === 'manual' ? 'Manual Override' : 'Automatic Routing'} · ${
                      decision.hardware.isSimulated ? 'What-If Hardware Profile' : 'Real Host Hardware'
                    }`
                  : 'Waiting for inspection...'}
              </p>
            </div>
            {decision && (
              <span className="font-mono text-xs tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                {Math.round(decision.detection.confidence * 100)}% task confidence
              </span>
            )}
          </div>

          {decision && (
            <div className="space-y-4 text-xs">
              {/* Stage 1: Task Detection */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 dark:border-[#232730] dark:bg-[#101319]">
                  <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                    01. Detected Task Type
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    {decision.detection.label}
                  </div>
                  <div className="mt-0.5 text-[#5F5D57] dark:text-[#98A0B0]">
                    Target Pipeline: {decision.detection.pipelineLabel}
                  </div>
                  <div className="mt-1 text-[11px] text-[#7A7871] dark:text-[#7D8595]">
                    Signals: {decision.detection.signals.join(' · ')}
                  </div>
                </div>

                {/* Stage 2: Selected Model / Rejection */}
                <div className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 dark:border-[#232730] dark:bg-[#101319]">
                  <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                    02. Selected Model & Capability Check
                  </div>
                  {decision.selectedModel ? (
                    <>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                        {decision.selectedModel.capabilityCheck.supported ? (
                          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        )}
                        <span className="truncate">{decision.selectedModel.modelName}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-[#2D4FE0] dark:text-[#7B97FF]">
                        {decision.selectedModel.modelId} · engine: {decision.selectedModel.engine}
                      </div>
                      <div className="mt-1 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                        {decision.selectedModel.capabilityCheck.reason}
                      </div>
                    </>
                  ) : (
                    <div className="mt-1 space-y-1">
                      <div className="flex items-center gap-1.5 text-sm font-semibold text-red-700 dark:text-red-400">
                        <ShieldAlert className="h-4 w-4 shrink-0" />
                        <span>Capability Mismatch — Blocked</span>
                      </div>
                      <p className="text-[11px] text-red-700 dark:text-red-300">
                        {decision.manualOverrideRejectedReason}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Stage 3: Availability & Hardware Fit */}
              {decision.selectedModel && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 dark:border-[#232730] dark:bg-[#101319]">
                    <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                      03. Engine Availability
                    </div>
                    <div
                      className={`mt-1 text-xs font-semibold ${
                        decision.selectedModel.available
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {decision.selectedModel.available ? 'Online & Ready' : 'Not Currently Online'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                      {decision.selectedModel.availabilityReason}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 dark:border-[#232730] dark:bg-[#101319]">
                    <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                      04. Hardware Requirements Check
                    </div>
                    <div
                      className={`mt-1 text-xs font-semibold capitalize ${
                        decision.selectedModel.hardwareFit.status === 'fit'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : decision.selectedModel.hardwareFit.status === 'constrained'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {decision.selectedModel.hardwareFit.status} · Min{' '}
                      {decision.selectedModel.hardwareFit.requiredVramGb} GB VRAM /{' '}
                      {decision.selectedModel.hardwareFit.requiredRamGb} GB RAM
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                      {decision.selectedModel.hardwareFit.reason}
                    </div>
                  </div>
                </div>
              )}

              {/* Stage 4: Fallback & Failover Chain */}
              {decision.fallbackChain.length > 0 && (
                <div className="border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                  <div className="mb-1.5 text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                    05. Compatible Fallback Chain (Retry / Failover Order)
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                    {decision.fallbackChain.map((fb, idx) => (
                      <span key={fb.modelId} className="font-mono text-[11px]">
                        #{idx + 1} {fb.modelId} ({fb.hardwareFit.status},{' '}
                        {fb.available ? 'online' : 'offline'})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Stage 5: Collected Execution Output */}
              {executionOutput && (
                <div className="space-y-2 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      {executionOutput.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400" />
                      )}
                      <span>Collected Router Output</span>
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                      Latency: {executionOutput.latencyMs} ms · Attempts: {executionOutput.attempts.length} · Retries:{' '}
                      {executionOutput.retries}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 text-xs leading-relaxed text-[#1B1B18] whitespace-pre-wrap dark:border-[#242936] dark:bg-[#0D0F12] dark:text-[#EAECEF]">
                    {executionOutput.outputText}
                  </div>

                  {executionOutput.workflowJson && (
                    <div className="flex items-center justify-between rounded-lg border border-[#E6E3DA] bg-[#F7F5EE] px-3 py-2 dark:border-[#242936] dark:bg-[#14171F]">
                      <span className="text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                        Generated Self-Hosted ComfyUI Workflow JSON (
                        {Object.keys(executionOutput.workflowJson).length} nodes)
                      </span>
                      <button
                        type="button"
                        onClick={handleDownloadWorkflow}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download Workflow JSON</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Honest Model Capability Matrix */}
      <section aria-label="Verified model capability matrix" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Verified Model Capability & Hardware Matrix
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
              Strict honesty rule: each model lists only tasks it natively supports; incompatible manual routes are rejected.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="capability-task-filter" className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
              Filter by Task:
            </label>
            <select
              id="capability-task-filter"
              value={matrixTaskFilter}
              onChange={(e) => setMatrixTaskFilter(e.target.value as 'all' | RouterTaskType)}
              className="h-8 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
            >
              <option value="all">All 9 Task Modalities</option>
              {ALL_ROUTER_TASKS.map((t) => (
                <option key={t} value={t}>
                  {ROUTER_TASK_META[t].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-[#ECE9E0] bg-[#F7F5EE] text-[11px] font-medium text-[#5F5D57] dark:border-[#232730] dark:bg-[#1A1E28] dark:text-[#98A0B0]">
              <tr>
                <th className="px-4 py-2.5">Model &amp; Engine</th>
                <th className="px-4 py-2.5">Hardware Min</th>
                <th className="px-4 py-2.5">Verified Supported Tasks</th>
                <th className="px-4 py-2.5">Host Fit</th>
                <th className="px-4 py-2.5 text-right">Manual Pin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
              {filteredCapabilities.map((spec) => {
                const evalRow = decision?.evaluatedCandidates.find(
                  (c) => c.modelId.toLowerCase() === spec.id.toLowerCase()
                );
                const isPinned =
                  policy.mode === 'manual' &&
                  policy.manualModelId?.toLowerCase() === spec.id.toLowerCase();

                return (
                  <tr key={spec.id} className="hover:bg-[#FAF9F6] dark:hover:bg-[#1A1E28]/60">
                    <td className="px-4 py-2.5 align-top">
                      <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {spec.name}
                      </div>
                      <div className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                        {spec.id} · {spec.engine} · {spec.parameters}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 align-top font-mono tabular-nums text-[#5F5D57] dark:text-[#98A0B0] whitespace-nowrap">
                      {spec.minVramGb} GB VRAM / {spec.minRamGb} GB RAM
                      <div className="text-[10px] text-[#7A7871] dark:text-[#7D8595]">
                        {spec.requiresGpu ? 'GPU Required' : 'GPU or CPU RAM'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 align-top text-[#4B4A46] dark:text-[#B1B7C4]">
                      {spec.supportedTasks.map((t) => ROUTER_TASK_META[t].label).join(' · ')}
                    </td>
                    <td className="px-4 py-2.5 align-top whitespace-nowrap">
                      <span
                        className={`font-medium capitalize ${
                          evalRow?.hardwareFit.status === 'fit'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : evalRow?.hardwareFit.status === 'constrained'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {evalRow?.hardwareFit.status ?? 'checked'}
                      </span>
                      <div className="text-[10px] text-[#7A7871] dark:text-[#7D8595]">
                        {evalRow?.available ? 'Online' : 'Offline'}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 align-top text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          void handleUpdatePolicy({ mode: 'manual', manualModelId: spec.id })
                        }
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          isPinned
                            ? 'border-[#2D4FE0] bg-[#EEF2FF] text-[#2D4FE0] dark:border-[#5B7CFA] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                            : 'border-[#DDD9CE] text-[#141413] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]'
                        }`}
                      >
                        {isPinned ? 'Pinned' : 'Pin Manual'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recorded Performance Metrics Ledger */}
      <section aria-label="Router performance metrics" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Recorded Performance Metrics
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
              Live metrics captured from real Chat &amp; Agents turns and Router Console dispatches.
            </p>
          </div>

          {metricRecords.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClearMetrics()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 text-xs font-medium text-[#5F5D57] hover:border-red-400 hover:text-red-600 dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#98A0B0]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Metrics</span>
            </button>
          )}
        </div>

        {/* Metrics KPI Summary Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Total Routed</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {metricsSummary?.totalRequests ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Completed</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {metricsSummary?.successCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Local Tools / Offline</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
              {metricsSummary?.degradedCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Capability Guard Blocks</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-red-700 dark:text-red-400">
              {metricsSummary?.rejectedCapabilityCount ?? 0}
            </div>
          </div>
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Avg Latency / Retries</div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {metricsSummary?.avgLatencyMs ?? 0} ms · {metricsSummary?.totalRetries ?? 0}
            </div>
          </div>
        </div>

        {/* Metrics Log Table */}
        {metricRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DDD9CE] bg-[#FFFFFF] px-6 py-8 text-center dark:border-[#272D3A] dark:bg-[#15181E]">
            <Cpu className="h-6 w-6 text-[#84817A] dark:text-[#6E7687]" />
            <p className="mt-2 text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
              No routed requests recorded yet
            </p>
            <p className="mt-1 max-w-md text-xs text-[#6B6962] dark:text-[#8E96A8]">
              Click &ldquo;Route &amp; Execute&rdquo; above or send a prompt in Chat &amp; Agents to record real latency, hardware fit, retries, and capability outcomes.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-[#ECE9E0] bg-[#F7F5EE] text-[11px] font-medium text-[#5F5D57] dark:border-[#232730] dark:bg-[#1A1E28] dark:text-[#98A0B0]">
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Task Type</th>
                  <th className="px-4 py-2.5">Mode</th>
                  <th className="px-4 py-2.5">Model / Engine</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Retries</th>
                  <th className="px-4 py-2.5 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
                {metricRecords.slice(0, 25).map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-4 py-2 font-mono tabular-nums text-[#6B6962] dark:text-[#8E96A8] whitespace-nowrap">
                      {formatTimeShort(rec.timestamp)}
                    </td>
                    <td className="px-4 py-2 font-medium text-[#141413] dark:text-[#F4F5F7] whitespace-nowrap">
                      {ROUTER_TASK_META[rec.taskType]?.label ?? rec.taskType}
                    </td>
                    <td className="px-4 py-2 capitalize text-[#5F5D57] dark:text-[#98A0B0]">
                      {rec.mode}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px] text-[#4B4A46] dark:text-[#B1B7C4]">
                      {rec.selectedModel} · {rec.engine}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          rec.status === 'success'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : rec.status === 'rejected_capability' || rec.status === 'failed'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {rec.status === 'success'
                          ? 'Completed'
                          : rec.status === 'degraded_tools_only'
                          ? 'Local Tools'
                          : rec.status === 'offline'
                          ? 'Offline'
                          : rec.status === 'rejected_capability'
                          ? 'Capability Blocked'
                          : 'Failed'}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                      {rec.retries}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-[#141413] dark:text-[#F4F5F7] whitespace-nowrap">
                      {rec.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
