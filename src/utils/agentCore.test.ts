import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TELEMETRY_CSV,
  analyzeStructuredDataset,
  buildAgentExecutionPlan,
  buildAgentMarkdownReport,
  computeAgentMonitoringMetrics,
  computeNextScheduleRun,
  evaluateApprovalGatePolicy,
  searchAgentMemory,
} from './agentCore';
import type { AgentMemoryItem, AgentRunRecord } from '../types/bharat';

test('evaluateApprovalGatePolicy pauses external and destructive actions when policy is enabled', () => {
  const strictPolicy = {
    gateExternalActions: true,
    gateFileWrites: true,
    gateDestructiveActions: true,
  };

  const webGate = evaluateApprovalGatePolicy('web_research', strictPolicy);
  assert.equal(webGate.requiresApproval, true);
  assert.equal(webGate.riskLevel, 'external');

  const delGate = evaluateApprovalGatePolicy('file_delete', strictPolicy);
  assert.equal(delGate.requiresApproval, true);
  assert.equal(delGate.riskLevel, 'destructive');

  const safeGate = evaluateApprovalGatePolicy('data_analyze', strictPolicy);
  assert.equal(safeGate.requiresApproval, false);
  assert.equal(safeGate.riskLevel, 'safe');
});

test('buildAgentExecutionPlan builds single-agent and multi-agent collaboration plans with handoffs', () => {
  const policy = {
    gateExternalActions: true,
    gateFileWrites: true,
    gateDestructiveActions: true,
  };

  const single = buildAgentExecutionPlan({
    goal: 'Analyze telemetry CSV, run Python verification code, and write a report.',
    mode: 'single',
    approvalPolicy: policy,
    datasetText: DEFAULT_TELEMETRY_CSV,
  });

  assert.equal(single.handoffs.length, 0);
  assert.ok(single.steps.every((s) => s.agentRole === 'orchestrator'));
  assert.ok(single.steps.some((s) => s.tool === 'data_analyze'));
  assert.ok(single.steps.some((s) => s.tool === 'code_execute'));
  assert.ok(single.steps.some((s) => s.tool === 'file_write' && s.requiresApproval));

  const multi = buildAgentExecutionPlan({
    goal: 'Research open-weight LLM inference, analyze CSV data, run Python script, and delete temp_scratch.txt.',
    mode: 'multi',
    approvalPolicy: policy,
    datasetText: DEFAULT_TELEMETRY_CSV,
  });

  assert.ok(multi.handoffs.length >= 3);
  assert.ok(multi.steps.some((s) => s.agentRole === 'researcher' && s.tool === 'web_research'));
  assert.ok(multi.steps.some((s) => s.agentRole === 'analyst' && s.tool === 'data_analyze'));
  assert.ok(multi.steps.some((s) => s.agentRole === 'coder' && s.tool === 'code_execute'));
  assert.ok(multi.steps.some((s) => s.tool === 'file_delete' && s.requiresApproval));
});

test('analyzeStructuredDataset profiles CSV columns accurately and flags high error-rate anomaly', () => {
  const summary = analyzeStructuredDataset(DEFAULT_TELEMETRY_CSV, 'csv');
  assert.equal(summary.rowCount, 6);
  assert.equal(summary.columnCount, 6);

  const errCol = summary.columns.find((c) => c.name === 'error_rate_pct');
  assert.ok(errCol && errCol.type === 'numeric');
  assert.equal(errCol.max, 4.9);
  assert.ok((errCol.outlierCount ?? 0) >= 1);
  assert.ok(summary.anomalies.some((a) => a.includes('4.9') && a.includes('pune-edge')));
  assert.ok(summary.markdownTable.includes('| Column | Type |'));
});

test('searchAgentMemory ranks matching memories by keyword relevance and computeNextScheduleRun advances correctly', () => {
  const memories: AgentMemoryItem[] = [
    {
      id: 'm1',
      kind: 'semantic',
      scope: 'infra',
      agentRole: 'analyst',
      key: 'gpu_error_threshold',
      content: 'Nodes exceeding 2.0% error rate on pune-edge must trigger immediate audit.',
      tags: ['gpu', 'telemetry', 'outlier'],
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm2',
      kind: 'procedural',
      scope: 'rag',
      agentRole: 'orchestrator',
      key: 'rag_chunking',
      content: 'Use recursive semantic chunking with 100 char overlap for technical specs.',
      tags: ['rag', 'chunking'],
      createdAt: new Date().toISOString(),
    },
  ];

  const hits = searchAgentMemory(memories, 'Check telemetry outlier threshold on pune-edge GPU', 2);
  assert.equal(hits[0]?.id, 'm1');
  assert.ok((hits[0]?.relevanceScore ?? 0) > 0.4);

  const base = new Date('2026-12-08T10:00:00.000Z');
  assert.equal(computeNextScheduleRun('every_15m', base), '2026-12-08T10:15:00.000Z');
  assert.equal(computeNextScheduleRun('hourly', base), '2026-12-08T11:00:00.000Z');
});

test('buildAgentMarkdownReport and computeAgentMonitoringMetrics summarize runs and recoveries honestly', () => {
  const run: AgentRunRecord = {
    id: 'run-test-1',
    mode: 'multi',
    goal: 'Verify telemetry anomalies',
    status: 'completed_with_recovery',
    modelName: 'qwen2.5:7b',
    approvalPolicy: {
      gateExternalActions: true,
      gateFileWrites: true,
      gateDestructiveActions: true,
    },
    steps: [
      {
        id: 'step-1',
        order: 1,
        title: 'Run local web research',
        agentRole: 'researcher',
        agentName: 'Web Researcher',
        tool: 'web_research',
        riskLevel: 'external',
        requiresApproval: true,
        approvalDecision: {
          decision: 'approved',
          decidedBy: 'operator',
          decidedAt: new Date().toISOString(),
        },
        input: { query: 'LLM inference' },
        status: 'recovered',
        attempts: 2,
        maxRetries: 2,
        durationMs: 42,
        outputSummary: 'Recovered on retry 2',
        recoveryEvents: [
          {
            attempt: 1,
            strategy: 'retry_backoff',
            errorMessage: 'Simulated transient timeout',
            outcome: 'recovered',
            timestamp: new Date().toISOString(),
            detail: 'Succeeded on retry attempt 2',
          },
        ],
      },
    ],
    handoffs: [],
    finalReportMarkdown: '',
    artifactsCreated: ['report.md'],
    recalledMemoryIds: [],
    totalDurationMs: 42,
    recoveryCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const md = buildAgentMarkdownReport(run);
  assert.ok(md.includes('# Bharat AI Agent Execution Report'));
  assert.ok(md.includes('APPROVED by operator'));
  assert.ok(md.includes('retry_backoff -> recovered'));

  const metrics = computeAgentMonitoringMetrics([run]);
  assert.equal(metrics.totalRuns, 1);
  assert.equal(metrics.completedRuns, 1);
  assert.equal(metrics.recoveredRuns, 1);
  assert.equal(metrics.totalRecoveries, 1);
  assert.equal(metrics.approvalPassRate, 100);
});
