import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregatePerformanceMetrics,
  autoOptimizeForHardware,
  estimateOptimizationImpact,
  inspectDatasetText,
} from './performanceCore.ts';

test('autoOptimizeForHardware selects AWQ + FlashAttention on 24GB GPU and Q4_K_M CPU offload on CPU-only host', () => {
  const gpuProfile = autoOptimizeForHardware({
    cpuCores: 16,
    ramTotalGb: 64,
    gpuAvailable: true,
    gpuName: 'NVIDIA RTX 4090',
    gpuVramTotalGb: 24,
  });
  assert.equal(gpuProfile.quantization, 'AWQ-4bit');
  assert.equal(gpuProfile.flashAttention, true);
  assert.equal(gpuProfile.continuousBatching, true);

  const cpuProfile = autoOptimizeForHardware({
    cpuCores: 8,
    ramTotalGb: 16,
    gpuAvailable: false,
    gpuName: null,
    gpuVramTotalGb: 0,
  });
  assert.equal(cpuProfile.quantization, 'Q4_K_M');
  assert.equal(cpuProfile.flashAttention, false);
  assert.equal(cpuProfile.continuousBatching, false);
  assert.ok(cpuProfile.cpuOffloadLayers > 0);
});

test('estimateOptimizationImpact computes lower VRAM for 4-bit than FP16 and flags CPU backend', () => {
  const hw = { gpuAvailable: false, gpuVramTotalGb: 0, ramTotalGb: 16, cpuCores: 8 };
  const fp16 = estimateOptimizationImpact(
    {
      ...autoOptimizeForHardware({ ...hw, gpuName: null }),
      quantization: 'FP16',
    },
    hw
  );
  const q4 = estimateOptimizationImpact(
    autoOptimizeForHardware({ ...hw, gpuName: null }),
    hw
  );

  assert.ok(q4.estimatedVramGb7B < fp16.estimatedVramGb7B);
  assert.equal(q4.recommendedBackend, 'llama.cpp (CPU/Hybrid)');
  assert.ok(q4.memorySavingsPct >= 65);
});

test('aggregatePerformanceMetrics calculates TTFT, TPS, failure rate, and queue depth accurately', () => {
  const now = Date.now();
  const agg = aggregatePerformanceMetrics(
    [
      {
        id: 'm1',
        timestamp: now - 2000,
        endpoint: '/api/ai/chat',
        modelId: 'bharat-local',
        engine: 'local_sovereign',
        ttftMs: 40,
        totalTimeMs: 400,
        tokensGenerated: 80,
        tokensPerSecond: 200,
        modelLoadMs: 12,
        queueDepthAtStart: 1,
        status: 'ok',
      },
      {
        id: 'm2',
        timestamp: now - 1000,
        endpoint: '/api/ai/chat',
        modelId: 'bharat-local',
        engine: 'local_sovereign',
        ttftMs: 60,
        totalTimeMs: 600,
        tokensGenerated: 120,
        tokensPerSecond: 200,
        modelLoadMs: 18,
        queueDepthAtStart: 2,
        status: 'ok',
      },
      {
        id: 'm3',
        timestamp: now - 500,
        endpoint: '/api/ai/chat',
        modelId: 'ollama',
        engine: 'ollama',
        ttftMs: 0,
        totalTimeMs: 120,
        tokensGenerated: 0,
        tokensPerSecond: 0,
        modelLoadMs: 0,
        queueDepthAtStart: 1,
        status: 'error',
        error: 'timeout',
      },
    ],
    2
  );

  assert.equal(agg.totalRequests, 3);
  assert.equal(agg.avgTtftMs, 50);
  assert.equal(agg.avgTokensPerSecond, 200);
  assert.equal(agg.currentQueueLength, 2);
  assert.equal(agg.failureRatePct, 33.3);
  assert.ok(agg.requestsPerMinute > 0);
});

test('inspectDatasetText validates JSONL, removes duplicates, and computes train/val/test split', () => {
  const sample = [
    '{"instruction":"Explain LoRA","output":"Low-Rank Adaptation freezes base weights."}',
    '{"instruction":"Explain LoRA","output":"Low-Rank Adaptation freezes base weights."}',
    '{"instruction":"Define RAG","output":"Retrieval-Augmented Generation grounds answers."}',
    '{"instruction":"Write SQL","output":"SELECT * FROM models;"}',
    'not valid json',
  ].join('\n');

  const res = inspectDatasetText(sample, 'jsonl', 0.6, 0.2);
  assert.equal(res.rowCount, 5);
  assert.equal(res.duplicateRows, 1);
  assert.equal(res.validRows, 3);
  assert.equal(res.errors.length, 1);
  assert.equal(res.trainCount + res.valCount + res.testCount, 3);
});
