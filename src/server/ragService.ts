import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { knowledgeBases, ragChunks, ragDocuments, ragQueryLogs } from '../db/schema.ts';
import type {
  RagChunkRecord,
  RagChunkStrategy,
  RagDocumentRecord,
  RagEmbeddingModelId,
  RagFileFormat,
  RagKnowledgeBase,
  RagMetadataFilter,
  RagPipelineRunResult,
  RagPipelineStageMetric,
  RagQueryLogItem,
  RagRerankerModelId,
  RagSearchMode,
  RagVectorBackend,
  RagVisibility,
} from '../types/bharat.ts';
import {
  assembleRagContext,
  canUserAccessDocument,
  chunkStructuredText,
  cleanExtractedText,
  computeLocalSemanticVector,
  filterChunksByMetadataAndAccess,
  getStarterRagDocuments,
  rerankRagCandidates,
  retrieveRagCandidates,
  synthesizeExtractiveGroundedAnswer,
  verifyRagAnswer,
  type RagPrincipal,
} from '../utils/ragEngine.ts';
import { redactPrivateChainOfThought } from '../utils/modelOrchestrator.ts';
import { embedWithLocalOllama, selectActiveLocalModel } from './localInference.ts';
import { computeSha256Short, extractDocumentContent } from './ragExtractor.ts';

function safeParseStringArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string')
      : [];
  } catch {
    return [];
  }
}

function safeParseNumberArray(json: string): number[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
      : [];
  } catch {
    return [];
  }
}

async function computeChunkEmbeddings(
  texts: string[],
  embeddingModel: string
): Promise<{ vectors: number[][]; provider: string; dim: number }> {
  // Prefer local self-hosted Ollama BGE/E5/Nomic embeddings when online; zero paid third-party APIs
  const ollamaModelMap: Record<string, string> = {
    'BAAI/bge-base-en-v1.5': 'bge-m3',
    'BAAI/bge-m3': 'bge-m3',
    'intfloat/multilingual-e5-large': 'nomic-embed-text',
    'sentence-transformers/all-MiniLM-L6-v2': 'all-minilm',
  };
  try {
    const target = ollamaModelMap[embeddingModel] || 'nomic-embed-text';
    const vectors = await embedWithLocalOllama(texts, target);
    if (vectors.length === texts.length && vectors[0]?.length > 0) {
      return {
        vectors,
        provider: `ollama:${target}`,
        dim: vectors[0].length,
      };
    }
  } catch {
    // Local embedding daemon offline — fall back transparently to local 128-dim semantic vectorizer
  }

  const vectors = texts.map((t) => computeLocalSemanticVector(t, 128));
  return {
    vectors,
    provider: `local_dense_fallback (${embeddingModel})`,
    dim: 128,
  };
}

async function generateGroundedAnswerWithLocalLlm(params: {
  query: string;
  contextText: string;
  selectedHits: RagPipelineRunResult['hits'];
}): Promise<{
  answer: string;
  mode: 'local_llm' | 'extractive_grounded_fallback';
  model: string;
}> {
  if (params.selectedHits.length === 0) {
    return {
      answer: synthesizeExtractiveGroundedAnswer(params.query, []),
      mode: 'extractive_grounded_fallback',
      model: 'local-extractive-synthesizer',
    };
  }

  const activeTarget = await selectActiveLocalModel();
  if (!activeTarget) {
    return {
      answer: synthesizeExtractiveGroundedAnswer(params.query, params.selectedHits),
      mode: 'extractive_grounded_fallback',
      model: 'local-extractive-synthesizer',
    };
  }

  const systemPrompt =
    'You are Bharat AI RAG Engine. Answer ONLY using the numbered context passages provided. Cite every factual sentence with inline brackets like [1] or [2]. Do not invent facts outside the context. Be concise and verifiable.';
  const userPrompt = `Retrieved Context:\n${params.contextText}\n\nQuestion: ${params.query}`;

  try {
    let rawAnswer = '';
    if (activeTarget.provider === 'ollama') {
      const upstream = await fetch(`${activeTarget.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeTarget.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
      const data = (await upstream.json()) as { message?: { content?: string } };
      rawAnswer = redactPrivateChainOfThought(data.message?.content ?? '').cleanAnswer;
    } else {
      const upstream = await fetch(`${activeTarget.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: activeTarget.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
          stream: false,
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
      const data = (await upstream.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawAnswer = redactPrivateChainOfThought(
        data.choices?.[0]?.message?.content ?? ''
      ).cleanAnswer;
    }

    if (rawAnswer.trim()) {
      return {
        answer: rawAnswer.trim(),
        mode: 'local_llm',
        model: `${activeTarget.provider}:${activeTarget.model}`,
      };
    }
  } catch {
    // Fall back honestly to extractive grounded synthesis
  }

  return {
    answer: synthesizeExtractiveGroundedAnswer(params.query, params.selectedHits),
    mode: 'extractive_grounded_fallback',
    model: 'local-extractive-synthesizer',
  };
}

/**
 * Ensure each newly signed-in user gets one starter Knowledge Base in PostgreSQL.
 */
export async function ensureStarterKnowledgeBasePg(principal: {
  uid: string;
  email: string;
}): Promise<void> {
  try {
    const existing = await db
      .select({ id: knowledgeBases.id })
      .from(knowledgeBases)
      .where(eq(knowledgeBases.ownerUid, principal.uid))
      .limit(1);

    if (existing.length > 0) return;

    const [kb] = await db
      .insert(knowledgeBases)
      .values({
        ownerUid: principal.uid,
        name: 'Bharat AI Sovereign Docs',
        description:
          'Starter multi-format knowledge base with Markdown, CSV, and HTML documents demonstrating permissions and hybrid retrieval.',
        embeddingModel: 'BAAI/bge-base-en-v1.5',
        vectorBackend: 'faiss_hnsw',
        rerankerModel: 'BAAI/bge-reranker-v2-m3',
        defaultVisibility: 'private',
      })
      .returning();

    const starters = getStarterRagDocuments();
    for (const s of starters) {
      const { cleaned } = cleanExtractedText(s.rawContent, s.fileFormat);
      const drafts = chunkStructuredText(cleaned, {
        chunkSizeChars: 540,
        overlapChars: 80,
        strategy: 'recursive_semantic',
      });
      const vectors = drafts.map((d) => computeLocalSemanticVector(d.content, 128));
      const [doc] = await db
        .insert(ragDocuments)
        .values({
          kbId: kb.id,
          ownerUid: principal.uid,
          ownerEmail: principal.email,
          title: s.title,
          filename: s.filename,
          fileFormat: s.fileFormat,
          category: s.category,
          department: s.department,
          tagsJson: JSON.stringify(s.tags),
          visibility: s.visibility,
          allowedEmailsJson: JSON.stringify(s.allowedEmails),
          rawCharCount: s.rawContent.length,
          cleanCharCount: cleaned.length,
          chunkCount: drafts.length,
          contentHash: computeSha256Short(cleaned),
          cleanedContent: cleaned,
          embeddingModel: 'BAAI/bge-base-en-v1.5',
          embeddingDim: 128,
          indexStatus: 'indexed',
        })
        .returning();

      if (drafts.length > 0) {
        await db.insert(ragChunks).values(
          drafts.map((d, idx) => ({
            documentId: doc.id,
            kbId: kb.id,
            chunkIndex: d.chunkIndex,
            content: d.content,
            tokenCount: d.tokenCount,
            pageOrSection: d.pageOrSection,
            metadataJson: JSON.stringify({
              fileFormat: s.fileFormat,
              category: s.category,
              department: s.department,
            }),
            embeddingJson: JSON.stringify(vectors[idx]),
            embeddingProvider: 'local_dense_fallback (BAAI/bge-base-en-v1.5)',
          }))
        );
      }
    }
  } catch (error) {
    console.error('Failed to ensure starter knowledge base:', error);
    throw new Error('Could not initialize knowledge base workspace.', { cause: error });
  }
}

export async function getRagStatePg(principal: RagPrincipal & { uid: string; email: string }): Promise<{
  knowledgeBases: RagKnowledgeBase[];
  documents: RagDocumentRecord[];
  queryLogs: RagQueryLogItem[];
}> {
  try {
    await ensureStarterKnowledgeBasePg(principal);

    const allKbs = await db
      .select()
      .from(knowledgeBases)
      .orderBy(desc(knowledgeBases.createdAt));

    const allDocs = await db
      .select()
      .from(ragDocuments)
      .orderBy(desc(ragDocuments.createdAt));

    // Strictly enforce document permissions server-side before returning documents
    const visibleDocs: RagDocumentRecord[] = [];
    const accessibleKbIds = new Set<number>();

    for (const d of allDocs) {
      const parsedDoc: RagDocumentRecord = {
        id: d.id,
        kbId: d.kbId,
        ownerUid: d.ownerUid,
        ownerEmail: d.ownerEmail,
        title: d.title,
        filename: d.filename,
        fileFormat: d.fileFormat as RagFileFormat,
        category: d.category,
        department: d.department,
        tags: safeParseStringArray(d.tagsJson),
        visibility: d.visibility as RagVisibility,
        allowedEmails: safeParseStringArray(d.allowedEmailsJson),
        rawCharCount: d.rawCharCount,
        cleanCharCount: d.cleanCharCount,
        chunkCount: d.chunkCount,
        contentHash: d.contentHash,
        embeddingModel: d.embeddingModel,
        embeddingDim: d.embeddingDim,
        indexStatus: d.indexStatus,
        createdAt: d.createdAt.toISOString(),
      };

      if (canUserAccessDocument(parsedDoc, principal)) {
        visibleDocs.push(parsedDoc);
        accessibleKbIds.add(d.kbId);
      }
    }

    const kbList: RagKnowledgeBase[] = allKbs
      .filter((kb) => kb.ownerUid === principal.uid || accessibleKbIds.has(kb.id))
      .map((kb) => {
        const kbDocs = visibleDocs.filter((doc) => doc.kbId === kb.id);
        return {
          id: kb.id,
          ownerUid: kb.ownerUid,
          name: kb.name,
          description: kb.description,
          embeddingModel: kb.embeddingModel as RagEmbeddingModelId,
          vectorBackend: kb.vectorBackend as RagVectorBackend,
          rerankerModel: kb.rerankerModel as RagRerankerModelId,
          defaultVisibility: kb.defaultVisibility as RagVisibility,
          documentCount: kbDocs.length,
          chunkCount: kbDocs.reduce((sum, doc) => sum + doc.chunkCount, 0),
          createdAt: kb.createdAt.toISOString(),
        };
      });

    const logs = await db
      .select()
      .from(ragQueryLogs)
      .where(eq(ragQueryLogs.userUid, principal.uid))
      .orderBy(desc(ragQueryLogs.createdAt))
      .limit(20);

    return {
      knowledgeBases: kbList,
      documents: visibleDocs,
      queryLogs: logs.map((l) => ({
        id: l.id,
        kbId: l.kbId,
        queryText: l.queryText,
        searchMode: l.searchMode as RagSearchMode,
        rerankerEnabled: l.rerankerEnabled,
        citationsCount: l.citationsCount,
        verificationScore: l.verificationScore,
        latencyMs: l.latencyMs,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  } catch (error) {
    console.error('Failed to load RAG state from PostgreSQL:', error);
    throw new Error('Unable to load knowledge bases right now.', { cause: error });
  }
}

export async function createKnowledgeBasePg(params: {
  ownerUid: string;
  name: string;
  description?: string;
  embeddingModel?: RagEmbeddingModelId;
  vectorBackend?: RagVectorBackend;
  rerankerModel?: RagRerankerModelId;
  defaultVisibility?: RagVisibility;
}): Promise<RagKnowledgeBase> {
  const cleanName = params.name.trim().slice(0, 100);
  if (!cleanName) throw new Error('Knowledge base name is required.');

  try {
    const [created] = await db
      .insert(knowledgeBases)
      .values({
        ownerUid: params.ownerUid,
        name: cleanName,
        description: (params.description || '').trim().slice(0, 400),
        embeddingModel: params.embeddingModel || 'BAAI/bge-base-en-v1.5',
        vectorBackend: params.vectorBackend || 'faiss_hnsw',
        rerankerModel: params.rerankerModel || 'BAAI/bge-reranker-v2-m3',
        defaultVisibility: params.defaultVisibility || 'private',
      })
      .returning();

    return {
      id: created.id,
      ownerUid: created.ownerUid,
      name: created.name,
      description: created.description,
      embeddingModel: created.embeddingModel as RagEmbeddingModelId,
      vectorBackend: created.vectorBackend as RagVectorBackend,
      rerankerModel: created.rerankerModel as RagRerankerModelId,
      defaultVisibility: created.defaultVisibility as RagVisibility,
      documentCount: 0,
      chunkCount: 0,
      createdAt: created.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to create knowledge base:', error);
    throw new Error('Unable to create knowledge base.', { cause: error });
  }
}

export async function deleteKnowledgeBasePg(kbId: number, ownerUid: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(knowledgeBases)
      .where(and(eq(knowledgeBases.id, kbId), eq(knowledgeBases.ownerUid, ownerUid)))
      .returning({ id: knowledgeBases.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete knowledge base:', error);
    throw new Error('Unable to delete knowledge base.', { cause: error });
  }
}

/**
 * Runs Stages 1-6 (Upload -> Extract -> Clean -> Chunk -> Embed -> Index) and persists to PostgreSQL.
 */
export async function ingestDocumentToPg(params: {
  ownerUid: string;
  ownerEmail: string;
  kbId: number;
  title?: string;
  filename: string;
  explicitFormat?: string;
  base64Data?: string;
  plainText?: string;
  category?: string;
  department?: string;
  tags?: string[];
  visibility?: RagVisibility;
  allowedEmails?: string[];
  chunkSizeChars?: number;
  overlapChars?: number;
  chunkStrategy?: RagChunkStrategy;
}): Promise<{
  document: RagDocumentRecord;
  stages: RagPipelineStageMetric[];
}> {
  const stages: RagPipelineStageMetric[] = [];
  const tUpload = Date.now();

  // Verify user owns target KB
  let kbRow;
  try {
    const rows = await db
      .select()
      .from(knowledgeBases)
      .where(and(eq(knowledgeBases.id, params.kbId), eq(knowledgeBases.ownerUid, params.ownerUid)))
      .limit(1);
    kbRow = rows[0];
  } catch (error) {
    console.error('Failed to verify knowledge base ownership:', error);
    throw new Error('Unable to verify target knowledge base.', { cause: error });
  }

  if (!kbRow) {
    throw new Error('Target knowledge base not found or you do not have upload permission.');
  }

  stages.push({
    stage: 'Upload',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tUpload),
    detail: `Validated upload "${params.filename}" into KB "${kbRow.name}"`,
  });

  // Stage 2: Extract
  const tExtract = Date.now();
  const extracted = await extractDocumentContent({
    filename: params.filename,
    explicitFormat: params.explicitFormat,
    base64Data: params.base64Data,
    plainText: params.plainText,
  });
  stages.push({
    stage: 'Extract',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tExtract),
    detail: `${extracted.format.toUpperCase()} via ${extracted.extractorEngine} (${extracted.rawText.length.toLocaleString()} raw chars)`,
  });

  // Stage 3: Clean
  const tClean = Date.now();
  const { cleaned, removedChars, lineCount } = cleanExtractedText(
    extracted.rawText,
    extracted.format
  );
  if (cleaned.length < 20) {
    throw new Error('Document yielded fewer than 20 clean characters after extraction.');
  }
  stages.push({
    stage: 'Clean',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tClean),
    detail: `Normalized Unicode NFC, pruned ${removedChars} noise chars (${lineCount} clean lines)`,
  });

  // Stage 4: Chunk
  const tChunk = Date.now();
  const drafts = chunkStructuredText(cleaned, {
    chunkSizeChars: params.chunkSizeChars ?? 620,
    overlapChars: params.overlapChars ?? 100,
    strategy: params.chunkStrategy ?? 'recursive_semantic',
  });
  stages.push({
    stage: 'Chunk',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tChunk),
    detail: `Built ${drafts.length} chunks (${params.chunkStrategy ?? 'recursive_semantic'})`,
  });

  // Stage 5: Embed
  const tEmbed = Date.now();
  const embedded = await computeChunkEmbeddings(
    drafts.map((d) => d.content),
    kbRow.embeddingModel
  );
  stages.push({
    stage: 'Embed',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tEmbed),
    detail: `${drafts.length} × ${embedded.dim}-dim vectors via ${embedded.provider}`,
  });

  // Stage 6: Index (Persist Document + Chunks + Vectors in PostgreSQL)
  const tIndex = Date.now();
  const cleanTitle = (params.title || params.filename.replace(/\.[^.]+$/, '')).trim().slice(0, 140);
  const visibility: RagVisibility = params.visibility || (kbRow.defaultVisibility as RagVisibility) || 'private';
  const tags = (params.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 12);
  const allowedEmails = (params.allowedEmails ?? [])
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'))
    .slice(0, 40);

  try {
    const [doc] = await db
      .insert(ragDocuments)
      .values({
        kbId: kbRow.id,
        ownerUid: params.ownerUid,
        ownerEmail: params.ownerEmail,
        title: cleanTitle,
        filename: params.filename.slice(0, 140),
        fileFormat: extracted.format,
        category: (params.category || 'Technical Spec').trim().slice(0, 60),
        department: (params.department || 'Engineering').trim().slice(0, 60),
        tagsJson: JSON.stringify(tags),
        visibility,
        allowedEmailsJson: JSON.stringify(allowedEmails),
        rawCharCount: extracted.rawText.length,
        cleanCharCount: cleaned.length,
        chunkCount: drafts.length,
        contentHash: computeSha256Short(cleaned),
        cleanedContent: cleaned,
        embeddingModel: kbRow.embeddingModel,
        embeddingDim: embedded.dim,
        indexStatus: 'indexed',
      })
      .returning();

    if (drafts.length > 0) {
      await db.insert(ragChunks).values(
        drafts.map((d, idx) => ({
          documentId: doc.id,
          kbId: kbRow.id,
          chunkIndex: d.chunkIndex,
          content: d.content,
          tokenCount: d.tokenCount,
          pageOrSection: d.pageOrSection,
          metadataJson: JSON.stringify({
            fileFormat: extracted.format,
            category: doc.category,
            department: doc.department,
          }),
          embeddingJson: JSON.stringify(embedded.vectors[idx]),
          embeddingProvider: embedded.provider,
        }))
      );
    }

    stages.push({
      stage: 'Index',
      status: 'completed',
      durationMs: Math.max(1, Date.now() - tIndex),
      detail: `Indexed ${drafts.length} vector chunks into ${kbRow.vectorBackend} + PostgreSQL`,
    });

    return {
      document: {
        id: doc.id,
        kbId: doc.kbId,
        ownerUid: doc.ownerUid,
        ownerEmail: doc.ownerEmail,
        title: doc.title,
        filename: doc.filename,
        fileFormat: doc.fileFormat as RagFileFormat,
        category: doc.category,
        department: doc.department,
        tags,
        visibility,
        allowedEmails,
        rawCharCount: doc.rawCharCount,
        cleanCharCount: doc.cleanCharCount,
        chunkCount: doc.chunkCount,
        contentHash: doc.contentHash,
        embeddingModel: doc.embeddingModel,
        embeddingDim: doc.embeddingDim,
        indexStatus: doc.indexStatus,
        createdAt: doc.createdAt.toISOString(),
      },
      stages,
    };
  } catch (error) {
    console.error('Failed to index document into PostgreSQL:', error);
    throw new Error('Unable to save indexed document.', { cause: error });
  }
}

export async function updateDocumentPermissionsPg(params: {
  documentId: number;
  ownerUid: string;
  visibility: RagVisibility;
  allowedEmails: string[];
}): Promise<RagDocumentRecord | null> {
  const cleanEmails = params.allowedEmails
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes('@'))
    .slice(0, 40);

  try {
    const [updated] = await db
      .update(ragDocuments)
      .set({
        visibility: params.visibility,
        allowedEmailsJson: JSON.stringify(cleanEmails),
        updatedAt: new Date(),
      })
      .where(and(eq(ragDocuments.id, params.documentId), eq(ragDocuments.ownerUid, params.ownerUid)))
      .returning();

    if (!updated) return null;
    return {
      id: updated.id,
      kbId: updated.kbId,
      ownerUid: updated.ownerUid,
      ownerEmail: updated.ownerEmail,
      title: updated.title,
      filename: updated.filename,
      fileFormat: updated.fileFormat as RagFileFormat,
      category: updated.category,
      department: updated.department,
      tags: safeParseStringArray(updated.tagsJson),
      visibility: updated.visibility as RagVisibility,
      allowedEmails: cleanEmails,
      rawCharCount: updated.rawCharCount,
      cleanCharCount: updated.cleanCharCount,
      chunkCount: updated.chunkCount,
      contentHash: updated.contentHash,
      embeddingModel: updated.embeddingModel,
      embeddingDim: updated.embeddingDim,
      indexStatus: updated.indexStatus,
      createdAt: updated.createdAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to update document permissions:', error);
    throw new Error('Unable to update document permissions.', { cause: error });
  }
}

export async function deleteDocumentPg(documentId: number, ownerUid: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(ragDocuments)
      .where(and(eq(ragDocuments.id, documentId), eq(ragDocuments.ownerUid, ownerUid)))
      .returning({ id: ragDocuments.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete document:', error);
    throw new Error('Unable to delete document.', { cause: error });
  }
}

/**
 * Shared Stage 7-10 execution engine (Retrieve -> Rerank -> Context -> Generate -> Verify)
 */
export async function runRetrievalPipelineCore(params: {
  query: string;
  chunks: RagChunkRecord[];
  principal: RagPrincipal;
  filter?: RagMetadataFilter;
  searchMode: RagSearchMode;
  topK: number;
  rerankerEnabled: boolean;
  rerankerModel: string;
  embeddingModel: string;
  vectorBackend: string;
  maxContextTokens: number;
  hybridAlpha?: number;
}): Promise<RagPipelineRunResult> {
  const tStart = Date.now();
  const stages: RagPipelineStageMetric[] = [
    { stage: 'Upload', status: 'completed', durationMs: 0, detail: 'Corpus indexed and ready' },
    { stage: 'Extract', status: 'completed', durationMs: 0, detail: 'Multi-format text extracted' },
    { stage: 'Clean', status: 'completed', durationMs: 0, detail: 'Normalized & sanitized' },
    { stage: 'Chunk', status: 'completed', durationMs: 0, detail: `${params.chunks.length} total chunks` },
  ];

  // Stage 5: Embed Query
  const tEmbed = Date.now();
  const dim = params.chunks[0]?.embedding?.length || 128;
  let queryVec: number[];
  let queryEmbedProvider = `local_dense_fallback (${params.embeddingModel})`;
  if (dim !== 128) {
    const res = await computeChunkEmbeddings([params.query], params.embeddingModel);
    queryVec = res.vectors[0] ?? computeLocalSemanticVector(params.query, dim);
    queryEmbedProvider = res.provider;
  } else {
    queryVec = computeLocalSemanticVector(params.query, 128);
  }
  stages.push({
    stage: 'Embed',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tEmbed),
    detail: `Embedded query (${queryVec.length}-dim) via ${queryEmbedProvider}`,
  });

  stages.push({
    stage: 'Index',
    status: 'completed',
    durationMs: 1,
    detail: `${params.vectorBackend} index (${params.chunks.length} vectors)`,
  });

  // Stage 7: Retrieve (Permissions + Metadata Filtering + Vector / BM25 / Hybrid RRF)
  const tRetrieve = Date.now();
  const { permitted, blockedByPermissionCount, filteredOutByMetadataCount } =
    filterChunksByMetadataAndAccess(params.chunks, params.principal, params.filter);

  const retrieved = retrieveRagCandidates({
    query: params.query,
    queryVector: queryVec,
    chunks: permitted,
    searchMode: params.searchMode,
    topK: Math.min(20, Math.max(1, params.topK)),
    hybridAlpha: params.hybridAlpha,
  });
  stages.push({
    stage: 'Retrieve',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tRetrieve),
    detail: `${params.searchMode.toUpperCase()} retrieved ${retrieved.length} from ${permitted.length} permitted chunks (${blockedByPermissionCount} permission-blocked, ${filteredOutByMetadataCount} metadata-filtered)`,
  });

  // Stage 8: Optional Rerank
  const tRerank = Date.now();
  const reranked = rerankRagCandidates(params.query, retrieved, params.rerankerEnabled);
  stages.push({
    stage: 'Rerank',
    status: params.rerankerEnabled ? 'completed' : 'skipped',
    durationMs: params.rerankerEnabled ? Math.max(1, Date.now() - tRerank) : 0,
    detail: params.rerankerEnabled
      ? `Cross-encoder reranked ${reranked.length} passages (${params.rerankerModel})`
      : 'Reranking bypassed by configuration',
  });

  // Stage 9: Context Management + Grounded Generation
  const tGen = Date.now();
  const assembled = assembleRagContext(reranked, params.maxContextTokens);
  const generated = await generateGroundedAnswerWithLocalLlm({
    query: params.query,
    contextText: assembled.contextText,
    selectedHits: assembled.selectedHits,
  });
  stages.push({
    stage: 'Generate',
    status: generated.mode === 'local_llm' ? 'completed' : 'degraded',
    durationMs: Math.max(1, Date.now() - tGen),
    detail:
      generated.mode === 'local_llm'
        ? `Generated via ${generated.model} (${assembled.tokensUsed}/${params.maxContextTokens} ctx tokens)`
        : `Extractive grounded synthesis (${assembled.tokensUsed}/${params.maxContextTokens} ctx tokens; connect Ollama/vLLM for LLM prose)`,
  });

  // Stage 10: Citation & Grounding Verification
  const tVerify = Date.now();
  const verification = verifyRagAnswer(generated.answer, assembled.selectedHits);
  stages.push({
    stage: 'Verify',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tVerify),
    detail: `Grounding audit ${verification.overallScore}% (${verification.supportedClaims} supported, ${verification.unsupportedClaims} unsupported)`,
  });

  return {
    query: params.query,
    searchMode: params.searchMode,
    rerankerEnabled: params.rerankerEnabled,
    rerankerModel: params.rerankerModel,
    embeddingModel: params.embeddingModel,
    vectorBackend: params.vectorBackend,
    generationMode: generated.mode,
    generationModel: generated.model,
    answer: generated.answer,
    contextTokensUsed: assembled.tokensUsed,
    maxContextTokens: params.maxContextTokens,
    totalCandidateChunks: params.chunks.length,
    permittedChunksCount: permitted.length,
    blockedByPermissionCount,
    filteredOutByMetadataCount,
    hits: assembled.allHitsAnnotated,
    verification,
    stages,
    totalLatencyMs: Math.max(1, Date.now() - tStart),
  };
}

/**
 * Full PostgreSQL-backed RAG query with server-side permission filtering and audit logging.
 */
export async function executeRagQueryPg(params: {
  principal: RagPrincipal & { uid: string; email: string };
  query: string;
  filter?: RagMetadataFilter;
  searchMode?: RagSearchMode;
  topK?: number;
  rerankerEnabled?: boolean;
  maxContextTokens?: number;
  hybridAlpha?: number;
}): Promise<RagPipelineRunResult> {
  try {
    await ensureStarterKnowledgeBasePg(params.principal);

    const docs = await db.select().from(ragDocuments);
    const docById = new Map(docs.map((d) => [d.id, d]));

    const kbRows = await db.select().from(knowledgeBases);
    const activeKb =
      (params.filter?.kbId ? kbRows.find((k) => k.id === params.filter?.kbId) : null) ||
      kbRows.find((k) => k.ownerUid === params.principal.uid) ||
      kbRows[0];

    const docIds = docs.map((d) => d.id);
    const chunkRows =
      docIds.length > 0
        ? await db.select().from(ragChunks).where(inArray(ragChunks.documentId, docIds))
        : [];

    const hydratedChunks: RagChunkRecord[] = [];
    for (const c of chunkRows) {
      const doc = docById.get(c.documentId);
      if (!doc) continue;
      hydratedChunks.push({
        id: c.id,
        documentId: doc.id,
        kbId: doc.kbId,
        docTitle: doc.title,
        filename: doc.filename,
        fileFormat: doc.fileFormat as RagFileFormat,
        category: doc.category,
        department: doc.department,
        tags: safeParseStringArray(doc.tagsJson),
        visibility: doc.visibility as RagVisibility,
        ownerUid: doc.ownerUid,
        ownerEmail: doc.ownerEmail,
        allowedEmails: safeParseStringArray(doc.allowedEmailsJson),
        chunkIndex: c.chunkIndex,
        content: c.content,
        tokenCount: c.tokenCount,
        pageOrSection: c.pageOrSection,
        embedding: safeParseNumberArray(c.embeddingJson),
        embeddingProvider: c.embeddingProvider,
      });
    }

    const result = await runRetrievalPipelineCore({
      query: params.query,
      chunks: hydratedChunks,
      principal: params.principal,
      filter: params.filter,
      searchMode: params.searchMode ?? 'hybrid',
      topK: params.topK ?? 6,
      rerankerEnabled: params.rerankerEnabled ?? true,
      rerankerModel: activeKb?.rerankerModel || 'BAAI/bge-reranker-v2-m3',
      embeddingModel: activeKb?.embeddingModel || 'BAAI/bge-base-en-v1.5',
      vectorBackend: activeKb?.vectorBackend || 'faiss_hnsw',
      maxContextTokens: params.maxContextTokens ?? 1200,
      hybridAlpha: params.hybridAlpha,
    });

    // Persist audit log to PostgreSQL
    await db.insert(ragQueryLogs).values({
      userUid: params.principal.uid,
      kbId: params.filter?.kbId ?? activeKb?.id ?? null,
      queryText: params.query.slice(0, 500),
      searchMode: result.searchMode,
      rerankerEnabled: result.rerankerEnabled,
      citationsCount: result.hits.filter((h) => h.includedInContext).length,
      verificationScore: result.verification.overallScore,
      latencyMs: result.totalLatencyMs,
    });

    return result;
  } catch (error) {
    console.error('PostgreSQL RAG query failed:', error);
    throw new Error('Unable to execute RAG retrieval query.', { cause: error });
  }
}

/**
 * Stateless local file extraction + cleaning + chunking + embedding for immediate preview
 * before Google Sign-In (does not touch PostgreSQL).
 */
export async function extractAndChunkLocalPreview(params: {
  filename: string;
  explicitFormat?: string;
  base64Data?: string;
  plainText?: string;
  embeddingModel?: string;
  chunkSizeChars?: number;
  overlapChars?: number;
  chunkStrategy?: RagChunkStrategy;
}): Promise<{
  format: RagFileFormat;
  cleanedContent: string;
  rawCharCount: number;
  cleanCharCount: number;
  contentHash: string;
  embeddingDim: number;
  embeddingProvider: string;
  chunks: Array<{
    chunkIndex: number;
    content: string;
    tokenCount: number;
    pageOrSection: string;
    embedding: number[];
  }>;
  stages: RagPipelineStageMetric[];
}> {
  const stages: RagPipelineStageMetric[] = [
    { stage: 'Upload', status: 'completed', durationMs: 1, detail: `Received "${params.filename}"` },
  ];

  const tExt = Date.now();
  const extracted = await extractDocumentContent({
    filename: params.filename,
    explicitFormat: params.explicitFormat,
    base64Data: params.base64Data,
    plainText: params.plainText,
  });
  stages.push({
    stage: 'Extract',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tExt),
    detail: `${extracted.format.toUpperCase()} via ${extracted.extractorEngine}`,
  });

  const tClean = Date.now();
  const { cleaned, removedChars } = cleanExtractedText(extracted.rawText, extracted.format);
  if (cleaned.length < 20) {
    throw new Error('Document yielded fewer than 20 clean characters.');
  }
  stages.push({
    stage: 'Clean',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tClean),
    detail: `Normalized Unicode NFC, removed ${removedChars} noise chars`,
  });

  const tChunk = Date.now();
  const drafts = chunkStructuredText(cleaned, {
    chunkSizeChars: params.chunkSizeChars ?? 620,
    overlapChars: params.overlapChars ?? 100,
    strategy: params.chunkStrategy ?? 'recursive_semantic',
  });
  stages.push({
    stage: 'Chunk',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tChunk),
    detail: `Created ${drafts.length} structured chunks`,
  });

  const tEmbed = Date.now();
  const embModel = params.embeddingModel || 'BAAI/bge-base-en-v1.5';
  const embedded = await computeChunkEmbeddings(
    drafts.map((d) => d.content),
    embModel
  );
  stages.push({
    stage: 'Embed',
    status: 'completed',
    durationMs: Math.max(1, Date.now() - tEmbed),
    detail: `${drafts.length} × ${embedded.dim}-dim vectors (${embedded.provider})`,
  });
  stages.push({
    stage: 'Index',
    status: 'completed',
    durationMs: 1,
    detail: `Indexed ${drafts.length} chunks into session hybrid vector index`,
  });

  return {
    format: extracted.format,
    cleanedContent: cleaned,
    rawCharCount: extracted.rawText.length,
    cleanCharCount: cleaned.length,
    contentHash: computeSha256Short(cleaned),
    embeddingDim: embedded.dim,
    embeddingProvider: embedded.provider,
    chunks: drafts.map((d, idx) => ({
      ...d,
      embedding: embedded.vectors[idx],
    })),
    stages,
  };
}
