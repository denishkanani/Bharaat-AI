import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Download,
  ExternalLink,
  Globe,
  Loader2,
  MessageSquare,
  Search,
} from 'lucide-react';
import type { DeepResearchReport } from '../types/bharat';
import { runDeepResearchApi } from '../services/api';
import { isSafeExternalUrl } from '../utils/aiLogic';
import { useAuth } from '../contexts/AuthContext';

interface DeepResearchViewProps {
  onContinueInChat: (prompt: string) => void;
}

const PRESET_TOPICS = [
  'vLLM PagedAttention and continuous batching benchmarks',
  'QLoRA 4-bit NormalFloat quantization trade-offs',
  'Hybrid BM25 and dense BGE retrieval with Reciprocal Rank Fusion',
  'Speculative decoding for local open-weight LLMs',
];

export function DeepResearchView({ onContinueInChat }: DeepResearchViewProps) {
  const { getIdToken } = useAuth();
  const [query, setQuery] = useState(PRESET_TOPICS[0]);
  const [depth, setDepth] = useState<'quick' | 'standard' | 'comprehensive'>('standard');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reports, setReports] = useState<DeepResearchReport[]>([]);
  const [activeReport, setActiveReport] = useState<DeepResearchReport | null>(null);

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || running) return;
    setRunning(true);
    setError(null);
    try {
      const token = await getIdToken();
      const report = await runDeepResearchApi(query.trim(), depth, token);
      setReports((prev) => [report, ...prev]);
      setActiveReport(report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deep research failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadMarkdown = (report: DeepResearchReport) => {
    const blob = new Blob([report.synthesisMarkdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deep-research-${report.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      <div className="max-w-2xl">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
          Deep Research Studio
        </h1>
        <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
          Multi-angle retrieval and citation synthesis powered by self-hosted SearXNG, Wikipedia Open API, and arXiv scientific preprints without paid search APIs.
        </p>
      </div>

      {/* Research Query Form */}
      <form
        onSubmit={handleRunResearch}
        className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-[#5F5D57] dark:text-[#98A0B0]">
            Research Depth
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]">
            {(['quick', 'standard', 'comprehensive'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setDepth(level)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  depth === level
                    ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="deep-research-query" className="sr-only">
            Research topic
          </label>
          <input
            id="deep-research-query"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter a technical, scientific, or market research topic..."
            className="flex-1 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
          />
          <button
            type="submit"
            disabled={running || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2D4FE0] px-5 py-2.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap shrink-0"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
            <span>{running ? 'Researching...' : 'Run Deep Research'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[#7A7871] dark:text-[#8E96A8]">Presets:</span>
          {PRESET_TOPICS.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => setQuery(topic)}
              className="rounded-md border border-[#E6E3DA] bg-[#FAF9F6] px-2.5 py-1 text-left text-[11px] text-[#3A3936] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#CBD2E1]"
            >
              {topic}
            </button>
          ))}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {activeReport ? (
        <div className="grid gap-5 lg:grid-cols-3">
          {/* Left: Synthesized Markdown Brief */}
          <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-2 dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE9E0] pb-3 dark:border-[#232730]">
              <div className="text-xs text-[#6B6962] dark:text-[#8E96A8] font-mono tabular-nums">
                {activeReport.findings.length} sources · {activeReport.subQueries.length} angles ·{' '}
                {activeReport.durationMs} ms
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadMarkdown(activeReport)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export .md</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onContinueInChat(
                      `Based on this deep research brief on "${activeReport.query}", provide a technical implementation checklist:\n\n${activeReport.synthesisMarkdown.slice(0, 1800)}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Continue in Chat</span>
                </button>
              </div>
            </div>

            <div className="prose prose-sm max-w-none text-[#1C1C1A] dark:prose-invert dark:text-[#E5E8EE]">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {activeReport.synthesisMarkdown}
              </ReactMarkdown>
            </div>
          </div>

          {/* Right: Source Citations & History */}
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Verified Open Citations ({activeReport.findings.length})
              </h2>
              <div className="mt-3 space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {activeReport.findings.length === 0 ? (
                  <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    No external citations returned for this query.
                  </p>
                ) : (
                  activeReport.findings.map((f, idx) => (
                    <div
                      key={`${f.uri}-${idx}`}
                      className="border-b border-[#ECE9E0] pb-2.5 last:border-b-0 dark:border-[#232730]"
                    >
                      <div className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">
                        [{idx + 1}] {f.provider}
                      </div>
                      {isSafeExternalUrl(f.uri) ? (
                        <a
                          href={f.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                        >
                          <span>{f.title}</span>
                          <ExternalLink className="h-3 w-3 shrink-0" />
                        </a>
                      ) : (
                        <div className="mt-0.5 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                          {f.title}
                        </div>
                      )}
                      <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-[#5F5D57] dark:text-[#98A0B0]">
                        {f.snippet}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {reports.length > 1 && (
              <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
                <h3 className="font-display text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Session Research History
                </h3>
                <div className="mt-2 space-y-1">
                  {reports.map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => setActiveReport(rep)}
                      className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs ${
                        rep.id === activeReport.id
                          ? 'bg-[#EEF2FF] font-medium text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                          : 'text-[#5F5D57] hover:bg-[#FAF9F6] dark:text-[#98A0B0] dark:hover:bg-[#1B1F28]'
                      }`}
                    >
                      <span className="truncate">{rep.query}</span>
                      <span className="ml-2 font-mono text-[10px] shrink-0">
                        {rep.findings.length}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] px-6 py-12 text-center dark:border-[#232730] dark:bg-[#15181E]">
          <Globe className="h-7 w-7 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
          <h2 className="mt-3 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Ready for Multi-Angle Open Research
          </h2>
          <p className="mt-1 max-w-md text-xs text-[#6B6962] dark:text-[#8E96A8]">
            Enter a topic or pick a preset above to run parallel queries across SearXNG, Wikipedia, and arXiv and generate a downloadable research brief.
          </p>
        </div>
      )}
    </div>
  );
}
