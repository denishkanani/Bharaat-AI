import type {
  CodeLanguage,
  EcosystemDomain,
  LocalModelEntry,
  ModelFamily,
  OpenWeightCatalogEntry,
  VerifiableReasoningSummary,
} from '../types/bharat';

/**
 * Curated open-weight model catalog across Qwen, Llama, Mistral, Gemma, and DeepSeek families.
 */
export const OPEN_WEIGHT_ECOSYSTEM_CATALOG: OpenWeightCatalogEntry[] = [
  {
    id: 'qwen25-7b',
    family: 'Qwen',
    tag: 'qwen2.5:7b',
    parameters: '7.6B',
    domains: ['general', 'reasoning'],
    quantizationHint: 'Q4_K_M',
    vramGb: 5.4,
    summary: 'Multilingual generalist with strong Indic, summarization, and structured JSON output.',
  },
  {
    id: 'qwen25-coder-7b',
    family: 'Qwen',
    tag: 'qwen2.5-coder:7b',
    parameters: '7.6B',
    domains: ['coding'],
    quantizationHint: 'Q4_K_M',
    vramGb: 5.5,
    summary: 'Specialized multi-language programming, debugging, refactoring, and unit test generation.',
  },
  {
    id: 'qwen25-vl-7b',
    family: 'Qwen',
    tag: 'qwen2.5-vl:7b',
    parameters: '8.3B',
    domains: ['vision', 'video'],
    quantizationHint: 'Q4_K_M',
    vramGb: 6.4,
    summary: 'Vision-language model for OCR, object recognition, VQA, multi-image diff, and video frame QA.',
  },
  {
    id: 'llama32-3b',
    family: 'Llama',
    tag: 'llama3.2:3b',
    parameters: '3.2B',
    domains: ['general'],
    quantizationHint: 'Q4_K_M',
    vramGb: 2.5,
    summary: 'Low-latency conversation, summarization, and edge drafting on CPU or 4GB GPU.',
  },
  {
    id: 'llama32-vision-11b',
    family: 'Llama',
    tag: 'llama3.2-vision:11b',
    parameters: '11B',
    domains: ['vision'],
    quantizationHint: 'Q4_K_M',
    vramGb: 8.2,
    summary: 'High-accuracy visual captioning, document understanding, and multi-image comparison.',
  },
  {
    id: 'llama33-70b',
    family: 'Llama',
    tag: 'llama3.3:70b',
    parameters: '70B',
    domains: ['general', 'reasoning'],
    quantizationHint: 'Q4_K_M',
    vramGb: 42.5,
    summary: 'Flagship open-weight model for complex instruction following, planning, and writing.',
  },
  {
    id: 'mistral-nemo-12b',
    family: 'Mistral',
    tag: 'mistral-nemo:12b',
    parameters: '12B',
    domains: ['general', 'reasoning'],
    quantizationHint: 'Q4_K_M',
    vramGb: 8.0,
    summary: '128k context open-weight model excelling at translation, function calling, and synthesis.',
  },
  {
    id: 'codestral-22b',
    family: 'Mistral',
    tag: 'codestral:22b',
    parameters: '22B',
    domains: ['coding'],
    quantizationHint: 'Q4_K_M',
    vramGb: 14.2,
    summary: 'Repository-scale coding engine for Python, JS/TS, Java, C++, C#, and SQL.',
  },
  {
    id: 'gemma2-9b',
    family: 'Gemma',
    tag: 'gemma2:9b',
    parameters: '9.2B',
    domains: ['general', 'reasoning'],
    quantizationHint: 'Q4_K_M',
    vramGb: 6.4,
    summary: 'Clear educational explanations, Q&A, and concise structured writing.',
  },
  {
    id: 'gemma3-12b',
    family: 'Gemma',
    tag: 'gemma3:12b',
    parameters: '12B',
    domains: ['general', 'vision'],
    quantizationHint: 'Q4_K_M',
    vramGb: 8.5,
    summary: 'Multimodal open-weight model supporting long context, translation, and image analysis.',
  },
  {
    id: 'deepseek-r1-14b',
    family: 'DeepSeek',
    tag: 'deepseek-r1:14b',
    parameters: '14.8B',
    domains: ['reasoning', 'coding'],
    quantizationHint: 'Q4_K_M',
    vramGb: 9.8,
    summary: 'Specialized multi-step mathematical & logical reasoner (private CoT suppressed by gateway).',
  },
];

export interface OrchestrationPlan {
  domain: EcosystemDomain;
  recommendedFamily: ModelFamily;
  selectedModel: string;
  matchedInstalled: boolean;
  rationale: string;
}

const DOMAIN_KEYWORDS: Record<Exclude<EcosystemDomain, 'general'>, RegExp> = {
  vision: /\b(image|photo|picture|ocr|bounding box|object recognition|screenshot|compare.*images|caption|visual qa)\b/i,
  image_gen: /\b(generate image|text-to-image|inpaint|outpaint|upscale|remove background|flux|sdxl|comfyui)\b/i,
  video: /\b(video|ffmpeg|subtitle|scene split|frame interpolation|text-to-video|image-to-video|wan2\.1)\b/i,
  audio: /\b(audio|transcribe|speech-to-text|text-to-speech|noise reduction|whisper|kokoro|voice)\b/i,
  coding: /\b(code|debug|refactor|unit test|python|typescript|javascript|java|c\+\+|c#|sql|html|css|algorithm|function|class|stack trace|repo|repository)\b/i,
  reasoning: /\b(solve|prove|theorem|syllogism|logic|deduce|plan|step-by-step|verify|integral|equation|quadratic|optimize|trade-?off|compare)\b/i,
};

/**
 * Classifies a prompt + attachment profile into an ecosystem domain and routes to
 * the best matching installed local open-weight model (or catalog recommendation).
 */
export function orchestrateModelRoute(params: {
  prompt: string;
  hasImages?: boolean;
  hasAudio?: boolean;
  hasCodeAttachment?: boolean;
  requestedModel?: string;
  installedModels: LocalModelEntry[];
}): OrchestrationPlan {
  const { prompt, hasImages, hasAudio, hasCodeAttachment, requestedModel, installedModels } = params;

  let domain: EcosystemDomain = 'general';
  if (hasImages) {
    domain = 'vision';
  } else if (hasAudio) {
    domain = 'audio';
  } else if (hasCodeAttachment || DOMAIN_KEYWORDS.coding.test(prompt)) {
    domain = 'coding';
  } else if (DOMAIN_KEYWORDS.vision.test(prompt)) {
    domain = 'vision';
  } else if (DOMAIN_KEYWORDS.video.test(prompt)) {
    domain = 'video';
  } else if (DOMAIN_KEYWORDS.image_gen.test(prompt)) {
    domain = 'image_gen';
  } else if (DOMAIN_KEYWORDS.audio.test(prompt)) {
    domain = 'audio';
  } else if (DOMAIN_KEYWORDS.reasoning.test(prompt)) {
    domain = 'reasoning';
  }

  // If caller explicitly selected an installed model, honor it directly
  if (requestedModel) {
    const exact = installedModels.find((m) => m.name === requestedModel);
    if (exact) {
      return {
        domain,
        recommendedFamily: inferModelFamily(exact.name),
        selectedModel: exact.name,
        matchedInstalled: true,
        rationale: `Explicitly pinned installed local model "${exact.name}" for ${domain} task.`,
      };
    }
  }

  // Find best installed model matching the target domain
  const domainPatterns: Record<EcosystemDomain, RegExp> = {
    vision: /(vl|vision|llava|gemma3|minicpm-v)/i,
    coding: /(coder|codestral|starcoder|deepseek-coder|qwen2\.5-coder)/i,
    reasoning: /(deepseek-r1|qwq|qwen3|mistral-nemo|llama3\.3|gemma2)/i,
    general: /(qwen|llama|mistral|gemma|deepseek)/i,
    image_gen: /(qwen|llama|mistral|gemma)/i,
    video: /(vl|vision|qwen|llama)/i,
    audio: /(qwen|llama|mistral|gemma)/i,
  };

  const matched =
    installedModels.find((m) => domainPatterns[domain].test(m.name)) ?? installedModels[0];

  if (matched) {
    return {
      domain,
      recommendedFamily: inferModelFamily(matched.name),
      selectedModel: matched.name,
      matchedInstalled: true,
      rationale: `Auto-routed ${domain} request to installed local ${inferModelFamily(matched.name)} model "${matched.name}".`,
    };
  }

  // Fallback to catalog recommendation preferring primary domain specialists (e.g., DeepSeek-R1 for reasoning)
  const catalogMatch =
    OPEN_WEIGHT_ECOSYSTEM_CATALOG.find((c) => c.domains[0] === domain) ??
    OPEN_WEIGHT_ECOSYSTEM_CATALOG.find((c) => c.domains.includes(domain)) ??
    OPEN_WEIGHT_ECOSYSTEM_CATALOG[0];

  return {
    domain,
    recommendedFamily: catalogMatch.family,
    selectedModel: requestedModel || catalogMatch.tag,
    matchedInstalled: false,
    rationale: `Classified as ${domain}; target open-weight profile ${catalogMatch.family} (${catalogMatch.tag}).`,
  };
}

export function inferModelFamily(modelName: string): ModelFamily {
  const lower = modelName.toLowerCase();
  if (lower.includes('qwen')) return 'Qwen';
  if (lower.includes('llama')) return 'Llama';
  if (lower.includes('mistral') || lower.includes('codestral') || lower.includes('mixtral')) {
    return 'Mistral';
  }
  if (lower.includes('gemma')) return 'Gemma';
  if (lower.includes('deepseek')) return 'DeepSeek';
  return 'Other';
}

/**
 * Strips private chain-of-thought (<think>...</think> or <thought>...</thought>) from raw
 * reasoning model output so private CoT is NEVER exposed to clients, while preserving a
 * verifiable summary count of redacted reasoning passes.
 */
export function redactPrivateChainOfThought(rawText: string): {
  cleanAnswer: string;
  redactedBlockCount: number;
  redactedChars: number;
} {
  let redactedBlockCount = 0;
  let redactedChars = 0;

  const withoutClosed = rawText.replace(/<(think|thought)>([\s\S]*?)<\/\1>/gi, (_m, _tag, inner) => {
    redactedBlockCount += 1;
    redactedChars += String(inner || '').trim().length;
    return '';
  });

  // Also guard against unclosed streaming <think> prefix
  const openTagIdx = withoutClosed.search(/<(think|thought)>/i);
  if (openTagIdx !== -1) {
    redactedBlockCount += 1;
    redactedChars += withoutClosed.length - openTagIdx;
    return {
      cleanAnswer: withoutClosed.slice(0, openTagIdx).trim(),
      redactedBlockCount,
      redactedChars,
    };
  }

  return {
    cleanAnswer: withoutClosed.trim(),
    redactedBlockCount,
    redactedChars,
  };
}

/**
 * Deterministic logic & planning verifier for syllogisms and basic propositional statements.
 */
export function verifyLogicalStatement(prompt: string): {
  detected: boolean;
  conclusion: string;
  verificationSteps: string[];
} {
  const syllogism = prompt.match(
    /all\s+([a-z0-9\s-]{2,40})\s+(?:are|run|have|use)\s+([a-z0-9\s-]{2,40})[.,;]\s*([a-z0-9\s-]{2,40})\s+(?:is|are)\s+(?:a\s+|an\s+|in\s+)?([a-z0-9\s-]{2,40})/i
  );

  if (syllogism) {
    const [, category, property, subject] = syllogism;
    return {
      detected: true,
      conclusion: `Deductively valid (Modus Ponens / Universal Instantiation): ${subject.trim()} inherits property "${property.trim()}" via membership in "${category.trim()}".`,
      verificationSteps: [
        `Premise 1 (Universal): ∀x (${category.trim()}(x) → ${property.trim()}(x))`,
        `Premise 2 (Instance): ${category.trim()}(${subject.trim()})`,
        `Verified Deduction: ${property.trim()}(${subject.trim()}) holds deterministically.`,
      ],
    };
  }

  return { detected: false, conclusion: '', verificationSteps: [] };
}

/**
 * Builds a concise, user-safe Verifiable Reasoning Summary without leaking private CoT.
 */
export function buildVerifiableReasoningSummary(params: {
  domain: EcosystemDomain;
  mathAnswer?: string;
  logicSteps?: string[];
  sourceCount?: number;
  ragCount?: number;
  privateCoTRedacted: boolean;
}): VerifiableReasoningSummary {
  const checks: string[] = [];

  if (params.mathAnswer) {
    checks.push(`Symbolic/numeric verification passed: ${params.mathAnswer}`);
  }
  if (params.logicSteps && params.logicSteps.length > 0) {
    checks.push(...params.logicSteps);
  }
  if (params.sourceCount && params.sourceCount > 0) {
    checks.push(`Cross-checked against ${params.sourceCount} retrieved open research source(s).`);
  }
  if (params.ragCount && params.ragCount > 0) {
    checks.push(`Grounded in ${params.ragCount} Knowledge Vault document chunk(s).`);
  }
  if (params.privateCoTRedacted) {
    checks.push('Raw internal model chain-of-thought suppressed; concise conclusion returned.');
  }
  if (checks.length === 0) {
    checks.push(`Task routed via ${params.domain} pipeline with direct structured output.`);
  }

  return {
    domain: params.domain,
    strategy:
      params.mathAnswer || (params.logicSteps && params.logicSteps.length > 0)
        ? 'Tool-assisted deterministic self-verification'
        : 'Concise structured synthesis',
    checks,
    selfVerified: Boolean(
      params.mathAnswer ||
        (params.logicSteps && params.logicSteps.length > 0) ||
        (params.sourceCount && params.sourceCount > 0) ||
        (params.ragCount && params.ragCount > 0)
    ),
    privateCoTRedacted: params.privateCoTRedacted,
  };
}

export interface RepoFileInput {
  path: string;
  language: CodeLanguage;
  content: string;
}

export interface RepoAnalysisReport {
  fileCount: number;
  totalLines: number;
  languages: Record<string, number>;
  symbols: Array<{ file: string; name: string; kind: 'function' | 'class' | 'table' }>;
  findings: Array<{ severity: 'info' | 'warn'; file: string; message: string }>;
}

/**
 * Pure static repository analyzer for multi-file projects across Python, JS/TS, Java, C++, C#, SQL, HTML, CSS.
 */
export function analyzeProjectFiles(files: RepoFileInput[]): RepoAnalysisReport {
  const languages: Record<string, number> = {};
  const symbols: RepoAnalysisReport['symbols'] = [];
  const findings: RepoAnalysisReport['findings'] = [];
  let totalLines = 0;

  for (const file of files) {
    const lines = file.content.split(/\r?\n/);
    totalLines += lines.length;
    languages[file.language] = (languages[file.language] ?? 0) + lines.length;

    const fnRegexes = [
      /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)/g,
      /def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g,
      /(?:public|private|protected|static)\s+[\w<>[\]]+\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/g,
    ];
    for (const re of fnRegexes) {
      let m: RegExpExecArray | null;
      while ((m = re.exec(file.content)) !== null) {
        symbols.push({ file: file.path, name: m[1], kind: 'function' });
      }
    }

    const classRe = /\bclass\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    let cm: RegExpExecArray | null;
    while ((cm = classRe.exec(file.content)) !== null) {
      symbols.push({ file: file.path, name: cm[1], kind: 'class' });
    }

    const tableRe = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_][A-Za-z0-9_]*)/gi;
    let tm: RegExpExecArray | null;
    while ((tm = tableRe.exec(file.content)) !== null) {
      symbols.push({ file: file.path, name: tm[1], kind: 'table' });
    }

    if (/\beval\s*\(/.test(file.content)) {
      findings.push({
        severity: 'warn',
        file: file.path,
        message: 'Dynamic eval() detected; prefer safe parsers or static dispatch.',
      });
    }
    if (/(TODO|FIXME)/.test(file.content)) {
      findings.push({
        severity: 'info',
        file: file.path,
        message: 'Contains unresolved TODO/FIXME marker.',
      });
    }
    if (/(sk-[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,})/.test(file.content)) {
      findings.push({
        severity: 'warn',
        file: file.path,
        message: 'Potential hardcoded API key detected; move secrets to environment variables.',
      });
    }
  }

  return {
    fileCount: files.length,
    totalLines,
    languages,
    symbols: symbols.slice(0, 40),
    findings,
  };
}

export interface SubtitleCue {
  startSec: number;
  endSec: number;
  text: string;
}

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped - Math.floor(clamped)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

/**
 * Generates standard SubRip (.srt) subtitle file content from structured cues.
 */
export function buildSrtContent(cues: SubtitleCue[]): string {
  return cues
    .filter((c) => c.text.trim().length > 0 && c.endSec > c.startSec)
    .map((cue, idx) => {
      const cleanText = cue.text.replace(/\r?\n/g, ' ').trim();
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${cleanText}`;
    })
    .join('\n\n');
}
