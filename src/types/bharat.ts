export type WorkspaceView =
  | 'home'
  | 'chat'
  | 'research'
  | 'code'
  | 'image'
  | 'video'
  | 'audio'
  | 'documents'
  | 'agents'
  | 'models'
  | 'router'
  | 'training'
  | 'evaluation'
  | 'datasets'
  | 'knowledge'
  | 'personas'
  | 'analytics'
  | 'settings';

export type LocalEngineProvider = 'ollama' | 'vllm';

export type ModelFamily = 'Qwen' | 'Llama' | 'Mistral' | 'Gemma' | 'DeepSeek' | 'Other';

export type EcosystemDomain =
  | 'general'
  | 'reasoning'
  | 'coding'
  | 'vision'
  | 'image_gen'
  | 'video'
  | 'audio';

export type RouterTaskType =
  | 'text_general'
  | 'math_reasoning'
  | 'coding'
  | 'vision'
  | 'image_generation'
  | 'video_understanding'
  | 'video_generation'
  | 'audio_stt'
  | 'document_rag';

export type RouterEngineKind =
  | 'ollama'
  | 'vllm'
  | 'comfyui'
  | 'whisper'
  | 'ffmpeg_pipeline'
  | 'rag_llm';

export interface HardwareProfile {
  cpuModel: string;
  cpuCores: number;
  totalRamGb: number;
  freeRamGb: number;
  hasGpu: boolean;
  gpuName: string | null;
  vramTotalGb: number;
  vramFreeGb: number;
  platform: string;
  isSimulated?: boolean;
}

export interface ModelCapabilitySpec {
  id: string;
  name: string;
  family: ModelFamily | 'Flux / SDXL' | 'Wan / CogVideoX' | 'Whisper' | 'FFmpeg + VLM';
  engine: RouterEngineKind;
  parameters: string;
  supportedTasks: RouterTaskType[];
  minVramGb: number;
  minRamGb: number;
  requiresGpu: boolean;
  contextWindow: number;
  notes: string;
}

export interface HardwareFitResult {
  compatible: boolean;
  status: 'fit' | 'constrained' | 'incompatible';
  reason: string;
  requiredVramGb: number;
  requiredRamGb: number;
}

export interface CapabilityCheckResult {
  modelId: string;
  taskType: RouterTaskType;
  supported: boolean;
  supportedTasks: RouterTaskType[];
  reason: string;
}

export interface RouteCandidateEval {
  modelId: string;
  modelName: string;
  engine: RouterEngineKind;
  available: boolean;
  availabilityReason: string;
  capabilityCheck: CapabilityCheckResult;
  hardwareFit: HardwareFitResult;
  score: number;
  eligible: boolean;
}

export interface TaskDetectionResult {
  taskType: RouterTaskType;
  label: string;
  pipelineLabel: string;
  confidence: number;
  signals: string[];
}

export interface RouterPolicy {
  mode: 'auto' | 'manual';
  manualModelId: string | null;
  maxRetries: number;
  enforceCapabilityCheck: boolean;
  enforceHardwareCheck: boolean;
}

export interface RouterDecision {
  requestId: string;
  timestamp: number;
  mode: 'auto' | 'manual';
  detection: TaskDetectionResult;
  hardware: HardwareProfile;
  selectedModel: RouteCandidateEval | null;
  fallbackChain: RouteCandidateEval[];
  evaluatedCandidates: RouteCandidateEval[];
  manualOverrideApplied: boolean;
  manualOverrideRejectedReason?: string;
  canExecuteNow: boolean;
  summary: string;
}

export interface RouteAttemptRecord {
  attempt: number;
  modelId: string;
  engine: RouterEngineKind;
  status: 'success' | 'retryable_error' | 'fatal_error' | 'offline';
  durationMs: number;
  error?: string;
}

export interface RouterMetricRecord {
  id: string;
  timestamp: number;
  source: 'chat' | 'router_console' | 'media' | 'eval';
  taskType: RouterTaskType;
  mode: 'auto' | 'manual';
  selectedModel: string;
  engine: RouterEngineKind | 'local_tools';
  status: 'success' | 'degraded_tools_only' | 'failed' | 'rejected_capability' | 'offline';
  attempts: number;
  retries: number;
  latencyMs: number;
  hardwareStatus: HardwareFitResult['status'];
  capabilityVerified: boolean;
  error?: string;
}

export interface RouterMetricsSummary {
  totalRequests: number;
  successCount: number;
  degradedCount: number;
  failedCount: number;
  rejectedCapabilityCount: number;
  totalRetries: number;
  avgLatencyMs: number;
  byTask: Record<
    RouterTaskType,
    {
      count: number;
      successCount: number;
      avgLatencyMs: number;
    }
  >;
  byModel: Array<{
    model: string;
    count: number;
    successRate: number;
    avgLatencyMs: number;
    retries: number;
  }>;
}

export type CodeLanguage =
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'java'
  | 'cpp'
  | 'csharp'
  | 'sql'
  | 'html'
  | 'css';

export interface OpenWeightCatalogEntry {
  id: string;
  family: ModelFamily;
  tag: string;
  parameters: string;
  domains: EcosystemDomain[];
  quantizationHint: string;
  vramGb: number;
  summary: string;
}

export interface ModelTierIdMap {
  swift: string;
  core: string;
  reasoner: string;
  architect: string;
}

export type ModelTierId = 'swift' | 'core' | 'reasoner' | 'architect';

export interface ModelTier {
  id: ModelTierId;
  name: string;
  tagline: string;
  recommendedModel: string;
  fallbackFamily: string;
  latencyLabel: string;
  bestFor: string;
}

export const MODEL_TIERS: ModelTier[] = [
  {
    id: 'swift',
    name: 'Bharat Swift',
    tagline: 'Fast local small language model',
    recommendedModel: 'qwen2.5:3b',
    fallbackFamily: 'Llama-3.2-3B / Gemma-2-2B',
    latencyLabel: '3B–4B Local',
    bestFor: 'Quick Q&A, drafts, summaries, Indic translation',
  },
  {
    id: 'core',
    name: 'Bharat Core',
    tagline: 'Balanced open-weight coding & vision model',
    recommendedModel: 'qwen2.5-coder:7b',
    fallbackFamily: 'Mistral-7B / Gemma-2-9B / Llama-3.1-8B',
    latencyLabel: '7B–9B Local',
    bestFor: 'Programming, document QA, vision analysis',
  },
  {
    id: 'reasoner',
    name: 'Bharat Reasoner',
    tagline: 'Multi-step math & structured verification',
    recommendedModel: 'deepseek-r1:14b',
    fallbackFamily: 'Qwen2.5-14B / Mistral-Nemo-12B',
    latencyLabel: '12B–32B Reasoner',
    bestFor: 'Math proofs, debugging, planning, self-verification',
  },
  {
    id: 'architect',
    name: 'Bharat Architect',
    tagline: 'Flagship self-hosted open-weight model',
    recommendedModel: 'llama3.3:70b',
    fallbackFamily: 'DeepSeek-R1-70B / Qwen2.5-72B',
    latencyLabel: '70B+ Cluster',
    bestFor: 'System architecture, research, autonomous agents',
  },
];

export type IndicLanguage =
  | 'auto'
  | 'English'
  | 'Hindi (हिन्दी)'
  | 'Tamil (தமிழ்)'
  | 'Telugu (తెలుగు)'
  | 'Bengali (বাংলা)'
  | 'Marathi (मराठी)'
  | 'Gujarati (ગુજરાતી)'
  | 'Kannada (ಕನ್ನಡ)'
  | 'Malayalam (മലയാളം)';

export const INDIC_LANGUAGES: IndicLanguage[] = [
  'auto',
  'English',
  'Hindi (हिन्दी)',
  'Tamil (தமிழ்)',
  'Telugu (తెలుగు)',
  'Bengali (বাংলা)',
  'Marathi (मराठी)',
  'Gujarati (ગુજરાતી)',
  'Kannada (ಕನ್ನಡ)',
  'Malayalam (മലയാളം)',
];

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: 'image' | 'audio' | 'document' | 'code' | 'video';
  data: string;
  previewUrl?: string;
}

export interface GroundingSource {
  title: string;
  uri: string;
  snippet?: string;
  provider?: string;
  publishedDate?: string;
  lastUpdated?: string;
  freshness?: 'current' | 'recent' | 'historical' | 'undated';
}

export interface VisualChartDatum {
  label: string;
  value: number;
}

export interface ChatVisualAsset {
  id: string;
  kind: 'image' | 'chart';
  title: string;
  explanation: string;
  sourceLabel?: string;
  sourceUrl?: string;
  imageUrl?: string;
  chartType?: 'bar' | 'line';
  unit?: string;
  data?: VisualChartDatum[];
}

export interface RagCitation {
  chunkId: string;
  docId: string;
  docTitle: string;
  excerpt: string;
  score: number;
}

export interface AgentToolStep {
  id: string;
  tool:
    | 'model_router'
    | 'math_solver'
    | 'logic_verifier'
    | 'web_research'
    | 'knowledge_vault'
    | 'model_inference'
    | 'python_sandbox'
    | 'image_retrieval'
    | 'chart_builder'
    | 'visual_analysis'
    | 'audio_processor';
  input: string;
  outputSummary: string;
  durationMs: number;
  status: 'ok' | 'skipped' | 'error';
}

export interface VerifiableReasoningSummary {
  domain: EcosystemDomain;
  strategy: string;
  checks: string[];
  selfVerified: boolean;
  privateCoTRedacted: boolean;
}

export type ArtifactKind = 'html' | 'svg' | 'code' | 'markdown' | 'json';

export interface ArtifactItem {
  id: string;
  title: string;
  kind: ArtifactKind;
  language: string;
  content: string;
  messageId: string;
  conversationId: string;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  /** Concise verifiable summary only — private chain-of-thought is never exposed. */
  reasoningSummary?: VerifiableReasoningSummary;
  /** Deprecated legacy field kept optional for backward compatibility with stored chats. */
  thought?: string;
  createdAt: number;
  modelTierId?: ModelTierId;
  modelName?: string;
  attachments?: MessageAttachment[];
  groundingSources?: GroundingSource[];
  visualAssets?: ChatVisualAsset[];
  ragCitations?: RagCitation[];
  agentSteps?: AgentToolStep[];
  artifacts?: ArtifactItem[];
  error?: string;
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  personaId: string;
  modelTierId: ModelTierId;
  pinned?: boolean;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface KnowledgeChunk {
  id: string;
  docId: string;
  docTitle: string;
  index: number;
  text: string;
  embedding?: number[];
}

export interface KnowledgeDocument {
  id: string;
  title: string;
  category: string;
  content: string;
  charCount: number;
  chunkCount: number;
  embeddingStatus: 'indexed' | 'lexical-only' | 'indexing' | 'error';
  createdAt: number;
  chunks: KnowledgeChunk[];
}

export interface Persona {
  id: string;
  name: string;
  role: string;
  description: string;
  systemPrompt: string;
  defaultTierId: ModelTierId;
  defaultWebSearch: boolean;
  defaultAgentMode?: boolean;
  isBuiltIn?: boolean;
}

export interface ComposerToolsState {
  webSearch: boolean;
  agentMode: boolean;
  mathSolver: boolean;
  knowledgeRag: boolean;
  language: IndicLanguage;
}

export interface EngineHealthItem {
  id: 'ollama' | 'vllm' | 'comfyui' | 'whisper' | 'tts' | 'searxng' | 'trainer' | 'ffmpeg';
  name: string;
  capability: string;
  endpoint: string;
  online: boolean;
  detail: string;
  models?: string[];
}

export interface LocalModelEntry {
  name: string;
  provider: LocalEngineProvider;
  sizeBytes?: number;
  parameterSize?: string;
  quantization?: string;
  family?: string;
  modifiedAt?: string;
}

export interface FineTuneConfig {
  jobName: string;
  baseModel: string;
  baseParamsBillions: number;
  method: 'qlora-4bit' | 'lora-16bit' | 'full-sft' | 'dpo';
  loraRank: number;
  loraAlpha: number;
  learningRate: string;
  epochs: number;
  batchSize: number;
  seqLength: number;
  datasetJsonl: string;
}

export interface EvalCase {
  id: string;
  name: string;
  category: 'math' | 'coding' | 'reasoning' | 'knowledge';
  prompt: string;
  matchType: 'contains' | 'regex' | 'numeric';
  expected: string;
}

export interface EvalCaseResult {
  caseId: string;
  passed: boolean;
  output: string;
  latencyMs: number;
  error?: string;
}

export interface VideoProbeInfo {
  fileId: string;
  filename: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec: string;
  sizeBytes: number;
  streamUrl: string;
}

// --- Section 4: AI Intelligence Evaluation Engine Types ---

export type EvalDomainId =
  | 'mathematics'
  | 'logical_reasoning'
  | 'programming'
  | 'scientific_reasoning'
  | 'complex_problem_solving';

export type EvalSuiteType = 'quick_5' | 'extended_15' | 'custom';

export type EvalTriggerSource =
  | 'manual'
  | 'model_installed'
  | 'model_trained'
  | 'model_fine_tuned';

export type EvalExecutionMode = 'live_local_model' | 'submitted_answers';

export interface EvalRubricCriterion {
  id: string;
  label: string;
  maxPoints: number;
  kind: 'numeric' | 'regex' | 'keywords_any' | 'keywords_all';
  expectedNumber?: number;
  tolerance?: number;
  pattern?: string;
  keywords?: string[];
  explanation: string;
}

export interface EvalErrorPatternRule {
  pattern: string;
  category: 'factual' | 'logical' | 'mathematical' | 'complexity' | 'constraint';
  message: string;
  penaltyPoints?: number;
}

export interface EvalSandboxSpec {
  language: 'python' | 'javascript';
  maxSandboxPoints: number;
  functionName: string;
  harnessCode: string;
}

export interface EvalQuestion {
  id: string;
  domain: EvalDomainId;
  subtopic: string;
  difficulty: 'hard' | 'expert';
  title: string;
  prompt: string;
  referenceSolution: string;
  maxPoints: number;
  quickFiveDefault?: boolean;
  rubric: EvalRubricCriterion[];
  errorRules?: EvalErrorPatternRule[];
  sandbox?: EvalSandboxSpec;
}

export interface CustomBenchmarkSuite {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  bankVersion: string;
  questions: EvalQuestion[];
}

export interface EvalCodeSandboxOutcome {
  executed: boolean;
  language: 'python' | 'javascript';
  runtime: string;
  passedTests: number;
  totalTests: number;
  sandboxScore: number;
  maxSandboxPoints: number;
  testDetails: Array<{ name: string; passed: boolean; detail: string }>;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface EvalRubricCriterionResult {
  criterionId: string;
  label: string;
  awardedPoints: number;
  maxPoints: number;
  passed: boolean;
  detail: string;
}

export interface EvalErrorItem {
  questionId: string;
  domain: EvalDomainId;
  category: 'factual' | 'logical' | 'mathematical' | 'complexity' | 'constraint' | 'execution' | 'missing';
  message: string;
}

export interface EvalQuestionResult {
  questionId: string;
  domain: EvalDomainId;
  subtopic: string;
  title: string;
  prompt: string;
  modelResponse: string;
  referenceSolution: string;
  score: number;
  maxPoints: number;
  isCorrect: boolean;
  gradingMethod: 'objective_sandbox' | 'objective_numeric' | 'transparent_rubric' | 'not_executed';
  rubricBreakdown: EvalRubricCriterionResult[];
  sandboxResult?: EvalCodeSandboxOutcome;
  detectedErrors: EvalErrorItem[];
  durationMs: number;
  tokensGenerated?: number;
  tokensPerSec?: number;
}

export interface EvalDomainScore {
  domain: EvalDomainId;
  label: string;
  score: number;
  maxScore: number;
  questionsCount: number;
  correctCount: number;
  incorrectCount: number;
}

export interface IntelligenceEvalReport {
  id: string;
  modelName: string;
  modelVersion: string;
  provider: 'ollama' | 'vllm' | 'submitted_audit';
  suiteType: EvalSuiteType;
  suiteName: string;
  customSuiteId?: string;
  bankVersion: string;
  trigger: EvalTriggerSource;
  executionMode: EvalExecutionMode;
  status: 'completed' | 'offline_not_run';
  offlineReason?: string;
  evaluatedAt: number;
  durationMs: number;
  tokensPerSec: number | null;
  peakRamGb: number;
  peakVramGb: number | null;
  gpuName: string;
  overallScore: number;
  maxScore: number;
  correctCount: number;
  incorrectCount: number;
  totalQuestions: number;
  domainScores: EvalDomainScore[];
  questionResults: EvalQuestionResult[];
  errorAnalysis: EvalErrorItem[];
  methodologyNote: string;
}

export interface EvalAutoPolicy {
  autoEvalOnInstall: boolean;
  autoEvalOnTrain: boolean;
  autoEvalOnFineTune: boolean;
  defaultSuite: 'quick_5' | 'extended_15';
}

export interface ModelComparisonRow {
  domain: EvalDomainId;
  label: string;
  scoreA: number;
  scoreB: number;
  delta: number;
  maxScore: number;
}

export interface ModelComparisonSummary {
  reportA: IntelligenceEvalReport;
  reportB: IntelligenceEvalReport;
  overallDelta: number;
  speedDelta: number | null;
  ramDeltaGb: number;
  durationDeltaMs: number;
  domainRows: ModelComparisonRow[];
}

// --- Section 5: Custom Model Training Environment Types ---

export type TrainingPipelineType =
  | 'scratch_nn'
  | 'custom_embedding'
  | 'pretrained_finetune';

export type FineTuneAdapterMethod = 'qlora-4bit' | 'lora-16bit' | 'dora' | 'full-sft' | 'dpo';

export type PretrainedModality = 'language' | 'multimodal_vision';

export interface TrainingHardwareRuntime {
  cpuModel: string;
  cpuCores: number;
  totalRamGb: number;
  freeRamGb: number;
  hasNvidiaGpu: boolean;
  gpuName: string | null;
  vramTotalGb: number;
  pythonVersion: string | null;
  packages: {
    torch: string | null;
    transformers: string | null;
    datasets: string | null;
    peft: string | null;
    accelerate: string | null;
    bitsandbytes: string | null;
  };
  trainerWorkerConfigured: boolean;
  recommendedAccelerator: 'cuda' | 'cpu_fallback';
}

export interface DatasetPreprocessConfig {
  lowercase: boolean;
  normalizeUnicode: boolean;
  deduplicate: boolean;
  stripHtml: boolean;
  minChars: number;
  maxSeqLength: number;
  vocabLimit: number;
  trainRatio: number;
  valRatio: number;
  testRatio: number;
  seed: number;
}

export interface DatasetValidationIssue {
  line: number;
  reason: string;
}

export interface TokenizerStats {
  strategy: 'bpe_subword_approx' | 'word_vocab_builder';
  vocabSize: number;
  totalTokens: number;
  avgTokensPerSample: number;
  maxTokensInSample: number;
  truncatedSamples: number;
  topTokens: Array<{ token: string; count: number; id: number }>;
}

export interface PreparedDatasetResult {
  pipeline: TrainingPipelineType;
  datasetName: string;
  datasetHash: string;
  rawRowCount: number;
  validRowCount: number;
  removedDuplicates: number;
  filteredShortRows: number;
  invalidIssues: DatasetValidationIssue[];
  splitCounts: {
    train: number;
    val: number;
    test: number;
  };
  labelClasses?: string[];
  tokenizerStats: TokenizerStats;
  samplePreview: Array<Record<string, unknown>>;
}

export interface FeasibilityCheckResult {
  allowed: boolean;
  blockedReason?: string;
  severity: 'ok' | 'warning' | 'blocked_frontier_scale';
  estimatedVramGb: number;
  estimatedRamGb: number;
  recommendedInfra: string;
  notes: string[];
}

export interface TrainingJobConfig {
  experimentName: string;
  modelVersion: string;
  pipeline: TrainingPipelineType;
  seed: number;
  acceleratorPreference: 'auto_gpu_with_cpu_fallback' | 'gpu_required' | 'cpu_only';
  epochs: number;
  batchSize: number;
  learningRate: number;
  weightDecay: number;
  warmupRatio: number;
  maxSeqLength: number;
  checkpointEveryEpoch: boolean;
  // Scratch NN specific
  scratchArchitecture?: 'mlp_classifier' | 'char_tiny_lm';
  hiddenDim?: number;
  numLayers?: number;
  activation?: 'relu' | 'tanh' | 'gelu';
  dropout?: number;
  // Custom Embedding specific
  embeddingDim?: number;
  embeddingLoss?: 'infonce_cosine' | 'triplet_margin';
  temperature?: number;
  // Pretrained LLM / Multimodal specific
  baseModel?: string;
  baseParamsBillions?: number;
  modality?: PretrainedModality;
  adapterMethod?: FineTuneAdapterMethod;
  loraRank?: number;
  loraAlpha?: number;
  gradientAccumulationSteps?: number;
  bf16?: boolean;
  gradientCheckpointing?: boolean;
  useAccelerate?: boolean;
  // Preprocessing & dataset
  datasetName: string;
  rawDatasetText: string;
  preprocess: DatasetPreprocessConfig;
}

export interface TrainingEpochMetric {
  epoch: number;
  step: number;
  trainLoss: number;
  valLoss: number;
  primaryMetricName: string;
  primaryMetricValue: number;
  learningRate: number;
  durationMs: number;
}

export interface TrainingCheckpoint {
  id: string;
  label: string;
  epoch: number;
  valLoss: number;
  primaryMetric: number;
  isBest: boolean;
  sizeBytes: number;
  createdAt: number;
  artifactFilename: string;
}

export interface TrainingTestEvaluation {
  evaluatedAt: number;
  testSamples: number;
  testLoss: number;
  metricName: string;
  metricValue: number;
  notes: string;
  samplePredictions: Array<{
    input: string;
    expected: string;
    predicted: string;
    score: number;
  }>;
}

export interface TrainingExperimentRun {
  id: string;
  experimentName: string;
  modelVersion: string;
  pipeline: TrainingPipelineType;
  status: 'completed' | 'prepared_for_gpu' | 'blocked_frontier_scale' | 'failed';
  statusMessage: string;
  createdAt: number;
  completedAt: number;
  durationMs: number;
  deviceUsed: string;
  acceleratorMode: 'cuda' | 'cpu_fallback' | 'gpu_export_only' | 'blocked';
  frameworks: string[];
  seed: number;
  datasetName: string;
  datasetHash: string;
  configHash: string;
  splitCounts: { train: number; val: number; test: number };
  vocabSize: number;
  parametersCount: number;
  epochMetrics: TrainingEpochMetric[];
  checkpoints: TrainingCheckpoint[];
  testEvaluation?: TrainingTestEvaluation;
  feasibility: FeasibilityCheckResult;
  configSnapshot: Omit<TrainingJobConfig, 'rawDatasetText'>;
  autoEvalReportId?: string;
}

// --- Section 6: Advanced RAG & Knowledge Engine Types ---

export type RagFileFormat = 'pdf' | 'docx' | 'txt' | 'csv' | 'xlsx' | 'md' | 'html';

export type RagVisibility = 'public' | 'organization' | 'private' | 'restricted';

export type RagSearchMode = 'hybrid' | 'vector' | 'lexical';

export type RagChunkStrategy = 'recursive_semantic' | 'sentence_window' | 'fixed_tokens';

export type RagVectorBackend = 'faiss_hnsw' | 'chromadb' | 'postgresql_hybrid';

export type RagEmbeddingModelId =
  | 'BAAI/bge-base-en-v1.5'
  | 'BAAI/bge-m3'
  | 'intfloat/multilingual-e5-large'
  | 'sentence-transformers/all-MiniLM-L6-v2';

export type RagRerankerModelId =
  | 'BAAI/bge-reranker-v2-m3'
  | 'cross-encoder/ms-marco-MiniLM-L-6-v2'
  | 'none';

export interface RagKnowledgeBase {
  id: number;
  ownerUid: string;
  name: string;
  description: string;
  embeddingModel: RagEmbeddingModelId;
  vectorBackend: RagVectorBackend;
  rerankerModel: RagRerankerModelId;
  defaultVisibility: RagVisibility;
  documentCount?: number;
  chunkCount?: number;
  createdAt: string;
}

export interface RagDocumentRecord {
  id: number;
  kbId: number;
  ownerUid: string;
  ownerEmail: string;
  title: string;
  filename: string;
  fileFormat: RagFileFormat;
  category: string;
  department: string;
  tags: string[];
  visibility: RagVisibility;
  allowedEmails: string[];
  rawCharCount: number;
  cleanCharCount: number;
  chunkCount: number;
  contentHash: string;
  embeddingModel: string;
  embeddingDim: number;
  indexStatus: string;
  createdAt: string;
}

export interface RagChunkRecord {
  id: number | string;
  documentId: number;
  kbId: number;
  docTitle: string;
  filename: string;
  fileFormat: RagFileFormat;
  category: string;
  department: string;
  tags: string[];
  visibility: RagVisibility;
  ownerUid: string;
  ownerEmail: string;
  allowedEmails: string[];
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageOrSection: string;
  embedding: number[];
  embeddingProvider: string;
}

export interface RagMetadataFilter {
  kbId?: number | null;
  fileFormats?: RagFileFormat[];
  category?: string;
  department?: string;
  tag?: string;
  visibility?: RagVisibility | 'all';
}

export interface RagPipelineStageMetric {
  stage:
    | 'Upload'
    | 'Extract'
    | 'Clean'
    | 'Chunk'
    | 'Embed'
    | 'Index'
    | 'Retrieve'
    | 'Rerank'
    | 'Generate'
    | 'Verify';
  status: 'completed' | 'skipped' | 'degraded';
  durationMs: number;
  detail: string;
}

export interface RagRetrievedHit {
  citationNumber: number;
  chunkId: number | string;
  documentId: number;
  docTitle: string;
  filename: string;
  fileFormat: RagFileFormat;
  category: string;
  department: string;
  visibility: RagVisibility;
  pageOrSection: string;
  content: string;
  tokenCount: number;
  vectorScore: number;
  bm25Score: number;
  hybridScore: number;
  rerankScore: number | null;
  preRerankRank: number;
  postRerankRank: number;
  rankDelta: number;
  includedInContext: boolean;
}

export interface RagClaimVerification {
  claim: string;
  citedIndices: number[];
  status: 'supported' | 'partial' | 'unsupported';
  overlapScore: number;
  reason: string;
}

export interface RagVerificationReport {
  overallScore: number;
  supportedClaims: number;
  partialClaims: number;
  unsupportedClaims: number;
  invalidCitationRefs: number[];
  claims: RagClaimVerification[];
  summary: string;
}

export interface RagPipelineRunResult {
  query: string;
  searchMode: RagSearchMode;
  rerankerEnabled: boolean;
  rerankerModel: string;
  embeddingModel: string;
  vectorBackend: string;
  generationMode: 'local_llm' | 'extractive_grounded_fallback';
  generationModel: string;
  answer: string;
  contextTokensUsed: number;
  maxContextTokens: number;
  totalCandidateChunks: number;
  permittedChunksCount: number;
  blockedByPermissionCount: number;
  filteredOutByMetadataCount: number;
  hits: RagRetrievedHit[];
  verification: RagVerificationReport;
  stages: RagPipelineStageMetric[];
  totalLatencyMs: number;
}

export interface RagQueryLogItem {
  id: number;
  kbId: number | null;
  queryText: string;
  searchMode: RagSearchMode;
  rerankerEnabled: boolean;
  citationsCount: number;
  verificationScore: number;
  latencyMs: number;
  createdAt: string;
}

// ============================================================================
// Section 7: AI Agent Orchestration Framework Types
// ============================================================================

export type AgentExecutionMode = 'single' | 'multi';

export type AgentRoleId =
  | 'orchestrator'
  | 'researcher'
  | 'analyst'
  | 'coder'
  | 'reviewer';

export type AgentToolName =
  | 'memory_recall'
  | 'web_research'
  | 'file_list'
  | 'file_read'
  | 'file_write'
  | 'file_delete'
  | 'code_execute'
  | 'data_analyze'
  | 'report_generate'
  | 'memory_store';

export type AgentRiskLevel = 'safe' | 'external' | 'destructive';

export type AgentStepStatus =
  | 'pending'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'recovered'
  | 'rejected'
  | 'failed'
  | 'skipped';

export type AgentRunStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'completed'
  | 'completed_with_recovery'
  | 'failed'
  | 'cancelled';

export interface AgentApprovalGatePolicy {
  gateExternalActions: boolean;
  gateFileWrites: boolean;
  gateDestructiveActions: boolean;
}

export interface AgentApprovalDecision {
  decision: 'approved' | 'rejected';
  decidedBy: string;
  decidedAt: string;
  note?: string;
}

export interface AgentRecoveryEvent {
  attempt: number;
  strategy: 'retry_backoff' | 'fallback_tool' | 'manual_retry' | 'skip_step';
  errorMessage: string;
  outcome: 'recovered' | 'failed' | 'skipped';
  timestamp: string;
  detail: string;
}

export interface AgentStepRecord {
  id: string;
  order: number;
  title: string;
  agentRole: AgentRoleId;
  agentName: string;
  tool: AgentToolName;
  riskLevel: AgentRiskLevel;
  requiresApproval: boolean;
  approvalReason?: string;
  approvalDecision?: AgentApprovalDecision;
  input: Record<string, unknown>;
  status: AgentStepStatus;
  attempts: number;
  maxRetries: number;
  durationMs: number;
  outputSummary?: string;
  outputData?: Record<string, unknown>;
  error?: string;
  recoveryEvents: AgentRecoveryEvent[];
  simulateTransientFailure?: boolean;
  startedAt?: string;
  completedAt?: string;
}

export interface AgentCollaborationMessage {
  id: string;
  fromRole: AgentRoleId;
  toRole: AgentRoleId;
  summary: string;
  stepId: string;
  timestamp: string;
}

export type AgentMemoryKind = 'episodic' | 'semantic' | 'procedural';

export interface AgentMemoryItem {
  id: string;
  kind: AgentMemoryKind;
  scope: string;
  agentRole: AgentRoleId;
  key: string;
  content: string;
  tags: string[];
  createdAt: string;
  relevanceScore?: number;
}

export interface AgentWorkspaceFile {
  name: string;
  sizeBytes: number;
  updatedAt: string;
  format: string;
  preview: string;
}

export type AgentScheduleCadence =
  | 'every_5m'
  | 'every_15m'
  | 'hourly'
  | 'daily'
  | 'weekly';

export interface AgentScheduleItem {
  id: string;
  name: string;
  goal: string;
  mode: AgentExecutionMode;
  cadence: AgentScheduleCadence;
  enabled: boolean;
  requireApproval: boolean;
  lastRunId?: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  runCount: number;
  createdAt: string;
}

export interface AgentDataColumnStat {
  name: string;
  type: 'numeric' | 'categorical';
  nonNullCount: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  stdDev?: number;
  outlierCount?: number;
  topValues?: Array<{ value: string; count: number }>;
}

export interface AgentDataAnalysisSummary {
  format: 'csv' | 'json';
  rowCount: number;
  columnCount: number;
  columns: AgentDataColumnStat[];
  anomalies: string[];
  markdownTable: string;
}

export interface AgentRunRecord {
  id: string;
  mode: AgentExecutionMode;
  goal: string;
  status: AgentRunStatus;
  modelName: string;
  scheduleId?: string;
  approvalPolicy: AgentApprovalGatePolicy;
  steps: AgentStepRecord[];
  handoffs: AgentCollaborationMessage[];
  finalReportMarkdown: string;
  artifactsCreated: string[];
  recalledMemoryIds: string[];
  totalDurationMs: number;
  recoveryCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AgentMonitoringMetrics {
  totalRuns: number;
  completedRuns: number;
  awaitingApprovalRuns: number;
  failedRuns: number;
  recoveredRuns: number;
  totalStepsExecuted: number;
  totalRecoveries: number;
  approvalPassRate: number;
  avgRunDurationMs: number;
  byTool: Array<{
    tool: AgentToolName;
    calls: number;
    failures: number;
    recoveries: number;
    avgMs: number;
  }>;
  byRole: Array<{
    role: AgentRoleId;
    name: string;
    steps: number;
    completed: number;
  }>;
}

export interface AgentSystemState {
  runs: AgentRunRecord[];
  memories: AgentMemoryItem[];
  schedules: AgentScheduleItem[];
  files: AgentWorkspaceFile[];
  metrics: AgentMonitoringMetrics;
  searchProviderLabel: string;
}

/* ============================================================================
 * SECTION 8, 9 & 10: PERFORMANCE, OPTIMIZATION, DATASETS, RESEARCH, DOCS & SETTINGS
 * ============================================================================ */

export type QuantizationScheme =
  | 'FP16'
  | 'Q8_0'
  | 'Q6_K'
  | 'Q4_K_M'
  | 'AWQ-4bit'
  | 'GPTQ-4bit'
  | 'NF4';

export interface OptimizationProfile {
  quantization: QuantizationScheme;
  kvCacheEnabled: boolean;
  kvCacheMaxGb: number;
  continuousBatching: boolean;
  maxBatchSize: number;
  modelCachingEnabled: boolean;
  modelKeepAliveMinutes: number;
  flashAttention: boolean;
  gpuMemoryUtilization: number; // 0.50 - 0.95
  cpuOffloadLayers: number;
  streamingEnabled: boolean;
  asyncConcurrency: number;
  updatedAt: string;
  autoTunedFor?: string;
}

export interface OptimizationImpactEstimate {
  estimatedVramGb7B: number;
  estimatedSpeedupPct: number;
  memorySavingsPct: number;
  recommendedBackend: 'vLLM (PagedAttention)' | 'Ollama (GGUF)' | 'llama.cpp (CPU/Hybrid)';
  hardwareNotes: string[];
}

export interface PerformanceMetricSample {
  id: string;
  timestamp: number;
  endpoint: string;
  modelId: string;
  engine: string;
  ttftMs: number;
  totalTimeMs: number;
  tokensGenerated: number;
  tokensPerSecond: number;
  modelLoadMs: number;
  queueDepthAtStart: number;
  status: 'ok' | 'error' | 'aborted';
  error?: string;
}

export interface HardwareTelemetrySnapshot {
  timestamp: number;
  cpuModel: string;
  cpuCores: number;
  cpuUtilizationPct: number;
  ramUsedGb: number;
  ramTotalGb: number;
  ramUtilizationPct: number;
  gpuAvailable: boolean;
  gpuName: string | null;
  gpuUtilizationPct: number;
  gpuVramUsedGb: number;
  gpuVramTotalGb: number;
  activeQueueLength: number;
  loadedModelsCached: number;
}

export interface PerformanceAggregates {
  totalRequests: number;
  avgTtftMs: number;
  p95TtftMs: number;
  avgTotalTimeMs: number;
  avgTokensPerSecond: number;
  avgModelLoadMs: number;
  currentQueueLength: number;
  failureRatePct: number;
  requestsPerMinute: number;
}

export interface PerformanceDashboardState {
  hardware: HardwareTelemetrySnapshot;
  aggregates: PerformanceAggregates;
  optimization: OptimizationProfile;
  impact: OptimizationImpactEstimate;
  recentSamples: PerformanceMetricSample[];
}

export interface ManagedDatasetRecord {
  id: string;
  name: string;
  description: string;
  format: 'jsonl' | 'csv' | 'txt';
  pipelineType: TrainingPipelineType;
  rowCount: number;
  validRows: number;
  duplicateRows: number;
  avgTokensPerRow: number;
  sizeBytes: number;
  trainCount: number;
  valCount: number;
  testCount: number;
  sampleRows: string[];
  rawContent: string;
  createdAt: string;
}

export interface DeepResearchFinding {
  title: string;
  uri: string;
  provider: string;
  snippet: string;
  subQuery: string;
}

export interface DeepResearchReport {
  id: string;
  query: string;
  depth: 'quick' | 'standard' | 'comprehensive';
  subQueries: string[];
  findings: DeepResearchFinding[];
  synthesisMarkdown: string;
  durationMs: number;
  createdAt: string;
}

export interface DocumentIntelligenceResult {
  filename: string;
  format: RagFileFormat;
  rawCharCount: number;
  cleanCharCount: number;
  wordCount: number;
  chunkCount: number;
  readingMinutes: number;
  summary: string;
  keyPoints: string[];
  entities: string[];
  qaAnswer?: string;
  extractedPreview: string;
  csvStats?: AgentDataAnalysisSummary;
}

export interface RuntimeEngineSettings {
  ollamaUrl: string;
  vllmUrl: string;
  comfyUrl: string;
  whisperUrl: string;
  ttsUrl: string;
  searxngUrl: string;
  trainerUrl: string;
  defaultTemperature: number;
  defaultMaxTokens: number;
}

export interface BackendModuleNode {
  path: string;
  category: string;
  role: string;
  fileCount: number;
  files: string[];
}

export interface BackendArchitectureSummary {
  framework: string;
  runtimeStack: string[];
  totalPythonFiles: number;
  modules: BackendModuleNode[];
}

/* ============================================================================
 * SECTION 11, 12, 13, 14, 15: DATABASE, SECURITY, HARDWARE & DEPLOYMENT TYPES
 * ============================================================================ */

export interface MachineHardwareSpecsView {
  osPlatform: string;
  osRelease: string;
  osDistro: string;
  arch: string;
  pythonVersion: string | null;
  nodeVersion: string;
  cpuModel: string;
  cpuCores: number;
  totalRamGb: number;
  freeRamGb: number;
  diskTotalGb: number;
  diskAvailableGb: number;
  gpuModel: string | null;
  gpuVramGb: number;
  cudaVersion: string | null;
  gitInitialized: boolean;
}

export interface HardwareArchitecturePlanView {
  tier: 'cpu-compact' | 'single-gpu-12gb' | 'single-gpu-24gb' | 'multi-gpu-enterprise';
  headline: string;
  recommendedLlmEngine: string;
  recommendedModels: Array<{
    role: string;
    modelId: string;
    quantization: string;
    license: string;
    estimatedMemoryGb: number;
    requiresExplicitConsent: boolean;
  }>;
  trainingStrategy: string;
  mediaPipelineMode: string;
  warnings: string[];
}

export interface DatabaseTableStatus {
  table: string;
  label: string;
  group: string;
  exists: boolean;
  columnCount: number;
  rowEstimate: number;
}

export interface DatabaseInspectionView {
  engine: string;
  connected: boolean;
  totalTables: number;
  requiredTablesVerified: number;
  foreignKeyCount: number;
  alembicMigrationFile: string;
  tables: DatabaseTableStatus[];
}

export interface SecurityAuditLogItem {
  id: number;
  actorUid: string | null;
  actorEmail: string;
  category: string;
  severity: 'info' | 'warn' | 'critical';
  action: string;
  resource: string;
  ipAddress: string;
  details: Record<string, unknown>;
  createdAt: number;
}

export interface SecurityOverviewResponse {
  secrets: {
    jwtSource: 'env' | 'ephemeral-memory';
    postgresConfigured: boolean;
    firebaseAdminConfigured: boolean;
    zeroPaidInferenceApis: boolean;
  };
  policies: {
    passwordHashing: string;
    jwtAlgorithm: string;
    rbacRoles: string[];
    rateLimitApiPerMin: number;
    rateLimitAuthPerMin: number;
    maxUploadLimitsMb: Record<string, number>;
    sandboxIsolated: boolean;
    promptInjectionGuardActive: boolean;
  };
  auditLogs: SecurityAuditLogItem[];
}

export interface PromptInjectionTestResult {
  safe: boolean;
  riskScore: number;
  severity: 'low' | 'medium' | 'high' | 'critical';
  matchedPatterns: string[];
  recommendedAction: 'allow' | 'warn_and_isolate' | 'block';
  sanitizedPrompt: string;
}

export interface UploadGuardTestResult {
  valid: boolean;
  sanitizedFilename: string;
  maxAllowedBytes: number;
  detectedSignature: string | null;
  errors: string[];
}

export interface DeploymentReadinessView {
  artifacts: Array<{
    id: string;
    target: string;
    filePath: string;
    exists: boolean;
    summary: string;
  }>;
  phases: Array<{
    phase: number;
    title: string;
    status: 'verified' | 'ready';
    evidence: string;
  }>;
  acceptanceCriteria: Array<{
    criterion: string;
    verified: boolean;
    module: string;
  }>;
  offlineCapable: boolean;
}






