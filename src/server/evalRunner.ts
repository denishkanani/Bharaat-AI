import { execFile } from 'child_process';
import os from 'os';
import { promisify } from 'util';
import type {
  CustomBenchmarkSuite,
  EvalAutoPolicy,
  EvalCodeSandboxOutcome,
  EvalDomainId,
  EvalExecutionMode,
  EvalQuestion,
  EvalQuestionResult,
  EvalSuiteType,
  EvalTriggerSource,
  IntelligenceEvalReport,
} from '../types/bharat.ts';
import {
  ALL_EVAL_DOMAINS,
  EVAL_BANK_VERSION,
  EVAL_METHODOLOGY_NOTE,
  VERSIONED_QUESTION_BANK,
  computeDomainAndOverallScores,
  extractCodeForSandbox,
  gradeEvalQuestion,
  selectQuestionsForSuite,
} from '../utils/evalEngine.ts';
import { redactPrivateChainOfThought } from '../utils/modelOrchestrator.ts';
import { executeCodeInSandbox } from './codeSandbox.ts';
import { getEngineConfig, selectActiveLocalModel } from './localInference.ts';

const execFileAsync = promisify(execFile);

const MAX_STORED_REPORTS = 100;
const MAX_CUSTOM_SUITES = 30;
const SAFE_MODEL_RE = /^[a-zA-Z0-9._:/-]{1,120}$/;

let autoEvalPolicy: EvalAutoPolicy = {
  autoEvalOnInstall: true,
  autoEvalOnTrain: true,
  autoEvalOnFineTune: true,
  defaultSuite: 'quick_5',
};

const evalReportsStore: IntelligenceEvalReport[] = [];
const customSuitesStore: CustomBenchmarkSuite[] = [];

interface ResourceSnapshot {
  usedRamGb: number;
  usedVramGb: number | null;
  gpuName: string;
}

async function sampleHostResources(): Promise<ResourceSnapshot> {
  const totalRam = os.totalmem();
  const freeRam = os.freemem();
  const usedRamGb = Math.round(((totalRam - freeRam) / 1024 ** 3) * 100) / 100;

  let usedVramGb: number | null = null;
  let gpuName = 'CPU Only (No NVIDIA GPU detected)';

  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      ['--query-gpu=name,memory.used', '--format=csv,noheader,nounits'],
      { timeout: 1500, maxBuffer: 16 * 1024 }
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (firstLine) {
      const [name, usedMiB] = firstLine.split(',').map((s) => s.trim());
      const vramMb = Number(usedMiB);
      if (name) gpuName = name;
      if (Number.isFinite(vramMb)) {
        usedVramGb = Math.round((vramMb / 1024) * 100) / 100;
      }
    }
  } catch {
    // Host has no nvidia-smi GPU; report CPU Only honestly
  }

  return { usedRamGb, usedVramGb, gpuName };
}

async function runSandboxForQuestion(
  question: EvalQuestion,
  modelResponse: string
): Promise<EvalCodeSandboxOutcome | undefined> {
  if (!question.sandbox) return undefined;

  const extracted = extractCodeForSandbox(modelResponse, question.sandbox.language);
  if (!extracted) {
    return {
      executed: false,
      language: question.sandbox.language,
      runtime: 'Code Extractor',
      passedTests: 0,
      totalTests: 0,
      sandboxScore: 0,
      maxSandboxPoints: question.sandbox.maxSandboxPoints,
      testDetails: [],
      stdout: '',
      stderr: `No ${question.sandbox.language} code block or ${question.sandbox.functionName} implementation was found in the response.`,
      durationMs: 0,
    };
  }

  const combinedSource = `${extracted}\n\n${question.sandbox.harnessCode}`;
  const execResult = await executeCodeInSandbox(question.sandbox.language, combinedSource);

  const marker = '__BHARAT_EVAL_JSON__';
  const markerIdx = execResult.stdout.lastIndexOf(marker);
  let testDetails: Array<{ name: string; passed: boolean; detail: string }> = [];

  if (markerIdx !== -1) {
    const jsonRaw = execResult.stdout.slice(markerIdx + marker.length).trim().split('\n')[0];
    try {
      const parsed = JSON.parse(jsonRaw) as Array<{ name?: string; passed?: boolean; detail?: string }>;
      if (Array.isArray(parsed)) {
        testDetails = parsed.map((t, i) => ({
          name: String(t.name || `test_${i + 1}`),
          passed: Boolean(t.passed),
          detail: String(t.detail || ''),
        }));
      }
    } catch {
      // Malformed test output
    }
  }

  const totalTests = testDetails.length;
  const passedTests = testDetails.filter((t) => t.passed).length;
  const sandboxScore =
    totalTests > 0
      ? Math.round((passedTests / totalTests) * question.sandbox.maxSandboxPoints * 10) / 10
      : 0;

  const cleanStdout =
    markerIdx !== -1 ? execResult.stdout.slice(0, markerIdx).trim() : execResult.stdout.trim();

  return {
    executed: execResult.executed,
    language: question.sandbox.language,
    runtime: execResult.runtime,
    passedTests,
    totalTests,
    sandboxScore,
    maxSandboxPoints: question.sandbox.maxSandboxPoints,
    testDetails,
    stdout: cleanStdout.slice(0, 1200),
    stderr: execResult.stderr.slice(0, 1200),
    durationMs: execResult.durationMs,
  };
}

async function queryLocalOpenWeightModel(params: {
  provider: 'ollama' | 'vllm';
  baseUrl: string;
  model: string;
  prompt: string;
}): Promise<{
  text: string;
  durationMs: number;
  tokensGenerated?: number;
  tokensPerSec?: number;
}> {
  const t0 = Date.now();
  const evalSystemPrompt =
    'You are being evaluated on technical rigor and accuracy. Provide clear, verifiable final answers, concise reasoning steps, exact numbers, and clean runnable code when requested. Do not output private chain-of-thought.';

  if (params.provider === 'ollama') {
    const res = await fetch(`${params.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: params.model,
        messages: [
          { role: 'system', content: evalSystemPrompt },
          { role: 'user', content: params.prompt },
        ],
        stream: false,
        options: { temperature: 0.1 },
      }),
      signal: AbortSignal.timeout(60000),
    });

    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      message?: { content?: string };
      eval_count?: number;
      eval_duration?: number;
    };
    const durationMs = Date.now() - t0;
    const cleaned = redactPrivateChainOfThought(data.message?.content ?? '').cleanAnswer;
    const tokensGenerated = typeof data.eval_count === 'number' ? data.eval_count : undefined;
    const tokensPerSec =
      typeof data.eval_count === 'number' &&
      typeof data.eval_duration === 'number' &&
      data.eval_duration > 0
        ? Math.round((data.eval_count / (data.eval_duration / 1e9)) * 10) / 10
        : undefined;

    return { text: cleaned, durationMs, tokensGenerated, tokensPerSec };
  }

  // OpenAI-compatible vLLM / llama.cpp endpoint
  const res = await fetch(`${params.baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: params.model,
      messages: [
        { role: 'system', content: evalSystemPrompt },
        { role: 'user', content: params.prompt },
      ],
      temperature: 0.1,
      stream: false,
    }),
    signal: AbortSignal.timeout(60000),
  });

  if (!res.ok) {
    throw new Error(`vLLM returned HTTP ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { completion_tokens?: number };
  };
  const durationMs = Date.now() - t0;
  const cleaned = redactPrivateChainOfThought(data.choices?.[0]?.message?.content ?? '').cleanAnswer;
  const tokensGenerated =
    typeof data.usage?.completion_tokens === 'number' ? data.usage.completion_tokens : undefined;
  const tokensPerSec =
    tokensGenerated && durationMs > 0
      ? Math.round((tokensGenerated / (durationMs / 1000)) * 10) / 10
      : undefined;

  return { text: cleaned, durationMs, tokensGenerated, tokensPerSec };
}

export function getIntelligenceEvalState() {
  return {
    bankVersion: EVAL_BANK_VERSION,
    methodologyNote: EVAL_METHODOLOGY_NOTE,
    policy: { ...autoEvalPolicy },
    questionBank: VERSIONED_QUESTION_BANK,
    customSuites: [...customSuitesStore],
    reports: [...evalReportsStore],
  };
}

export function updateEvalAutoPolicy(patch: Partial<EvalAutoPolicy>): EvalAutoPolicy {
  autoEvalPolicy = {
    autoEvalOnInstall:
      typeof patch.autoEvalOnInstall === 'boolean'
        ? patch.autoEvalOnInstall
        : autoEvalPolicy.autoEvalOnInstall,
    autoEvalOnTrain:
      typeof patch.autoEvalOnTrain === 'boolean'
        ? patch.autoEvalOnTrain
        : autoEvalPolicy.autoEvalOnTrain,
    autoEvalOnFineTune:
      typeof patch.autoEvalOnFineTune === 'boolean'
        ? patch.autoEvalOnFineTune
        : autoEvalPolicy.autoEvalOnFineTune,
    defaultSuite:
      patch.defaultSuite === 'extended_15' || patch.defaultSuite === 'quick_5'
        ? patch.defaultSuite
        : autoEvalPolicy.defaultSuite,
  };
  return { ...autoEvalPolicy };
}

export function createCustomBenchmarkSuite(payload: {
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
}): CustomBenchmarkSuite {
  const name = String(payload.name || '').trim().slice(0, 90);
  if (!name) throw new Error('Custom benchmark suite name is required.');

  const rawQuestions = Array.isArray(payload.questions) ? payload.questions.slice(0, 20) : [];
  if (rawQuestions.length === 0) {
    throw new Error('Add at least one benchmark question to create a custom suite.');
  }

  const questions: EvalQuestion[] = rawQuestions.map((q, idx) => {
    const domain: EvalDomainId = ALL_EVAL_DOMAINS.includes(q.domain) ? q.domain : 'mathematics';
    const keywords = (Array.isArray(q.expectedKeywords) ? q.expectedKeywords : [])
      .map((k) => String(k).trim())
      .filter(Boolean)
      .slice(0, 8);

    const rubric: EvalQuestion['rubric'] = [];
    if (typeof q.expectedNumber === 'number' && Number.isFinite(q.expectedNumber)) {
      rubric.push({
        id: `num-${idx + 1}`,
        label: `Numeric answer matches ${q.expectedNumber}`,
        maxPoints: keywords.length > 0 ? 12 : 20,
        kind: 'numeric',
        expectedNumber: q.expectedNumber,
        tolerance: Math.max(0.05, Math.abs(q.expectedNumber) * 0.01),
        explanation: `Verifies numeric value ${q.expectedNumber}.`,
      });
    }
    if (keywords.length > 0) {
      rubric.push({
        id: `kw-${idx + 1}`,
        label: `Addresses required key concepts (${keywords.slice(0, 4).join(', ')})`,
        maxPoints: rubric.length > 0 ? 8 : 20,
        kind: 'keywords_any',
        keywords,
        explanation: `Checks for required domain evidence: ${keywords.join(', ')}.`,
      });
    }
    if (rubric.length === 0) {
      rubric.push({
        id: `ref-${idx + 1}`,
        label: 'Matches key terminology from reference solution',
        maxPoints: 20,
        kind: 'keywords_any',
        keywords: String(q.referenceSolution || '')
          .split(/\s+/)
          .filter((w) => w.length >= 5)
          .slice(0, 6),
        explanation: 'Checks overlap with reference solution concepts.',
      });
    }

    return {
      id: `custom-${Date.now()}-${idx + 1}`,
      domain,
      subtopic: String(q.subtopic || 'Custom Rubric').trim().slice(0, 60),
      difficulty: 'hard',
      title: String(q.title || `Custom Question ${idx + 1}`).trim().slice(0, 120),
      prompt: String(q.prompt || '').trim().slice(0, 3000),
      referenceSolution: String(q.referenceSolution || '').trim().slice(0, 3000),
      maxPoints: 20,
      rubric,
    };
  });

  const suite: CustomBenchmarkSuite = {
    id: `suite-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description: String(payload.description || '').trim().slice(0, 300),
    createdAt: Date.now(),
    bankVersion: EVAL_BANK_VERSION,
    questions,
  };

  customSuitesStore.unshift(suite);
  if (customSuitesStore.length > MAX_CUSTOM_SUITES) {
    customSuitesStore.length = MAX_CUSTOM_SUITES;
  }
  return suite;
}

export function deleteCustomBenchmarkSuite(suiteId: string): boolean {
  const idx = customSuitesStore.findIndex((s) => s.id === suiteId);
  if (idx === -1) return false;
  customSuitesStore.splice(idx, 1);
  return true;
}

export function deleteEvalReport(reportId: string): boolean {
  const idx = evalReportsStore.findIndex((r) => r.id === reportId);
  if (idx === -1) return false;
  evalReportsStore.splice(idx, 1);
  return true;
}

function storeReport(report: IntelligenceEvalReport) {
  evalReportsStore.unshift(report);
  if (evalReportsStore.length > MAX_STORED_REPORTS) {
    evalReportsStore.length = MAX_STORED_REPORTS;
  }
}

export async function runIntelligenceEvaluation(params: {
  modelName?: string;
  modelVersion?: string;
  suiteType?: EvalSuiteType;
  customSuiteId?: string;
  trigger?: EvalTriggerSource;
  executionMode?: EvalExecutionMode;
  submittedAnswers?: Record<string, string>;
}): Promise<IntelligenceEvalReport> {
  const startWall = Date.now();
  const suiteType: EvalSuiteType =
    params.suiteType === 'extended_15' || params.suiteType === 'custom'
      ? params.suiteType
      : 'quick_5';
  const trigger: EvalTriggerSource = params.trigger ?? 'manual';
  const executionMode: EvalExecutionMode =
    params.executionMode === 'submitted_answers' ? 'submitted_answers' : 'live_local_model';

  const customSuite =
    suiteType === 'custom'
      ? customSuitesStore.find((s) => s.id === params.customSuiteId) ?? null
      : null;

  if (suiteType === 'custom' && !customSuite) {
    throw new Error('Selected custom benchmark suite was not found.');
  }

  const questions = selectQuestionsForSuite(suiteType, customSuite);
  const suiteName =
    suiteType === 'custom' && customSuite
      ? customSuite.name
      : suiteType === 'extended_15'
      ? 'Extended 15-Question Benchmark Suite'
      : 'Quick 5-Question Intelligence Test';

  const sanitizedModelName =
    typeof params.modelName === 'string' && SAFE_MODEL_RE.test(params.modelName.trim())
      ? params.modelName.trim()
      : '';
  const sanitizedVersion =
    typeof params.modelVersion === 'string' && params.modelVersion.trim()
      ? params.modelVersion.trim().slice(0, 60)
      : 'latest';

  const startRes = await sampleHostResources();
  let peakRamGb = startRes.usedRamGb;
  let peakVramGb = startRes.usedVramGb;
  let gpuName = startRes.gpuName;

  const updatePeaks = (snap: ResourceSnapshot) => {
    if (snap.usedRamGb > peakRamGb) peakRamGb = snap.usedRamGb;
    if (snap.usedVramGb !== null) {
      peakVramGb = peakVramGb === null ? snap.usedVramGb : Math.max(peakVramGb, snap.usedVramGb);
    }
    if (snap.gpuName) gpuName = snap.gpuName;
  };

  // Mode 1: Live local open-weight model evaluation (NEVER fabricates scores if offline!)
  if (executionMode === 'live_local_model') {
    const activeTarget = await selectActiveLocalModel(sanitizedModelName || undefined);
    if (!activeTarget) {
      const cfg = getEngineConfig();
      const emptyDomains = computeDomainAndOverallScores([]);
      const offlineReport: IntelligenceEvalReport = {
        id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        modelName: sanitizedModelName || 'No Local Model Connected',
        modelVersion: sanitizedVersion,
        provider: 'ollama',
        suiteType,
        suiteName,
        customSuiteId: customSuite?.id,
        bankVersion: EVAL_BANK_VERSION,
        trigger,
        executionMode,
        status: 'offline_not_run',
        offlineReason: `No live local open-weight inference server (Ollama at ${cfg.ollamaUrl} or vLLM at ${cfg.vllmUrl}) responded. Zero scores were fabricated. Start Ollama/vLLM to run live inference, or switch to "Grade Submitted Answers" to execute the real isolated code sandbox and transparent rubric grader immediately.`,
        evaluatedAt: Date.now(),
        durationMs: Date.now() - startWall,
        tokensPerSec: null,
        peakRamGb,
        peakVramGb,
        gpuName,
        overallScore: 0,
        maxScore: 100,
        correctCount: 0,
        incorrectCount: 0,
        totalQuestions: questions.length,
        domainScores: emptyDomains.domainScores,
        questionResults: [],
        errorAnalysis: [],
        methodologyNote: EVAL_METHODOLOGY_NOTE,
      };
      // Do not pollute historical score charts with unexecuted offline attempts
      return offlineReport;
    }

    const questionResults: EvalQuestionResult[] = [];
    const speeds: number[] = [];

    for (const q of questions) {
      const qStart = Date.now();
      try {
        const gen = await queryLocalOpenWeightModel({
          provider: activeTarget.provider,
          baseUrl: activeTarget.baseUrl,
          model: activeTarget.model,
          prompt: q.prompt,
        });
        if (typeof gen.tokensPerSec === 'number') speeds.push(gen.tokensPerSec);
        updatePeaks(await sampleHostResources());

        const sandboxOutcome = q.sandbox ? await runSandboxForQuestion(q, gen.text) : undefined;
        const graded = gradeEvalQuestion({
          question: q,
          modelResponse: gen.text,
          sandboxResult: sandboxOutcome,
          durationMs: Date.now() - qStart,
          tokensGenerated: gen.tokensGenerated,
          tokensPerSec: gen.tokensPerSec,
        });
        questionResults.push(graded);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Local model inference error';
        questionResults.push({
          questionId: q.id,
          domain: q.domain,
          subtopic: q.subtopic,
          title: q.title,
          prompt: q.prompt,
          modelResponse: '',
          referenceSolution: q.referenceSolution,
          score: 0,
          maxPoints: q.maxPoints,
          isCorrect: false,
          gradingMethod: 'not_executed',
          rubricBreakdown: q.rubric.map((r) => ({
            criterionId: r.id,
            label: r.label,
            awardedPoints: 0,
            maxPoints: r.maxPoints,
            passed: false,
            detail: errMsg,
          })),
          detectedErrors: [
            {
              questionId: q.id,
              domain: q.domain,
              category: 'execution',
              message: `Inference failed: ${errMsg}`,
            },
          ],
          durationMs: Date.now() - qStart,
        });
      }
    }

    const agg = computeDomainAndOverallScores(questionResults);
    const avgSpeed =
      speeds.length > 0
        ? Math.round((speeds.reduce((a, b) => a + b, 0) / speeds.length) * 10) / 10
        : null;

    const report: IntelligenceEvalReport = {
      id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      modelName: activeTarget.model,
      modelVersion: sanitizedVersion,
      provider: activeTarget.provider,
      suiteType,
      suiteName,
      customSuiteId: customSuite?.id,
      bankVersion: EVAL_BANK_VERSION,
      trigger,
      executionMode,
      status: 'completed',
      evaluatedAt: Date.now(),
      durationMs: Date.now() - startWall,
      tokensPerSec: avgSpeed,
      peakRamGb,
      peakVramGb,
      gpuName,
      overallScore: agg.overallScore,
      maxScore: agg.maxScore,
      correctCount: agg.correctCount,
      incorrectCount: agg.incorrectCount,
      totalQuestions: questionResults.length,
      domainScores: agg.domainScores,
      questionResults,
      errorAnalysis: questionResults.flatMap((q) => q.detectedErrors),
      methodologyNote: EVAL_METHODOLOGY_NOTE,
    };

    storeReport(report);
    return report;
  }

  // Mode 2: Transparent Submitted Answers Grading (Real isolated Python/JS sandbox + deterministic rubric)
  const submitted = params.submittedAnswers ?? {};
  const questionResults: EvalQuestionResult[] = [];

  for (const q of questions) {
    const qStart = Date.now();
    const answerText = typeof submitted[q.id] === 'string' ? submitted[q.id].slice(0, 16000) : '';
    const sandboxOutcome = q.sandbox ? await runSandboxForQuestion(q, answerText) : undefined;
    updatePeaks(await sampleHostResources());

    const graded = gradeEvalQuestion({
      question: q,
      modelResponse: answerText,
      sandboxResult: sandboxOutcome,
      durationMs: Date.now() - qStart,
    });
    questionResults.push(graded);
  }

  const agg = computeDomainAndOverallScores(questionResults);
  const report: IntelligenceEvalReport = {
    id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    modelName: sanitizedModelName || 'qwen2.5:7b',
    modelVersion: sanitizedVersion,
    provider: 'submitted_audit',
    suiteType,
    suiteName,
    customSuiteId: customSuite?.id,
    bankVersion: EVAL_BANK_VERSION,
    trigger,
    executionMode: 'submitted_answers',
    status: 'completed',
    evaluatedAt: Date.now(),
    durationMs: Date.now() - startWall,
    tokensPerSec: null,
    peakRamGb,
    peakVramGb,
    gpuName,
    overallScore: agg.overallScore,
    maxScore: agg.maxScore,
    correctCount: agg.correctCount,
    incorrectCount: agg.incorrectCount,
    totalQuestions: questionResults.length,
    domainScores: agg.domainScores,
    questionResults,
    errorAnalysis: questionResults.flatMap((q) => q.detectedErrors),
    methodologyNote: EVAL_METHODOLOGY_NOTE,
  };

  storeReport(report);
  return report;
}

export async function triggerAutoEvaluationIfEnabled(params: {
  trigger: 'model_installed' | 'model_trained' | 'model_fine_tuned';
  modelName: string;
  modelVersion?: string;
}): Promise<IntelligenceEvalReport | null> {
  const shouldRun =
    (params.trigger === 'model_installed' && autoEvalPolicy.autoEvalOnInstall) ||
    (params.trigger === 'model_trained' && autoEvalPolicy.autoEvalOnTrain) ||
    (params.trigger === 'model_fine_tuned' && autoEvalPolicy.autoEvalOnFineTune);

  if (!shouldRun) return null;

  return runIntelligenceEvaluation({
    modelName: params.modelName,
    modelVersion: params.modelVersion || params.trigger,
    suiteType: autoEvalPolicy.defaultSuite,
    trigger: params.trigger,
    executionMode: 'live_local_model',
  });
}
