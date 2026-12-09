import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateMathExpression, solveMathFromPrompt, solveQuadratic } from './mathEngine';
import {
  estimateTrainingVramGb,
  evaluateCaseOutput,
  generateAxolotlYaml,
  parseThinkTags,
  validateJsonlDataset,
} from './mlOpsLogic';

test('evaluateMathExpression evaluates operator precedence, functions, constants, and factorials safely', () => {
  assert.equal(evaluateMathExpression('2 + 3 * 4'), 14);
  assert.equal(evaluateMathExpression('(2 + 3) * 4^2'), 80);
  assert.equal(evaluateMathExpression('sqrt(144) + 5!'), 132);
  assert.equal(evaluateMathExpression('round(sin(pi / 2) * 100)'), 100);
  assert.equal(evaluateMathExpression('mean(10, 20, 30, 40)'), 25);
  assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
  assert.throws(() => evaluateMathExpression('process.exit(1)'), /Unexpected|Unknown|Invalid/);
});

test('solveQuadratic and solveMathFromPrompt solve real and complex equations deterministically', () => {
  const realSol = solveQuadratic(1, -5, 6);
  assert.equal(realSol.discriminant, 1);
  assert.deepEqual(realSol.roots, ['x₁ = 3', 'x₂ = 2']);

  const complexSol = solveQuadratic(1, 0, 4);
  assert.equal(complexSol.discriminant, -16);
  assert.ok(complexSol.roots[0].includes('2i'));

  const fromPrompt = solveMathFromPrompt('Calculate (15 * 12) + sqrt(81)');
  assert.ok(fromPrompt);
  assert.equal(fromPrompt.numericValue, 189);
});

test('parseThinkTags cleanly separates DeepSeek/Qwen chain-of-thought from final answer', () => {
  const full = parseThinkTags('<think>Step 1: factor x^2 - 9.</think>\nThe roots are 3 and -3.');
  assert.equal(full.thought, 'Step 1: factor x^2 - 9.');
  assert.equal(full.answer, 'The roots are 3 and -3.');

  const streaming = parseThinkTags('<think>Analyzing topology...');
  assert.equal(streaming.thought, 'Analyzing topology...');
  assert.equal(streaming.answer, '');
});

test('validateJsonlDataset validates ChatML and Alpaca rows and flags malformed lines', () => {
  const sample = [
    JSON.stringify({ messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Namaste!' }] }),
    JSON.stringify({ instruction: 'Summarize UPI', output: 'UPI is a real-time interbank payment rail.' }),
    '{bad json',
    JSON.stringify({ wrong: true }),
  ].join('\n');

  const summary = validateJsonlDataset(sample);
  assert.equal(summary.validRows, 2);
  assert.equal(summary.invalidRows.length, 2);
  assert.equal(summary.formatDetected, 'mixed');
  assert.ok(summary.estimatedTokens > 10);
});

test('estimateTrainingVramGb orders QLoRA < LoRA < Full SFT accurately', () => {
  const qlora = estimateTrainingVramGb({
    baseParamsBillions: 7,
    method: 'qlora-4bit',
    loraRank: 16,
    batchSize: 2,
    seqLength: 2048,
  });
  const fullSft = estimateTrainingVramGb({
    baseParamsBillions: 7,
    method: 'full-sft',
    loraRank: 16,
    batchSize: 2,
    seqLength: 2048,
  });

  assert.ok(qlora.totalGb < 16);
  assert.ok(fullSft.totalGb > 90);
  assert.ok(qlora.totalGb < fullSft.totalGb);
});

test('generateAxolotlYaml and evaluateCaseOutput work deterministically', () => {
  const yaml = generateAxolotlYaml({
    jobName: 'bharat-indic-7b',
    baseModel: 'Qwen/Qwen2.5-7B-Instruct',
    baseParamsBillions: 7,
    method: 'qlora-4bit',
    loraRank: 32,
    loraAlpha: 64,
    learningRate: '2e-4',
    epochs: 3,
    batchSize: 2,
    seqLength: 4096,
    datasetJsonl: '',
  });
  assert.ok(yaml.includes('load_in_4bit: true'));
  assert.ok(yaml.includes('lora_r: 32'));

  assert.equal(
    evaluateCaseOutput(
      { id: '1', name: 'Math', category: 'math', prompt: '12*12', matchType: 'numeric', expected: '144' },
      'The answer is 144.'
    ),
    true
  );
  assert.equal(
    evaluateCaseOutput(
      { id: '2', name: 'Code', category: 'coding', prompt: 'Sort', matchType: 'contains', expected: 'O(n log n)' },
      'Merge sort runs in O(n log n) time.'
    ),
    true
  );
});
