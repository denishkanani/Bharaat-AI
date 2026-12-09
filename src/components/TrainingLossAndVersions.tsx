import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FlaskConical,
  Layers,
  Loader2,
  Play,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { TrainingExperimentRun, TrainingPipelineType } from '../types/bharat';
import { exportTrainingBundleApi, inferTrainedCheckpointApi } from '../services/api';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function pipelineLabel(pipeline: TrainingPipelineType): string {
  if (pipeline === 'scratch_nn') return 'Scratch Neural Net';
  if (pipeline === 'custom_embedding') return 'Custom Embedding';
  return 'Pretrained LLM / VLM';
}

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface DualLossChartProps {
  metrics: TrainingExperimentRun['epochMetrics'];
}

function DualLossChart({ metrics }: DualLossChartProps) {
  if (metrics.length === 0) return null;

  const width = 620;
  const height = 210;
  const padL = 46;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allLosses = metrics.flatMap((m) => [m.trainLoss, m.valLoss]);
  const maxLoss = Math.max(0.1, ...allLosses) * 1.08;
  const minLoss = Math.max(0, Math.min(...allLosses) * 0.9);
  const span = Math.max(0.05, maxLoss - minLoss);

  const xFor = (idx: number) =>
    metrics.length === 1
      ? padL + plotW / 2
      : padL + (idx / (metrics.length - 1)) * plotW;

  const yFor = (val: number) =>
    padT + plotH - ((val - minLoss) / span) * plotH;

  const trainPath = metrics
    .map((m, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(m.trainLoss).toFixed(1)}`)
    .join(' ');

  const valPath = metrics
    .map((m, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(m.valLoss).toFixed(1)}`)
    .join(' ');

  const gridLevels = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-[#141413] dark:text-[#F4F5F7]">
          Loss Monitoring (Train vs Validation)
        </span>
        <div className="flex items-center gap-4 text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-[2px] bg-[#2D4FE0]" />
            <span>Train Loss</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-[2px] bg-emerald-600 dark:bg-emerald-400" />
            <span>Val Loss</span>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-2 dark:border-[#232730] dark:bg-[#0D0F12]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Training and validation loss across epochs"
          className="h-auto w-full min-w-[320px]"
        >
          {gridLevels.map((frac) => {
            const y = padT + plotH * frac;
            const labelVal = maxLoss - span * frac;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="currentColor"
                  className="text-[#E6E3DA] dark:text-[#232730]"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#6B6962] font-mono text-[10px] dark:fill-[#8E96A8]"
                >
                  {labelVal.toFixed(2)}
                </text>
              </g>
            );
          })}

          <path
            d={trainPath}
            fill="none"
            stroke="#2D4FE0"
            strokeWidth={2.2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d={valPath}
            fill="none"
            stroke="#059669"
            strokeWidth={2.2}
            strokeDasharray="6 3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {metrics.map((m, idx) => {
            const x = xFor(idx);
            const showTick =
              metrics.length <= 10 || idx === 0 || idx === metrics.length - 1 || idx % Math.ceil(metrics.length / 8) === 0;
            return (
              <g key={m.epoch}>
                <circle cx={x} cy={yFor(m.trainLoss)} r={3} fill="#2D4FE0" />
                <circle cx={x} cy={yFor(m.valLoss)} r={3} fill="#059669" />
                {showTick && (
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-[#6B6962] font-mono text-[10px] dark:fill-[#8E96A8]"
                  >
                    E{m.epoch}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface TrainingRunInspectorProps {
  run: TrainingExperimentRun;
  onOpenEvaluationEngine?: () => void;
}

export function TrainingRunInspector({
  run,
  onOpenEvaluationEngine,
}: TrainingRunInspectorProps) {
  const [exporting, setExporting] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  // Interactive trained checkpoint inference state
  const [inferQuery, setInferQuery] = useState(
    run.pipeline === 'custom_embedding'
      ? 'How does QLoRA fit 7B models on a single 24GB GPU?'
      : 'Write a Python binary search tree with O(log n) lookup'
  );
  const [inferCandidatesText, setInferCandidatesText] = useState(
    [
      'QLoRA quantizes frozen weights to 4-bit NF4 and trains BF16 LoRA adapters.',
      'FFmpeg trims video clips and extracts frames with local codecs.',
      'Use parameterized prepared statements to prevent SQL injection in Node.js.',
    ].join('\n')
  );
  const [inferLoading, setInferLoading] = useState(false);
  const [inferError, setInferError] = useState<string | null>(null);
  const [inferPredictions, setInferPredictions] = useState<
    Array<{ label: string; score: number }> | null
  >(null);

  useEffect(() => {
    setExportMsg(null);
    setInferPredictions(null);
    setInferError(null);
    setInferQuery(
      run.pipeline === 'custom_embedding'
        ? 'How does QLoRA fit 7B models on a single 24GB GPU?'
        : 'Write a Python binary search tree with O(log n) lookup'
    );
  }, [run.id, run.pipeline]);

  const bestCheckpoint =
    run.checkpoints.find((c) => c.isBest) ?? run.checkpoints[run.checkpoints.length - 1];
  const lastEpoch = run.epochMetrics[run.epochMetrics.length - 1];
  const canInferLocally =
    run.status === 'completed' &&
    (run.pipeline === 'scratch_nn' || run.pipeline === 'custom_embedding');

  const handleExport = async () => {
    setExporting(true);
    setExportMsg(null);
    try {
      const res = await exportTrainingBundleApi(run.id);
      downloadJsonFile(res.filename, res.bundle);
      setExportMsg(`Exported ${res.filename} (model card, manifest, scripts & weights).`);
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : 'Model export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleTestCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inferQuery.trim()) return;
    setInferLoading(true);
    setInferError(null);
    try {
      const candidates =
        run.pipeline === 'custom_embedding'
          ? inferCandidatesText
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter(Boolean)
          : undefined;
      const res = await inferTrainedCheckpointApi({
        runId: run.id,
        query: inferQuery.trim(),
        candidates,
      });
      setInferPredictions(res.predictions);
    } catch (err) {
      setInferError(err instanceof Error ? err.message : 'Checkpoint inference failed.');
    } finally {
      setInferLoading(false);
    }
  };

  return (
    <div className="space-y-5 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
      {/* Run Status Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
              {run.experimentName}
            </h3>
            <span className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#3A3936] dark:border-[#2B3242] dark:bg-[#0D0F12] dark:text-[#D5DAE5]">
              {run.modelVersion}
            </span>
            <span className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-1.5 py-0.5 text-[11px] font-medium text-[#5F5D57] dark:border-[#2B3242] dark:bg-[#0D0F12] dark:text-[#98A0B0]">
              {pipelineLabel(run.pipeline)}
            </span>
          </div>
          <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
            Run ID <span className="font-mono">{run.id}</span> · Seed{' '}
            <span className="font-mono tabular-nums">{run.seed}</span> · Dataset{' '}
            <span className="font-mono">{run.datasetHash}</span> · Config{' '}
            <span className="font-mono">{run.configHash}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting || run.status === 'blocked_frontier_scale'}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] disabled:opacity-50 dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
          >
            {exporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export Model Package</span>
          </button>
          {onOpenEvaluationEngine && (
            <button
              type="button"
              onClick={onOpenEvaluationEngine}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#2D4FE0] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#7B97FF]"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>5-Domain Eval</span>
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Honest Status Banner */}
      {run.status === 'blocked_frontier_scale' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 p-3.5 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <div className="font-semibold">Frontier-Scale Infrastructure Guardrail Triggered</div>
            <p>{run.statusMessage}</p>
            <div className="font-mono text-[11px]">
              Required Infrastructure: {run.feasibility.recommendedInfra} (Est. {run.feasibility.estimatedVramGb} GB VRAM)
            </div>
          </div>
        </div>
      )}

      {run.status === 'prepared_for_gpu' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <div className="font-semibold">Reproducible GPU Experiment Bundle Prepared (Zero Fabricated Curves)</div>
            <p>{run.statusMessage}</p>
            <div className="font-mono text-[11px]">
              Est. VRAM: {run.feasibility.estimatedVramGb} GB · Target: {run.feasibility.recommendedInfra}
            </div>
          </div>
        </div>
      )}

      {run.status === 'completed' && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{run.statusMessage}</div>
        </div>
      )}

      {run.status === 'failed' && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>{run.statusMessage}</div>
        </div>
      )}

      {exportMsg && (
        <div className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#D5DAE5]">
          {exportMsg}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FAF9F6] p-3 dark:bg-[#0D0F12]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Device Executed</div>
          <div className="mt-0.5 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
            {run.deviceUsed}
          </div>
        </div>
        <div className="bg-[#FAF9F6] p-3 dark:bg-[#0D0F12]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Parameters / Vocab</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {run.parametersCount.toLocaleString()} params · {run.vocabSize} vocab
          </div>
        </div>
        <div className="bg-[#FAF9F6] p-3 dark:bg-[#0D0F12]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Splits (Tr / Va / Te)</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {run.splitCounts.train} / {run.splitCounts.val} / {run.splitCounts.test}
          </div>
        </div>
        <div className="bg-[#FAF9F6] p-3 dark:bg-[#0D0F12]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
            {run.testEvaluation ? `Held-Out ${run.testEvaluation.metricName}` : 'Best Val Loss'}
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {run.testEvaluation
              ? `${run.testEvaluation.metricValue.toFixed(1)}% (loss ${run.testEvaluation.testLoss.toFixed(4)})`
              : bestCheckpoint
              ? bestCheckpoint.valLoss.toFixed(4)
              : lastEpoch
              ? lastEpoch.valLoss.toFixed(4)
              : 'Pending GPU Run'}
          </div>
        </div>
      </div>

      {/* Real Loss Chart & Epoch Log */}
      {run.epochMetrics.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <DualLossChart metrics={run.epochMetrics} />
          </div>
          <div className="lg:col-span-2 space-y-2">
            <div className="text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Epoch Telemetry ({run.epochMetrics.length} epochs · {run.durationMs}ms)
            </div>
            <div className="max-h-[210px] overflow-auto rounded-lg border border-[#E6E3DA] dark:border-[#232730]">
              <table className="w-full text-left font-mono text-[11px] tabular-nums">
                <thead className="sticky top-0 bg-[#FAF9F6] text-[#6B6962] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                  <tr>
                    <th className="px-2.5 py-1.5 font-medium">Ep</th>
                    <th className="px-2.5 py-1.5 font-medium">Train</th>
                    <th className="px-2.5 py-1.5 font-medium">Val</th>
                    <th className="px-2.5 py-1.5 font-medium">Metric</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
                  {run.epochMetrics.map((m) => (
                    <tr key={m.epoch}>
                      <td className="px-2.5 py-1.5">{m.epoch}</td>
                      <td className="px-2.5 py-1.5">{m.trainLoss.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5">{m.valLoss.toFixed(4)}</td>
                      <td className="px-2.5 py-1.5 text-emerald-700 dark:text-emerald-400">
                        {m.primaryMetricValue.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Checkpoints & Held-Out Test Evaluation */}
      {(run.checkpoints.length > 0 || run.testEvaluation) && (
        <div className="grid gap-5 lg:grid-cols-2">
          {/* Training Checkpoints */}
          {run.checkpoints.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                <Archive className="h-3.5 w-3.5 text-[#5F5D57] dark:text-[#98A0B0]" />
                <span>Saved Checkpoints ({run.checkpoints.length})</span>
              </div>
              <div className="divide-y divide-[#E6E3DA] rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] dark:divide-[#232730] dark:border-[#232730] dark:bg-[#0D0F12]">
                {run.checkpoints.map((cp) => (
                  <div
                    key={cp.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {cp.label}
                      </span>
                      {cp.isBest && (
                        <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                          BEST
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-[#5F5D57] tabular-nums dark:text-[#98A0B0]">
                      ep {cp.epoch} · val {cp.valLoss.toFixed(4)} · {formatBytes(cp.sizeBytes)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Held-Out Test Split Evaluation */}
          {run.testEvaluation && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[#5F5D57] dark:text-[#98A0B0]" />
                  <span>Held-Out Test Split Evaluation ({run.testEvaluation.testSamples} samples)</span>
                </span>
                <span className="font-mono tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                  {run.testEvaluation.metricName}: {run.testEvaluation.metricValue.toFixed(1)}%
                </span>
              </div>
              <div className="divide-y divide-[#E6E3DA] rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] dark:divide-[#232730] dark:border-[#232730] dark:bg-[#0D0F12]">
                {run.testEvaluation.samplePredictions.map((pred, idx) => (
                  <div key={idx} className="space-y-1 px-3 py-2 text-xs">
                    <div className="line-clamp-1 text-[#141413] dark:text-[#F4F5F7]">
                      {pred.input}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
                      <span>
                        Expected: <strong className="text-[#141413] dark:text-[#F4F5F7]">{pred.expected}</strong>
                      </span>
                      <span>
                        Predicted:{' '}
                        <strong className="text-[#2D4FE0] dark:text-[#7B97FF]">{pred.predicted}</strong>{' '}
                        ({pred.score.toFixed(3)})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Live Interactive Trained Checkpoint Tester */}
      {canInferLocally && (
        <form
          onSubmit={handleTestCheckpoint}
          className="space-y-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-4 dark:border-[#232730] dark:bg-[#0D0F12]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
              <Cpu className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <span>
                {run.pipeline === 'scratch_nn'
                  ? 'Test Trained Neural Network Checkpoint (Live Classification)'
                  : 'Test Trained Embedding Checkpoint (Live Cosine Similarity Ranking)'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
              checkpoint-best.json · {run.modelVersion}
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              aria-label="Test prompt for trained checkpoint"
              value={inferQuery}
              onChange={(e) => setInferQuery(e.target.value)}
              placeholder={
                run.pipeline === 'scratch_nn'
                  ? 'Enter text to classify with your trained MLP...'
                  : 'Enter anchor query to embed & rank passages...'
              }
              className="flex-1 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-2 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
            />
            <button
              type="submit"
              disabled={inferLoading}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2B2B28] disabled:opacity-50 dark:bg-[#F4F5F7] dark:text-[#0D0F12] whitespace-nowrap"
            >
              {inferLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>Run Checkpoint Inference</span>
            </button>
          </div>

          {run.pipeline === 'custom_embedding' && (
            <div>
              <label
                htmlFor={`emb-cands-${run.id}`}
                className="mb-1 block text-[11px] text-[#6B6962] dark:text-[#8E96A8]"
              >
                Candidate Passages (one per line)
              </label>
              <textarea
                id={`emb-cands-${run.id}`}
                rows={3}
                value={inferCandidatesText}
                onChange={(e) => setInferCandidatesText(e.target.value)}
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] p-2.5 font-mono text-[11px] text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#E5E8EE]"
              />
            </div>
          )}

          {inferError && (
            <div role="alert" className="text-xs text-red-600 dark:text-red-400">
              {inferError}
            </div>
          )}

          {inferPredictions && inferPredictions.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {inferPredictions.map((pred, idx) => (
                <div
                  key={`${pred.label}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-md border border-[#E6E3DA] bg-[#FFFFFF] px-3 py-1.5 text-xs dark:border-[#232730] dark:bg-[#15181E]"
                >
                  <span className="truncate text-[#141413] dark:text-[#F4F5F7]">
                    {idx === 0 && (
                      <span className="mr-1.5 font-mono text-[10px] font-semibold text-[#2D4FE0] dark:text-[#7B97FF]">
                        TOP
                      </span>
                    )}
                    {pred.label}
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                    {run.pipeline === 'scratch_nn'
                      ? `${pred.score.toFixed(1)}%`
                      : `cos ${pred.score.toFixed(4)}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </form>
      )}
    </div>
  );
}

interface ExperimentsRegistryTableProps {
  experiments: TrainingExperimentRun[];
  selectedRunId: string | null;
  onSelectRun: (runId: string) => void;
  onDeleteRun: (runId: string) => void;
}

export function ExperimentsRegistryTable({
  experiments,
  selectedRunId,
  onSelectRun,
  onDeleteRun,
}: ExperimentsRegistryTableProps) {
  const [exportingId, setExportingId] = useState<string | null>(null);

  const handleQuickExport = async (runId: string) => {
    setExportingId(runId);
    try {
      const res = await exportTrainingBundleApi(runId);
      downloadJsonFile(res.filename, res.bundle);
    } finally {
      setExportingId(null);
    }
  };

  if (experiments.length === 0) {
    return (
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center text-xs text-[#6B6962] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#8E96A8]">
        No training experiments recorded yet. Run any of the three pipelines in Train &amp; Monitor to populate the versioned experiment registry.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
      <table className="w-full min-w-[760px] text-left text-xs">
        <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[11px] uppercase tracking-wider text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
          <tr>
            <th className="px-4 py-3 font-medium">Experiment &amp; Version</th>
            <th className="px-4 py-3 font-medium">Pipeline</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 font-medium">Reproducibility</th>
            <th className="px-4 py-3 font-medium">Result</th>
            <th className="px-4 py-3 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
          {experiments.map((exp) => {
            const isSelected = exp.id === selectedRunId;
            return (
              <tr
                key={exp.id}
                className={
                  isSelected
                    ? 'bg-[#2D4FE0]/[0.05] dark:bg-[#5B7CFA]/[0.08]'
                    : 'hover:bg-[#FAF9F6] dark:hover:bg-[#191D26]'
                }
              >
                <td className="px-4 py-3">
                  <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {exp.experimentName}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                    {exp.modelVersion} · {new Date(exp.createdAt).toLocaleTimeString()}
                  </div>
                </td>
                <td className="px-4 py-3 text-[#4B4A46] dark:text-[#B1B7C4]">
                  <div>{pipelineLabel(exp.pipeline)}</div>
                  <div className="font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                    {exp.deviceUsed}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      exp.status === 'completed'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : exp.status === 'prepared_for_gpu'
                        ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        : 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300'
                    }`}
                  >
                    {exp.status.replace(/_/g, ' ')}
                  </span>
                </td>
                <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                  <div>seed={exp.seed}</div>
                  <div>
                    {exp.datasetHash} · {exp.splitCounts.train}/{exp.splitCounts.val}/{exp.splitCounts.test}
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-[11px] tabular-nums">
                  {exp.testEvaluation ? (
                    <div className="text-[#2D4FE0] dark:text-[#7B97FF]">
                      {exp.testEvaluation.metricValue.toFixed(1)}% {exp.testEvaluation.metricName}
                    </div>
                  ) : exp.status === 'prepared_for_gpu' ? (
                    <div className="text-[#5F5D57] dark:text-[#98A0B0]">
                      GPU Bundle ({exp.feasibility.estimatedVramGb} GB VRAM)
                    </div>
                  ) : (
                    <div className="text-red-600 dark:text-red-400">Blocked / Not Run</div>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectRun(exp.id)}
                      className="rounded border border-[#DDD9CE] px-2 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]"
                    >
                      Inspect
                    </button>
                    {exp.status !== 'blocked_frontier_scale' && (
                      <button
                        type="button"
                        disabled={exportingId === exp.id}
                        onClick={() => handleQuickExport(exp.id)}
                        aria-label={`Export model ${exp.experimentName}`}
                        className="rounded border border-[#DDD9CE] p-1 text-[#5F5D57] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:text-[#98A0B0]"
                      >
                        {exportingId === exp.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteRun(exp.id)}
                      aria-label={`Delete experiment ${exp.experimentName}`}
                      className="rounded border border-[#DDD9CE] p-1 text-[#5F5D57] hover:border-red-500 hover:text-red-600 dark:border-[#272D3A] dark:text-[#98A0B0]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
