import type {
  DatasetPreprocessConfig,
  DatasetValidationIssue,
  FeasibilityCheckResult,
  FineTuneAdapterMethod,
  PreparedDatasetResult,
  TokenizerStats,
  TrainingHardwareRuntime,
  TrainingJobConfig,
  TrainingPipelineType,
} from '../types/bharat.ts';
import { estimateTrainingVramGb } from './mlOpsLogic.ts';

export const DEFAULT_PREPROCESS_CONFIG: DatasetPreprocessConfig = {
  lowercase: false,
  normalizeUnicode: true,
  deduplicate: true,
  stripHtml: true,
  minChars: 8,
  maxSeqLength: 512,
  vocabLimit: 4096,
  trainRatio: 0.7,
  valRatio: 0.15,
  testRatio: 0.15,
  seed: 42,
};

// Realistic seed datasets for each of the 3 distinct training pipelines
export const SEED_SCRATCH_NN_DATASET = [
  { text: 'Write a Python binary search tree with O(log n) lookup and unit tests', label: 'coding' },
  { text: 'Debug TypeScript async race condition in Express middleware handler', label: 'coding' },
  { text: 'Optimize PostgreSQL composite B-tree index for range queries', label: 'coding' },
  { text: 'Refactor Rust borrow checker lifetime error in ring buffer parser', label: 'coding' },
  { text: 'Implement Kahn topological sort with cycle detection in JavaScript', label: 'coding' },
  { text: 'Build Docker multi-stage build for FastAPI microservice', label: 'coding' },
  { text: 'Fix memory leak in C++ smart pointer graph traversal code', label: 'coding' },
  { text: 'Write SQL window function computing 7-day rolling revenue average', label: 'coding' },
  { text: 'Compute exact integral of x^2 exp(-x) from zero to infinity', label: 'math_science' },
  { text: 'Prove every real symmetric matrix with positive eigenvalues is invertible', label: 'math_science' },
  { text: 'Calculate Carnot heat engine maximum efficiency between 600K and 300K', label: 'math_science' },
  { text: 'Derive Bayes posterior probability given 2% prevalence and 95% sensitivity', label: 'math_science' },
  { text: 'Find critical point minimizing f(x) = x^2 + 16/x using second derivative', label: 'math_science' },
  { text: 'Determine limiting reactant in 2 H2 + O2 -> 2 H2O stoichiometry', label: 'math_science' },
  { text: 'Compute RC circuit time constant and capacitor stored energy in millijoules', label: 'math_science' },
  { text: 'Calculate two-sided z-statistic and 95% confidence interval for battery mean', label: 'math_science' },
  { text: 'Draft executive summary of Q4 sovereign AI cluster procurement budget', label: 'operations' },
  { text: 'Plan zero-downtime database migration rollback strategy for payments ledger', label: 'operations' },
  { text: 'Schedule two cold-chain vaccine delivery vans under 12-hour constraint', label: 'operations' },
  { text: 'Compare compliance audit checklists for ISO 27001 datacenter security', label: 'operations' },
  { text: 'Allocate 24 lakh GPU inference cluster budget across three SLAs', label: 'operations' },
  { text: 'Write incident postmortem timeline and action items for regional outage', label: 'operations' },
  { text: 'Prepare quarterly vendor SLA renewal review for cloud storage contract', label: 'operations' },
  { text: 'Outline disaster recovery failover runbook for multi-region cluster', label: 'operations' },
]
  .map((row) => JSON.stringify(row))
  .join('\n');

export const SEED_EMBEDDING_DATASET = [
  {
    anchor: 'How does QLoRA reduce GPU VRAM during LLM fine-tuning?',
    positive: 'QLoRA quantizes frozen base weights to 4-bit NF4 and trains low-rank LoRA adapters in BF16.',
    negative: 'FFmpeg trims video clips and extracts keyframe thumbnails using local codecs.',
  },
  {
    anchor: 'What is the time complexity of merging overlapping intervals?',
    positive: 'Sorting intervals first takes O(n log n) time followed by a linear O(n) merge pass.',
    negative: 'A Carnot engine efficiency depends strictly on hot and cold Kelvin temperatures.',
  },
  {
    anchor: 'How do you prevent SQL injection in Node.js database routes?',
    positive: 'Use parameterized prepared statements instead of interpolating untrusted input into SQL strings.',
    negative: 'Cold-chain vaccine logistics require 2 to 8 Celsius temperature holdover monitoring.',
  },
  {
    anchor: 'Why use Hugging Face Accelerate for PyTorch model training?',
    positive: 'Accelerate handles mixed precision, multi-GPU DDP, FSDP, and transparent CPU fallback.',
    negative: 'Bayes theorem adjusts diagnostic test sensitivity by the disease base-rate prevalence.',
  },
  {
    anchor: 'How does InfoNCE contrastive loss train custom embedding models?',
    positive: 'InfoNCE pulls matching anchor-positive pairs closer in cosine space while pushing negatives apart.',
    negative: 'Docker Compose defines multi-container local services such as Ollama and ComfyUI.',
  },
  {
    anchor: 'What is the purpose of a held-out validation split in training?',
    positive: 'Validation splits monitor generalization loss per epoch and select the best checkpoint without overfitting.',
    negative: 'Audio denoising applies high-pass and FFT spectral filters to remove background hiss.',
  },
  {
    anchor: 'How does an LRU cache maintain O(1) get and put latency?',
    positive: 'Combining a hash map with a doubly linked list enables constant-time lookup and recency eviction.',
    negative: 'Enzymes denature at high temperatures when thermal energy breaks active-site hydrogen bonds.',
  },
  {
    anchor: 'How do you run an expand-and-contract zero-downtime column migration?',
    positive: 'Add a nullable BIGINT column, dual-write new rows, backfill in throttled batches, and index concurrently.',
    negative: 'Spectral theorem states real symmetric matrices have orthogonal eigenvectors and real eigenvalues.',
  },
  {
    anchor: 'How do local open-weight models protect enterprise data sovereignty?',
    positive: 'Self-hosting Ollama or vLLM keeps prompts, documents, and weights strictly on private infrastructure.',
    negative: 'Topological sort detects cycles in directed graphs when fewer than V nodes reach zero in-degree.',
  },
  {
    anchor: 'What does gradient checkpointing trade off during transformer training?',
    positive: 'Gradient checkpointing recomputes intermediate activations during backprop to save GPU memory.',
    negative: 'Capacitor charging through a series resistor dissipates half of source energy as heat.',
  },
  {
    anchor: 'How do PEFT LoRA adapters support fast model versioning?',
    positive: 'Small rank-decomposed adapter weights can be saved, versioned, and merged independently of base weights.',
    negative: 'Whisper transcribes multilingual speech audio locally with word-level timestamps.',
  },
  {
    anchor: 'Why must training experiments record random seeds and dataset hashes?',
    positive: 'Fixed seeds and SHA-256 dataset digests ensure deterministic splits and reproducible benchmark audits.',
    negative: 'Standard error shrinks with the square root of sample size in statistical hypothesis testing.',
  },
]
  .map((row) => JSON.stringify(row))
  .join('\n');

export const SEED_PRETRAINED_FINETUNE_DATASET = [
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'Explain why 4-bit NF4 QLoRA is effective on a single 24GB GPU.' },
      { role: 'assistant', content: 'NF4 quantization stores frozen 7B–14B weights in ~0.55 bytes per parameter while keeping trainable LoRA adapters and compute in BF16, fitting comfortably within 24GB VRAM.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'How should we evaluate a newly fine-tuned open-weight checkpoint?' },
      { role: 'assistant', content: 'Run the versioned 5-domain Intelligence Evaluation suite covering mathematics, logic, sandboxed programming, science, and complex problem solving, and compare deltas against the base model.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'Inspect this multimodal factory gauge image and report anomalies.' },
      { role: 'assistant', content: 'When fine-tuning Qwen2.5-VL or Llama-3.2-Vision, pair image paths/tokens with structured diagnostic captions so the vision projector and language LoRA layers align accurately.' },
    ],
    image: 'samples/factory_gauge_01.png',
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'Summarize the difference between LoRA rank r=8 and r=32.' },
      { role: 'assistant', content: 'Higher LoRA rank increases trainable adapter capacity for complex domain shifts at a modest memory cost, whereas r=8 reduces overfitting on smaller curated datasets.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'Write a concise Python check to verify CUDA availability with CPU fallback.' },
      { role: 'assistant', content: 'Use `device = torch.device("cuda" if torch.cuda.is_available() else "cpu")` or delegate device placement cleanly to Hugging Face `Accelerate`.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'Why should we split data into train, validation, and test sets before preprocessing statistics?' },
      { role: 'assistant', content: 'Fitting vocabulary or normalization parameters only on training data prevents data leakage and yields an unbiased generalization estimate on the held-out test split.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'How does cosine learning rate decay with warmup stabilize fine-tuning?' },
      { role: 'assistant', content: 'Linear warmup prevents early gradient spikes from corrupting pretrained representations, and cosine annealing smoothly settles weights into a flatter minimum.' },
    ],
  },
  {
    messages: [
      { role: 'system', content: 'You are Bharat AI, an independent self-hosted open-weight engineering assistant.' },
      { role: 'user', content: 'What hardware is needed before attempting foundation-model pretraining?' },
      { role: 'assistant', content: 'Training a frontier-scale foundation model from scratch requires multi-node H100/B200 distributed GPU clusters (FSDP/Megatron), trillions of curated tokens, and fault-tolerant checkpoint storage.' },
    ],
  },
]
  .map((row) => JSON.stringify(row))
  .join('\n');

export function getSeedDatasetForPipeline(pipeline: TrainingPipelineType): string {
  if (pipeline === 'scratch_nn') return SEED_SCRATCH_NN_DATASET;
  if (pipeline === 'custom_embedding') return SEED_EMBEDDING_DATASET;
  return SEED_PRETRAINED_FINETUNE_DATASET;
}

/**
 * Deterministic 64-bit FNV-1a hex fingerprint (pure JS, works identically in browser & Node).
 */
export function computeDeterministicHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `fp-${part1}${part2}`;
}

/**
 * Deterministic Mulberry32 PRNG for reproducible train/val/test splitting.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deterministicSplit<T>(
  items: T[],
  ratios: { trainRatio: number; valRatio: number; testRatio: number },
  seed: number
): { train: T[]; val: T[]; test: T[] } {
  if (items.length === 0) return { train: [], val: [], test: [] };

  const copy = [...items];
  const rand = mulberry32(Number.isFinite(seed) ? Math.floor(seed) : 42);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  const totalRatio = Math.max(0.01, ratios.trainRatio + ratios.valRatio + ratios.testRatio);
  const normTrain = ratios.trainRatio / totalRatio;
  const normVal = ratios.valRatio / totalRatio;

  if (copy.length < 3) {
    return {
      train: copy.slice(0, 1),
      val: copy.slice(1, 2),
      test: copy.slice(2),
    };
  }

  let trainCount = Math.max(1, Math.round(copy.length * normTrain));
  let valCount = Math.max(1, Math.round(copy.length * normVal));
  if (trainCount + valCount >= copy.length) {
    trainCount = Math.max(1, copy.length - 2);
    valCount = 1;
  }
  const testCount = Math.max(1, copy.length - trainCount - valCount);
  // Adjust trainCount if rounding pushed sum over copy.length
  const finalTrain = copy.length - valCount - testCount;

  return {
    train: copy.slice(0, finalTrain),
    val: copy.slice(finalTrain, finalTrain + valCount),
    test: copy.slice(finalTrain + valCount),
  };
}

function cleanText(raw: string, cfg: DatasetPreprocessConfig): string {
  let text = raw;
  if (cfg.normalizeUnicode) text = text.normalize('NFC');
  if (cfg.stripHtml) text = text.replace(/<[^>]{1,120}>/g, ' ');
  text = text.replace(/\s+/g, ' ').trim();
  if (cfg.lowercase) text = text.toLowerCase();
  return text;
}

export function tokenizeText(text: string): string[] {
  if (!text) return [];
  const matches = text.toLowerCase().match(/[a-z0-9_]+|[\u0900-\u0d7f]+|[^\s\w]/g);
  return matches ? matches : [];
}

function parseCsvRows(raw: string): Array<Record<string, string>> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const rows: Array<Record<string, string>> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitCsvLine(lines[i]);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    rows.push(obj);
  }
  return rows;
}

export interface ParsedPipelineDataset {
  summary: PreparedDatasetResult;
  splits: {
    train: Array<Record<string, unknown>>;
    val: Array<Record<string, unknown>>;
    test: Array<Record<string, unknown>>;
  };
}

/**
 * Full end-to-end deterministic dataset validation, preprocessing, tokenization, and seeded splitting
 * across all three pipelines (Scratch NN, Custom Embeddings, Pretrained LLM/Multimodal).
 */
export function prepareTrainingDataset(params: {
  pipeline: TrainingPipelineType;
  datasetName: string;
  rawText: string;
  preprocess: DatasetPreprocessConfig;
}): ParsedPipelineDataset {
  const { pipeline, datasetName, preprocess } = params;
  const trimmed = (params.rawText ?? '').trim();
  const invalidIssues: DatasetValidationIssue[] = [];
  let rawObjects: Array<{ line: number; obj: Record<string, unknown> }> = [];

  if (!trimmed) {
    return {
      summary: {
        pipeline,
        datasetName,
        datasetHash: computeDeterministicHash('empty'),
        rawRowCount: 0,
        validRowCount: 0,
        removedDuplicates: 0,
        filteredShortRows: 0,
        invalidIssues: [{ line: 1, reason: 'Dataset is empty. Upload JSONL, JSON, or CSV rows.' }],
        splitCounts: { train: 0, val: 0, test: 0 },
        tokenizerStats: {
          strategy: pipeline === 'pretrained_finetune' ? 'bpe_subword_approx' : 'word_vocab_builder',
          vocabSize: 0,
          totalTokens: 0,
          avgTokensPerSample: 0,
          maxTokensInSample: 0,
          truncatedSamples: 0,
          topTokens: [],
        },
        samplePreview: [],
      },
      splits: { train: [], val: [], test: [] },
    };
  }

  // Detect JSON array, JSONL, or CSV
  if (trimmed.startsWith('[')) {
    try {
      const arr = JSON.parse(trimmed) as unknown;
      if (Array.isArray(arr)) {
        rawObjects = arr.slice(0, 5000).map((item, idx) => ({
          line: idx + 1,
          obj: item && typeof item === 'object' ? (item as Record<string, unknown>) : {},
        }));
      }
    } catch {
      invalidIssues.push({ line: 1, reason: 'Invalid JSON array syntax.' });
    }
  } else if (trimmed.startsWith('{')) {
    const lines = trimmed.split(/\r?\n/).slice(0, 5000);
    lines.forEach((lineText, idx) => {
      const clean = lineText.trim();
      if (!clean) return;
      try {
        const parsed = JSON.parse(clean) as unknown;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          invalidIssues.push({ line: idx + 1, reason: 'Line must be a JSON object.' });
        } else {
          rawObjects.push({ line: idx + 1, obj: parsed as Record<string, unknown> });
        }
      } catch {
        invalidIssues.push({ line: idx + 1, reason: 'Invalid JSONL syntax.' });
      }
    });
  } else {
    const csvRows = parseCsvRows(trimmed).slice(0, 5000);
    if (csvRows.length === 0) {
      invalidIssues.push({ line: 1, reason: 'Could not parse CSV header and rows.' });
    } else {
      rawObjects = csvRows.map((obj, idx) => ({ line: idx + 2, obj }));
    }
  }

  const seenFingerprints = new Set<string>();
  let removedDuplicates = 0;
  let filteredShortRows = 0;
  const cleanedRows: Array<Record<string, unknown>> = [];
  const labelSet = new Set<string>();
  const tokenFreq = new Map<string, number>();
  let totalTokens = 0;
  let maxTokensInSample = 0;
  let truncatedSamples = 0;

  for (const { line, obj } of rawObjects) {
    if (pipeline === 'scratch_nn') {
      const rawTextVal = String(obj.text ?? obj.input ?? obj.prompt ?? '');
      const rawLabelVal = String(obj.label ?? obj.class ?? obj.target ?? '').trim();
      if (!rawTextVal.trim() || !rawLabelVal) {
        invalidIssues.push({
          line,
          reason: 'Scratch NN row requires non-empty `text` (or `input`) and `label` fields.',
        });
        continue;
      }
      const cleanedText = cleanText(rawTextVal, preprocess);
      if (cleanedText.length < preprocess.minChars) {
        filteredShortRows++;
        continue;
      }
      const dedupeKey = `${cleanedText}||${rawLabelVal.toLowerCase()}`;
      if (preprocess.deduplicate && seenFingerprints.has(dedupeKey)) {
        removedDuplicates++;
        continue;
      }
      seenFingerprints.add(dedupeKey);
      labelSet.add(rawLabelVal);

      const tokens = tokenizeText(cleanedText);
      if (tokens.length > preprocess.maxSeqLength) truncatedSamples++;
      const boundedTokens = tokens.slice(0, preprocess.maxSeqLength);
      totalTokens += boundedTokens.length;
      if (boundedTokens.length > maxTokensInSample) maxTokensInSample = boundedTokens.length;
      for (const tok of boundedTokens) {
        tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
      }
      cleanedRows.push({
        text: cleanedText,
        label: rawLabelVal,
        tokenCount: boundedTokens.length,
      });
    } else if (pipeline === 'custom_embedding') {
      const anchor = cleanText(String(obj.anchor ?? obj.query ?? obj.text_a ?? ''), preprocess);
      const positive = cleanText(String(obj.positive ?? obj.passage ?? obj.text_b ?? ''), preprocess);
      const negative = cleanText(String(obj.negative ?? obj.hard_negative ?? ''), preprocess);

      if (!anchor || !positive) {
        invalidIssues.push({
          line,
          reason: 'Embedding row requires `anchor` (or `query`) and `positive` (or `passage`) text.',
        });
        continue;
      }
      if (anchor.length < preprocess.minChars || positive.length < preprocess.minChars) {
        filteredShortRows++;
        continue;
      }
      const dedupeKey = `${anchor}||${positive}`;
      if (preprocess.deduplicate && seenFingerprints.has(dedupeKey)) {
        removedDuplicates++;
        continue;
      }
      seenFingerprints.add(dedupeKey);

      const allToks = [
        ...tokenizeText(anchor),
        ...tokenizeText(positive),
        ...(negative ? tokenizeText(negative) : []),
      ];
      if (allToks.length > preprocess.maxSeqLength) truncatedSamples++;
      const bounded = allToks.slice(0, preprocess.maxSeqLength);
      totalTokens += bounded.length;
      if (bounded.length > maxTokensInSample) maxTokensInSample = bounded.length;
      for (const tok of bounded) {
        tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
      }

      cleanedRows.push({
        anchor,
        positive,
        ...(negative ? { negative } : {}),
        tokenCount: bounded.length,
      });
    } else {
      // Pretrained Language & Multimodal Fine-Tuning
      let combinedText = '';
      let normalizedRow: Record<string, unknown> | null = null;

      if (Array.isArray(obj.messages) && obj.messages.length >= 2) {
        const cleanedMessages: Array<{ role: string; content: string }> = [];
        let validMsgs = true;
        for (const m of obj.messages) {
          if (
            !m ||
            typeof m !== 'object' ||
            typeof (m as { role?: unknown }).role !== 'string' ||
            typeof (m as { content?: unknown }).content !== 'string'
          ) {
            validMsgs = false;
            break;
          }
          const c = cleanText((m as { content: string }).content, preprocess);
          cleanedMessages.push({ role: (m as { role: string }).role, content: c });
        }
        if (!validMsgs) {
          invalidIssues.push({ line, reason: 'Each entry in `messages` must have string role & content.' });
          continue;
        }
        combinedText = cleanedMessages.map((m) => m.content).join(' ');
        normalizedRow = {
          messages: cleanedMessages,
          ...(typeof obj.image === 'string' && obj.image.trim() ? { image: obj.image.trim() } : {}),
        };
      } else if (typeof obj.instruction === 'string' && typeof obj.output === 'string') {
        const inst = cleanText(obj.instruction, preprocess);
        const inp = typeof obj.input === 'string' ? cleanText(obj.input, preprocess) : '';
        const out = cleanText(obj.output, preprocess);
        combinedText = `${inst} ${inp} ${out}`.trim();
        normalizedRow = {
          instruction: inst,
          ...(inp ? { input: inp } : {}),
          output: out,
          ...(typeof obj.image === 'string' && obj.image.trim() ? { image: obj.image.trim() } : {}),
        };
      } else {
        invalidIssues.push({
          line,
          reason: 'Pretrained fine-tuning row requires `messages` (>=2 turns) or `instruction` + `output`.',
        });
        continue;
      }

      if (combinedText.length < preprocess.minChars) {
        filteredShortRows++;
        continue;
      }
      if (preprocess.deduplicate && seenFingerprints.has(combinedText)) {
        removedDuplicates++;
        continue;
      }
      seenFingerprints.add(combinedText);

      const tokens = tokenizeText(combinedText);
      if (tokens.length > preprocess.maxSeqLength) truncatedSamples++;
      const bounded = tokens.slice(0, preprocess.maxSeqLength);
      totalTokens += bounded.length;
      if (bounded.length > maxTokensInSample) maxTokensInSample = bounded.length;
      for (const tok of bounded) {
        tokenFreq.set(tok, (tokenFreq.get(tok) ?? 0) + 1);
      }

      cleanedRows.push({
        ...normalizedRow,
        tokenCount: bounded.length,
      });
    }
  }

  const sortedVocab = Array.from(tokenFreq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, Math.max(32, preprocess.vocabLimit));

  const tokenizerStats: TokenizerStats = {
    strategy: pipeline === 'pretrained_finetune' ? 'bpe_subword_approx' : 'word_vocab_builder',
    vocabSize: sortedVocab.length,
    totalTokens,
    avgTokensPerSample:
      cleanedRows.length > 0 ? Math.round((totalTokens / cleanedRows.length) * 10) / 10 : 0,
    maxTokensInSample,
    truncatedSamples,
    topTokens: sortedVocab.slice(0, 12).map(([token, count], idx) => ({
      token,
      count,
      id: idx + 4, // 0:<pad>, 1:<unk>, 2:<bos>, 3:<eos>
    })),
  };

  const splits = deterministicSplit(
    cleanedRows,
    {
      trainRatio: preprocess.trainRatio,
      valRatio: preprocess.valRatio,
      testRatio: preprocess.testRatio,
    },
    preprocess.seed
  );

  const datasetHash = computeDeterministicHash(
    JSON.stringify({ pipeline, rows: cleanedRows, seed: preprocess.seed })
  );

  return {
    summary: {
      pipeline,
      datasetName,
      datasetHash,
      rawRowCount: rawObjects.length,
      validRowCount: cleanedRows.length,
      removedDuplicates,
      filteredShortRows,
      invalidIssues: invalidIssues.slice(0, 25),
      splitCounts: {
        train: splits.train.length,
        val: splits.val.length,
        test: splits.test.length,
      },
      labelClasses: pipeline === 'scratch_nn' ? Array.from(labelSet).sort() : undefined,
      tokenizerStats,
      samplePreview: cleanedRows.slice(0, 5),
    },
    splits,
  };
}

/**
 * Enforces hardware honesty & prevents attempting to train a frontier-scale foundation model
 * without the required multi-node GPU infrastructure and dataset scale.
 */
export function checkTrainingFeasibility(params: {
  config: Pick<
    TrainingJobConfig,
    | 'pipeline'
    | 'acceleratorPreference'
    | 'baseModel'
    | 'baseParamsBillions'
    | 'adapterMethod'
    | 'loraRank'
    | 'batchSize'
    | 'maxSeqLength'
    | 'hiddenDim'
    | 'embeddingDim'
  >;
  dataset: PreparedDatasetResult;
  runtime: Pick<
    TrainingHardwareRuntime,
    'hasNvidiaGpu' | 'vramTotalGb' | 'totalRamGb' | 'packages' | 'trainerWorkerConfigured'
  >;
}): FeasibilityCheckResult {
  const { config, dataset, runtime } = params;
  const notes: string[] = [];

  if (dataset.validRowCount < 3) {
    return {
      allowed: false,
      severity: 'warning',
      blockedReason:
        'Provide at least 3 valid dataset samples so Train, Validation, and Test splits are non-empty.',
      estimatedVramGb: 0,
      estimatedRamGb: 0.2,
      recommendedInfra: 'Local CPU or GPU',
      notes: ['Add more valid training rows and run Dataset Validation first.'],
    };
  }

  if (config.pipeline === 'scratch_nn') {
    const paramsB = config.baseParamsBillions ?? 0.001;
    if (paramsB >= 1.0) {
      return {
        allowed: false,
        severity: 'blocked_frontier_scale',
        blockedReason: `Blocked: Training a ${paramsB}B-parameter foundation model from scratch requires a distributed multi-node GPU cluster (e.g., 8x–64x H100 80GB with FSDP/DeepSpeed) and billions of curated tokens (current dataset has ${dataset.tokenizerStats.totalTokens.toLocaleString()} tokens). Use a compact scratch neural network (<10M params) or switch to PEFT/QLoRA fine-tuning.`,
        estimatedVramGb: Math.round(paramsB * 18),
        estimatedRamGb: Math.round(paramsB * 24),
        recommendedInfra: 'Multi-node H100/A100 80GB Cluster + Distributed FSDP + >50B Token Corpus',
        notes: [
          'Bharat AI refuses to simulate or pretend to train frontier-scale foundation models without genuine distributed GPU infrastructure.',
        ],
      };
    }

    const hidden = Math.min(256, Math.max(8, config.hiddenDim ?? 48));
    const estRamGb = Number((0.15 + (hidden * dataset.tokenizerStats.vocabSize * 8) / 1e9).toFixed(2));
    if (!runtime.hasNvidiaGpu && config.acceleratorPreference === 'gpu_required') {
      return {
        allowed: false,
        severity: 'warning',
        blockedReason:
          'GPU Required mode is selected, but no NVIDIA CUDA GPU was detected on this host. Switch to Auto GPU with CPU Fallback or CPU Only.',
        estimatedVramGb: 0.4,
        estimatedRamGb: estRamGb,
        recommendedInfra: '1x GPU or Local CPU Fallback',
        notes: ['CPU fallback executes real gradient descent cleanly for compact scratch networks.'],
      };
    }
    notes.push(
      runtime.hasNvidiaGpu && runtime.packages.torch
        ? 'Will execute using PyTorch GPU acceleration.'
        : 'No CUDA GPU / PyTorch detected — will execute real analytical backpropagation on CPU Fallback.'
    );
    return {
      allowed: true,
      severity: 'ok',
      estimatedVramGb: 0.3,
      estimatedRamGb: estRamGb,
      recommendedInfra: runtime.hasNvidiaGpu ? 'Local CUDA GPU' : 'Local CPU Fallback (Active)',
      notes,
    };
  }

  if (config.pipeline === 'custom_embedding') {
    const embDim = Math.min(256, Math.max(16, config.embeddingDim ?? 48));
    const estRamGb = Number((0.2 + (embDim * dataset.tokenizerStats.vocabSize * 16) / 1e9).toFixed(2));
    if (!runtime.hasNvidiaGpu && config.acceleratorPreference === 'gpu_required') {
      return {
        allowed: false,
        severity: 'warning',
        blockedReason:
          'GPU Required mode selected without an available CUDA GPU. Enable CPU Fallback to train this compact bi-encoder locally.',
        estimatedVramGb: 0.6,
        estimatedRamGb: estRamGb,
        recommendedInfra: 'Local GPU or CPU Fallback',
        notes: [],
      };
    }
    notes.push(
      runtime.hasNvidiaGpu && runtime.packages.torch
        ? 'Executes PyTorch contrastive embedding training on GPU.'
        : 'Executes real InfoNCE / cosine-margin contrastive embedding training on CPU Fallback.'
    );
    return {
      allowed: true,
      severity: 'ok',
      estimatedVramGb: 0.5,
      estimatedRamGb: estRamGb,
      recommendedInfra: runtime.hasNvidiaGpu ? 'Local CUDA GPU' : 'Local CPU Fallback (Active)',
      notes,
    };
  }

  // Pipeline 3: Pretrained LLM & Multimodal Fine-Tuning
  const paramsB = Math.max(0.5, config.baseParamsBillions ?? 7);
  const rawMethod: FineTuneAdapterMethod = config.adapterMethod ?? 'qlora-4bit';
  const mappedMethod = rawMethod === 'dora' ? 'lora-16bit' : rawMethod;

  const vram = estimateTrainingVramGb({
    baseParamsBillions: paramsB,
    method: mappedMethod,
    loraRank: config.loraRank ?? 16,
    batchSize: config.batchSize ?? 2,
    seqLength: config.maxSeqLength ?? 2048,
  });

  // Frontier-scale hard guardrail: block Full SFT on >= 30B or any >= 100B model without multi-GPU cluster
  if (
    (paramsB >= 70 && rawMethod === 'full-sft') ||
    paramsB >= 120 ||
    (vram.totalGb > 80 && !runtime.trainerWorkerConfigured && runtime.vramTotalGb < vram.totalGb)
  ) {
    return {
      allowed: false,
      severity: 'blocked_frontier_scale',
      blockedReason: `Blocked: ${config.baseModel || `${paramsB}B model`} (${rawMethod}) requires ~${vram.totalGb} GB VRAM (${vram.recommendedGpu}), exceeding available host GPU memory (${runtime.vramTotalGb} GB). Bharat AI does not attempt frontier-scale or oversized training without distributed GPU infrastructure. Switch to QLoRA 4-bit on a 3B–14B model or configure a multi-GPU Accelerate worker.`,
      estimatedVramGb: vram.totalGb,
      estimatedRamGb: Number((vram.totalGb * 1.25).toFixed(1)),
      recommendedInfra: vram.recommendedGpu,
      notes: [
        'Use QLoRA 4-bit (PEFT + BitsAndBytes) with gradient checkpointing to fit 7B–14B models on a single 16–24 GB GPU.',
      ],
    };
  }

  const hasLocalTorchStack = Boolean(
    runtime.packages.torch &&
      runtime.packages.transformers &&
      runtime.packages.peft &&
      runtime.packages.accelerate
  );

  if (!hasLocalTorchStack && !runtime.trainerWorkerConfigured) {
    notes.push(
      'Local PyTorch/Transformers/PEFT/Accelerate runtime is not installed in this container. Submitting will package a complete reproducible GPU training bundle (PyTorch + HF + PEFT + Accelerate scripts, split JSONL datasets, and versioned manifest) without fabricating loss curves.'
    );
  } else if (runtime.hasNvidiaGpu && runtime.vramTotalGb < vram.totalGb) {
    notes.push(
      `Estimated VRAM (${vram.totalGb} GB) exceeds detected GPU (${runtime.vramTotalGb} GB); enable QLoRA 4-bit, lower sequence length, or use Accelerate CPU offload.`
    );
  }

  return {
    allowed: true,
    severity: !hasLocalTorchStack ? 'warning' : 'ok',
    estimatedVramGb: vram.totalGb,
    estimatedRamGb: Number(Math.max(4, vram.totalGb * 1.1).toFixed(1)),
    recommendedInfra: vram.recommendedGpu,
    notes,
  };
}

export function generateAccelerateConfigYaml(config: TrainingJobConfig): string {
  const mixedPrecision = config.bf16 !== false ? 'bf16' : 'no';
  const useCpu = config.acceleratorPreference === 'cpu_only';
  return `# Bharat AI — Hugging Face Accelerate Configuration
# Experiment: ${config.experimentName} (${config.modelVersion})
compute_environment: LOCAL_MACHINE
debug: false
distributed_type: ${useCpu ? 'NO' : 'MULTI_GPU'}
downcast_bf16: 'no'
enable_cpu_affinity: false
machine_rank: 0
main_training_function: main
mixed_precision: ${useCpu ? 'no' : mixedPrecision}
num_machines: 1
num_processes: ${useCpu ? 1 : 1}
rdzv_backend: static
same_network: true
tpu_env: []
tpu_use_cluster: false
tpu_use_sudo: false
use_cpu: ${useCpu}
`;
}

export function generateScratchPyTorchScript(config: TrainingJobConfig): string {
  const safeSlug = config.experimentName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const hidden = config.hiddenDim ?? 64;
  const layers = config.numLayers ?? 2;
  const act = config.activation ?? 'relu';
  const dropout = config.dropout ?? 0.1;

  return `# Bharat AI — Pipeline 1: Neural Network Trained From Scratch (PyTorch + HF Datasets + Accelerate)
# Install: pip install torch datasets accelerate
# Run: accelerate launch train_scratch_${safeSlug}.py

import json
import random
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset
from accelerate import Accelerator

SEED = ${config.seed}
EPOCHS = ${config.epochs}
BATCH_SIZE = ${config.batchSize}
LR = ${config.learningRate}
WEIGHT_DECAY = ${config.weightDecay}
HIDDEN_DIM = ${hidden}
NUM_LAYERS = ${layers}
DROPOUT = ${dropout}
MAX_VOCAB = ${config.preprocess.vocabLimit}
OUTPUT_DIR = "./outputs/${safeSlug}/${config.modelVersion}"

random.seed(SEED)
torch.manual_seed(SEED)

accelerator = Accelerator(cpu=${config.acceleratorPreference === 'cpu_only' ? 'True' : 'False'})
print(f"[Bharat AI] Scratch NN training on device: {accelerator.device}")

class BharatScratchClassifier(nn.Module):
    def __init__(self, vocab_size: int, hidden_dim: int, num_classes: int):
        super().__init__()
        act_cls = {"relu": nn.ReLU, "tanh": nn.Tanh, "gelu": nn.GELU}.get("${act}", nn.ReLU)
        blocks = [nn.Linear(vocab_size, hidden_dim), act_cls(), nn.Dropout(DROPOUT)]
        for _ in range(max(0, NUM_LAYERS - 1)):
            blocks.extend([nn.Linear(hidden_dim, hidden_dim), act_cls(), nn.Dropout(DROPOUT)])
        blocks.append(nn.Linear(hidden_dim, num_classes))
        self.net = nn.Sequential(*blocks)

    def forward(self, x):
        return self.net(x)

def load_jsonl(path):
    with open(path, "r", encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]

def main():
    train_rows = load_jsonl("dataset_train.jsonl")
    val_rows = load_jsonl("dataset_val.jsonl")
    labels = sorted({r["label"] for r in train_rows + val_rows})
    label_to_id = {l: i for i, l in enumerate(labels)}

    # Build deterministic bag-of-tokens vocabulary from train split only (zero leakage)
    vocab = {}
    for r in train_rows:
        for tok in r["text"].lower().split():
            if tok not in vocab and len(vocab) < MAX_VOCAB:
                vocab[tok] = len(vocab)

    def encode(rows):
        X = torch.zeros((len(rows), max(1, len(vocab))), dtype=torch.float32)
        y = torch.zeros(len(rows), dtype=torch.long)
        for i, r in enumerate(rows):
            for tok in r["text"].lower().split():
                if tok in vocab:
                    X[i, vocab[tok]] += 1.0
            norm = X[i].norm()
            if norm > 0:
                X[i] /= norm
            y[i] = label_to_id[r["label"]]
        return TensorDataset(X, y)

    train_loader = DataLoader(encode(train_rows), batch_size=BATCH_SIZE, shuffle=True)
    val_loader = DataLoader(encode(val_rows), batch_size=BATCH_SIZE)

    model = BharatScratchClassifier(max(1, len(vocab)), HIDDEN_DIM, len(labels))
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    criterion = nn.CrossEntropyLoss()

    model, optimizer, train_loader, val_loader = accelerator.prepare(
        model, optimizer, train_loader, val_loader
    )

    best_val = float("inf")
    for epoch in range(1, EPOCHS + 1):
        model.train()
        total_loss = 0.0
        for bx, by in train_loader:
            optimizer.zero_grad()
            loss = criterion(model(bx), by)
            accelerator.backward(loss)
            optimizer.step()
            total_loss += loss.item()
        model.eval()
        val_loss, correct, total = 0.0, 0, 0
        with torch.no_grad():
            for bx, by in val_loader:
                logits = model(bx)
                val_loss += criterion(logits, by).item()
                correct += (logits.argmax(dim=-1) == by).sum().item()
                total += by.size(0)
        avg_val = val_loss / max(1, len(val_loader))
        acc = correct / max(1, total)
        print(f"Epoch {epoch}/{EPOCHS} | train_loss={total_loss/max(1,len(train_loader)):.4f} | val_loss={avg_val:.4f} | val_acc={acc:.3f}")
        if avg_val < best_val:
            best_val = avg_val
            accelerator.save_state(f"{OUTPUT_DIR}/checkpoint-best")

if __name__ == "__main__":
    main()
`;
}

export function generateEmbeddingPyTorchScript(config: TrainingJobConfig): string {
  const safeSlug = config.experimentName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const embDim = config.embeddingDim ?? 256;
  const temp = config.temperature ?? 0.07;

  return `# Bharat AI — Pipeline 2: Custom Embedding Model Training (PyTorch + HF Transformers + HF Datasets + Accelerate)
# Install: pip install torch transformers datasets accelerate
# Run: accelerate launch train_embeddings_${safeSlug}.py

import torch
import torch.nn as nn
import torch.nn.functional as F
from datasets import load_dataset
from transformers import AutoModel, AutoTokenizer
from accelerate import Accelerator

BASE_ENCODER = "${config.baseModel || 'intfloat/multilingual-e5-small'}"
OUTPUT_DIR = "./outputs/${safeSlug}/${config.modelVersion}"
EMBEDDING_DIM = ${embDim}
TEMPERATURE = ${temp}
EPOCHS = ${config.epochs}
BATCH_SIZE = ${config.batchSize}
LR = ${config.learningRate}
SEED = ${config.seed}

torch.manual_seed(SEED)

class BharatBiEncoder(nn.Module):
    def __init__(self, model_name: str, out_dim: int):
        super().__init__()
        self.encoder = AutoModel.from_pretrained(model_name)
        hidden = self.encoder.config.hidden_size
        self.proj = nn.Linear(hidden, out_dim)

    def encode(self, input_ids, attention_mask):
        out = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        mask = attention_mask.unsqueeze(-1).float()
        pooled = (out * mask).sum(dim=1) / mask.sum(dim=1).clamp(min=1e-6)
        return F.normalize(self.proj(pooled), p=2, dim=-1)

def infonce_loss(anchor_emb, pos_emb, temperature=TEMPERATURE):
    logits = torch.matmul(anchor_emb, pos_emb.T) / temperature
    labels = torch.arange(logits.size(0), device=logits.device)
    return F.cross_entropy(logits, labels)

def main():
    accelerator = Accelerator(
        mixed_precision="${config.bf16 !== false ? 'bf16' : 'no'}",
        cpu=${config.acceleratorPreference === 'cpu_only' ? 'True' : 'False'},
    )
    tokenizer = AutoTokenizer.from_pretrained(BASE_ENCODER)
    ds = load_dataset("json", data_files={"train": "dataset_train.jsonl", "val": "dataset_val.jsonl"})

    model = BharatBiEncoder(BASE_ENCODER, EMBEDDING_DIM)
    optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=${config.weightDecay})
    model, optimizer = accelerator.prepare(model, optimizer)

    for epoch in range(1, EPOCHS + 1):
        model.train()
        total_loss = 0.0
        rows = list(ds["train"])
        for i in range(0, len(rows), BATCH_SIZE):
            batch = rows[i : i + BATCH_SIZE]
            a_tok = tokenizer([r["anchor"] for r in batch], padding=True, truncation=True, max_length=${config.maxSeqLength}, return_tensors="pt").to(accelerator.device)
            p_tok = tokenizer([r["positive"] for r in batch], padding=True, truncation=True, max_length=${config.maxSeqLength}, return_tensors="pt").to(accelerator.device)
            optimizer.zero_grad()
            loss = infonce_loss(model.encode(**a_tok), model.encode(**p_tok))
            accelerator.backward(loss)
            optimizer.step()
            total_loss += loss.item()
        print(f"Epoch {epoch}/{EPOCHS} | contrastive_loss={total_loss:.4f}")
        accelerator.save_state(f"{OUTPUT_DIR}/checkpoint-epoch-{epoch}")

    tokenizer.save_pretrained(OUTPUT_DIR)
    print(f"[Bharat AI] Saved custom embedding model version ${config.modelVersion} to {OUTPUT_DIR}")

if __name__ == "__main__":
    main()
`;
}

export function generatePeftAccelerateScript(config: TrainingJobConfig): string {
  const safeSlug = config.experimentName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
  const method = config.adapterMethod ?? 'qlora-4bit';
  const is4Bit = method === 'qlora-4bit' || method === 'dpo';
  const isMultimodal = config.modality === 'multimodal_vision';
  const modelClass = isMultimodal ? 'AutoModelForImageTextToText' : 'AutoModelForCausalLM';
  const processorClass = isMultimodal ? 'AutoProcessor' : 'AutoTokenizer';

  return `# Bharat AI — Pipeline 3: Pretrained ${isMultimodal ? 'Multimodal Vision-Language' : 'Language'} Model Fine-Tuning
# Stack: PyTorch + Hugging Face Transformers + Hugging Face Datasets + PEFT (${method.toUpperCase()}) + Accelerate
# Install: pip install torch transformers datasets peft bitsandbytes accelerate trl
# Run: accelerate launch --config_file accelerate_config.yaml train_peft_${safeSlug}.py

import os
import torch
from datasets import load_dataset
from transformers import (
    ${modelClass},
    ${processorClass},
    BitsAndBytesConfig,
    TrainingArguments,
    Trainer,
)
from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training
from accelerate import Accelerator

BASE_MODEL = "${config.baseModel || (isMultimodal ? 'Qwen/Qwen2.5-VL-7B-Instruct' : 'Qwen/Qwen2.5-7B-Instruct')}"
OUTPUT_DIR = "./outputs/${safeSlug}/${config.modelVersion}"
SEED = ${config.seed}

accelerator = Accelerator()
use_cuda = torch.cuda.is_available() and ${config.acceleratorPreference !== 'cpu_only' ? 'True' : 'False'}
print(f"[Bharat AI] Accelerator device={accelerator.device} | CUDA={use_cuda} | Method=${method}")

bnb_config = ${
    is4Bit
      ? `BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_quant_type="nf4",
    bnb_4bit_use_double_quant=True,
    bnb_4bit_compute_dtype=torch.bfloat16 if use_cuda else torch.float32,
) if use_cuda else None`
      : 'None'
  }

processor = ${processorClass}.from_pretrained(BASE_MODEL)
tokenizer = processor.tokenizer if hasattr(processor, "tokenizer") else processor
if tokenizer.pad_token is None:
    tokenizer.pad_token = tokenizer.eos_token

model = ${modelClass}.from_pretrained(
    BASE_MODEL,
    quantization_config=bnb_config,
    device_map="auto" if use_cuda else None,
    torch_dtype=torch.bfloat16 if (use_cuda and ${config.bf16 !== false ? 'True' : 'False'}) else torch.float32,
)

${
  method !== 'full-sft'
    ? `if bnb_config is not None:
    model = prepare_model_for_kbit_training(model)

peft_config = LoraConfig(
    r=${config.loraRank ?? 16},
    lora_alpha=${config.loraAlpha ?? 32},
    lora_dropout=0.05,
    use_dora=${method === 'dora' ? 'True' : 'False'},
    target_modules="all-linear",
    task_type="CAUSAL_LM",
)
model = get_peft_model(model, peft_config)
model.print_trainable_parameters()`
    : '# Full parameter supervised fine-tuning (no adapter freezing)'
}

raw_datasets = load_dataset("json", data_files={
    "train": "dataset_train.jsonl",
    "validation": "dataset_val.jsonl",
    "test": "dataset_test.jsonl",
})

def tokenize_row(example):
    if "messages" in example and example["messages"]:
        text = tokenizer.apply_chat_template(example["messages"], tokenize=False)
    else:
        text = f"### Instruction:\\n{example.get('instruction', '')}\\n\\n### Response:\\n{example.get('output', '')}"
    tok = tokenizer(text, truncation=True, max_length=${config.maxSeqLength}, padding="max_length")
    tok["labels"] = tok["input_ids"].copy()
    return tok

tokenized = raw_datasets.map(tokenize_row, remove_columns=raw_datasets["train"].column_names)

training_args = TrainingArguments(
    output_dir=OUTPUT_DIR,
    num_train_epochs=${config.epochs},
    per_device_train_batch_size=${config.batchSize},
    per_device_eval_batch_size=${config.batchSize},
    gradient_accumulation_steps=${config.gradientAccumulationSteps ?? 4},
    learning_rate=${config.learningRate},
    weight_decay=${config.weightDecay},
    warmup_ratio=${config.warmupRatio},
    lr_scheduler_type="cosine",
    bf16=use_cuda and ${config.bf16 !== false ? 'True' : 'False'},
    use_cpu=not use_cuda,
    gradient_checkpointing=${config.gradientCheckpointing !== false ? 'True' : 'False'},
    eval_strategy="epoch",
    save_strategy="${config.checkpointEveryEpoch ? 'epoch' : 'no'}",
    load_best_model_at_end=${config.checkpointEveryEpoch ? 'True' : 'False'},
    logging_steps=5,
    seed=SEED,
    report_to="none",
)

trainer = Trainer(
    model=model,
    args=training_args,
    train_dataset=tokenized["train"],
    eval_dataset=tokenized["validation"],
)

trainer.train()
eval_metrics = trainer.evaluate(tokenized["test"])
print("[Bharat AI] Held-out Test Metrics:", eval_metrics)
trainer.save_model(OUTPUT_DIR)
processor.save_pretrained(OUTPUT_DIR)
print(f"[Bharat AI] Saved version ${config.modelVersion} checkpoint to {OUTPUT_DIR}")
`;
}

export function generatePipelineScript(config: TrainingJobConfig): string {
  if (config.pipeline === 'scratch_nn') return generateScratchPyTorchScript(config);
  if (config.pipeline === 'custom_embedding') return generateEmbeddingPyTorchScript(config);
  return generatePeftAccelerateScript(config);
}
