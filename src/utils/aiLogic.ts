import type {
  ArtifactItem,
  ArtifactKind,
  IndicLanguage,
  KnowledgeChunk,
  RagCitation,
} from '../types/bharat';
import { UNIVERSAL_MASTER_SYSTEM_PROMPT } from './universalUnderstanding';

/**
 * Splits a document into overlapping semantic chunks respecting paragraph and sentence boundaries.
 */
export function chunkDocumentText(
  text: string,
  maxChars = 700,
  overlapChars = 120
): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushChunk = (value: string) => {
    const trimmed = value.trim();
    if (trimmed) chunks.push(trimmed);
  };

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current) {
        pushChunk(current);
        current = '';
      }
      // Split oversized paragraph by sentence or fixed window
      let start = 0;
      while (start < para.length) {
        let end = Math.min(start + maxChars, para.length);
        if (end < para.length) {
          const lastSentence = para.lastIndexOf('. ', end);
          const lastSpace = para.lastIndexOf(' ', end);
          if (lastSentence > start + maxChars * 0.5) {
            end = lastSentence + 1;
          } else if (lastSpace > start + maxChars * 0.5) {
            end = lastSpace;
          }
        }
        pushChunk(para.slice(start, end));
        if (end >= para.length) break;
        start = Math.max(end - overlapChars, start + 1);
      }
      continue;
    }

    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      pushChunk(current);
      const tail = overlapChars > 0 ? current.slice(-overlapChars).trim() : '';
      current = tail && tail.length + para.length + 2 <= maxChars
        ? `${tail}\n\n${para}`
        : para;
    }
  }

  if (current) {
    pushChunk(current);
  }

  return chunks;
}

/**
 * Computes exact cosine similarity between two numeric embedding vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'for', 'to', 'of',
  'in', 'with', 'how', 'what', 'why', 'when', 'where', 'this', 'that', 'from',
  'are', 'be', 'by', 'as', 'it', 'its', 'about', 'into', 'can', 'does', 'do',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u0d7f]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

/**
 * Deterministic lexical relevance score in [0, 1] used when vector embeddings
 * are unavailable or as a hybrid boost alongside vector cosine similarity.
 */
export function keywordRelevanceScore(query: string, documentText: string): number {
  const queryTokens = Array.from(new Set(tokenize(query)));
  if (queryTokens.length === 0) return 0;

  const docLower = documentText.toLowerCase();
  const docTokens = tokenize(documentText);
  if (docTokens.length === 0) return 0;

  const freq = new Map<string, number>();
  for (const t of docTokens) {
    freq.set(t, (freq.get(t) ?? 0) + 1);
  }

  let matched = 0;
  let weightedHits = 0;
  for (const qt of queryTokens) {
    const count = freq.get(qt) ?? 0;
    if (count > 0) {
      matched += 1;
      weightedHits += Math.min(count, 3) / 3;
    } else if (docLower.includes(qt)) {
      matched += 0.5;
      weightedHits += 0.25;
    }
  }

  const coverage = matched / queryTokens.length;
  const density = weightedHits / queryTokens.length;
  return Math.min(1, Number((coverage * 0.7 + density * 0.3).toFixed(4)));
}

/**
 * Ranks Knowledge Vault chunks using Gemini embedding cosine similarity (when present)
 * blended with lexical relevance, returning top-K cited results.
 */
export function rankChunksForQuery(
  query: string,
  queryEmbedding: number[] | null | undefined,
  chunks: KnowledgeChunk[],
  topK = 4,
  minScore = 0.15
): RagCitation[] {
  const scored: RagCitation[] = [];

  for (const chunk of chunks) {
    const lexical = keywordRelevanceScore(query, `${chunk.docTitle} ${chunk.text}`);
    let score = lexical;

    if (queryEmbedding && queryEmbedding.length > 0 && chunk.embedding && chunk.embedding.length === queryEmbedding.length) {
      const semantic = Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding));
      score = Number((semantic * 0.8 + lexical * 0.2).toFixed(4));
    }

    if (score >= minScore) {
      scored.push({
        chunkId: chunk.id,
        docId: chunk.docId,
        docTitle: chunk.docTitle,
        excerpt: chunk.text.length > 320 ? `${chunk.text.slice(0, 317).trim()}...` : chunk.text,
        score,
      });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

/**
 * Validates external URLs strictly against http/https to prevent XSS protocols.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Extracts up to 20 safe http/https URLs from user input for URL Context grounding.
 */
export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`)\]]+/gi) ?? [];
  const unique: string[] = [];
  const seen = new Set<string>();

  for (const raw of matches) {
    const cleaned = raw.replace(/[.,;:!?]+$/, '');
    if (isSafeExternalUrl(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      unique.push(cleaned);
      if (unique.length >= 20) break;
    }
  }

  return unique;
}

function classifyArtifactKind(lang: string, content: string): ArtifactKind {
  const normalized = lang.toLowerCase().trim();
  if (normalized === 'html' || normalized === 'htm') return 'html';
  if (normalized === 'svg' || (normalized === 'xml' && content.includes('<svg'))) return 'svg';
  if (normalized === 'json') return 'json';
  if (normalized === 'markdown' || normalized === 'md') return 'markdown';
  return 'code';
}

function inferArtifactTitle(lang: string, kind: ArtifactKind, content: string, index: number): string {
  // Look for explicit title comment or heading inside artifact
  const titleComment = content.match(/(?:<!--\s*title:\s*([^>]+?)\s*-->|\/\/\s*title:\s*(.+)|#\s*title:\s*(.+))/i);
  if (titleComment) {
    const found = (titleComment[1] || titleComment[2] || titleComment[3] || '').trim();
    if (found) return found.slice(0, 64);
  }

  if (kind === 'html') {
    const htmlTitle = content.match(/<title>([^<]{2,60})<\/title>/i);
    if (htmlTitle?.[1]) return htmlTitle[1].trim();
    return `Interactive Web Preview ${index + 1}`;
  }
  if (kind === 'svg') {
    const svgTitle = content.match(/<title>([^<]{2,60})<\/title>/i);
    if (svgTitle?.[1]) return svgTitle[1].trim();
    return `Architecture Diagram ${index + 1}`;
  }
  if (kind === 'markdown') {
    const mdHeading = content.match(/^#\s+(.{2,60})$/m);
    if (mdHeading?.[1]) return mdHeading[1].trim();
    return `Document Draft ${index + 1}`;
  }
  if (kind === 'json') {
    return `Structured Data ${index + 1}`;
  }

  const label = lang ? lang.toUpperCase() : 'Code';
  return `${label} Module ${index + 1}`;
}

/**
 * Extracts substantial fenced code/HTML/SVG/JSON/Markdown blocks from an assistant response
 * as first-class Canvas Artifacts.
 */
export function extractArtifactsFromMarkdown(
  markdown: string,
  messageId: string,
  conversationId: string,
  createdAt = Date.now()
): ArtifactItem[] {
  const artifacts: ArtifactItem[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)(?:[^\n]*)?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const rawLang = (match[1] || 'text').trim().toLowerCase();
    const content = match[2].trim();
    const kind = classifyArtifactKind(rawLang, content);

    // Promote interactive HTML/SVG unconditionally if non-trivial, or substantial code/docs (>= 6 lines or >= 180 chars)
    const lineCount = content.split('\n').length;
    const isRichVisual = (kind === 'html' || kind === 'svg') && content.length >= 60;
    const isSubstantialCode = lineCount >= 6 || content.length >= 180;

    if (isRichVisual || isSubstantialCode) {
      artifacts.push({
        id: `${messageId}-art-${index}`,
        title: inferArtifactTitle(rawLang, kind, content, index),
        kind,
        language: rawLang || 'text',
        content,
        messageId,
        conversationId,
        createdAt,
      });
      index += 1;
    }
  }

  return artifacts;
}

/**
 * Composes Bharat AI's production system instruction combining the Universal AI Assistant
 * Master System Prompt, persona, Indic multilingual preference, Knowledge Vault RAG context,
 * and Canvas formatting rules.
 */
export function buildBharatSystemInstruction(params: {
  personaPrompt: string;
  language: IndicLanguage;
  ragCitations?: RagCitation[];
}): string {
  const sections: string[] = [
    UNIVERSAL_MASTER_SYSTEM_PROMPT,
    params.personaPrompt.trim(),
    'Canvas Artifact Convention: Whenever the user asks for an interactive web UI, chart, calculator, visual architecture diagram, or complete source file, enclose the complete self-contained output in a single clean fenced code block (use ```svg for vector diagrams with explicit viewBox and crisp typography, ```html for standalone interactive web apps, or the exact language fence such as ```typescript or ```python). Include a concise comment at the top like `<!-- title: ... -->` or `// title: ...` so Bharat AI Canvas can label it cleanly.',
  ];

  if (params.language !== 'auto') {
    sections.push(
      `Language Requirement: Write your explanation and prose naturally in ${params.language}. Keep code identifiers and technical API symbols in standard English where appropriate.`
    );
  }

  if (params.ragCitations && params.ragCitations.length > 0) {
    const contextBlock = params.ragCitations
      .map(
        (c, i) =>
          `[Vault Source ${i + 1}: ${c.docTitle} (relevance ${(c.score * 100).toFixed(0)}%)]\n${c.excerpt}`
      )
      .join('\n\n');
    sections.push(
      `Knowledge Vault Context:\nUse the following retrieved passages from the user's Knowledge Vault whenever relevant, and cite the document title inline:\n\n${contextBlock}`
    );
  }

  return sections.filter(Boolean).join('\n\n');
}

/**
 * Derives a crisp, clean conversation title from the initial prompt.
 */
export function deriveThreadTitle(prompt: string, fallback = 'New Thread'): string {
  const cleaned = prompt
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  if (cleaned.length <= 46) return cleaned;
  const cut = cleaned.slice(0, 46);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trim()}...`;
}

/**
 * Formats byte size into human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
