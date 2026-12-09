import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIVERSAL_DOMAINS,
  UNIVERSAL_MASTER_SYSTEM_PROMPT,
  analyzeUserQuestion,
  disambiguatePrompt,
  evaluateRealTimeAccuracyGuard,
  filterAndRankSearchSources,
} from './universalUnderstanding';

test('supports all 25 required universal knowledge domains', () => {
  assert.equal(UNIVERSAL_DOMAINS.length, 25);
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('Never invent facts'));
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('Apple'));
});

test('disambiguates Apple (company vs fruit vs genuinely ambiguous)', () => {
  const company = disambiguatePrompt('What was Apple revenue and iPhone strategy?');
  assert.equal(company.needsClarification, false);
  assert.equal(company.resolvedMeaning, 'Apple Inc. (Technology Company)');
  assert.equal(company.domainOverride, 'Technology');

  const fruit = disambiguatePrompt('How many calories and fiber are in an apple fruit?');
  assert.equal(fruit.needsClarification, false);
  assert.equal(fruit.resolvedMeaning, 'Apple (Fruit)');
  assert.equal(fruit.domainOverride, 'Healthcare');

  const ambiguous = disambiguatePrompt('Tell me about Apple');
  assert.equal(ambiguous.needsClarification, true);
  assert.ok(ambiguous.clarificationQuestion?.includes('Apple Inc.'));
  assert.ok(ambiguous.clarificationQuestion?.includes('fruit'));

  // Follow-up resolution after clarification
  const followUp = disambiguatePrompt('The fruit', [
    { role: 'user', content: 'Tell me about Apple' },
    { role: 'assistant', content: ambiguous.clarificationQuestion! },
  ]);
  assert.equal(followUp.needsClarification, false);
  assert.equal(followUp.resolvedMeaning, 'Apple (Fruit)');
});

test('disambiguates Python (programming vs snake) and Java (programming vs island) and NIFTY', () => {
  const pySnake = analyzeUserQuestion('How big can a python snake grow in the wild?');
  assert.equal(pySnake.domain, 'Science');
  assert.notEqual(pySnake.intent, 'coding');
  assert.equal(pySnake.disambiguation.resolvedMeaning, 'Python (Snake / Reptile)');

  const pyCode = analyzeUserQuestion('Write a Python function to reverse a string');
  assert.equal(pyCode.domain, 'Programming');
  assert.equal(pyCode.intent, 'coding');
  assert.equal(pyCode.disambiguation.resolvedMeaning, 'Python (Programming Language)');

  const javaIsland = analyzeUserQuestion('Where is Java island located in Indonesia?');
  assert.equal(javaIsland.domain, 'Geography');
  assert.notEqual(javaIsland.intent, 'coding');
  assert.equal(javaIsland.disambiguation.resolvedMeaning, 'Java (Island in Indonesia)');

  const niftyIndex = analyzeUserQuestion('How does the NIFTY 50 stock market index work?');
  assert.equal(niftyIndex.domain, 'Finance');
  assert.equal(niftyIndex.disambiguation.resolvedMeaning, 'NIFTY 50 (NSE India Stock Market Index)');
});

test('intelligent search filter removes duplicates, wrong-sense results, and off-topic arXiv papers', () => {
  const analysis = analyzeUserQuestion('Health benefits of eating an apple fruit');
  const report = filterAndRankSearchSources(
    [
      {
        title: 'Apple — Wikipedia',
        uri: 'https://en.wikipedia.org/wiki/Apple',
        snippet: 'An apple is a round, edible fruit produced by an apple tree rich in fiber and vitamin C.',
        provider: 'Wikipedia',
      },
      {
        title: 'Apple — Wikipedia',
        uri: 'https://en.wikipedia.org/wiki/Apple#nutrition',
        snippet: 'Duplicate URL with hash.',
        provider: 'Wikipedia',
      },
      {
        title: 'Apple Inc. — Wikipedia',
        uri: 'https://en.wikipedia.org/wiki/Apple_Inc.',
        snippet: 'Apple Inc. is an American technology company headquartered in Cupertino known for iPhone and MacBook.',
        provider: 'Wikipedia',
      },
      {
        title: 'Deep Neural Apple Sorting in Robotics — arXiv',
        uri: 'https://arxiv.org/abs/2401.00001',
        snippet: 'Robotic arm sorting study.',
        provider: 'arXiv Open Science',
      },
      {
        title: 'Quantum Chromodynamics Lattice — Wikipedia',
        uri: 'https://en.wikipedia.org/wiki/Quantum_chromodynamics',
        snippet: 'Completely unrelated physics article.',
        provider: 'Wikipedia',
      },
    ],
    analysis,
    5
  );

  assert.equal(report.verifiedSources.length, 1);
  assert.equal(report.verifiedSources[0].title, 'Apple — Wikipedia');
  assert.equal(report.duplicateCount, 1);
  assert.equal(report.removedCount, 3);
});

test('real-time accuracy guard refuses fabricated live numbers when no live feed is connected', () => {
  const analysis = analyzeUserQuestion(
    'What is the current live NIFTY 50 price right now?',
    [],
    [],
    new Date('2026-12-08T11:00:00Z')
  );
  assert.equal(analysis.requiresCurrentInfo, true);
  assert.equal(analysis.realTimeContext.currentDateIso, '2026-12-08');
  assert.ok(analysis.realTimeContext.matchedTriggers.includes('live'));

  const guard = evaluateRealTimeAccuracyGuard(analysis, [
    {
      title: 'NIFTY 50 — Wikipedia',
      uri: 'https://en.wikipedia.org/wiki/NIFTY_50',
      snippet: 'The NIFTY 50 is a benchmark Indian stock market index.',
      provider: 'Wikipedia',
      relevanceScore: 0.9,
      credibility: 'high',
      lastUpdated: '2026-11-15',
      freshness: 'recent',
    },
  ]);

  assert.equal(guard.requiresLiveFeed, true);
  assert.equal(guard.hasLiveData, false);
  assert.equal(guard.freshnessStatus, 'unavailable');
  assert.ok(guard.honestNotice?.includes('December 8, 2026'));
  assert.ok(guard.honestNotice?.includes('2026-11-15'));
  assert.ok(guard.honestNotice?.includes('not fabricate'));
});

test('Sections 6-10: real-time triggers, intelligent tool selection without unnecessary tools, visual intent, and reasoning modes', () => {
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('6. REAL-TIME INFORMATION'));
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('7. INTELLIGENT TOOL SELECTION'));
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('8. IMAGE & VISUAL INTELLIGENCE'));
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('9. ADVANCED REASONING'));
  assert.ok(UNIVERSAL_MASTER_SYSTEM_PROMPT.includes('10. RESPONSE QUALITY'));

  // Greeting selects ZERO unnecessary tools
  const greeting = analyzeUserQuestion('Hello there!');
  assert.equal(greeting.selectedTools.length, 0);

  // Chart request selects data_chart visual intent and avoids unnecessary web search
  const chartReq = analyzeUserQuestion('Plot a bar chart of Q1 100, Q2 150, Q3 200');
  assert.equal(chartReq.visualIntent, 'data_chart');
  assert.equal(chartReq.selectedTools.some((t) => t.tool === 'web_search'), false);

  // Picture request selects retrieve_image + web_search
  const imgReq = analyzeUserQuestion('Show me a picture of the Taj Mahal');
  assert.equal(imgReq.visualIntent, 'retrieve_image');
  assert.equal(imgReq.selectedTools.some((t) => t.tool === 'web_search'), true);

  // Original image generation selects generate_image + image_generation tool
  const genReq = analyzeUserQuestion('Generate an original image of a futuristic library');
  assert.equal(genReq.visualIntent, 'generate_image');
  assert.equal(genReq.selectedTools.some((t) => t.tool === 'image_generation'), true);

  // Technical root-cause debugging
  const debugReq = analyzeUserQuestion('Why am I getting a CORS error in my React fetch request?');
  assert.equal(debugReq.reasoningMode, 'technical_root_cause');

  // Uploaded image & audio attachments trigger image_understanding and audio_processing
  const multimodal = analyzeUserQuestion('Analyze these uploads', [], [
    { kind: 'image', mimeType: 'image/png', name: 'diagram.png' },
    { kind: 'audio', mimeType: 'audio/wav', name: 'voice.wav' },
  ]);
  assert.equal(multimodal.selectedTools.some((t) => t.tool === 'image_understanding'), true);
  assert.equal(multimodal.selectedTools.some((t) => t.tool === 'audio_processing'), true);
});

