import type {
  Conversation,
  EvalCase,
  FineTuneConfig,
  KnowledgeDocument,
  Persona,
} from '../types/bharat';
import { chunkDocumentText, extractArtifactsFromMarkdown } from '../utils/aiLogic';

export const SEED_PERSONAS: Persona[] = [
  {
    id: 'bharat-general',
    name: 'Bharat AI Generalist',
    role: 'Open-Weight Multimodal Assistant',
    description: 'Balanced self-hosted assistant for reasoning, coding, document analysis, and multilingual workflows.',
    systemPrompt: 'Provide concise, deeply accurate, practical answers with clear structure, concrete examples, and zero filler.',
    defaultTierId: 'core',
    defaultWebSearch: false,
    defaultAgentMode: false,
    isBuiltIn: true,
  },
  {
    id: 'principal-architect',
    name: 'Principal AI & Systems Architect',
    role: 'Self-Hosted AI & MLOps',
    description: 'Architects sovereign open-weight inference stacks (vLLM, Ollama, ComfyUI, Whisper), LoRA training pipelines, and distributed systems.',
    systemPrompt: 'Act as a Principal AI & Distributed Systems Architect. Analyze latency, VRAM, quantization, security boundaries, and failure modes explicitly. Render SVG diagrams or runnable code when helpful.',
    defaultTierId: 'architect',
    defaultWebSearch: false,
    defaultAgentMode: true,
    isBuiltIn: true,
  },
  {
    id: 'autonomous-research-agent',
    name: 'Autonomous Research & Math Agent',
    role: 'Tool-Using ReAct Agent',
    description: 'Combines deterministic local math solving, open arXiv/Wikipedia/SearXNG research, and Knowledge Vault RAG retrieval.',
    systemPrompt: 'Act as an autonomous research and mathematical problem-solving agent. Verify calculations explicitly, cite open scientific/web sources, and present clear step-by-step conclusions.',
    defaultTierId: 'reasoner',
    defaultWebSearch: true,
    defaultAgentMode: true,
    isBuiltIn: true,
  },
  {
    id: 'indic-polyglot',
    name: 'Bharat Bhasha Specialist',
    role: 'Indic Multilingual Expert',
    description: 'Natural translation, technical localization, and writing across Hindi, Tamil, Telugu, Bengali, Marathi, Gujarati, Kannada, and Malayalam.',
    systemPrompt: 'Act as an expert Indian language linguist and technical communicator. Preserve domain accuracy and natural phrasing across Indic scripts and English.',
    defaultTierId: 'core',
    defaultWebSearch: false,
    defaultAgentMode: false,
    isBuiltIn: true,
  },
];

export interface StarterPrompt {
  id: string;
  label: string;
  category: string;
  prompt: string;
  tierId: 'swift' | 'core' | 'reasoner' | 'architect';
  enableWebSearch?: boolean;
  enableRag?: boolean;
  enableAgent?: boolean;
  enableMath?: boolean;
}

export const STARTER_PROMPTS: StarterPrompt[] = [
  {
    id: 'starter-email-draft',
    label: 'Draft a quick leave email',
    category: 'Writing',
    prompt: 'Write a polite email to my manager asking for sick leave tomorrow.',
    tierId: 'core',
  },
  {
    id: 'starter-explain-science',
    label: 'Explain photosynthesis simply',
    category: 'Learning',
    prompt: 'Explain photosynthesis in simple words.',
    tierId: 'core',
  },
  {
    id: 'starter-code-python',
    label: 'Write Python Fibonacci code',
    category: 'Coding',
    prompt: 'Write a clean Python function to generate the first 10 Fibonacci numbers and run it.',
    tierId: 'core',
  },
  {
    id: 'starter-math-solve',
    label: 'Solve a quadratic equation',
    category: 'Math',
    prompt: 'Solve 2x^2 - 7x + 3 = 0 step by step.',
    tierId: 'reasoner',
    enableMath: true,
  },
];

function createSeedDoc(id: string, title: string, category: string, content: string): KnowledgeDocument {
  const rawChunks = chunkDocumentText(content, 650, 100);
  return {
    id,
    title,
    category,
    content,
    charCount: content.length,
    chunkCount: rawChunks.length,
    embeddingStatus: 'lexical-only',
    createdAt: Date.now() - 86400000,
    chunks: rawChunks.map((text, index) => ({
      id: `${id}-chunk-${index}`,
      docId: id,
      docTitle: title,
      index,
      text,
    })),
  };
}

export const SEED_KNOWLEDGE_DOCS: KnowledgeDocument[] = [
  createSeedDoc(
    'doc-bharat-sovereign',
    'Bharat AI Self-Hosted Open-Weight Architecture',
    'Platform Architecture',
    `Bharat AI — Sovereign Open-Weight Multimodal Platform Specification

1. Zero Paid Third-Party Inference Guarantee
Bharat AI operates strictly on locally hosted or self-hosted open-weight models. It never substitutes paid proprietary cloud APIs. Text, coding, vision, and reasoning requests route directly to local Ollama (OLLAMA_BASE_URL) or OpenAI-compatible vLLM / llama.cpp servers (VLLM_BASE_URL).

2. Multimodal Local Engines
- Reasoning & Coding: DeepSeek-R1, Qwen2.5-Coder, Qwen3, Llama 3.3, Sarvam-2B / Airavata.
- Vision & Document Understanding: Qwen2.5-VL, Llama-3.2-Vision, LLaVA.
- Image & Video Generation: ComfyUI local workflow server running Flux.1, SDXL, Wan2.1, or CogVideoX.
- Video Processing & Editing: Native server-side FFmpeg pipeline performing real trimming, transcoding, color filters, speed control, audio extraction, and keyframe extraction for VLM video understanding.
- Audio & Voice: Self-hosted Faster-Whisper STT and Kokoro-82M / Piper TTS, paired with local browser Web Speech fallback.

3. Autonomous Agent & Open Research
The server-side ReAct orchestrator combines a safe deterministic local Math Engine, hybrid BM25 + Ollama nomic-embed-text Knowledge Vault retrieval, and private SearXNG / open arXiv & Wikipedia research.`
  ),
  createSeedDoc(
    'doc-qlora-playbook',
    'QLoRA & DPO Fine-Tuning Playbook for Open Weights',
    'Model Training',
    `Open-Weight Fine-Tuning & Evaluation Guide

1. 4-Bit NF4 QLoRA
Quantizing base model weights to 4-bit NormalFloat (NF4) with double quantization reduces a 7B parameter model from ~14 GB (BF16) to ~4.2 GB in VRAM, allowing fine-tuning on a single 12–16 GB consumer GPU when paired with gradient checkpointing and paged_adamw_8bit.

2. Recommended Hyperparameters
Start with LoRA rank r=16 or r=32, lora_alpha=2*r, target_modules="all-linear", cosine learning rate schedule with 5% warmup, and learning rate 2e-4 for 7B–8B models (1e-4 for 14B–32B).

3. Evaluation Discipline
Always evaluate fine-tuned checkpoints against held-out deterministic math, coding assertion, and domain knowledge suites measuring both exact accuracy and real tokens-per-second latency before promoting a model in the local Model Registry.`
  ),
];

export const SEED_FINE_TUNE_CONFIG: FineTuneConfig = {
  jobName: 'bharat-qwen25-indic-qlora',
  baseModel: 'Qwen/Qwen2.5-7B-Instruct',
  baseParamsBillions: 7,
  method: 'qlora-4bit',
  loraRank: 16,
  loraAlpha: 32,
  learningRate: '2e-4',
  epochs: 3,
  batchSize: 2,
  seqLength: 4096,
  datasetJsonl: [
    JSON.stringify({
      messages: [
        { role: 'system', content: 'You are Bharat AI, an independent open-weight assistant.' },
        { role: 'user', content: 'Explain idempotency keys in UPI payment APIs.' },
        { role: 'assistant', content: 'An idempotency key uniquely identifies a payment initiation request so retries after mobile network timeouts never trigger duplicate debits.' },
      ],
    }),
    JSON.stringify({
      messages: [
        { role: 'system', content: 'You are Bharat AI, an independent open-weight assistant.' },
        { role: 'user', content: 'What is QLoRA?' },
        { role: 'assistant', content: 'QLoRA fine-tunes low-rank adapter matrices on top of a frozen 4-bit NormalFloat quantized base model, slashing GPU memory usage while preserving task quality.' },
      ],
    }),
    JSON.stringify({
      messages: [
        { role: 'system', content: 'You are Bharat AI, an independent open-weight assistant.' },
        { role: 'user', content: 'Write a Python binary search function.' },
        { role: 'assistant', content: 'def binary_search(arr, target):\n    lo, hi = 0, len(arr) - 1\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if arr[mid] == target:\n            return mid\n        if arr[mid] < target:\n            lo = mid + 1\n        else:\n            hi = mid - 1\n    return -1' },
      ],
    }),
  ].join('\n'),
};

export const SEED_EVAL_CASES: EvalCase[] = [
  {
    id: 'eval-math-1',
    name: 'Algebraic Quadratic Roots',
    category: 'math',
    prompt: 'Solve x^2 - 9x + 20 = 0. State the larger root clearly as a number.',
    matchType: 'numeric',
    expected: '5',
  },
  {
    id: 'eval-code-1',
    name: 'Time Complexity Accuracy',
    category: 'coding',
    prompt: 'What is the worst-case time complexity of Merge Sort? Reply concisely using Big-O notation.',
    matchType: 'contains',
    expected: 'O(n log n)',
  },
  {
    id: 'eval-reason-1',
    name: 'Logical Syllogism Deduction',
    category: 'reasoning',
    prompt: 'All servers in Rack A run Linux. Node-7 is in Rack A. Does Node-7 run Linux? Answer Yes or No first.',
    matchType: 'regex',
    expected: '^\\s*yes\\b',
  },
  {
    id: 'eval-know-1',
    name: 'Quantization Concept Check',
    category: 'knowledge',
    prompt: 'Which 4-bit data type is introduced by QLoRA to quantize normally distributed neural weights?',
    matchType: 'contains',
    expected: 'NF4',
  },
];

const SEED_ARCH_SVG = `<!-- title: Bharat AI Sovereign Open-Weight Stack -->
<svg viewBox="0 0 820 440" xmlns="http://www.w3.org/2000/svg" style="background:#FAF9F6;font-family:'Plus Jakarta Sans',system-ui,sans-serif;">
  <title>Bharat AI Sovereign Open-Weight Stack</title>
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#64748B" />
    </marker>
  </defs>

  <text x="32" y="42" font-size="18" font-weight="700" fill="#141413">Bharat AI — Sovereign Open-Weight Architecture</text>
  <text x="32" y="62" font-size="12" fill="#64748B">Zero Paid Cloud APIs · Local Inference · FFmpeg Video · Autonomous Tools · MLOps</text>

  <rect x="32" y="92" width="188" height="296" rx="12" fill="#FFFFFF" stroke="#E2E0D8" stroke-width="1.5"/>
  <text x="50" y="120" font-size="11.5" font-weight="700" fill="#2D4FE0">01. LOCAL WORKSPACE</text>

  <rect x="48" y="138" width="156" height="44" rx="8" fill="#F3F1EC"/>
  <text x="62" y="164" font-size="12" font-weight="600" fill="#141413">Chat, Math &amp; Agents</text>

  <rect x="48" y="194" width="156" height="44" rx="8" fill="#F3F1EC"/>
  <text x="62" y="220" font-size="12" font-weight="600" fill="#141413">Media &amp; Video Studio</text>

  <rect x="48" y="250" width="156" height="44" rx="8" fill="#F3F1EC"/>
  <text x="62" y="276" font-size="12" font-weight="600" fill="#141413">Knowledge Vault (RAG)</text>

  <rect x="48" y="306" width="156" height="62" rx="8" fill="#EEF2FF" stroke="#C7D2FE"/>
  <text x="62" y="330" font-size="12" font-weight="600" fill="#1E3A8A">Training &amp; Eval Lab</text>
  <text x="62" y="348" font-size="10.5" fill="#475569">QLoRA · Benchmarks</text>

  <rect x="276" y="92" width="236" height="296" rx="12" fill="#141413"/>
  <text x="296" y="120" font-size="11.5" font-weight="700" fill="#93C5FD">02. SELF-HOSTED GATEWAY</text>
  <text x="296" y="138" font-size="11" fill="#94A3B8">Express · ReAct Tools · FFmpeg</text>

  <rect x="294" y="156" width="200" height="52" rx="8" fill="#1F242D" stroke="#334155"/>
  <text x="308" y="178" font-size="12" font-weight="600" fill="#F8FAFC">Local LLM &amp; VLM Bus</text>
  <text x="308" y="196" font-size="10.5" fill="#94A3B8">Ollama · vLLM · llama.cpp</text>

  <rect x="294" y="220" width="200" height="52" rx="8" fill="#1F242D" stroke="#334155"/>
  <text x="308" y="242" font-size="12" font-weight="600" fill="#F8FAFC">Built-In Local Tools</text>
  <text x="308" y="260" font-size="10.5" fill="#94A3B8">Math Solver · arXiv · BM25 RAG</text>

  <rect x="294" y="284" width="200" height="52" rx="8" fill="#1F242D" stroke="#334155"/>
  <text x="308" y="306" font-size="12" font-weight="600" fill="#F8FAFC">FFmpeg Media Runtime</text>
  <text x="308" y="324" font-size="10.5" fill="#94A3B8">Trim · Filter · Keyframes · Audio</text>

  <text x="296" y="366" font-size="10.5" fill="#E07B39">100% Open-Weight · No Paid APIs</text>

  <rect x="568" y="92" width="220" height="296" rx="12" fill="#FFFFFF" stroke="#E2E0D8" stroke-width="1.5"/>
  <text x="586" y="120" font-size="11.5" font-weight="700" fill="#C85A17">03. OPEN-WEIGHT ENGINES</text>

  <rect x="584" y="142" width="188" height="62" rx="8" fill="#F3F1EC"/>
  <text x="598" y="166" font-size="12" font-weight="600" fill="#141413">DeepSeek-R1 &amp; Qwen</text>
  <text x="598" y="185" font-size="10.5" fill="#64748B">Reasoning · Code · Vision</text>

  <rect x="584" y="218" width="188" height="62" rx="8" fill="#FFF7ED" stroke="#FED7AA"/>
  <text x="598" y="242" font-size="12" font-weight="600" fill="#9A3412">ComfyUI (Flux / Wan2.1)</text>
  <text x="598" y="261" font-size="10.5" fill="#7C2D12">Local Image &amp; Video Gen</text>

  <rect x="584" y="294" width="188" height="62" rx="8" fill="#F3F1EC"/>
  <text x="598" y="318" font-size="12" font-weight="600" fill="#141413">Whisper · Kokoro · Axolotl</text>
  <text x="598" y="337" font-size="10.5" fill="#64748B">Voice STT/TTS &amp; QLoRA</text>

  <line x1="220" y1="240" x2="272" y2="240" stroke="#64748B" stroke-width="2" marker-end="url(#arrow)"/>
  <line x1="512" y1="240" x2="564" y2="240" stroke="#64748B" stroke-width="2" marker-end="url(#arrow)"/>
</svg>`;

const SEED_ASSISTANT_CONTENT = `Welcome to **Bharat AI (Sovereign Open-Weight Edition)**. This platform operates strictly on locally hosted or self-hosted open-weight engines—with **zero paid third-party AI inference APIs** and zero hidden cloud fallbacks.

### What Runs Immediately & What Connects to Your Local GPU Stack
- **Runs Natively Right Now (Server + Browser)**:
  - **Local FFmpeg Video Editor & Keyframe Extractor** in **Media Studio** (trim, resize, color filters, playback speed, WAV audio extraction, and frame sampling).
  - **Deterministic Math Solver** & **Open Web/arXiv Research Agent** (safe local expression & quadratic solver + live open arXiv/Wikipedia search + private SearXNG support).
  - **Offline Hybrid Knowledge Vault (RAG)** (chunking + BM25/TF-IDF retrieval immediately, upgraded automatically with Ollama vector embeddings when connected).
  - **Training, QLoRA Fine-Tuning & Eval Lab** (JSONL dataset validator, deterministic VRAM estimator, runnable \`axolotl.yaml\` & PyTorch \`train_qlora.py\` export, and live benchmark runner).
- **Connects Live to Your Self-Hosted Open-Weight Servers** (inspect or export \`docker-compose.yml\` in **Model Registry**):
  - **Ollama / vLLM / llama.cpp**: DeepSeek-R1, Qwen2.5-Coder, Qwen2.5-VL, Llama 3.3, Sarvam-2B.
  - **ComfyUI**: Flux.1 / SDXL image generation & Wan2.1 / CogVideoX video generation.
  - **Faster-Whisper & Kokoro-82M**: Private local voice transcription and speech synthesis.

\`\`\`svg
${SEED_ARCH_SVG}
\`\`\`

Open **Model Registry** to check live engine health and export your one-command self-hosted Docker Compose stack, or jump into **Media Studio** to edit a video locally with FFmpeg right now.`;

export function createSeedConversation(): Conversation {
  const now = Date.now();
  const convId = 'conv-welcome-sovereign';
  const assistantMsgId = 'msg-welcome-assistant';
  const artifacts = extractArtifactsFromMarkdown(SEED_ASSISTANT_CONTENT, assistantMsgId, convId, now - 5000);

  return {
    id: convId,
    title: 'Bharat AI Open-Weight Architecture',
    personaId: 'principal-architect',
    modelTierId: 'architect',
    pinned: true,
    createdAt: now - 60000,
    updatedAt: now - 5000,
    messages: [
      {
        id: 'msg-welcome-user',
        role: 'user',
        content: 'Outline the independent self-hosted open-weight architecture of Bharat AI without any paid third-party inference APIs.',
        createdAt: now - 30000,
        modelTierId: 'architect',
      },
      {
        id: assistantMsgId,
        role: 'assistant',
        content: SEED_ASSISTANT_CONTENT,
        reasoningSummary: {
          domain: 'reasoning',
          strategy: 'Architecture verification & sovereign runtime mapping',
          checks: [
            'Verified zero paid third-party AI inference APIs or hidden cloud fallbacks across all routes',
            'Mapped open-weight model families (Qwen, Llama, Mistral, Gemma, DeepSeek) to local Ollama/vLLM backends',
            'Confirmed native local runtimes for FFmpeg video editing, isolated code sandbox, math/logic verification, and BM25 RAG',
          ],
          selfVerified: true,
          privateCoTRedacted: false,
        },
        createdAt: now - 5000,
        modelTierId: 'architect',
        modelName: 'Local Architecture Reference',
        artifacts,
        ragCitations: [
          {
            chunkId: 'doc-bharat-sovereign-chunk-0',
            docId: 'doc-bharat-sovereign',
            docTitle: 'Bharat AI Self-Hosted Open-Weight Architecture',
            excerpt: 'Bharat AI operates strictly on locally hosted or self-hosted open-weight models. It never substitutes paid proprietary cloud APIs.',
            score: 0.96,
          },
        ],
      },
    ],
  };
}
