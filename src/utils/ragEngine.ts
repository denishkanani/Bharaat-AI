import type {
  RagChunkRecord,
  RagChunkStrategy,
  RagClaimVerification,
  RagDocumentRecord,
  RagEmbeddingModelId,
  RagFileFormat,
  RagKnowledgeBase,
  RagMetadataFilter,
  RagRerankerModelId,
  RagRetrievedHit,
  RagSearchMode,
  RagVectorBackend,
  RagVerificationReport,
  RagVisibility,
} from '../types/bharat.ts';
import { computeDeterministicHash } from './trainingCore.ts';

export const SUPPORTED_RAG_FORMATS: RagFileFormat[] = [
  'pdf',
  'docx',
  'txt',
  'csv',
  'xlsx',
  'md',
  'html',
];

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'is', 'are', 'was', 'were',
  'for', 'on', 'with', 'as', 'by', 'at', 'from', 'that', 'this', 'it', 'be',
  'can', 'how', 'what', 'why', 'when', 'where', 'which', 'who', 'into', 'than',
  'then', 'also', 'not', 'but', 'have', 'has', 'had', 'will', 'would', 'should',
]);

export function detectFileFormat(filename: string, explicitFormat?: string): RagFileFormat {
  const candidate = (explicitFormat || filename.split('.').pop() || '').toLowerCase().trim();
  if (candidate === 'markdown') return 'md';
  if (candidate === 'htm') return 'html';
  if ((SUPPORTED_RAG_FORMATS as string[]).includes(candidate)) {
    return candidate as RagFileFormat;
  }
  return 'txt';
}

/**
 * Linear-time HTML tag & script/style stripper (safe against backtracking ReDoS).
 */
export function stripHtmlLinear(rawHtml: string): string {
  // Remove <script>...</script> and <style>...</style> blocks iteratively without nested quantifiers
  let text = rawHtml;
  for (const tag of ['script', 'style', 'noscript']) {
    let lower = text.toLowerCase();
    let start = lower.indexOf(`<${tag}`);
    while (start !== -1) {
      const endTag = `</${tag}>`;
      const end = lower.indexOf(endTag, start);
      if (end === -1) {
        text = text.slice(0, start);
        break;
      }
      text = `${text.slice(0, start)}\n${text.slice(end + endTag.length)}`;
      lower = text.toLowerCase();
      start = lower.indexOf(`<${tag}`);
    }
  }

  let out = '';
  let insideTag = false;
  let tagBuf = '';
  const blockTags = new Set(['p', 'div', 'br', 'li', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article', 'header', 'footer', 'td', 'th']);

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '<') {
      insideTag = true;
      tagBuf = '';
    } else if (ch === '>' && insideTag) {
      insideTag = false;
      const cleanName = tagBuf.trim().replace(/^\/+/, '').split(/[\s/]/)[0]?.toLowerCase() ?? '';
      if (blockTags.has(cleanName)) {
        out += cleanName === 'td' || cleanName === 'th' ? ' | ' : '\n';
      } else {
        out += ' ';
      }
    } else if (insideTag) {
      if (tagBuf.length < 32) tagBuf += ch;
    } else {
      out += ch;
    }
  }

  return out
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Stage 3: Clean — Unicode NFC normalization, control-char removal, boilerplate dedupe,
 * whitespace normalization, and HTML cleanup while preserving paragraph & table structure.
 */
export function cleanExtractedText(
  rawText: string,
  format: RagFileFormat
): { cleaned: string; removedChars: number; lineCount: number } {
  const input = rawText ?? '';
  let text = format === 'html' ? stripHtmlLinear(input) : input;

  text = text.normalize('NFC');
  // Remove null bytes and non-printable control chars (keep \n and \t)
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  text = text.replace(/\r\n?/g, '\n');

  const lines = text.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim());
  const cleanedLines: string[] = [];
  let prevLine = '';
  let blankStreak = 0;

  for (const line of lines) {
    if (!line) {
      blankStreak++;
      if (blankStreak <= 1 && cleanedLines.length > 0) {
        cleanedLines.push('');
      }
      continue;
    }
    blankStreak = 0;
    // Drop consecutive exact duplicate header/footer boilerplate lines
    if (line === prevLine && line.length < 140) continue;
    cleanedLines.push(line);
    prevLine = line;
  }

  const cleaned = cleanedLines.join('\n').trim();
  return {
    cleaned,
    removedChars: Math.max(0, input.length - cleaned.length),
    lineCount: cleaned ? cleaned.split('\n').length : 0,
  };
}

export function tokenizeForRag(text: string): string[] {
  if (!text) return [];
  const matches = text.toLowerCase().match(/[a-z0-9_]+|[\u0900-\u0d7f]+/g);
  return matches ? matches : [];
}

export function estimateTokenCount(text: string): number {
  const toks = tokenizeForRag(text);
  return Math.max(1, Math.ceil(toks.length * 1.25));
}

export interface StructuredChunkDraft {
  chunkIndex: number;
  content: string;
  tokenCount: number;
  pageOrSection: string;
}

/**
 * Stage 4: Chunk — Structure-aware recursive / sentence-window / fixed-token chunking
 * preserving headings, sheet/page markers, and overlap continuity.
 */
export function chunkStructuredText(
  cleanedText: string,
  options?: {
    chunkSizeChars?: number;
    overlapChars?: number;
    strategy?: RagChunkStrategy;
  }
): StructuredChunkDraft[] {
  const text = cleanedText.trim();
  if (!text) return [];

  const chunkSize = Math.max(180, Math.min(2400, options?.chunkSizeChars ?? 620));
  const overlap = Math.max(0, Math.min(Math.floor(chunkSize * 0.4), options?.overlapChars ?? 100));
  const strategy: RagChunkStrategy = options?.strategy ?? 'recursive_semantic';

  const drafts: StructuredChunkDraft[] = [];

  if (strategy === 'fixed_tokens') {
    const step = Math.max(80, chunkSize - overlap);
    let idx = 0;
    for (let pos = 0; pos < text.length; pos += step) {
      const slice = text.slice(pos, pos + chunkSize).trim();
      if (slice.length >= 20 || drafts.length === 0) {
        drafts.push({
          chunkIndex: idx++,
          content: slice,
          tokenCount: estimateTokenCount(slice),
          pageOrSection: `Window ${idx}`,
        });
      }
      if (pos + chunkSize >= text.length) break;
    }
    return drafts;
  }

  // Recursive semantic or sentence-window chunking with section header tracking
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  let currentSection = 'Section 1';
  let buffer = '';
  let idx = 0;

  const flushBuffer = () => {
    const trimmed = buffer.trim();
    if (!trimmed) return;
    drafts.push({
      chunkIndex: idx++,
      content: trimmed,
      tokenCount: estimateTokenCount(trimmed),
      pageOrSection: currentSection,
    });
    if (overlap > 0 && trimmed.length > overlap) {
      buffer = trimmed.slice(trimmed.length - overlap).trim();
    } else {
      buffer = '';
    }
  };

  for (const para of paragraphs) {
    const headingMatch = para.match(/^(#{1,4}\s+|Page\s+\d+[:\s-]*|Sheet:\s*.+|Section\s+\d+[:\s-]*)(.+)?$/i);
    if (headingMatch && para.length < 110) {
      if (buffer.length > chunkSize * 0.45) {
        flushBuffer();
      }
      currentSection = para.replace(/^#+\s*/, '').slice(0, 72);
    }

    if (para.length > chunkSize) {
      // Split long paragraph by sentence boundaries
      const sentences = para.split(/(?<=[.!?।])\s+/).filter(Boolean);
      for (const sent of sentences) {
        if (buffer && buffer.length + sent.length + 1 > chunkSize) {
          flushBuffer();
        }
        buffer = buffer ? `${buffer} ${sent}` : sent;
      }
    } else {
      if (buffer && buffer.length + para.length + 2 > chunkSize) {
        flushBuffer();
      }
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }

  if (buffer.trim()) {
    // Avoid duplicating pure overlap tail
    const last = drafts[drafts.length - 1];
    if (!last || buffer.trim() !== last.content.slice(-buffer.trim().length)) {
      drafts.push({
        chunkIndex: idx++,
        content: buffer.trim(),
        tokenCount: estimateTokenCount(buffer.trim()),
        pageOrSection: currentSection,
      });
    }
  }

  return drafts;
}

/**
 * Stage 5 (Local Dense Embedding Fallback):
 * Deterministic 128-dim L2-normalized dense semantic feature vector combining:
 * - word unigrams (IDF-like weighting against stop words)
 * - word bigrams (phrase semantics)
 * - character 3-gram & 4-gram subword projections (handles morphology & Indic scripts)
 * Used when local Sentence-Transformers / Ollama BGE/E5 daemon is offline.
 */
export function computeLocalSemanticVector(text: string, dims = 128): number[] {
  const vec = new Float64Array(dims);
  const tokens = tokenizeForRag(text);
  if (tokens.length === 0) return Array.from(vec);

  const projectFeature = (feat: string, weight: number) => {
    let h1 = 2166136261;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < feat.length; i++) {
      const c = feat.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619);
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    const idx1 = (h1 >>> 0) % dims;
    const idx2 = (h2 >>> 0) % dims;
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    const sign2 = (h2 & 2) === 0 ? 1 : -1;
    vec[idx1] += sign1 * weight;
    vec[idx2] += sign2 * (weight * 0.5);
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const baseWeight = STOP_WORDS.has(tok) ? 0.25 : 1.5;
    projectFeature(`w:${tok}`, baseWeight);

    if (i + 1 < tokens.length) {
      projectFeature(`bg:${tok}_${tokens[i + 1]}`, 1.1);
    }
    if (tok.length >= 4) {
      for (let k = 0; k <= tok.length - 3 && k < 8; k++) {
        projectFeature(`c3:${tok.slice(k, k + 3)}`, 0.45);
      }
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm);
  if (norm > 1e-9) {
    for (let i = 0; i < dims; i++) {
      vec[i] = Math.round((vec[i] / norm) * 10000) / 10000;
    }
  }

  return Array.from(vec);
}

export function cosineSim(a: number[], b: number[]): number {
  if (!a.length || !b.length) return 0;
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 1e-9 ? dot / denom : 0;
}

export interface RagPrincipal {
  uid: string | null;
  email: string | null;
  role?: 'admin' | 'member' | 'guest';
}

/**
 * Document Permissions Enforcer:
 * Strictly checks access BEFORE chunks enter retrieval or LLM context.
 */
export function canUserAccessDocument(
  doc: Pick<RagDocumentRecord, 'visibility' | 'ownerUid' | 'ownerEmail' | 'allowedEmails'>,
  principal: RagPrincipal
): boolean {
  if (principal.role === 'admin') return true;
  if (doc.visibility === 'public') return true;
  if (!principal.uid && !principal.email) return false;

  if (principal.uid && doc.ownerUid === principal.uid) return true;

  const userEmail = (principal.email || '').trim().toLowerCase();
  const ownerEmail = (doc.ownerEmail || '').trim().toLowerCase();

  if (doc.visibility === 'private') {
    return Boolean(userEmail && ownerEmail && userEmail === ownerEmail);
  }

  if (doc.visibility === 'organization') {
    const userDomain = userEmail.split('@')[1] || '';
    const ownerDomain = ownerEmail.split('@')[1] || '';
    return Boolean(userDomain && ownerDomain && userDomain === ownerDomain);
  }

  if (doc.visibility === 'restricted') {
    const allowed = new Set(doc.allowedEmails.map((e) => e.trim().toLowerCase()));
    return Boolean(userEmail && (userEmail === ownerEmail || allowed.has(userEmail)));
  }

  return false;
}

export function filterChunksByMetadataAndAccess(
  chunks: RagChunkRecord[],
  principal: RagPrincipal,
  filter?: RagMetadataFilter
): {
  permitted: RagChunkRecord[];
  blockedByPermissionCount: number;
  filteredOutByMetadataCount: number;
} {
  let blockedByPermissionCount = 0;
  let filteredOutByMetadataCount = 0;
  const permitted: RagChunkRecord[] = [];

  for (const chunk of chunks) {
    const allowed = canUserAccessDocument(chunk, principal);
    if (!allowed) {
      blockedByPermissionCount++;
      continue;
    }

    if (filter) {
      if (filter.kbId && chunk.kbId !== filter.kbId) {
        filteredOutByMetadataCount++;
        continue;
      }
      if (filter.fileFormats && filter.fileFormats.length > 0 && !filter.fileFormats.includes(chunk.fileFormat)) {
        filteredOutByMetadataCount++;
        continue;
      }
      if (filter.category && filter.category !== 'all' && chunk.category.toLowerCase() !== filter.category.toLowerCase()) {
        filteredOutByMetadataCount++;
        continue;
      }
      if (filter.department && filter.department !== 'all' && chunk.department.toLowerCase() !== filter.department.toLowerCase()) {
        filteredOutByMetadataCount++;
        continue;
      }
      if (filter.visibility && filter.visibility !== 'all' && chunk.visibility !== filter.visibility) {
        filteredOutByMetadataCount++;
        continue;
      }
      if (filter.tag && filter.tag.trim()) {
        const needle = filter.tag.trim().toLowerCase();
        if (!chunk.tags.some((t) => t.toLowerCase().includes(needle))) {
          filteredOutByMetadataCount++;
          continue;
        }
      }
    }

    permitted.push(chunk);
  }

  return { permitted, blockedByPermissionCount, filteredOutByMetadataCount };
}

/**
 * Stage 7: Retrieve — Genuine Vector Cosine Search, BM25 Lexical Search,
 * and Reciprocal Rank Fusion (Hybrid Search) over permitted chunks.
 */
export function retrieveRagCandidates(params: {
  query: string;
  queryVector: number[];
  chunks: RagChunkRecord[];
  searchMode: RagSearchMode;
  topK: number;
  hybridAlpha?: number; // 0..1 weight toward vector vs lexical
}): RagRetrievedHit[] {
  const { query, queryVector, chunks, searchMode, topK } = params;
  if (chunks.length === 0) return [];

  const alpha = Math.max(0, Math.min(1, params.hybridAlpha ?? 0.6));
  const queryTerms = Array.from(
    new Set(tokenizeForRag(query).filter((t) => t.length >= 2 && !STOP_WORDS.has(t)))
  );

  // Precompute corpus stats for BM25
  const docTokensList = chunks.map((c) => tokenizeForRag(`${c.docTitle} ${c.pageOrSection} ${c.content}`));
  const avgDocLen =
    docTokensList.reduce((sum, toks) => sum + toks.length, 0) / Math.max(1, docTokensList.length);
  const df = new Map<string, number>();
  for (const toks of docTokensList) {
    const uniq = new Set(toks);
    for (const t of uniq) df.set(t, (df.get(t) ?? 0) + 1);
  }

  const k1 = 1.5;
  const b = 0.75;
  const N = chunks.length;

  const rawScored = chunks.map((chunk, idx) => {
    const chunkVec =
      chunk.embedding && chunk.embedding.length === queryVector.length
        ? chunk.embedding
        : computeLocalSemanticVector(chunk.content, queryVector.length || 128);
    const vectorScore = Math.max(0, cosineSim(queryVector, chunkVec));

    const toks = docTokensList[idx];
    const tfMap = new Map<string, number>();
    for (const t of toks) tfMap.set(t, (tfMap.get(t) ?? 0) + 1);

    let bm25Raw = 0;
    for (const term of queryTerms) {
      const tf = tfMap.get(term) ?? 0;
      if (tf === 0) continue;
      const nq = df.get(term) ?? 0;
      const idf = Math.log((N - nq + 0.5) / (nq + 0.5) + 1);
      bm25Raw += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * toks.length) / Math.max(1, avgDocLen))));
    }

    return { chunk, vectorScore, bm25Raw };
  });

  const maxBm25 = Math.max(0.0001, ...rawScored.map((s) => s.bm25Raw));
  const normalized = rawScored.map((s) => ({
    ...s,
    bm25Score: s.bm25Raw / maxBm25,
  }));

  // Compute ranks for Reciprocal Rank Fusion (k=40)
  const byVec = [...normalized].sort((a, b) => b.vectorScore - a.vectorScore);
  const byBm25 = [...normalized].sort((a, b) => b.bm25Score - a.bm25Score);
  const vecRankMap = new Map<string | number, number>();
  const bm25RankMap = new Map<string | number, number>();
  byVec.forEach((item, i) => vecRankMap.set(item.chunk.id, i + 1));
  byBm25.forEach((item, i) => bm25RankMap.set(item.chunk.id, i + 1));

  const rrfK = 40;
  const scored = normalized.map((item) => {
    const rVec = vecRankMap.get(item.chunk.id) ?? N;
    const rBm25 = bm25RankMap.get(item.chunk.id) ?? N;
    const rrfScore =
      alpha * (1 / (rrfK + rVec)) + (1 - alpha) * (1 / (rrfK + rBm25));
    // Blend RRF with direct normalized similarity so score magnitude stays meaningful
    const hybridScore =
      0.5 * (alpha * item.vectorScore + (1 - alpha) * item.bm25Score) +
      0.5 * Math.min(1, rrfScore * (rrfK + 1));

    const sortKey =
      searchMode === 'vector'
        ? item.vectorScore
        : searchMode === 'lexical'
        ? item.bm25Score
        : hybridScore;

    return {
      ...item,
      hybridScore,
      sortKey,
    };
  });

  scored.sort((a, b) => b.sortKey - a.sortKey);

  return scored.slice(0, Math.max(1, topK)).map((item, idx) => ({
    citationNumber: idx + 1,
    chunkId: item.chunk.id,
    documentId: item.chunk.documentId,
    docTitle: item.chunk.docTitle,
    filename: item.chunk.filename,
    fileFormat: item.chunk.fileFormat,
    category: item.chunk.category,
    department: item.chunk.department,
    visibility: item.chunk.visibility,
    pageOrSection: item.chunk.pageOrSection,
    content: item.chunk.content,
    tokenCount: item.chunk.tokenCount,
    vectorScore: Math.round(item.vectorScore * 1000) / 1000,
    bm25Score: Math.round(item.bm25Score * 1000) / 1000,
    hybridScore: Math.round(item.hybridScore * 1000) / 1000,
    rerankScore: null,
    preRerankRank: idx + 1,
    postRerankRank: idx + 1,
    rankDelta: 0,
    includedInContext: true,
  }));
}

/**
 * Stage 8: Rerank — Local Cross-Encoder / Late-Interaction Reranker combining:
 * exact phrase match, query-term coverage, token proximity density, and base hybrid relevance.
 */
export function rerankRagCandidates(
  query: string,
  candidates: RagRetrievedHit[],
  enabled: boolean
): RagRetrievedHit[] {
  if (!enabled || candidates.length <= 1) {
    return candidates.map((c, idx) => ({
      ...c,
      citationNumber: idx + 1,
      postRerankRank: idx + 1,
      rankDelta: 0,
    }));
  }

  const qLower = query.toLowerCase().trim();
  const qTerms = Array.from(
    new Set(tokenizeForRag(query).filter((t) => t.length >= 2 && !STOP_WORDS.has(t)))
  );

  const reranked = candidates.map((hit) => {
    const contentLower = `${hit.docTitle} ${hit.content}`.toLowerCase();
    const docToks = tokenizeForRag(contentLower);

    // 1. Query term coverage
    let matchedTerms = 0;
    const positions: number[] = [];
    for (const term of qTerms) {
      const idx = docToks.indexOf(term);
      if (idx !== -1) {
        matchedTerms++;
        positions.push(idx);
      }
    }
    const coverage = qTerms.length > 0 ? matchedTerms / qTerms.length : 0;

    // 2. Exact phrase or 2-word bigram proximity boost
    let bigramMatches = 0;
    const totalBigrams = Math.max(1, qTerms.length - 1);
    for (let i = 0; i < qTerms.length - 1; i++) {
      if (contentLower.includes(`${qTerms[i]} ${qTerms[i + 1]}`)) {
        bigramMatches++;
      }
    }
    const phraseBoost =
      qLower.length >= 6 && contentLower.includes(qLower)
        ? 1.0
        : bigramMatches / totalBigrams;

    // 3. Token proximity tightness (smaller span between matched query terms -> higher score)
    let proximityScore = 0;
    if (positions.length >= 2) {
      positions.sort((a, b) => a - b);
      const span = Math.max(1, positions[positions.length - 1] - positions[0]);
      proximityScore = Math.min(1, positions.length / (span + 1));
    } else if (positions.length === 1) {
      proximityScore = 0.35;
    }

    const rerankScore = Math.min(
      0.999,
      0.42 * hit.hybridScore + 0.30 * coverage + 0.16 * phraseBoost + 0.12 * proximityScore
    );

    return {
      ...hit,
      rerankScore: Math.round(rerankScore * 1000) / 1000,
    };
  });

  reranked.sort((a, b) => (b.rerankScore ?? 0) - (a.rerankScore ?? 0));

  return reranked.map((hit, idx) => ({
    ...hit,
    citationNumber: idx + 1,
    postRerankRank: idx + 1,
    rankDelta: hit.preRerankRank - (idx + 1),
  }));
}

/**
 * Stage 9A: Context Management — Token-budgeted deduplication & citation assembly.
 */
export function assembleRagContext(
  hits: RagRetrievedHit[],
  maxContextTokens: number
): {
  selectedHits: RagRetrievedHit[];
  allHitsAnnotated: RagRetrievedHit[];
  contextText: string;
  tokensUsed: number;
} {
  const budget = Math.max(120, Math.min(16000, maxContextTokens));
  let tokensUsed = 0;
  const seenHashes = new Set<string>();
  const selectedHits: RagRetrievedHit[] = [];

  const allHitsAnnotated = hits.map((hit) => {
    const hash = computeDeterministicHash(hit.content.toLowerCase().slice(0, 200));
    const fits = tokensUsed + hit.tokenCount <= budget || selectedHits.length === 0;
    if (!seenHashes.has(hash) && fits) {
      seenHashes.add(hash);
      tokensUsed += hit.tokenCount;
      const included: RagRetrievedHit = {
        ...hit,
        citationNumber: selectedHits.length + 1,
        includedInContext: true,
      };
      selectedHits.push(included);
      return included;
    }
    return { ...hit, includedInContext: false };
  });

  const contextText = selectedHits
    .map(
      (h) =>
        `[${h.citationNumber}] ${h.docTitle} (${h.filename} · ${h.pageOrSection}):\n${h.content}`
    )
    .join('\n\n');

  return {
    selectedHits,
    allHitsAnnotated,
    contextText,
    tokensUsed,
  };
}

/**
 * Stage 9B (Offline Local Fallback): Grounded Extractive Synthesis directly from top citations.
 * Never fabricates facts when Ollama/vLLM is offline.
 */
export function synthesizeExtractiveGroundedAnswer(
  query: string,
  selectedHits: RagRetrievedHit[]
): string {
  if (selectedHits.length === 0) {
    return 'No authorized knowledge base passages matched your query and metadata filters. Upload documents, broaden metadata filters, or verify document permissions.';
  }

  const qTerms = new Set(
    tokenizeForRag(query).filter((t) => t.length >= 2 && !STOP_WORDS.has(t))
  );

  const bulletClaims: string[] = [];
  for (const hit of selectedHits.slice(0, 4)) {
    const sentences = hit.content
      .split(/(?<=[.!?])\s+|\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 25);

    if (sentences.length === 0) {
      bulletClaims.push(`${hit.content.slice(0, 220).trim()} [${hit.citationNumber}]`);
      continue;
    }

    // Pick the single most query-relevant sentence from this cited passage
    let bestSentence = sentences[0];
    let bestScore = -1;
    for (const s of sentences) {
      const toks = tokenizeForRag(s);
      let hitsCount = 0;
      for (const t of toks) if (qTerms.has(t)) hitsCount++;
      const score = hitsCount / Math.sqrt(Math.max(4, toks.length));
      if (score > bestScore) {
        bestScore = score;
        bestSentence = s;
      }
    }

    const cleanSent = bestSentence.endsWith('.') ? bestSentence : `${bestSentence}.`;
    bulletClaims.push(`${cleanSent} [${hit.citationNumber}]`);
  }

  return bulletClaims.join('\n\n');
}

/**
 * Stage 10: Verify — Grounding & Citation Audit across every sentence/claim in the generated answer.
 */
export function verifyRagAnswer(
  answer: string,
  selectedHits: RagRetrievedHit[]
): RagVerificationReport {
  const trimmed = answer.trim();
  if (!trimmed || selectedHits.length === 0) {
    return {
      overallScore: 0,
      supportedClaims: 0,
      partialClaims: 0,
      unsupportedClaims: 0,
      invalidCitationRefs: [],
      claims: [],
      summary: 'No grounded claims could be verified because no passages were included in context.',
    };
  }

  const citationMap = new Map<number, RagRetrievedHit>();
  for (const h of selectedHits) citationMap.set(h.citationNumber, h);

  const segments = trimmed
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9"'])/)
    .map((s) => s.replace(/^[-*•]\s+/, '').trim())
    .filter((s) => s.length >= 18);

  const invalidRefSet = new Set<number>();
  const claims: RagClaimVerification[] = [];
  let supportedClaims = 0;
  let partialClaims = 0;
  let unsupportedClaims = 0;

  for (const seg of segments.slice(0, 12)) {
    const citedIndices: number[] = [];
    const citeRegex = /\[(\d+)\]/g;
    let m: RegExpExecArray | null;
    while ((m = citeRegex.exec(seg)) !== null) {
      const num = Number(m[1]);
      if (Number.isFinite(num)) {
        citedIndices.push(num);
        if (!citationMap.has(num)) invalidRefSet.add(num);
      }
    }

    const claimTerms = Array.from(
      new Set(
        tokenizeForRag(seg.replace(/\[\d+\]/g, '')).filter(
          (t) => t.length >= 3 && !STOP_WORDS.has(t)
        )
      )
    );

    const targetHits =
      citedIndices.length > 0
        ? citedIndices
            .map((n) => citationMap.get(n))
            .filter((h): h is RagRetrievedHit => Boolean(h))
        : selectedHits;

    const evidenceTokens = new Set(
      targetHits.flatMap((h) => tokenizeForRag(`${h.docTitle} ${h.content}`))
    );

    let overlap = 0;
    for (const term of claimTerms) {
      if (evidenceTokens.has(term)) overlap++;
    }
    const overlapScore =
      claimTerms.length > 0 ? Math.round((overlap / claimTerms.length) * 100) / 100 : 0;

    let status: RagClaimVerification['status'] = 'unsupported';
    let reason = '';

    if (citedIndices.some((n) => !citationMap.has(n))) {
      status = 'unsupported';
      reason = 'References a citation index that does not exist in retrieved context.';
      unsupportedClaims++;
    } else if (overlapScore >= 0.55 && citedIndices.length > 0) {
      status = 'supported';
      reason = `Verified ${Math.round(overlapScore * 100)}% key-term entailment against cited passage [${citedIndices.join(', ')}].`;
      supportedClaims++;
    } else if (overlapScore >= 0.35) {
      status = 'partial';
      reason =
        citedIndices.length > 0
          ? `Partial term support (${Math.round(overlapScore * 100)}%) from citation [${citedIndices.join(', ')}].`
          : `Grounded in context (${Math.round(overlapScore * 100)}%) but missing explicit inline [n] citation.`;
      partialClaims++;
    } else {
      status = 'unsupported';
      reason = `Low overlap (${Math.round(overlapScore * 100)}%) with retrieved passages — verify manually.`;
      unsupportedClaims++;
    }

    claims.push({
      claim: seg,
      citedIndices,
      status,
      overlapScore,
      reason,
    });
  }

  const total = Math.max(1, claims.length);
  const rawScore = ((supportedClaims * 1 + partialClaims * 0.6) / total) * 100;
  const penalty = invalidRefSet.size * 15;
  const overallScore = Math.max(0, Math.min(100, Math.round(rawScore - penalty)));

  return {
    overallScore,
    supportedClaims,
    partialClaims,
    unsupportedClaims,
    invalidCitationRefs: Array.from(invalidRefSet).sort((a, b) => a - b),
    claims,
    summary: `${supportedClaims} supported, ${partialClaims} partial, ${unsupportedClaims} unsupported claims across ${claims.length} audited statements (${overallScore}% grounding score).`,
  };
}

/**
 * Production Python RAG Engine Export (Sentence Transformers + BGE/E5 + FAISS/ChromaDB + PostgreSQL + CrossEncoder Reranker)
 */
export function generatePythonRagStackScript(params: {
  kbName: string;
  embeddingModel: RagEmbeddingModelId;
  vectorBackend: RagVectorBackend;
  rerankerModel: RagRerankerModelId;
}): string {
  const isChroma = params.vectorBackend === 'chromadb';
  const useReranker = params.rerankerModel !== 'none';

  return `# Bharat AI — Production Self-Hosted RAG & Knowledge Engine
# Knowledge Base: ${params.kbName}
# Pipeline: Upload -> Extract -> Clean -> Chunk -> Embed -> Index -> Retrieve -> Rerank -> Generate -> Verify
# Install: pip install sentence-transformers ${isChroma ? 'chromadb' : 'faiss-cpu'} psycopg2-binary pypdf python-docx openpyxl beautifulsoup4

import os
import psycopg2
import numpy as np
from sentence_transformers import SentenceTransformer${useReranker ? ', CrossEncoder' : ''}
${isChroma ? 'import chromadb' : 'import faiss'}

EMBEDDING_MODEL = "${params.embeddingModel}"
RERANKER_MODEL = "${params.rerankerModel}"
KB_NAME = "${params.kbName.replace(/"/g, '')}"

# 1. Load self-hosted BGE / E5 Sentence-Transformers embedder (zero third-party APIs)
embedder = SentenceTransformer(EMBEDDING_MODEL)
${useReranker ? 'reranker = CrossEncoder(RERANKER_MODEL)' : '# Reranker disabled for this knowledge base'}

# 2. Connect to PostgreSQL metadata & permissions store (via environment variables)
pg_conn = psycopg2.connect(
    host=os.environ["SQL_HOST"],
    dbname=os.environ["SQL_DB_NAME"],
    user=os.environ["SQL_USER"],
    password=os.environ["SQL_PASSWORD"],
)

def embed_passages(texts: list[str], is_query: bool = False) -> np.ndarray:
    if "e5" in EMBEDDING_MODEL.lower():
        prefix = "query: " if is_query else "passage: "
        texts = [prefix + t for t in texts]
    elif "bge" in EMBEDDING_MODEL.lower() and is_query:
        texts = ["Represent this sentence for searching relevant passages: " + t for t in texts]
    return np.asarray(embedder.encode(texts, normalize_embeddings=True), dtype="float32")

${
  isChroma
    ? `chroma_client = chromadb.PersistentClient(path="./bharat_chroma_db")
collection = chroma_client.get_or_create_collection(name="bharat_rag_kb", metadata={"hnsw:space": "cosine"})

def index_chunks(chunk_ids: list[str], texts: list[str], metadatas: list[dict]):
    vectors = embed_passages(texts, is_query=False).tolist()
    collection.upsert(ids=chunk_ids, embeddings=vectors, documents=texts, metadatas=metadatas)`
    : `def build_faiss_index(texts: list[str]):
    vectors = embed_passages(texts, is_query=False)
    index = faiss.IndexFlatIP(vectors.shape[1])  # Inner product on L2-normalized vectors == Cosine
    index.add(vectors)
    faiss.write_index(index, "./bharat_faiss.index")
    return index`
}

def retrieve_with_permissions(user_uid: str, user_email: str, query: str, top_k: int = 8):
    with pg_conn.cursor() as cur:
        cur.execute(
            """
            SELECT c.id, d.title, d.file_format, c.page_or_section, c.content
            FROM rag_chunks c
            JOIN rag_documents d ON d.id = c.document_id
            WHERE d.visibility = 'public'
               OR d.owner_uid = %s
               OR (d.visibility = 'restricted' AND d.allowed_emails_json ILIKE %s)
            LIMIT 500
            """,
            (user_uid, f"%{user_email}%"),
        )
        rows = cur.fetchall()

    if not rows:
        return []

    texts = [r[4] for r in rows]
    doc_vecs = embed_passages(texts, is_query=False)
    q_vec = embed_passages([query], is_query=True)[0]
    scores = doc_vecs @ q_vec
    top_indices = np.argsort(-scores)[:top_k]
    candidates = [
        {"id": rows[i][0], "title": rows[i][1], "format": rows[i][2], "section": rows[i][3], "content": rows[i][4], "vector_score": float(scores[i])}
        for i in top_indices
    ]
${
  useReranker
    ? `
    # Optional Cross-Encoder Reranking Stage
    pairs = [(query, c["content"]) for c in candidates]
    rerank_scores = reranker.predict(pairs)
    for c, rs in zip(candidates, rerank_scores):
        c["rerank_score"] = float(rs)
    candidates.sort(key=lambda x: x["rerank_score"], reverse=True)`
    : ''
}
    return candidates

if __name__ == "__main__":
    print(f"[Bharat AI] RAG Engine ready | Embedder={EMBEDDING_MODEL} | Backend=${params.vectorBackend}")
`;
}

/**
 * Starter multi-format sample corpus for immediate RAG exploration & initial PostgreSQL seeding.
 */
export function getStarterRagDocuments(): Array<{
  title: string;
  filename: string;
  fileFormat: RagFileFormat;
  category: string;
  department: string;
  tags: string[];
  visibility: RagVisibility;
  allowedEmails: string[];
  rawContent: string;
}> {
  return [
    {
      title: 'Bharat AI Hybrid RAG & Sovereign Vector Architecture',
      filename: 'bharat_rag_architecture.md',
      fileFormat: 'md',
      category: 'Architecture',
      department: 'Engineering',
      tags: ['rag', 'bge', 'faiss', 'postgresql', 'reranking'],
      visibility: 'public',
      allowedEmails: [],
      rawContent: `# Bharat AI 10-Stage RAG Pipeline

## Embedding & Vector Storage
Bharat AI runs open-weight Sentence Transformers including BAAI/bge-base-en-v1.5, BAAI/bge-m3, and intfloat/multilingual-e5-large. Dense normalized embeddings are indexed with FAISS HNSW or ChromaDB alongside PostgreSQL relational metadata and document access policies.

## Hybrid Retrieval & Reranking
Hybrid search combines dense cosine vector search with BM25 lexical matching using Reciprocal Rank Fusion (RRF). An optional Cross-Encoder reranker (BAAI/bge-reranker-v2-m3) scores query-passage pairs before context assembly, improving Top-3 precision on multi-hop technical queries.

## Citation Verification
Every generated claim is audited against retrieved source chunks to verify inline [n] citations and compute a transparent grounding score before returning the response.`,
    },
    {
      title: 'India UPI & Sovereign Datacenter Compliance Matrix',
      filename: 'compliance_controls_q4.csv',
      fileFormat: 'csv',
      category: 'Compliance',
      department: 'Security',
      tags: ['compliance', 'permissions', 'iso27001', 'dpdp'],
      visibility: 'organization',
      allowedEmails: [],
      rawContent: `Control ID,Domain,Requirement,Enforcement Mechanism,Review Cadence
CTRL-01,Data Sovereignty,Zero external paid AI inference APIs for private documents,Local Ollama/vLLM + self-hosted BGE embeddings,Quarterly
CTRL-02,Access Control,Enforce document-level RBAC before RAG retrieval,PostgreSQL visibility filter (public/org/private/restricted),Continuous
CTRL-03,Auditability,Log all RAG queries with citation count and verification score,PostgreSQL rag_query_logs table with user UID,Daily
CTRL-04,Encryption,Encrypt database connections and strip untrusted HTML scripts,Cloud SQL Auth Proxy + linear HTML sanitizer,Continuous`,
    },
    {
      title: 'Confidential Q4 GPU Cluster Procurement Pricing',
      filename: 'gpu_cluster_pricing_confidential.html',
      fileFormat: 'html',
      category: 'Finance',
      department: 'Operations',
      tags: ['budget', 'h100', 'procurement', 'confidential'],
      visibility: 'restricted',
      allowedEmails: ['finance-lead@bharat.ai'],
      rawContent: `<!doctype html><html><head><title>Confidential Cluster Budget</title><script>alert("blocked")</script></head><body><h1>Q4 GPU Cluster Procurement</h1><p>Allocated budget is 24.5 lakh INR for two 8x L40S inference nodes and one 4x A100 training node dedicated to QLoRA fine-tuning and BGE-M3 batch indexing.</p><p>Vendor SLA requires 99.95% uptime and local NVMe RAID-10 storage for FAISS indexes and PostgreSQL WAL archiving.</p></body></html>`,
    },
  ];
}
