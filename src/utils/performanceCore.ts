import type {
  HardwareTelemetrySnapshot,
  OptimizationImpactEstimate,
  OptimizationProfile,
  PerformanceAggregates,
  PerformanceMetricSample,
  QuantizationScheme,
} from '../types/bharat.ts';

export const QUANTIZATION_SPECS: Record<
  QuantizationScheme,
  { vram7bGb: number; memorySavingsPct: number; speedMultiplier: number; label: string }
> = {
  FP16: { vram7bGb: 14.2, memorySavingsPct: 0, speedMultiplier: 1.0, label: 'FP16 (Full Half-Precision)' },
  Q8_0: { vram7bGb: 7.6, memorySavingsPct: 46, speedMultiplier: 1.25, label: 'Q8_0 (Near-Lossless 8-bit)' },
  Q6_K: { vram7bGb: 5.9, memorySavingsPct: 58, speedMultiplier: 1.42, label: 'Q6_K (High Fidelity 6-bit)' },
  Q4_K_M: { vram7bGb: 4.5, memorySavingsPct: 68, speedMultiplier: 1.72, label: 'Q4_K_M (Balanced 4-bit GGUF)' },
  'AWQ-4bit': { vram7bGb: 4.3, memorySavingsPct: 70, speedMultiplier: 1.95, label: 'AWQ 4-bit (vLLM GPU Kernel)' },
  'GPTQ-4bit': { vram7bGb: 4.4, memorySavingsPct: 69, speedMultiplier: 1.85, label: 'GPTQ 4-bit (Marlin GPU Kernel)' },
  NF4: { vram7bGb: 4.2, memorySavingsPct: 70, speedMultiplier: 1.55, label: 'NF4 (BitsAndBytes QLoRA)' },
};

export function createDefaultOptimizationProfile(): OptimizationProfile {
  return {
    quantization: 'Q4_K_M',
    kvCacheEnabled: true,
    kvCacheMaxGb: 2.0,
    continuousBatching: true,
    maxBatchSize: 8,
    modelCachingEnabled: true,
    modelKeepAliveMinutes: 20,
    flashAttention: true,
    gpuMemoryUtilization: 0.85,
    cpuOffloadLayers: 0,
    streamingEnabled: true,
    asyncConcurrency: 6,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Computes hardware-aware optimization recommendations and estimates VRAM + throughput impact
 * purely deterministically from the detected CPU/RAM/GPU capabilities.
 */
export function autoOptimizeForHardware(
  hw: Pick<HardwareTelemetrySnapshot, 'cpuCores' | 'ramTotalGb' | 'gpuAvailable' | 'gpuName' | 'gpuVramTotalGb'>
): OptimizationProfile {
  const now = new Date().toISOString();

  // High-VRAM GPU (>= 20 GB, e.g. RTX 4090 / A100 / L4)
  if (hw.gpuAvailable && hw.gpuVramTotalGb >= 20) {
    return {
      quantization: 'AWQ-4bit',
      kvCacheEnabled: true,
      kvCacheMaxGb: Math.min(8, Math.round(hw.gpuVramTotalGb * 0.25 * 10) / 10),
      continuousBatching: true,
      maxBatchSize: 24,
      modelCachingEnabled: true,
      modelKeepAliveMinutes: 45,
      flashAttention: true,
      gpuMemoryUtilization: 0.9,
      cpuOffloadLayers: 0,
      streamingEnabled: true,
      asyncConcurrency: 16,
      updatedAt: now,
      autoTunedFor: `${hw.gpuName || 'GPU'} (${hw.gpuVramTotalGb} GB VRAM)`,
    };
  }

  // Mid-VRAM GPU (8–19 GB, e.g. RTX 3060/4070/T4)
  if (hw.gpuAvailable && hw.gpuVramTotalGb >= 8) {
    return {
      quantization: 'Q4_K_M',
      kvCacheEnabled: true,
      kvCacheMaxGb: Math.min(3, Math.round(hw.gpuVramTotalGb * 0.2 * 10) / 10),
      continuousBatching: true,
      maxBatchSize: 8,
      modelCachingEnabled: true,
      modelKeepAliveMinutes: 25,
      flashAttention: true,
      gpuMemoryUtilization: 0.85,
      cpuOffloadLayers: hw.gpuVramTotalGb < 12 ? 8 : 0,
      streamingEnabled: true,
      asyncConcurrency: 8,
      updatedAt: now,
      autoTunedFor: `${hw.gpuName || 'GPU'} (${hw.gpuVramTotalGb} GB VRAM)`,
    };
  }

  // CPU-only or low-VRAM host
  const safeBatch = Math.max(1, Math.min(4, Math.floor(hw.cpuCores / 2)));
  return {
    quantization: 'Q4_K_M',
    kvCacheEnabled: true,
    kvCacheMaxGb: Math.max(0.5, Math.min(2.0, Math.round(hw.ramTotalGb * 0.1 * 10) / 10)),
    continuousBatching: false,
    maxBatchSize: safeBatch,
    modelCachingEnabled: true,
    modelKeepAliveMinutes: 15,
    flashAttention: false,
    gpuMemoryUtilization: 0.75,
    cpuOffloadLayers: 32,
    streamingEnabled: true,
    asyncConcurrency: Math.max(2, Math.min(8, hw.cpuCores)),
    updatedAt: now,
    autoTunedFor: `CPU-Only (${hw.cpuCores} cores, ${hw.ramTotalGb} GB RAM)`,
  };
}

export function estimateOptimizationImpact(
  profile: OptimizationProfile,
  hw: Pick<HardwareTelemetrySnapshot, 'gpuAvailable' | 'gpuVramTotalGb' | 'ramTotalGb' | 'cpuCores'>
): OptimizationImpactEstimate {
  const q = QUANTIZATION_SPECS[profile.quantization] ?? QUANTIZATION_SPECS.Q4_K_M;
  const kvOverhead = profile.kvCacheEnabled ? Math.min(2.5, profile.kvCacheMaxGb * 0.35) : 0;
  const estimatedVramGb7B = Math.round((q.vram7bGb + kvOverhead) * 10) / 10;

  let speedMult = q.speedMultiplier;
  if (profile.kvCacheEnabled) speedMult *= 1.18;
  if (profile.flashAttention && hw.gpuAvailable) speedMult *= 1.15;
  if (profile.continuousBatching && hw.gpuAvailable) speedMult *= 1.22;
  if (profile.modelCachingEnabled) speedMult *= 1.08;

  const estimatedSpeedupPct = Math.round((speedMult - 1) * 100);
  const recommendedBackend: OptimizationImpactEstimate['recommendedBackend'] =
    hw.gpuAvailable && (profile.continuousBatching || profile.quantization === 'AWQ-4bit' || profile.quantization === 'GPTQ-4bit')
      ? 'vLLM (PagedAttention)'
      : hw.gpuAvailable
      ? 'Ollama (GGUF)'
      : 'llama.cpp (CPU/Hybrid)';

  const hardwareNotes: string[] = [];
  if (!hw.gpuAvailable) {
    hardwareNotes.push(
      `No CUDA/ROCm GPU detected (${hw.cpuCores} CPU cores, ${hw.ramTotalGb} GB RAM). Use Q4_K_M GGUF weights with llama.cpp/Ollama CPU threads.`
    );
    if (profile.flashAttention) {
      hardwareNotes.push('Flash Attention requires Ampere+ GPU; automatically bypassed on CPU.');
    }
    if (profile.continuousBatching) {
      hardwareNotes.push('Continuous batching is most effective on GPU vLLM workers; CPU queues run sequentially.');
    }
  } else {
    if (estimatedVramGb7B > hw.gpuVramTotalGb * profile.gpuMemoryUtilization) {
      hardwareNotes.push(
        `Estimated 7B footprint (${estimatedVramGb7B} GB) exceeds usable VRAM budget (${(
          hw.gpuVramTotalGb * profile.gpuMemoryUtilization
        ).toFixed(1)} GB); enable CPU layer offload or Q4 quantization.`
      );
    } else {
      hardwareNotes.push(
        `7B model fits cleanly in VRAM (${estimatedVramGb7B} GB / ${hw.gpuVramTotalGb} GB) with ${q.label}.`
      );
    }
  }

  return {
    estimatedVramGb7B,
    estimatedSpeedupPct: Math.max(0, estimatedSpeedupPct),
    memorySavingsPct: q.memorySavingsPct,
    recommendedBackend,
    hardwareNotes,
  };
}

export function aggregatePerformanceMetrics(
  samples: PerformanceMetricSample[],
  currentQueueLength: number,
  windowMs = 5 * 60 * 1000
): PerformanceAggregates {
  if (samples.length === 0) {
    return {
      totalRequests: 0,
      avgTtftMs: 0,
      p95TtftMs: 0,
      avgTotalTimeMs: 0,
      avgTokensPerSecond: 0,
      avgModelLoadMs: 0,
      currentQueueLength,
      failureRatePct: 0,
      requestsPerMinute: 0,
    };
  }

  const totalRequests = samples.length;
  const failed = samples.filter((s) => s.status === 'error').length;
  const okSamples = samples.filter((s) => s.status !== 'error');
  const ttfts = okSamples.map((s) => s.ttftMs).sort((a, b) => a - b);

  const avg = (arr: number[]) =>
    arr.length === 0 ? 0 : Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10;

  const p95Idx = ttfts.length > 0 ? Math.min(ttfts.length - 1, Math.floor(ttfts.length * 0.95)) : 0;

  const now = Date.now();
  const recentWindow = samples.filter((s) => now - s.timestamp <= windowMs);
  const spanMin = Math.max(1 / 6, windowMs / 60000);
  const requestsPerMinute = Math.round((recentWindow.length / spanMin) * 10) / 10;

  return {
    totalRequests,
    avgTtftMs: avg(okSamples.map((s) => s.ttftMs)),
    p95TtftMs: ttfts[p95Idx] ?? 0,
    avgTotalTimeMs: avg(okSamples.map((s) => s.totalTimeMs)),
    avgTokensPerSecond: avg(okSamples.map((s) => s.tokensPerSecond)),
    avgModelLoadMs: avg(samples.map((s) => s.modelLoadMs)),
    currentQueueLength,
    failureRatePct: Math.round((failed / totalRequests) * 1000) / 10,
    requestsPerMinute,
  };
}

export function inspectDatasetText(
  rawContent: string,
  format: 'jsonl' | 'csv' | 'txt',
  trainRatio = 0.8,
  valRatio = 0.1
): {
  rowCount: number;
  validRows: number;
  duplicateRows: number;
  avgTokensPerRow: number;
  trainCount: number;
  valCount: number;
  testCount: number;
  sampleRows: string[];
  errors: string[];
} {
  const lines = rawContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return {
      rowCount: 0,
      validRows: 0,
      duplicateRows: 0,
      avgTokensPerRow: 0,
      trainCount: 0,
      valCount: 0,
      testCount: 0,
      sampleRows: [],
      errors: ['Dataset is empty.'],
    };
  }

  const dataLines = format === 'csv' && lines.length > 1 ? lines.slice(1) : lines;
  const seen = new Set<string>();
  const validList: string[] = [];
  const errors: string[] = [];
  let duplicateRows = 0;
  let totalTokens = 0;

  dataLines.forEach((line, idx) => {
    if (seen.has(line)) {
      duplicateRows++;
      return;
    }
    seen.add(line);

    if (format === 'jsonl') {
      try {
        const parsed = JSON.parse(line);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
          errors.push(`Row ${idx + 1}: expected JSON object.`);
          return;
        }
        validList.push(line);
        totalTokens += Math.max(1, Math.ceil(line.length / 4));
      } catch {
        errors.push(`Row ${idx + 1}: invalid JSON syntax.`);
      }
    } else if (format === 'csv') {
      const cols = line.split(',');
      if (cols.length < 2) {
        errors.push(`Row ${idx + 2}: expected at least 2 CSV columns.`);
        return;
      }
      validList.push(line);
      totalTokens += Math.max(1, Math.ceil(line.length / 4));
    } else {
      validList.push(line);
      totalTokens += Math.max(1, Math.ceil(line.length / 4));
    }
  });

  const validRows = validList.length;
  const trainCount = Math.floor(validRows * trainRatio);
  const valCount = Math.floor(validRows * valRatio);
  const testCount = Math.max(0, validRows - trainCount - valCount);

  return {
    rowCount: dataLines.length,
    validRows,
    duplicateRows,
    avgTokensPerRow: validRows > 0 ? Math.round(totalTokens / validRows) : 0,
    trainCount,
    valCount,
    testCount,
    sampleRows: validList.slice(0, 5),
    errors: errors.slice(0, 10),
  };
}
