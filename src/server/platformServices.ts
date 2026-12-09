import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  BackendArchitectureSummary,
  BackendModuleNode,
  DeepResearchFinding,
  DeepResearchReport,
  DocumentIntelligenceResult,
  ManagedDatasetRecord,
  RagFileFormat,
  TrainingPipelineType,
} from '../types/bharat.ts';
import { inspectDatasetText } from '../utils/performanceCore.ts';
import { researchOpenWeb } from './openResearch.ts';
import { extractDocumentContent } from './ragExtractor.ts';
import { cleanExtractedText, chunkStructuredText, detectFileFormat } from '../utils/ragEngine.ts';
import { analyzeStructuredDataset } from '../utils/agentCore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');

/* ============================================================================
 * 1. DATASET MANAGER SERVICE
 * ============================================================================ */

const SEED_DATASETS: Array<{
  id: string;
  name: string;
  description: string;
  format: 'jsonl' | 'csv' | 'txt';
  pipelineType: TrainingPipelineType;
  rawContent: string;
}> = [
  {
    id: 'ds-instruct-openweight',
    name: 'Bharat Sovereign Instruct SFT (JSONL)',
    description: 'Curated instruction-response pairs for QLoRA/LoRA fine-tuning of Qwen, Llama, and Mistral models.',
    format: 'jsonl',
    pipelineType: 'pretrained_finetune',
    rawContent: [
      '{"instruction":"Explain why KV caching accelerates transformer decoding.","input":"","output":"KV caching stores previously computed key and value projection tensors so each autoregressive step computes attention only for the new token rather than recomputing the entire prefix."}',
      '{"instruction":"Compare LoRA and QLoRA for 7B parameter models.","input":"","output":"LoRA trains low-rank adapters over FP16/BF16 weights (~18 GB VRAM), whereas QLoRA quantizes base weights to 4-bit NF4 with paged optimizers (~6.5 GB VRAM)."}',
      '{"instruction":"Write a parameterized PostgreSQL query to fetch documents by owner.","input":"","output":"SELECT id, title, visibility FROM rag_documents WHERE owner_uid = $1 ORDER BY created_at DESC LIMIT $2;"}',
      '{"instruction":"What is Reciprocal Rank Fusion in Hybrid RAG?","input":"","output":"RRF merges ranked lists from dense vector retrieval and sparse BM25 search using 1/(k + rank) so documents strong in either modality surface reliably."}',
      '{"instruction":"Explain Flash Attention memory efficiency.","input":"","output":"Flash Attention tiles Q, K, and V blocks inside fast GPU SRAM, avoiding materializing the full N x N attention matrix in high-bandwidth memory."}',
      '{"instruction":"How do approval gates improve AI agent safety?","input":"","output":"Approval gates pause automated execution before external network calls, file writes, or destructive deletions so a human operator verifies intent first."}',
    ].join('\n'),
  },
  {
    id: 'ds-bge-embeddings',
    name: 'Technical Domain Contrastive Pairs (CSV)',
    description: 'Query-passage positive/negative pairs for custom Sentence-Transformer / BGE embedding training.',
    format: 'csv',
    pipelineType: 'custom_embedding',
    rawContent: [
      'query,positive,negative',
      '"How does continuous batching work in vLLM?","vLLM PagedAttention schedules incoming requests at token boundaries to maximize GPU utilization.","FFmpeg extracts keyframes using scene detection thresholds."',
      '"How to prevent path traversal in file storage?","Resolve paths with path.resolve and enforce a trailing path separator prefix boundary check.","BGE-Reranker-v2-M3 scores cross-encoded query-passage pairs."',
      '"What does Q4_K_M quantization achieve?","4-bit k-quantization cuts 7B model memory footprint from 14 GB to roughly 4.5 GB.","Celery schedules asynchronous background tasks through Redis."',
      '"How does hybrid RAG combine search modes?","Hybrid RAG fuses cosine similarity over dense embeddings with BM25 lexical matching.","Python dataclasses generate typed boilerplate automatically."',
    ].join('\n'),
  },
  {
    id: 'ds-scratch-telemetry',
    name: 'Inference Latency Regression Corpus (CSV)',
    description: 'Numeric feature matrix for training lightweight scratch neural networks to predict latency spikes.',
    format: 'csv',
    pipelineType: 'scratch_nn',
    rawContent: [
      'prompt_tokens,batch_size,kv_cache_gb,quant_bits,ttft_ms',
      '128,1,0.5,4,34',
      '512,2,1.1,4,52',
      '1024,4,1.8,4,84',
      '2048,8,3.2,8,162',
      '4096,12,5.6,16,315',
      '256,1,0.6,8,41',
    ].join('\n'),
  },
];

const managedDatasets: ManagedDatasetRecord[] = SEED_DATASETS.map((seed) => {
  const stats = inspectDatasetText(seed.rawContent, seed.format);
  return {
    id: seed.id,
    name: seed.name,
    description: seed.description,
    format: seed.format,
    pipelineType: seed.pipelineType,
    rowCount: stats.rowCount,
    validRows: stats.validRows,
    duplicateRows: stats.duplicateRows,
    avgTokensPerRow: stats.avgTokensPerRow,
    sizeBytes: Buffer.byteLength(seed.rawContent, 'utf8'),
    trainCount: stats.trainCount,
    valCount: stats.valCount,
    testCount: stats.testCount,
    sampleRows: stats.sampleRows,
    rawContent: seed.rawContent,
    createdAt: new Date().toISOString(),
  };
});

export function listManagedDatasets(): ManagedDatasetRecord[] {
  return [...managedDatasets];
}

export function createManagedDataset(input: {
  name: string;
  description?: string;
  format: 'jsonl' | 'csv' | 'txt';
  pipelineType: TrainingPipelineType;
  rawContent: string;
}): { dataset: ManagedDatasetRecord; errors: string[] } {
  const name = input.name.trim().slice(0, 120);
  if (!name) throw new Error('Dataset name is required.');
  const rawContent = input.rawContent.slice(0, 1024 * 1024); // 1 MB cap
  const stats = inspectDatasetText(rawContent, input.format);
  if (stats.validRows === 0) {
    throw new Error(stats.errors[0] || 'Dataset contains zero valid rows.');
  }

  const record: ManagedDatasetRecord = {
    id: `ds-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    description: (input.description || '').trim().slice(0, 400),
    format: input.format,
    pipelineType: input.pipelineType,
    rowCount: stats.rowCount,
    validRows: stats.validRows,
    duplicateRows: stats.duplicateRows,
    avgTokensPerRow: stats.avgTokensPerRow,
    sizeBytes: Buffer.byteLength(rawContent, 'utf8'),
    trainCount: stats.trainCount,
    valCount: stats.valCount,
    testCount: stats.testCount,
    sampleRows: stats.sampleRows,
    rawContent,
    createdAt: new Date().toISOString(),
  };

  managedDatasets.unshift(record);
  if (managedDatasets.length > 50) managedDatasets.length = 50;
  return { dataset: record, errors: stats.errors };
}

export function deleteManagedDataset(id: string): boolean {
  const idx = managedDatasets.findIndex((d) => d.id === id);
  if (idx === -1) return false;
  managedDatasets.splice(idx, 1);
  return true;
}

/* ============================================================================
 * 2. DEEP RESEARCH ENGINE (SEARXNG / WIKIPEDIA / ARXIV)
 * ============================================================================ */

export async function runDeepResearch(
  query: string,
  depth: 'quick' | 'standard' | 'comprehensive' = 'standard'
): Promise<DeepResearchReport> {
  const start = Date.now();
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) throw new Error('Research topic is required.');

  const subQueries: string[] = [cleanQuery];
  if (depth === 'standard' || depth === 'comprehensive') {
    subQueries.push(`${cleanQuery} architecture benchmarks`);
  }
  if (depth === 'comprehensive') {
    subQueries.push(`${cleanQuery} open source research paper`);
    subQueries.push(`${cleanQuery} limitations trade-offs`);
  }

  const maxPerQuery = depth === 'quick' ? 4 : depth === 'standard' ? 5 : 5;
  const results = await Promise.all(
    subQueries.map(async (sq) => ({
      subQuery: sq,
      items: await researchOpenWeb(sq, maxPerQuery),
    }))
  );

  const seenUris = new Set<string>();
  const findings: DeepResearchFinding[] = [];

  for (const batch of results) {
    for (const item of batch.items) {
      if (seenUris.has(item.uri)) continue;
      seenUris.add(item.uri);
      findings.push({
        title: item.title,
        uri: item.uri,
        provider: item.provider || 'Open Research',
        snippet: item.snippet || 'Retrieved open reference.',
        subQuery: batch.subQuery,
      });
    }
  }

  const synthesisLines: string[] = [
    `# Deep Research Brief: ${cleanQuery}`,
    '',
    `- **Research Depth:** ${depth.charAt(0).toUpperCase() + depth.slice(1)} (${subQueries.length} query angles executed)`,
    `- **Verified Open Sources:** ${findings.length} unique citations (Self-Hosted SearXNG / Wikipedia / arXiv)`,
    `- **Zero Paid Search or LLM APIs:** Executed strictly via sovereign open retrieval`,
    '',
    '## Executive Synthesis',
    findings.length > 0
      ? findings
          .slice(0, 5)
          .map((f, idx) => `${idx + 1}. **${f.title}**: ${f.snippet}`)
          .join('\n')
      : 'No external documents were returned by the open index for this query. Try broadening the keywords or configuring a local SearXNG endpoint in **Settings**.',
    '',
    '## Research Angles Explored',
    ...subQueries.map((sq, i) => `- **Angle ${i + 1}:** ${sq}`),
  ];

  if (findings.length > 0) {
    synthesisLines.push(
      '',
      '## Source Citations',
      ...findings.map(
        (f, idx) => `[${idx + 1}] **[${f.title}](${f.uri})** — *${f.provider}*`
      )
    );
  }

  return {
    id: `res-${Date.now()}`,
    query: cleanQuery,
    depth,
    subQueries,
    findings,
    synthesisMarkdown: synthesisLines.join('\n'),
    durationMs: Date.now() - start,
    createdAt: new Date().toISOString(),
  };
}

/* ============================================================================
 * 3. DOCUMENT INTELLIGENCE ENGINE
 * ============================================================================ */

export async function analyzeDocumentIntelligence(input: {
  filename: string;
  mimeType?: string;
  rawText?: string;
  base64Data?: string;
  question?: string;
}): Promise<DocumentIntelligenceResult> {
  const filename = (input.filename || 'document.txt').trim().slice(0, 140);
  const format: RagFileFormat = detectFileFormat(filename, input.mimeType);

  let rawText = typeof input.rawText === 'string' ? input.rawText : '';
  if (!rawText && input.base64Data) {
    const extracted = await extractDocumentContent({
      filename,
      explicitFormat: format,
      base64Data: input.base64Data,
    });
    rawText = extracted.rawText;
  }

  if (!rawText.trim()) {
    throw new Error('Provide document text or upload a supported file (PDF, DOCX, TXT, CSV, XLSX, MD, HTML).');
  }

  const cleaned = cleanExtractedText(rawText, format).cleaned;
  const chunks = chunkStructuredText(cleaned, {
    strategy: 'recursive_semantic',
    chunkSizeChars: 550,
    overlapChars: 80,
  });

  const words = cleaned.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const readingMinutes = Math.max(1, Math.round(wordCount / 220));

  const plainForSummary = cleaned
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1');

  const sentences = plainForSummary
    .split(/\n+/)
    .flatMap((para) => para.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length > 28 && !/^\d+\.\s+[A-Z][\w\s]{2,32}$/.test(s));

  const freq = new Map<string, number>();
  for (const w of plainForSummary.toLowerCase().match(/[a-z]{4,}/g) ?? []) {
    freq.set(w, (freq.get(w) ?? 0) + 1);
  }

  const scoredSentences = sentences.map((s, idx) => {
    const terms = s.toLowerCase().match(/[a-z]{4,}/g) ?? [];
    const score =
      terms.reduce((sum, t) => sum + (freq.get(t) ?? 0), 0) / Math.max(1, terms.length) +
      (idx === 0 ? 1.2 : 0);
    return { s, idx, score };
  });

  const topSentences = scoredSentences
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.s);

  const summary =
    topSentences.slice(0, 3).join(' ') || plainForSummary.slice(0, 420);

  // Extract capitalized phrases / technical entities
  const entityMatches = plainForSummary.match(/\b[A-Z][A-Za-z0-9+._-]{2,}(?:\s+[A-Z][A-Za-z0-9+._-]{2,}){0,2}\b/g) ?? [];
  const entityCounts = new Map<string, number>();
  for (const e of entityMatches) {
    if (/^(The|This|That|With|From|When|Where|Here|There|These|Those|Section)$/.test(e)) continue;
    entityCounts.set(e, (entityCounts.get(e) ?? 0) + 1);
  }
  const entities = [...entityCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([e]) => e);

  // Optional direct extractive Q&A over chunks
  let qaAnswer: string | undefined;
  const question = input.question?.trim();
  if (question) {
    const qTerms = question.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [];
    const ranked = chunks
      .map((ch) => {
        const lower = ch.content.toLowerCase();
        const hits = qTerms.reduce((sum, t) => sum + (lower.includes(t) ? 1 : 0), 0);
        return { ch, hits };
      })
      .sort((a, b) => b.hits - a.hits);

    const best = ranked[0];
    if (best && best.hits > 0) {
      const cleanChunk = best.ch.content.replace(/^#{1,6}\s+/gm, '').trim();
      qaAnswer = `Matched in ${best.ch.pageOrSection} (Chunk #${best.ch.chunkIndex + 1}):\n\n${cleanChunk}`;
    } else {
      qaAnswer = `No direct lexical match found for "${question}" in ${filename}. Top document summary:\n\n${summary}`;
    }
  }

  let csvStats = undefined;
  if (format === 'csv') {
    try {
      csvStats = analyzeStructuredDataset(rawText, 'csv');
    } catch {
      csvStats = undefined;
    }
  }

  return {
    filename,
    format,
    rawCharCount: rawText.length,
    cleanCharCount: cleaned.length,
    wordCount,
    chunkCount: chunks.length,
    readingMinutes,
    summary,
    keyPoints: topSentences.length > 0 ? topSentences : [cleaned.slice(0, 220)],
    entities,
    qaAnswer,
    extractedPreview: cleaned.slice(0, 1800),
    csvStats,
  };
}

/* ============================================================================
 * 4. MODULAR PYTHON FASTAPI BACKEND ARCHITECTURE INSPECTOR
 * ============================================================================ */

const MODULE_ROLES: Array<{ dir: string; category: string; role: string }> = [
  { dir: 'backend/app/api', category: 'API Layer', role: 'FastAPI REST & SSE streaming routers' },
  { dir: 'backend/app/core', category: 'Core', role: 'Typed config, structured JSON logging, exception handlers' },
  { dir: 'backend/app/database', category: 'Persistence', role: 'SQLAlchemy 2.0 PostgreSQL engine, sessions & Alembic hooks' },
  { dir: 'backend/app/models', category: 'ORM Models', role: 'Users, Conversations, Knowledge Bases, Training & Metrics tables' },
  { dir: 'backend/app/schemas', category: 'Validation', role: 'Pydantic v2 request/response contracts' },
  { dir: 'backend/app/services', category: 'Services', role: 'Domain business logic & service registry' },
  { dir: 'backend/app/orchestration', category: 'Orchestration', role: 'Central Intelligent Model Router & failover controller' },
  { dir: 'backend/app/ml/llm', category: 'ML · LLM', role: 'Ollama / vLLM / llama.cpp streaming open-weight inference' },
  { dir: 'backend/app/ml/reasoning', category: 'ML · Reasoning', role: 'Multi-step verification & CoT redaction engine' },
  { dir: 'backend/app/ml/coding', category: 'ML · Coding', role: 'Multi-language generation & isolated sandbox runner' },
  { dir: 'backend/app/ml/vision', category: 'ML · Vision', role: 'OCR, VQA, object recognition & multi-image comparison' },
  { dir: 'backend/app/ml/image_generation', category: 'ML · Image Gen', role: 'ComfyUI Flux/SDXL text-to-image, inpaint & upscale' },
  { dir: 'backend/app/ml/video_generation', category: 'ML · Video Gen', role: 'Wan2.1 / CogVideoX text-to-video & image-to-video' },
  { dir: 'backend/app/ml/video_editing', category: 'ML · Video Edit', role: 'FFmpeg trimming, scene splitting, merging & subtitles' },
  { dir: 'backend/app/ml/audio', category: 'ML · Audio', role: 'Faster-Whisper STT, Kokoro TTS & noise reduction' },
  { dir: 'backend/app/ml/embeddings', category: 'ML · Embeddings', role: 'Sentence-Transformers BGE / E5 dense vectorizers' },
  { dir: 'backend/app/rag', category: 'RAG Engine', role: 'Extract -> Clean -> Chunk -> Embed -> Hybrid Search -> Rerank' },
  { dir: 'backend/app/agents', category: 'Agents', role: 'Single & multi-agent planner, tool registry & approval gates' },
  { dir: 'backend/app/training', category: 'Training', role: 'PyTorch, PEFT, LoRA/QLoRA, Scratch NN & Accelerate pipelines' },
  { dir: 'backend/app/evaluation', category: 'Evaluation', role: '5-domain automated intelligence rubric & sandbox grader' },
  { dir: 'backend/app/storage', category: 'Storage', role: 'Path-confined local artifact & media object store' },
  { dir: 'backend/app/workers', category: 'Task Queue', role: 'Celery + Redis asynchronous job workers' },
  { dir: 'backend/app/security', category: 'Security', role: 'JWT / Firebase token verification & RBAC authorization' },
  { dir: 'backend/app/monitoring', category: 'Monitoring', role: 'TTFT, TPS, GPU VRAM, CPU/RAM & queue telemetry collector' },
];

export function inspectBackendArchitecture(): BackendArchitectureSummary {
  const modules: BackendModuleNode[] = [];
  let totalPythonFiles = 0;

  const mainPy = path.join(PROJECT_ROOT, 'backend', 'app', 'main.py');
  if (fs.existsSync(mainPy)) totalPythonFiles += 1;

  for (const mod of MODULE_ROLES) {
    const absDir = path.join(PROJECT_ROOT, mod.dir);
    let files: string[] = [];
    if (fs.existsSync(absDir) && fs.statSync(absDir).isDirectory()) {
      files = fs
        .readdirSync(absDir)
        .filter((f) => f.endsWith('.py') || f.endsWith('.ini') || f.endsWith('.yml'))
        .sort();
      totalPythonFiles += files.filter((f) => f.endsWith('.py')).length;
    }
    modules.push({
      path: mod.dir,
      category: mod.category,
      role: mod.role,
      fileCount: files.length,
      files,
    });
  }

  return {
    framework: 'Python 3.11 · FastAPI · Pydantic v2 · SQLAlchemy 2.0 · PostgreSQL · Redis · Celery',
    runtimeStack: [
      'FastAPI (ASGI / Uvicorn)',
      'Pydantic v2 Validation',
      'SQLAlchemy 2.0 + Alembic Migrations',
      'PostgreSQL (Cloud SQL)',
      'Redis Broker & Cache',
      'Celery Async Workers',
      'SSE Token Streaming',
    ],
    totalPythonFiles,
    modules,
  };
}
