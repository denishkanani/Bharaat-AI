import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleRagContext,
  canUserAccessDocument,
  chunkStructuredText,
  cleanExtractedText,
  computeLocalSemanticVector,
  filterChunksByMetadataAndAccess,
  generatePythonRagStackScript,
  getStarterRagDocuments,
  rerankRagCandidates,
  retrieveRagCandidates,
  synthesizeExtractiveGroundedAnswer,
  verifyRagAnswer,
} from './ragEngine.ts';
import type { RagChunkRecord } from '../types/bharat.ts';

function buildTestChunks(): RagChunkRecord[] {
  const starters = getStarterRagDocuments();
  const out: RagChunkRecord[] = [];
  let idCounter = 1;
  starters.forEach((doc, docIdx) => {
    const { cleaned } = cleanExtractedText(doc.rawContent, doc.fileFormat);
    const drafts = chunkStructuredText(cleaned, { chunkSizeChars: 350, overlapChars: 40 });
    drafts.forEach((d) => {
      out.push({
        id: idCounter++,
        documentId: docIdx + 1,
        kbId: 1,
        docTitle: doc.title,
        filename: doc.filename,
        fileFormat: doc.fileFormat,
        category: doc.category,
        department: doc.department,
        tags: doc.tags,
        visibility: doc.visibility,
        ownerUid: 'owner-1',
        ownerEmail: 'architect@bharat.ai',
        allowedEmails: doc.allowedEmails,
        chunkIndex: d.chunkIndex,
        content: d.content,
        tokenCount: d.tokenCount,
        pageOrSection: d.pageOrSection,
        embedding: computeLocalSemanticVector(d.content),
        embeddingProvider: 'local_dense_bge_fallback',
      });
    });
  });
  return out;
}

test('cleanExtractedText strips HTML scripts safely and normalizes whitespace', () => {
  const dirtyHtml = '<html><head><script>evil()</script><style>body{}</style></head><body><h1>Policy</h1><p>Use <b>BGE-M3</b> embeddings &amp; FAISS.</p></body></html>';
  const res = cleanExtractedText(dirtyHtml, 'html');
  assert.equal(res.cleaned.includes('evil()'), false);
  assert.equal(res.cleaned.includes('BGE-M3'), true);
  assert.equal(res.cleaned.includes('& FAISS'), true);
});

test('chunkStructuredText produces overlapping section-aware chunks', () => {
  const longText = `# Architecture\n\n${'Sentence about FAISS HNSW vector indexing and PostgreSQL metadata filtering. '.repeat(14)}`;
  const chunks = chunkStructuredText(longText, { chunkSizeChars: 280, overlapChars: 50, strategy: 'recursive_semantic' });
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].pageOrSection, 'Architecture');
  assert.ok(chunks.every((c) => c.tokenCount > 0));
});

test('canUserAccessDocument strictly enforces public, organization, private, and restricted permissions', () => {
  const publicDoc = { visibility: 'public' as const, ownerUid: 'u1', ownerEmail: 'alice@bharat.ai', allowedEmails: [] };
  const orgDoc = { visibility: 'organization' as const, ownerUid: 'u1', ownerEmail: 'alice@bharat.ai', allowedEmails: [] };
  const privateDoc = { visibility: 'private' as const, ownerUid: 'u1', ownerEmail: 'alice@bharat.ai', allowedEmails: [] };
  const restrictedDoc = { visibility: 'restricted' as const, ownerUid: 'u1', ownerEmail: 'alice@bharat.ai', allowedEmails: ['finance@bharat.ai'] };

  // Unauthenticated guest sees ONLY public
  assert.equal(canUserAccessDocument(publicDoc, { uid: null, email: null }), true);
  assert.equal(canUserAccessDocument(orgDoc, { uid: null, email: null }), false);
  assert.equal(canUserAccessDocument(privateDoc, { uid: null, email: null }), false);
  assert.equal(canUserAccessDocument(restrictedDoc, { uid: null, email: null }), false);

  // Same-org colleague sees public + org, NOT private or uninvited restricted
  const colleague = { uid: 'u2', email: 'dev@bharat.ai' };
  assert.equal(canUserAccessDocument(orgDoc, colleague), true);
  assert.equal(canUserAccessDocument(privateDoc, colleague), false);
  assert.equal(canUserAccessDocument(restrictedDoc, colleague), false);

  // Explicitly invited user sees restricted doc
  const invited = { uid: 'u3', email: 'finance@bharat.ai' };
  assert.equal(canUserAccessDocument(restrictedDoc, invited), true);

  // External user blocked from org and restricted
  const external = { uid: 'u4', email: 'outsider@other.org' };
  assert.equal(canUserAccessDocument(orgDoc, external), false);
  assert.equal(canUserAccessDocument(restrictedDoc, external), false);
});

test('full Retrieve -> Rerank -> Context -> Generate -> Verify pipeline works end-to-end', () => {
  const chunks = buildTestChunks();
  const principal = { uid: 'owner-1', email: 'architect@bharat.ai' };

  // Metadata filter by fileFormat=['md']
  const { permitted, filteredOutByMetadataCount } = filterChunksByMetadataAndAccess(chunks, principal, {
    fileFormats: ['md'],
  });
  assert.ok(permitted.length >= 2);
  assert.ok(filteredOutByMetadataCount >= 2);

  const query = 'How does Bharat AI combine vector search, BM25, and BGE reranking?';
  const qVec = computeLocalSemanticVector(query);
  const retrieved = retrieveRagCandidates({
    query,
    queryVector: qVec,
    chunks: permitted,
    searchMode: 'hybrid',
    topK: 4,
  });
  assert.ok(retrieved.length >= 1);
  assert.ok(retrieved[0].hybridScore > 0);

  const reranked = rerankRagCandidates(query, retrieved, true);
  assert.ok(reranked[0].rerankScore !== null);

  const ctx = assembleRagContext(reranked, 600);
  assert.ok(ctx.selectedHits.length >= 1);
  assert.ok(ctx.tokensUsed <= 600 || ctx.selectedHits.length === 1);

  const answer = synthesizeExtractiveGroundedAnswer(query, ctx.selectedHits);
  assert.ok(answer.includes('[1]'));

  const verification = verifyRagAnswer(answer, ctx.selectedHits);
  assert.ok(verification.overallScore >= 60);
  assert.ok(verification.supportedClaims >= 1);

  // Verify unsupported hallucinated claim is caught honestly
  const hallucinated = verifyRagAnswer('Mars colony laser engines operate at 9900 kelvin [9].', ctx.selectedHits);
  assert.ok(hallucinated.invalidCitationRefs.includes(9));
  assert.equal(hallucinated.supportedClaims, 0);
});

test('generatePythonRagStackScript outputs Sentence Transformers, BGE/E5, FAISS/ChromaDB, PostgreSQL, and CrossEncoder code', () => {
  const faissScript = generatePythonRagStackScript({
    kbName: 'Engineering Docs',
    embeddingModel: 'BAAI/bge-m3',
    vectorBackend: 'faiss_hnsw',
    rerankerModel: 'BAAI/bge-reranker-v2-m3',
  });
  assert.ok(faissScript.includes('SentenceTransformer'));
  assert.ok(faissScript.includes('BAAI/bge-m3'));
  assert.ok(faissScript.includes('import faiss'));
  assert.ok(faissScript.includes('psycopg2'));
  assert.ok(faissScript.includes('CrossEncoder'));

  const chromaScript = generatePythonRagStackScript({
    kbName: 'Indic Corpus',
    embeddingModel: 'intfloat/multilingual-e5-large',
    vectorBackend: 'chromadb',
    rerankerModel: 'none',
  });
  assert.ok(chromaScript.includes('import chromadb'));
  assert.ok(chromaScript.includes('intfloat/multilingual-e5-large'));
});
