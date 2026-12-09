import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Award,
  BookOpen,
  Code2,
  Database,
  FileSearch,
  Film,
  FlaskConical,
  Globe,
  Headphones,
  Image as ImageIcon,
  MessageSquare,
  Server,
  Settings,
  Workflow,
} from 'lucide-react';
import type {
  Conversation,
  EngineHealthItem,
  PerformanceDashboardState,
  WorkspaceView,
} from '../types/bharat';
import { fetchPerformanceState } from '../services/api';
import { BharatLogo } from './BharatLogo';

interface HomeOverviewViewProps {
  conversations: Conversation[];
  engines: EngineHealthItem[];
  knowledgeCount: number;
  onNavigate: (view: WorkspaceView) => void;
  onSelectConversation: (id: string) => void;
  onQuickPrompt: (prompt: string) => void;
}

const STUDIO_CARDS: Array<{
  view: WorkspaceView;
  title: string;
  description: string;
  icon: typeof MessageSquare;
}> = [
  {
    view: 'chat',
    title: 'AI Chat',
    description: 'Streaming open-weight conversations with file, image, video, and audio inputs.',
    icon: MessageSquare,
  },
  {
    view: 'research',
    title: 'Deep Research',
    description: 'Multi-angle SearXNG, Wikipedia, and arXiv synthesis with verified citations.',
    icon: Globe,
  },
  {
    view: 'code',
    title: 'Coding Assistant',
    description: 'Multi-language code generation, debugging, repo audit, and isolated sandbox execution.',
    icon: Code2,
  },
  {
    view: 'image',
    title: 'Image Studio',
    description: 'Self-hosted ComfyUI text-to-image, inpainting, upscaling, and Vision OCR/VQA.',
    icon: ImageIcon,
  },
  {
    view: 'video',
    title: 'Video Studio',
    description: 'Local FFmpeg trimming, scene splitting, subtitles, merging, and Wan2.1 video gen.',
    icon: Film,
  },
  {
    view: 'audio',
    title: 'Audio Studio',
    description: 'Faster-Whisper speech-to-text, Kokoro TTS, language detection, and noise reduction.',
    icon: Headphones,
  },
  {
    view: 'documents',
    title: 'Document Intelligence',
    description: 'Extract, clean, summarize, profile CSVs, and run Q&A across PDF, DOCX, XLSX, and MD.',
    icon: FileSearch,
  },
  {
    view: 'agents',
    title: 'AI Agents',
    description: 'Single and multi-agent execution with approval gates, scheduling, memory, and recovery.',
    icon: Workflow,
  },
  {
    view: 'models',
    title: 'Model Library',
    description: 'Manage local Qwen, Llama, Mistral, Gemma, and DeepSeek weights plus Docker stacks.',
    icon: Server,
  },
  {
    view: 'training',
    title: 'Model Training',
    description: 'Scratch neural networks, custom embeddings, and PyTorch PEFT LoRA/QLoRA fine-tuning.',
    icon: FlaskConical,
  },
  {
    view: 'evaluation',
    title: 'Model Evaluation',
    description: 'Automated 5-question rubric, extended benchmark suite, and sandbox code grading.',
    icon: Award,
  },
  {
    view: 'datasets',
    title: 'Dataset Manager',
    description: 'Upload, validate, deduplicate, inspect token stats, and split JSONL/CSV corpora.',
    icon: Database,
  },
  {
    view: 'knowledge',
    title: 'Knowledge Base',
    description: 'Cloud SQL PostgreSQL hybrid RAG pipeline with vector + BM25 search and reranking.',
    icon: BookOpen,
  },
  {
    view: 'analytics',
    title: 'Analytics Dashboard',
    description: 'Live TTFT, tokens/sec, CPU/RAM/GPU VRAM telemetry, and hardware optimization controls.',
    icon: Activity,
  },
  {
    view: 'settings',
    title: 'Settings & Backend',
    description: 'Configure self-hosted engine URLs, defaults, and inspect the FastAPI/Celery stack.',
    icon: Settings,
  },
];

export function HomeOverviewView({
  conversations,
  engines,
  knowledgeCount,
  onNavigate,
  onSelectConversation,
  onQuickPrompt,
}: HomeOverviewViewProps) {
  const [quickInput, setQuickInput] = useState('');
  const [perf, setPerf] = useState<PerformanceDashboardState | null>(null);

  useEffect(() => {
    let active = true;
    fetchPerformanceState()
      .then((data) => {
        if (active) setPerf(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const onlineEngines = engines.filter((e) => e.online).length;

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if (!trimmed) return;
    setQuickInput('');
    onQuickPrompt(trimmed);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Hero + Quick Prompt Command Bar */}
      <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-6 dark:border-[#232730] dark:bg-[#15181E]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2.5">
              <BharatLogo className="h-8 w-8 shrink-0" />
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
                Bharat AI Command Hub
              </h1>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-[#5F5D57] dark:text-[#98A0B0]">
              Independent self-hosted open-weight AI platform covering multimodal chat, deep research, coding, media studios, RAG, autonomous agents, training, evaluation, and performance optimization with zero paid third-party AI APIs.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              <span>Open AI Chat</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3.5 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] whitespace-nowrap"
            >
              <span>Performance Monitor</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleQuickSubmit} className="mt-5 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="home-quick-prompt" className="sr-only">
            Ask Bharat AI directly
          </label>
          <input
            id="home-quick-prompt"
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Ask anything — e.g., Write a Python quicksort, solve 2x^2 - 7x + 3 = 0, or compare LoRA vs QLoRA..."
            className="flex-1 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#141413] placeholder:text-[#84817A] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:placeholder:text-[#6E7687]"
          />
          <button
            type="submit"
            disabled={!quickInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#141413] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#2B2B28] disabled:opacity-40 dark:bg-[#F4F5F7] dark:text-[#0D0F12] whitespace-nowrap shrink-0"
          >
            <span>Start Thread</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>

      {/* 4-Column Operational KPI Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Active Local Engines</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {onlineEngines} / {engines.length || 7}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Avg First-Token Latency</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {perf ? `${perf.aggregates.avgTtftMs} ms` : '—'}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Host Memory Usage</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {perf ? `${perf.hardware.ramUsedGb} / ${perf.hardware.ramTotalGb} GB` : '—'}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Threads &amp; Vault Docs</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {conversations.length} / {knowledgeCount}
          </div>
        </div>
      </div>

      {/* All Platform Studios Grid */}
      <section aria-labelledby="studios-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2
            id="studios-heading"
            className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]"
          >
            Platform Modules
          </h2>
          <span className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
            16 dedicated workspaces · Self-hosted open-weight stack
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STUDIO_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.view}
                type="button"
                onClick={() => onNavigate(card.view)}
                className="group flex flex-col items-start rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#2D4FE0] dark:border-[#232730] dark:bg-[#15181E] dark:hover:border-[#5B7CFA]"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
                    <span className="font-display text-sm font-semibold text-[#141413] group-hover:text-[#2D4FE0] dark:text-[#F4F5F7] dark:group-hover:text-[#7B97FF]">
                      {card.title}
                    </span>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#8A8780] opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#5F5D57] dark:text-[#98A0B0]">
                  {card.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Recent Conversations & Active Optimization Profile */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Recent Conversations
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('chat')}
              className="text-xs font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
            >
              View all
            </button>
          </div>
          <div className="mt-3 divide-y divide-[#ECE9E0] dark:divide-[#232730]">
            {conversations.slice(0, 4).map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => onSelectConversation(conv.id)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-[#2D4FE0] dark:hover:text-[#7B97FF]"
              >
                <span className="truncate text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {conv.title}
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#7A7871] dark:text-[#8E96A8] shrink-0">
                  {conv.messages.length} msgs
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Active Hardware &amp; Optimization Profile
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
            >
              Configure
            </button>
          </div>
          {perf ? (
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-[#6B6962] dark:text-[#8E96A8]">Quantization</dt>
                <dd className="mt-0.5 font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {perf.optimization.quantization}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6962] dark:text-[#8E96A8]">Recommended Backend</dt>
                <dd className="mt-0.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {perf.impact.recommendedBackend}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6962] dark:text-[#8E96A8]">KV Cache / Flash Attention</dt>
                <dd className="mt-0.5 font-mono text-[#141413] dark:text-[#F4F5F7]">
                  {perf.optimization.kvCacheEnabled ? `${perf.optimization.kvCacheMaxGb} GB` : 'Off'} ·{' '}
                  {perf.optimization.flashAttention ? 'Flash On' : 'Standard'}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B6962] dark:text-[#8E96A8]">Compute Device</dt>
                <dd className="mt-0.5 font-mono text-[#141413] dark:text-[#F4F5F7]">
                  {perf.hardware.gpuAvailable
                    ? `${perf.hardware.gpuName} (${perf.hardware.gpuVramTotalGb} GB)`
                    : `${perf.hardware.cpuCores} CPU Cores · ${perf.hardware.ramTotalGb} GB RAM`}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-3 text-xs text-[#6B6962] dark:text-[#8E96A8]">
              Loading live hardware telemetry...
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
