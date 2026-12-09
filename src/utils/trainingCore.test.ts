import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PREPROCESS_CONFIG,
  SEED_EMBEDDING_DATASET,
  SEED_PRETRAINED_FINETUNE_DATASET,
  SEED_SCRATCH_NN_DATASET,
  checkTrainingFeasibility,
  deterministicSplit,
  generateAccelerateConfigYaml,
  generatePipelineScript,
  prepareTrainingDataset,
} from './trainingCore.ts';
import type { TrainingHardwareRuntime, TrainingJobConfig } from '../types/bharat.ts';

const MOCK_CPU_RUNTIME: Pick<
  TrainingHardwareRuntime,
  'hasNvidiaGpu' | 'vramTotalGb' | 'totalRamGb' | 'packages' | 'trainerWorkerConfigured'
> = {
  hasNvidiaGpu: false,
  vramTotalGb: 0,
  totalRamGb: 16,
  packages: {
    torch: null,
    transformers: null,
    datasets: null,
    peft: null,
    accelerate: null,
    bitsandbytes: null,
  },
  trainerWorkerConfigured: false,
};

test('prepareTrainingDataset validates, deduplicates, tokenizes, and deterministically splits all 3 pipelines', () => {
  // Append an exact duplicate row to Scratch NN dataset
  const firstLine = SEED_SCRATCH_NN_DATASET.split('\n')[0];
  const withDup = `${SEED_SCRATCH_NN_DATASET}\n${firstLine}\n{bad-json`;
  const scratchRes = prepareTrainingDataset({
    pipeline: 'scratch_nn',
    datasetName: 'scratch.jsonl',
    rawText: withDup,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  });

  assert.equal(scratchRes.summary.removedDuplicates, 1);
  assert.equal(scratchRes.summary.invalidIssues.length, 1);
  assert.equal(scratchRes.summary.validRowCount, 24);
  assert.equal(
    scratchRes.summary.splitCounts.train +
      scratchRes.summary.splitCounts.val +
      scratchRes.summary.splitCounts.test,
    24
  );
  assert.deepEqual(scratchRes.summary.labelClasses, ['coding', 'math_science', 'operations']);
  assert.ok(scratchRes.summary.tokenizerStats.vocabSize > 30);

  // Re-running with same seed produces identical hash and split
  const scratchRes2 = prepareTrainingDataset({
    pipeline: 'scratch_nn',
    datasetName: 'scratch.jsonl',
    rawText: withDup,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  });
  assert.equal(scratchRes.summary.datasetHash, scratchRes2.summary.datasetHash);
  assert.deepEqual(scratchRes.splits.test, scratchRes2.splits.test);

  // Custom Embedding dataset (anchor/positive/negative)
  const embRes = prepareTrainingDataset({
    pipeline: 'custom_embedding',
    datasetName: 'pairs.jsonl',
    rawText: SEED_EMBEDDING_DATASET,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  });
  assert.equal(embRes.summary.validRowCount, 12);
  assert.equal(embRes.summary.invalidIssues.length, 0);

  // Pretrained LLM & Multimodal dataset
  const ftRes = prepareTrainingDataset({
    pipeline: 'pretrained_finetune',
    datasetName: 'multimodal.jsonl',
    rawText: SEED_PRETRAINED_FINETUNE_DATASET,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  });
  assert.equal(ftRes.summary.validRowCount, 8);
  assert.equal(ftRes.summary.invalidIssues.length, 0);
});

test('prepareTrainingDataset supports CSV uploads for Scratch NN and Embedding datasets', () => {
  const csv = [
    'text,label',
    '"Implement Dijkstra shortest path in Python",coding',
    '"Prove Pythagorean theorem using similar triangles",math',
    '"Plan quarterly GPU cluster failover budget",ops',
    '"Debug React hooks stale closure bug",coding',
  ].join('\n');

  const res = prepareTrainingDataset({
    pipeline: 'scratch_nn',
    datasetName: 'upload.csv',
    rawText: csv,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  });
  assert.equal(res.summary.validRowCount, 4);
  assert.equal(res.summary.invalidIssues.length, 0);
});

test('deterministicSplit preserves all items and respects fixed seed reproducibility', () => {
  const arr = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const s1 = deterministicSplit(arr, { trainRatio: 0.7, valRatio: 0.15, testRatio: 0.15 }, 99);
  const s2 = deterministicSplit(arr, { trainRatio: 0.7, valRatio: 0.15, testRatio: 0.15 }, 99);
  assert.deepEqual(s1, s2);
  assert.equal(s1.train.length + s1.val.length + s1.test.length, 10);
});

test('checkTrainingFeasibility enforces Frontier-Scale Guardrail on oversized foundation or 70B Full SFT runs', () => {
  const prepared = prepareTrainingDataset({
    pipeline: 'scratch_nn',
    datasetName: 'tiny.jsonl',
    rawText: SEED_SCRATCH_NN_DATASET,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  }).summary;

  // Attempt 70B foundation training from scratch -> MUST BE BLOCKED
  const frontierScratch = checkTrainingFeasibility({
    config: {
      pipeline: 'scratch_nn',
      acceleratorPreference: 'auto_gpu_with_cpu_fallback',
      baseParamsBillions: 70,
      batchSize: 4,
      maxSeqLength: 2048,
    },
    dataset: prepared,
    runtime: MOCK_CPU_RUNTIME,
  });
  assert.equal(frontierScratch.allowed, false);
  assert.equal(frontierScratch.severity, 'blocked_frontier_scale');
  assert.match(frontierScratch.blockedReason ?? '', /distributed multi-node GPU cluster/i);

  // Attempt 70B Full SFT on CPU -> MUST BE BLOCKED
  const oversizedFullSft = checkTrainingFeasibility({
    config: {
      pipeline: 'pretrained_finetune',
      acceleratorPreference: 'auto_gpu_with_cpu_fallback',
      baseModel: 'meta-llama/Llama-3.3-70B-Instruct',
      baseParamsBillions: 70,
      adapterMethod: 'full-sft',
      loraRank: 16,
      batchSize: 2,
      maxSeqLength: 2048,
    },
    dataset: prepared,
    runtime: MOCK_CPU_RUNTIME,
  });
  assert.equal(oversizedFullSft.allowed, false);
  assert.equal(oversizedFullSft.severity, 'blocked_frontier_scale');

  // Compact Scratch NN on CPU Fallback -> ALLOWED
  const compactScratch = checkTrainingFeasibility({
    config: {
      pipeline: 'scratch_nn',
      acceleratorPreference: 'auto_gpu_with_cpu_fallback',
      baseParamsBillions: 0.001,
      hiddenDim: 48,
      batchSize: 4,
      maxSeqLength: 256,
    },
    dataset: prepared,
    runtime: MOCK_CPU_RUNTIME,
  });
  assert.equal(compactScratch.allowed, true);
});

test('script generators output PyTorch, Hugging Face Transformers, Datasets, PEFT, QLoRA, and Accelerate code', () => {
  const baseCfg: TrainingJobConfig = {
    experimentName: 'bharat-vlm-qlora',
    modelVersion: 'v1.0.0',
    pipeline: 'pretrained_finetune',
    seed: 42,
    acceleratorPreference: 'auto_gpu_with_cpu_fallback',
    epochs: 3,
    batchSize: 2,
    learningRate: 0.0002,
    weightDecay: 0.01,
    warmupRatio: 0.05,
    maxSeqLength: 2048,
    checkpointEveryEpoch: true,
    baseModel: 'Qwen/Qwen2.5-VL-7B-Instruct',
    baseParamsBillions: 7,
    modality: 'multimodal_vision',
    adapterMethod: 'qlora-4bit',
    loraRank: 16,
    loraAlpha: 32,
    bf16: true,
    gradientCheckpointing: true,
    useAccelerate: true,
    datasetName: 'multimodal.jsonl',
    rawDatasetText: SEED_PRETRAINED_FINETUNE_DATASET,
    preprocess: DEFAULT_PREPROCESS_CONFIG,
  };

  const peftScript = generatePipelineScript(baseCfg);
  assert.match(peftScript, /from transformers import/);
  assert.match(peftScript, /AutoModelForImageTextToText/);
  assert.match(peftScript, /from peft import LoraConfig/);
  assert.match(peftScript, /from datasets import load_dataset/);
  assert.match(peftScript, /from accelerate import Accelerator/);
  assert.match(peftScript, /load_in_4bit=True/);

  const embScript = generatePipelineScript({ ...baseCfg, pipeline: 'custom_embedding' });
  assert.match(embScript, /infonce_loss/);
  assert.match(embScript, /AutoModel\.from_pretrained/);

  const scratchScript = generatePipelineScript({ ...baseCfg, pipeline: 'scratch_nn' });
  assert.match(scratchScript, /class BharatScratchClassifier/);
  assert.match(scratchScript, /Accelerator/);

  const accelYaml = generateAccelerateConfigYaml(baseCfg);
  assert.match(accelYaml, /compute_environment: LOCAL_MACHINE/);
});
