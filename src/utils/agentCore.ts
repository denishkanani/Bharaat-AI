import type {
  AgentApprovalGatePolicy,
  AgentCollaborationMessage,
  AgentDataAnalysisSummary,
  AgentDataColumnStat,
  AgentExecutionMode,
  AgentMemoryItem,
  AgentMonitoringMetrics,
  AgentRiskLevel,
  AgentRoleId,
  AgentRunRecord,
  AgentScheduleCadence,
  AgentStepRecord,
  AgentToolName,
} from '../types/bharat';

export interface AgentRoleDefinition {
  id: AgentRoleId;
  name: string;
  specialty: string;
  recommendedModel: string;
  allowedTools: AgentToolName[];
  description: string;
}

export const AGENT_ROLE_CATALOG: AgentRoleDefinition[] = [
  {
    id: 'orchestrator',
    name: 'Lead Orchestrator',
    specialty: 'Task Planning, Memory & Policy Routing',
    recommendedModel: 'qwen2.5:7b',
    allowedTools: ['memory_recall', 'file_list', 'file_read', 'file_write', 'file_delete', 'memory_store'],
    description:
      'Decomposes complex goals into auditable tool DAGs, enforces approval gates, and coordinates failure recovery.',
  },
  {
    id: 'researcher',
    name: 'Web Researcher',
    specialty: 'Self-Hosted SearXNG, Wikipedia & arXiv Retrieval',
    recommendedModel: 'llama3.2:3b',
    allowedTools: ['web_research', 'memory_recall'],
    description:
      'Executes locally controlled web and scientific retrieval without paid third-party search APIs.',
  },
  {
    id: 'analyst',
    name: 'Data Analyst',
    specialty: 'CSV/JSON Statistical Profiling & Outlier Detection',
    recommendedModel: 'deepseek-r1:14b',
    allowedTools: ['data_analyze', 'file_read', 'memory_recall'],
    description:
      'Computes deterministic descriptive statistics, category distributions, and z-score anomalies across structured data.',
  },
  {
    id: 'coder',
    name: 'Sandbox Engineer',
    specialty: 'Isolated Python / JS / SQL Execution',
    recommendedModel: 'qwen2.5-coder:7b',
    allowedTools: ['code_execute', 'file_read', 'file_write'],
    description:
      'Runs verification scripts, numerical simulations, and transformations inside the stripped-environment sandbox.',
  },
  {
    id: 'reviewer',
    name: 'Report Writer & Verifier',
    specialty: 'Report Synthesis, Artifact Export & Memory Archiving',
    recommendedModel: 'mistral-nemo:12b',
    allowedTools: ['report_generate', 'file_write', 'memory_store'],
    description:
      'Synthesizes verified findings into structured Markdown reports, saves workspace deliverables, and records lessons learned.',
  },
];

export interface AgentToolSpec {
  name: AgentToolName;
  label: string;
  riskLevel: AgentRiskLevel;
  description: string;
  fallbackTool?: AgentToolName;
}

export const AGENT_TOOL_REGISTRY: Record<AgentToolName, AgentToolSpec> = {
  memory_recall: {
    name: 'memory_recall',
    label: 'Recall Agent Memory',
    riskLevel: 'safe',
    description: 'Searches episodic, semantic, and procedural memories relevant to the active task.',
  },
  web_research: {
    name: 'web_research',
    label: 'Local Web Research',
    riskLevel: 'external',
    description: 'Queries self-hosted SearXNG or open Wikipedia/arXiv endpoints for up-to-date citations.',
    fallbackTool: 'memory_recall',
  },
  file_list: {
    name: 'file_list',
    label: 'List Workspace Files',
    riskLevel: 'safe',
    description: 'Lists files strictly inside the isolated agent workspace directory.',
  },
  file_read: {
    name: 'file_read',
    label: 'Read Workspace File',
    riskLevel: 'safe',
    description: 'Reads a bounded file from the jailed agent workspace.',
  },
  file_write: {
    name: 'file_write',
    label: 'Write Workspace File',
    riskLevel: 'destructive',
    description: 'Creates or overwrites a file inside the jailed agent workspace (gated by policy).',
  },
  file_delete: {
    name: 'file_delete',
    label: 'Delete Workspace File',
    riskLevel: 'destructive',
    description: 'Permanently removes a file inside the jailed agent workspace (always gated).',
  },
  code_execute: {
    name: 'code_execute',
    label: 'Run Sandboxed Code',
    riskLevel: 'safe',
    description: 'Executes Python, JavaScript, or SQL inside the isolated zero-network sandbox.',
  },
  data_analyze: {
    name: 'data_analyze',
    label: 'Analyze Structured Data',
    riskLevel: 'safe',
    description: 'Runs deterministic statistical profiling, quartiles, and anomaly detection on CSV/JSON.',
  },
  report_generate: {
    name: 'report_generate',
    label: 'Generate Markdown Report',
    riskLevel: 'safe',
    description: 'Compiles citations, data tables, code outputs, and audit trails into a report.',
  },
  memory_store: {
    name: 'memory_store',
    label: 'Store Agent Memory',
    riskLevel: 'safe',
    description: 'Persists key findings and operational heuristics to long-term agent memory.',
  },
};

export interface AgentMissionPreset {
  id: string;
  label: string;
  mode: AgentExecutionMode;
  goal: string;
  sampleDatasetCsv?: string;
  sampleCode?: string;
  includeDeleteStep?: boolean;
  simulateFailure?: boolean;
}

export const DEFAULT_TELEMETRY_CSV = [
  'cluster,model,tokens_per_sec,latency_ms,vram_gb,error_rate_pct',
  'bengaluru-a,qwen2.5-7b,74.2,310,6.1,0.4',
  'bengaluru-a,llama3.2-3b,112.5,195,3.2,0.2',
  'hyderabad-b,deepseek-r1-14b,41.8,640,10.8,0.5',
  'mumbai-c,mistral-nemo-12b,53.4,480,8.9,0.6',
  'mumbai-c,gemma2-9b,62.1,390,7.4,0.3',
  'pune-edge,qwen2.5-coder-7b,69.8,340,6.3,4.9',
].join('\n');

export const AGENT_MISSION_PRESETS: AgentMissionPreset[] = [
  {
    id: 'multi-research-analytics',
    label: 'Multi-Agent Research, Data Analysis & Report',
    mode: 'multi',
    goal: 'Research open-weight LLM inference optimization, analyze the cluster telemetry CSV for latency outliers, run a Python throughput check, and write a summary report to workspace.',
    sampleDatasetCsv: DEFAULT_TELEMETRY_CSV,
    sampleCode: `rates = [74.2, 112.5, 41.8, 53.4, 62.1, 69.8]\navg_tps = sum(rates) / len(rates)\nprint(f"Fleet mean throughput: {avg_tps:.2f} tok/s (peak={max(rates):.1f}, min={min(rates):.1f})")`,
  },
  {
    id: 'single-code-audit',
    label: 'Single-Agent Data Audit & Code Verification',
    mode: 'single',
    goal: 'Analyze the GPU telemetry dataset, verify anomaly thresholds in Python sandbox, and generate an engineering diagnostic report.',
    sampleDatasetCsv: DEFAULT_TELEMETRY_CSV,
    sampleCode: `error_rates = [0.4, 0.2, 0.5, 0.6, 0.3, 4.9]\nthreshold = 2.0\nflagged = [r for r in error_rates if r > threshold]\nprint(f"Flagged nodes > {threshold}% error rate: {len(flagged)} -> {flagged}")`,
  },
  {
    id: 'cleanup-destructive-gate',
    label: 'Workspace Cleanup (Destructive Approval Gate)',
    mode: 'single',
    goal: 'Inspect workspace files, archive a fresh status note, and delete stale scratchpad file temp_scratch.txt after human approval.',
    includeDeleteStep: true,
  },
  {
    id: 'resilience-failure-recovery',
    label: 'Multi-Agent Failure Recovery Drill',
    mode: 'multi',
    goal: 'Run a resilient multi-agent research and analysis workflow with simulated transient tool failure to test automatic retry and fallback recovery.',
    sampleDatasetCsv: DEFAULT_TELEMETRY_CSV,
    simulateFailure: true,
  },
];

export function evaluateApprovalGatePolicy(
  tool: AgentToolName,
  policy: AgentApprovalGatePolicy
): { requiresApproval: boolean; reason?: string; riskLevel: AgentRiskLevel } {
  const spec = AGENT_TOOL_REGISTRY[tool];
  if (tool === 'file_delete') {
    return {
      requiresApproval: policy.gateDestructiveActions,
      riskLevel: 'destructive',
      reason: policy.gateDestructiveActions
        ? 'Destructive action: permanently deletes a workspace file.'
        : undefined,
    };
  }
  if (tool === 'file_write') {
    return {
      requiresApproval: policy.gateFileWrites,
      riskLevel: 'destructive',
      reason: policy.gateFileWrites
        ? 'File mutation: writes or overwrites a persistent workspace artifact.'
        : undefined,
    };
  }
  if (tool === 'web_research') {
    return {
      requiresApproval: policy.gateExternalActions,
      riskLevel: 'external',
      reason: policy.gateExternalActions
        ? 'External network retrieval via locally controlled SearXNG / Wikipedia / arXiv.'
        : undefined,
    };
  }
  return {
    requiresApproval: false,
    riskLevel: spec.riskLevel,
  };
}

export function getRoleName(role: AgentRoleId): string {
  return AGENT_ROLE_CATALOG.find((r) => r.id === role)?.name ?? 'Lead Orchestrator';
}

export function buildAgentExecutionPlan(params: {
  goal: string;
  mode: AgentExecutionMode;
  approvalPolicy: AgentApprovalGatePolicy;
  datasetText?: string;
  codeSnippet?: string;
  codeLanguage?: 'python' | 'javascript' | 'sql';
  targetFileToDelete?: string;
  simulateTransientFailure?: boolean;
}): { steps: AgentStepRecord[]; handoffs: AgentCollaborationMessage[] } {
  const goal = params.goal.trim();
  const lower = goal.toLowerCase();
  const isMulti = params.mode === 'multi';
  const steps: AgentStepRecord[] = [];
  const handoffs: AgentCollaborationMessage[] = [];
  let order = 1;

  const assignRole = (preferred: AgentRoleId): AgentRoleId => (isMulti ? preferred : 'orchestrator');

  const pushStep = (
    title: string,
    preferredRole: AgentRoleId,
    tool: AgentToolName,
    input: Record<string, unknown>,
    opts?: { simulateTransientFailure?: boolean; maxRetries?: number }
  ) => {
    const role = assignRole(preferredRole);
    const gate = evaluateApprovalGatePolicy(tool, params.approvalPolicy);
    const id = `step-${order}`;
    if (isMulti && steps.length > 0) {
      const prev = steps[steps.length - 1];
      if (prev.agentRole !== role) {
        handoffs.push({
          id: `handoff-${order}`,
          fromRole: prev.agentRole,
          toRole: role,
          summary: `Handoff from ${prev.agentName} to ${getRoleName(role)} for "${title}"`,
          stepId: id,
          timestamp: new Date().toISOString(),
        });
      }
    }

    steps.push({
      id,
      order: order++,
      title,
      agentRole: role,
      agentName: getRoleName(role),
      tool,
      riskLevel: gate.riskLevel,
      requiresApproval: gate.requiresApproval,
      approvalReason: gate.reason,
      input,
      status: 'pending',
      attempts: 0,
      maxRetries: opts?.maxRetries ?? 2,
      durationMs: 0,
      recoveryEvents: [],
      simulateTransientFailure: Boolean(opts?.simulateTransientFailure),
    });
  };

  // Step 1: Always recall relevant long-term memory
  pushStep('Recall relevant agent memory', 'orchestrator', 'memory_recall', {
    query: goal.slice(0, 180),
    topK: 4,
  });

  // Step 2: Check workspace inventory
  if (
    lower.includes('file') ||
    lower.includes('workspace') ||
    lower.includes('cleanup') ||
    lower.includes('delete') ||
    lower.includes('archive') ||
    isMulti
  ) {
    pushStep('Inspect jailed workspace files', 'orchestrator', 'file_list', {});
  }

  // Step 3: Self-hosted web research when requested or in multi-agent research runs
  const wantsResearch =
    lower.includes('research') ||
    lower.includes('web') ||
    lower.includes('search') ||
    lower.includes('arxiv') ||
    lower.includes('literature') ||
    lower.includes('benchmark') ||
    lower.includes('resilient');

  if (wantsResearch) {
    pushStep(
      'Run locally controlled web & scientific research',
      'researcher',
      'web_research',
      {
        query: goal.replace(/delete|cleanup|workspace|csv|python/gi, '').trim().slice(0, 140) || goal.slice(0, 140),
        maxResults: 4,
      },
      {
        simulateTransientFailure: Boolean(params.simulateTransientFailure),
        maxRetries: 2,
      }
    );
  }

  // Step 4: Deterministic structured data analysis when CSV/JSON provided or requested
  const wantsAnalysis =
    Boolean(params.datasetText && params.datasetText.trim().length > 10) ||
    lower.includes('analyz') ||
    lower.includes('data') ||
    lower.includes('csv') ||
    lower.includes('outlier') ||
    lower.includes('metric') ||
    lower.includes('telemetry');

  if (wantsAnalysis) {
    pushStep('Profile dataset & detect statistical outliers', 'analyst', 'data_analyze', {
      datasetText: params.datasetText?.trim() || DEFAULT_TELEMETRY_CSV,
      format: params.datasetText?.trim().startsWith('[') ? 'json' : 'csv',
    });
  }

  // Step 5: Isolated sandbox code execution
  const wantsCode =
    Boolean(params.codeSnippet && params.codeSnippet.trim().length > 0) ||
    lower.includes('code') ||
    lower.includes('python') ||
    lower.includes('script') ||
    lower.includes('verify') ||
    lower.includes('throughput') ||
    lower.includes('calculat');

  if (wantsCode) {
    const defaultPy = `metrics = [74.2, 112.5, 41.8, 53.4, 62.1, 69.8]\nmean_val = sum(metrics) / len(metrics)\nprint(f"Verified mean={mean_val:.2f}, max={max(metrics):.2f}, min={min(metrics):.2f}")`;
    pushStep(
      'Execute verification code in isolated sandbox',
      'coder',
      'code_execute',
      {
        language: params.codeLanguage ?? 'python',
        code: params.codeSnippet?.trim() || defaultPy,
      },
      {
        simulateTransientFailure: Boolean(params.simulateTransientFailure && !wantsResearch),
        maxRetries: 2,
      }
    );
  }

  // Step 6: Destructive delete step if explicitly requested
  const deleteMatch = goal.match(/delete\s+(?:stale\s+)?(?:scratchpad\s+)?(?:file\s+)?([a-zA-Z0-9._-]+\.[a-zA-Z0-9]+)/i);
  const targetDelete = params.targetFileToDelete?.trim() || deleteMatch?.[1];
  if (targetDelete) {
    pushStep(`Delete workspace file ${targetDelete}`, 'orchestrator', 'file_delete', {
      filename: targetDelete,
    });
  }

  // Step 7: Synthesize structured Markdown report
  pushStep('Synthesize structured execution report', 'reviewer', 'report_generate', {
    goal,
    mode: params.mode,
  });

  // Step 8: Persist report to jailed workspace (subject to file_write approval gate)
  const slug = goal
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32) || 'agent_report';
  pushStep(`Save report artifact (${slug}.md)`, 'reviewer', 'file_write', {
    filename: `${slug}.md`,
    useGeneratedReport: true,
  });

  // Step 9: Store episodic memory entry for future runs
  pushStep('Record execution summary in agent memory', 'reviewer', 'memory_store', {
    kind: 'episodic',
    key: `run_${slug}`,
  });

  return { steps, handoffs };
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const rec: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rec[h || `col_${idx + 1}`] = vals[idx] ?? '';
    });
    rows.push(rec);
  }
  return rows;
}

export function analyzeStructuredDataset(
  rawText: string,
  formatHint?: 'csv' | 'json'
): AgentDataAnalysisSummary {
  const trimmed = rawText.trim();
  let format: 'csv' | 'json' = formatHint ?? (trimmed.startsWith('[') ? 'json' : 'csv');
  let records: Array<Record<string, unknown>> = [];

  if (format === 'json') {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        records = parsed.filter((r) => r && typeof r === 'object') as Array<Record<string, unknown>>;
      }
    } catch {
      format = 'csv';
    }
  }

  if (format === 'csv') {
    records = parseCsvRows(trimmed);
  }

  if (records.length === 0) {
    return {
      format,
      rowCount: 0,
      columnCount: 0,
      columns: [],
      anomalies: ['No valid structured rows found in dataset.'],
      markdownTable: '| Metric | Value |\n| --- | --- |\n| Rows | 0 |',
    };
  }

  const colNames = Array.from(
    new Set(records.flatMap((r) => Object.keys(r)))
  ).slice(0, 24);

  const columns: AgentDataColumnStat[] = [];
  const anomalies: string[] = [];

  for (const col of colNames) {
    const values = records
      .map((r) => r[col])
      .filter((v) => v !== undefined && v !== null && String(v).trim() !== '');

    const nums = values
      .map((v) => Number(v))
      .filter((n) => Number.isFinite(n));

    if (nums.length >= Math.max(2, Math.ceil(values.length * 0.7))) {
      const sorted = [...nums].sort((a, b) => a - b);
      const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
      const mid = Math.floor(sorted.length / 2);
      const median =
        sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
      const variance =
        nums.reduce((sum, v) => sum + (v - mean) ** 2, 0) / nums.length;
      const stdDev = Math.sqrt(variance);

      let outlierCount = 0;
      if (stdDev > 0) {
        records.forEach((row, idx) => {
          const val = Number(row[col]);
          if (Number.isFinite(val)) {
            const z = Math.abs((val - mean) / stdDev);
            if (z >= 1.8) {
              outlierCount++;
              const label = String(row[colNames[0]] ?? `row #${idx + 1}`);
              anomalies.push(
                `${col} = ${val} on "${label}" deviates ${z.toFixed(2)}σ from mean (${mean.toFixed(2)})`
              );
            }
          }
        });
      }

      columns.push({
        name: col,
        type: 'numeric',
        nonNullCount: nums.length,
        mean: Number(mean.toFixed(2)),
        median: Number(median.toFixed(2)),
        min: sorted[0],
        max: sorted[sorted.length - 1],
        stdDev: Number(stdDev.toFixed(2)),
        outlierCount,
      });
    } else {
      const freq = new Map<string, number>();
      for (const v of values) {
        const key = String(v);
        freq.set(key, (freq.get(key) ?? 0) + 1);
      }
      const topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([value, count]) => ({ value, count }));

      columns.push({
        name: col,
        type: 'categorical',
        nonNullCount: values.length,
        topValues,
      });
    }
  }

  const tableLines = [
    '| Column | Type | Non-Null | Summary |',
    '| --- | --- | ---: | --- |',
    ...columns.map((c) => {
      if (c.type === 'numeric') {
        return `| ${c.name} | numeric | ${c.nonNullCount} | mean ${c.mean}, median ${c.median}, range [${c.min}, ${c.max}], σ=${c.stdDev} |`;
      }
      const top = (c.topValues ?? []).map((t) => `${t.value} (${t.count})`).join(', ');
      return `| ${c.name} | categorical | ${c.nonNullCount} | ${top || '—'} |`;
    }),
  ];

  return {
    format,
    rowCount: records.length,
    columnCount: colNames.length,
    columns,
    anomalies,
    markdownTable: tableLines.join('\n'),
  };
}

export function searchAgentMemory(
  memories: AgentMemoryItem[],
  query: string,
  topK = 4
): AgentMemoryItem[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  if (terms.length === 0) {
    return memories.slice(0, topK).map((m) => ({ ...m, relevanceScore: 0.5 }));
  }

  const scored = memories
    .map((m) => {
      const haystack = `${m.key} ${m.content} ${m.tags.join(' ')} ${m.scope}`.toLowerCase();
      let hits = 0;
      for (const term of terms) {
        if (haystack.includes(term)) hits++;
      }
      const score = Number((hits / terms.length).toFixed(2));
      return { ...m, relevanceScore: score };
    })
    .filter((m) => (m.relevanceScore ?? 0) > 0)
    .sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));

  return scored.slice(0, topK);
}

export function computeNextScheduleRun(
  cadence: AgentScheduleCadence,
  fromDate = new Date()
): string {
  const ms = fromDate.getTime();
  const deltaMap: Record<AgentScheduleCadence, number> = {
    every_5m: 5 * 60 * 1000,
    every_15m: 15 * 60 * 1000,
    hourly: 60 * 60 * 1000,
    daily: 24 * 60 * 60 * 1000,
    weekly: 7 * 24 * 60 * 60 * 1000,
  };
  return new Date(ms + (deltaMap[cadence] ?? 15 * 60 * 1000)).toISOString();
}

export function buildAgentMarkdownReport(run: {
  id: string;
  goal: string;
  mode: AgentExecutionMode;
  steps: AgentStepRecord[];
  handoffs: AgentCollaborationMessage[];
}): string {
  const lines: string[] = [
    `# Bharat AI Agent Execution Report`,
    ``,
    `- **Run ID**: \`${run.id}\``,
    `- **Execution Mode**: ${run.mode === 'multi' ? 'Multi-Agent Collaboration' : 'Single-Agent Orchestrator'}`,
    `- **Mission Goal**: ${run.goal}`,
    `- **Generated At**: ${new Date().toISOString()}`,
    ``,
    `## Step-by-Step Execution Summary`,
    ``,
  ];

  for (const step of run.steps) {
    if (step.tool === 'report_generate' || step.tool === 'memory_store') continue;
    lines.push(
      `### ${step.order}. ${step.title} (${step.agentName} · \`${step.tool}\`)`
    );
    lines.push(`- **Status**: ${step.status.toUpperCase()} (${step.durationMs}ms, ${step.attempts} attempt${step.attempts === 1 ? '' : 's'})`);
    if (step.approvalDecision) {
      lines.push(
        `- **Approval Gate**: ${step.approvalDecision.decision.toUpperCase()} by ${step.approvalDecision.decidedBy}`
      );
    }
    if (step.recoveryEvents.length > 0) {
      lines.push(
        `- **Failure Recovery**: ${step.recoveryEvents
          .map((e) => `${e.strategy} -> ${e.outcome} (${e.detail})`)
          .join('; ')}`
      );
    }
    if (step.outputSummary) {
      lines.push(`- **Result**: ${step.outputSummary}`);
    }

    const analysis = step.outputData?.analysis as AgentDataAnalysisSummary | undefined;
    if (analysis?.markdownTable) {
      lines.push('', analysis.markdownTable);
      if (analysis.anomalies.length > 0) {
        lines.push('', '**Detected Outliers:**', ...analysis.anomalies.map((a) => `- ${a}`));
      }
    }

    const stdout = typeof step.outputData?.stdout === 'string' ? step.outputData.stdout.trim() : '';
    if (stdout) {
      lines.push('', '```text', stdout.slice(0, 1200), '```');
    }

    const sources = Array.isArray(step.outputData?.sources)
      ? (step.outputData?.sources as Array<{ title: string; uri: string; provider?: string }>)
      : [];
    if (sources.length > 0) {
      lines.push(
        '',
        '**Sources Retrieved:**',
        ...sources.map((s, idx) => `${idx + 1}. [${s.title}](${s.uri})${s.provider ? ` (${s.provider})` : ''}`)
      );
    }
    lines.push('');
  }

  if (run.handoffs.length > 0) {
    lines.push(`## Multi-Agent Collaboration Handoffs`, '');
    for (const h of run.handoffs) {
      lines.push(`- **${getRoleName(h.fromRole)} → ${getRoleName(h.toRole)}**: ${h.summary}`);
    }
    lines.push('');
  }

  return lines.join('\n').trim();
}

export function computeAgentMonitoringMetrics(runs: AgentRunRecord[]): AgentMonitoringMetrics {
  const toolStats = new Map<
    AgentToolName,
    { calls: number; failures: number; recoveries: number; totalMs: number }
  >();
  const roleStats = new Map<AgentRoleId, { steps: number; completed: number }>();

  let completedRuns = 0;
  let awaitingApprovalRuns = 0;
  let failedRuns = 0;
  let recoveredRuns = 0;
  let totalStepsExecuted = 0;
  let totalRecoveries = 0;
  let approvalsTotal = 0;
  let approvalsApproved = 0;
  let durationSum = 0;

  for (const run of runs) {
    if (run.status === 'completed') completedRuns++;
    if (run.status === 'completed_with_recovery') {
      completedRuns++;
      recoveredRuns++;
    }
    if (run.status === 'awaiting_approval') awaitingApprovalRuns++;
    if (run.status === 'failed') failedRuns++;
    durationSum += run.totalDurationMs;

    for (const step of run.steps) {
      if (step.attempts > 0 || step.status === 'completed' || step.status === 'recovered' || step.status === 'failed') {
        totalStepsExecuted++;
      }
      if (step.recoveryEvents.length > 0) {
        totalRecoveries += step.recoveryEvents.filter((e) => e.outcome === 'recovered').length;
      }
      if (step.approvalDecision) {
        approvalsTotal++;
        if (step.approvalDecision.decision === 'approved') approvalsApproved++;
      }

      const t = toolStats.get(step.tool) ?? { calls: 0, failures: 0, recoveries: 0, totalMs: 0 };
      if (step.attempts > 0) {
        t.calls += step.attempts;
        t.totalMs += step.durationMs;
      }
      if (step.status === 'failed') t.failures++;
      t.recoveries += step.recoveryEvents.filter((e) => e.outcome === 'recovered').length;
      toolStats.set(step.tool, t);

      const r = roleStats.get(step.agentRole) ?? { steps: 0, completed: 0 };
      r.steps++;
      if (step.status === 'completed' || step.status === 'recovered') r.completed++;
      roleStats.set(step.agentRole, r);
    }
  }

  return {
    totalRuns: runs.length,
    completedRuns,
    awaitingApprovalRuns,
    failedRuns,
    recoveredRuns,
    totalStepsExecuted,
    totalRecoveries,
    approvalPassRate:
      approvalsTotal > 0 ? Math.round((approvalsApproved / approvalsTotal) * 100) : 100,
    avgRunDurationMs: runs.length > 0 ? Math.round(durationSum / runs.length) : 0,
    byTool: Array.from(toolStats.entries())
      .map(([tool, s]) => ({
        tool,
        calls: s.calls,
        failures: s.failures,
        recoveries: s.recoveries,
        avgMs: s.calls > 0 ? Math.round(s.totalMs / s.calls) : 0,
      }))
      .sort((a, b) => b.calls - a.calls),
    byRole: AGENT_ROLE_CATALOG.map((def) => {
      const s = roleStats.get(def.id) ?? { steps: 0, completed: 0 };
      return {
        role: def.id,
        name: def.name,
        steps: s.steps,
        completed: s.completed,
      };
    }),
  };
}
