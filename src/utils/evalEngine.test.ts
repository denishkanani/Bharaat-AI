import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_EVAL_DOMAINS,
  EVAL_BANK_VERSION,
  EVAL_METHODOLOGY_NOTE,
  VERSIONED_QUESTION_BANK,
  compareEvaluationReports,
  computeDomainAndOverallScores,
  extractCodeForSandbox,
  gradeEvalQuestion,
  selectQuestionsForSuite,
} from './evalEngine.ts';
import type { IntelligenceEvalReport } from '../types/bharat.ts';

test('versioned question bank provides 5 domains for Quick 5 and 15 questions for Extended Suite', () => {
  const quick5 = selectQuestionsForSuite('quick_5');
  assert.equal(quick5.length, 5);
  assert.deepEqual(
    quick5.map((q) => q.domain).sort(),
    [...ALL_EVAL_DOMAINS].sort()
  );

  const extended = selectQuestionsForSuite('extended_15');
  assert.equal(extended.length, 15);
  for (const domain of ALL_EVAL_DOMAINS) {
    assert.equal(
      extended.filter((q) => q.domain === domain).length,
      3,
      `Expected 3 questions for ${domain}`
    );
  }
  assert.match(EVAL_METHODOLOGY_NOTE, /NOT a universal intelligence score/i);
});

test('gradeEvalQuestion awards full credit on accurate reference solution and catches math/logic errors', () => {
  const mathQ = VERSIONED_QUESTION_BANK.find((q) => q.id === 'math-v1-q1')!;
  const perfectMath = gradeEvalQuestion({
    question: mathQ,
    modelResponse: mathQ.referenceSolution,
    durationMs: 120,
  });
  assert.equal(perfectMath.score, 20);
  assert.equal(perfectMath.isCorrect, true);
  assert.equal(perfectMath.detectedErrors.length, 0);

  const flawedMath = gradeEvalQuestion({
    question: mathQ,
    modelResponse: 'The posterior probability is 95% because sensitivity is 95%. The minimum is at x = 0.',
    durationMs: 80,
  });
  assert.equal(flawedMath.isCorrect, false);
  assert.ok(flawedMath.detectedErrors.some((e) => /base-rate neglect/i.test(e.message)));

  const logicQ = VERSIONED_QUESTION_BANK.find((q) => q.id === 'logic-v1-q1')!;
  const perfectLogic = gradeEvalQuestion({
    question: logicQ,
    modelResponse: logicQ.referenceSolution,
    durationMs: 110,
  });
  assert.equal(perfectLogic.score, 20);
  assert.equal(perfectLogic.detectedErrors.length, 0);

  const flawedLogic = gradeEvalQuestion({
    question: logicQ,
    modelResponse: 'Asha owns Auth and Dev owns Cache.',
    durationMs: 50,
  });
  assert.equal(flawedLogic.isCorrect, false);
  assert.ok(flawedLogic.detectedErrors.some((e) => e.category === 'logical'));
  assert.ok(flawedLogic.detectedErrors.some((e) => e.category === 'constraint'));
});

test('extractCodeForSandbox extracts python and javascript fences cleanly and combines sandbox + rubric points', () => {
  const codeQ = VERSIONED_QUESTION_BANK.find((q) => q.id === 'code-v1-q1')!;
  const extracted = extractCodeForSandbox(codeQ.referenceSolution, 'python');
  assert.ok(extracted && extracted.includes('def merge_intervals'));

  const graded = gradeEvalQuestion({
    question: codeQ,
    modelResponse: codeQ.referenceSolution,
    sandboxResult: {
      executed: true,
      language: 'python',
      runtime: 'Python 3 (Isolated -I)',
      passedTests: 5,
      totalTests: 5,
      sandboxScore: 15,
      maxSandboxPoints: 15,
      testDetails: [{ name: 'empty', passed: true, detail: 'ok' }],
      stdout: '',
      stderr: '',
      durationMs: 42,
    },
    durationMs: 90,
  });
  assert.equal(graded.score, 20);
  assert.equal(graded.gradingMethod, 'objective_sandbox');
});

test('empty or offline response scores zero honestly without fabricating points', () => {
  const sciQ = VERSIONED_QUESTION_BANK.find((q) => q.id === 'sci-v1-q1')!;
  const emptyResult = gradeEvalQuestion({
    question: sciQ,
    modelResponse: '   ',
    durationMs: 10,
  });
  assert.equal(emptyResult.score, 0);
  assert.equal(emptyResult.isCorrect, false);
  assert.equal(emptyResult.gradingMethod, 'not_executed');
  assert.equal(emptyResult.detectedErrors[0]?.category, 'missing');
});

test('computeDomainAndOverallScores normalizes Extended 15-question suite to 100 pts and compares models accurately', () => {
  const extended = selectQuestionsForSuite('extended_15');
  const resultsA = extended.map((q) =>
    gradeEvalQuestion({
      question: q,
      modelResponse: q.referenceSolution,
      sandboxResult: q.sandbox
        ? {
            executed: true,
            language: q.sandbox.language,
            runtime: 'sandbox',
            passedTests: 4,
            totalTests: 4,
            sandboxScore: q.sandbox.maxSandboxPoints,
            maxSandboxPoints: q.sandbox.maxSandboxPoints,
            testDetails: [],
            stdout: '',
            stderr: '',
            durationMs: 20,
          }
        : undefined,
      durationMs: 50,
    })
  );
  const aggA = computeDomainAndOverallScores(resultsA);
  assert.equal(aggA.overallScore, 100);
  assert.equal(aggA.maxScore, 100);
  assert.equal(aggA.correctCount, 15);

  const reportA: IntelligenceEvalReport = {
    id: 'r-a',
    modelName: 'qwen2.5:7b',
    modelVersion: 'v1.0',
    provider: 'submitted_audit',
    suiteType: 'extended_15',
    suiteName: 'Extended 15',
    bankVersion: EVAL_BANK_VERSION,
    trigger: 'manual',
    executionMode: 'submitted_answers',
    status: 'completed',
    evaluatedAt: Date.now() - 1000,
    durationMs: 1500,
    tokensPerSec: 32,
    peakRamGb: 6.2,
    peakVramGb: null,
    gpuName: 'CPU Only',
    ...aggA,
    totalQuestions: 15,
    questionResults: resultsA,
    errorAnalysis: [],
    methodologyNote: EVAL_METHODOLOGY_NOTE,
  };

  const reportB: IntelligenceEvalReport = {
    ...reportA,
    id: 'r-b',
    modelName: 'deepseek-r1:7b',
    overallScore: 84,
    tokensPerSec: 40,
    peakRamGb: 7.0,
    domainScores: reportA.domainScores.map((d) =>
      d.domain === 'mathematics' ? { ...d, score: 4 } : d
    ),
  };

  const cmp = compareEvaluationReports(reportA, reportB);
  assert.equal(cmp.overallDelta, -16);
  assert.equal(cmp.speedDelta, 8);
  assert.equal(cmp.domainRows.find((r) => r.domain === 'mathematics')?.delta, -16);
});
