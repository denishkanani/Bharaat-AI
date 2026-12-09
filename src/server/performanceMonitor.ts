import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  HardwareTelemetrySnapshot,
  OptimizationProfile,
  PerformanceDashboardState,
  PerformanceMetricSample,
  QuantizationScheme,
} from '../types/bharat.ts';
import {
  aggregatePerformanceMetrics,
  autoOptimizeForHardware,
  createDefaultOptimizationProfile,
  estimateOptimizationImpact,
} from '../utils/performanceCore.ts';

const execFileAsync = promisify(execFile);

const MAX_SAMPLES = 200;
const samples: PerformanceMetricSample[] = [];
let activeQueueLength = 0;
const cachedModelLoads = new Map<string, number>();
let optimizationProfile: OptimizationProfile = createDefaultOptimizationProfile();

let lastCpuTimes = os.cpus().map((c) => ({ ...c.times }));

function sampleCpuUtilizationPct(): number {
  const current = os.cpus();
  let idleDelta = 0;
  let totalDelta = 0;
  for (let i = 0; i < current.length; i++) {
    const prev = lastCpuTimes[i];
    const curr = current[i].times;
    if (prev) {
      const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
      const currTotal = curr.user + curr.nice + curr.sys + curr.idle + curr.irq;
      idleDelta += Math.max(0, curr.idle - prev.idle);
      totalDelta += Math.max(0, currTotal - prevTotal);
    }
  }
  lastCpuTimes = current.map((c) => ({ ...c.times }));
  if (totalDelta > 0) {
    return Math.round(((totalDelta - idleDelta) / totalDelta) * 1000) / 10;
  }
  const load1 = os.loadavg()[0] ?? 0;
  const cores = Math.max(1, current.length);
  return Math.min(100, Math.round((load1 / cores) * 1000) / 10);
}

async function probeNvidiaGpu(): Promise<{
  gpuAvailable: boolean;
  gpuName: string | null;
  gpuUtilizationPct: number;
  gpuVramUsedGb: number;
  gpuVramTotalGb: number;
}> {
  try {
    const { stdout } = await execFileAsync(
      'nvidia-smi',
      [
        '--query-gpu=name,utilization.gpu,memory.used,memory.total',
        '--format=csv,noheader,nounits',
      ],
      { timeout: 1500 }
    );
    const firstLine = stdout.trim().split('\n')[0];
    if (!firstLine) throw new Error('empty');
    const [name, utilStr, usedMbStr, totalMbStr] = firstLine.split(',').map((s) => s.trim());
    const util = Number.parseFloat(utilStr) || 0;
    const usedGb = Math.round(((Number.parseFloat(usedMbStr) || 0) / 1024) * 100) / 100;
    const totalGb = Math.round(((Number.parseFloat(totalMbStr) || 0) / 1024) * 100) / 100;
    return {
      gpuAvailable: true,
      gpuName: name || 'NVIDIA GPU',
      gpuUtilizationPct: Math.min(100, Math.max(0, util)),
      gpuVramUsedGb: usedGb,
      gpuVramTotalGb: totalGb,
    };
  } catch {
    return {
      gpuAvailable: false,
      gpuName: null,
      gpuUtilizationPct: 0,
      gpuVramUsedGb: 0,
      gpuVramTotalGb: 0,
    };
  }
}

export function enterInferenceQueue(): number {
  activeQueueLength += 1;
  return activeQueueLength;
}

export function leaveInferenceQueue(): void {
  activeQueueLength = Math.max(0, activeQueueLength - 1);
}

export function getActiveQueueLength(): number {
  return activeQueueLength;
}

export function getOrTrackModelLoadMs(modelId: string, measuredMs?: number): number {
  const now = Date.now();
  const prevLoadedAt = cachedModelLoads.get(modelId);
  const keepAliveMs = optimizationProfile.modelKeepAliveMinutes * 60 * 1000;
  if (optimizationProfile.modelCachingEnabled && prevLoadedAt && now - prevLoadedAt < keepAliveMs) {
    cachedModelLoads.set(modelId, now);
    return measuredMs !== undefined ? Math.min(measuredMs, 15) : 4;
  }
  cachedModelLoads.set(modelId, now);
  return measuredMs !== undefined ? Math.max(1, Math.round(measuredMs)) : 32;
}

export function recordPerformanceSample(
  input: Omit<PerformanceMetricSample, 'id' | 'timestamp'>
): PerformanceMetricSample {
  const sample: PerformanceMetricSample = {
    id: `perf-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
    ...input,
  };
  samples.unshift(sample);
  if (samples.length > MAX_SAMPLES) {
    samples.length = MAX_SAMPLES;
  }
  return sample;
}

export function clearPerformanceSamples(): void {
  samples.length = 0;
}

export function getOptimizationProfile(): OptimizationProfile {
  return { ...optimizationProfile };
}

const VALID_QUANTS: Set<QuantizationScheme> = new Set([
  'FP16',
  'Q8_0',
  'Q6_K',
  'Q4_K_M',
  'AWQ-4bit',
  'GPTQ-4bit',
  'NF4',
]);

export function updateOptimizationProfile(
  patch: Partial<OptimizationProfile>
): OptimizationProfile {
  const next: OptimizationProfile = {
    ...optimizationProfile,
    updatedAt: new Date().toISOString(),
  };

  if (patch.quantization && VALID_QUANTS.has(patch.quantization)) {
    next.quantization = patch.quantization;
  }
  if (typeof patch.kvCacheEnabled === 'boolean') next.kvCacheEnabled = patch.kvCacheEnabled;
  if (typeof patch.kvCacheMaxGb === 'number' && Number.isFinite(patch.kvCacheMaxGb)) {
    next.kvCacheMaxGb = Math.max(0.25, Math.min(32, Math.round(patch.kvCacheMaxGb * 10) / 10));
  }
  if (typeof patch.continuousBatching === 'boolean') {
    next.continuousBatching = patch.continuousBatching;
  }
  if (typeof patch.maxBatchSize === 'number' && Number.isFinite(patch.maxBatchSize)) {
    next.maxBatchSize = Math.max(1, Math.min(128, Math.round(patch.maxBatchSize)));
  }
  if (typeof patch.modelCachingEnabled === 'boolean') {
    next.modelCachingEnabled = patch.modelCachingEnabled;
  }
  if (typeof patch.modelKeepAliveMinutes === 'number' && Number.isFinite(patch.modelKeepAliveMinutes)) {
    next.modelKeepAliveMinutes = Math.max(1, Math.min(240, Math.round(patch.modelKeepAliveMinutes)));
  }
  if (typeof patch.flashAttention === 'boolean') next.flashAttention = patch.flashAttention;
  if (typeof patch.gpuMemoryUtilization === 'number' && Number.isFinite(patch.gpuMemoryUtilization)) {
    next.gpuMemoryUtilization = Math.max(0.4, Math.min(0.95, Math.round(patch.gpuMemoryUtilization * 100) / 100));
  }
  if (typeof patch.cpuOffloadLayers === 'number' && Number.isFinite(patch.cpuOffloadLayers)) {
    next.cpuOffloadLayers = Math.max(0, Math.min(80, Math.round(patch.cpuOffloadLayers)));
  }
  if (typeof patch.streamingEnabled === 'boolean') next.streamingEnabled = patch.streamingEnabled;
  if (typeof patch.asyncConcurrency === 'number' && Number.isFinite(patch.asyncConcurrency)) {
    next.asyncConcurrency = Math.max(1, Math.min(64, Math.round(patch.asyncConcurrency)));
  }

  optimizationProfile = next;
  return { ...optimizationProfile };
}

export async function probeHardwareTelemetry(): Promise<HardwareTelemetrySnapshot> {
  const cpus = os.cpus();
  const totalRamGb = Math.round((os.totalmem() / 1024 ** 3) * 100) / 100;
  const freeRamGb = Math.round((os.freemem() / 1024 ** 3) * 100) / 100;
  const ramUsedGb = Math.max(0, Math.round((totalRamGb - freeRamGb) * 100) / 100);
  const ramUtilizationPct =
    totalRamGb > 0 ? Math.round((ramUsedGb / totalRamGb) * 1000) / 10 : 0;

  const gpu = await probeNvidiaGpu();

  const rawCpuModel = cpus[0]?.model?.trim() || '';
  const cpuModel =
    !rawCpuModel || rawCpuModel.toLowerCase() === 'unknown'
      ? `Linux ${os.arch()} vCPU`
      : rawCpuModel;

  return {
    timestamp: Date.now(),
    cpuModel,
    cpuCores: cpus.length || 1,
    cpuUtilizationPct: sampleCpuUtilizationPct(),
    ramUsedGb,
    ramTotalGb: totalRamGb,
    ramUtilizationPct,
    gpuAvailable: gpu.gpuAvailable,
    gpuName: gpu.gpuName,
    gpuUtilizationPct: gpu.gpuUtilizationPct,
    gpuVramUsedGb: gpu.gpuVramUsedGb,
    gpuVramTotalGb: gpu.gpuVramTotalGb,
    activeQueueLength,
    loadedModelsCached: cachedModelLoads.size,
  };
}

export async function runAutoOptimizeForHardware(): Promise<PerformanceDashboardState> {
  const hardware = await probeHardwareTelemetry();
  optimizationProfile = autoOptimizeForHardware(hardware);
  return getPerformanceDashboardState(hardware);
}

export async function getPerformanceDashboardState(
  preProbedHardware?: HardwareTelemetrySnapshot
): Promise<PerformanceDashboardState> {
  const hardware = preProbedHardware ?? (await probeHardwareTelemetry());
  const aggregates = aggregatePerformanceMetrics(samples, activeQueueLength);
  const impact = estimateOptimizationImpact(optimizationProfile, hardware);

  return {
    hardware,
    aggregates,
    optimization: { ...optimizationProfile },
    impact,
    recentSamples: samples.slice(0, 40),
  };
}
