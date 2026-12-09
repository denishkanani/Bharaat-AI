import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { agentMemories, agentRuns, agentSchedules } from '../db/schema.ts';
import type {
  AgentApprovalGatePolicy,
  AgentExecutionMode,
  AgentMemoryItem,
  AgentMemoryKind,
  AgentRoleId,
  AgentRunRecord,
  AgentScheduleCadence,
  AgentScheduleItem,
  AgentStepRecord,
  AgentSystemState,
  AgentWorkspaceFile,
  CodeLanguage,
} from '../types/bharat.ts';
import {
  DEFAULT_TELEMETRY_CSV,
  analyzeStructuredDataset,
  buildAgentExecutionPlan,
  buildAgentMarkdownReport,
  computeAgentMonitoringMetrics,
  computeNextScheduleRun,
  searchAgentMemory,
} from '../utils/agentCore.ts';
import { executeCodeInSandbox } from './codeSandbox.ts';
import { researchOpenWeb } from './openResearch.ts';

const WORKSPACE_ROOT = path.resolve(os.tmpdir(), 'bharat-agent-workspace');
const SAFE_FILENAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
const MAX_WORKSPACE_FILES = 60;
const MAX_FILE_BYTES = 512 * 1024;
const MAX_RUNS_MEMORY = 40;

const runsStore = new Map<string, AgentRunRecord>();
const memoriesStore = new Map<string, AgentMemoryItem>();
const schedulesStore = new Map<string, AgentScheduleItem>();
let seeded = false;
let schedulerTimerStarted = false;

function ensureJailedWorkspace(): string {
  if (!fs.existsSync(WORKSPACE_ROOT)) {
    fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });
  }
  const csvPath = path.resolve(WORKSPACE_ROOT, 'cluster_telemetry.csv');
  if (!fs.existsSync(csvPath)) {
    fs.writeFileSync(csvPath, DEFAULT_TELEMETRY_CSV, 'utf8');
  }
  const scratchPath = path.resolve(WORKSPACE_ROOT, 'temp_scratch.txt');
  if (!fs.existsSync(scratchPath)) {
    fs.writeFileSync(
      scratchPath,
      'Temporary scratchpad created for destructive approval-gate verification.\nSafe to delete once reviewed by an operator.\n',
      'utf8'
    );
  }
  return WORKSPACE_ROOT;
}

export function resolveJailedWorkspacePath(rawFilename: string): {
  filename: string;
  fullPath: string;
} {
  const baseDir = ensureJailedWorkspace();
  const cleanName = path.basename(String(rawFilename || '').trim());
  if (!SAFE_FILENAME_RE.test(cleanName) || cleanName.includes('..')) {
    throw new Error(
      'Invalid workspace filename. Use letters, digits, dots, hyphens, or underscores (no paths).'
    );
  }
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    throw new Error('Access denied: path escapes isolated agent workspace.');
  }
  return { filename: cleanName, fullPath: resolved };
}

export function listWorkspaceFiles(): AgentWorkspaceFile[] {
  const baseDir = ensureJailedWorkspace();
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const files: AgentWorkspaceFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    try {
      const { filename, fullPath } = resolveJailedWorkspacePath(entry.name);
      const stat = fs.statSync(fullPath);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const ext = path.extname(filename).replace(/^\./, '').toLowerCase() || 'txt';
      files.push({
        name: filename,
        sizeBytes: stat.size,
        updatedAt: stat.mtime.toISOString(),
        format: ext,
        preview: raw.slice(0, 600),
      });
    } catch {
      // Skip unreadable file
    }
  }

  return files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function readWorkspaceFile(rawFilename: string): {
  name: string;
  content: string;
  sizeBytes: number;
} {
  const { filename, fullPath } = resolveJailedWorkspacePath(rawFilename);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Workspace file "${filename}" not found.`);
  }
  const stat = fs.statSync(fullPath);
  if (stat.size > MAX_FILE_BYTES) {
    throw new Error(`Workspace file "${filename}" exceeds ${MAX_FILE_BYTES / 1024} KB limit.`);
  }
  return {
    name: filename,
    content: fs.readFileSync(fullPath, 'utf8'),
    sizeBytes: stat.size,
  };
}

export function writeWorkspaceFile(
  rawFilename: string,
  content: string
): AgentWorkspaceFile {
  const { filename, fullPath } = resolveJailedWorkspacePath(rawFilename);
  const existingFiles = listWorkspaceFiles();
  if (!fs.existsSync(fullPath) && existingFiles.length >= MAX_WORKSPACE_FILES) {
    throw new Error(`Agent workspace file limit (${MAX_WORKSPACE_FILES}) reached.`);
  }
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > MAX_FILE_BYTES) {
    throw new Error(`File content exceeds ${MAX_FILE_BYTES / 1024} KB limit.`);
  }
  fs.writeFileSync(fullPath, content, 'utf8');
  const stat = fs.statSync(fullPath);
  return {
    name: filename,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    format: path.extname(filename).replace(/^\./, '').toLowerCase() || 'txt',
    preview: content.slice(0, 600),
  };
}

export function deleteWorkspaceFile(rawFilename: string): { deleted: boolean; name: string } {
  const { filename, fullPath } = resolveJailedWorkspacePath(rawFilename);
  if (!fs.existsSync(fullPath)) {
    return { deleted: false, name: filename };
  }
  fs.unlinkSync(fullPath);
  return { deleted: true, name: filename };
}

function seedAgentStateOnce() {
  if (seeded) return;
  seeded = true;
  ensureJailedWorkspace();

  const nowIso = new Date().toISOString();
  const starterMemories: AgentMemoryItem[] = [
    {
      id: 'mem-seed-1',
      kind: 'semantic',
      scope: 'infrastructure',
      agentRole: 'analyst',
      key: 'cluster_error_sla',
      content:
        'Production GPU inference nodes must stay below 2.0% error rate and 700ms p95 latency. Any node above 2.0% error rate requires immediate outlier flagging.',
      tags: ['telemetry', 'sla', 'outlier', 'gpu'],
      createdAt: nowIso,
    },
    {
      id: 'mem-seed-2',
      kind: 'procedural',
      scope: 'security',
      agentRole: 'orchestrator',
      key: 'approval_gate_policy',
      content:
        'Always pause for human operator approval before external web search queries, persistent file overwrites, or file deletions inside the agent workspace.',
      tags: ['approval', 'safety', 'governance'],
      createdAt: nowIso,
    },
    {
      id: 'mem-seed-3',
      kind: 'semantic',
      scope: 'models',
      agentRole: 'researcher',
      key: 'sovereign_open_weight_stack',
      content:
        'Bharat AI routes agent tasks exclusively to locally hosted open-weight models (Qwen2.5, Llama 3.2, DeepSeek-R1, Mistral Nemo, Gemma 2) and locally controlled SearXNG / arXiv / Wikipedia retrieval.',
      tags: ['open-weight', 'llm', 'inference', 'searxng'],
      createdAt: nowIso,
    },
  ];
  for (const m of starterMemories) {
    memoriesStore.set(m.id, m);
  }

  const starterSchedules: AgentScheduleItem[] = [
    {
      id: 'sched-telemetry-audit',
      name: 'Hourly Cluster Telemetry Outlier Audit',
      goal: 'Analyze the cluster telemetry CSV for latency and error rate anomalies, verify thresholds in Python sandbox, and generate an engineering diagnostic report.',
      mode: 'single',
      cadence: 'hourly',
      enabled: true,
      requireApproval: false,
      lastRunAt: null,
      nextRunAt: computeNextScheduleRun('hourly'),
      runCount: 0,
      createdAt: nowIso,
    },
    {
      id: 'sched-research-digest',
      name: 'Daily Open-Weight LLM Research Digest',
      goal: 'Research open-weight LLM inference optimization via local search, synthesize findings, and save a daily Markdown briefing.',
      mode: 'multi',
      cadence: 'daily',
      enabled: false,
      requireApproval: true,
      lastRunAt: null,
      nextRunAt: computeNextScheduleRun('daily'),
      runCount: 0,
      createdAt: nowIso,
    },
  ];
  for (const s of starterSchedules) {
    schedulesStore.set(s.id, s);
  }

  startBackgroundScheduler();
}

function startBackgroundScheduler() {
  if (schedulerTimerStarted) return;
  schedulerTimerStarted = true;
  const timer = setInterval(() => {
    const now = Date.now();
    for (const sched of schedulesStore.values()) {
      if (!sched.enabled || !sched.nextRunAt) continue;
      const dueMs = Date.parse(sched.nextRunAt);
      if (Number.isFinite(dueMs) && dueMs <= now) {
        void triggerScheduledTask(sched.id).catch(() => {
          // Keep scheduler loop resilient
        });
      }
    }
  }, 60_000);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}

async function persistRunToPgIfSignedIn(ownerUid: string | null, run: AgentRunRecord) {
  if (!ownerUid) return;
  try {
    await db
      .insert(agentRuns)
      .values({
        id: run.id,
        ownerUid,
        mode: run.mode,
        goal: run.goal,
        status: run.status,
        payloadJson: JSON.stringify(run),
      })
      .onConflictDoUpdate({
        target: agentRuns.id,
        set: {
          status: run.status,
          payloadJson: JSON.stringify(run),
          updatedAt: new Date(),
        },
      });
  } catch (err) {
    console.error('[Agent PG Run Sync]', err instanceof Error ? err.message : err);
  }
}

async function persistMemoryToPgIfSignedIn(ownerUid: string | null, item: AgentMemoryItem) {
  if (!ownerUid) return;
  try {
    await db
      .insert(agentMemories)
      .values({
        id: item.id,
        ownerUid,
        kind: item.kind,
        scope: item.scope,
        agentRole: item.agentRole,
        key: item.key,
        content: item.content,
        tagsJson: JSON.stringify(item.tags),
      })
      .onConflictDoNothing();
  } catch (err) {
    console.error('[Agent PG Memory Sync]', err instanceof Error ? err.message : err);
  }
}

async function persistScheduleToPgIfSignedIn(ownerUid: string | null, sched: AgentScheduleItem) {
  if (!ownerUid) return;
  try {
    await db
      .insert(agentSchedules)
      .values({
        id: sched.id,
        ownerUid,
        name: sched.name,
        goal: sched.goal,
        mode: sched.mode,
        cadence: sched.cadence,
        enabled: sched.enabled,
        requireApproval: sched.requireApproval,
        lastRunAt: sched.lastRunAt ? new Date(sched.lastRunAt) : null,
        nextRunAt: sched.nextRunAt ? new Date(sched.nextRunAt) : null,
        runCount: sched.runCount,
      })
      .onConflictDoUpdate({
        target: agentSchedules.id,
        set: {
          enabled: sched.enabled,
          lastRunAt: sched.lastRunAt ? new Date(sched.lastRunAt) : null,
          nextRunAt: sched.nextRunAt ? new Date(sched.nextRunAt) : null,
          runCount: sched.runCount,
        },
      });
  } catch (err) {
    console.error('[Agent PG Schedule Sync]', err instanceof Error ? err.message : err);
  }
}

async function executeSingleToolAttempt(
  run: AgentRunRecord,
  step: AgentStepRecord,
  ownerUid: string | null
): Promise<{ summary: string; data: Record<string, unknown> }> {
  // Deterministic simulated transient failure on attempt 1 for failure-recovery drills
  if (step.simulateTransientFailure && step.attempts === 1) {
    throw new Error(
      `Simulated transient tool timeout on "${step.tool}" (attempt 1) — testing automated failure recovery.`
    );
  }

  switch (step.tool) {
    case 'memory_recall': {
      const q = String(step.input.query ?? run.goal);
      const topK = Math.min(8, Math.max(1, Number(step.input.topK) || 4));
      const allMems = Array.from(memoriesStore.values());
      const hits = searchAgentMemory(allMems, q, topK);
      run.recalledMemoryIds = hits.map((h) => h.id);
      return {
        summary:
          hits.length > 0
            ? `Recalled ${hits.length} relevant memory item${hits.length === 1 ? '' : 's'} (${hits
                .map((h) => h.key)
                .join(', ')}).`
            : 'No prior matching memory entries found; proceeding with clean context.',
        data: { hits },
      };
    }

    case 'file_list': {
      const files = listWorkspaceFiles();
      return {
        summary: `Inspected isolated workspace: ${files.length} file${files.length === 1 ? '' : 's'} available (${files
          .slice(0, 4)
          .map((f) => f.name)
          .join(', ')}).`,
        data: { files: files.map((f) => ({ name: f.name, sizeBytes: f.sizeBytes, format: f.format })) },
      };
    }

    case 'file_read': {
      const fname = String(step.input.filename ?? 'cluster_telemetry.csv');
      const file = readWorkspaceFile(fname);
      return {
        summary: `Read "${file.name}" (${file.sizeBytes} bytes).`,
        data: { filename: file.name, sizeBytes: file.sizeBytes, preview: file.content.slice(0, 600) },
      };
    }

    case 'web_research': {
      const query = String(step.input.query ?? run.goal).slice(0, 180);
      const maxResults = Math.min(6, Math.max(1, Number(step.input.maxResults) || 4));
      const sources = await researchOpenWeb(query, maxResults);
      if (sources.length === 0) {
        throw new Error('Local web research returned 0 reachable sources (offline or throttled).');
      }
      return {
        summary: `Retrieved ${sources.length} source${sources.length === 1 ? '' : 's'} via ${sources[0]?.provider ?? 'locally controlled search'}.`,
        data: { query, sources },
      };
    }

    case 'data_analyze': {
      let rawData = String(step.input.datasetText ?? '').trim();
      if (!rawData) {
        try {
          rawData = readWorkspaceFile('cluster_telemetry.csv').content;
        } catch {
          rawData = DEFAULT_TELEMETRY_CSV;
        }
      }
      const fmt = step.input.format === 'json' ? 'json' : 'csv';
      const analysis = analyzeStructuredDataset(rawData, fmt);
      return {
        summary: `Profiled ${analysis.rowCount} rows × ${analysis.columnCount} columns; detected ${analysis.anomalies.length} statistical outlier${analysis.anomalies.length === 1 ? '' : 's'}.`,
        data: { analysis },
      };
    }

    case 'code_execute': {
      const lang = (String(step.input.language ?? 'python') as CodeLanguage) || 'python';
      const code = String(step.input.code ?? '');
      const result = await executeCodeInSandbox(lang, code);
      if (!result.executed || (result.exitCode !== 0 && result.exitCode !== null)) {
        throw new Error(result.stderr || `Sandbox exited with code ${result.exitCode}`);
      }
      const outLine = result.stdout.trim().split('\n')[0] || 'Execution completed cleanly.';
      return {
        summary: `Sandbox (${result.runtime}) exited 0 in ${result.durationMs}ms: ${outLine}`,
        data: {
          language: result.language,
          runtime: result.runtime,
          exitCode: result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
        },
      };
    }

    case 'file_delete': {
      const fname = String(step.input.filename ?? '');
      const res = deleteWorkspaceFile(fname);
      return {
        summary: res.deleted
          ? `Deleted workspace file "${res.name}" after human approval.`
          : `Workspace file "${res.name}" was already absent; verified clean state.`,
        data: res,
      };
    }

    case 'report_generate': {
      const md = buildAgentMarkdownReport({
        id: run.id,
        goal: run.goal,
        mode: run.mode,
        steps: run.steps,
        handoffs: run.handoffs,
      });
      run.finalReportMarkdown = md;
      return {
        summary: `Generated structured Markdown report (${md.length} chars, ${run.steps.length} tracked steps).`,
        data: { charCount: md.length },
      };
    }

    case 'file_write': {
      const fname = String(step.input.filename ?? `report_${run.id}.md`);
      const body = step.input.useGeneratedReport
        ? run.finalReportMarkdown ||
          buildAgentMarkdownReport({
            id: run.id,
            goal: run.goal,
            mode: run.mode,
            steps: run.steps,
            handoffs: run.handoffs,
          })
        : String(step.input.content ?? '');
      const written = writeWorkspaceFile(fname, body);
      if (!run.artifactsCreated.includes(written.name)) {
        run.artifactsCreated.push(written.name);
      }
      return {
        summary: `Saved "${written.name}" (${written.sizeBytes} bytes) to isolated workspace.`,
        data: { file: written },
      };
    }

    case 'memory_store': {
      const key = String(step.input.key ?? `run_${run.id}`);
      const completedCount = run.steps.filter(
        (s) => s.status === 'completed' || s.status === 'recovered'
      ).length;
      const item: AgentMemoryItem = {
        id: `mem-${crypto.randomBytes(4).toString('hex')}`,
        kind: (step.input.kind as AgentMemoryKind) || 'episodic',
        scope: run.mode === 'multi' ? 'multi-agent' : 'single-agent',
        agentRole: step.agentRole,
        key,
        content: `Mission "${run.goal.slice(0, 120)}" completed ${completedCount} steps (${run.artifactsCreated.join(', ') || 'no files written'}).`,
        tags: [run.mode, 'execution', ...run.artifactsCreated.slice(0, 2)],
        createdAt: new Date().toISOString(),
      };
      memoriesStore.set(item.id, item);
      await persistMemoryToPgIfSignedIn(ownerUid, item);
      return {
        summary: `Archived episodic memory "${item.key}" for future task recall.`,
        data: { memoryId: item.id, key: item.key },
      };
    }
  }
}

async function runStepWithRecovery(
  run: AgentRunRecord,
  step: AgentStepRecord,
  ownerUid: string | null
): Promise<boolean> {
  const startedAt = Date.now();
  step.startedAt = new Date(startedAt).toISOString();
  step.status = 'running';
  step.error = undefined;

  const maxAttempts = Math.max(1, step.maxRetries + 1);
  let lastErr = '';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    step.attempts = attempt;
    try {
      const { summary, data } = await executeSingleToolAttempt(run, step, ownerUid);
      step.outputSummary = summary;
      step.outputData = data;
      step.durationMs = Math.max(1, Date.now() - startedAt);
      step.completedAt = new Date().toISOString();

      if (attempt > 1) {
        step.status = 'recovered';
        step.recoveryEvents.push({
          attempt,
          strategy: 'retry_backoff',
          errorMessage: lastErr,
          outcome: 'recovered',
          timestamp: new Date().toISOString(),
          detail: `Succeeded automatically on retry attempt ${attempt}.`,
        });
        run.recoveryCount += 1;
      } else {
        step.status = 'completed';
      }
      return true;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : 'Unknown tool execution error';
      if (attempt < maxAttempts) {
        step.recoveryEvents.push({
          attempt,
          strategy: 'retry_backoff',
          errorMessage: lastErr,
          outcome: 'failed',
          timestamp: new Date().toISOString(),
          detail: `Attempt ${attempt} failed; scheduling backoff retry (${attempt}/${step.maxRetries}).`,
        });
        await new Promise((r) => setTimeout(r, 45 * attempt));
      }
    }
  }

  // Fallback recovery for web_research -> local memory recall
  if (step.tool === 'web_research') {
    const fallbackHits = searchAgentMemory(Array.from(memoriesStore.values()), run.goal, 3);
    step.status = 'recovered';
    step.durationMs = Math.max(1, Date.now() - startedAt);
    step.completedAt = new Date().toISOString();
    step.outputSummary = `Web search unavailable; recovered via local agent memory fallback (${fallbackHits.length} local reference${fallbackHits.length === 1 ? '' : 's'}).`;
    step.outputData = { fallbackMemoryHits: fallbackHits, sources: [] };
    step.recoveryEvents.push({
      attempt: step.attempts,
      strategy: 'fallback_tool',
      errorMessage: lastErr,
      outcome: 'recovered',
      timestamp: new Date().toISOString(),
      detail: 'Switched to local memory_recall fallback so downstream steps can finish.',
    });
    run.recoveryCount += 1;
    return true;
  }

  step.status = 'failed';
  step.error = lastErr;
  step.durationMs = Math.max(1, Date.now() - startedAt);
  step.completedAt = new Date().toISOString();
  return false;
}

async function advanceAgentRun(
  run: AgentRunRecord,
  ownerUid: string | null
): Promise<AgentRunRecord> {
  if (run.status === 'cancelled') return run;

  run.status = 'running';
  for (const step of run.steps) {
    if (
      step.status === 'completed' ||
      step.status === 'recovered' ||
      step.status === 'rejected' ||
      step.status === 'skipped'
    ) {
      continue;
    }

    if (step.status === 'failed') {
      run.status = 'failed';
      run.updatedAt = new Date().toISOString();
      await persistRunToPgIfSignedIn(ownerUid, run);
      return run;
    }

    // Approval Gate check before executing external or destructive actions
    if (step.requiresApproval && !step.approvalDecision) {
      step.status = 'awaiting_approval';
      run.status = 'awaiting_approval';
      run.updatedAt = new Date().toISOString();
      await persistRunToPgIfSignedIn(ownerUid, run);
      return run;
    }

    const succeeded = await runStepWithRecovery(run, step, ownerUid);
    if (!succeeded) {
      run.status = 'failed';
      run.totalDurationMs = run.steps.reduce((sum, s) => sum + s.durationMs, 0);
      run.updatedAt = new Date().toISOString();
      await persistRunToPgIfSignedIn(ownerUid, run);
      return run;
    }
  }

  run.totalDurationMs = run.steps.reduce((sum, s) => sum + s.durationMs, 0);
  run.status = run.recoveryCount > 0 ? 'completed_with_recovery' : 'completed';
  if (!run.finalReportMarkdown) {
    run.finalReportMarkdown = buildAgentMarkdownReport({
      id: run.id,
      goal: run.goal,
      mode: run.mode,
      steps: run.steps,
      handoffs: run.handoffs,
    });
  }
  run.updatedAt = new Date().toISOString();
  await persistRunToPgIfSignedIn(ownerUid, run);
  return run;
}

export async function startAgentRun(params: {
  goal: string;
  mode: AgentExecutionMode;
  approvalPolicy?: Partial<AgentApprovalGatePolicy>;
  datasetText?: string;
  codeSnippet?: string;
  codeLanguage?: 'python' | 'javascript' | 'sql';
  targetFileToDelete?: string;
  simulateTransientFailure?: boolean;
  scheduleId?: string;
  modelName?: string;
  ownerUid?: string | null;
}): Promise<AgentRunRecord> {
  seedAgentStateOnce();
  const goal = String(params.goal || '').trim().slice(0, 1200);
  if (goal.length < 4) {
    throw new Error('Please enter an agent mission goal (at least 4 characters).');
  }

  const approvalPolicy: AgentApprovalGatePolicy = {
    gateExternalActions: params.approvalPolicy?.gateExternalActions ?? true,
    gateFileWrites: params.approvalPolicy?.gateFileWrites ?? true,
    gateDestructiveActions: params.approvalPolicy?.gateDestructiveActions ?? true,
  };

  const { steps, handoffs } = buildAgentExecutionPlan({
    goal,
    mode: params.mode,
    approvalPolicy,
    datasetText: params.datasetText,
    codeSnippet: params.codeSnippet,
    codeLanguage: params.codeLanguage,
    targetFileToDelete: params.targetFileToDelete,
    simulateTransientFailure: params.simulateTransientFailure,
  });

  const nowIso = new Date().toISOString();
  const run: AgentRunRecord = {
    id: `run-${crypto.randomBytes(4).toString('hex')}`,
    mode: params.mode,
    goal,
    status: 'queued',
    modelName: params.modelName || (params.mode === 'multi' ? 'Multi-Agent Open-Weight Fleet' : 'qwen2.5:7b'),
    scheduleId: params.scheduleId,
    approvalPolicy,
    steps,
    handoffs,
    finalReportMarkdown: '',
    artifactsCreated: [],
    recalledMemoryIds: [],
    totalDurationMs: 0,
    recoveryCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  runsStore.set(run.id, run);
  // Trim oldest runs to keep memory bounded
  if (runsStore.size > MAX_RUNS_MEMORY) {
    const oldestKey = runsStore.keys().next().value;
    if (oldestKey) runsStore.delete(oldestKey);
  }

  return advanceAgentRun(run, params.ownerUid ?? null);
}

export async function decideAgentApproval(params: {
  runId: string;
  stepId: string;
  decision: 'approved' | 'rejected';
  decidedBy: string;
  note?: string;
  ownerUid?: string | null;
}): Promise<AgentRunRecord> {
  seedAgentStateOnce();
  const run = runsStore.get(params.runId);
  if (!run) {
    throw new Error(`Agent run "${params.runId}" not found.`);
  }
  const step = run.steps.find((s) => s.id === params.stepId);
  if (!step) {
    throw new Error(`Step "${params.stepId}" not found in run "${params.runId}".`);
  }
  if (step.status !== 'awaiting_approval') {
    throw new Error(`Step "${step.title}" is not awaiting approval (status: ${step.status}).`);
  }

  step.approvalDecision = {
    decision: params.decision,
    decidedBy: params.decidedBy.slice(0, 80) || 'operator',
    decidedAt: new Date().toISOString(),
    note: params.note?.slice(0, 240),
  };

  if (params.decision === 'rejected') {
    step.status = 'rejected';
    step.outputSummary = `Blocked by human approval gate (${step.approvalDecision.decidedBy}).`;
    step.completedAt = new Date().toISOString();
  } else {
    step.status = 'pending';
  }

  return advanceAgentRun(run, params.ownerUid ?? null);
}

export async function recoverAgentRunStep(params: {
  runId: string;
  stepId: string;
  action: 'retry' | 'skip';
  ownerUid?: string | null;
}): Promise<AgentRunRecord> {
  seedAgentStateOnce();
  const run = runsStore.get(params.runId);
  if (!run) throw new Error(`Agent run "${params.runId}" not found.`);
  const step = run.steps.find((s) => s.id === params.stepId);
  if (!step) throw new Error(`Step "${params.stepId}" not found.`);

  if (params.action === 'skip') {
    step.status = 'skipped';
    step.recoveryEvents.push({
      attempt: step.attempts,
      strategy: 'skip_step',
      errorMessage: step.error || 'Skipped manually',
      outcome: 'skipped',
      timestamp: new Date().toISOString(),
      detail: 'Operator skipped failed step to complete downstream synthesis.',
    });
    step.outputSummary = 'Skipped via manual failure recovery.';
  } else {
    step.simulateTransientFailure = false;
    step.status = 'pending';
    step.error = undefined;
    step.recoveryEvents.push({
      attempt: step.attempts + 1,
      strategy: 'manual_retry',
      errorMessage: step.error || 'Manual retry initiated',
      outcome: 'recovered',
      timestamp: new Date().toISOString(),
      detail: 'Operator triggered manual step retry.',
    });
  }

  return advanceAgentRun(run, params.ownerUid ?? null);
}

export async function cancelAgentRun(
  runId: string,
  ownerUid?: string | null
): Promise<AgentRunRecord> {
  seedAgentStateOnce();
  const run = runsStore.get(runId);
  if (!run) throw new Error(`Agent run "${runId}" not found.`);
  run.status = 'cancelled';
  for (const s of run.steps) {
    if (s.status === 'pending' || s.status === 'awaiting_approval') {
      s.status = 'skipped';
    }
  }
  run.updatedAt = new Date().toISOString();
  await persistRunToPgIfSignedIn(ownerUid ?? null, run);
  return run;
}

export async function addAgentMemory(params: {
  kind: AgentMemoryKind;
  scope: string;
  agentRole: AgentRoleId;
  key: string;
  content: string;
  tags: string[];
  ownerUid?: string | null;
}): Promise<AgentMemoryItem> {
  seedAgentStateOnce();
  const key = params.key.trim().slice(0, 80);
  const content = params.content.trim().slice(0, 1200);
  if (!key || !content) {
    throw new Error('Memory key and content are required.');
  }
  const item: AgentMemoryItem = {
    id: `mem-${crypto.randomBytes(4).toString('hex')}`,
    kind: params.kind,
    scope: params.scope.trim().slice(0, 40) || 'global',
    agentRole: params.agentRole,
    key,
    content,
    tags: params.tags.slice(0, 8),
    createdAt: new Date().toISOString(),
  };
  memoriesStore.set(item.id, item);
  await persistMemoryToPgIfSignedIn(params.ownerUid ?? null, item);
  return item;
}

export async function deleteAgentMemory(id: string, ownerUid?: string | null): Promise<void> {
  seedAgentStateOnce();
  memoriesStore.delete(id);
  if (ownerUid) {
    try {
      await db
        .delete(agentMemories)
        .where(and(eq(agentMemories.id, id), eq(agentMemories.ownerUid, ownerUid)));
    } catch {
      // Ignore PG delete failure if memory was local-only
    }
  }
}

export async function createAgentSchedule(params: {
  name: string;
  goal: string;
  mode: AgentExecutionMode;
  cadence: AgentScheduleCadence;
  requireApproval: boolean;
  ownerUid?: string | null;
}): Promise<AgentScheduleItem> {
  seedAgentStateOnce();
  const name = params.name.trim().slice(0, 100);
  const goal = params.goal.trim().slice(0, 800);
  if (!name || !goal) {
    throw new Error('Schedule name and mission goal are required.');
  }
  const nowIso = new Date().toISOString();
  const item: AgentScheduleItem = {
    id: `sched-${crypto.randomBytes(4).toString('hex')}`,
    name,
    goal,
    mode: params.mode,
    cadence: params.cadence,
    enabled: true,
    requireApproval: params.requireApproval,
    lastRunAt: null,
    nextRunAt: computeNextScheduleRun(params.cadence),
    runCount: 0,
    createdAt: nowIso,
  };
  schedulesStore.set(item.id, item);
  await persistScheduleToPgIfSignedIn(params.ownerUid ?? null, item);
  return item;
}

export async function toggleAgentSchedule(
  id: string,
  enabled: boolean,
  ownerUid?: string | null
): Promise<AgentScheduleItem> {
  seedAgentStateOnce();
  const sched = schedulesStore.get(id);
  if (!sched) throw new Error(`Schedule "${id}" not found.`);
  sched.enabled = enabled;
  sched.nextRunAt = enabled ? computeNextScheduleRun(sched.cadence) : null;
  await persistScheduleToPgIfSignedIn(ownerUid ?? null, sched);
  return sched;
}

export async function deleteAgentSchedule(id: string, ownerUid?: string | null): Promise<void> {
  seedAgentStateOnce();
  schedulesStore.delete(id);
  if (ownerUid) {
    try {
      await db
        .delete(agentSchedules)
        .where(and(eq(agentSchedules.id, id), eq(agentSchedules.ownerUid, ownerUid)));
    } catch {
      // Ignore PG delete failure if local-only
    }
  }
}

export async function triggerScheduledTask(
  scheduleId: string,
  ownerUid?: string | null
): Promise<{ schedule: AgentScheduleItem; run: AgentRunRecord }> {
  seedAgentStateOnce();
  const sched = schedulesStore.get(scheduleId);
  if (!sched) throw new Error(`Schedule "${scheduleId}" not found.`);

  const run = await startAgentRun({
    goal: sched.goal,
    mode: sched.mode,
    scheduleId: sched.id,
    approvalPolicy: {
      gateExternalActions: sched.requireApproval,
      gateFileWrites: sched.requireApproval,
      gateDestructiveActions: true,
    },
    ownerUid: ownerUid ?? null,
  });

  sched.lastRunId = run.id;
  sched.lastRunAt = new Date().toISOString();
  sched.nextRunAt = sched.enabled ? computeNextScheduleRun(sched.cadence) : null;
  sched.runCount += 1;
  await persistScheduleToPgIfSignedIn(ownerUid ?? null, sched);

  return { schedule: sched, run };
}

export async function getAgentSystemState(ownerUid?: string | null): Promise<AgentSystemState> {
  seedAgentStateOnce();

  // Merge any persisted PostgreSQL runs/memories/schedules when signed in
  if (ownerUid) {
    try {
      const [pgRuns, pgMems, pgScheds] = await Promise.all([
        db
          .select()
          .from(agentRuns)
          .where(eq(agentRuns.ownerUid, ownerUid))
          .orderBy(desc(agentRuns.createdAt))
          .limit(25),
        db
          .select()
          .from(agentMemories)
          .where(eq(agentMemories.ownerUid, ownerUid))
          .orderBy(desc(agentMemories.createdAt))
          .limit(40),
        db
          .select()
          .from(agentSchedules)
          .where(eq(agentSchedules.ownerUid, ownerUid))
          .orderBy(desc(agentSchedules.createdAt))
          .limit(20),
      ]);

      for (const row of pgRuns) {
        if (!runsStore.has(row.id)) {
          try {
            runsStore.set(row.id, JSON.parse(row.payloadJson) as AgentRunRecord);
          } catch {
            // Skip malformed JSON
          }
        }
      }
      for (const row of pgMems) {
        if (!memoriesStore.has(row.id)) {
          let tags: string[] = [];
          try {
            tags = JSON.parse(row.tagsJson) as string[];
          } catch {
            tags = [];
          }
          memoriesStore.set(row.id, {
            id: row.id,
            kind: row.kind as AgentMemoryKind,
            scope: row.scope,
            agentRole: row.agentRole as AgentRoleId,
            key: row.key,
            content: row.content,
            tags,
            createdAt: row.createdAt.toISOString(),
          });
        }
      }
      for (const row of pgScheds) {
        if (!schedulesStore.has(row.id)) {
          schedulesStore.set(row.id, {
            id: row.id,
            name: row.name,
            goal: row.goal,
            mode: row.mode as AgentExecutionMode,
            cadence: row.cadence as AgentScheduleCadence,
            enabled: row.enabled,
            requireApproval: row.requireApproval,
            lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
            nextRunAt: row.nextRunAt ? row.nextRunAt.toISOString() : null,
            runCount: row.runCount,
            createdAt: row.createdAt.toISOString(),
          });
        }
      }
    } catch (err) {
      console.error('[Agent PG State Load]', err instanceof Error ? err.message : err);
    }
  }

  const runs = Array.from(runsStore.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const memories = Array.from(memoriesStore.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const schedules = Array.from(schedulesStore.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  const files = listWorkspaceFiles();
  const metrics = computeAgentMonitoringMetrics(runs);
  const searchProviderLabel = process.env.SEARXNG_BASE_URL
    ? `Self-Hosted SearXNG (${process.env.SEARXNG_BASE_URL})`
    : 'Locally Controlled Open Research (Wikipedia + arXiv; set SEARXNG_BASE_URL for SearXNG)';

  return {
    runs,
    memories,
    schedules,
    files,
    metrics,
    searchProviderLabel,
  };
}
