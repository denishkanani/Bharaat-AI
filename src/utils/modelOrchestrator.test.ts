import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeProjectFiles,
  buildSrtContent,
  buildVerifiableReasoningSummary,
  OPEN_WEIGHT_ECOSYSTEM_CATALOG,
  orchestrateModelRoute,
  redactPrivateChainOfThought,
  verifyLogicalStatement,
} from './modelOrchestrator';

test('OPEN_WEIGHT_ECOSYSTEM_CATALOG includes Qwen, Llama, Mistral, Gemma, and DeepSeek families', () => {
  const families = new Set(OPEN_WEIGHT_ECOSYSTEM_CATALOG.map((m) => m.family));
  assert.ok(families.has('Qwen'));
  assert.ok(families.has('Llama'));
  assert.ok(families.has('Mistral'));
  assert.ok(families.has('Gemma'));
  assert.ok(families.has('DeepSeek'));
});

test('orchestrateModelRoute routes coding, vision, and reasoning tasks to matching installed local models', () => {
  const installed = [
    { name: 'qwen2.5-coder:7b', provider: 'ollama' as const },
    { name: 'llama3.2-vision:11b', provider: 'ollama' as const },
    { name: 'deepseek-r1:14b', provider: 'ollama' as const },
  ];

  const codeRoute = orchestrateModelRoute({
    prompt: 'Debug this Python binary search function and write unit tests',
    installedModels: installed,
  });
  assert.equal(codeRoute.domain, 'coding');
  assert.equal(codeRoute.selectedModel, 'qwen2.5-coder:7b');
  assert.equal(codeRoute.matchedInstalled, true);

  const visionRoute = orchestrateModelRoute({
    prompt: 'Compare these two architecture diagrams and run OCR',
    hasImages: true,
    installedModels: installed,
  });
  assert.equal(visionRoute.domain, 'vision');
  assert.equal(visionRoute.selectedModel, 'llama3.2-vision:11b');

  const reasonRoute = orchestrateModelRoute({
    prompt: 'Prove why the quadratic equation has two distinct roots',
    installedModels: installed,
  });
  assert.equal(reasonRoute.domain, 'reasoning');
  assert.equal(reasonRoute.selectedModel, 'deepseek-r1:14b');
});

test('redactPrivateChainOfThought strips closed and unclosed <think> blocks completely', () => {
  const closed = redactPrivateChainOfThought(
    '<think>Private scratchpad token 12345</think>\nFinal concise answer: 42.'
  );
  assert.equal(closed.cleanAnswer, 'Final concise answer: 42.');
  assert.equal(closed.redactedBlockCount, 1);
  assert.ok(!closed.cleanAnswer.includes('Private scratchpad'));

  const unclosed = redactPrivateChainOfThought('Visible intro <think>hidden streaming thought');
  assert.equal(unclosed.cleanAnswer, 'Visible intro');
  assert.equal(unclosed.redactedBlockCount, 1);
});

test('verifyLogicalStatement and buildVerifiableReasoningSummary produce concise verifiable checks', () => {
  const logic = verifyLogicalStatement(
    'All servers in Rack A run Linux. Node-7 is in Rack A. Does Node-7 run Linux?'
  );
  assert.equal(logic.detected, true);
  assert.ok(logic.conclusion.includes('Node-7'));
  assert.ok(logic.verificationSteps.length >= 3);

  const summary = buildVerifiableReasoningSummary({
    domain: 'reasoning',
    logicSteps: logic.verificationSteps,
    privateCoTRedacted: true,
  });
  assert.equal(summary.selfVerified, true);
  assert.equal(summary.privateCoTRedacted, true);
});

test('analyzeProjectFiles extracts functions, classes, SQL tables, and flags unsafe eval()', () => {
  const report = analyzeProjectFiles([
    {
      path: 'app.py',
      language: 'python',
      content: 'class Engine:\n    pass\n\ndef run_calc(x):\n    return eval(x)\n',
    },
    {
      path: 'schema.sql',
      language: 'sql',
      content: 'CREATE TABLE metrics (id INT, value REAL);\n',
    },
  ]);

  assert.equal(report.fileCount, 2);
  assert.ok(report.symbols.some((s) => s.name === 'Engine' && s.kind === 'class'));
  assert.ok(report.symbols.some((s) => s.name === 'run_calc' && s.kind === 'function'));
  assert.ok(report.symbols.some((s) => s.name === 'metrics' && s.kind === 'table'));
  assert.ok(report.findings.some((f) => f.severity === 'warn' && f.message.includes('eval')));
});

test('buildSrtContent formats SubRip timestamps accurately', () => {
  const srt = buildSrtContent([
    { startSec: 0, endSec: 2.5, text: 'Welcome to Bharat AI.' },
    { startSec: 2.5, endSec: 5.75, text: 'Fully local FFmpeg video editing.' },
  ]);
  assert.ok(srt.includes('1\n00:00:00,000 --> 00:00:02,500\nWelcome to Bharat AI.'));
  assert.ok(srt.includes('2\n00:00:02,500 --> 00:00:05,750\nFully local FFmpeg video editing.'));
});
