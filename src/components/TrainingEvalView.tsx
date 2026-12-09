import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Code2,
  Cpu,
  Database,
  Download,
  FlaskConical,
  GitBranch,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Upload,
} from 'lucide-react';
import type {
  DatasetPreprocessConfig,
  EvalCase,
  FineTuneAdapterMethod,
  FineTuneConfig,
  LocalModelEntry,
  PreparedDatasetResult,
  PretrainedModality,
  TrainingExperimentRun,
  TrainingHardwareRuntime,
  TrainingJobConfig,
  TrainingPipelineType,
} from '../types/bharat';
import {
  DEFAULT_PREPROCESS_CONFIG,
  checkTrainingFeasibility,
  generateAccelerateConfigYaml,
  generatePipelineScript,
  getSeedDatasetForPipeline,
  prepareTrainingDataset,
} from '../utils/trainingCore';
import { generateAxolotlYaml } from '../utils/mlOpsLogic';
import {
  deleteTrainingRunApi,
  fetchTrainingStudioState,
  prepareTrainingDatasetApi,
  startTrainingRunApi,
} from '../services/api';
import {
  ExperimentsRegistryTable,
  TrainingRunInspector,
} from './TrainingLossAndVersions';

interface TrainingEvalViewProps {
  config: FineTuneConfig;
  onChangeConfig: (next: FineTuneConfig) => void;
  evalCases: EvalCase[];
  onChangeEvalCases: (next: EvalCase[]) => void;
  installedModels: LocalModelEntry[];
  activeModelName?: string;
  onOpenEvaluationEngine?: () => void;
}

type StudioTab = 'train' | 'data' | 'experiments' | 'code';

interface PretrainedPreset {
  id: string;
  label: string;
  baseModel: string;
  paramsB: number;
  modality: PretrainedModality;
  adapterMethod: FineTuneAdapterMethod;
  note: string;
}

const PRETRAINED_PRESETS: PretrainedPreset[] = [
  {
    id: 'qwen7b-qlora',
    label: 'Qwen2.5-7B · QLoRA 4-bit',
    baseModel: 'Qwen/Qwen2.5-7B-Instruct',
    paramsB: 7,
    modality: 'language',
    adapterMethod: 'qlora-4bit',
    note: 'Fits single 16–24 GB GPU via PEFT NF4',
  },
  {
    id: 'qwen-vl-7b',
    label: 'Qwen2.5-VL-7B · Multimodal QLoRA',
    baseModel: 'Qwen/Qwen2.5-VL-7B-Instruct',
    paramsB: 7,
    modality: 'multimodal_vision',
    adapterMethod: 'qlora-4bit',
    note: 'Vision-Language projector + LoRA',
  },
  {
    id: 'llama-32-vision',
    label: 'Llama-3.2-11B-Vision · LoRA BF16',
    baseModel: 'meta-llama/Llama-3.2-11B-Vision-Instruct',
    paramsB: 11,
    modality: 'multimodal_vision',
    adapterMethod: 'lora-16bit',
    note: 'Multimodal instruction alignment',
  },
  {
    id: 'frontier-70b-sft',
    label: 'Llama-3.3-70B · Full SFT (Guardrail Test)',
    baseModel: 'meta-llama/Llama-3.3-70B-Instruct',
    paramsB: 70,
    modality: 'language',
    adapterMethod: 'full-sft',
    note: 'Requires multi-node H100 cluster — blocked on single host',
  },
];

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const DEFAULT_FALLBACK_RUNTIME: TrainingHardwareRuntime = {
  cpuModel: 'Detecting CPU...',
  cpuCores: 4,
  totalRamGb: 8,
  freeRamGb: 4,
  hasNvidiaGpu: false,
  gpuName: null,
  vramTotalGb: 0,
  pythonVersion: 'Python 3',
  packages: {
    torch: null,
    transformers: null,
    datasets: null,
    peft: null,
    accelerate: null,
    bitsandbytes: null,
  },
  trainerWorkerConfigured: false,
  recommendedAccelerator: 'cpu_fallback',
};

export function TrainingEvalView({
  config,
  onChangeConfig,
  onOpenEvaluationEngine,
}: TrainingEvalViewProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>('train');
  const [pipeline, setPipeline] = useState<TrainingPipelineType>('scratch_nn');

  // Hardware & experiments state loaded from backend
  const [runtime, setRuntime] = useState<TrainingHardwareRuntime>(DEFAULT_FALLBACK_RUNTIME);
  const [experiments, setExperiments] = useState<TrainingExperimentRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loadingRuntime, setLoadingRuntime] = useState(false);

  // Per-pipeline raw datasets so switching pipelines preserves edits cleanly
  const [datasetsByPipeline, setDatasetsByPipeline] = useState<
    Record<TrainingPipelineType, { name: string; rawText: string }>
  >({
    scratch_nn: {
      name: 'bharat_routing_intent_24.jsonl',
      rawText: getSeedDatasetForPipeline('scratch_nn'),
    },
    custom_embedding: {
      name: 'bharat_rag_contrastive_12.jsonl',
      rawText: getSeedDatasetForPipeline('custom_embedding'),
    },
    pretrained_finetune: {
      name: 'bharat_multimodal_instruct_8.jsonl',
      rawText:
        config.datasetJsonl && config.datasetJsonl.trim().split(/\r?\n/).length >= 5
          ? config.datasetJsonl
          : getSeedDatasetForPipeline('pretrained_finetune'),
    },
  });

  // Preprocessing & splitting settings
  const [preprocess, setPreprocess] = useState<DatasetPreprocessConfig>(DEFAULT_PREPROCESS_CONFIG);
  const [preparedRemote, setPreparedRemote] = useState<PreparedDatasetResult | null>(null);
  const [preparingData, setPreparingData] = useState(false);
  const [dataNotice, setDataNotice] = useState<string | null>(null);

  // Shared training hyperparameters
  const [experimentName, setExperimentName] = useState('bharat-intent-mlp');
  const [modelVersion, setModelVersion] = useState('v1.0.0');
  const [acceleratorPreference, setAcceleratorPreference] = useState<
    TrainingJobConfig['acceleratorPreference']
  >('auto_gpu_with_cpu_fallback');
  const [epochs, setEpochs] = useState(14);
  const [batchSize, setBatchSize] = useState(4);
  const [learningRate, setLearningRate] = useState(0.08);
  const [weightDecay, setWeightDecay] = useState(0.001);
  const [warmupRatio, setWarmupRatio] = useState(0.05);
  const [checkpointEveryEpoch, setCheckpointEveryEpoch] = useState(true);

  // Pipeline 1 (Scratch NN) specific
  const [scratchArchitecture, setScratchArchitecture] = useState<'mlp_classifier' | 'char_tiny_lm'>(
    'mlp_classifier'
  );
  const [hiddenDim, setHiddenDim] = useState(32);
  const [numLayers, setNumLayers] = useState(2);
  const [activation, setActivation] = useState<'relu' | 'tanh' | 'gelu'>('relu');
  const [dropout, setDropout] = useState(0.1);
  const [scratchScaleBillions, setScratchScaleBillions] = useState<number>(0.0005);

  // Pipeline 2 (Custom Embedding) specific
  const [embeddingDim, setEmbeddingDim] = useState(32);
  const [embeddingLoss, setEmbeddingLoss] = useState<'infonce_cosine' | 'triplet_margin'>(
    'infonce_cosine'
  );
  const [temperature, setTemperature] = useState(0.15);

  // Pipeline 3 (Pretrained LLM / Multimodal) specific
  const [baseModel, setBaseModel] = useState(config.baseModel || 'Qwen/Qwen2.5-7B-Instruct');
  const [baseParamsBillions, setBaseParamsBillions] = useState(config.baseParamsBillions || 7);
  const [modality, setModality] = useState<PretrainedModality>('language');
  const [adapterMethod, setAdapterMethod] = useState<FineTuneAdapterMethod>(
    config.method || 'qlora-4bit'
  );
  const [loraRank, setLoraRank] = useState(config.loraRank || 16);
  const [loraAlpha, setLoraAlpha] = useState(config.loraAlpha || 32);
  const [gradAccum, setGradAccum] = useState(4);
  const [bf16, setBf16] = useState(true);
  const [gradCheckpointing, setGradCheckpointing] = useState(true);
  const [useAccelerate, setUseAccelerate] = useState(true);

  // Run execution state
  const [runningTraining, setRunningTraining] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [codeSubTab, setCodeSubTab] = useState<'pytorch' | 'accelerate' | 'axolotl'>('pytorch');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadStudioState = async (refresh = false) => {
    setLoadingRuntime(true);
    try {
      const state = await fetchTrainingStudioState(refresh);
      setRuntime(state.runtime);
      setExperiments(state.experiments);
      setSelectedRunId((prev) => prev ?? state.experiments[0]?.id ?? null);
    } catch {
      // keep fallback runtime view
    } finally {
      setLoadingRuntime(false);
    }
  };

  useEffect(() => {
    void loadStudioState(false);
  }, []);

  // Switch sensible defaults when changing pipelines
  const handleSelectPipeline = (next: TrainingPipelineType) => {
    setPipeline(next);
    setPreparedRemote(null);
    setDataNotice(null);
    setRunError(null);
    if (next === 'scratch_nn') {
      setExperimentName('bharat-intent-mlp');
      setEpochs(14);
      setBatchSize(4);
      setLearningRate(0.08);
      setScratchScaleBillions(0.0005);
    } else if (next === 'custom_embedding') {
      setExperimentName('bharat-indic-biencoder');
      setEpochs(16);
      setBatchSize(4);
      setLearningRate(0.06);
    } else {
      setExperimentName(config.jobName || 'bharat-qwen-qlora');
      setEpochs(config.epochs || 3);
      setBatchSize(config.batchSize || 2);
      setLearningRate(Number(config.learningRate) || 0.0002);
    }
  };

  const activeDataset = datasetsByPipeline[pipeline];

  // Live deterministic dataset preview (instant client feedback)
  const localPrepared = useMemo(
    () =>
      prepareTrainingDataset({
        pipeline,
        datasetName: activeDataset.name,
        rawText: activeDataset.rawText,
        preprocess,
      }).summary,
    [pipeline, activeDataset.name, activeDataset.rawText, preprocess]
  );

  const effectivePrepared = preparedRemote ?? localPrepared;

  const jobConfig: TrainingJobConfig = useMemo(
    () => ({
      experimentName: experimentName.trim() || 'bharat-experiment',
      modelVersion: modelVersion.trim() || 'v1.0.0',
      pipeline,
      seed: preprocess.seed,
      acceleratorPreference,
      epochs,
      batchSize,
      learningRate,
      weightDecay,
      warmupRatio,
      maxSeqLength: preprocess.maxSeqLength,
      checkpointEveryEpoch,
      scratchArchitecture,
      hiddenDim,
      numLayers,
      activation,
      dropout,
      embeddingDim,
      embeddingLoss,
      temperature,
      baseModel,
      baseParamsBillions: pipeline === 'scratch_nn' ? scratchScaleBillions : baseParamsBillions,
      modality,
      adapterMethod,
      loraRank,
      loraAlpha,
      gradientAccumulationSteps: gradAccum,
      bf16,
      gradientCheckpointing: gradCheckpointing,
      useAccelerate,
      datasetName: activeDataset.name,
      rawDatasetText: activeDataset.rawText,
      preprocess,
    }),
    [
      experimentName,
      modelVersion,
      pipeline,
      preprocess,
      acceleratorPreference,
      epochs,
      batchSize,
      learningRate,
      weightDecay,
      warmupRatio,
      checkpointEveryEpoch,
      scratchArchitecture,
      hiddenDim,
      numLayers,
      activation,
      dropout,
      embeddingDim,
      embeddingLoss,
      temperature,
      baseModel,
      scratchScaleBillions,
      baseParamsBillions,
      modality,
      adapterMethod,
      loraRank,
      loraAlpha,
      gradAccum,
      bf16,
      gradCheckpointing,
      useAccelerate,
      activeDataset.name,
      activeDataset.rawText,
    ]
  );

  const feasibility = useMemo(
    () =>
      checkTrainingFeasibility({
        config: jobConfig,
        dataset: effectivePrepared,
        runtime,
      }),
    [jobConfig, effectivePrepared, runtime]
  );

  const generatedPyTorchCode = useMemo(() => generatePipelineScript(jobConfig), [jobConfig]);
  const generatedAccelerateYaml = useMemo(
    () => generateAccelerateConfigYaml(jobConfig),
    [jobConfig]
  );
  const generatedAxolotl = useMemo(
    () =>
      generateAxolotlYaml({
        jobName: jobConfig.experimentName,
        baseModel: jobConfig.baseModel || config.baseModel,
        baseParamsBillions: jobConfig.baseParamsBillions || 7,
        method:
          jobConfig.adapterMethod === 'dora'
            ? 'lora-16bit'
            : jobConfig.adapterMethod || 'qlora-4bit',
        loraRank: jobConfig.loraRank || 16,
        loraAlpha: jobConfig.loraAlpha || 32,
        learningRate: String(jobConfig.learningRate),
        epochs: jobConfig.epochs,
        batchSize: jobConfig.batchSize,
        seqLength: jobConfig.maxSeqLength,
        datasetJsonl: activeDataset.rawText,
      }),
    [jobConfig, config.baseModel, activeDataset.rawText]
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setDataNotice('Dataset file exceeds 1 MB browser studio limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setDatasetsByPipeline((prev) => ({
        ...prev,
        [pipeline]: { name: file.name, rawText: content },
      }));
      setPreparedRemote(null);
      setDataNotice(`Loaded ${file.name} (${content.length.toLocaleString()} chars). Click Validate, Tokenize & Split to inspect.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePrepareDatasetServer = async () => {
    setPreparingData(true);
    setDataNotice(null);
    try {
      const prepared = await prepareTrainingDatasetApi({
        pipeline,
        datasetName: activeDataset.name,
        rawText: activeDataset.rawText,
        preprocess,
      });
      setPreparedRemote(prepared);
      setDataNotice(
        `Server validated ${prepared.validRowCount} rows (${prepared.splitCounts.train}/${prepared.splitCounts.val}/${prepared.splitCounts.test} Train/Val/Test) · Hash ${prepared.datasetHash}.`
      );
    } catch (err) {
      setDataNotice(err instanceof Error ? err.message : 'Dataset validation failed.');
    } finally {
      setPreparingData(false);
    }
  };

  const handleStartTraining = async () => {
    setRunningTraining(true);
    setRunError(null);
    try {
      // Sync Pipeline 3 edits back to parent FineTuneConfig if applicable
      if (pipeline === 'pretrained_finetune') {
        onChangeConfig({
          ...config,
          jobName: experimentName,
          baseModel,
          baseParamsBillions,
          method: adapterMethod === 'dora' ? 'lora-16bit' : adapterMethod,
          loraRank,
          loraAlpha,
          learningRate: String(learningRate),
          epochs,
          batchSize,
          seqLength: preprocess.maxSeqLength,
          datasetJsonl: activeDataset.rawText,
        });
      }

      const run = await startTrainingRunApi(jobConfig);
      setExperiments((prev) => [run, ...prev.filter((r) => r.id !== run.id)]);
      setSelectedRunId(run.id);

      // Increment patch version automatically for clean reproducibility workflow
      const match = modelVersion.match(/^v?(\d+)\.(\d+)\.(\d+)$/);
      if (match && run.status === 'completed') {
        setModelVersion(`v${match[1]}.${match[2]}.${Number(match[3]) + 1}`);
      }
    } catch (err) {
      setRunError(err instanceof Error ? err.message : 'Training run failed.');
    } finally {
      setRunningTraining(false);
    }
  };

  const handleDeleteRun = async (runId: string) => {
    await deleteTrainingRunApi(runId);
    setExperiments((prev) => {
      const next = prev.filter((r) => r.id !== runId);
      if (selectedRunId === runId) {
        setSelectedRunId(next[0]?.id ?? null);
      }
      return next;
    });
  };

  const selectedRun = useMemo(
    () => experiments.find((r) => r.id === selectedRunId) ?? experiments[0] ?? null,
    [experiments, selectedRunId]
  );

  const stackBadges: Array<{ name: string; version: string | null }> = [
    { name: 'PyTorch', version: runtime.packages.torch },
    { name: 'HF Transformers', version: runtime.packages.transformers },
    { name: 'HF Datasets', version: runtime.packages.datasets },
    { name: 'PEFT / LoRA', version: runtime.packages.peft },
    { name: 'Accelerate', version: runtime.packages.accelerate },
    { name: 'BitsAndBytes', version: runtime.packages.bitsandbytes },
  ];

  const primaryActionLabel =
    !feasibility.allowed && feasibility.severity === 'blocked_frontier_scale'
      ? 'Test Frontier-Scale Guardrail'
      : pipeline === 'pretrained_finetune' &&
        !runtime.trainerWorkerConfigured &&
        !runtime.packages.torch
      ? 'Prepare GPU Experiment Bundle'
      : 'Start Training Run';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Custom Model Training Studio
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Self-hosted training for neural networks from scratch, custom embedding models, and PEFT/LoRA/QLoRA fine-tuning with PyTorch, Hugging Face, and Accelerate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingRuntime}
            onClick={() => void loadStudioState(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#3A3936] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#D5DAE5]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingRuntime ? 'animate-spin' : ''}`} />
            <span>Probe Hardware</span>
          </button>
          {onOpenEvaluationEngine && (
            <button
              type="button"
              onClick={onOpenEvaluationEngine}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2D4FE0] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#7B97FF]"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>Open 5-Domain Eval Engine</span>
            </button>
          )}
        </div>
      </div>

      {/* Real Hardware & Framework Runtime Strip */}
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
            <div className="flex items-center gap-1.5">
              <Cpu className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                {runtime.hasNvidiaGpu
                  ? `${runtime.gpuName} (${runtime.vramTotalGb} GB VRAM)`
                  : 'No CUDA GPU — CPU Fallback Active'}
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
              {runtime.cpuCores} vCPU · {runtime.totalRamGb} GB RAM ({runtime.freeRamGb} GB free)
            </span>
            <span className="font-mono text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
              {runtime.pythonVersion || 'Python 3 unavailable'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {stackBadges.map((pkg) => (
              <span
                key={pkg.name}
                className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                  pkg.version
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-[#E6E3DA] bg-[#FAF9F6] text-[#6B6962] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#8E96A8]'
                }`}
              >
                {pkg.name}: {pkg.version ? pkg.version : 'export-ready'}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Three Separate Training Pipeline Selector Cards */}
      <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Training pipeline selection">
        {(
          [
            {
              id: 'scratch_nn' as const,
              title: '1. Neural Network (From Scratch)',
              icon: Brain,
              stack: 'PyTorch · Accelerate · Live CPU Fallback',
              desc: 'Train compact neural classifiers from random initialization with analytical backprop, checkpoints, and held-out test metrics.',
            },
            {
              id: 'custom_embedding' as const,
              title: '2. Custom Embedding Model',
              icon: Layers,
              stack: 'InfoNCE Contrastive · HF Transformers · CPU Fallback',
              desc: 'Train domain-specific bi-encoder embeddings on anchor/positive/negative triplets with L2 normalization and Recall@1 evaluation.',
            },
            {
              id: 'pretrained_finetune' as const,
              title: '3. Pretrained LLM & Multimodal',
              icon: Sparkles,
              stack: 'HF Transformers · Datasets · PEFT · LoRA · QLoRA · Accelerate',
              desc: 'Fine-tune Qwen, Llama, Mistral, Gemma, and Vision-Language models with strict VRAM & frontier-scale guardrails.',
            },
          ] as const
        ).map((card) => {
          const Icon = card.icon;
          const active = pipeline === card.id;
          return (
            <button
              key={card.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => handleSelectPipeline(card.id)}
              className={`flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-colors ${
                active
                  ? 'border-[#2D4FE0] bg-[#2D4FE0]/[0.04] dark:border-[#5B7CFA] dark:bg-[#5B7CFA]/[0.08]'
                  : 'border-[#E6E3DA] bg-[#FFFFFF] hover:border-[#C9C4B8] dark:border-[#232730] dark:bg-[#15181E] dark:hover:border-[#343C4D]'
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  <Icon
                    className={`h-4 w-4 ${
                      active ? 'text-[#2D4FE0] dark:text-[#7B97FF]' : 'text-[#6B6962] dark:text-[#8E96A8]'
                    }`}
                  />
                  <span>{card.title}</span>
                </span>
              </div>
              <div className="font-mono text-[10px] text-[#2D4FE0] dark:text-[#7B97FF]">
                {card.stack}
              </div>
              <p className="text-xs leading-relaxed text-[#5F5D57] dark:text-[#98A0B0]">
                {card.desc}
              </p>
            </button>
          );
        })}
      </div>

      {/* Studio Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Training studio workspace tabs"
        className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]"
      >
        {(
          [
            { id: 'train' as const, label: 'Train & Monitor', icon: Play },
            { id: 'data' as const, label: 'Data, Preprocess & Split', icon: Database },
            {
              id: 'experiments' as const,
              label: `Experiments & Versions (${experiments.length})`,
              icon: GitBranch,
            },
            { id: 'code' as const, label: 'PyTorch / HF / Accelerate Code', icon: Code2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                  : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: TRAIN & MONITOR */}
      {activeTab === 'train' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Configuration Panel */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-2 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Training &amp; Reproducibility Configuration
                </h2>
                <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                  Dataset: {activeDataset.name} ({effectivePrepared.validRowCount} valid rows)
                </span>
              </div>

              {/* Core Experiment & Reproducibility Row */}
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="sm:col-span-2">
                  <label htmlFor="tr-exp-name" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Experiment Name
                  </label>
                  <input
                    id="tr-exp-name"
                    type="text"
                    value={experimentName}
                    onChange={(e) => setExperimentName(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="tr-version" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Model Version
                  </label>
                  <input
                    id="tr-version"
                    type="text"
                    value={modelVersion}
                    onChange={(e) => setModelVersion(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="tr-seed" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Random Seed
                  </label>
                  <input
                    id="tr-seed"
                    type="number"
                    min={1}
                    max={999999}
                    value={preprocess.seed}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, seed: Number(e.target.value) || 42 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
              </div>

              {/* Pipeline-Specific Architecture Controls */}
              {pipeline === 'scratch_nn' && (
                <div className="grid gap-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 sm:grid-cols-4 dark:border-[#232730] dark:bg-[#0D0F12]">
                  <div>
                    <label htmlFor="sc-arch" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Architecture
                    </label>
                    <select
                      id="sc-arch"
                      value={scratchArchitecture}
                      onChange={(e) =>
                        setScratchArchitecture(e.target.value as 'mlp_classifier' | 'char_tiny_lm')
                      }
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                    >
                      <option value="mlp_classifier">MLP Classifier (Backprop)</option>
                      <option value="char_tiny_lm">Tiny Sequence Net</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sc-hidden" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Hidden Dim
                    </label>
                    <input
                      id="sc-hidden"
                      type="number"
                      min={8}
                      max={128}
                      value={hiddenDim}
                      onChange={(e) => setHiddenDim(Number(e.target.value) || 32)}
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                    />
                  </div>
                  <div>
                    <label htmlFor="sc-act" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Activation
                    </label>
                    <select
                      id="sc-act"
                      value={activation}
                      onChange={(e) => setActivation(e.target.value as 'relu' | 'tanh' | 'gelu')}
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                    >
                      <option value="relu">ReLU</option>
                      <option value="tanh">Tanh</option>
                      <option value="gelu">GELU</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sc-scale" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Parameter Scale
                    </label>
                    <select
                      id="sc-scale"
                      value={scratchScaleBillions}
                      onChange={(e) => setScratchScaleBillions(Number(e.target.value))}
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                    >
                      <option value={0.0005}>Compact (&lt;1M · Local CPU/GPU)</option>
                      <option value={70}>70B Foundation (Guardrail Test)</option>
                    </select>
                  </div>
                </div>
              )}

              {pipeline === 'custom_embedding' && (
                <div className="grid gap-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 sm:grid-cols-3 dark:border-[#232730] dark:bg-[#0D0F12]">
                  <div>
                    <label htmlFor="emb-dim" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Embedding Dimension
                    </label>
                    <input
                      id="emb-dim"
                      type="number"
                      min={16}
                      max={128}
                      value={embeddingDim}
                      onChange={(e) => setEmbeddingDim(Number(e.target.value) || 32)}
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                    />
                  </div>
                  <div>
                    <label htmlFor="emb-loss" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Contrastive Objective
                    </label>
                    <select
                      id="emb-loss"
                      value={embeddingLoss}
                      onChange={(e) =>
                        setEmbeddingLoss(e.target.value as 'infonce_cosine' | 'triplet_margin')
                      }
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                    >
                      <option value="infonce_cosine">InfoNCE Cosine Contrastive</option>
                      <option value="triplet_margin">Triplet Margin Cosine</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="emb-temp" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                      Temperature (tau)
                    </label>
                    <input
                      id="emb-temp"
                      type="number"
                      step={0.01}
                      min={0.03}
                      max={1}
                      value={temperature}
                      onChange={(e) => setTemperature(Number(e.target.value) || 0.15)}
                      className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                    />
                  </div>
                </div>
              )}

              {pipeline === 'pretrained_finetune' && (
                <div className="space-y-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 dark:border-[#232730] dark:bg-[#0D0F12]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                      Presets:
                    </span>
                    {PRETRAINED_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setBaseModel(preset.baseModel);
                          setBaseParamsBillions(preset.paramsB);
                          setModality(preset.modality);
                          setAdapterMethod(preset.adapterMethod);
                        }}
                        className="rounded border border-[#DDD9CE] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#3A3936] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#D5DAE5]"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="sm:col-span-2">
                      <label htmlFor="pt-base" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        Hugging Face Open-Weight Model
                      </label>
                      <input
                        id="pt-base"
                        type="text"
                        value={baseModel}
                        onChange={(e) => setBaseModel(e.target.value)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pt-params" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        Params (B)
                      </label>
                      <input
                        id="pt-params"
                        type="number"
                        step={0.5}
                        min={0.5}
                        max={405}
                        value={baseParamsBillions}
                        onChange={(e) => setBaseParamsBillions(Number(e.target.value) || 7)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pt-modality" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        Modality
                      </label>
                      <select
                        id="pt-modality"
                        value={modality}
                        onChange={(e) => setModality(e.target.value as PretrainedModality)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                      >
                        <option value="language">Language (Causal LM)</option>
                        <option value="multimodal_vision">Multimodal (Vision-Language)</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label htmlFor="pt-method" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        PEFT Adapter Method
                      </label>
                      <select
                        id="pt-method"
                        value={adapterMethod}
                        onChange={(e) => setAdapterMethod(e.target.value as FineTuneAdapterMethod)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                      >
                        <option value="qlora-4bit">QLoRA (4-bit NF4)</option>
                        <option value="lora-16bit">LoRA (BF16)</option>
                        <option value="dora">DoRA (Weight-Decomposed)</option>
                        <option value="dpo">DPO Alignment (4-bit)</option>
                        <option value="full-sft">Full Fine-Tuning (SFT)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pt-rank" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        LoRA Rank (r)
                      </label>
                      <input
                        id="pt-rank"
                        type="number"
                        min={4}
                        max={256}
                        value={loraRank}
                        onChange={(e) => setLoraRank(Number(e.target.value) || 16)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pt-alpha" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        LoRA Alpha
                      </label>
                      <input
                        id="pt-alpha"
                        type="number"
                        min={8}
                        max={512}
                        value={loraAlpha}
                        onChange={(e) => setLoraAlpha(Number(e.target.value) || 32)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                      />
                    </div>
                    <div>
                      <label htmlFor="pt-gradacc" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                        Grad Accum Steps
                      </label>
                      <input
                        id="pt-gradacc"
                        type="number"
                        min={1}
                        max={64}
                        value={gradAccum}
                        onChange={(e) => setGradAccum(Number(e.target.value) || 4)}
                        className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-4 pt-1 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                    <label className="inline-flex items-center gap-1.5">
                      <input type="checkbox" checked={bf16} onChange={(e) => setBf16(e.target.checked)} />
                      <span>BF16 Mixed Precision</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={gradCheckpointing}
                        onChange={(e) => setGradCheckpointing(e.target.checked)}
                      />
                      <span>Gradient Checkpointing</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={useAccelerate}
                        onChange={(e) => setUseAccelerate(e.target.checked)}
                      />
                      <span>HF Accelerate Launcher</span>
                    </label>
                  </div>
                </div>
              )}

              {/* Optimizer, Accelerator & Checkpointing Controls */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="col-span-2 sm:col-span-2">
                  <label htmlFor="tr-accel" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Accelerator Strategy
                  </label>
                  <select
                    id="tr-accel"
                    value={acceleratorPreference}
                    onChange={(e) =>
                      setAcceleratorPreference(
                        e.target.value as TrainingJobConfig['acceleratorPreference']
                      )
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  >
                    <option value="auto_gpu_with_cpu_fallback">Auto GPU + CPU Fallback</option>
                    <option value="cpu_only">CPU Only (Deterministic)</option>
                    <option value="gpu_required">GPU Required (Strict)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tr-epochs" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Epochs
                  </label>
                  <input
                    id="tr-epochs"
                    type="number"
                    min={1}
                    max={40}
                    value={epochs}
                    onChange={(e) => setEpochs(Number(e.target.value) || 10)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="tr-batch" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Batch Size
                  </label>
                  <input
                    id="tr-batch"
                    type="number"
                    min={1}
                    max={64}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Number(e.target.value) || 4)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="tr-lr" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                    Learning Rate
                  </label>
                  <input
                    id="tr-lr"
                    type="number"
                    step="0.0001"
                    min={0.000001}
                    max={1}
                    value={learningRate}
                    onChange={(e) => setLearningRate(Number(e.target.value) || 0.01)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={checkpointEveryEpoch}
                      onChange={(e) => setCheckpointEveryEpoch(e.target.checked)}
                    />
                    <span>Save Best &amp; Epoch Checkpoints</span>
                  </label>
                  <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    WD {weightDecay} · Warmup {warmupRatio}
                  </span>
                </div>

                <button
                  type="button"
                  disabled={runningTraining}
                  onClick={handleStartTraining}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                    feasibility.severity === 'blocked_frontier_scale'
                      ? 'bg-red-700 text-white hover:bg-red-800 dark:bg-red-600'
                      : 'bg-[#2D4FE0] text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12]'
                  }`}
                >
                  {runningTraining ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  <span>{runningTraining ? 'Running Training Pipeline...' : primaryActionLabel}</span>
                </button>
              </div>

              {runError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
                >
                  {runError}
                </div>
              )}
            </div>

            {/* Right Column: Feasibility, VRAM & Frontier-Scale Guardrail Card */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Hardware Feasibility &amp; Guardrail
              </h2>

              <div
                className={`rounded-lg border p-3.5 text-xs ${
                  feasibility.severity === 'blocked_frontier_scale'
                    ? 'border-red-300 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200'
                    : feasibility.severity === 'warning'
                    ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {feasibility.severity === 'blocked_frontier_scale' ? (
                    <ShieldAlert className="h-4 w-4 shrink-0" />
                  ) : feasibility.severity === 'warning' ? (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>
                    {feasibility.severity === 'blocked_frontier_scale'
                      ? 'Blocked: Frontier-Scale Guardrail'
                      : feasibility.severity === 'warning'
                      ? 'GPU Export / Hardware Notice'
                      : 'Ready for Local Execution'}
                  </span>
                </div>
                {feasibility.blockedReason && (
                  <p className="mt-1.5 leading-relaxed">{feasibility.blockedReason}</p>
                )}
                {feasibility.notes.map((n, i) => (
                  <p key={i} className="mt-1.5 leading-relaxed">
                    {n}
                  </p>
                ))}
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between border-b border-[#E6E3DA] pb-2 dark:border-[#232730]">
                  <span className="text-[#6B6962] dark:text-[#8E96A8]">Est. GPU VRAM</span>
                  <span className="font-mono font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                    {feasibility.estimatedVramGb} GB
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E6E3DA] pb-2 dark:border-[#232730]">
                  <span className="text-[#6B6962] dark:text-[#8E96A8]">Est. Host RAM</span>
                  <span className="font-mono font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                    {feasibility.estimatedRamGb} GB
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-[#E6E3DA] pb-2 dark:border-[#232730]">
                  <span className="text-[#6B6962] dark:text-[#8E96A8]">Recommended Tier</span>
                  <span className="text-right font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {feasibility.recommendedInfra}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#6B6962] dark:text-[#8E96A8]">Dataset Split</span>
                  <span className="font-mono tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                    {effectivePrepared.splitCounts.train} Tr · {effectivePrepared.splitCounts.val} Va ·{' '}
                    {effectivePrepared.splitCounts.test} Te
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Active Experiment Run Inspector (Loss Curves, Checkpoints, Test Eval & Live Inference) */}
          {selectedRun && (
            <TrainingRunInspector
              run={selectedRun}
              onOpenEvaluationEngine={onOpenEvaluationEngine}
            />
          )}
        </div>
      )}

      {/* TAB 2: DATA, PREPROCESS & SPLIT */}
      {activeTab === 'data' && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Dataset Upload & Raw Editor */}
            <div className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Dataset Upload &amp; Editor ({activeDataset.name})
                </h2>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".jsonl,.json,.csv,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Upload JSONL/JSON/CSV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDatasetsByPipeline((prev) => ({
                        ...prev,
                        [pipeline]: {
                          name: `sample_${pipeline}.jsonl`,
                          rawText: getSeedDatasetForPipeline(pipeline),
                        },
                      }));
                      setPreparedRemote(null);
                    }}
                    className="rounded-lg border border-[#DDD9CE] px-2.5 py-1.5 text-xs text-[#5F5D57] hover:text-[#141413] dark:border-[#272D3A] dark:text-[#98A0B0]"
                  >
                    Reset Sample
                  </button>
                </div>
              </div>

              <label htmlFor="tr-dataset-raw" className="sr-only">
                Raw dataset rows
              </label>
              <textarea
                id="tr-dataset-raw"
                rows={13}
                value={activeDataset.rawText}
                onChange={(e) => {
                  const val = e.target.value;
                  setDatasetsByPipeline((prev) => ({
                    ...prev,
                    [pipeline]: { ...prev[pipeline], rawText: val },
                  }));
                  setPreparedRemote(null);
                }}
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 font-mono text-[11px] leading-relaxed text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#E5E8EE]"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                  Supports JSONL, JSON arrays, or CSV headers.
                </span>
                <button
                  type="button"
                  disabled={preparingData}
                  onClick={handlePrepareDatasetServer}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
                >
                  {preparingData ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Database className="h-3.5 w-3.5" />
                  )}
                  <span>Validate, Tokenize &amp; Split</span>
                </button>
              </div>

              {dataNotice && (
                <div
                  role="status"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#D5DAE5]"
                >
                  {dataNotice}
                </div>
              )}
            </div>

            {/* Preprocessing, Tokenization & Splitting Controls + Summary */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Preprocessing, Tokenization &amp; Deterministic Split
              </h2>

              <div className="flex flex-wrap gap-4 text-xs text-[#4B4A46] dark:text-[#B1B7C4]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={preprocess.normalizeUnicode}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, normalizeUnicode: e.target.checked }))
                    }
                  />
                  <span>Unicode NFC</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={preprocess.deduplicate}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, deduplicate: e.target.checked }))
                    }
                  />
                  <span>Deduplicate</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={preprocess.stripHtml}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, stripHtml: e.target.checked }))
                    }
                  />
                  <span>Strip HTML</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={preprocess.lowercase}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, lowercase: e.target.checked }))
                    }
                  />
                  <span>Lowercase</span>
                </label>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="pp-train" className="mb-1 block text-[11px] text-[#6B6962]">
                    Train Ratio
                  </label>
                  <input
                    id="pp-train"
                    type="number"
                    step={0.05}
                    min={0.5}
                    max={0.9}
                    value={preprocess.trainRatio}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, trainRatio: Number(e.target.value) || 0.7 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="pp-val" className="mb-1 block text-[11px] text-[#6B6962]">
                    Val Ratio
                  </label>
                  <input
                    id="pp-val"
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={0.35}
                    value={preprocess.valRatio}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, valRatio: Number(e.target.value) || 0.15 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="pp-test" className="mb-1 block text-[11px] text-[#6B6962]">
                    Test Ratio
                  </label>
                  <input
                    id="pp-test"
                    type="number"
                    step={0.05}
                    min={0.05}
                    max={0.35}
                    value={preprocess.testRatio}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, testRatio: Number(e.target.value) || 0.15 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label htmlFor="pp-seq" className="mb-1 block text-[11px] text-[#6B6962]">
                    Max Seq Length
                  </label>
                  <input
                    id="pp-seq"
                    type="number"
                    min={64}
                    max={8192}
                    step={64}
                    value={preprocess.maxSeqLength}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, maxSeqLength: Number(e.target.value) || 512 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="pp-vocab" className="mb-1 block text-[11px] text-[#6B6962]">
                    Vocab Limit
                  </label>
                  <input
                    id="pp-vocab"
                    type="number"
                    min={64}
                    max={65536}
                    value={preprocess.vocabLimit}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, vocabLimit: Number(e.target.value) || 4096 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div>
                  <label htmlFor="pp-minc" className="mb-1 block text-[11px] text-[#6B6962]">
                    Min Chars
                  </label>
                  <input
                    id="pp-minc"
                    type="number"
                    min={1}
                    max={500}
                    value={preprocess.minChars}
                    onChange={(e) =>
                      setPreprocess((p) => ({ ...p, minChars: Number(e.target.value) || 8 }))
                    }
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
              </div>

              {/* Validation & Tokenization Telemetry */}
              <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
                <div className="bg-[#FAF9F6] p-2.5 dark:bg-[#0D0F12]">
                  <div className="text-[10px] text-[#6B6962] dark:text-[#8E96A8]">Valid / Raw</div>
                  <div className="font-mono text-xs font-semibold tabular-nums">
                    {effectivePrepared.validRowCount} / {effectivePrepared.rawRowCount}
                  </div>
                </div>
                <div className="bg-[#FAF9F6] p-2.5 dark:bg-[#0D0F12]">
                  <div className="text-[10px] text-[#6B6962] dark:text-[#8E96A8]">Splits (Tr/Va/Te)</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                    {effectivePrepared.splitCounts.train} / {effectivePrepared.splitCounts.val} /{' '}
                    {effectivePrepared.splitCounts.test}
                  </div>
                </div>
                <div className="bg-[#FAF9F6] p-2.5 dark:bg-[#0D0F12]">
                  <div className="text-[10px] text-[#6B6962] dark:text-[#8E96A8]">Vocab / Tokens</div>
                  <div className="font-mono text-xs font-semibold tabular-nums">
                    {effectivePrepared.tokenizerStats.vocabSize} /{' '}
                    {effectivePrepared.tokenizerStats.totalTokens}
                  </div>
                </div>
                <div className="bg-[#FAF9F6] p-2.5 dark:bg-[#0D0F12]">
                  <div className="text-[10px] text-[#6B6962] dark:text-[#8E96A8]">Dataset Hash</div>
                  <div className="truncate font-mono text-[11px] font-semibold">
                    {effectivePrepared.datasetHash}
                  </div>
                </div>
              </div>

              {/* Top Token IDs */}
              {effectivePrepared.tokenizerStats.topTokens.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                    Top Vocabulary Tokens ({effectivePrepared.tokenizerStats.strategy}) · Avg{' '}
                    {effectivePrepared.tokenizerStats.avgTokensPerSample} tok/sample · Deduped{' '}
                    {effectivePrepared.removedDuplicates}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {effectivePrepared.tokenizerStats.topTokens.map((t) => (
                      <span
                        key={t.id}
                        className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-2 py-0.5 font-mono text-[10px] text-[#3A3936] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#D5DAE5]"
                      >
                        #{t.id} {t.token} ({t.count})
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Validation Issues */}
              {effectivePrepared.invalidIssues.length > 0 && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
                >
                  {effectivePrepared.invalidIssues.slice(0, 4).map((iss, idx) => (
                    <div key={`${iss.line}-${idx}`}>
                      Line {iss.line}: {iss.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EXPERIMENTS & MODEL VERSIONING */}
      {activeTab === 'experiments' && (
        <div className="space-y-5">
          <ExperimentsRegistryTable
            experiments={experiments}
            selectedRunId={selectedRun?.id ?? null}
            onSelectRun={(id) => {
              setSelectedRunId(id);
              setActiveTab('train');
            }}
            onDeleteRun={(id) => void handleDeleteRun(id)}
          />
          {selectedRun && (
            <TrainingRunInspector
              run={selectedRun}
              onOpenEvaluationEngine={onOpenEvaluationEngine}
            />
          )}
        </div>
      )}

      {/* TAB 4: PYTORCH / HF / ACCELERATE CODE EXPORT */}
      {activeTab === 'code' && (
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]">
              <button
                type="button"
                onClick={() => setCodeSubTab('pytorch')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  codeSubTab === 'pytorch'
                    ? 'bg-white text-[#141413] dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#5F5D57] dark:text-[#98A0B0]'
                }`}
              >
                train_pipeline.py
              </button>
              <button
                type="button"
                onClick={() => setCodeSubTab('accelerate')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  codeSubTab === 'accelerate'
                    ? 'bg-white text-[#141413] dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#5F5D57] dark:text-[#98A0B0]'
                }`}
              >
                accelerate_config.yaml
              </button>
              <button
                type="button"
                onClick={() => setCodeSubTab('axolotl')}
                className={`rounded-md px-3 py-1 text-xs font-medium ${
                  codeSubTab === 'axolotl'
                    ? 'bg-white text-[#141413] dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#5F5D57] dark:text-[#98A0B0]'
                }`}
              >
                axolotl.yaml
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadTextFile(`train_${pipeline}.py`, generatedPyTorchCode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Script</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile('accelerate_config.yaml', generatedAccelerateYaml)
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>accelerate_config.yaml</span>
              </button>
            </div>
          </div>

          <pre className="max-h-[460px] overflow-auto rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-4 font-mono text-[11px] leading-relaxed text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#D5DAE5]">
            {codeSubTab === 'pytorch'
              ? generatedPyTorchCode
              : codeSubTab === 'accelerate'
              ? generatedAccelerateYaml
              : generatedAxolotl}
          </pre>
        </div>
      )}
    </div>
  );
}
