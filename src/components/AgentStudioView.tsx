import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Brain,
  CalendarClock,
  FileCode2,
  FolderOpen,
  Loader2,
  LogIn,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  Workflow,
} from 'lucide-react';
import type {
  AgentExecutionMode,
  AgentMemoryKind,
  AgentRoleId,
  AgentRunRecord,
  AgentScheduleCadence,
  AgentSystemState,
} from '../types/bharat';
import { useAuth } from '../contexts/AuthContext';
import {
  AGENT_MISSION_PRESETS,
  AGENT_ROLE_CATALOG,
  AGENT_TOOL_REGISTRY,
  DEFAULT_TELEMETRY_CSV,
} from '../utils/agentCore';
import {
  cancelAgentRunApi,
  createAgentMemoryApi,
  createAgentScheduleApi,
  decideAgentApprovalApi,
  deleteAgentFileApi,
  deleteAgentMemoryApi,
  deleteAgentScheduleApi,
  fetchAgentSystemStateApi,
  readAgentFileApi,
  recoverAgentStepApi,
  startAgentRunApi,
  toggleAgentScheduleApi,
  triggerAgentScheduleApi,
  writeAgentFileApi,
} from '../services/api';
import { AgentRunInspector } from './AgentRunInspector';

interface AgentStudioViewProps {
  activeModelName?: string;
  onContinueInChat?: (prompt: string) => void;
}

type AgentTab = 'orchestrator' | 'workspace' | 'scheduler' | 'monitoring' | 'roster';

function formatShortTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

export function AgentStudioView({
  activeModelName,
  onContinueInChat,
}: AgentStudioViewProps) {
  const { user, signInWithGoogle, signOutUser, getIdToken } = useAuth();
  const [activeTab, setActiveTab] = useState<AgentTab>('orchestrator');
  const [state, setState] = useState<AgentSystemState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Orchestrator launcher state
  const [mode, setMode] = useState<AgentExecutionMode>('multi');
  const [goal, setGoal] = useState(AGENT_MISSION_PRESETS[0].goal);
  const [datasetText, setDatasetText] = useState(DEFAULT_TELEMETRY_CSV);
  const [codeSnippet, setCodeSnippet] = useState(AGENT_MISSION_PRESETS[0].sampleCode ?? '');
  const [codeLanguage, setCodeLanguage] = useState<'python' | 'javascript' | 'sql'>('python');
  const [targetFileToDelete, setTargetFileToDelete] = useState('');
  const [gateExternalActions, setGateExternalActions] = useState(true);
  const [gateFileWrites, setGateFileWrites] = useState(true);
  const [gateDestructiveActions, setGateDestructiveActions] = useState(true);
  const [simulateTransientFailure, setSimulateTransientFailure] = useState(false);
  const [showInputsPanel, setShowInputsPanel] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  // Workspace File Explorer state
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    content: string;
    sizeBytes: number;
  } | null>(null);
  const [newFileName, setNewFileName] = useState('');
  const [newFileContent, setNewFileContent] = useState('');

  // Agent Memory state
  const [memoryFilter, setMemoryFilter] = useState('');
  const [memKey, setMemKey] = useState('');
  const [memKind, setMemKind] = useState<AgentMemoryKind>('semantic');
  const [memScope, setMemScope] = useState('operations');
  const [memRole, setMemRole] = useState<AgentRoleId>('orchestrator');
  const [memContent, setMemContent] = useState('');
  const [memTags, setMemTags] = useState('policy, ops');

  // Scheduler state
  const [schedName, setSchedName] = useState('');
  const [schedGoal, setSchedGoal] = useState('');
  const [schedMode, setSchedMode] = useState<AgentExecutionMode>('single');
  const [schedCadence, setSchedCadence] = useState<AgentScheduleCadence>('every_15m');
  const [schedRequireApproval, setSchedRequireApproval] = useState(true);

  const loadState = useCallback(async () => {
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const data = await fetchAgentSystemStateApi(token);
      setState(data);
      setSelectedRunId((prev) => prev ?? data.runs[0]?.id ?? null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load agent system.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken]);

  useEffect(() => {
    void loadState();
  }, [loadState, user?.uid]);

  const activeRun: AgentRunRecord | null = useMemo(() => {
    if (!state || state.runs.length === 0) return null;
    return state.runs.find((r) => r.id === selectedRunId) ?? state.runs[0];
  }, [state, selectedRunId]);

  const applyPreset = (presetId: string) => {
    const p = AGENT_MISSION_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setMode(p.mode);
    setGoal(p.goal);
    setDatasetText(p.sampleDatasetCsv ?? '');
    setCodeSnippet(p.sampleCode ?? '');
    setTargetFileToDelete(p.includeDeleteStep ? 'temp_scratch.txt' : '');
    setSimulateTransientFailure(Boolean(p.simulateFailure));
    setNoticeMsg(`Loaded mission preset: ${p.label}`);
  };

  const handleLaunchRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const token = await getIdToken();
      const run = await startAgentRunApi(
        {
          goal: goal.trim(),
          mode,
          approvalPolicy: {
            gateExternalActions,
            gateFileWrites,
            gateDestructiveActions,
          },
          datasetText: datasetText.trim() || undefined,
          codeSnippet: codeSnippet.trim() || undefined,
          codeLanguage,
          targetFileToDelete: targetFileToDelete.trim() || undefined,
          simulateTransientFailure,
          modelName: activeModelName || undefined,
        },
        token
      );
      setSelectedRunId(run.id);
      setNoticeMsg(
        run.status === 'awaiting_approval'
          ? `Run ${run.id} paused at approval gate for human review.`
          : `Run ${run.id} finished with status: ${run.status.replace(/_/g, ' ')}.`
      );
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to launch agent run.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecideApproval = async (
    runId: string,
    stepId: string,
    decision: 'approved' | 'rejected',
    note?: string
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const updated = await decideAgentApprovalApi(runId, { stepId, decision, note }, token);
      setSelectedRunId(updated.id);
      setNoticeMsg(
        updated.status === 'awaiting_approval'
          ? `Step ${decision}. Next gated step is awaiting approval.`
          : `Step ${decision}. Run status: ${updated.status.replace(/_/g, ' ')}.`
      );
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Approval update failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecoverStep = async (
    runId: string,
    stepId: string,
    action: 'retry' | 'skip'
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const updated = await recoverAgentStepApi(runId, { stepId, action }, token);
      setSelectedRunId(updated.id);
      setNoticeMsg(`Recovery (${action}) applied to ${runId}.`);
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recovery failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelRun = async (runId: string) => {
    setBusy(true);
    try {
      const token = await getIdToken();
      await cancelAgentRunApi(runId, token);
      setNoticeMsg(`Cancelled run ${runId}.`);
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancel failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunRecoveryDrill = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const run = await startAgentRunApi(
        {
          goal: 'Run resilient multi-agent research and telemetry audit with automatic retry recovery drill.',
          mode: 'multi',
          approvalPolicy: {
            gateExternalActions: false,
            gateFileWrites: false,
            gateDestructiveActions: true,
          },
          datasetText: DEFAULT_TELEMETRY_CSV,
          simulateTransientFailure: true,
        },
        token
      );
      setSelectedRunId(run.id);
      setActiveTab('orchestrator');
      setNoticeMsg(
        `Recovery drill ${run.id} completed (${run.recoveryCount} automated ${
          run.recoveryCount === 1 ? 'recovery' : 'recoveries'
        } logged).`
      );
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Recovery drill failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleInspectFile = async (name: string) => {
    setErrorMsg(null);
    try {
      const file = await readAgentFileApi(name);
      setSelectedFile(file);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not open workspace file.');
    }
  };

  const handleCreateFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFileName.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await writeAgentFileApi(newFileName.trim(), newFileContent);
      setNoticeMsg(`Saved workspace file "${newFileName.trim()}".`);
      setNewFileName('');
      setNewFileContent('');
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not write workspace file.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteFile = async (name: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteAgentFileApi(name);
      if (selectedFile?.name === name) setSelectedFile(null);
      setNoticeMsg(`Deleted workspace file "${name}".`);
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete workspace file.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memKey.trim() || !memContent.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      await createAgentMemoryApi(
        {
          kind: memKind,
          scope: memScope,
          agentRole: memRole,
          key: memKey.trim(),
          content: memContent.trim(),
          tags: memTags
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        },
        token
      );
      setMemKey('');
      setMemContent('');
      setNoticeMsg('Saved agent memory entry.');
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save memory.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMemory = async (id: string) => {
    setBusy(true);
    try {
      const token = await getIdToken();
      await deleteAgentMemoryApi(id, token);
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedName.trim() || !schedGoal.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      await createAgentScheduleApi(
        {
          name: schedName.trim(),
          goal: schedGoal.trim(),
          mode: schedMode,
          cadence: schedCadence,
          requireApproval: schedRequireApproval,
        },
        token
      );
      setSchedName('');
      setSchedGoal('');
      setNoticeMsg('Created recurring agent schedule.');
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create schedule.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSchedule = async (id: string, enabled: boolean) => {
    setBusy(true);
    try {
      const token = await getIdToken();
      await toggleAgentScheduleApi(id, enabled, token);
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const handleTriggerScheduleNow = async (id: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const token = await getIdToken();
      const { run } = await triggerAgentScheduleApi(id, token);
      setSelectedRunId(run.id);
      setActiveTab('orchestrator');
      setNoticeMsg(`Triggered scheduled run ${run.id} (${run.status.replace(/_/g, ' ')}).`);
      await loadState();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to trigger scheduled task.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    setBusy(true);
    try {
      const token = await getIdToken();
      await deleteAgentScheduleApi(id, token);
      await loadState();
    } finally {
      setBusy(false);
    }
  };

  const filteredMemories = useMemo(() => {
    const all = state?.memories ?? [];
    const q = memoryFilter.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (m) =>
        m.key.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.kind.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [state?.memories, memoryFilter]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Header Row */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            AI Agent System
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Single-agent and multi-agent orchestration with tool calling, approval gates, isolated code &amp; file sandboxes, scheduling, memory, and automated failure recovery.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadState()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>

          {user ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]">
              <span className="max-w-[160px] truncate font-medium text-[#141413] dark:text-[#F4F5F7]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1 text-[#5F5D57] hover:text-red-600 dark:text-[#98A0B0]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {noticeMsg && (
        <div
          role="status"
          className="rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-3.5 py-2.5 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#CBD2E1]"
        >
          {noticeMsg}
        </div>
      )}

      {/* Compact 4-Column KPI Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Tracked Runs</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {loading ? '…' : state?.metrics.totalRuns ?? 0}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Pending Approvals</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-700 dark:text-amber-400">
            {loading ? '…' : state?.metrics.awaitingApprovalRuns ?? 0}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Scheduled Tasks</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {loading ? '…' : state?.schedules.length ?? 0}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Memory &amp; Files</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {loading ? '…' : `${state?.memories.length ?? 0} / ${state?.files.length ?? 0}`}
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div
        role="tablist"
        aria-label="AI Agent System sections"
        className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]"
      >
        {(
          [
            { id: 'orchestrator' as const, label: 'Orchestrator & Approvals', icon: Workflow },
            {
              id: 'workspace' as const,
              label: `Workspace & Memory (${state?.files.length ?? 0})`,
              icon: FolderOpen,
            },
            {
              id: 'scheduler' as const,
              label: `Scheduler (${state?.schedules.length ?? 0})`,
              icon: CalendarClock,
            },
            { id: 'monitoring' as const, label: 'Monitoring & Recovery', icon: Activity },
            { id: 'roster' as const, label: 'Agents & Tools', icon: Users },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                  : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORCHESTRATOR & APPROVAL GATES */}
      {activeTab === 'orchestrator' && (
        <div className="space-y-5">
          <form
            onSubmit={handleLaunchRun}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Mission Planner &amp; Execution Engine
                </h2>
                <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                  {state?.searchProviderLabel || 'Locally controlled tools and self-hosted open-weight orchestration.'}
                </p>
              </div>

              {/* Single-Agent vs Multi-Agent Segmented Switch */}
              <div
                role="group"
                aria-label="Execution mode"
                className="flex items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#0D0F12]"
              >
                <button
                  type="button"
                  onClick={() => setMode('single')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    mode === 'single'
                      ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                      : 'text-[#5F5D57] dark:text-[#98A0B0]'
                  }`}
                >
                  Single-Agent
                </button>
                <button
                  type="button"
                  onClick={() => setMode('multi')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                    mode === 'multi'
                      ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                      : 'text-[#5F5D57] dark:text-[#98A0B0]'
                  }`}
                >
                  Multi-Agent Collaboration
                </button>
              </div>
            </div>

            {/* Mission Presets */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#6B6962] dark:text-[#8E96A8]">Presets:</span>
              {AGENT_MISSION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-2.5 py-1 text-[#3A3936] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#CBD2E1]"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Mission Goal Input */}
            <div>
              <label
                htmlFor="agent-goal-input"
                className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
              >
                Mission Goal
              </label>
              <textarea
                id="agent-goal-input"
                rows={2}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Describe a multi-step objective involving research, data analysis, code execution, file operations, or report generation..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 text-xs leading-relaxed text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>

            {/* Approval Gate Policy & Recovery Drill Controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] px-3.5 py-2.5 text-xs dark:border-[#232730] dark:bg-[#0D0F12]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
                  Approval Gates:
                </span>
                <label className="inline-flex items-center gap-1.5 text-[#3A3936] dark:text-[#CBD2E1]">
                  <input
                    type="checkbox"
                    checked={gateExternalActions}
                    onChange={(e) => setGateExternalActions(e.target.checked)}
                  />
                  <span>External Web Research</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#3A3936] dark:text-[#CBD2E1]">
                  <input
                    type="checkbox"
                    checked={gateFileWrites}
                    onChange={(e) => setGateFileWrites(e.target.checked)}
                  />
                  <span>File Writes</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#3A3936] dark:text-[#CBD2E1]">
                  <input
                    type="checkbox"
                    checked={gateDestructiveActions}
                    onChange={(e) => setGateDestructiveActions(e.target.checked)}
                  />
                  <span>Destructive Deletes</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#3A3936] dark:text-[#CBD2E1]">
                  <input
                    type="checkbox"
                    checked={simulateTransientFailure}
                    onChange={(e) => setSimulateTransientFailure(e.target.checked)}
                  />
                  <span>Simulate Tool Failure (Recovery Test)</span>
                </label>
              </div>

              <button
                type="button"
                onClick={() => setShowInputsPanel((v) => !v)}
                className="text-xs font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF] whitespace-nowrap"
              >
                {showInputsPanel ? 'Hide Data & Code Inputs' : 'Attach Dataset / Code'}
              </button>
            </div>

            {showInputsPanel && (
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="agent-csv-input"
                    className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
                  >
                    Structured Dataset (CSV or JSON)
                  </label>
                  <textarea
                    id="agent-csv-input"
                    rows={5}
                    value={datasetText}
                    onChange={(e) => setDatasetText(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 font-mono text-[11px] dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="agent-code-input"
                      className="text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
                    >
                      Sandbox Verification Code
                    </label>
                    <select
                      aria-label="Sandbox code language"
                      value={codeLanguage}
                      onChange={(e) =>
                        setCodeLanguage(e.target.value as 'python' | 'javascript' | 'sql')
                      }
                      className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-0.5 text-[11px] dark:border-[#272D3A] dark:bg-[#0D0F12]"
                    >
                      <option value="python">Python</option>
                      <option value="javascript">JavaScript</option>
                      <option value="sql">SQL</option>
                    </select>
                  </div>
                  <textarea
                    id="agent-code-input"
                    rows={3}
                    value={codeSnippet}
                    onChange={(e) => setCodeSnippet(e.target.value)}
                    className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 font-mono text-[11px] dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                  <div>
                    <label
                      htmlFor="agent-del-input"
                      className="mb-1 block text-[11px] text-[#6B6962] dark:text-[#8E96A8]"
                    >
                      Optional File to Delete (Triggers Destructive Gate)
                    </label>
                    <input
                      id="agent-del-input"
                      type="text"
                      value={targetFileToDelete}
                      onChange={(e) => setTargetFileToDelete(e.target.value)}
                      placeholder="e.g., temp_scratch.txt"
                      className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !goal.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                <span>{busy ? 'Executing Plan...' : 'Launch Agent Run'}</span>
              </button>
            </div>
          </form>

          {/* Active Run Inspector + Recent Runs Selector */}
          {activeRun ? (
            <div className="grid gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-9">
                <AgentRunInspector
                  run={activeRun}
                  busy={busy}
                  onDecideApproval={(runId, stepId, decision, note) =>
                    void handleDecideApproval(runId, stepId, decision, note)
                  }
                  onRecoverStep={(runId, stepId, action) =>
                    void handleRecoverStep(runId, stepId, action)
                  }
                  onCancelRun={(runId) => void handleCancelRun(runId)}
                  onSendReportToChat={
                    onContinueInChat
                      ? (report, g) =>
                          onContinueInChat(
                            `Review this Bharat AI agent execution report for "${g}" and recommend next actions:\n\n${report.slice(
                              0,
                              2400
                            )}`
                          )
                      : undefined
                  }
                />
              </div>

              <div className="space-y-2 lg:col-span-3">
                <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-3.5 dark:border-[#232730] dark:bg-[#15181E]">
                  <div className="mb-2 text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Run History ({state?.runs.length ?? 0})
                  </div>
                  <div className="space-y-1.5">
                    {(state?.runs ?? []).map((r) => {
                      const selected = r.id === activeRun.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRunId(r.id)}
                          className={`w-full rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                            selected
                              ? 'border-[#2D4FE0] bg-[#2D4FE0]/[0.05] dark:border-[#5B7CFA] dark:bg-[#5B7CFA]/10'
                              : 'border-[#E6E3DA] bg-[#FAF9F6] hover:border-[#2D4FE0]/50 dark:border-[#232730] dark:bg-[#0D0F12]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                            <span>{r.id}</span>
                            <span>{r.mode}</span>
                          </div>
                          <div className="mt-0.5 line-clamp-2 font-medium text-[#141413] dark:text-[#F4F5F7]">
                            {r.goal}
                          </div>
                          <div className="mt-1 font-mono text-[10px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                            {r.status.replace(/_/g, ' ')} · {r.totalDurationMs}ms
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center dark:border-[#232730] dark:bg-[#15181E]">
              <p className="text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
                No agent runs executed yet
              </p>
              <p className="mt-1 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                Choose a mission preset above and click Launch Agent Run to test tool calling, approval gates, and multi-agent handoffs.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ISOLATED WORKSPACE FILES & AGENT MEMORY */}
      {activeTab === 'workspace' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Jailed Workspace Files */}
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Isolated Agent Workspace Files ({state?.files.length ?? 0})
                </h2>
                <span className="font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                  Sandboxed · Path-Confined
                </span>
              </div>

              <div className="divide-y divide-[#E6E3DA] text-xs dark:divide-[#232730]">
                {(state?.files ?? []).map((f) => (
                  <div key={f.name} className="flex items-center justify-between gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={() => void handleInspectFile(f.name)}
                      className="min-w-0 flex-1 text-left hover:text-[#2D4FE0] dark:hover:text-[#7B97FF]"
                    >
                      <div className="flex items-center gap-1.5 font-mono font-medium">
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{f.name}</span>
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                        {f.sizeBytes} bytes · {f.format.toUpperCase()} · {formatShortTime(f.updatedAt)}
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete workspace file ${f.name}`}
                      onClick={() => void handleDeleteFile(f.name)}
                      className="rounded p-1.5 text-[#6B6962] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              {selectedFile && (
                <div className="mt-4 space-y-1.5 border-t border-[#E6E3DA] pt-3 dark:border-[#232730]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                      {selectedFile.name}
                    </span>
                    <span className="font-mono text-[10px] tabular-nums text-[#6B6962]">
                      {selectedFile.sizeBytes} bytes
                    </span>
                  </div>
                  <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 font-mono text-[11px] dark:border-[#232730] dark:bg-[#0D0F12]">
                    {selectedFile.content}
                  </pre>
                </div>
              )}
            </div>

            <form
              onSubmit={handleCreateFile}
              className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
            >
              <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Create Workspace File
              </h3>
              <input
                type="text"
                aria-label="New workspace filename"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="e.g., quarterly_metrics.csv or notes.md"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
              />
              <textarea
                rows={4}
                aria-label="New workspace file content"
                value={newFileContent}
                onChange={(e) => setNewFileContent(e.target.value)}
                placeholder="Paste CSV, JSON, Markdown, or text content..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
              />
              <button
                type="submit"
                disabled={busy || !newFileName.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2B2B28] disabled:opacity-50 dark:bg-[#F4F5F7] dark:text-[#0D0F12]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Save Workspace File</span>
              </button>
            </form>
          </div>

          {/* Persistent Agent Memory */}
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Brain className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                  <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Agent Memory Store ({filteredMemories.length})
                  </h2>
                </div>
                <input
                  type="search"
                  aria-label="Filter agent memory"
                  value={memoryFilter}
                  onChange={(e) => setMemoryFilter(e.target.value)}
                  placeholder="Search memories..."
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>

              <div className="max-h-72 divide-y divide-[#E6E3DA] overflow-y-auto text-xs dark:divide-[#232730]">
                {filteredMemories.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                          {m.key}
                        </span>
                        <span className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                          · {m.kind} · {m.scope}
                        </span>
                      </div>
                      <p className="mt-1 text-[#3A3936] dark:text-[#CBD2E1]">{m.content}</p>
                      {m.tags.length > 0 && (
                        <div className="mt-1 font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                          {m.tags.join(' · ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete memory ${m.key}`}
                      onClick={() => void handleDeleteMemory(m.id)}
                      className="rounded p-1 text-[#6B6962] hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleAddMemory}
              className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
            >
              <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Store New Agent Memory
              </h3>
              <div className="grid gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  aria-label="Memory key"
                  value={memKey}
                  onChange={(e) => setMemKey(e.target.value)}
                  placeholder="Key (e.g., deploy_rule)"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
                <select
                  aria-label="Memory kind"
                  value={memKind}
                  onChange={(e) => setMemKind(e.target.value as AgentMemoryKind)}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="semantic">Semantic (Fact)</option>
                  <option value="procedural">Procedural (Rule)</option>
                  <option value="episodic">Episodic (Run Event)</option>
                </select>
                <select
                  aria-label="Memory agent role"
                  value={memRole}
                  onChange={(e) => setMemRole(e.target.value as AgentRoleId)}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  {AGENT_ROLE_CATALOG.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                aria-label="Memory content"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Write a persistent fact, constraint, or lesson agents should recall in future tasks..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
              />
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label="Memory scope"
                  value={memScope}
                  onChange={(e) => setMemScope(e.target.value)}
                  placeholder="Scope (e.g., operations)"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
                <input
                  type="text"
                  aria-label="Memory tags"
                  value={memTags}
                  onChange={(e) => setMemTags(e.target.value)}
                  placeholder="Tags (comma-separated)"
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !memKey.trim() || !memContent.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Memory</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 3: TASK SCHEDULING */}
      {activeTab === 'scheduler' && (
        <div className="space-y-5">
          <form
            onSubmit={handleCreateSchedule}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Create Recurring Agent Schedule
            </h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="sched-name" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Schedule Name
                </label>
                <input
                  id="sched-name"
                  type="text"
                  value={schedName}
                  onChange={(e) => setSchedName(e.target.value)}
                  placeholder="e.g., Nightly GPU Error Rate Audit"
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="sched-mode" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Execution Mode
                </label>
                <select
                  id="sched-mode"
                  value={schedMode}
                  onChange={(e) => setSchedMode(e.target.value as AgentExecutionMode)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="single">Single-Agent</option>
                  <option value="multi">Multi-Agent Collaboration</option>
                </select>
              </div>
              <div>
                <label htmlFor="sched-cadence" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Cadence
                </label>
                <select
                  id="sched-cadence"
                  value={schedCadence}
                  onChange={(e) => setSchedCadence(e.target.value as AgentScheduleCadence)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="every_5m">Every 5 minutes</option>
                  <option value="every_15m">Every 15 minutes</option>
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="sched-goal" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                Scheduled Mission Goal
              </label>
              <input
                id="sched-goal"
                type="text"
                value={schedGoal}
                onChange={(e) => setSchedGoal(e.target.value)}
                placeholder="Analyze cluster telemetry CSV and generate an anomaly report..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[#3A3936] dark:text-[#CBD2E1]">
                <input
                  type="checkbox"
                  checked={schedRequireApproval}
                  onChange={(e) => setSchedRequireApproval(e.target.checked)}
                />
                <span>Pause at approval gate before external search or file writes</span>
              </label>

              <button
                type="submit"
                disabled={busy || !schedName.trim() || !schedGoal.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Schedule</span>
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <table className="w-full min-w-[700px] text-left text-xs">
              <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[11px] text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Schedule &amp; Goal</th>
                  <th className="px-4 py-2.5 font-medium">Mode · Cadence</th>
                  <th className="px-4 py-2.5 font-medium text-right">Runs</th>
                  <th className="px-4 py-2.5 font-medium">Last / Next Run</th>
                  <th className="px-4 py-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
                {(state?.schedules ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">{s.name}</div>
                      <div className="mt-0.5 line-clamp-1 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                        {s.goal}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#4B4A46] dark:text-[#B1B7C4]">
                      {s.mode} · {s.cadence.replace('_', ' ')} · {s.enabled ? 'Active' : 'Paused'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{s.runCount}</td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                      {formatShortTime(s.lastRunAt)} / {formatShortTime(s.nextRunAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleTriggerScheduleNow(s.id)}
                          className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] whitespace-nowrap"
                        >
                          Run Now
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleSchedule(s.id, !s.enabled)}
                          className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-[11px] text-[#5F5D57] hover:text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#98A0B0]"
                        >
                          {s.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete schedule ${s.name}`}
                          onClick={() => void handleDeleteSchedule(s.id)}
                          className="rounded p-1 text-[#6B6962] hover:text-red-600"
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
      )}

      {/* TAB 4: AGENT MONITORING & FAILURE RECOVERY */}
      {activeTab === 'monitoring' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Runtime Monitoring &amp; Automated Failure Recovery
              </h2>
              <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                Live execution counters, tool error recovery rates, backoff retries, and fallback telemetry across all tracked agent runs.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRunRecoveryDrill()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Run Failure Recovery Drill</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
            <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
              <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Completed Runs</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {state?.metrics.completedRuns ?? 0} / {state?.metrics.totalRuns ?? 0}
              </div>
            </div>
            <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
              <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Auto Recoveries</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                {state?.metrics.totalRecoveries ?? 0}
              </div>
            </div>
            <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
              <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Approval Pass Rate</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                {state?.metrics.approvalPassRate ?? 100}%
              </div>
            </div>
            <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
              <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Avg Run Duration</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                {state?.metrics.avgRunDurationMs ?? 0}ms
              </div>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
              <div className="border-b border-[#E6E3DA] px-4 py-3 text-sm font-semibold text-[#141413] dark:border-[#232730] dark:text-[#F4F5F7]">
                Tool Execution Telemetry
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[11px] text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Tool</th>
                    <th className="px-4 py-2 text-right font-medium">Calls</th>
                    <th className="px-4 py-2 text-right font-medium">Recoveries</th>
                    <th className="px-4 py-2 text-right font-medium">Avg Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E3DA] font-mono tabular-nums dark:divide-[#232730]">
                  {(state?.metrics.byTool.length ?? 0) === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center font-sans text-[#6B6962]">
                        Launch a run to populate tool telemetry.
                      </td>
                    </tr>
                  ) : (
                    state?.metrics.byTool.map((row) => (
                      <tr key={row.tool}>
                        <td className="px-4 py-2.5 text-[#141413] dark:text-[#F4F5F7]">{row.tool}</td>
                        <td className="px-4 py-2.5 text-right">{row.calls}</td>
                        <td className="px-4 py-2.5 text-right text-[#2D4FE0] dark:text-[#7B97FF]">
                          {row.recoveries}
                        </td>
                        <td className="px-4 py-2.5 text-right">{row.avgMs}ms</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
              <div className="border-b border-[#E6E3DA] px-4 py-3 text-sm font-semibold text-[#141413] dark:border-[#232730] dark:text-[#F4F5F7]">
                Specialist Agent Utilization
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[11px] text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                  <tr>
                    <th className="px-4 py-2 font-medium">Agent Role</th>
                    <th className="px-4 py-2 text-right font-medium">Assigned Steps</th>
                    <th className="px-4 py-2 text-right font-medium">Completed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
                  {(state?.metrics.byRole ?? []).map((r) => (
                    <tr key={r.role}>
                      <td className="px-4 py-2.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {r.name}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{r.steps}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {r.completed}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: MULTI-AGENT ROSTER & TOOL REGISTRY */}
      {activeTab === 'roster' && (
        <div className="space-y-5">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {AGENT_ROLE_CATALOG.map((agent) => (
              <div
                key={agent.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
              >
                <div>
                  <div className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    {agent.name}
                  </div>
                  <div className="mt-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    {agent.specialty}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#4B4A46] dark:text-[#B1B7C4]">
                    {agent.description}
                  </p>
                </div>
                <div className="border-t border-[#E6E3DA] pt-2.5 font-mono text-[10px] text-[#5F5D57] dark:border-[#232730] dark:text-[#98A0B0]">
                  <div>Model: {agent.recommendedModel}</div>
                  <div className="mt-0.5">Tools: {agent.allowedTools.join(', ')}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <div className="border-b border-[#E6E3DA] px-4 py-3 text-sm font-semibold text-[#141413] dark:border-[#232730] dark:text-[#F4F5F7]">
              Registered Agent Tools &amp; Safety Tiers
            </div>
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[11px] text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                <tr>
                  <th className="px-4 py-2 font-medium">Tool</th>
                  <th className="px-4 py-2 font-medium">Risk Policy</th>
                  <th className="px-4 py-2 font-medium">Fallback</th>
                  <th className="px-4 py-2 font-medium">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
                {Object.values(AGENT_TOOL_REGISTRY).map((tool) => (
                  <tr key={tool.name}>
                    <td className="px-4 py-2.5 font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                      {tool.name}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      <span
                        className={
                          tool.riskLevel === 'destructive'
                            ? 'text-red-700 dark:text-red-400'
                            : tool.riskLevel === 'external'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }
                      >
                        {tool.riskLevel}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                      {tool.fallbackTool || 'retry_backoff'}
                    </td>
                    <td className="px-4 py-2.5 text-[#4B4A46] dark:text-[#B1B7C4]">
                      {tool.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
