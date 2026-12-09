import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  ShieldAlert,
  SkipForward,
  XCircle,
} from 'lucide-react';
import type {
  AgentDataAnalysisSummary,
  AgentRunRecord,
  AgentStepRecord,
} from '../types/bharat';
import { getRoleName } from '../utils/agentCore';

interface AgentRunInspectorProps {
  run: AgentRunRecord;
  busy: boolean;
  onDecideApproval: (
    runId: string,
    stepId: string,
    decision: 'approved' | 'rejected',
    note?: string
  ) => void;
  onRecoverStep: (runId: string, stepId: string, action: 'retry' | 'skip') => void;
  onCancelRun: (runId: string) => void;
  onSendReportToChat?: (reportMarkdown: string, goal: string) => void;
}

function downloadMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function statusTextStyle(status: AgentStepRecord['status'] | AgentRunRecord['status']): string {
  switch (status) {
    case 'completed':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'recovered':
    case 'completed_with_recovery':
      return 'text-[#2D4FE0] dark:text-[#7B97FF]';
    case 'awaiting_approval':
      return 'text-amber-700 dark:text-amber-400';
    case 'failed':
    case 'rejected':
      return 'text-red-700 dark:text-red-400';
    default:
      return 'text-[#5F5D57] dark:text-[#98A0B0]';
  }
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function AgentRunInspector({
  run,
  busy,
  onDecideApproval,
  onRecoverStep,
  onCancelRun,
  onSendReportToChat,
}: AgentRunInspectorProps) {
  const [approvalNote, setApprovalNote] = useState('');

  const pendingGateStep = run.steps.find((s) => s.status === 'awaiting_approval');
  const completedCount = run.steps.filter(
    (s) => s.status === 'completed' || s.status === 'recovered'
  ).length;

  return (
    <div className="space-y-4">
      {/* Run Summary Header */}
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
              <span className="font-mono text-[#141413] dark:text-[#F4F5F7]">{run.id}</span>
              <span aria-hidden="true">·</span>
              <span>{run.mode === 'multi' ? 'Multi-Agent Collaboration' : 'Single-Agent Run'}</span>
              <span aria-hidden="true">·</span>
              <span className={`font-medium ${statusTextStyle(run.status)}`}>
                {formatStatusLabel(run.status)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {completedCount}/{run.steps.length} steps
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{run.totalDurationMs}ms</span>
              {run.recoveryCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                    {run.recoveryCount} {run.recoveryCount === 1 ? 'recovery' : 'recoveries'}
                  </span>
                </>
              )}
            </div>
            <h3 className="mt-1.5 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              {run.goal}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {run.status === 'awaiting_approval' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onCancelRun(run.id)}
                className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#5F5D57] hover:border-red-500 hover:text-red-600 disabled:opacity-50 dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#98A0B0] whitespace-nowrap"
              >
                Cancel Run
              </button>
            )}
            {run.finalReportMarkdown && (
              <button
                type="button"
                onClick={() => downloadMarkdown(`${run.id}_report.md`, run.finalReportMarkdown)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Report (.md)</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Active Human Approval Gate Banner */}
      {pendingGateStep && (
        <div
          role="region"
          aria-label="Approval gate required"
          className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800/70 dark:bg-amber-950/30"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-950 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  Approval Gate Required — Step {pendingGateStep.order}: {pendingGateStep.title}
                </span>
              </div>
              <p className="text-xs text-amber-900 dark:text-amber-300/90">
                {pendingGateStep.approvalReason ||
                  'This step performs an external or file-mutating action and requires human confirmation.'}
              </p>
              <div className="pt-1 font-mono text-[11px] text-amber-950/90 dark:text-amber-200/90">
                Agent: {pendingGateStep.agentName} · Tool: {pendingGateStep.tool} · Risk:{' '}
                {pendingGateStep.riskLevel.toUpperCase()}
              </div>
            </div>
          </div>

          <pre className="mt-3 max-h-28 overflow-auto rounded-lg border border-amber-200/90 bg-white/80 p-2.5 font-mono text-[11px] text-[#141413] dark:border-amber-900/50 dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
            {JSON.stringify(pendingGateStep.input, null, 2)}
          </pre>

          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="text"
              aria-label="Approval decision note"
              value={approvalNote}
              onChange={(e) => setApprovalNote(e.target.value)}
              placeholder="Optional operator audit note..."
              className="flex-1 rounded-lg border border-amber-300/90 bg-white px-3 py-1.5 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-amber-900/60 dark:bg-[#15181E] dark:text-[#F4F5F7]"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onDecideApproval(run.id, pendingGateStep.id, 'approved', approvalNote);
                  setApprovalNote('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Approve &amp; Continue</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  onDecideApproval(run.id, pendingGateStep.id, 'rejected', approvalNote);
                  setApprovalNote('');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:bg-[#15181E] dark:text-red-300 whitespace-nowrap"
              >
                <XCircle className="h-3.5 w-3.5" />
                <span>Reject Step</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Step Plan & Tool Execution Trace */}
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
        <div className="border-b border-[#E6E3DA] px-4 py-3 dark:border-[#232730]">
          <h4 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Task Plan &amp; Tool Execution Trace
          </h4>
        </div>

        <div className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
          {run.steps.map((step) => {
            const analysis = step.outputData?.analysis as AgentDataAnalysisSummary | undefined;
            const stdout =
              typeof step.outputData?.stdout === 'string' ? step.outputData.stdout.trim() : '';
            const sources = Array.isArray(step.outputData?.sources)
              ? (step.outputData.sources as Array<{
                  title: string;
                  uri: string;
                  snippet?: string;
                  provider?: string;
                }>)
              : [];

            return (
              <div key={step.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                        {String(step.order).padStart(2, '0')}.
                      </span>
                      <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {step.title}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                      <span>{step.agentName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{step.tool}</span>
                      <span aria-hidden="true">·</span>
                      <span>Risk: {step.riskLevel}</span>
                      {step.approvalDecision && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Gate {step.approvalDecision.decision} by {step.approvalDecision.decidedBy}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-xs">
                    <span className={`font-medium ${statusTextStyle(step.status)}`}>
                      {formatStatusLabel(step.status)}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                      {step.durationMs}ms · {step.attempts} {step.attempts === 1 ? 'try' : 'tries'}
                    </span>
                  </div>
                </div>

                {step.outputSummary && (
                  <p className="text-xs leading-relaxed text-[#3A3936] dark:text-[#CBD2E1]">
                    {step.outputSummary}
                  </p>
                )}

                {step.error && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300">
                    <span className="flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      <span>{step.error}</span>
                    </span>
                    {step.status === 'failed' && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRecoverStep(run.id, step.id, 'retry')}
                          className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-red-800 dark:bg-[#15181E] dark:text-[#F4F5F7]"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Retry Step</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRecoverStep(run.id, step.id, 'skip')}
                          className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#5F5D57] hover:text-[#141413] dark:border-red-800 dark:bg-[#15181E] dark:text-[#98A0B0]"
                        >
                          <SkipForward className="h-3 w-3" />
                          <span>Skip &amp; Continue</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {step.recoveryEvents.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] px-3 py-2 text-[11px] dark:border-[#232730] dark:bg-[#0D0F12]">
                    <div className="font-medium text-[#2D4FE0] dark:text-[#7B97FF]">
                      Failure Recovery Audit ({step.recoveryEvents.length})
                    </div>
                    {step.recoveryEvents.map((ev, idx) => (
                      <div key={idx} className="text-[#4B4A46] dark:text-[#B1B7C4]">
                        <span className="font-mono">
                          [{ev.strategy} → {ev.outcome}]
                        </span>{' '}
                        {ev.detail}
                      </div>
                    ))}
                  </div>
                )}

                {stdout && (
                  <pre className="max-h-40 overflow-auto rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 font-mono text-[11px] leading-relaxed text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
                    {stdout}
                  </pre>
                )}

                {analysis && analysis.columns.length > 0 && (
                  <div className="space-y-2 overflow-x-auto rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 dark:border-[#232730] dark:bg-[#0D0F12]">
                    <table className="w-full min-w-[520px] text-left text-[11px]">
                      <thead className="border-b border-[#E6E3DA] text-[#6B6962] dark:border-[#232730] dark:text-[#8E96A8]">
                        <tr>
                          <th className="py-1 pr-3 font-medium">Column</th>
                          <th className="py-1 pr-3 font-medium">Type</th>
                          <th className="py-1 pr-3 font-medium text-right">Non-Null</th>
                          <th className="py-1 font-medium">Summary</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E3DA]/70 font-mono tabular-nums dark:divide-[#232730]/70">
                        {analysis.columns.map((c) => (
                          <tr key={c.name}>
                            <td className="py-1.5 pr-3 font-medium text-[#141413] dark:text-[#F4F5F7]">
                              {c.name}
                            </td>
                            <td className="py-1.5 pr-3 text-[#5F5D57] dark:text-[#98A0B0]">{c.type}</td>
                            <td className="py-1.5 pr-3 text-right">{c.nonNullCount}</td>
                            <td className="py-1.5 text-[#3A3936] dark:text-[#CBD2E1]">
                              {c.type === 'numeric'
                                ? `mean ${c.mean} · med ${c.median} · [${c.min}, ${c.max}] · σ=${c.stdDev}`
                                : (c.topValues ?? []).map((t) => `${t.value} (${t.count})`).join(', ')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {analysis.anomalies.length > 0 && (
                      <div className="text-[11px] text-amber-800 dark:text-amber-300">
                        Outliers flagged: {analysis.anomalies.join(' · ')}
                      </div>
                    )}
                  </div>
                )}

                {sources.length > 0 && (
                  <div className="space-y-1.5 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 text-xs dark:border-[#232730] dark:bg-[#0D0F12]">
                    {sources.map((src, idx) => (
                      <div key={idx} className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {isSafeExternalUrl(src.uri) ? (
                            <a
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                            >
                              <span className="truncate">{src.title}</span>
                              <ExternalLink className="h-3 w-3 shrink-0" />
                            </a>
                          ) : (
                            <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                              {src.title}
                            </span>
                          )}
                          {src.snippet && (
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                              {src.snippet}
                            </p>
                          )}
                        </div>
                        {src.provider && (
                          <span className="shrink-0 font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                            {src.provider}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Multi-Agent Collaboration Handoffs */}
      {run.handoffs.length > 0 && (
        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <h4 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Multi-Agent Collaboration Handoffs ({run.handoffs.length})
          </h4>
          <div className="mt-2.5 divide-y divide-[#E6E3DA] text-xs dark:divide-[#232730]">
            {run.handoffs.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="text-[#141413] dark:text-[#F4F5F7]">
                  <strong>{getRoleName(h.fromRole)}</strong> → <strong>{getRoleName(h.toRole)}</strong>
                  <span className="ml-2 text-[#5F5D57] dark:text-[#98A0B0]">{h.summary}</span>
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                  <Clock className="h-3 w-3" />
                  {h.stepId}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Final Generated Report */}
      {run.finalReportMarkdown && (
        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <h4 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Generated Execution Report
              </h4>
            </div>
            {onSendReportToChat && (
              <button
                type="button"
                onClick={() => onSendReportToChat(run.finalReportMarkdown, run.goal)}
                className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] whitespace-nowrap"
              >
                Continue in Chat →
              </button>
            )}
          </div>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 font-mono text-[11px] leading-relaxed text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
            {run.finalReportMarkdown}
          </pre>
        </div>
      )}
    </div>
  );
}
