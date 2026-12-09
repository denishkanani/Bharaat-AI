import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBuiltinLocalAnswer } from './localBuiltinResponder.ts';

test('generateBuiltinLocalAnswer solves coding prompts and executes code in isolated sandbox', async () => {
  const res = await generateBuiltinLocalAnswer({
    prompt: 'Write a Python function for Fibonacci numbers',
    taskType: 'coding',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });

  assert.ok(res.markdown.includes('def fibonacci'));
  assert.ok(res.executedCodeOutput?.includes('0, 1, 1, 2, 3, 5, 8, 13, 21, 34'));
  assert.ok(res.engineLabel.includes('Local Sovereign Engine'));
});

test('generateBuiltinLocalAnswer writes natural emails instead of triggering Python code', async () => {
  const res = await generateBuiltinLocalAnswer({
    prompt: 'Write an email to my manager asking for sick leave tomorrow',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });

  assert.ok(res.markdown.includes('Subject:'));
  assert.ok(res.markdown.toLowerCase().includes('leave'));
  assert.ok(!res.markdown.includes('def run_pipeline'));
});

test('generateBuiltinLocalAnswer supports multi-turn follow-up summarization and polite replies', async () => {
  const shorter = await generateBuiltinLocalAnswer({
    prompt: 'Make it shorter',
    taskType: 'text_general',
    conversationHistory: [
      { role: 'user', content: 'Explain RAG' },
      {
        role: 'assistant',
        content:
          'Retrieval-Augmented Generation retrieves relevant passages from your private documents before generating a grounded answer. First, documents are cleaned and split into overlapping chunks. Next, chunks are embedded into vector space and stored in PostgreSQL or FAISS. Finally, top passages are reranked and cited inline so responses stay verifiable and accurate.',
      },
    ],
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });

  assert.ok(shorter.markdown.toLowerCase().includes('shorter version'));
  assert.ok(shorter.markdown.includes('Retrieval-Augmented Generation'));

  const thanks = await generateBuiltinLocalAnswer({
    prompt: 'Thanks!',
    taskType: 'text_general',
    conversationHistory: [{ role: 'user', content: 'Explain RAG' }],
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(thanks.markdown.toLowerCase().includes('welcome'));
});

test('generateBuiltinLocalAnswer answers greetings and technical AI questions directly', async () => {
  const greeting = await generateBuiltinLocalAnswer({
    prompt: 'Hello, what can you do?',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(greeting.markdown.includes('Bharat AI'));
  assert.ok(greeting.markdown.length > 80);

  const lora = await generateBuiltinLocalAnswer({
    prompt: 'Compare LoRA vs QLoRA fine-tuning',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(lora.markdown.includes('QLoRA'));
  assert.ok(lora.markdown.includes('NF4'));
});

test('generateBuiltinLocalAnswer includes deterministic math and CSV attachment profiling', async () => {
  const res = await generateBuiltinLocalAnswer({
    prompt: 'Analyze this CSV and verify 12 * 8',
    taskType: 'math_reasoning',
    attachments: [
      {
        name: 'metrics.csv',
        kind: 'code',
        mimeType: 'text/csv',
        data: 'node,latency_ms\na,12\nb,14\nc,15\nd,13\ne,120',
      },
    ],
    mathResult: { expression: '12 * 8', formattedAnswer: '96' },
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });

  assert.ok(res.markdown.includes('96'));
  assert.ok(res.markdown.includes('Attached Dataset Analysis'));
  assert.ok(res.markdown.includes('latency_ms'));
});

test('generateBuiltinLocalAnswer asks 1 short clarification for bare ambiguous terms and avoids cross-domain coding misrouting', async () => {
  const appleAsk = await generateBuiltinLocalAnswer({
    prompt: 'Tell me about Apple',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(appleAsk.markdown.includes('Apple Inc.'));
  assert.ok(appleAsk.markdown.includes('fruit'));

  const snake = await generateBuiltinLocalAnswer({
    prompt: 'How big is a python snake in the wild?',
    taskType: 'coding', // Even if router guessed coding from the word "python"
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(!snake.markdown.includes('def '));
  assert.ok(!snake.markdown.includes('run_pipeline'));
  assert.equal(snake.analysis?.disambiguation.resolvedMeaning, 'Python (Snake / Reptile)');
});

test('generateBuiltinLocalAnswer honestly discloses unavailable live market prices instead of fabricating numbers', async () => {
  const res = await generateBuiltinLocalAnswer({
    prompt: 'What is the current live NIFTY 50 price right now?',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(res.markdown.toLowerCase().includes('not fabricate'));
  assert.ok(res.markdown.includes('Checked on '));
  assert.equal(res.analysis?.domain, 'Finance');
});

test('generateBuiltinLocalAnswer builds verified charts from user data and refuses to fabricate charts without data', async () => {
  const withData = await generateBuiltinLocalAnswer({
    prompt: 'Create a bar chart of quarterly revenue: Q1 120, Q2 155, Q3 190, Q4 245',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(withData.visualAssets && withData.visualAssets.length === 1);
  assert.equal(withData.visualAssets[0].kind, 'chart');
  assert.equal(withData.visualAssets[0].data?.length, 4);
  assert.ok(withData.markdown.includes('Q4'));
  assert.ok(withData.toolSteps?.some((s) => s.tool === 'chart_builder' && s.status === 'ok'));

  const noData = await generateBuiltinLocalAnswer({
    prompt: 'Draw a bar chart of live gold prices this week',
    taskType: 'text_general',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.equal(noData.visualAssets, undefined);
  assert.ok(noData.markdown.toLowerCase().includes('never fabricate'));
});

test('generateBuiltinLocalAnswer honestly discloses offline image generation, computes step-by-step stats, and gives root-cause debugging', async () => {
  const genImg = await generateBuiltinLocalAnswer({
    prompt: 'Generate an original image of a mountain sunrise',
    taskType: 'image_generation',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(genImg.markdown.includes('ComfyUI'));
  assert.ok(genImg.markdown.toLowerCase().includes('cannot generate'));

  const stats = await generateBuiltinLocalAnswer({
    prompt: 'Calculate the mean, median, and standard deviation of 10, 20, 30, 40, 50',
    taskType: 'math_reasoning',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(stats.markdown.includes('Step-by-Step Statistical Solution'));
  assert.ok(stats.markdown.includes('30'));
  assert.ok(stats.markdown.includes('14.1421'));

  const cors = await generateBuiltinLocalAnswer({
    prompt: 'How do I fix a CORS Access-Control-Allow-Origin error in my API?',
    taskType: 'coding',
    mathResult: null,
    logicResult: { detected: false, conclusion: '', verificationSteps: [] },
    sources: [],
    allowOpenLookup: false,
  });
  assert.ok(cors.markdown.includes('Root Cause'));
  assert.ok(cors.markdown.includes('Practical Solution'));
  assert.ok(cors.markdown.includes('Verification'));
});


