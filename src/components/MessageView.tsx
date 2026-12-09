import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  PanelRightOpen,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
} from 'lucide-react';
import { MODEL_TIERS, type ArtifactItem, type ChatMessage, type ChatVisualAsset } from '../types/bharat';
import { formatBytes, isSafeExternalUrl } from '../utils/aiLogic';
import { BharatLogo } from './BharatLogo';

interface MessageViewProps {
  message: ChatMessage;
  onOpenArtifact: (artifact: ArtifactItem) => void;
  onRegenerate?: () => void;
  onSpeakMessage: (messageId: string, content: string) => void;
  speakingMessageId: string | null;
  ttsLoadingId: string | null;
  isLastAssistant: boolean;
}

const TOOL_LABELS: Record<string, string> = {
  model_router: 'Model Orchestrator',
  math_solver: 'Local Math Solver',
  logic_verifier: 'Logical Verifier',
  web_research: 'Open Web & arXiv Research',
  knowledge_vault: 'Knowledge Vault RAG',
  model_inference: 'Local Model Inference',
  python_sandbox: 'Isolated Code & Python Sandbox',
  image_retrieval: 'Verified Wikimedia Image Retrieval',
  chart_builder: 'Verified Data Chart Engine',
  visual_analysis: 'Visual Understanding',
  audio_processor: 'Audio Processing',
};

function formatChartTick(val: number, unit?: string): string {
  const num = Number.isInteger(val) ? val.toLocaleString('en-US') : val.toFixed(1);
  if (!unit) return num;
  return unit === '%' ? `${num}%` : `${unit}${num}`;
}

function VisualAssetCard({ asset }: { asset: ChatVisualAsset }) {
  if (asset.kind === 'image' && asset.imageUrl && isSafeExternalUrl(asset.imageUrl)) {
    return (
      <figure className="my-2 overflow-hidden rounded-xl border border-[#E2DFD6] bg-[#FFFFFF] dark:border-[#242936] dark:bg-[#14171F]">
        <div className="flex items-center justify-between gap-2 border-b border-[#EAE7DF] bg-[#F7F5EE] px-3.5 py-2 text-xs dark:border-[#242936] dark:bg-[#191D27]">
          <div className="flex min-w-0 items-center gap-2 font-medium text-[#141413] dark:text-[#F4F5F7]">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
            <span className="truncate">{asset.title}</span>
          </div>
          {asset.sourceUrl && isSafeExternalUrl(asset.sourceUrl) && (
            <a
              href={asset.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
            >
              <span>View source</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        <div className="flex justify-center bg-[#FAF9F5] p-3 dark:bg-[#10131A]">
          <img
            src={asset.imageUrl}
            alt={asset.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="max-h-72 w-auto rounded-lg object-contain"
          />
        </div>
        <figcaption className="space-y-1 border-t border-[#EAE7DF] px-3.5 py-2.5 text-xs leading-relaxed text-[#5F5D57] dark:border-[#242936] dark:text-[#98A0B0]">
          <p>{asset.explanation}</p>
          {asset.sourceLabel && (
            <p className="text-[11px] text-[#7A7871] dark:text-[#7D8595]">
              Source: {asset.sourceLabel}
            </p>
          )}
        </figcaption>
      </figure>
    );
  }

  if (asset.kind === 'chart' && asset.data && asset.data.length >= 2) {
    const data = asset.data;
    const width = 560;
    const height = 240;
    const padLeft = 56;
    const padRight = 24;
    const padTop = 28;
    const padBottom = 42;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const rawMax = Math.max(...data.map((d) => d.value));
    const rawMin = Math.min(0, ...data.map((d) => d.value));
    const span = Math.max(1e-6, rawMax - rawMin);
    const yMax = rawMax + span * 0.12;
    const yMin = rawMin < 0 ? rawMin - span * 0.1 : 0;
    const ySpan = Math.max(1e-6, yMax - yMin);

    const toY = (v: number) => padTop + plotH - ((v - yMin) / ySpan) * plotH;
    const zeroY = toY(0);
    const yTicks = [yMin, yMin + ySpan * 0.5, yMax];
    const isLine = asset.chartType === 'line';

    const points = data.map((d, idx) => {
      const cx =
        data.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx + 0.5) * (plotW / data.length);
      const cy = toY(d.value);
      return { ...d, cx, cy };
    });

    const barWidth = Math.max(14, Math.min(54, (plotW / data.length) * 0.58));

    return (
      <figure
        data-testid="verified-data-chart"
        className="my-2 overflow-hidden rounded-xl border border-[#E2DFD6] bg-[#FFFFFF] dark:border-[#242936] dark:bg-[#14171F]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE7DF] bg-[#F7F5EE] px-3.5 py-2 text-xs dark:border-[#242936] dark:bg-[#191D27]">
          <div className="flex min-w-0 items-center gap-2 font-medium text-[#141413] dark:text-[#F4F5F7]">
            <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
            <span className="truncate">{asset.title}</span>
          </div>
          <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">
            {asset.sourceLabel || 'Verified Data'}
          </span>
        </div>

        <div className="px-3 py-3">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`${asset.title} ${isLine ? 'line' : 'bar'} chart`}
            className="h-auto w-full max-w-[600px]"
          >
            {/* Horizontal reference grid lines */}
            {yTicks.map((tick, idx) => {
              const y = toY(tick);
              return (
                <g key={idx}>
                  <line
                    x1={padLeft}
                    x2={width - padRight}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-[#E6E3DA] dark:text-[#252B38]"
                    strokeDasharray={idx === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={padLeft - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-[#7A7871] dark:fill-[#8E96A8] text-[10px] font-mono"
                  >
                    {formatChartTick(tick, asset.unit)}
                  </text>
                </g>
              );
            })}

            {/* Data series: Line or Bar */}
            {isLine ? (
              <>
                <polyline
                  fill="none"
                  stroke="#2D4FE0"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={points.map((p) => `${p.cx},${p.cy}`).join(' ')}
                />
                {points.map((p, idx) => (
                  <g key={idx}>
                    <circle cx={p.cx} cy={p.cy} r="4.5" fill="#2D4FE0" />
                    <text
                      x={p.cx}
                      y={p.cy - 9}
                      textAnchor="middle"
                      className="fill-[#141413] dark:fill-[#F4F5F7] text-[10px] font-mono font-medium"
                    >
                      {formatChartTick(p.value, asset.unit)}
                    </text>
                  </g>
                ))}
              </>
            ) : (
              points.map((p, idx) => {
                const barTop = Math.min(p.cy, zeroY);
                const barH = Math.max(2, Math.abs(zeroY - p.cy));
                return (
                  <g key={idx}>
                    <rect
                      x={p.cx - barWidth / 2}
                      y={barTop}
                      width={barWidth}
                      height={barH}
                      rx="4"
                      fill="#2D4FE0"
                      className="opacity-90"
                    />
                    <text
                      x={p.cx}
                      y={barTop - 6}
                      textAnchor="middle"
                      className="fill-[#141413] dark:fill-[#F4F5F7] text-[10px] font-mono font-medium"
                    >
                      {formatChartTick(p.value, asset.unit)}
                    </text>
                  </g>
                );
              })
            )}

            {/* Category X labels */}
            {points.map((p, idx) => (
              <text
                key={`lbl-${idx}`}
                x={p.cx}
                y={height - 14}
                textAnchor="middle"
                className="fill-[#5F5D57] dark:fill-[#98A0B0] text-[10.5px]"
              >
                {p.label.length > 10 ? `${p.label.slice(0, 9)}…` : p.label}
              </text>
            ))}
          </svg>
        </div>

        <figcaption className="border-t border-[#EAE7DF] px-3.5 py-2.5 text-xs leading-relaxed text-[#5F5D57] dark:border-[#242936] dark:text-[#98A0B0]">
          {asset.explanation}
        </figcaption>
      </figure>
    );
  }

  return null;
}

function CodeBlockRenderer({
  className,
  children,
  artifacts,
  onOpenArtifact,
}: {
  className?: string;
  children: React.ReactNode;
  artifacts?: ArtifactItem[];
  onOpenArtifact: (artifact: ArtifactItem) => void;
}) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children).replace(/\n$/, '');
  const langMatch = /language-([a-zA-Z0-9_-]+)/.exec(className || '');
  const language = langMatch?.[1] || 'text';
  const isBlock = Boolean(langMatch) || rawCode.includes('\n');

  const matchedArtifact = artifacts?.find((a) => a.content.trim() === rawCode.trim());
  const isVisualArtifact =
    matchedArtifact?.kind === 'svg' || matchedArtifact?.kind === 'html';
  const [expanded, setExpanded] = useState(!isVisualArtifact);

  if (!isBlock) {
    return (
      <code className="rounded bg-[#EFECE5] px-1.5 py-0.5 font-mono text-[0.84em] text-[#1B1B18] dark:bg-[#1E232E] dark:text-[#E5E8EE]">
        {children}
      </code>
    );
  }

  const lineCount = rawCode.split('\n').length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard restricted
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-[#E4E1D8] bg-[#FFFFFF] dark:border-[#242936] dark:bg-[#14171F]">
      <div className="flex items-center justify-between gap-2 border-b border-[#EAE7DF] bg-[#F6F4EE] px-3 py-2 text-xs dark:border-[#242936] dark:bg-[#1A1E28]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="font-mono text-[11px] font-medium text-[#5F5D57] dark:text-[#98A0B0] shrink-0">
            {language}
          </span>
          {matchedArtifact && (
            <>
              <span aria-hidden="true" className="text-[#A8A49B]">·</span>
              <span className="truncate text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                {matchedArtifact.title}
              </span>
            </>
          )}
          <span aria-hidden="true" className="text-[#A8A49B]">·</span>
          <span className="font-mono text-[11px] tabular-nums text-[#7A7871] dark:text-[#7D8595] shrink-0">
            {lineCount} lines
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isVisualArtifact && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="rounded px-2 py-0.5 text-[11px] font-medium text-[#5F5D57] hover:bg-black/5 hover:text-[#141413] dark:text-[#98A0B0] dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
            >
              {expanded ? 'Hide source' : 'Show source'}
            </button>
          )}
          {matchedArtifact && (
            <button
              type="button"
              onClick={() => onOpenArtifact(matchedArtifact)}
              className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#2D4FE0] hover:bg-[#2D4FE0]/10 dark:text-[#7B97FF] dark:hover:bg-[#5B7CFA]/15 whitespace-nowrap"
            >
              <PanelRightOpen className="h-3 w-3" />
              <span>Open in Canvas</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#5F5D57] hover:bg-black/5 hover:text-[#141413] dark:text-[#98A0B0] dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
          >
            {copied ? (
              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {expanded && (
        <pre className="max-h-96 overflow-auto p-3.5 text-xs leading-relaxed text-[#1B1B18] dark:text-[#E5E8EE]">
          <code className="font-mono">{renderHighlightedCode(rawCode, language)}</code>
        </pre>
      )}
    </div>
  );
}

const CODE_TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:def|class|return|import|from|as|if|elif|else|for|while|in|try|except|finally|with|async|await|yield|lambda|None|True|False|function|const|let|var|export|interface|type|extends|implements|new|switch|case|break|continue|throw|catch|SELECT|FROM|WHERE|GROUP BY|ORDER BY|JOIN|LEFT|INNER|INSERT|INTO|VALUES|CREATE|TABLE|UPDATE|DELETE|ROUND|AVG|COUNT|SUM|AS|AND|OR|NOT|NULL|PRIMARY|KEY|INTEGER|TEXT|REAL|public|private|static|void|int|float|double|bool|string|number|boolean|struct)\b|\b\d+(?:\.\d+)?\b)/g;

function renderHighlightedCode(code: string, language: string): React.ReactNode {
  if (language === 'text' || code.length > 18000) return code;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  CODE_TOKEN_RE.lastIndex = 0;

  while ((match = CODE_TOKEN_RE.exec(code)) !== null) {
    if (match.index > lastIndex) {
      parts.push(code.slice(lastIndex, match.index));
    }
    const token = match[0];
    let cls = 'text-[#2D4FE0] dark:text-[#86A4FF] font-medium'; // keywords
    if (token.startsWith('//') || token.startsWith('#') || token.startsWith('--')) {
      cls = 'text-[#7A7871] dark:text-[#7D8595] italic';
    } else if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      cls = 'text-emerald-700 dark:text-emerald-400';
    } else if (/^\d/.test(token)) {
      cls = 'text-amber-700 dark:text-amber-400';
    }
    parts.push(
      <span key={match.index} className={cls}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < code.length) {
    parts.push(code.slice(lastIndex));
  }
  return parts;
}

export function MessageView({
  message,
  onOpenArtifact,
  onRegenerate,
  onSpeakMessage,
  speakingMessageId,
  ttsLoadingId,
  isLastAssistant,
}: MessageViewProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const isUser = message.role === 'user';
  const tier = MODEL_TIERS.find((t) => t.id === message.modelTierId);
  const modelLabel = message.modelName || tier?.name;
  const isSpeaking = speakingMessageId === message.id;
  const isTtsLoading = ttsLoadingId === message.id;

  const hasDetails = Boolean(
    (message.agentSteps && message.agentSteps.length > 0) || message.reasoningSummary
  );

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1800);
    } catch {
      // Clipboard restricted
    }
  };

  if (isUser) {
    return (
      <article aria-label="Your message" className="flex justify-end">
        <div className="max-w-[85%] sm:max-w-[74%] space-y-2">
          {message.attachments && message.attachments.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              {message.attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-xl border border-[#E2DFD6] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#262B36] dark:bg-[#171B24]"
                >
                  {att.kind === 'image' && att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-lg object-cover"
                    />
                  ) : (
                    <FileText className="h-4 w-4 text-[#2D4FE0] dark:text-[#5B7CFA]" />
                  )}
                  <div className="min-w-0">
                    <div className="max-w-[180px] truncate font-medium text-[#141413] dark:text-[#F4F5F7]">
                      {att.name}
                    </div>
                    <div className="text-[11px] text-[#7A7871] dark:text-[#8E96A8] tabular-nums">
                      {formatBytes(att.size)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="rounded-3xl bg-[#ECE9E0] px-4.5 py-3 text-[15px] leading-relaxed text-[#141413] dark:bg-[#222733] dark:text-[#F4F5F7]">
            <p className="whitespace-pre-wrap">{message.content}</p>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article aria-label="Bharat AI response" className="flex items-start gap-3.5">
      <div className="mt-1 shrink-0">
        <BharatLogo className="h-6 w-6" />
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        {/* Error banner if API returned an error */}
        {message.error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Unable to complete response</p>
              <p className="mt-0.5 text-xs opacity-90">{message.error}</p>
            </div>
          </div>
        )}

        {/* Primary Markdown Output — clean and direct like ChatGPT */}
        {message.content ? (
          <div className="bharat-prose text-[15px] leading-7 text-[#1B1B18] dark:text-[#EAECEF]">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                code({ className, children }) {
                  return (
                    <CodeBlockRenderer
                      className={className}
                      artifacts={message.artifacts}
                      onOpenArtifact={onOpenArtifact}
                    >
                      {children}
                    </CodeBlockRenderer>
                  );
                },
                a({ href, children }) {
                  if (!href || !isSafeExternalUrl(href)) {
                    return <span>{children}</span>;
                  }
                  return (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#2D4FE0] underline decoration-[#2D4FE0]/40 underline-offset-2 hover:decoration-[#2D4FE0] dark:text-[#7B97FF]"
                    >
                      {children}
                    </a>
                  );
                },
              }}
            >
              {message.content}
            </ReactMarkdown>
          </div>
        ) : message.isStreaming ? (
          <div className="flex items-center gap-2 py-2 text-sm text-[#6B6962] dark:text-[#8E96A8]">
            <Loader2 className="h-4 w-4 animate-spin text-[#2D4FE0] dark:text-[#5B7CFA]" />
            <span>Thinking...</span>
          </div>
        ) : null}

        {/* Verified Visual Assets (Real Data Charts & Retrieved Reference Images) */}
        {message.visualAssets && message.visualAssets.length > 0 && (
          <div className="space-y-2.5 pt-1">
            {message.visualAssets.map((asset) => (
              <VisualAssetCard key={asset.id} asset={asset} />
            ))}
          </div>
        )}

        {/* Interactive Artifact Launch Cards */}
        {message.artifacts && message.artifacts.length > 0 && !message.isStreaming && (
          <div className="flex flex-wrap gap-2.5 pt-1">
            {message.artifacts.map((artifact) => (
              <button
                key={artifact.id}
                type="button"
                onClick={() => onOpenArtifact(artifact)}
                className="group flex items-center gap-3 rounded-xl border border-[#E2DFD6] bg-[#FFFFFF] px-3.5 py-2.5 text-left transition-colors hover:border-[#2D4FE0] dark:border-[#262B36] dark:bg-[#15181E] dark:hover:border-[#5B7CFA]"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EEF2FF] text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#7B97FF]">
                  <Code2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {artifact.title}
                  </div>
                  <div className="text-xs text-[#73716B] dark:text-[#8E96A8]">
                    {artifact.language.toUpperCase()} · Open in Canvas
                  </div>
                </div>
                <PanelRightOpen className="ml-2 h-4 w-4 shrink-0 text-[#84817A] transition-colors group-hover:text-[#2D4FE0] dark:group-hover:text-[#7B97FF]" />
              </button>
            ))}
          </div>
        )}

        {/* Grounded Web & arXiv Sources */}
        {message.groundingSources && message.groundingSources.length > 0 && (
          <div className="border-t border-[#EAE7DF] pt-2.5 dark:border-[#222630]">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#6B6962] dark:text-[#8E96A8]">
              <Globe className="h-3.5 w-3.5" />
              <span>Sources</span>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              {message.groundingSources
                .filter((src) => isSafeExternalUrl(src.uri))
                .map((src, idx) => {
                  const dateTag = src.publishedDate || src.lastUpdated;
                  return (
                    <a
                      key={`${src.uri}-${idx}`}
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                    >
                      <span className="max-w-[260px] truncate">{src.title}</span>
                      {(src.provider || dateTag) && (
                        <span className="text-[10px] text-[#7A7871] dark:text-[#7D8595]">
                          ({[src.provider, dateTag ? `Updated ${dateTag}` : null].filter(Boolean).join(' · ')})
                        </span>
                      )}
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  );
                })}
            </div>
          </div>
        )}

        {/* Knowledge Vault RAG Citations */}
        {message.ragCitations && message.ragCitations.length > 0 && (
          <div className="border-t border-[#EAE7DF] pt-2.5 dark:border-[#222630]">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[#6B6962] dark:text-[#8E96A8]">
              <BookOpen className="h-3.5 w-3.5 text-[#C85A17] dark:text-[#E07B39]" />
              <span>Knowledge Vault Citations</span>
            </div>
            <div className="space-y-1.5">
              {message.ragCitations.map((cite) => (
                <div
                  key={cite.chunkId}
                  className="rounded-lg border border-[#EAE7DF] bg-[#F7F5EF] px-3 py-2 text-xs dark:border-[#242936] dark:bg-[#14171F]"
                >
                  <div className="flex items-center justify-between gap-2 font-medium text-[#141413] dark:text-[#F4F5F7]">
                    <span className="truncate">{cite.docTitle}</span>
                    <span className="font-mono text-[11px] tabular-nums text-[#C85A17] dark:text-[#E07B39] shrink-0">
                      {Math.round(cite.score * 100)}% match
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[#5F5D57] dark:text-[#98A0B0]">
                    {cite.excerpt}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Clean Action Footer + Optional Collapsible Details Drawer */}
        {!message.isStreaming && message.content && (
          <div className="space-y-2 pt-0.5">
            <div className="flex flex-wrap items-center gap-1 text-xs text-[#6B6962] dark:text-[#8E96A8]">
              <button
                type="button"
                onClick={handleCopyMessage}
                aria-label="Copy response"
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-black/5 hover:text-[#141413] dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
              >
                {copiedMsg ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedMsg ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={() => onSpeakMessage(message.id, message.content)}
                disabled={isTtsLoading}
                aria-label={isSpeaking ? 'Stop reading response aloud' : 'Read response aloud'}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-black/5 hover:text-[#141413] disabled:opacity-60 dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
              >
                {isTtsLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : isSpeaking ? (
                  <Square className="h-3.5 w-3.5 text-[#C85A17] dark:text-[#E07B39]" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
                <span>{isTtsLoading ? 'Reading...' : isSpeaking ? 'Stop' : 'Listen'}</span>
              </button>

              {isLastAssistant && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  aria-label="Regenerate response"
                  className="flex items-center gap-1.5 rounded-lg px-2 py-1 hover:bg-black/5 hover:text-[#141413] dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Regenerate</span>
                </button>
              )}

              {hasDetails && (
                <button
                  type="button"
                  onClick={() => setDetailsOpen((prev) => !prev)}
                  aria-expanded={detailsOpen}
                  className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-[#7A7871] hover:bg-black/5 hover:text-[#141413] dark:text-[#8E96A8] dark:hover:bg-white/10 dark:hover:text-white whitespace-nowrap"
                >
                  {detailsOpen ? (
                    <ChevronDown className="h-3 w-3" />
                  ) : (
                    <ChevronRight className="h-3 w-3" />
                  )}
                  <span>{modelLabel ? `Details · ${modelLabel}` : 'Details'}</span>
                </button>
              )}
            </div>

            {detailsOpen && hasDetails && (
              <div className="space-y-2 rounded-xl border border-[#E6E3DA] bg-[#F7F5EE] p-3 text-xs dark:border-[#242936] dark:bg-[#14171F]">
                {message.reasoningSummary && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{message.reasoningSummary.strategy}</span>
                    </div>
                    {message.reasoningSummary.checks.length > 0 && (
                      <ul className="space-y-1 pl-5 text-[#5F5D57] dark:text-[#98A0B0] list-disc">
                        {message.reasoningSummary.checks.map((check, idx) => (
                          <li key={idx}>{check}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {message.agentSteps && message.agentSteps.length > 0 && (
                  <div className="space-y-1.5 border-t border-[#E6E3DA] pt-2 dark:border-[#242936]">
                    <div className="flex items-center gap-1.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                      <Cpu className="h-3.5 w-3.5 text-[#2D4FE0] dark:text-[#7B97FF]" />
                      <span>Execution Steps</span>
                    </div>
                    <div className="space-y-1">
                      {message.agentSteps.map((step) => (
                        <div
                          key={step.id}
                          className="flex flex-wrap items-baseline justify-between gap-2 text-[11px]"
                        >
                          <span className="font-medium text-[#4B4A46] dark:text-[#C4CAD6]">
                            {TOOL_LABELS[step.tool] ?? step.tool}:{' '}
                            <span className="font-normal text-[#6B6962] dark:text-[#8E96A8]">
                              {step.outputSummary}
                            </span>
                          </span>
                          <span className="font-mono tabular-nums text-[#7A7871] dark:text-[#7D8595]">
                            {step.durationMs} ms
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
