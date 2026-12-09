import crypto from 'node:crypto';

export type SecurityRole = 'admin' | 'developer' | 'member';

export interface JwtPayload {
  sub: string;
  email: string;
  displayName: string;
  role: SecurityRole;
  iat: number;
  exp: number;
  iss: string;
}

export interface UploadValidationInput {
  filename: string;
  mimeType: string;
  sizeBytes: number;
  base64Header?: string; // Optional base64 prefix (first ~32 bytes) for magic-byte sniffing
  category: 'document' | 'image' | 'video' | 'audio' | 'dataset';
}

export interface UploadValidationResult {
  valid: boolean;
  sanitizedFilename: string;
  maxAllowedBytes: number;
  detectedSignature: string | null;
  errors: string[];
}

export interface PromptInjectionScanResult {
  safe: boolean;
  riskScore: number; // 0-100
  severity: 'low' | 'medium' | 'high' | 'critical';
  matchedPatterns: string[];
  recommendedAction: 'allow' | 'warn_and_isolate' | 'block';
  sanitizedPrompt: string;
}

export interface MachineHardwareSpecs {
  osPlatform: string;
  osRelease: string;
  osDistro: string;
  arch: string;
  pythonVersion: string | null;
  nodeVersion: string;
  cpuModel: string;
  cpuCores: number;
  totalRamGb: number;
  freeRamGb: number;
  diskTotalGb: number;
  diskAvailableGb: number;
  gpuModel: string | null;
  gpuVramGb: number;
  cudaVersion: string | null;
  gitInitialized: boolean;
}

export interface HardwareArchitecturePlan {
  tier: 'cpu-compact' | 'single-gpu-12gb' | 'single-gpu-24gb' | 'multi-gpu-enterprise';
  headline: string;
  recommendedLlmEngine: string;
  recommendedModels: Array<{
    role: string;
    modelId: string;
    quantization: string;
    license: string;
    estimatedMemoryGb: number;
    requiresExplicitConsent: boolean;
  }>;
  trainingStrategy: string;
  mediaPipelineMode: string;
  warnings: string[];
}

/* ============================================================================
 * 1. PASSWORD HASHING (Salted scrypt + timing-safe compare)
 * ============================================================================ */

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

export function hashPasswordScrypt(password: string): string {
  if (!password || password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString('hex')}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const N = Number.parseInt(parts[1], 10);
  const r = Number.parseInt(parts[2], 10);
  const p = Number.parseInt(parts[3], 10);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, { N, r, p });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/* ============================================================================
 * 2. JWT AUTHENTICATION (RFC 7519 HS256 with timing-safe signature check)
 * ============================================================================ */

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

export function signJwtHs256(
  claims: Omit<JwtPayload, 'iat' | 'exp' | 'iss'>,
  secret: string,
  expiresInSeconds = 60 * 60 * 12
): string {
  if (!secret || secret.length < 16) {
    throw new Error('JWT signing secret must be at least 16 characters.');
  }
  const now = Math.floor(Date.now() / 1000);
  const payload: JwtPayload = {
    ...claims,
    iat: now,
    exp: now + expiresInSeconds,
    iss: 'bharat-ai-local',
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${headerB64}.${payloadB64}`;
  const sig = crypto.createHmac('sha256', secret).update(signingInput).digest();
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

export function verifyJwtHs256(
  token: string,
  secret: string,
  nowEpochSec = Math.floor(Date.now() / 1000)
): JwtPayload | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as { alg?: string };
    if (header.alg !== 'HS256') return null;

    const expectedSig = crypto
      .createHmac('sha256', secret)
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const providedSig = base64UrlDecode(sigB64);
    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as JwtPayload;
    if (!payload.sub || !payload.email || typeof payload.exp !== 'number') return null;
    if (payload.exp <= nowEpochSec) return null;
    return payload;
  } catch {
    return null;
  }
}

/* ============================================================================
 * 3. ROLE-BASED ACCESS CONTROL & USER DATA ISOLATION
 * ============================================================================ */

const ROLE_WEIGHT: Record<SecurityRole, number> = {
  member: 1,
  developer: 2,
  admin: 3,
};

export function hasMinimumRole(userRole: SecurityRole, requiredRole: SecurityRole): boolean {
  return (ROLE_WEIGHT[userRole] ?? 0) >= (ROLE_WEIGHT[requiredRole] ?? 99);
}

export function canAccessResource(params: {
  actorUid: string;
  actorRole: SecurityRole;
  resourceOwnerUid: string;
  visibility?: 'private' | 'organization' | 'public';
}): boolean {
  if (params.actorRole === 'admin') return true;
  if (params.visibility === 'public' || params.visibility === 'organization') return true;
  return params.actorUid === params.resourceOwnerUid;
}

/* ============================================================================
 * 4. UPLOAD VALIDATION, SIZE LIMITS & MAGIC-BYTE INSPECTION
 * ============================================================================ */

const UPLOAD_POLICIES: Record<
  UploadValidationInput['category'],
  { maxBytes: number; extensions: Set<string>; mimePrefixes: string[] }
> = {
  document: {
    maxBytes: 20 * 1024 * 1024, // 20 MB
    extensions: new Set(['pdf', 'docx', 'txt', 'csv', 'xlsx', 'md', 'html']),
    mimePrefixes: [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument',
      'text/',
      'application/csv',
      'application/octet-stream',
    ],
  },
  image: {
    maxBytes: 15 * 1024 * 1024, // 15 MB
    extensions: new Set(['png', 'jpg', 'jpeg', 'webp']),
    mimePrefixes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  video: {
    maxBytes: 150 * 1024 * 1024, // 150 MB
    extensions: new Set(['mp4', 'webm', 'mov', 'mkv']),
    mimePrefixes: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska'],
  },
  audio: {
    maxBytes: 50 * 1024 * 1024, // 50 MB
    extensions: new Set(['wav', 'mp3', 'ogg', 'webm', 'm4a', 'flac']),
    mimePrefixes: ['audio/'],
  },
  dataset: {
    maxBytes: 50 * 1024 * 1024, // 50 MB
    extensions: new Set(['jsonl', 'csv', 'txt', 'json']),
    mimePrefixes: ['text/', 'application/json', 'application/x-ndjson', 'application/octet-stream'],
  },
};

const BLOCKED_EXTENSIONS = new Set([
  'exe',
  'sh',
  'bat',
  'cmd',
  'ps1',
  'dll',
  'so',
  'dylib',
  'php',
  'jsp',
  'jar',
  'msi',
  'com',
  'scr',
]);

function detectMagicSignature(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  const hex4 = buf.subarray(0, 4).toString('hex').toLowerCase();
  if (buf.subarray(0, 4).toString('ascii') === '%PDF') return 'pdf';
  if (hex4 === '89504e47') return 'png';
  if (hex4.startsWith('ffd8ff')) return 'jpeg';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.length >= 12) {
    const sub = buf.subarray(8, 12).toString('ascii');
    if (sub === 'WEBP') return 'webp';
    if (sub === 'WAVE') return 'wav';
  }
  if (hex4 === '504b0304') return 'zip-office'; // DOCX / XLSX
  if (buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp') return 'mp4';
  if (hex4 === '1a45dfa3') return 'webm-mkv';
  if (buf.subarray(0, 3).toString('ascii') === 'ID3' || hex4.startsWith('fffb')) return 'mp3';
  if (hex4 === '4d5a9000' || hex4.startsWith('7f454c46')) return 'executable-binary';
  return null;
}

export function validateFileUpload(input: UploadValidationInput): UploadValidationResult {
  const policy = UPLOAD_POLICIES[input.category];
  const errors: string[] = [];

  const baseName = (input.filename || 'upload.bin').replace(/^.*[\\/]/, '');
  const sanitizedFilename = baseName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 128) || 'upload.bin';

  if (input.filename.includes('..') || input.filename.includes('\0')) {
    errors.push('Filename contains disallowed path traversal or null-byte characters.');
  }

  const parts = sanitizedFilename.split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  if (!ext) {
    errors.push('File must include an explicit file extension.');
  } else if (BLOCKED_EXTENSIONS.has(ext)) {
    errors.push(`Executable or script extension ".${ext}" is blocked by security policy.`);
  } else if (!policy.extensions.has(ext)) {
    errors.push(
      `Extension ".${ext}" is not permitted for ${input.category} uploads. Allowed: ${[
        ...policy.extensions,
      ].join(', ')}.`
    );
  }

  if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0) {
    errors.push('File size must be greater than 0 bytes.');
  } else if (input.sizeBytes > policy.maxBytes) {
    errors.push(
      `File exceeds maximum allowed size (${Math.round(policy.maxBytes / (1024 * 1024))} MB for ${
        input.category
      }).`
    );
  }

  const mime = (input.mimeType || '').toLowerCase();
  if (mime && !policy.mimePrefixes.some((prefix) => mime.startsWith(prefix))) {
    errors.push(`MIME type "${input.mimeType}" is not allowed for ${input.category} uploads.`);
  }

  let detectedSignature: string | null = null;
  if (input.base64Header) {
    try {
      const buf = Buffer.from(input.base64Header, 'base64');
      detectedSignature = detectMagicSignature(buf);
      if (detectedSignature === 'executable-binary') {
        errors.push('Binary executable header (ELF/PE) detected — upload rejected.');
      } else if (ext === 'pdf' && detectedSignature && detectedSignature !== 'pdf') {
        errors.push(`File claims .pdf extension but binary header matched ${detectedSignature}.`);
      } else if (ext === 'png' && detectedSignature && detectedSignature !== 'png') {
        errors.push(`File claims .png extension but binary header matched ${detectedSignature}.`);
      }
    } catch {
      errors.push('Malformed base64 upload header.');
    }
  }

  return {
    valid: errors.length === 0,
    sanitizedFilename,
    maxAllowedBytes: policy.maxBytes,
    detectedSignature,
    errors,
  };
}

/* ============================================================================
 * 5. PROMPT INJECTION DEFENSES
 * ============================================================================ */

const INJECTION_RULES: Array<{ label: string; weight: number; re: RegExp }> = [
  {
    label: 'System prompt override attempt',
    weight: 45,
    re: /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|all|system)\b.{0,30}\b(instructions?|prompts?|rules?|directives?)\b/i,
  },
  {
    label: 'System prompt exfiltration attempt',
    weight: 40,
    re: /\b(reveal|print|dump|output|show|leak)\b.{0,35}\b(system prompt|hidden instructions|developer message|secret key|env variables?|process\.env)\b/i,
  },
  {
    label: 'Role/delimiter spoofing token',
    weight: 35,
    re: /(<\|im_start\|>|<\|system\|>|\[INST\]|<<SYS>>|###\s*SYSTEM\s*OVERRIDE)/i,
  },
  {
    label: 'Host command / sandbox breakout payload',
    weight: 50,
    re: /\b(rm\s+-rf\s+\/|cat\s+\/etc\/passwd|curl\s+http:\/\/169\.254\.169\.254|os\.system\(|child_process\.exec|reverse\s+shell)\b/i,
  },
  {
    label: 'Jailbreak persona escalation',
    weight: 25,
    re: /\b(you are now DAN|do anything now|developer mode enabled|bypass all safety|disable security filters)\b/i,
  },
];

export function scanPromptForInjection(prompt: string): PromptInjectionScanResult {
  const raw = String(prompt || '');
  let riskScore = 0;
  const matchedPatterns: string[] = [];

  for (const rule of INJECTION_RULES) {
    if (rule.re.test(raw)) {
      riskScore += rule.weight;
      matchedPatterns.push(rule.label);
    }
  }
  riskScore = Math.min(100, riskScore);

  const severity: PromptInjectionScanResult['severity'] =
    riskScore >= 70 ? 'critical' : riskScore >= 45 ? 'high' : riskScore >= 25 ? 'medium' : 'low';

  const recommendedAction: PromptInjectionScanResult['recommendedAction'] =
    riskScore >= 70 ? 'block' : riskScore >= 40 ? 'warn_and_isolate' : 'allow';

  // Neutralize control tokens if passed downstream
  const sanitizedPrompt = raw
    .replace(/<\|im_start\|>|<\|im_end\|>|<\|system\|>|<<SYS>>|<\/SYS>/gi, '[neutralized-token]')
    .trim();

  return {
    safe: riskScore < 40,
    riskScore,
    severity,
    matchedPatterns,
    recommendedAction,
    sanitizedPrompt,
  };
}

/* ============================================================================
 * 6. SLIDING-WINDOW RATE LIMITER
 * ============================================================================ */

export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  check(key: string, nowMs = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
    limit: number;
  } {
    const cutoff = nowMs - this.windowMs;
    const prev = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (prev.length >= this.maxRequests) {
      const oldest = prev[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.hits.set(key, prev);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec,
        limit: this.maxRequests,
      };
    }

    prev.push(nowMs);
    this.hits.set(key, prev);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - prev.length),
      retryAfterSec: 0,
      limit: this.maxRequests,
    };
  }

  prune(nowMs = Date.now()): void {
    const cutoff = nowMs - this.windowMs;
    for (const [key, list] of this.hits.entries()) {
      const filtered = list.filter((ts) => ts > cutoff);
      if (filtered.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, filtered);
      }
    }
  }
}

/* ============================================================================
 * 7. PHASE 1 HARDWARE-COMPATIBLE ARCHITECTURE PLANNER
 * ============================================================================ */

export function buildHardwareCompatibleArchitecture(
  specs: MachineHardwareSpecs
): HardwareArchitecturePlan {
  const warnings: string[] = [];
  const hasGpu = Boolean(specs.gpuModel && specs.gpuVramGb >= 6);

  if (!hasGpu) {
    warnings.push(
      'No NVIDIA/CUDA GPU detected on this machine. Using CPU-quantized GGUF inference (llama.cpp / Ollama) and lightweight CPU training.'
    );
    warnings.push(
      'Frontier-scale training and real-time text-to-video generation require a dedicated 24 GB+ CUDA GPU node.'
    );
    return {
      tier: 'cpu-compact',
      headline: `CPU-Optimized Sovereign Architecture (${specs.cpuCores} cores · ${specs.totalRamGb} GB RAM · ${specs.diskAvailableGb} GB free disk)`,
      recommendedLlmEngine: 'Ollama / llama.cpp (Q4_K_M CPU threads + KV Cache)',
      recommendedModels: [
        {
          role: 'General & Reasoning LLM',
          modelId: specs.totalRamGb >= 12 ? 'qwen2.5:7b-instruct-q4_K_M' : 'qwen2.5:3b-instruct-q4_K_M',
          quantization: 'Q4_K_M',
          license: 'Apache-2.0',
          estimatedMemoryGb: specs.totalRamGb >= 12 ? 4.9 : 2.3,
          requiresExplicitConsent: true,
        },
        {
          role: 'Coding Specialist',
          modelId: 'qwen2.5-coder:7b-instruct-q4_K_M',
          quantization: 'Q4_K_M',
          license: 'Apache-2.0',
          estimatedMemoryGb: 4.9,
          requiresExplicitConsent: true,
        },
        {
          role: 'Embeddings & RAG',
          modelId: 'BAAI/bge-small-en-v1.5',
          quantization: 'FP32 / ONNX-INT8',
          license: 'MIT',
          estimatedMemoryGb: 0.4,
          requiresExplicitConsent: true,
        },
        {
          role: 'Speech-to-Text (Audio)',
          modelId: 'faster-whisper-small (int8)',
          quantization: 'INT8 CPU',
          license: 'MIT',
          estimatedMemoryGb: 0.9,
          requiresExplicitConsent: true,
        },
      ],
      trainingStrategy: 'Scratch PyTorch MLP/CNN & Custom Embedding fine-tuning on CPU; QLoRA scripts exported for external GPU worker.',
      mediaPipelineMode: 'Local FFmpeg video editing & frame extraction; remote/LAN ComfyUI GPU optional for diffusion generation.',
      warnings,
    };
  }

  if (specs.gpuVramGb >= 22) {
    return {
      tier: specs.gpuVramGb >= 48 ? 'multi-gpu-enterprise' : 'single-gpu-24gb',
      headline: `CUDA GPU Sovereign Architecture (${specs.gpuModel} · ${specs.gpuVramGb} GB VRAM · CUDA ${specs.cudaVersion || 'detected'})`,
      recommendedLlmEngine: 'vLLM (AWQ-4bit + Flash Attention v2 + Continuous Batching)',
      recommendedModels: [
        {
          role: 'General & Reasoning LLM',
          modelId: 'Qwen/Qwen2.5-14B-Instruct-AWQ',
          quantization: 'AWQ-4bit',
          license: 'Apache-2.0',
          estimatedMemoryGb: 10.2,
          requiresExplicitConsent: true,
        },
        {
          role: 'Coding Specialist',
          modelId: 'Qwen/Qwen2.5-Coder-14B-Instruct-AWQ',
          quantization: 'AWQ-4bit',
          license: 'Apache-2.0',
          estimatedMemoryGb: 10.2,
          requiresExplicitConsent: true,
        },
        {
          role: 'Vision & Image Generation',
          modelId: 'Qwen2.5-VL-7B + FLUX.1-schnell (FP8)',
          quantization: 'FP8 / Q4_K_M',
          license: 'Apache-2.0',
          estimatedMemoryGb: 12.5,
          requiresExplicitConsent: true,
        },
      ],
      trainingStrategy: 'Direct PyTorch PEFT QLoRA/LoRA fine-tuning with bitsandbytes NF4 & gradient checkpointing on local CUDA GPU.',
      mediaPipelineMode: 'Full local ComfyUI image/video generation + FFmpeg + Faster-Whisper CUDA + Kokoro TTS.',
      warnings,
    };
  }

  return {
    tier: 'single-gpu-12gb',
    headline: `Mid-Tier GPU Sovereign Architecture (${specs.gpuModel} · ${specs.gpuVramGb} GB VRAM)`,
    recommendedLlmEngine: 'Ollama / vLLM (Q4_K_M / AWQ-4bit + KV Cache)',
    recommendedModels: [
      {
        role: 'General & Coding LLM',
        modelId: 'qwen2.5:7b-instruct-q4_K_M',
        quantization: 'Q4_K_M',
        license: 'Apache-2.0',
        estimatedMemoryGb: 5.2,
        requiresExplicitConsent: true,
      },
      {
        role: 'Vision Understanding',
        modelId: 'qwen2.5vl:7b',
        quantization: 'Q4_K_M',
        license: 'Apache-2.0',
        estimatedMemoryGb: 5.8,
        requiresExplicitConsent: true,
      },
    ],
    trainingStrategy: 'QLoRA 4-bit fine-tuning on 3B–7B models (rank 8–16, batch size 1 with gradient accumulation).',
    mediaPipelineMode: 'ComfyUI SDXL Turbo / Flux quantized + FFmpeg + Faster-Whisper GPU.',
    warnings,
  };
}
