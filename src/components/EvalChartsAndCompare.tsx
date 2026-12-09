import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Terminal,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { IntelligenceEvalReport } from '../types/bharat';
import {
  ALL_EVAL_DOMAINS,
  EVAL_DOMAIN_META,
  compareEvaluationReports,
} from '../utils/evalEngine';

function formatEvalDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTriggerLabel(trigger: IntelligenceEvalReport['trigger']): string {
  if (trigger === 'model_installed') return 'Auto · Model Installed';
  if (trigger === 'model_trained') return 'Auto · Model Trained';
  if (trigger === 'model_fine_tuned') return 'Auto · Model Fine-Tuned';
  return 'Manual Run';
}

function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function reportToMarkdown(report: IntelligenceEvalReport): string {
  const lines: string[] = [
    `# Bharat AI Evaluation Report — ${report.modelName} (${report.modelVersion})`,
    '',
    `- **Evaluation Date**: ${new Date(report.evaluatedAt).toISOString()}`,
    `- **Suite**: ${report.suiteName} (${report.bankVersion})`,
    `- **Trigger**: ${formatTriggerLabel(report.trigger)}`,
    `- **Overall Score**: ${report.status === 'offline_not_run' ? 'Not Executed (Offline)' : `${report.overallScore} / ${report.maxScore}`}`,
    `- **Correct / Incorrect**: ${report.correctCount} / ${report.incorrectCount} (of ${report.totalQuestions})`,
    `- **Duration**: ${(report.durationMs / 1000).toFixed(2)} s`,
    `- **Token Speed**: ${report.tokensPerSec !== null ? `${report.tokensPerSec} tok/s` : 'N/A'}`,
    `- **Peak RAM**: ${report.peakRamGb} GB`,
    `- **Peak GPU VRAM**: ${report.peakVramGb !== null ? `${report.peakVramGb} GB (${report.gpuName})` : report.gpuName}`,
    '',
    `> ${report.methodologyNote}`,
    '',
    '## Domain Scores (20 Points Each)',
    ...report.domainScores.map(
      (d) => `- **${d.label}**: ${d.score} / ${d.maxScore} (${d.correctCount}/${d.questionsCount} correct)`
    ),
    '',
    '## Question-by-Question Audit',
  ];

  for (const [idx, q] of report.questionResults.entries()) {
    lines.push(
      `### ${String(idx + 1).padStart(2, '0')}. ${q.title} — ${q.score}/${q.maxPoints} pts (${q.isCorrect ? 'Pass' : 'Needs Work'})`,
      `**Domain**: ${EVAL_DOMAIN_META[q.domain]?.label ?? q.domain} · ${q.subtopic}`,
      '',
      '**Model Response:**',
      '```',
      q.modelResponse || '(empty)',
      '```',
      '',
      '**Reference Solution:**',
      '```',
      q.referenceSolution,
      '```',
      ''
    );
  }

  return lines.join('\n');
}

export function EvalReportDetails({ report }: { report: IntelligenceEvalReport | null }) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  if (!report) {
    return (
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B6962] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#8E96A8]">
        No evaluation report selected yet. Run a Quick 5-Question test or grade submitted answers from the Run Evaluation tab.
      </div>
    );
  }

  const toggleExpand = (id: string, currentlyOpen: boolean) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !currentlyOpen }));
  };

  return (
    <div className="space-y-6">
      {/* Report Header */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 sm:flex-row sm:items-start sm:justify-between dark:border-[#232730] dark:bg-[#15181E]">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 className="font-display text-lg font-semibold text-[#141413] dark:text-[#F4F5F7]">
              {report.modelName}
            </h2>
            <span className="font-mono text-xs text-[#2D4FE0] dark:text-[#7B97FF]">
              {report.modelVersion}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
            <span>{report.suiteName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{report.bankVersion}</span>
            <span aria-hidden="true">·</span>
            <span>{formatTriggerLabel(report.trigger)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatEvalDate(report.evaluatedAt)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadFile(
                `bharat-eval-${report.modelName.replace(/[^a-zA-Z0-9._-]/g, '_')}.json`,
                JSON.stringify(report, null, 2),
                'application/json;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() =>
              downloadFile(
                `bharat-eval-${report.modelName.replace(/[^a-zA-Z0-9._-]/g, '_')}.md`,
                reportToMarkdown(report),
                'text/markdown;charset=utf-8'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Report</span>
          </button>
        </div>
      </div>

      {/* Offline Honest Notice */}
      {report.status === 'offline_not_run' && report.offlineReason && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <div className="font-semibold">Live Local Model Offline — Zero Scores Fabricated</div>
            <p className="leading-relaxed">{report.offlineReason}</p>
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Overall Score</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {report.status === 'offline_not_run' ? '—' : `${report.overallScore} / ${report.maxScore}`}
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            Bounded 5-domain rubric
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Correct / Incorrect</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            <span className="text-emerald-700 dark:text-emerald-400">{report.correctCount}</span>
            <span className="mx-1 text-[#9E9B92]">/</span>
            <span className="text-red-700 dark:text-red-400">{report.incorrectCount}</span>
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            Out of {report.totalQuestions} questions
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Eval Duration</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {(report.durationMs / 1000).toFixed(2)} s
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            End-to-end grading time
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Token Speed</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {report.tokensPerSec !== null ? `${report.tokensPerSec}` : 'N/A'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            {report.tokensPerSec !== null ? 'tokens / sec (measured)' : 'Live LLM only'}
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Peak RAM Usage</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {report.peakRamGb} GB
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            Host memory sampled
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Peak GPU VRAM</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {report.peakVramGb !== null ? `${report.peakVramGb} GB` : 'CPU Only'}
          </div>
          <div className="mt-0.5 truncate text-[11px] text-[#73716B] dark:text-[#7D8595]">
            {report.gpuName}
          </div>
        </div>
      </div>

      {/* 5-Domain Score Breakdown */}
      <section
        aria-label="Domain score breakdown"
        className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
          <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Individual Domain Scores (20 Points Each)
          </h3>
          <span className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
            {report.errorAnalysis.length} error{report.errorAnalysis.length === 1 ? '' : 's'} detected
          </span>
        </div>

        <div className="space-y-3">
          {report.domainScores.map((d) => {
            const pct = d.maxScore > 0 ? Math.min(100, Math.round((d.score / d.maxScore) * 100)) : 0;
            return (
              <div key={d.domain} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {EVAL_DOMAIN_META[d.domain]?.label ?? d.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                    {d.score} / {d.maxScore} pts ({pct}%)
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFECE5] dark:bg-[#1E232E]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      pct >= 75
                        ? 'bg-emerald-600 dark:bg-emerald-500'
                        : pct >= 50
                        ? 'bg-amber-600 dark:bg-amber-500'
                        : 'bg-red-600 dark:bg-red-500'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Error Analysis Summary */}
      {report.errorAnalysis.length > 0 && (
        <section
          aria-label="Error analysis"
          className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
        >
          <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Error Analysis ({report.errorAnalysis.length})
          </h3>
          <ul className="mt-3 divide-y divide-[#EFECE5] dark:divide-[#20242E]">
            {report.errorAnalysis.map((err, idx) => (
              <li key={`${err.questionId}-${idx}`} className="flex items-start gap-2.5 py-2.5 text-xs">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
                <div className="min-w-0">
                  <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {EVAL_DOMAIN_META[err.domain]?.label ?? err.domain} · {err.category}
                  </span>
                  <p className="mt-0.5 text-[#4B4A46] dark:text-[#B1B7C4]">{err.message}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Question-by-Question Audit */}
      {report.questionResults.length > 0 && (
        <section aria-label="Question by question audit" className="space-y-3">
          <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Question-by-Question Audit (Model Responses vs. Reference Solutions)
          </h3>

          {report.questionResults.map((q, idx) => {
            const isOpen = expandedIds[q.questionId] ?? idx === 0;
            return (
              <div
                key={q.questionId}
                className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]"
              >
                <button
                  type="button"
                  onClick={() => toggleExpand(q.questionId, isOpen)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      <span>
                        {String(idx + 1).padStart(2, '0')}. {EVAL_DOMAIN_META[q.domain]?.label ?? q.domain}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.subtopic}</span>
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      {q.title}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-xs font-semibold tabular-nums ${
                        q.isCorrect
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {q.isCorrect ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <XCircle className="h-4 w-4" />
                      )}
                      <span>
                        {q.score} / {q.maxPoints}
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronDown className="h-4 w-4 text-[#6B6962]" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-[#6B6962]" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="border-t border-[#EFECE5] px-5 py-4 space-y-4 dark:border-[#20242E]">
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                        Prompt
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#2D2C29] dark:text-[#D5DAE3]">
                        {q.prompt}
                      </p>
                    </div>

                    <div className="grid gap-4 lg:grid-cols-2">
                      <div className="min-w-0 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 dark:border-[#252A36] dark:bg-[#0F1218]">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                          Original Model Response
                        </div>
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#141413] dark:text-[#F4F5F7]">
                          {q.modelResponse || '(No response generated)'}
                        </pre>
                      </div>

                      <div className="min-w-0 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 dark:border-[#252A36] dark:bg-[#0F1218]">
                        <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                          Reference Solution
                        </div>
                        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#141413] dark:text-[#F4F5F7]">
                          {q.referenceSolution}
                        </pre>
                      </div>
                    </div>

                    {/* Isolated Sandbox Execution Output */}
                    {q.sandboxResult && (
                      <div className="rounded-lg border border-[#DDD9CE] bg-[#F6F4EE] p-3.5 dark:border-[#252A36] dark:bg-[#11151E]">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-[#141413] dark:text-[#F4F5F7]">
                            <Terminal className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
                            <span>Isolated Code Sandbox · {q.sandboxResult.runtime}</span>
                          </span>
                          <span className="font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                            {q.sandboxResult.passedTests} / {q.sandboxResult.totalTests} unit tests passed ({q.sandboxResult.sandboxScore} / {q.sandboxResult.maxSandboxPoints} pts · {q.sandboxResult.durationMs}ms)
                          </span>
                        </div>

                        {q.sandboxResult.testDetails.length > 0 && (
                          <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2">
                            {q.sandboxResult.testDetails.map((t, ti) => (
                              <li
                                key={`${t.name}-${ti}`}
                                className="flex items-start gap-2 rounded-md border border-[#E6E3DA] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#232730] dark:bg-[#15181E]"
                              >
                                <span
                                  className={`font-mono font-semibold ${
                                    t.passed
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-red-700 dark:text-red-400'
                                  }`}
                                >
                                  {t.passed ? 'PASS' : 'FAIL'}
                                </span>
                                <span className="min-w-0 truncate text-[#4B4A46] dark:text-[#B1B7C4]">
                                  <strong className="font-mono text-[#141413] dark:text-[#F4F5F7]">
                                    {t.name}
                                  </strong>{' '}
                                  — {t.detail}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {q.sandboxResult.stderr && (
                          <pre className="mt-2 overflow-auto rounded-md bg-red-50 p-2 font-mono text-[11px] text-red-800 dark:bg-red-950/40 dark:text-red-300">
                            {q.sandboxResult.stderr}
                          </pre>
                        )}
                      </div>
                    )}

                    {/* Transparent Rubric Breakdown */}
                    <div>
                      <div className="text-[11px] font-medium uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                        Transparent Scoring Rubric
                      </div>
                      <ul className="mt-2 divide-y divide-[#EFECE5] rounded-lg border border-[#E6E3DA] dark:divide-[#20242E] dark:border-[#232730]">
                        {q.rubricBreakdown.map((item) => (
                          <li
                            key={item.criterionId}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                                {item.label}
                              </div>
                              <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                                {item.detail}
                              </div>
                            </div>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                item.passed
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-red-700 dark:text-red-400'
                              }`}
                            >
                              {item.awardedPoints} / {item.maxPoints} pts
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

export function EvalComparisonPanel({ reports }: { reports: IntelligenceEvalReport[] }) {
  const completed = useMemo(
    () => reports.filter((r) => r.status === 'completed'),
    [reports]
  );

  const [idA, setIdA] = useState<string>(completed[1]?.id ?? completed[0]?.id ?? '');
  const [idB, setIdB] = useState<string>(completed[0]?.id ?? '');

  const reportA = completed.find((r) => r.id === idA) ?? completed[1] ?? completed[0] ?? null;
  const reportB = completed.find((r) => r.id === idB) ?? completed[0] ?? null;

  if (completed.length < 2 || !reportA || !reportB) {
    return (
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B6962] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#8E96A8]">
        Complete at least two evaluations to unlock side-by-side model comparison across all five domains, speed, and memory usage.
      </div>
    );
  }

  const cmp = compareEvaluationReports(reportA, reportB);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 sm:grid-cols-2 dark:border-[#232730] dark:bg-[#15181E]">
        <label className="space-y-1.5 text-xs">
          <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Baseline Model (A)</span>
          <select
            value={reportA.id}
            onChange={(e) => setIdA(e.target.value)}
            className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
          >
            {completed.map((r) => (
              <option key={r.id} value={r.id}>
                {r.modelName} ({r.modelVersion}) · {r.overallScore}/100 · {formatEvalDate(r.evaluatedAt)}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 text-xs">
          <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Candidate Model (B)</span>
          <select
            value={reportB.id}
            onChange={(e) => setIdB(e.target.value)}
            className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
          >
            {completed.map((r) => (
              <option key={r.id} value={r.id}>
                {r.modelName} ({r.modelVersion}) · {r.overallScore}/100 · {formatEvalDate(r.evaluatedAt)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Summary Delta Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Overall Score Delta (B - A)</div>
          <div
            className={`mt-1 font-mono text-xl font-semibold tabular-nums ${
              cmp.overallDelta > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : cmp.overallDelta < 0
                ? 'text-red-700 dark:text-red-400'
                : 'text-[#141413] dark:text-[#F4F5F7]'
            }`}
          >
            {cmp.overallDelta > 0 ? `+${cmp.overallDelta}` : cmp.overallDelta} pts
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[#73716B] dark:text-[#7D8595]">
            {reportA.overallScore} vs {reportB.overallScore}
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Duration Delta</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {cmp.durationDeltaMs >= 0 ? '+' : ''}
            {(cmp.durationDeltaMs / 1000).toFixed(2)} s
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[#73716B] dark:text-[#7D8595]">
            {(reportA.durationMs / 1000).toFixed(2)}s vs {(reportB.durationMs / 1000).toFixed(2)}s
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Token Speed Delta</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {cmp.speedDelta !== null ? `${cmp.speedDelta >= 0 ? '+' : ''}${cmp.speedDelta} tok/s` : 'N/A'}
          </div>
          <div className="mt-0.5 text-[11px] text-[#73716B] dark:text-[#7D8595]">
            Live inference throughput
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Peak RAM Delta</div>
          <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {cmp.ramDeltaGb >= 0 ? '+' : ''}
            {cmp.ramDeltaGb} GB
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-[#73716B] dark:text-[#7D8595]">
            {reportA.peakRamGb} GB vs {reportB.peakRamGb} GB
          </div>
        </div>
      </div>

      {/* Domain Comparison Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
        <table className="w-full min-w-[540px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E6E3DA] text-[#6B6962] dark:border-[#232730] dark:text-[#8E96A8]">
              <th className="px-5 py-3 font-medium">Side-by-Side Domain Comparison</th>
              <th className="px-4 py-3 font-medium">
                {reportA.modelName} ({reportA.modelVersion})
              </th>
              <th className="px-4 py-3 font-medium">
                {reportB.modelName} ({reportB.modelVersion})
              </th>
              <th className="px-4 py-3 text-right font-medium">Delta (B - A)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
            {cmp.domainRows.map((row) => (
              <tr key={row.domain}>
                <td className="px-5 py-3 font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {row.label}
                </td>
                <td className="px-4 py-3 font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                  {row.scoreA} / {row.maxScore}
                </td>
                <td className="px-4 py-3 font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                  {row.scoreB} / {row.maxScore}
                </td>
                <td
                  className={`px-4 py-3 text-right font-mono font-semibold tabular-nums ${
                    row.delta > 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : row.delta < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-[#6B6962]'
                  }`}
                >
                  {row.delta > 0 ? `+${row.delta}` : row.delta}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EvalHistoryChartsPanel({
  reports,
  onSelectReport,
  onDeleteReport,
}: {
  reports: IntelligenceEvalReport[];
  onSelectReport: (id: string) => void;
  onDeleteReport: (id: string) => void;
}) {
  const [modelFilter, setModelFilter] = useState<string>('ALL');

  const completed = useMemo(
    () => reports.filter((r) => r.status === 'completed'),
    [reports]
  );

  const uniqueModels = useMemo(
    () => Array.from(new Set(completed.map((r) => r.modelName))),
    [completed]
  );

  const filteredChronological = useMemo(() => {
    const list =
      modelFilter === 'ALL'
        ? completed
        : completed.filter((r) => r.modelName === modelFilter);
    return [...list].reverse();
  }, [completed, modelFilter]);

  const domainAverages = useMemo(() => {
    if (filteredChronological.length === 0) return [];
    return ALL_EVAL_DOMAINS.map((domain) => {
      const sum = filteredChronological.reduce(
        (acc, r) => acc + (r.domainScores.find((d) => d.domain === domain)?.score ?? 0),
        0
      );
      return {
        domain,
        label: EVAL_DOMAIN_META[domain].label,
        avg: Math.round((sum / filteredChronological.length) * 10) / 10,
      };
    });
  }, [filteredChronological]);

  if (completed.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center text-sm text-[#6B6962] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#8E96A8]">
        No historical benchmark runs recorded yet. Completed evaluations automatically populate performance trend charts and the history ledger.
      </div>
    );
  }

  // SVG Chart Geometry
  const width = 760;
  const height = 220;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const points = filteredChronological.map((r, i) => {
    const x =
      filteredChronological.length === 1
        ? padL + plotW / 2
        : padL + (i / (filteredChronological.length - 1)) * plotW;
    const y = padT + plotH - (Math.min(100, Math.max(0, r.overallScore)) / 100) * plotH;
    return { x, y, report: r };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
          Historical Performance Trend (Bounded 100-Point Scale)
        </h3>
        <select
          aria-label="Filter historical chart by model"
          value={modelFilter}
          onChange={(e) => setModelFilter(e.target.value)}
          className="rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
        >
          <option value="ALL">All Evaluated Models ({completed.length})</option>
          {uniqueModels.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
      </div>

      {/* SVG Trend Line Chart */}
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Historical overall evaluation score trend chart"
          className="h-56 w-full"
        >
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = padT + plotH - (tick / 100) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity={0.12}
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10"
                  fill="currentColor"
                  opacity={0.6}
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#2D4FE0"
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={polylinePoints}
            />
          )}

          {points.map((p, idx) => (
            <g key={p.report.id}>
              <circle
                cx={p.x}
                cy={p.y}
                r="5"
                fill="#2D4FE0"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={p.y - 10}
                textAnchor="middle"
                fontSize="10"
                fontWeight="600"
                fill="currentColor"
              >
                {p.report.overallScore}
              </text>
              <text
                x={p.x}
                y={height - 10}
                textAnchor="middle"
                fontSize="9"
                fill="currentColor"
                opacity={0.65}
              >
                #{idx + 1} {p.report.modelName.slice(0, 14)}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Domain Averages */}
      <div className="grid gap-3 sm:grid-cols-5">
        {domainAverages.map((d) => (
          <div
            key={d.domain}
            className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <div className="truncate text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
              {EVAL_DOMAIN_META[d.domain].shortLabel} Avg
            </div>
            <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
              {d.avg} / 20
            </div>
          </div>
        ))}
      </div>

      {/* History Ledger Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
        <table className="w-full min-w-[660px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E6E3DA] text-[#6B6962] dark:border-[#232730] dark:text-[#8E96A8]">
              <th className="px-4 py-3 font-medium">Model &amp; Version</th>
              <th className="px-3 py-3 font-medium">Suite / Trigger</th>
              <th className="px-3 py-3 font-medium">Score</th>
              <th className="px-3 py-3 font-medium">Correct</th>
              <th className="px-3 py-3 font-medium">Peak RAM</th>
              <th className="px-3 py-3 font-medium">Date</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
            {[...filteredChronological].reverse().map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3">
                  <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    {r.modelName}
                  </div>
                  <div className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    {r.modelVersion}
                  </div>
                </td>
                <td className="px-3 py-3 text-[#4B4A46] dark:text-[#B1B7C4]">
                  <div>{r.suiteName}</div>
                  <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    {formatTriggerLabel(r.trigger)}
                  </div>
                </td>
                <td className="px-3 py-3 font-mono font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                  {r.overallScore} / {r.maxScore}
                </td>
                <td className="px-3 py-3 font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                  {r.correctCount}/{r.totalQuestions}
                </td>
                <td className="px-3 py-3 font-mono tabular-nums text-[#4B4A46] dark:text-[#B1B7C4]">
                  {r.peakRamGb} GB
                </td>
                <td className="px-3 py-3 tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                  {formatEvalDate(r.evaluatedAt)}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectReport(r.id)}
                      className="rounded-md border border-[#DDD9CE] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]"
                    >
                      Inspect
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReport(r.id)}
                      aria-label={`Delete report for ${r.modelName}`}
                      className="rounded-md p-1 text-[#73716B] hover:text-red-600 dark:text-[#8E96A8] dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
