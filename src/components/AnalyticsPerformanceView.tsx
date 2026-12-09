import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Cpu,
  Gauge,
  Play,
  RefreshCw,
  Sliders,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  OptimizationProfile,
  PerformanceDashboardState,
  QuantizationScheme,
} from '../types/bharat';
import {
  autoOptimizeHardwareApi,
  clearPerformanceMetricsApi,
  fetchPerformanceState,
  runPerformanceBenchmarkApi,
  updateOptimizationProfileApi,
} from '../services/api';
import { QUANTIZATION_SPECS } from '../utils/performanceCore';
import { useAuth } from '../contexts/AuthContext';

const QUANT_OPTIONS: QuantizationScheme[] = [
  'FP16',
  'Q8_0',
  'Q6_K',
  'Q4_K_M',
  'AWQ-4bit',
  'GPTQ-4bit',
  'NF4',
];

function ResourceBar({
  label,
  valuePct,
  detail,
  accentClass,
}: {
  label: string;
  valuePct: number;
  detail: string;
  accentClass: string;
}) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
          {detail} ({clamped.toFixed(1)}%)
        </span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#ECE9E0] dark:bg-[#232730]">
        <div
          className={`h-full rounded-full transition-all duration-300 ${accentClass}`}
          style={{ width: `${Math.max(2, clamped)}%` }}
        />
      </div>
    </div>
  );
}

export function AnalyticsPerformanceView() {
  const { getIdToken } = useAuth();
  const [state, setState] = useState<PerformanceDashboardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      const data = await fetchPerformanceState();
      setState(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load performance telemetry.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
    const timer = setInterval(() => {
      void loadState();
    }, 10000);
    return () => clearInterval(timer);
  }, [loadState]);

  const handleRunBenchmark = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const { sample, state: next } = await runPerformanceBenchmarkApi(undefined, token);
      setState(next);
      setNotice(
        `Measured live run: TTFT ${sample.ttftMs} ms · Total ${sample.totalTimeMs} ms · ${sample.tokensPerSecond} tok/s.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Benchmark failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAutoOptimize = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const next = await autoOptimizeHardwareApi(token);
      setState(next);
      setNotice(
        `Auto-optimized for ${next.optimization.autoTunedFor || 'detected hardware'}: ${next.optimization.quantization} · ${next.impact.recommendedBackend}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Auto-optimization failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePatchOpt = async (patch: Partial<OptimizationProfile>) => {
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      const next = await updateOptimizationProfileApi(patch, token);
      setState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update optimization profile.');
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    await clearPerformanceMetricsApi();
    await loadState();
    setNotice('Cleared session inference telemetry samples.');
  };

  const samples = state?.recentSamples ?? [];
  const chartSamples = [...samples].slice(0, 14).reverse();
  const maxLatency = Math.max(50, ...chartSamples.map((s) => s.totalTimeMs));
  const agg = state?.aggregates;
  const hw = state?.hardware;
  const opt = state?.optimization;
  const impact = state?.impact;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Header Row */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Analytics &amp; Performance Optimization
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Real-time tracking for first-token latency, total response time, tokens/sec, CPU/RAM/GPU VRAM, model loading time, queue depth, failure rate, throughput, and hardware-aware inference optimization.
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
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAutoOptimize()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] disabled:opacity-50 dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] whitespace-nowrap"
          >
            <Zap className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
            <span>Auto-Optimize for Hardware</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunBenchmark()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Run Live Latency Benchmark</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-3.5 py-2.5 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#CBD2E1]">
          {notice}
        </div>
      )}

      {/* Primary Inference Performance Metrics Strip (All Latency/Throughput/Queue/Failure Metrics) */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">First-Token Latency (TTFT)</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {loading || !agg ? '—' : `${agg.avgTtftMs} ms`}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-[#7A7871] dark:text-[#8E96A8]">
            P95: {agg?.p95TtftMs ?? 0} ms
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Total Response Time</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {loading || !agg ? '—' : `${agg.avgTotalTimeMs} ms`}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-[#7A7871] dark:text-[#8E96A8]">
            Model load: {agg?.avgModelLoadMs ?? 0} ms
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Generation Speed</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {loading || !agg ? '—' : `${agg.avgTokensPerSecond} tok/s`}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-[#7A7871] dark:text-[#8E96A8]">
            Throughput: {agg?.requestsPerMinute ?? 0} req/min
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Queue &amp; Failure Rate</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {loading || !agg ? '—' : `${agg.currentQueueLength} queued · ${agg.failureRatePct}%`}
          </div>
          <div className="font-mono text-[10px] tabular-nums text-[#7A7871] dark:text-[#8E96A8]">
            Total tracked: {agg?.totalRequests ?? 0} reqs
          </div>
        </div>
      </div>

      {/* Hardware Telemetry + Latency Trend Split */}
      <div className="grid gap-5 lg:grid-cols-2">
        {/* Live CPU / RAM / GPU / VRAM Telemetry */}
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Live Hardware Utilization
              </h2>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
              {hw ? `${hw.loadedModelsCached} cached models` : ''}
            </span>
          </div>

          {hw ? (
            <div className="space-y-3.5">
              <ResourceBar
                label={`CPU Utilization (${hw.cpuCores} cores)`}
                valuePct={hw.cpuUtilizationPct}
                detail={hw.cpuModel.slice(0, 28)}
                accentClass="bg-[#2D4FE0] dark:bg-[#5B7CFA]"
              />
              <ResourceBar
                label="System RAM Usage"
                valuePct={hw.ramUtilizationPct}
                detail={`${hw.ramUsedGb} / ${hw.ramTotalGb} GB`}
                accentClass="bg-emerald-600 dark:bg-emerald-500"
              />
              <ResourceBar
                label={hw.gpuAvailable ? `GPU Utilization (${hw.gpuName})` : 'GPU Utilization (No CUDA GPU Detected)'}
                valuePct={hw.gpuUtilizationPct}
                detail={hw.gpuAvailable ? 'Active GPU' : 'CPU fallback mode'}
                accentClass="bg-amber-600 dark:bg-amber-500"
              />
              <ResourceBar
                label="GPU VRAM Usage"
                valuePct={
                  hw.gpuVramTotalGb > 0
                    ? (hw.gpuVramUsedGb / hw.gpuVramTotalGb) * 100
                    : 0
                }
                detail={
                  hw.gpuAvailable
                    ? `${hw.gpuVramUsedGb} / ${hw.gpuVramTotalGb} GB`
                    : '0.0 / 0.0 GB'
                }
                accentClass="bg-violet-600 dark:bg-violet-500"
              />
            </div>
          ) : (
            <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">Probing hardware...</p>
          )}
        </div>

        {/* SVG Latency & TTFT Trend Chart */}
        <div className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                TTFT vs Total Response Latency
              </h2>
            </div>
            {samples.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClear()}
                className="inline-flex items-center gap-1 text-xs text-[#6B6962] hover:text-red-600 dark:text-[#8E96A8]"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear</span>
              </button>
            )}
          </div>

          {chartSamples.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-lg bg-[#FAF9F6] px-4 text-center dark:bg-[#0D0F12]">
              <Gauge className="h-6 w-6 text-[#8A8780]" aria-hidden="true" />
              <p className="mt-2 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                Send a message in AI Chat or click <strong>Run Live Latency Benchmark</strong> to plot real TTFT and response time samples.
              </p>
            </div>
          ) : (
            <div className="rounded-lg bg-[#FAF9F6] p-3 dark:bg-[#0D0F12]">
              <svg
                viewBox="0 0 420 150"
                className="h-40 w-full"
                role="img"
                aria-label="Bar chart of first-token latency and total response time across recent requests"
              >
                {chartSamples.map((s, idx) => {
                  const slotW = 400 / Math.max(1, chartSamples.length);
                  const x = 10 + idx * slotW;
                  const totalH = Math.max(6, (s.totalTimeMs / maxLatency) * 115);
                  const ttftH = Math.max(4, (s.ttftMs / maxLatency) * 115);
                  const barW = Math.min(20, slotW * 0.62);
                  return (
                    <g key={s.id}>
                      <rect
                        x={x}
                        y={130 - totalH}
                        width={barW}
                        height={totalH}
                        rx="3"
                        className="fill-[#CBD5F5] dark:fill-[#253152]"
                      />
                      <rect
                        x={x}
                        y={130 - ttftH}
                        width={barW}
                        height={ttftH}
                        rx="3"
                        className="fill-[#2D4FE0] dark:fill-[#5B7CFA]"
                      />
                    </g>
                  );
                })}
                <line
                  x1="8"
                  y1="130"
                  x2="412"
                  y2="130"
                  className="stroke-[#D6D2C8] dark:stroke-[#2A3040]"
                  strokeWidth="1"
                />
              </svg>
              <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                <span>Dark blue: First-Token Latency (TTFT) · Light bar: Total Time</span>
                <span>Peak: {maxLatency} ms</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hardware Optimization Controls Panel */}
      {opt && impact && (
        <section className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE9E0] pb-3 dark:border-[#232730]">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Inference Optimization Engine
              </h2>
            </div>
            <div className="font-mono text-xs tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
              7B Est. VRAM: <strong>{impact.estimatedVramGb7B} GB</strong> · Speedup:{' '}
              <strong>+{impact.estimatedSpeedupPct}%</strong> · Memory Saved:{' '}
              <strong>{impact.memorySavingsPct}%</strong> · Backend:{' '}
              <strong>{impact.recommendedBackend}</strong>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Quantization */}
            <div>
              <label htmlFor="opt-quant" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                Quantization Scheme
              </label>
              <select
                id="opt-quant"
                value={opt.quantization}
                onChange={(e) => void handlePatchOpt({ quantization: e.target.value as QuantizationScheme })}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                {QUANT_OPTIONS.map((q) => (
                  <option key={q} value={q}>
                    {QUANTIZATION_SPECS[q].label}
                  </option>
                ))}
              </select>
            </div>

            {/* KV Cache Budget */}
            <div>
              <label htmlFor="opt-kv" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                KV Cache Budget ({opt.kvCacheMaxGb} GB)
              </label>
              <input
                id="opt-kv"
                type="range"
                min={0.5}
                max={16}
                step={0.5}
                value={opt.kvCacheMaxGb}
                onChange={(e) => void handlePatchOpt({ kvCacheMaxGb: Number(e.target.value) })}
                className="mt-2.5 w-full accent-[#2D4FE0]"
              />
            </div>

            {/* GPU Memory Utilization */}
            <div>
              <label htmlFor="opt-gpu-mem" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                GPU Memory Cap ({Math.round(opt.gpuMemoryUtilization * 100)}%)
              </label>
              <input
                id="opt-gpu-mem"
                type="range"
                min={0.5}
                max={0.95}
                step={0.05}
                value={opt.gpuMemoryUtilization}
                onChange={(e) => void handlePatchOpt({ gpuMemoryUtilization: Number(e.target.value) })}
                className="mt-2.5 w-full accent-[#2D4FE0]"
              />
            </div>

            {/* Async Concurrency */}
            <div>
              <label htmlFor="opt-concurrency" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                Async Request Concurrency
              </label>
              <input
                id="opt-concurrency"
                type="number"
                min={1}
                max={64}
                value={opt.asyncConcurrency}
                onChange={(e) => void handlePatchOpt({ asyncConcurrency: Number(e.target.value) || 4 })}
                className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>
          </div>

          {/* Toggle Matrix */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                { key: 'kvCacheEnabled', label: 'KV Caching' },
                { key: 'continuousBatching', label: 'Continuous Batching' },
                { key: 'modelCachingEnabled', label: 'Model Keep-Alive Cache' },
                { key: 'flashAttention', label: 'Flash Attention v2' },
                { key: 'streamingEnabled', label: 'SSE Token Streaming' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <span className="truncate font-medium">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(opt[item.key])}
                  onChange={(e) => void handlePatchOpt({ [item.key]: e.target.checked })}
                  className="h-4 w-4 accent-[#2D4FE0]"
                />
              </label>
            ))}
          </div>

          {impact.hardwareNotes.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
              {impact.hardwareNotes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Recent Telemetry Samples Table */}
      <section className="overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
        <div className="border-b border-[#ECE9E0] px-4 py-3 dark:border-[#232730]">
          <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Recent Request Telemetry ({samples.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#ECE9E0] bg-[#FAF9F6] text-[11px] text-[#6B6962] dark:border-[#232730] dark:bg-[#111318] dark:text-[#8E96A8]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model / Engine</th>
                <th className="px-3 py-2.5 font-medium">Endpoint</th>
                <th className="px-3 py-2.5 text-right font-medium">TTFT</th>
                <th className="px-3 py-2.5 text-right font-medium">Total</th>
                <th className="px-3 py-2.5 text-right font-medium">Speed</th>
                <th className="px-3 py-2.5 text-right font-medium">Load</th>
                <th className="px-3 py-2.5 text-right font-medium">Queue</th>
                <th className="px-4 py-2.5 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E0] font-mono tabular-nums dark:divide-[#232730]">
              {samples.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center font-sans text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    No requests recorded yet. Run a benchmark or send a chat message to inspect live metrics.
                  </td>
                </tr>
              ) : (
                samples.slice(0, 15).map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAF9F6] dark:hover:bg-[#191D26]">
                    <td className="px-4 py-2.5 font-sans font-medium text-[#141413] dark:text-[#F4F5F7]">
                      {s.modelId} <span className="text-[#7A7871] dark:text-[#8E96A8]">({s.engine})</span>
                    </td>
                    <td className="px-3 py-2.5 text-[#5F5D57] dark:text-[#98A0B0]">{s.endpoint}</td>
                    <td className="px-3 py-2.5 text-right text-[#2D4FE0] dark:text-[#7B97FF]">{s.ttftMs} ms</td>
                    <td className="px-3 py-2.5 text-right">{s.totalTimeMs} ms</td>
                    <td className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-400">
                      {s.tokensPerSecond} tok/s
                    </td>
                    <td className="px-3 py-2.5 text-right">{s.modelLoadMs} ms</td>
                    <td className="px-3 py-2.5 text-right">{s.queueDepthAtStart}</td>
                    <td className="px-4 py-2.5 text-right">
                      <span
                        className={
                          s.status === 'ok'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : s.status === 'aborted'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
