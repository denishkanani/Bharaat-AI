import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  FileCheck2,
  GitCompare,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type {
  CustomBenchmarkSuite,
  EvalAutoPolicy,
  EvalDomainId,
  EvalExecutionMode,
  EvalQuestion,
  EvalSuiteType,
  IntelligenceEvalReport,
  LocalModelEntry,
} from '../types/bharat';
import {
  ALL_EVAL_DOMAINS,
  EVAL_BANK_VERSION,
  EVAL_DOMAIN_META,
  EVAL_METHODOLOGY_NOTE,
  VERSIONED_QUESTION_BANK,
  selectQuestionsForSuite,
} from '../utils/evalEngine';
import {
  createCustomBenchmarkSuiteApi,
  deleteCustomBenchmarkSuiteApi,
  deleteIntelligenceEvalReport,
  fetchIntelligenceEvalState,
  runIntelligenceEvalApi,
  saveEvalAutoPolicy,
} from '../services/api';
import {
  EvalComparisonPanel,
  EvalHistoryChartsPanel,
  EvalReportDetails,
} from './EvalChartsAndCompare';

interface EvaluationEngineViewProps {
  installedModels: LocalModelEntry[];
  activeModelName?: string;
}

type EvalTab = 'run' | 'report' | 'compare' | 'history' | 'custom';

export function EvaluationEngineView({
  installedModels,
  activeModelName,
}: EvaluationEngineViewProps) {
  const [activeTab, setActiveTab] = useState<EvalTab>('run');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [bankVersion, setBankVersion] = useState<string>(EVAL_BANK_VERSION);
  const [methodologyNote, setMethodologyNote] = useState<string>(EVAL_METHODOLOGY_NOTE);
  const [questionBank, setQuestionBank] = useState<EvalQuestion[]>(VERSIONED_QUESTION_BANK);
  const [customSuites, setCustomSuites] = useState<CustomBenchmarkSuite[]>([]);
  const [reports, setReports] = useState<IntelligenceEvalReport[]>([]);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [transientReport, setTransientReport] = useState<IntelligenceEvalReport | null>(null);

  const [policy, setPolicy] = useState<EvalAutoPolicy>({
    autoEvalOnInstall: true,
    autoEvalOnTrain: true,
    autoEvalOnFineTune: true,
    defaultSuite: 'quick_5',
  });

  // Runner form state
  const [suiteType, setSuiteType] = useState<EvalSuiteType>('quick_5');
  const [customSuiteId, setCustomSuiteId] = useState<string>('');
  const [executionMode, setExecutionMode] = useState<EvalExecutionMode>('live_local_model');
  const [modelName, setModelName] = useState<string>(
    activeModelName || installedModels[0]?.name || 'qwen2.5:7b'
  );
  const [modelVersion, setModelVersion] = useState<string>('v1.0-local');
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, string>>({});

  // Custom Suite Creator state
  const [newSuiteName, setNewSuiteName] = useState('');
  const [newSuiteDesc, setNewSuiteDesc] = useState('');
  const [draftDomain, setDraftDomain] = useState<EvalDomainId>('mathematics');
  const [draftTitle, setDraftTitle] = useState('Compound Interest & Inflation Verification');
  const [draftPrompt, setDraftPrompt] = useState(
    'Compute the real effective annual growth rate if nominal growth is 12% and inflation is 5%, using the exact Fisher equation (1+r) = (1+i)/(1+pi).'
  );
  const [draftReference, setDraftReference] = useState(
    'By the exact Fisher equation: 1 + r = 1.12 / 1.05 = 1.06667, so the exact real return is 6.67%.'
  );
  const [draftKeywords, setDraftKeywords] = useState('Fisher, 6.67, real');
  const [draftNumber, setDraftNumber] = useState('6.67');
  const [draftQuestions, setDraftQuestions] = useState<
    Array<{
      domain: EvalDomainId;
      subtopic: string;
      title: string;
      prompt: string;
      referenceSolution: string;
      expectedKeywords: string[];
      expectedNumber?: number;
    }>
  >([
    {
      domain: 'mathematics',
      subtopic: 'Quantitative Finance',
      title: 'Exact Fisher Real Return Formula',
      prompt:
        'Compute the exact real annual return when nominal return is 12% and inflation is 5% using the Fisher equation.',
      referenceSolution: '1 + r = 1.12 / 1.05 = 1.06667 -> r = 6.67%.',
      expectedKeywords: ['Fisher', '1.12', '1.05'],
      expectedNumber: 6.67,
    },
  ]);

  const loadEvalState = useCallback(async () => {
    setLoading(true);
    try {
      const state = await fetchIntelligenceEvalState();
      setBankVersion(state.bankVersion);
      setMethodologyNote(state.methodologyNote);
      setPolicy(state.policy);
      setQuestionBank(state.questionBank);
      setCustomSuites(state.customSuites);
      setReports(state.reports);
      setCustomSuiteId((prev) => prev || state.customSuites[0]?.id || '');
      setSelectedReportId((prev) => prev || state.reports[0]?.id || null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load evaluation engine state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvalState();
  }, [loadEvalState]);

  const activeCustomSuite = useMemo(
    () => customSuites.find((s) => s.id === customSuiteId) ?? null,
    [customSuites, customSuiteId]
  );

  const activeQuestions = useMemo(
    () => selectQuestionsForSuite(suiteType, activeCustomSuite),
    [suiteType, activeCustomSuite]
  );

  const currentReport = useMemo(() => {
    if (transientReport && (!selectedReportId || selectedReportId === transientReport.id)) {
      return transientReport;
    }
    return reports.find((r) => r.id === selectedReportId) ?? reports[0] ?? transientReport ?? null;
  }, [reports, selectedReportId, transientReport]);

  const handleTogglePolicy = async (patch: Partial<EvalAutoPolicy>) => {
    try {
      const updated = await saveEvalAutoPolicy(patch);
      setPolicy(updated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update auto-evaluation policy.');
    }
  };

  const handleLoadCalibrationReference = () => {
    const filled: Record<string, string> = {};
    for (const q of activeQuestions) {
      filled[q.id] = q.referenceSolution;
    }
    setSubmittedAnswers(filled);
  };

  const handleRunEvaluation = async () => {
    setErrorMsg(null);
    setRunning(true);
    try {
      const report = await runIntelligenceEvalApi({
        modelName: modelName.trim() || 'qwen2.5:7b',
        modelVersion: modelVersion.trim() || 'latest',
        suiteType,
        customSuiteId: suiteType === 'custom' ? customSuiteId : undefined,
        trigger: 'manual',
        executionMode,
        submittedAnswers: executionMode === 'submitted_answers' ? submittedAnswers : undefined,
      });

      if (report.status === 'offline_not_run') {
        setTransientReport(report);
        setSelectedReportId(report.id);
      } else {
        setTransientReport(null);
        setReports((prev) => [report, ...prev]);
        setSelectedReportId(report.id);
      }
      setActiveTab('report');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Evaluation execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteReport = async (id: string) => {
    try {
      await deleteIntelligenceEvalReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
      if (selectedReportId === id) {
        setSelectedReportId(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete report.');
    }
  };

  const handleAddDraftQuestion = () => {
    if (!draftTitle.trim() || !draftPrompt.trim()) return;
    const parsedNum = draftNumber.trim() ? Number(draftNumber.trim()) : undefined;
    setDraftQuestions((prev) => [
      ...prev,
      {
        domain: draftDomain,
        subtopic: EVAL_DOMAIN_META[draftDomain].shortLabel,
        title: draftTitle.trim(),
        prompt: draftPrompt.trim(),
        referenceSolution: draftReference.trim(),
        expectedKeywords: draftKeywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        expectedNumber: typeof parsedNum === 'number' && Number.isFinite(parsedNum) ? parsedNum : undefined,
      },
    ]);
    setDraftTitle('');
    setDraftPrompt('');
    setDraftReference('');
    setDraftKeywords('');
    setDraftNumber('');
  };

  const handleSaveCustomSuite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!newSuiteName.trim() || draftQuestions.length === 0) {
      setErrorMsg('Provide a benchmark suite name and at least one question.');
      return;
    }
    try {
      const suite = await createCustomBenchmarkSuiteApi({
        name: newSuiteName.trim(),
        description: newSuiteDesc.trim(),
        questions: draftQuestions,
      });
      setCustomSuites((prev) => [suite, ...prev]);
      setCustomSuiteId(suite.id);
      setNewSuiteName('');
      setNewSuiteDesc('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save custom suite.');
    }
  };

  const handleDeleteCustomSuite = async (id: string) => {
    try {
      await deleteCustomBenchmarkSuiteApi(id);
      setCustomSuites((prev) => prev.filter((s) => s.id !== id));
      if (customSuiteId === id) setCustomSuiteId('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete custom suite.');
    }
  };

  const tabs: Array<{ id: EvalTab; label: string; icon: typeof Play }> = [
    { id: 'run', label: 'Run Evaluation', icon: Play },
    { id: 'report', label: 'Evaluation Report', icon: FileCheck2 },
    { id: 'compare', label: 'Model Comparison', icon: GitCompare },
    { id: 'history', label: 'Historical Charts', icon: BarChart3 },
    { id: 'custom', label: 'Custom Benchmarks', icon: BookOpen },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            AI Intelligence Evaluation Engine
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Five-domain 100-point benchmark (20 pts each) with isolated sandbox execution, transparent rubrics, error analysis, and automatic post-install / post-training triggers.
          </p>
        </div>

        <button
          type="button"
          onClick={loadEvalState}
          disabled={loading}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh State</span>
        </button>
      </div>

      {/* Explicit Methodological Scope Disclaimer (Non-Universal Intelligence) */}
      <div className="flex items-start gap-2.5 rounded-xl border border-[#DDD9CE] bg-[#F3F1EC] px-4 py-3 text-xs text-[#4B4A46] dark:border-[#252A36] dark:bg-[#141821] dark:text-[#B1B7C4]">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Versioned Bank ({bankVersion}):
          </strong>{' '}
          {methodologyNote}
        </p>
      </div>

      {/* Auto-Evaluation Lifecycle Policy Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between dark:border-[#232730] dark:bg-[#15181E]">
        <div className="text-xs">
          <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Automatic 5-Question Lifecycle Triggers
          </div>
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
            Automatically runs when a local open-weight model is installed, trained, or fine-tuned.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#2D2C29] dark:text-[#D5DAE3]">
            <input
              type="checkbox"
              checked={policy.autoEvalOnInstall}
              onChange={(e) => handleTogglePolicy({ autoEvalOnInstall: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-[#2D4FE0]"
            />
            <span>On Install</span>
          </label>
          <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#2D2C29] dark:text-[#D5DAE3]">
            <input
              type="checkbox"
              checked={policy.autoEvalOnTrain}
              onChange={(e) => handleTogglePolicy({ autoEvalOnTrain: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-[#2D4FE0]"
            />
            <span>On Train</span>
          </label>
          <label className="inline-flex items-center gap-1.5 whitespace-nowrap text-[#2D2C29] dark:text-[#D5DAE3]">
            <input
              type="checkbox"
              checked={policy.autoEvalOnFineTune}
              onChange={(e) => handleTogglePolicy({ autoEvalOnFineTune: e.target.checked })}
              className="h-3.5 w-3.5 rounded accent-[#2D4FE0]"
            />
            <span>On Fine-Tune</span>
          </label>

          <select
            aria-label="Default automatic evaluation suite"
            value={policy.defaultSuite}
            onChange={(e) =>
              handleTogglePolicy({
                defaultSuite: e.target.value === 'extended_15' ? 'extended_15' : 'quick_5',
              })
            }
            className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
          >
            <option value="quick_5">Default: Quick 5-Question</option>
            <option value="extended_15">Default: Extended 15-Question</option>
          </select>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Sub-Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Evaluation Engine sections"
        className="flex flex-wrap items-center gap-1 border-b border-[#E6E3DA] pb-2 dark:border-[#232730]"
      >
        {tabs.map((t) => {
          const Icon = t.icon;
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#2D4FE0] text-white dark:bg-[#5B7CFA] dark:text-[#0B0D12]'
                  : 'text-[#575652] hover:bg-black/[0.04] hover:text-[#141413] dark:text-[#9AA1AE] dark:hover:bg-white/[0.05] dark:hover:text-[#F4F5F7]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
              {t.id === 'history' && reports.length > 0 && (
                <span className="font-mono text-[11px] opacity-80">({reports.length})</span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: RUN EVALUATION */}
      {activeTab === 'run' && (
        <div className="space-y-6">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Configuration Panel */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-5 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Evaluation Configuration
              </h2>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Model Name</span>
                  <input
                    type="text"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    placeholder="qwen2.5:7b"
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Model Version</span>
                  <input
                    type="text"
                    value={modelVersion}
                    onChange={(e) => setModelVersion(e.target.value)}
                    placeholder="v1.0-local"
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
                  />
                </label>
              </div>

              {installedModels.length > 0 && (
                <div className="space-y-1 text-xs">
                  <span className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    Detected Local Models:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {installedModels.map((m) => (
                      <button
                        key={`${m.provider}-${m.name}`}
                        type="button"
                        onClick={() => setModelName(m.name)}
                        className="rounded-md border border-[#DDD9CE] px-2 py-1 font-mono text-[11px] hover:border-[#2D4FE0] dark:border-[#272D3A]"
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Suite Selection */}
              <div className="space-y-1.5 text-xs">
                <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Benchmark Suite</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'quick_5', title: 'Quick 5', sub: '5 domains · 100 pts' },
                      { id: 'extended_15', title: 'Extended 15', sub: '3/domain · 100 pts' },
                      { id: 'custom', title: 'Custom', sub: `${customSuites.length} saved` },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSuiteType(opt.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        suiteType === opt.id
                          ? 'border-[#2D4FE0] bg-[#EEF2FF] text-[#141413] dark:border-[#5B7CFA] dark:bg-[#192038] dark:text-[#F4F5F7]'
                          : 'border-[#E6E3DA] bg-[#FAF9F6] text-[#4B4A46] dark:border-[#252A36] dark:bg-[#0F1218] dark:text-[#B1B7C4]'
                      }`}
                    >
                      <div className="font-semibold">{opt.title}</div>
                      <div className="text-[11px] opacity-80">{opt.sub}</div>
                    </button>
                  ))}
                </div>

                {suiteType === 'custom' && (
                  <select
                    aria-label="Select custom benchmark suite"
                    value={customSuiteId}
                    onChange={(e) => setCustomSuiteId(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
                  >
                    {customSuites.length === 0 ? (
                      <option value="">No custom suites yet — create one in Custom Benchmarks</option>
                    ) : (
                      customSuites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.questions.length} questions)
                        </option>
                      ))
                    )}
                  </select>
                )}
              </div>

              {/* Execution Mode Toggle */}
              <div className="space-y-1.5 text-xs">
                <span className="font-medium text-[#4B4A46] dark:text-[#B1B7C4]">Execution Mode</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setExecutionMode('live_local_model')}
                    className={`rounded-lg border px-3 py-2 text-left ${
                      executionMode === 'live_local_model'
                        ? 'border-[#2D4FE0] bg-[#EEF2FF] text-[#141413] dark:border-[#5B7CFA] dark:bg-[#192038] dark:text-[#F4F5F7]'
                        : 'border-[#E6E3DA] bg-[#FAF9F6] text-[#4B4A46] dark:border-[#252A36] dark:bg-[#0F1218] dark:text-[#B1B7C4]'
                    }`}
                  >
                    <div className="font-semibold">Live Local Model</div>
                    <div className="text-[11px] opacity-80">Ollama / vLLM + Sandbox</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExecutionMode('submitted_answers')}
                    className={`rounded-lg border px-3 py-2 text-left ${
                      executionMode === 'submitted_answers'
                        ? 'border-[#2D4FE0] bg-[#EEF2FF] text-[#141413] dark:border-[#5B7CFA] dark:bg-[#192038] dark:text-[#F4F5F7]'
                        : 'border-[#E6E3DA] bg-[#FAF9F6] text-[#4B4A46] dark:border-[#252A36] dark:bg-[#0F1218] dark:text-[#B1B7C4]'
                    }`}
                  >
                    <div className="font-semibold">Grade Submitted Answers</div>
                    <div className="text-[11px] opacity-80">Real Sandbox &amp; Rubric Audit</div>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={running || (suiteType === 'custom' && !activeCustomSuite)}
                onClick={handleRunEvaluation}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#2D4FE0] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
              >
                {running ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Running Sandbox &amp; Grading...</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>
                      {executionMode === 'live_local_model'
                        ? 'Run Live Evaluation'
                        : 'Execute Sandbox & Grade Answers'}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Active Question Bank Preview / Answer Workbench */}
            <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-7 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Active Question Set ({activeQuestions.length} Questions · 100 pts)
                  </h2>
                  <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    {executionMode === 'submitted_answers'
                      ? 'Paste candidate model outputs below or load calibration reference solutions to verify the real isolated Python/JS sandbox & rubric.'
                      : 'Submitted automatically to your local Ollama or vLLM server with private chain-of-thought redacted.'}
                  </p>
                </div>

                {executionMode === 'submitted_answers' && (
                  <button
                    type="button"
                    onClick={handleLoadCalibrationReference}
                    className="rounded-lg border border-[#DDD9CE] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7] whitespace-nowrap"
                  >
                    Load Calibration Reference
                  </button>
                )}
              </div>

              <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
                {activeQuestions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 dark:border-[#252A36] dark:bg-[#0F1218]"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#141413] dark:text-[#F4F5F7]">
                        {String(idx + 1).padStart(2, '0')}. {EVAL_DOMAIN_META[q.domain].label}: {q.title}
                      </span>
                      <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8] shrink-0">
                        {q.maxPoints} pts {q.sandbox ? `· ${q.sandbox.language} sandbox` : ''}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#4B4A46] dark:text-[#B1B7C4]">
                      {q.prompt}
                    </p>

                    {executionMode === 'submitted_answers' && (
                      <textarea
                        rows={4}
                        aria-label={`Submitted answer for ${q.title}`}
                        value={submittedAnswers[q.id] ?? ''}
                        onChange={(e) =>
                          setSubmittedAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        placeholder={`Paste model response for ${q.title}...`}
                        className="mt-2.5 w-full rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] p-2.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: EVALUATION REPORT */}
      {activeTab === 'report' && <EvalReportDetails report={currentReport} />}

      {/* TAB 3: MODEL COMPARISON */}
      {activeTab === 'compare' && <EvalComparisonPanel reports={reports} />}

      {/* TAB 4: HISTORICAL CHARTS */}
      {activeTab === 'history' && (
        <EvalHistoryChartsPanel
          reports={reports}
          onSelectReport={(id) => {
            setTransientReport(null);
            setSelectedReportId(id);
            setActiveTab('report');
          }}
          onDeleteReport={handleDeleteReport}
        />
      )}

      {/* TAB 5: CUSTOM BENCHMARKS & VERSIONED BANK */}
      {activeTab === 'custom' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Custom Suite Builder */}
          <form
            onSubmit={handleSaveCustomSuite}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-6 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Create Custom Benchmark Suite
            </h2>

            <div className="space-y-3 text-xs">
              <input
                type="text"
                value={newSuiteName}
                onChange={(e) => setNewSuiteName(e.target.value)}
                placeholder="Suite name (e.g., Indic Coding & Math Audit)"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
              />
              <input
                type="text"
                value={newSuiteDesc}
                onChange={(e) => setNewSuiteDesc(e.target.value)}
                placeholder="Short benchmark scope description"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-[#141413] dark:border-[#272D3A] dark:bg-[#0F1218] dark:text-[#F4F5F7]"
              />
            </div>

            <div className="space-y-2.5 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 text-xs dark:border-[#252A36] dark:bg-[#0F1218]">
              <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                Add Question to Suite ({draftQuestions.length} queued)
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={draftDomain}
                  onChange={(e) => setDraftDomain(e.target.value as EvalDomainId)}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 dark:border-[#272D3A] dark:bg-[#15181E]"
                >
                  {ALL_EVAL_DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {EVAL_DOMAIN_META[d].label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Question title"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>
              <textarea
                rows={2}
                value={draftPrompt}
                onChange={(e) => setDraftPrompt(e.target.value)}
                placeholder="Question prompt"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] p-2 dark:border-[#272D3A] dark:bg-[#15181E]"
              />
              <textarea
                rows={2}
                value={draftReference}
                onChange={(e) => setDraftReference(e.target.value)}
                placeholder="Reference solution"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] p-2 dark:border-[#272D3A] dark:bg-[#15181E]"
              />
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={draftKeywords}
                  onChange={(e) => setDraftKeywords(e.target.value)}
                  placeholder="Required rubric keywords (comma separated)"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 dark:border-[#272D3A] dark:bg-[#15181E]"
                />
                <input
                  type="text"
                  value={draftNumber}
                  onChange={(e) => setDraftNumber(e.target.value)}
                  placeholder="Expected numeric answer (optional)"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>
              <button
                type="button"
                onClick={handleAddDraftQuestion}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Question to Draft</span>
              </button>
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
            >
              Save Custom Benchmark Suite
            </button>
          </form>

          {/* Saved Custom Suites & Versioned 15-Question Bank */}
          <div className="space-y-5 lg:col-span-6">
            <section className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Saved Custom Suites ({customSuites.length})
              </h2>
              {customSuites.length === 0 ? (
                <p className="mt-2 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                  No custom suites saved yet. Create one on the left to evaluate domain-specific tasks.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[#EFECE5] dark:divide-[#20242E]">
                  {customSuites.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                      <div className="min-w-0">
                        <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">{s.name}</div>
                        <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                          {s.questions.length} question{s.questions.length === 1 ? '' : 's'} · {s.description || 'Custom rubric'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSuiteType('custom');
                            setCustomSuiteId(s.id);
                            setActiveTab('run');
                          }}
                          className="rounded-md border border-[#DDD9CE] px-2.5 py-1 text-[11px] font-medium hover:border-[#2D4FE0] dark:border-[#272D3A]"
                        >
                          Use Suite
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomSuite(s.id)}
                          aria-label={`Delete ${s.name}`}
                          className="p-1 text-[#73716B] hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Versioned Core Question Bank ({questionBank.length} Questions · {bankVersion})
              </h2>
              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                {questionBank.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-[#EFECE5] bg-[#FAF9F6] px-3 py-2 text-xs dark:border-[#252A36] dark:bg-[#0F1218]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">{q.title}</span>
                      <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                        {EVAL_DOMAIN_META[q.domain].shortLabel} · {q.difficulty}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
