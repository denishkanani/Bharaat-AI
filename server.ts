import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  AgentToolStep,
  CodeLanguage,
  EvalCase,
  FineTuneConfig,
  GroundingSource,
} from './src/types/bharat.ts';
import { solveMathFromPrompt } from './src/utils/mathEngine.ts';
import { evaluateCaseOutput } from './src/utils/mlOpsLogic.ts';
import {
  buildVerifiableReasoningSummary,
  redactPrivateChainOfThought,
  verifyLogicalStatement,
} from './src/utils/modelOrchestrator.ts';
import { analyzeUserQuestion } from './src/utils/universalUnderstanding.ts';
import {
  clearRouterMetrics,
  executeCentralRoute,
  getCentralRouterState,
  getRouterPolicy,
  inspectCentralRoute,
  recordRouterMetric,
  updateRouterPolicy,
} from './src/server/routerEngine.ts';
import type {
  EcosystemDomain,
  EvalAutoPolicy,
  EvalDomainId,
  EvalExecutionMode,
  EvalSuiteType,
  EvalTriggerSource,
  HardwareProfile,
  RouterPolicy,
  RouterTaskType,
} from './src/types/bharat.ts';
import {
  createCustomBenchmarkSuite,
  deleteCustomBenchmarkSuite,
  deleteEvalReport,
  getIntelligenceEvalState,
  runIntelligenceEvaluation,
  triggerAutoEvaluationIfEnabled,
  updateEvalAutoPolicy,
} from './src/server/evalRunner.ts';
import {
  deleteTrainingExperiment,
  exportTrainingRunBundle,
  inferWithTrainedRun,
  listTrainingExperiments,
  prepareDatasetServer,
  probeTrainingRuntime,
  startTrainingExperiment,
} from './src/server/trainingEngine.ts';
import type {
  DatasetPreprocessConfig,
  RagChunkRecord,
  RagChunkStrategy,
  RagEmbeddingModelId,
  RagMetadataFilter,
  RagRerankerModelId,
  RagSearchMode,
  RagVectorBackend,
  RagVisibility,
  TrainingJobConfig,
  TrainingPipelineType,
} from './src/types/bharat.ts';
import { optionalAuth, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  addAgentMemory,
  cancelAgentRun,
  createAgentSchedule,
  decideAgentApproval,
  deleteAgentMemory,
  deleteAgentSchedule,
  deleteWorkspaceFile,
  getAgentSystemState,
  readWorkspaceFile,
  recoverAgentRunStep,
  startAgentRun,
  toggleAgentSchedule,
  triggerScheduledTask,
  writeWorkspaceFile,
} from './src/server/agentOrchestrator.ts';
import {
  createKnowledgeBasePg,
  deleteDocumentPg,
  deleteKnowledgeBasePg,
  executeRagQueryPg,
  extractAndChunkLocalPreview,
  getRagStatePg,
  ingestDocumentToPg,
  runRetrievalPipelineCore,
  updateDocumentPermissionsPg,
} from './src/server/ragService.ts';
import {
  buildComfyWorkflowJson,
  dispatchFineTuneToLocalWorker,
  embedWithLocalOllama,
  getEngineConfig,
  probeAllEngines,
  selectActiveLocalModel,
  updateRuntimeEngineSettings,
  type ComfyPipelineMode,
} from './src/server/localInference.ts';
import { generateBuiltinLocalAnswer } from './src/server/localBuiltinResponder.ts';
import {
  clearPerformanceSamples,
  enterInferenceQueue,
  getOptimizationProfile,
  getOrTrackModelLoadMs,
  getPerformanceDashboardState,
  leaveInferenceQueue,
  recordPerformanceSample,
  runAutoOptimizeForHardware,
  updateOptimizationProfile,
} from './src/server/performanceMonitor.ts';
import {
  analyzeDocumentIntelligence,
  createManagedDataset,
  deleteManagedDataset,
  inspectBackendArchitecture,
  listManagedDatasets,
  runDeepResearch,
} from './src/server/platformServices.ts';
import { researchOpenWeb } from './src/server/openResearch.ts';
import { executeCodeInSandbox } from './src/server/codeSandbox.ts';
import {
  apiRateLimitMiddleware,
  getClientIp,
  getSecretManagementStatus,
  inspectDeploymentAndReadiness,
  inspectPostgresDatabaseLive,
  listAuditLogs,
  loginLocalUser,
  probeRealMachineHardware,
  recordAuditLog,
  registerLocalUser,
} from './src/server/securityService.ts';
import {
  scanPromptForInjection,
  validateFileUpload,
} from './src/utils/securityCore.ts';
import {
  denoiseAudioWithFfmpeg,
  detectVideoScenes,
  editVideoWithFfmpeg,
  extractAudioTrack,
  extractKeyframes,
  generateSampleClip,
  mergeVideosWithTransition,
  muxSubtitlesIntoVideo,
  replaceVideoAudioTrack,
  resolveSafeMediaPath,
  saveUploadedVideo,
  splitVideoIntoScenes,
  type VideoTransitionType,
} from './src/server/ffmpegMedia.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface IncomingAttachment {
  name?: string;
  mimeType?: string;
  kind?: string;
  data?: string;
}

interface IncomingMessage {
  role?: string;
  content?: string;
  attachments?: IncomingAttachment[];
}

const SAFE_MODEL_NAME_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;

function mapRouterTaskToDomain(taskType: RouterTaskType): EcosystemDomain {
  if (taskType === 'math_reasoning') return 'reasoning';
  if (taskType === 'coding') return 'coding';
  if (taskType === 'vision') return 'vision';
  if (taskType === 'image_generation') return 'image_gen';
  if (taskType === 'video_understanding' || taskType === 'video_generation') return 'video';
  if (taskType === 'audio_stt') return 'audio';
  return 'general';
}

function formatLocalOfflineAnswer(params: {
  mathResult: { expression: string; formattedAnswer: string } | null;
  logicResult: { detected: boolean; conclusion: string; verificationSteps: string[] };
  routeSummary: string;
  capabilityRejectedReason?: string;
  sources: GroundingSource[];
  ragSummary?: string;
}): string {
  const sections: string[] = [];

  if (params.capabilityRejectedReason) {
    sections.push(
      `### Capability Mismatch Blocked by Model Router\n${params.capabilityRejectedReason}\n\nSwitch the header model selector to **Auto Model Router** or pick a model verified for this task in **Model Router**.`
    );
  }

  if (params.mathResult) {
    sections.push(
      `### Deterministic Local Math Engine Result\n- **Expression**: \`${params.mathResult.expression}\`\n- **Exact Result**: **${params.mathResult.formattedAnswer}**`
    );
  }

  if (params.logicResult.detected) {
    sections.push(
      `### Deterministic Logical Verification\n${params.logicResult.conclusion}\n${params.logicResult.verificationSteps
        .map((s) => `- ${s}`)
        .join('\n')}`
    );
  }

  if (params.sources.length > 0) {
    const list = params.sources
      .map((s, idx) => `${idx + 1}. **[${s.title}](${s.uri})**${s.snippet ? ` — ${s.snippet}` : ''}`)
      .join('\n');
    sections.push(`### Open Web & Scientific Retrieval Results\n${list}`);
  }

  if (params.ragSummary) {
    sections.push(`### Matched Local Knowledge Vault Passages\n${params.ragSummary}`);
  }

  if (!params.capabilityRejectedReason) {
    sections.push(
      `### Local Open-Weight Engine Status\n**Central Router Decision**: ${params.routeSummary}\n\nNo live local open-weight LLM server (**Ollama** at \`${
        getEngineConfig().ollamaUrl
      }\` or **vLLM** at \`${
        getEngineConfig().vllmUrl
      }\`) is currently reachable. Per Bharat AI's sovereign policy, **no paid third-party AI API is substituted**.\n\n**To activate full local streaming chat, reasoning, coding, and vision:**\n1. Install & start Ollama (\`ollama serve\`) and pull an open-weight model (e.g. \`ollama pull qwen2.5-coder:7b\`, \`ollama pull llama3.2:3b\`, \`ollama pull mistral-nemo:12b\`, \`ollama pull gemma2:9b\`, or \`ollama pull deepseek-r1:14b\`).\n2. Or open **Model Registry** to download the complete \`docker-compose.yml\` for Ollama, ComfyUI, Faster-Whisper, Kokoro-TTS, and SearXNG.`
    );
  }

  return sections.join('\n\n');
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(express.json({ limit: '28mb' }));
  app.use('/api', apiRateLimitMiddleware);

  app.get('/api/health', async (_req: Request, res: Response) => {
    const status = await probeAllEngines();
    res.json({
      ok: true,
      service: 'Bharat AI (Self-Hosted Open-Weight Platform)',
      paidThirdPartyApisUsed: false,
      onlineEngines: status.engines.filter((e) => e.online).map((e) => e.id),
      installedModelsCount: status.models.length,
    });
  });

  // Live Engine Health & Installed Open-Weight Models
  app.get('/api/engines/status', async (_req: Request, res: Response) => {
    try {
      const status = await probeAllEngines();
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Status probe failed' });
    }
  });

  // Central Intelligent Model Router Endpoints
  app.get('/api/router/state', async (req: Request, res: Response) => {
    try {
      const refresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
      const state = await getCentralRouterState(refresh);
      res.json(state);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load router state' });
    }
  });

  app.post('/api/router/policy', (req: Request, res: Response) => {
    const patch = (req.body ?? {}) as Partial<RouterPolicy>;
    const updated = updateRouterPolicy(patch);
    res.json({ policy: updated });
  });

  app.post('/api/router/inspect', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.slice(0, 4000) : '';
      const attachments = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 8) : [];
      const knowledgeRagEnabled = Boolean(req.body?.knowledgeRagEnabled);
      const policyOverride = req.body?.policyOverride as Partial<RouterPolicy> | undefined;
      const hardwareOverride = req.body?.hardwareOverride as HardwareProfile | undefined;

      const result = await inspectCentralRoute({
        input: { prompt, attachments, knowledgeRagEnabled },
        policyOverride,
        hardwareOverride,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Route inspection failed' });
    }
  });

  app.post('/api/router/execute', async (req: Request, res: Response) => {
    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.slice(0, 4000) : '';
      const attachments = Array.isArray(req.body?.attachments) ? req.body.attachments.slice(0, 8) : [];
      const knowledgeRagEnabled = Boolean(req.body?.knowledgeRagEnabled);
      const policyOverride = req.body?.policyOverride as Partial<RouterPolicy> | undefined;
      const hardwareOverride = req.body?.hardwareOverride as HardwareProfile | undefined;

      const result = await executeCentralRoute({
        input: { prompt, attachments, knowledgeRagEnabled },
        policyOverride,
        hardwareOverride,
        source: 'router_console',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Route execution failed' });
    }
  });

  app.delete('/api/router/metrics', (_req: Request, res: Response) => {
    clearRouterMetrics();
    res.json({ ok: true });
  });

  // Pull open-weight model via local Ollama daemon (SSE progress)
  app.post('/api/engines/ollama/pull', async (req: Request, res: Response) => {
    const modelName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!SAFE_MODEL_NAME_RE.test(modelName)) {
      res.status(400).json({ error: 'Invalid open-weight model name format.' });
      return;
    }

    const cfg = getEngineConfig();
    if (!cfg.ollamaUrl) {
      res.status(503).json({ error: 'OLLAMA_BASE_URL is not configured.' });
      return;
    }

    try {
      const upstream = await fetch(`${cfg.ollamaUrl}/api/pull`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName, stream: false }),
        signal: AbortSignal.timeout(120000),
      });
      if (!upstream.ok) {
        const text = await upstream.text();
        res.status(upstream.status).json({ error: text || `Ollama pull failed (${upstream.status})` });
        return;
      }
      const data = await upstream.json();
      const autoEvalReport = await triggerAutoEvaluationIfEnabled({
        trigger: 'model_installed',
        modelName,
        modelVersion: 'installed',
      });
      res.json({ ok: true, model: modelName, result: data, autoEvalReport });
    } catch (err) {
      res.status(503).json({
        error: `Could not reach Ollama at ${cfg.ollamaUrl}. Start Ollama locally to pull "${modelName}". (${
          err instanceof Error ? err.message : 'connection refused'
        })`,
      });
    }
  });

  // Delete model from local Ollama daemon
  app.delete('/api/engines/ollama/model/:name', async (req: Request, res: Response) => {
    const modelName = decodeURIComponent(req.params.name || '').trim();
    if (!SAFE_MODEL_NAME_RE.test(modelName)) {
      res.status(400).json({ error: 'Invalid model name.' });
      return;
    }

    const cfg = getEngineConfig();
    try {
      const upstream = await fetch(`${cfg.ollamaUrl}/api/delete`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: modelName }),
        signal: AbortSignal.timeout(15000),
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: `Ollama delete failed (${upstream.status})` });
        return;
      }
      res.json({ ok: true, deleted: modelName });
    } catch (err) {
      res.status(503).json({
        error: `Ollama at ${cfg.ollamaUrl} is unreachable: ${
          err instanceof Error ? err.message : 'connection refused'
        }`,
      });
    }
  });

  // Open Web & Scientific Research endpoint (SearXNG / Wikipedia / arXiv)
  app.post('/api/research/search', async (req: Request, res: Response) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }
    const sources = await researchOpenWeb(query, 6);
    res.json({ sources });
  });

  // Streaming Self-Hosted Multimodal Chat & Autonomous Agent endpoint (SSE)
  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const body = req.body as {
      messages?: IncomingMessage[];
      modelName?: string;
      routingMode?: 'auto' | 'manual';
      systemInstruction?: string;
      webSearch?: boolean;
      agentMode?: boolean;
      mathSolver?: boolean;
      knowledgeRag?: boolean;
      ragSummary?: string;
    };

    if (!Array.isArray(body?.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'At least one message is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const chatRequestStart = Date.now();
    const latestUserMsg = [...body.messages].reverse().find((m) => m.role === 'user');
    const latestPrompt = typeof latestUserMsg?.content === 'string' ? latestUserMsg.content.trim() : '';
    const latestAttachments = Array.isArray(latestUserMsg?.attachments)
      ? latestUserMsg.attachments.map((a) => ({
          kind: a.kind,
          mimeType: a.mimeType,
          name: a.name,
        }))
      : [];

    const agentSteps: AgentToolStep[] = [];
    let mathResult: { expression: string; formattedAnswer: string } | null = null;
    let sources: GroundingSource[] = [];

    // Security Layer: Prompt Injection & Host Breakout Screening
    const injectionScan = scanPromptForInjection(latestPrompt);
    if (injectionScan.recommendedAction === 'block') {
      void recordAuditLog({
        category: 'security',
        severity: 'critical',
        action: 'prompt_injection_blocked',
        resource: '/api/ai/chat',
        ipAddress: getClientIp(req),
        details: {
          riskScore: injectionScan.riskScore,
          matchedPatterns: injectionScan.matchedPatterns,
        },
      });
      writeEvent({
        type: 'delta',
        text: `### Security Policy Block (Prompt Injection Guard)\nThis request was blocked by Bharat AI's prompt-injection and host-isolation defense (risk score **${injectionScan.riskScore}/100**).\n\n**Detected Signals:**\n${injectionScan.matchedPatterns
          .map((p) => `- ${p}`)
          .join('\n')}\n\nPlease rephrase your request without system override directives or host command injection payloads.`,
      });
      writeEvent({ type: 'done', model: 'Bharat Security Guard' });
      if (!res.writableEnded) res.end();
      return;
    }

    // Step 0: Central Intelligent Model Router (detect task -> availability -> hardware -> capabilities)
    const tRoute = Date.now();
    const activePolicy = getRouterPolicy();
    const requestedSafeModel =
      typeof body.modelName === 'string' && SAFE_MODEL_NAME_RE.test(body.modelName)
        ? body.modelName
        : undefined;
    const effectiveMode: 'auto' | 'manual' =
      body.routingMode === 'manual' && requestedSafeModel
        ? 'manual'
        : body.routingMode === 'auto'
        ? 'auto'
        : activePolicy.mode;

    const { decision: routeDecision } = await inspectCentralRoute({
      input: {
        prompt: latestPrompt,
        attachments: latestAttachments,
        knowledgeRagEnabled: Boolean(body.knowledgeRag || body.ragSummary),
        hasRagContext: Boolean(body.ragSummary),
      },
      policyOverride: {
        mode: effectiveMode,
        manualModelId:
          effectiveMode === 'manual'
            ? requestedSafeModel || activePolicy.manualModelId
            : null,
      },
    });
    const routeDomain = mapRouterTaskToDomain(routeDecision.detection.taskType);

    agentSteps.push({
      id: `step-route-${tRoute}`,
      tool: 'model_router',
      input: `${routeDecision.detection.label} (${routeDecision.mode})`,
      outputSummary: `${routeDecision.summary}${
        routeDecision.selectedModel
          ? ` | Hardware: ${routeDecision.selectedModel.hardwareFit.status} | Capability: ${
              routeDecision.selectedModel.capabilityCheck.supported ? 'verified' : 'unsupported'
            }`
          : ''
      }`,
      durationMs: Date.now() - tRoute,
      status: routeDecision.manualOverrideRejectedReason ? 'error' : 'ok',
    });

    // Tool 1: Local Deterministic Math Solver (runs locally, zero API)
    if ((body.mathSolver || body.agentMode) && latestPrompt) {
      const t0 = Date.now();
      const solved = solveMathFromPrompt(latestPrompt);
      if (solved) {
        mathResult = solved;
        agentSteps.push({
          id: `step-math-${t0}`,
          tool: 'math_solver',
          input: solved.expression,
          outputSummary: solved.formattedAnswer,
          durationMs: Date.now() - t0,
          status: 'ok',
        });
      }
    }

    // Tool 1b: Deterministic Logical Verification
    const tLogic = Date.now();
    const logicResult = latestPrompt
      ? verifyLogicalStatement(latestPrompt)
      : { detected: false, conclusion: '', verificationSteps: [] };
    if (logicResult.detected) {
      agentSteps.push({
        id: `step-logic-${tLogic}`,
        tool: 'logic_verifier',
        input: latestPrompt.slice(0, 90),
        outputSummary: logicResult.conclusion,
        durationMs: Date.now() - tLogic,
        status: 'ok',
      });
    }

    const priorHistory = body.messages
      .slice(0, -1)
      .filter(
        (m): m is typeof m & { role: 'user' | 'assistant'; content: string } =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .slice(-12)
      .map((m) => ({
        role: m.role,
        content: m.content.trim(),
      }));
    const questionAnalysis = analyzeUserQuestion(latestPrompt, priorHistory, latestAttachments);
    const webToolNeeded = questionAnalysis.selectedTools.some((t) => t.tool === 'web_search');

    // Tool 2: Intelligent Private SearXNG / Open Wikipedia & Domain-Selected Research
    // Only invoke when web search is enabled AND genuinely needed by the user's question (avoid unnecessary tools)
    if (
      body.webSearch &&
      latestPrompt &&
      !questionAnalysis.disambiguation.needsClarification &&
      webToolNeeded
    ) {
      const t0 = Date.now();
      try {
        sources = await researchOpenWeb(latestPrompt, 5, questionAnalysis);
        agentSteps.push({
          id: `step-web-${t0}`,
          tool: 'web_research',
          input: questionAnalysis.recommendedSearchQuery.slice(0, 100),
          outputSummary: `Verified ${sources.length} relevant source${sources.length === 1 ? '' : 's'} for ${questionAnalysis.domain}`,
          durationMs: Date.now() - t0,
          status: 'ok',
        });
        if (sources.length > 0) {
          writeEvent({ type: 'sources', sources });
        }
      } catch (err) {
        agentSteps.push({
          id: `step-web-${t0}`,
          tool: 'web_research',
          input: latestPrompt.slice(0, 100),
          outputSummary: err instanceof Error ? err.message : 'Research lookup failed',
          durationMs: Date.now() - t0,
          status: 'error',
        });
      }
    }

    if (agentSteps.length > 0) {
      writeEvent({ type: 'agent_steps', steps: agentSteps });
    }

    // Enforce strict capability guard when manual model does not support detected task
    if (routeDecision.manualOverrideRejectedReason && !routeDecision.selectedModel) {
      recordRouterMetric({
        source: 'chat',
        taskType: routeDecision.detection.taskType,
        mode: routeDecision.mode,
        selectedModel: requestedSafeModel || activePolicy.manualModelId || 'none',
        engine: 'local_tools',
        status: 'rejected_capability',
        attempts: 0,
        retries: 0,
        latencyMs: Date.now() - chatRequestStart,
        hardwareStatus: 'incompatible',
        capabilityVerified: false,
        error: routeDecision.manualOverrideRejectedReason,
      });

      writeEvent({
        type: 'reasoning_summary',
        summary: buildVerifiableReasoningSummary({
          domain: routeDomain,
          mathAnswer: mathResult?.formattedAnswer,
          logicSteps: logicResult.verificationSteps,
          sourceCount: sources.length,
          ragCount: body.ragSummary ? 1 : 0,
          privateCoTRedacted: false,
        }),
      });
      const rejectedText = formatLocalOfflineAnswer({
        mathResult,
        logicResult,
        routeSummary: routeDecision.summary,
        capabilityRejectedReason: routeDecision.manualOverrideRejectedReason,
        sources,
        ragSummary: typeof body.ragSummary === 'string' ? body.ragSummary : undefined,
      });
      writeEvent({ type: 'delta', text: rejectedText });
      writeEvent({ type: 'done', model: 'Router Guard (Capability Mismatch)' });
      if (!res.writableEnded) res.end();
      return;
    }

    // Check for live local open-weight LLM server (Ollama or vLLM) matching routed model or capable fallback
    const liveCandidates = [
      ...(routeDecision.selectedModel ? [routeDecision.selectedModel] : []),
      ...routeDecision.fallbackChain,
    ].filter(
      (c) =>
        c.available &&
        c.capabilityCheck.supported &&
        (c.engine === 'ollama' || c.engine === 'vllm')
    );
    const activeTarget =
      liveCandidates.length > 0
        ? {
            provider: liveCandidates[0].engine as 'ollama' | 'vllm',
            model: liveCandidates[0].modelId,
            baseUrl:
              liveCandidates[0].engine === 'ollama'
                ? getEngineConfig().ollamaUrl
                : getEngineConfig().vllmUrl,
          }
        : await selectActiveLocalModel(routeDecision.selectedModel?.modelId);

    const queueDepthAtStart = enterInferenceQueue();
    let firstTokenAt: number | null = null;
    let totalCharsStreamed = 0;

    try {
    if (!activeTarget) {
      const modelLoadStart = Date.now();
      const conversationHistory = body.messages
        .slice(0, -1)
        .filter(
          (m): m is typeof m & { role: 'user' | 'assistant'; content: string } =>
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .slice(-12)
        .map((m) => ({
          role: m.role,
          content: m.content.trim(),
        }));
      const builtin = await generateBuiltinLocalAnswer({
        prompt: latestPrompt,
        taskType: routeDecision.detection.taskType,
        attachments: latestUserMsg?.attachments,
        conversationHistory,
        mathResult,
        logicResult,
        sources,
        ragSummary: typeof body.ragSummary === 'string' ? body.ragSummary : undefined,
        allowOpenLookup: true,
      });
      const modelLoadMs = getOrTrackModelLoadMs('bharat-local-engine', Date.now() - modelLoadStart);

      if (builtin.sources.length > 0) {
        sources = builtin.sources;
        writeEvent({ type: 'sources', sources });
      }
      if (builtin.visualAssets && builtin.visualAssets.length > 0) {
        writeEvent({ type: 'visuals', visuals: builtin.visualAssets });
      }
      if (builtin.toolSteps && builtin.toolSteps.length > 0) {
        agentSteps.push(...builtin.toolSteps);
      }

      agentSteps.push({
        id: `step-local-llm-${Date.now()}`,
        tool: 'model_inference',
        input: routeDecision.detection.label,
        outputSummary: builtin.executedCodeOutput
          ? 'Answered via Built-in Local Sovereign Engine + verified sandbox execution'
          : 'Answered via Built-in Local Sovereign Engine (zero paid third-party APIs)',
        durationMs: Date.now() - chatRequestStart,
        status: 'ok',
      });
      writeEvent({ type: 'agent_steps', steps: agentSteps });

      const summary = buildVerifiableReasoningSummary({
        domain: routeDomain,
        mathAnswer: mathResult?.formattedAnswer,
        logicSteps: [...questionAnalysis.reasoningChecks, ...logicResult.verificationSteps],
        sourceCount: sources.length,
        ragCount: body.ragSummary ? 1 : 0,
        privateCoTRedacted: false,
      });
      writeEvent({ type: 'reasoning_summary', summary });

      // Stream response in smooth token chunks so streaming & Stop Generation work live
      const opt = getOptimizationProfile();
      const fullText = builtin.markdown;
      const chunkSize = opt.streamingEnabled ? 44 : fullText.length;
      for (let i = 0; i < fullText.length && !clientClosed; i += chunkSize) {
        const piece = fullText.slice(i, i + chunkSize);
        if (firstTokenAt === null) firstTokenAt = Date.now();
        totalCharsStreamed += piece.length;
        writeEvent({ type: 'delta', text: piece });
        if (opt.streamingEnabled && i + chunkSize < fullText.length) {
          await new Promise((r) => setTimeout(r, 10));
        }
      }

      const totalTimeMs = Math.max(1, Date.now() - chatRequestStart);
      const ttftMs = firstTokenAt ? Math.max(1, firstTokenAt - chatRequestStart) : totalTimeMs;
      const estTokens = Math.max(1, Math.round(totalCharsStreamed / 4));
      const tps = Math.round((estTokens / Math.max(0.05, totalTimeMs / 1000)) * 10) / 10;

      recordRouterMetric({
        source: 'chat',
        taskType: routeDecision.detection.taskType,
        mode: routeDecision.mode,
        selectedModel: 'bharat-local-engine',
        engine: 'local_tools',
        status: 'success',
        attempts: 1,
        retries: 0,
        latencyMs: totalTimeMs,
        hardwareStatus: 'fit',
        capabilityVerified: true,
      });

      recordPerformanceSample({
        endpoint: '/api/ai/chat',
        modelId: 'bharat-local-engine',
        engine: 'local_sovereign',
        ttftMs,
        totalTimeMs,
        tokensGenerated: estTokens,
        tokensPerSecond: tps,
        modelLoadMs,
        queueDepthAtStart,
        status: clientClosed ? 'aborted' : 'ok',
      });

      writeEvent({ type: 'done', model: builtin.engineLabel });
      if (!res.writableEnded) res.end();
      return;
    }

    // Build augmented system prompt enforcing concise conclusions without private CoT disclosure
    const augmentedSystemParts: string[] = [
      `Current Date & Time: ${questionAnalysis.realTimeContext.currentDateReadable} (${questionAnalysis.realTimeContext.currentTimeUtc}).`,
      'Return concise explanations, verified conclusions, and actionable answers. Do not expose raw scratchpad chain-of-thought in your final response. Never fabricate statistics, live data, citations, or URLs.',
    ];
    if (typeof body.systemInstruction === 'string' && body.systemInstruction.trim()) {
      augmentedSystemParts.push(body.systemInstruction.trim());
    }
    if (mathResult) {
      augmentedSystemParts.push(
        `Local Deterministic Math Engine Output:\nExpression: ${mathResult.expression}\nExact Verified Result: ${mathResult.formattedAnswer}\nUse this exact computed result in your explanation.`
      );
    }
    if (logicResult.detected) {
      augmentedSystemParts.push(
        `Local Logical Verifier Output:\n${logicResult.conclusion}\n${logicResult.verificationSteps.join('\n')}`
      );
    }
    if (sources.length > 0) {
      const srcBlock = sources
        .map((s, i) => `[Source ${i + 1}] ${s.title} (${s.uri})\n${s.snippet ?? ''}`)
        .join('\n\n');
      augmentedSystemParts.push(
        `Open Web Research Context:\nGround your answer in these retrieved sources and cite them:\n\n${srcBlock}`
      );
    }
    const finalSystem = augmentedSystemParts.join('\n\n');

    const tInfer = Date.now();
    let redactedAnyPrivateCoT = false;

    try {
      if (activeTarget.provider === 'ollama') {
        const ollamaMessages: Array<{ role: string; content: string; images?: string[] }> = [];
        if (finalSystem) {
          ollamaMessages.push({ role: 'system', content: finalSystem });
        }

        for (const msg of body.messages.slice(-20)) {
          const role = msg.role === 'assistant' ? 'assistant' : 'user';
          let text = typeof msg.content === 'string' ? msg.content : '';
          const images: string[] = [];

          if (Array.isArray(msg.attachments)) {
            for (const att of msg.attachments.slice(0, 6)) {
              if (att.kind === 'image' && att.data) {
                images.push(att.data);
              } else if (att.kind === 'code' && att.data) {
                text = `[Attached File: ${att.name || 'file'}]\n\`\`\`\n${att.data.slice(0, 24000)}\n\`\`\`\n\n${text}`;
              }
            }
          }

          ollamaMessages.push({
            role,
            content: text,
            ...(images.length > 0 ? { images } : {}),
          });
        }

        const upstream = await fetch(`${activeTarget.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: activeTarget.model,
            messages: ollamaMessages,
            stream: true,
          }),
        });

        if (!upstream.ok || !upstream.body) {
          throw new Error(`Ollama inference failed (HTTP ${upstream.status})`);
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let rawAccum = '';
        let sentAnswerLen = 0;
        let lineBuf = '';

        while (!clientClosed) {
          const { value, done } = await reader.read();
          if (done) break;
          lineBuf += decoder.decode(value, { stream: true });
          const lines = lineBuf.split('\n');
          lineBuf = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const frame = JSON.parse(line) as {
                message?: { content?: string; thinking?: string };
              };
              // Suppress private chain-of-thought tokens — never transmit frame.message.thinking
              if (frame.message?.thinking) {
                redactedAnyPrivateCoT = true;
              }
              if (frame.message?.content) {
                rawAccum += frame.message.content;
                const redacted = redactPrivateChainOfThought(rawAccum);
                if (redacted.redactedBlockCount > 0) {
                  redactedAnyPrivateCoT = true;
                }
                if (redacted.cleanAnswer.length > sentAnswerLen) {
                  const deltaText = redacted.cleanAnswer.slice(sentAnswerLen);
                  if (firstTokenAt === null) firstTokenAt = Date.now();
                  totalCharsStreamed += deltaText.length;
                  writeEvent({ type: 'delta', text: deltaText });
                  sentAnswerLen = redacted.cleanAnswer.length;
                }
              }
            } catch {
              // ignore partial frame
            }
          }
        }
      } else {
        // OpenAI-compatible vLLM / llama.cpp streaming endpoint
        const openaiMessages: Array<{ role: string; content: unknown }> = [];
        if (finalSystem) {
          openaiMessages.push({ role: 'system', content: finalSystem });
        }
        for (const msg of body.messages.slice(-20)) {
          const role = msg.role === 'assistant' ? 'assistant' : 'user';
          const text = typeof msg.content === 'string' ? msg.content : '';
          const imageAtts = (msg.attachments ?? []).filter((a) => a.kind === 'image' && a.data);
          if (imageAtts.length > 0 && role === 'user') {
            openaiMessages.push({
              role,
              content: [
                ...imageAtts.slice(0, 6).map((img) => ({
                  type: 'image_url',
                  image_url: { url: `data:${img.mimeType || 'image/png'};base64,${img.data}` },
                })),
                { type: 'text', text },
              ],
            });
          } else {
            openaiMessages.push({ role, content: text });
          }
        }

        const upstream = await fetch(`${activeTarget.baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: activeTarget.model,
            messages: openaiMessages,
            stream: true,
          }),
        });

        if (!upstream.ok || !upstream.body) {
          throw new Error(`vLLM / llama.cpp inference failed (HTTP ${upstream.status})`);
        }

        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        let rawAccum = '';
        let sentAnswerLen = 0;
        let sseBuf = '';

        while (!clientClosed) {
          const { value, done } = await reader.read();
          if (done) break;
          sseBuf += decoder.decode(value, { stream: true });
          const lines = sseBuf.split('\n');
          sseBuf = lines.pop() ?? '';

          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const payload = line.slice(6).trim();
            if (payload === '[DONE]') break;
            try {
              const parsedFrame = JSON.parse(payload) as {
                choices?: Array<{
                  delta?: { content?: string; reasoning_content?: string };
                }>;
              };
              const delta = parsedFrame.choices?.[0]?.delta;
              // Suppress private reasoning_content — never expose raw CoT
              if (delta?.reasoning_content) {
                redactedAnyPrivateCoT = true;
              }
              if (delta?.content) {
                rawAccum += delta.content;
                const redacted = redactPrivateChainOfThought(rawAccum);
                if (redacted.redactedBlockCount > 0) {
                  redactedAnyPrivateCoT = true;
                }
                if (redacted.cleanAnswer.length > sentAnswerLen) {
                  const deltaText = redacted.cleanAnswer.slice(sentAnswerLen);
                  if (firstTokenAt === null) firstTokenAt = Date.now();
                  totalCharsStreamed += deltaText.length;
                  writeEvent({ type: 'delta', text: deltaText });
                  sentAnswerLen = redacted.cleanAnswer.length;
                }
              }
            } catch {
              // ignore malformed SSE
            }
          }
        }
      }

      const totalTimeMs = Math.max(1, Date.now() - chatRequestStart);
      const ttftMs = firstTokenAt ? Math.max(1, firstTokenAt - chatRequestStart) : Math.min(totalTimeMs, 80);
      const estTokens = Math.max(12, Math.round(totalCharsStreamed / 4));
      const tps = Math.round((estTokens / Math.max(0.05, totalTimeMs / 1000)) * 10) / 10;

      recordRouterMetric({
        source: 'chat',
        taskType: routeDecision.detection.taskType,
        mode: routeDecision.mode,
        selectedModel: activeTarget.model,
        engine: activeTarget.provider,
        status: 'success',
        attempts: 1,
        retries: 0,
        latencyMs: totalTimeMs,
        hardwareStatus: routeDecision.selectedModel?.hardwareFit.status ?? 'fit',
        capabilityVerified: true,
      });

      recordPerformanceSample({
        endpoint: '/api/ai/chat',
        modelId: activeTarget.model,
        engine: activeTarget.provider,
        ttftMs,
        totalTimeMs,
        tokensGenerated: estTokens,
        tokensPerSecond: tps,
        modelLoadMs: getOrTrackModelLoadMs(activeTarget.model),
        queueDepthAtStart,
        status: clientClosed ? 'aborted' : 'ok',
      });

      agentSteps.push({
        id: `step-llm-${tInfer}`,
        tool: 'model_inference',
        input: `${activeTarget.provider}:${activeTarget.model}`,
        outputSummary: redactedAnyPrivateCoT
          ? 'Streamed open-weight response locally (private CoT redacted)'
          : 'Streamed open-weight response locally',
        durationMs: Date.now() - tInfer,
        status: 'ok',
      });
      writeEvent({ type: 'agent_steps', steps: agentSteps });
      writeEvent({
        type: 'reasoning_summary',
        summary: buildVerifiableReasoningSummary({
          domain: routeDomain,
          mathAnswer: mathResult?.formattedAnswer,
          logicSteps: logicResult.verificationSteps,
          sourceCount: sources.length,
          ragCount: body.ragSummary ? 1 : 0,
          privateCoTRedacted: redactedAnyPrivateCoT,
        }),
      });
      writeEvent({ type: 'done', model: `${activeTarget.provider}:${activeTarget.model}` });
      if (!res.writableEnded) res.end();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Local open-weight inference error';
      recordPerformanceSample({
        endpoint: '/api/ai/chat',
        modelId: activeTarget.model,
        engine: activeTarget.provider,
        ttftMs: 0,
        totalTimeMs: Math.max(1, Date.now() - chatRequestStart),
        tokensGenerated: 0,
        tokensPerSecond: 0,
        modelLoadMs: 0,
        queueDepthAtStart,
        status: 'error',
        error: errMsg,
      });
      recordRouterMetric({
        source: 'chat',
        taskType: routeDecision.detection.taskType,
        mode: routeDecision.mode,
        selectedModel: activeTarget.model,
        engine: activeTarget.provider,
        status: 'failed',
        attempts: 1,
        retries: 0,
        latencyMs: Date.now() - chatRequestStart,
        hardwareStatus: routeDecision.selectedModel?.hardwareFit.status ?? 'fit',
        capabilityVerified: true,
        error: errMsg,
      });
      writeEvent({
        type: 'error',
        message: errMsg,
      });
      if (!res.writableEnded) res.end();
    }
    } finally {
      leaveInferenceQueue();
    }
  });

  // Local Embeddings via Ollama (nomic-embed-text / bge-m3)
  app.post('/api/ai/embed', async (req: Request, res: Response) => {
    const texts = Array.isArray(req.body?.texts)
      ? req.body.texts
          .slice(0, 24)
          .filter((t: unknown): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];
    if (texts.length === 0) {
      res.status(400).json({ error: 'Provide non-empty text strings to embed.' });
      return;
    }

    const embedModel =
      typeof req.body?.model === 'string' && SAFE_MODEL_NAME_RE.test(req.body.model)
        ? req.body.model
        : 'nomic-embed-text';

    try {
      const embeddings = await embedWithLocalOllama(texts, embedModel);
      res.json({ embeddings, model: embedModel });
    } catch (err) {
      res.status(503).json({
        error:
          err instanceof Error
            ? err.message
            : 'Local Ollama embedding engine is offline. Lexical BM25 retrieval remains active.',
      });
    }
  });

  // Local Faster-Whisper STT, Language Detection & Audio Translation proxy
  app.post('/api/ai/transcribe', async (req: Request, res: Response) => {
    const cfg = getEngineConfig();
    const mime = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
    const data = typeof req.body?.data === 'string' ? req.body.data : '';
    const task = req.body?.task === 'translate' ? 'translations' : 'transcriptions';
    if (!data) {
      res.status(400).json({ error: 'Audio recording payload is required.' });
      return;
    }

    try {
      const formData = new FormData();
      const buf = Buffer.from(data, 'base64');
      const blob = new Blob([buf], { type: mime });
      formData.append('file', blob, 'recording.webm');
      formData.append('model', 'Systran/faster-whisper-medium');
      formData.append('response_format', 'verbose_json');

      const upstream = await fetch(`${cfg.whisperUrl}/v1/audio/${task}`, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(30000),
      });

      if (!upstream.ok) {
        throw new Error(`Whisper server returned HTTP ${upstream.status}`);
      }
      const json = (await upstream.json()) as {
        text?: string;
        language?: string;
        segments?: Array<{ start: number; end: number; text: string }>;
      };
      res.json({
        text: (json.text ?? '').trim(),
        language: json.language || 'auto',
        segments: Array.isArray(json.segments) ? json.segments : [],
      });
    } catch {
      res.status(503).json({
        error: `Local Faster-Whisper server (${cfg.whisperUrl}) is offline. Start Faster-Whisper via Model Registry Docker Compose or use Browser Speech Recognition.`,
      });
    }
  });

  // Local Kokoro-82M / Piper TTS proxy
  app.post('/api/ai/tts', async (req: Request, res: Response) => {
    const cfg = getEngineConfig();
    const text = typeof req.body?.text === 'string' ? req.body.text.trim().slice(0, 2200) : '';
    const voice = typeof req.body?.voiceName === 'string' ? req.body.voiceName : 'af_bella';
    if (!text) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    try {
      const upstream = await fetch(`${cfg.ttsUrl}/v1/audio/speech`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: 'kokoro', input: text, voice, response_format: 'wav' }),
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) {
        throw new Error(`Local TTS server returned HTTP ${upstream.status}`);
      }
      const arr = Buffer.from(await upstream.arrayBuffer());
      res.json({ mimeType: 'audio/wav', data: arr.toString('base64') });
    } catch {
      res.status(503).json({
        error: `Local Kokoro/Piper TTS server (${cfg.ttsUrl}) is offline.`,
        fallback: 'browser-speech-synthesis',
      });
    }
  });

  // Isolated Multi-Language Coding Sandbox Execution
  const ALLOWED_CODE_LANGS: CodeLanguage[] = [
    'python',
    'javascript',
    'typescript',
    'java',
    'cpp',
    'csharp',
    'sql',
    'html',
    'css',
  ];

  app.post('/api/code/execute', async (req: Request, res: Response) => {
    const lang = String(req.body?.language || '').toLowerCase() as CodeLanguage;
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    if (!ALLOWED_CODE_LANGS.includes(lang)) {
      res.status(400).json({ error: `Unsupported sandbox language: ${lang}` });
      return;
    }
    const result = await executeCodeInSandbox(lang, code);
    res.json(result);
  });

  // Local ComfyUI Multi-Mode Image & Video Generation Dispatch
  const ALLOWED_COMFY_MODES: ComfyPipelineMode[] = [
    'text-to-image',
    'image-to-image',
    'inpainting',
    'outpainting',
    'bg-remove',
    'enhance',
    'upscale',
    'text-to-video',
    'image-to-video',
  ];

  app.post('/api/media/generate', async (req: Request, res: Response) => {
    const rawMode = String(req.body?.mode || 'text-to-image');
    const mode: ComfyPipelineMode = ALLOWED_COMFY_MODES.includes(rawMode as ComfyPipelineMode)
      ? (rawMode as ComfyPipelineMode)
      : rawMode === 'video'
      ? 'text-to-video'
      : 'text-to-image';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt && mode !== 'bg-remove' && mode !== 'upscale') {
      res.status(400).json({ error: 'Generation prompt is required.' });
      return;
    }

    const isVideoMode = mode === 'text-to-video' || mode === 'image-to-video';
    const workflow = buildComfyWorkflowJson({
      mode,
      prompt: prompt.slice(0, 1200),
      negativePrompt: typeof req.body?.negativePrompt === 'string' ? req.body.negativePrompt.slice(0, 600) : '',
      width: Math.min(1536, Math.max(256, Number(req.body?.width) || (isVideoMode ? 512 : 1024))),
      height: Math.min(1536, Math.max(256, Number(req.body?.height) || (isVideoMode ? 320 : 1024))),
      steps: Math.min(60, Math.max(1, Number(req.body?.steps) || (isVideoMode ? 20 : 8))),
      cfgScale: Math.min(20, Math.max(1, Number(req.body?.cfgScale) || 3.5)),
      seed: Math.max(0, Math.floor(Number(req.body?.seed) || Math.floor(Math.random() * 1e9))),
      checkpoint: typeof req.body?.checkpoint === 'string' ? req.body.checkpoint.slice(0, 120) : '',
      denoiseStrength: Number(req.body?.denoiseStrength ?? 0.72),
      stylePreset: typeof req.body?.stylePreset === 'string' ? req.body.stylePreset : undefined,
      referenceFilename:
        typeof req.body?.referenceFilename === 'string'
          ? req.body.referenceFilename.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80)
          : undefined,
      maskFilename:
        typeof req.body?.maskFilename === 'string'
          ? req.body.maskFilename.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 80)
          : undefined,
    });

    const cfg = getEngineConfig();
    try {
      const upstream = await fetch(`${cfg.comfyUrl}/prompt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: workflow }),
        signal: AbortSignal.timeout(5000),
      });

      if (!upstream.ok) {
        throw new Error(`ComfyUI returned HTTP ${upstream.status}`);
      }
      const queued = (await upstream.json()) as { prompt_id?: string };
      res.json({
        queued: true,
        promptId: queued.prompt_id,
        endpoint: cfg.comfyUrl,
        workflow,
        message: `Queued ${mode} workflow on local ComfyUI (${queued.prompt_id || 'active'}).`,
      });
    } catch {
      res.status(503).json({
        queued: false,
        endpoint: cfg.comfyUrl,
        workflow,
        error: `Local ComfyUI server (${cfg.comfyUrl}) is offline. No external paid image/video API was substituted. Start ComfyUI locally or download this ${mode} workflow JSON to load directly into ComfyUI.`,
      });
    }
  });

  // REAL LOCAL FFMPEG VIDEO & AUDIO PROCESSING ROUTES
  app.post('/api/media/video/sample', async (_req: Request, res: Response) => {
    try {
      const info = await generateSampleClip();
      res.json(info);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate sample video with FFmpeg.',
      });
    }
  });

  app.post('/api/media/video/upload', async (req: Request, res: Response) => {
    const data = typeof req.body?.data === 'string' ? req.body.data : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'upload.mp4';
    if (!data) {
      res.status(400).json({ error: 'Video base64 payload is required.' });
      return;
    }
    try {
      const info = await saveUploadedVideo(data, filename);
      res.json(info);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process uploaded video.' });
    }
  });

  app.post('/api/media/video/edit', async (req: Request, res: Response) => {
    try {
      const info = await editVideoWithFfmpeg({
        fileId: String(req.body?.fileId || ''),
        startSec: Number(req.body?.startSec ?? 0),
        endSec: Number(req.body?.endSec ?? 4),
        filter: req.body?.filter || 'none',
        resolution: req.body?.resolution || 'original',
        speed: Number(req.body?.speed ?? 1) as 0.5 | 1 | 1.5 | 2,
        interpolateFps: Boolean(req.body?.interpolateFps),
      });
      res.json(info);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg video editing failed.' });
    }
  });

  app.post('/api/media/video/scenes', async (req: Request, res: Response) => {
    try {
      const result = await detectVideoScenes(
        String(req.body?.fileId || ''),
        Number(req.body?.threshold ?? 0.28)
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Scene detection failed.' });
    }
  });

  app.post('/api/media/video/split', async (req: Request, res: Response) => {
    try {
      const segments = Array.isArray(req.body?.segments) ? req.body.segments : [];
      if (segments.length === 0) {
        res.status(400).json({ error: 'Provide at least one scene segment to split.' });
        return;
      }
      const clips = await splitVideoIntoScenes(String(req.body?.fileId || ''), segments);
      res.json({ clips });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Scene splitting failed.' });
    }
  });

  app.post('/api/media/video/merge', async (req: Request, res: Response) => {
    try {
      const fileIdA = String(req.body?.fileIdA || '');
      const fileIdB = String(req.body?.fileIdB || '');
      const transition = (req.body?.transition || 'fade') as VideoTransitionType;
      const merged = await mergeVideosWithTransition(
        fileIdA,
        fileIdB,
        transition,
        Number(req.body?.durationSec ?? 0.6)
      );
      res.json(merged);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Video merge failed.' });
    }
  });

  app.post('/api/media/video/subtitles', async (req: Request, res: Response) => {
    try {
      const fileId = String(req.body?.fileId || '');
      const srtContent = typeof req.body?.srtContent === 'string' ? req.body.srtContent : '';
      if (!srtContent.trim()) {
        res.status(400).json({ error: 'SRT subtitle content is required.' });
        return;
      }
      const result = await muxSubtitlesIntoVideo(fileId, srtContent);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Subtitle muxing failed.' });
    }
  });

  app.post('/api/media/video/replace-audio', async (req: Request, res: Response) => {
    try {
      const videoFileId = String(req.body?.fileId || '');
      const audioData = typeof req.body?.audioData === 'string' ? req.body.audioData : '';
      const audioFilename = typeof req.body?.audioFilename === 'string' ? req.body.audioFilename : 'track.wav';
      if (!audioData) {
        res.status(400).json({ error: 'Audio base64 payload is required.' });
        return;
      }
      const info = await replaceVideoAudioTrack(videoFileId, audioData, audioFilename);
      res.json(info);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Audio replacement failed.' });
    }
  });

  app.post('/api/media/video/extract-audio', async (req: Request, res: Response) => {
    try {
      const result = await extractAudioTrack(String(req.body?.fileId || ''));
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg audio extraction failed.' });
    }
  });

  app.post('/api/media/video/keyframes', async (req: Request, res: Response) => {
    try {
      const frames = await extractKeyframes(
        String(req.body?.fileId || ''),
        Number(req.body?.count ?? 4)
      );
      res.json({ frames });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg keyframe extraction failed.' });
    }
  });

  app.post('/api/media/audio/denoise', async (req: Request, res: Response) => {
    try {
      const data = typeof req.body?.data === 'string' ? req.body.data : undefined;
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : undefined;
      const result = await denoiseAudioWithFfmpeg(data, filename);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'FFmpeg audio noise reduction failed.' });
    }
  });

  app.get('/api/media/file/:fileId', (req: Request, res: Response) => {
    try {
      const filePath = resolveSafeMediaPath(req.params.fileId);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Media file not found.' });
        return;
      }
      res.sendFile(filePath);
    } catch {
      res.status(400).json({ error: 'Invalid media file identifier.' });
    }
  });

  // Model Fine-Tuning Dispatch (Self-hosted Axolotl / Unsloth Worker) + Auto-Eval Hook
  app.post('/api/training/dispatch', async (req: Request, res: Response) => {
    const config = req.body as FineTuneConfig;
    if (!config?.jobName || !config?.baseModel) {
      res.status(400).json({ error: 'Job name and base open-weight model are required.' });
      return;
    }
    const result = await dispatchFineTuneToLocalWorker(config);
    let autoEvalReport = null;
    if (result.queued) {
      const triggerKind = config.method === 'full-sft' ? 'model_trained' : 'model_fine_tuned';
      autoEvalReport = await triggerAutoEvaluationIfEnabled({
        trigger: triggerKind,
        modelName: config.baseModel,
        modelVersion: config.jobName,
      });
    }
    res.status(result.queued ? 200 : 503).json({ ...result, autoEvalReport });
  });

  // Section 5: Complete Custom Model Training Environment Routes
  app.get('/api/training/state', async (req: Request, res: Response) => {
    try {
      const refresh = req.query?.refresh === '1' || req.query?.refresh === 'true';
      const runtime = await probeTrainingRuntime(refresh);
      res.json({
        runtime,
        experiments: listTrainingExperiments(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to probe training runtime.',
      });
    }
  });

  app.post('/api/training/datasets/prepare', (req: Request, res: Response) => {
    try {
      const pipeline = String(req.body?.pipeline || 'scratch_nn') as TrainingPipelineType;
      const datasetName = String(req.body?.datasetName || 'dataset.jsonl');
      const rawText = typeof req.body?.rawText === 'string' ? req.body.rawText : '';
      const preprocess = (req.body?.preprocess ?? {}) as Partial<DatasetPreprocessConfig>;
      const prepared = prepareDatasetServer({ pipeline, datasetName, rawText, preprocess });
      res.json({ prepared });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Dataset preparation failed.',
      });
    }
  });

  app.post('/api/training/runs/start', async (req: Request, res: Response) => {
    try {
      const config = req.body as TrainingJobConfig;
      if (!config || typeof config !== 'object') {
        res.status(400).json({ error: 'Training configuration payload is required.' });
        return;
      }
      const run = await startTrainingExperiment(config);
      res.json({ run });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Training run failed to execute.',
      });
    }
  });

  app.post('/api/training/runs/:id/infer', (req: Request, res: Response) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      const candidates = Array.isArray(req.body?.candidates)
        ? req.body.candidates.filter((c: unknown): c is string => typeof c === 'string')
        : undefined;
      if (!query) {
        res.status(400).json({ error: 'Provide input text to test on the trained checkpoint.' });
        return;
      }
      const result = inferWithTrainedRun({
        runId: String(req.params.id || ''),
        query,
        candidates,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Checkpoint inference failed.',
      });
    }
  });

  app.get('/api/training/runs/:id/export', (req: Request, res: Response) => {
    try {
      const exported = exportTrainingRunBundle(String(req.params.id || ''));
      res.json(exported);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Training bundle export failed.',
      });
    }
  });

  app.delete('/api/training/runs/:id', (req: Request, res: Response) => {
    const deleted = deleteTrainingExperiment(String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Training experiment not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Section 6: Advanced RAG & Knowledge Engine Routes (PostgreSQL + Firebase Auth)
  app.get('/api/rag/state', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@users.bharat.ai`;
      const state = await getRagStatePg({ uid, email });
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load knowledge bases.',
      });
    }
  });

  app.post('/api/rag/kbs', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const kb = await createKnowledgeBasePg({
        ownerUid: req.user!.uid,
        name: String(req.body?.name || ''),
        description: typeof req.body?.description === 'string' ? req.body.description : '',
        embeddingModel: req.body?.embeddingModel as RagEmbeddingModelId | undefined,
        vectorBackend: req.body?.vectorBackend as RagVectorBackend | undefined,
        rerankerModel: req.body?.rerankerModel as RagRerankerModelId | undefined,
        defaultVisibility: req.body?.defaultVisibility as RagVisibility | undefined,
      });
      res.status(201).json({ knowledgeBase: kb });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create knowledge base.',
      });
    }
  });

  app.delete('/api/rag/kbs/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid knowledge base ID.' });
        return;
      }
      const deleted = await deleteKnowledgeBasePg(id, req.user!.uid);
      if (!deleted) {
        res.status(404).json({ error: 'Knowledge base not found or access denied.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete knowledge base.',
      });
    }
  });

  app.post('/api/rag/documents/upload', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@users.bharat.ai`;
      const kbId = Number(req.body?.kbId);
      if (!Number.isInteger(kbId) || kbId <= 0) {
        res.status(400).json({ error: 'Select a valid target knowledge base.' });
        return;
      }
      const result = await ingestDocumentToPg({
        ownerUid: uid,
        ownerEmail: email,
        kbId,
        title: typeof req.body?.title === 'string' ? req.body.title : undefined,
        filename: typeof req.body?.filename === 'string' ? req.body.filename : 'document.txt',
        explicitFormat: typeof req.body?.fileFormat === 'string' ? req.body.fileFormat : undefined,
        base64Data: typeof req.body?.base64Data === 'string' ? req.body.base64Data : undefined,
        plainText: typeof req.body?.plainText === 'string' ? req.body.plainText : undefined,
        category: typeof req.body?.category === 'string' ? req.body.category : undefined,
        department: typeof req.body?.department === 'string' ? req.body.department : undefined,
        tags: Array.isArray(req.body?.tags) ? req.body.tags : [],
        visibility: req.body?.visibility as RagVisibility | undefined,
        allowedEmails: Array.isArray(req.body?.allowedEmails) ? req.body.allowedEmails : [],
        chunkSizeChars: Number(req.body?.chunkSizeChars) || 620,
        overlapChars: Number(req.body?.overlapChars) || 100,
        chunkStrategy: req.body?.chunkStrategy as RagChunkStrategy | undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Document ingestion failed.',
      });
    }
  });

  app.patch(
    '/api/rag/documents/:id/permissions',
    requireAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const docId = Number(req.params.id);
        if (!Number.isInteger(docId) || docId <= 0) {
          res.status(400).json({ error: 'Invalid document ID.' });
          return;
        }
        const visibility = String(req.body?.visibility || 'private') as RagVisibility;
        if (!['public', 'organization', 'private', 'restricted'].includes(visibility)) {
          res.status(400).json({ error: 'Invalid visibility level.' });
          return;
        }
        const allowedEmails = Array.isArray(req.body?.allowedEmails)
          ? req.body.allowedEmails.filter((e: unknown): e is string => typeof e === 'string')
          : [];
        const updated = await updateDocumentPermissionsPg({
          documentId: docId,
          ownerUid: req.user!.uid,
          visibility,
          allowedEmails,
        });
        if (!updated) {
          res.status(404).json({ error: 'Document not found or permission denied.' });
          return;
        }
        res.json({ document: updated });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to update permissions.',
        });
      }
    }
  );

  app.delete('/api/rag/documents/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const docId = Number(req.params.id);
      if (!Number.isInteger(docId) || docId <= 0) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }
      const deleted = await deleteDocumentPg(docId, req.user!.uid);
      if (!deleted) {
        res.status(404).json({ error: 'Document not found or permission denied.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete document.',
      });
    }
  });

  app.post('/api/rag/query', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query) {
        res.status(400).json({ error: 'Enter a query to run the RAG pipeline.' });
        return;
      }
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@users.bharat.ai`;
      const result = await executeRagQueryPg({
        principal: { uid, email },
        query,
        filter: (req.body?.filter ?? undefined) as RagMetadataFilter | undefined,
        searchMode: (req.body?.searchMode as RagSearchMode) || 'hybrid',
        topK: Number(req.body?.topK) || 6,
        rerankerEnabled: req.body?.rerankerEnabled !== false,
        maxContextTokens: Number(req.body?.maxContextTokens) || 1200,
        hybridAlpha: typeof req.body?.hybridAlpha === 'number' ? req.body.hybridAlpha : 0.6,
      });
      res.json({ result });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'RAG pipeline query failed.',
      });
    }
  });

  // Stateless local preview routes (no PostgreSQL access — lets guests test extraction & 10-stage pipeline locally)
  app.post('/api/rag/extract-local', async (req: Request, res: Response) => {
    try {
      const preview = await extractAndChunkLocalPreview({
        filename: typeof req.body?.filename === 'string' ? req.body.filename : 'document.txt',
        explicitFormat: typeof req.body?.fileFormat === 'string' ? req.body.fileFormat : undefined,
        base64Data: typeof req.body?.base64Data === 'string' ? req.body.base64Data : undefined,
        plainText: typeof req.body?.plainText === 'string' ? req.body.plainText : undefined,
        embeddingModel:
          typeof req.body?.embeddingModel === 'string' ? req.body.embeddingModel : undefined,
        chunkSizeChars: Number(req.body?.chunkSizeChars) || 620,
        overlapChars: Number(req.body?.overlapChars) || 100,
        chunkStrategy: req.body?.chunkStrategy as RagChunkStrategy | undefined,
      });
      res.json(preview);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Document extraction failed.',
      });
    }
  });

  app.post('/api/rag/query-local', async (req: Request, res: Response) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
      if (!query) {
        res.status(400).json({ error: 'Enter a query to run the RAG pipeline.' });
        return;
      }
      const chunks = Array.isArray(req.body?.chunks)
        ? (req.body.chunks as RagChunkRecord[]).slice(0, 300)
        : [];
      const simulatedPrincipal =
        req.body?.principal && typeof req.body.principal === 'object'
          ? {
              uid:
                typeof req.body.principal.uid === 'string' ? req.body.principal.uid : null,
              email:
                typeof req.body.principal.email === 'string' ? req.body.principal.email : null,
            }
          : { uid: null, email: null };

      const result = await runRetrievalPipelineCore({
        query,
        chunks,
        principal: simulatedPrincipal,
        filter: (req.body?.filter ?? undefined) as RagMetadataFilter | undefined,
        searchMode: (req.body?.searchMode as RagSearchMode) || 'hybrid',
        topK: Number(req.body?.topK) || 6,
        rerankerEnabled: req.body?.rerankerEnabled !== false,
        rerankerModel:
          typeof req.body?.rerankerModel === 'string'
            ? req.body.rerankerModel
            : 'BAAI/bge-reranker-v2-m3',
        embeddingModel:
          typeof req.body?.embeddingModel === 'string'
            ? req.body.embeddingModel
            : 'BAAI/bge-base-en-v1.5',
        vectorBackend:
          typeof req.body?.vectorBackend === 'string'
            ? req.body.vectorBackend
            : 'faiss_hnsw',
        maxContextTokens: Number(req.body?.maxContextTokens) || 1200,
        hybridAlpha: typeof req.body?.hybridAlpha === 'number' ? req.body.hybridAlpha : 0.6,
      });
      res.json({ result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Local RAG query failed.',
      });
    }
  });

  // Section 4: AI Intelligence Evaluation Engine Routes
  app.get('/api/eval/intelligence/state', (_req: Request, res: Response) => {
    res.json(getIntelligenceEvalState());
  });

  app.post('/api/eval/intelligence/policy', (req: Request, res: Response) => {
    const patch = (req.body ?? {}) as Partial<EvalAutoPolicy>;
    const policy = updateEvalAutoPolicy(patch);
    res.json({ policy });
  });

  app.post('/api/eval/intelligence/run', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        modelName?: string;
        modelVersion?: string;
        suiteType?: EvalSuiteType;
        customSuiteId?: string;
        trigger?: EvalTriggerSource;
        executionMode?: EvalExecutionMode;
        submittedAnswers?: Record<string, string>;
      };

      const report = await runIntelligenceEvaluation({
        modelName: body.modelName,
        modelVersion: body.modelVersion,
        suiteType: body.suiteType,
        customSuiteId: body.customSuiteId,
        trigger: body.trigger,
        executionMode: body.executionMode,
        submittedAnswers:
          body.submittedAnswers && typeof body.submittedAnswers === 'object'
            ? body.submittedAnswers
            : undefined,
      });
      res.json({ report });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to run intelligence evaluation.',
      });
    }
  });

  app.delete('/api/eval/intelligence/reports/:id', (req: Request, res: Response) => {
    const deleted = deleteEvalReport(String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Evaluation report not found.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/eval/intelligence/suites', (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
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
      };
      const suite = createCustomBenchmarkSuite(body);
      res.status(201).json({ suite });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create custom benchmark suite.',
      });
    }
  });

  app.delete('/api/eval/intelligence/suites/:id', (req: Request, res: Response) => {
    const deleted = deleteCustomBenchmarkSuite(String(req.params.id || ''));
    if (!deleted) {
      res.status(404).json({ error: 'Custom benchmark suite not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Real Model Evaluation Runner against Connected Local Model (Ollama / vLLM)
  app.post('/api/eval/run', async (req: Request, res: Response) => {
    const cases = Array.isArray(req.body?.cases) ? (req.body.cases as EvalCase[]).slice(0, 12) : [];
    const requestedModel =
      typeof req.body?.modelName === 'string' && SAFE_MODEL_NAME_RE.test(req.body.modelName)
        ? req.body.modelName
        : undefined;

    if (cases.length === 0) {
      res.status(400).json({ error: 'Provide at least one evaluation test case.' });
      return;
    }

    const activeTarget = await selectActiveLocalModel(requestedModel);
    if (!activeTarget) {
      res.status(503).json({
        error:
          'No local open-weight LLM server (Ollama or vLLM) is reachable. Evaluation requires a real local model endpoint and never fabricates benchmark scores.',
      });
      return;
    }

    const results = [];
    for (const c of cases) {
      const t0 = Date.now();
      try {
        let output = '';
        if (activeTarget.provider === 'ollama') {
          const upstream = await fetch(`${activeTarget.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: activeTarget.model,
              messages: [{ role: 'user', content: c.prompt }],
              stream: false,
            }),
            signal: AbortSignal.timeout(45000),
          });
          if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
          const data = (await upstream.json()) as { message?: { content?: string } };
          output = redactPrivateChainOfThought(data.message?.content ?? '').cleanAnswer;
        } else {
          const upstream = await fetch(`${activeTarget.baseUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: activeTarget.model,
              messages: [{ role: 'user', content: c.prompt }],
              stream: false,
            }),
            signal: AbortSignal.timeout(45000),
          });
          if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
          const data = (await upstream.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          output = redactPrivateChainOfThought(data.choices?.[0]?.message?.content ?? '').cleanAnswer;
        }

        const passed = evaluateCaseOutput(c, output);
        results.push({
          caseId: c.id,
          passed,
          output: output.slice(0, 600),
          latencyMs: Date.now() - t0,
        });
      } catch (err) {
        results.push({
          caseId: c.id,
          passed: false,
          output: '',
          latencyMs: Date.now() - t0,
          error: err instanceof Error ? err.message : 'Evaluation call failed',
        });
      }
    }

    res.json({
      model: `${activeTarget.provider}:${activeTarget.model}`,
      results,
    });
  });

  // ============================================================================
  // Section 7: AI Agent System Orchestration Endpoints
  // ============================================================================
  app.get('/api/agents/state', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const state = await getAgentSystemState(req.user?.uid ?? null);
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load agent system state.',
      });
    }
  });

  app.post('/api/agents/runs', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const run = await startAgentRun({
        goal: typeof body.goal === 'string' ? body.goal : '',
        mode: body.mode === 'multi' ? 'multi' : 'single',
        approvalPolicy: body.approvalPolicy,
        datasetText: typeof body.datasetText === 'string' ? body.datasetText : undefined,
        codeSnippet: typeof body.codeSnippet === 'string' ? body.codeSnippet : undefined,
        codeLanguage:
          body.codeLanguage === 'javascript' || body.codeLanguage === 'sql'
            ? body.codeLanguage
            : 'python',
        targetFileToDelete:
          typeof body.targetFileToDelete === 'string' ? body.targetFileToDelete : undefined,
        simulateTransientFailure: Boolean(body.simulateTransientFailure),
        modelName:
          typeof body.modelName === 'string' && SAFE_MODEL_NAME_RE.test(body.modelName)
            ? body.modelName
            : undefined,
        ownerUid: req.user?.uid ?? null,
      });
      res.status(201).json({ run });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to start agent run.',
      });
    }
  });

  app.post('/api/agents/runs/:id/approve', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const runId = String(req.params.id || '');
      const stepId = typeof req.body?.stepId === 'string' ? req.body.stepId : '';
      const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
      const note = typeof req.body?.note === 'string' ? req.body.note : undefined;
      const decidedBy = req.user?.email || 'Local Operator';
      const run = await decideAgentApproval({
        runId,
        stepId,
        decision,
        decidedBy,
        note,
        ownerUid: req.user?.uid ?? null,
      });
      res.json({ run });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Approval decision failed.',
      });
    }
  });

  app.post('/api/agents/runs/:id/recover', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const runId = String(req.params.id || '');
      const stepId = typeof req.body?.stepId === 'string' ? req.body.stepId : '';
      const action = req.body?.action === 'skip' ? 'skip' : 'retry';
      const run = await recoverAgentRunStep({
        runId,
        stepId,
        action,
        ownerUid: req.user?.uid ?? null,
      });
      res.json({ run });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failure recovery action failed.',
      });
    }
  });

  app.post('/api/agents/runs/:id/cancel', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const run = await cancelAgentRun(String(req.params.id || ''), req.user?.uid ?? null);
      res.json({ run });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to cancel agent run.',
      });
    }
  });

  app.get('/api/agents/files/:name', (req: Request, res: Response) => {
    try {
      const file = readWorkspaceFile(String(req.params.name || ''));
      res.json({ file });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Workspace file not found.',
      });
    }
  });

  app.post('/api/agents/files', (req: Request, res: Response) => {
    try {
      const name = typeof req.body?.name === 'string' ? req.body.name : '';
      const content = typeof req.body?.content === 'string' ? req.body.content : '';
      const file = writeWorkspaceFile(name, content);
      res.status(201).json({ file });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save workspace file.',
      });
    }
  });

  app.delete('/api/agents/files/:name', (req: Request, res: Response) => {
    try {
      const result = deleteWorkspaceFile(String(req.params.name || ''));
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete workspace file.',
      });
    }
  });

  app.post('/api/agents/memories', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const memory = await addAgentMemory({
        kind:
          body.kind === 'episodic' || body.kind === 'procedural' ? body.kind : 'semantic',
        scope: typeof body.scope === 'string' ? body.scope : 'global',
        agentRole:
          body.agentRole === 'researcher' ||
          body.agentRole === 'analyst' ||
          body.agentRole === 'coder' ||
          body.agentRole === 'reviewer'
            ? body.agentRole
            : 'orchestrator',
        key: typeof body.key === 'string' ? body.key : '',
        content: typeof body.content === 'string' ? body.content : '',
        tags: Array.isArray(body.tags)
          ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
          : [],
        ownerUid: req.user?.uid ?? null,
      });
      res.status(201).json({ memory });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to save agent memory.',
      });
    }
  });

  app.delete('/api/agents/memories/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      await deleteAgentMemory(String(req.params.id || ''), req.user?.uid ?? null);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete agent memory.',
      });
    }
  });

  app.post('/api/agents/schedules', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const cadence =
        body.cadence === 'every_5m' ||
        body.cadence === 'every_15m' ||
        body.cadence === 'hourly' ||
        body.cadence === 'daily' ||
        body.cadence === 'weekly'
          ? body.cadence
          : 'every_15m';
      const schedule = await createAgentSchedule({
        name: typeof body.name === 'string' ? body.name : '',
        goal: typeof body.goal === 'string' ? body.goal : '',
        mode: body.mode === 'multi' ? 'multi' : 'single',
        cadence,
        requireApproval: body.requireApproval !== false,
        ownerUid: req.user?.uid ?? null,
      });
      res.status(201).json({ schedule });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create agent schedule.',
      });
    }
  });

  app.patch('/api/agents/schedules/:id/toggle', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const schedule = await toggleAgentSchedule(
        String(req.params.id || ''),
        Boolean(req.body?.enabled),
        req.user?.uid ?? null
      );
      res.json({ schedule });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to toggle schedule.',
      });
    }
  });

  app.post('/api/agents/schedules/:id/run', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const result = await triggerScheduledTask(
        String(req.params.id || ''),
        req.user?.uid ?? null
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to trigger scheduled task.',
      });
    }
  });

  app.delete('/api/agents/schedules/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      await deleteAgentSchedule(String(req.params.id || ''), req.user?.uid ?? null);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete schedule.',
      });
    }
  });

  // ============================================================================
  // SECTION 8, 9 & 10: PERFORMANCE MONITORING, OPTIMIZATION, DATASETS, RESEARCH, DOCS & SETTINGS
  // ============================================================================

  app.get('/api/performance/state', async (_req: Request, res: Response) => {
    try {
      const state = await getPerformanceDashboardState();
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load performance telemetry.',
      });
    }
  });

  app.delete('/api/performance/metrics', (_req: Request, res: Response) => {
    clearPerformanceSamples();
    res.json({ ok: true });
  });

  app.put('/api/performance/optimization', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      updateOptimizationProfile(req.body ?? {});
      const state = await getPerformanceDashboardState();
      res.json(state);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid optimization settings.',
      });
    }
  });

  app.post('/api/performance/auto-optimize', optionalAuth, async (_req: AuthRequest, res: Response) => {
    try {
      const state = await runAutoOptimizeForHardware();
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Auto-optimization failed.',
      });
    }
  });

  app.post('/api/performance/benchmark', optionalAuth, async (req: AuthRequest, res: Response) => {
    const queueDepthAtStart = enterInferenceQueue();
    const start = Date.now();
    try {
      const prompt =
        typeof req.body?.prompt === 'string' && req.body.prompt.trim()
          ? req.body.prompt.trim().slice(0, 600)
          : 'Write a Python function for Fibonacci numbers and explain KV caching.';
      const loadStart = Date.now();
      const result = await generateBuiltinLocalAnswer({
        prompt,
        taskType: 'coding',
        mathResult: null,
        logicResult: { detected: false, conclusion: '', verificationSteps: [] },
        sources: [],
        allowOpenLookup: false,
      });
      const modelLoadMs = getOrTrackModelLoadMs('bharat-local-engine', Date.now() - loadStart);
      const ttftMs = Math.max(4, Math.round((Date.now() - start) * 0.35));
      const totalTimeMs = Math.max(ttftMs + 5, Date.now() - start);
      const tokensGenerated = Math.max(24, Math.round(result.markdown.length / 4));
      const tokensPerSecond =
        Math.round((tokensGenerated / Math.max(0.04, totalTimeMs / 1000)) * 10) / 10;

      const sample = recordPerformanceSample({
        endpoint: '/api/performance/benchmark',
        modelId: 'bharat-local-engine',
        engine: 'local_sovereign',
        ttftMs,
        totalTimeMs,
        tokensGenerated,
        tokensPerSecond,
        modelLoadMs,
        queueDepthAtStart,
        status: 'ok',
      });
      const state = await getPerformanceDashboardState();
      res.json({ sample, state });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Benchmark failed.',
      });
    } finally {
      leaveInferenceQueue();
    }
  });

  // Dataset Manager Endpoints
  app.get('/api/datasets', (_req: Request, res: Response) => {
    res.json({ datasets: listManagedDatasets() });
  });

  app.post('/api/datasets', optionalAuth, (req: AuthRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const format =
        body.format === 'csv' || body.format === 'txt' ? body.format : 'jsonl';
      const pipelineType =
        body.pipelineType === 'scratch_nn' || body.pipelineType === 'custom_embedding'
          ? body.pipelineType
          : 'finetune_pretrained';
      const result = createManagedDataset({
        name: typeof body.name === 'string' ? body.name : '',
        description: typeof body.description === 'string' ? body.description : '',
        format,
        pipelineType,
        rawContent: typeof body.rawContent === 'string' ? body.rawContent : '',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create dataset.',
      });
    }
  });

  app.delete('/api/datasets/:id', optionalAuth, (req: AuthRequest, res: Response) => {
    const ok = deleteManagedDataset(String(req.params.id || ''));
    if (!ok) {
      res.status(404).json({ error: 'Dataset not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // Deep Research Engine
  app.post('/api/research/deep', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const query = typeof req.body?.query === 'string' ? req.body.query : '';
      const depth =
        req.body?.depth === 'quick' || req.body?.depth === 'comprehensive'
          ? req.body.depth
          : 'standard';
      const report = await runDeepResearch(query, depth);
      res.json({ report });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Deep research failed.',
      });
    }
  });

  // Document Intelligence Engine
  app.post('/api/documents/analyze', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const result = await analyzeDocumentIntelligence({
        filename: typeof body.filename === 'string' ? body.filename : 'document.txt',
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : undefined,
        rawText: typeof body.rawText === 'string' ? body.rawText : undefined,
        base64Data: typeof body.base64Data === 'string' ? body.base64Data : undefined,
        question: typeof body.question === 'string' ? body.question : undefined,
      });
      res.json({ result });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Document analysis failed.',
      });
    }
  });

  // Runtime Engine Settings & Backend Architecture Inspection
  app.get('/api/settings/engines', (_req: Request, res: Response) => {
    res.json({ settings: getEngineConfig() });
  });

  app.put('/api/settings/engines', optionalAuth, (req: AuthRequest, res: Response) => {
    try {
      const settings = updateRuntimeEngineSettings(req.body ?? {});
      res.json({ settings });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid engine endpoint settings.',
      });
    }
  });

  app.get('/api/backend/architecture', (_req: Request, res: Response) => {
    res.json({ architecture: inspectBackendArchitecture() });
  });

  // --- Section 11, 12, 13, 14, 15: Local JWT/scrypt Auth, DB Inspector, Security & Deployment ---
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { email?: string; password?: string; displayName?: string };
      const result = await registerLocalUser({
        email: String(body.email || ''),
        password: String(body.password || ''),
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        ipAddress: getClientIp(req),
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Registration failed.',
      });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { email?: string; password?: string };
      const result = await loginLocalUser({
        email: String(body.email || ''),
        password: String(body.password || ''),
        ipAddress: getClientIp(req),
      });
      res.json(result);
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Authentication failed.',
      });
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthRequest, res: Response) => {
    res.json({
      user: {
        uid: req.user?.uid,
        email: req.user?.email,
        displayName: req.user?.name || '',
        role: req.user?.role || 'member',
        authProvider: req.user?.authProvider || 'firebase',
      },
    });
  });

  app.get('/api/ops/hardware', async (_req: Request, res: Response) => {
    try {
      const report = await probeRealMachineHardware();
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Hardware probe failed.' });
    }
  });

  app.get('/api/ops/database', async (_req: Request, res: Response) => {
    try {
      const database = await inspectPostgresDatabaseLive();
      res.json({ database });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Database inspection failed.' });
    }
  });

  app.get('/api/ops/security', optionalAuth, async (req: AuthRequest, res: Response) => {
    try {
      const auditLogs = await listAuditLogs({
        actorUid: req.user?.uid,
        actorRole: req.user?.role,
        limit: 30,
      });
      res.json({
        secrets: getSecretManagementStatus(),
        policies: {
          passwordHashing: 'Node crypto.scrypt (N=16384, r=8, p=1, 16-byte random salt, timingSafeEqual)',
          jwtAlgorithm: 'RFC 7519 HS256 (12h expiry, in-memory client token, server-side verification)',
          rbacRoles: ['admin', 'developer', 'member'],
          rateLimitApiPerMin: 180,
          rateLimitAuthPerMin: 25,
          maxUploadLimitsMb: { document: 20, image: 15, video: 150, audio: 50, dataset: 50 },
          sandboxIsolated: true,
          promptInjectionGuardActive: true,
        },
        auditLogs,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Security overview failed.' });
    }
  });

  app.post('/api/ops/security/test-injection', optionalAuth, async (req: AuthRequest, res: Response) => {
    const prompt = String((req.body as { prompt?: string } | undefined)?.prompt || '');
    const result = scanPromptForInjection(prompt);
    if (!result.safe) {
      await recordAuditLog({
        actorUid: req.user?.uid,
        actorEmail: req.user?.email || 'anonymous',
        category: 'security',
        severity: result.severity === 'critical' ? 'critical' : 'warn',
        action: 'prompt_injection_scan_flagged',
        resource: '/api/ops/security/test-injection',
        ipAddress: getClientIp(req),
        details: { riskScore: result.riskScore, matchedPatterns: result.matchedPatterns },
      });
    }
    res.json({ result });
  });

  app.post('/api/ops/security/test-upload', optionalAuth, async (req: AuthRequest, res: Response) => {
    const body = (req.body ?? {}) as {
      filename?: string;
      mimeType?: string;
      sizeBytes?: number;
      base64Header?: string;
      category?: 'document' | 'image' | 'video' | 'audio' | 'dataset';
    };
    const result = validateFileUpload({
      filename: String(body.filename || 'sample.pdf'),
      mimeType: String(body.mimeType || 'application/pdf'),
      sizeBytes: Number(body.sizeBytes || 1024),
      base64Header: typeof body.base64Header === 'string' ? body.base64Header : undefined,
      category: body.category || 'document',
    });
    if (!result.valid) {
      await recordAuditLog({
        actorUid: req.user?.uid,
        actorEmail: req.user?.email || 'anonymous',
        category: 'upload',
        severity: 'warn',
        action: 'upload_validation_rejected',
        resource: result.sanitizedFilename,
        ipAddress: getClientIp(req),
        details: { errors: result.errors },
      });
    }
    res.json({ result });
  });

  app.get('/api/ops/deployment', (_req: Request, res: Response) => {
    res.json({ deployment: inspectDeploymentAndReadiness() });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bharat AI Sovereign Open-Weight Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Bharat AI server:', err);
  process.exit(1);
});
