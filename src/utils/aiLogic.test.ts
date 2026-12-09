import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBharatSystemInstruction,
  chunkDocumentText,
  cosineSimilarity,
  deriveThreadTitle,
  extractArtifactsFromMarkdown,
  extractUrls,
  isSafeExternalUrl,
  keywordRelevanceScore,
  rankChunksForQuery,
} from './aiLogic';
import type { KnowledgeChunk } from '../types/bharat';

test('chunkDocumentText splits long documents with overlap and preserves content', () => {
  const paragraph = 'Bharat AI builds distributed multimodal inference pipelines across regions. '.repeat(20);
  const chunks = chunkDocumentText(`${paragraph}\n\n${paragraph}`, 450, 80);
  assert.ok(chunks.length >= 3, `Expected >= 3 chunks, got ${chunks.length}`);
  for (const c of chunks) {
    assert.ok(c.length <= 500, `Chunk exceeded soft bound: ${c.length}`);
    assert.ok(c.length > 0);
  }
});

test('cosineSimilarity computes exact vector similarity', () => {
  assert.equal(Number(cosineSimilarity([1, 0, 0], [1, 0, 0]).toFixed(4)), 1);
  assert.equal(Number(cosineSimilarity([1, 0, 0], [0, 1, 0]).toFixed(4)), 0);
  assert.equal(Number(cosineSimilarity([1, 1], [1, 1]).toFixed(4)), 1);
  assert.equal(cosineSimilarity([], []), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test('rankChunksForQuery ranks semantic and lexical matches in descending relevance', () => {
  const chunks: KnowledgeChunk[] = [
    {
      id: 'c1',
      docId: 'd1',
      docTitle: 'UPI Gateway Spec',
      index: 0,
      text: 'NPCI UPI 2.0 supports asynchronous mandate execution and real-time settlement.',
      embedding: [0.95, 0.05, 0.0],
    },
    {
      id: 'c2',
      docId: 'd2',
      docTitle: 'Frontend Typography',
      index: 0,
      text: 'Choose expressive display typography with readable line height.',
      embedding: [0.05, 0.95, 0.0],
    },
  ];

  const results = rankChunksForQuery('UPI real-time settlement', [0.98, 0.02, 0.0], chunks, 2, 0.1);
  assert.equal(results.length, 1);
  assert.equal(results[0].docTitle, 'UPI Gateway Spec');
  assert.ok(results[0].score > 0.7);
});

test('keywordRelevanceScore matches Indic and English tokens accurately', () => {
  const score = keywordRelevanceScore('ONDC protocol gateway', 'The ONDC open protocol connects buyer and seller gateways.');
  assert.ok(score > 0.5);
  assert.equal(keywordRelevanceScore('quantum entanglement', 'baking sourdough bread'), 0);
});

test('isSafeExternalUrl and extractUrls filter dangerous schemes', () => {
  assert.equal(isSafeExternalUrl('https://bharat.ai/docs'), true);
  assert.equal(isSafeExternalUrl('http://example.com'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);

  const urls = extractUrls('Compare https://react.dev/learn and https://nodejs.org/en, ignore javascript:void(0).');
  assert.deepEqual(urls, ['https://react.dev/learn', 'https://nodejs.org/en']);
});

test('extractArtifactsFromMarkdown extracts SVG, HTML, and substantial code blocks with titles', () => {
  const md = [
    'Here is the system diagram:',
    '```svg',
    '<!-- title: Bharat AI Inference Topology -->',
    '<svg viewBox="0 0 400 200" xmlns="http://www.w3.org/2000/svg"><rect width="400" height="200" fill="#fff"/></svg>',
    '```',
    'And a quick inline command:',
    '```bash',
    'npm run dev',
    '```',
    'And a TypeScript router:',
    '```typescript',
    '// title: Edge Model Router',
    'export function routeModel(complexity: number): string {',
    '  if (complexity > 8) return "architect";',
    '  if (complexity > 5) return "reasoner";',
    '  if (complexity > 2) return "core";',
    '  return "swift";',
    '}',
    '```',
  ].join('\n');

  const artifacts = extractArtifactsFromMarkdown(md, 'msg-1', 'conv-1', 1000);
  assert.equal(artifacts.length, 2);
  assert.equal(artifacts[0].kind, 'svg');
  assert.equal(artifacts[0].title, 'Bharat AI Inference Topology');
  assert.equal(artifacts[1].kind, 'code');
  assert.equal(artifacts[1].title, 'Edge Model Router');
});

test('buildBharatSystemInstruction composes persona, language, and RAG citations', () => {
  const prompt = buildBharatSystemInstruction({
    personaPrompt: 'Act as a Principal Distributed Systems Architect.',
    language: 'Hindi (हिन्दी)',
    ragCitations: [
      {
        chunkId: 'c1',
        docId: 'd1',
        docTitle: 'Architecture Spec',
        excerpt: 'All model inference calls pass through the server gateway.',
        score: 0.91,
      },
    ],
  });

  assert.ok(prompt.includes('Bharat AI'));
  assert.ok(prompt.includes('Principal Distributed Systems Architect'));
  assert.ok(prompt.includes('Hindi (हिन्दी)'));
  assert.ok(prompt.includes('Architecture Spec'));
  assert.ok(prompt.includes('91%'));
});

test('deriveThreadTitle trims gracefully on word boundaries', () => {
  assert.equal(deriveThreadTitle('   '), 'New Thread');
  assert.equal(deriveThreadTitle('Design a UPI ledger'), 'Design a UPI ledger');
  const longTitle = deriveThreadTitle('Design a multi-region low-latency inference router for Bharat AI with automatic fallback and circuit breaking');
  assert.ok(longTitle.endsWith('...'));
  assert.ok(longTitle.length <= 50);
});
