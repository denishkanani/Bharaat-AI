import { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  SendHorizontal,
  X,
} from 'lucide-react';
import type { ArtifactItem } from '../types/bharat';

interface ArtifactCanvasProps {
  artifact: ArtifactItem;
  onClose: () => void;
  onIterate?: (instruction: string) => void;
  isStreaming?: boolean;
}

function buildSandboxedSrcDoc(artifact: ArtifactItem): string {
  if (artifact.kind === 'svg') {
    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: #FAF9F6;
        font-family: system-ui, -apple-system, sans-serif;
      }
      svg {
        max-width: 100%;
        height: auto;
        border-radius: 10px;
        box-shadow: 0 2px 12px rgba(0,0,0,0.06);
      }
    </style>
  </head>
  <body>${artifact.content}</body>
</html>`;
  }

  return artifact.content;
}

function getFileExtension(artifact: ArtifactItem): string {
  const map: Record<string, string> = {
    html: 'html',
    htm: 'html',
    svg: 'svg',
    markdown: 'md',
    md: 'md',
    json: 'json',
    typescript: 'ts',
    ts: 'ts',
    tsx: 'tsx',
    javascript: 'js',
    js: 'js',
    jsx: 'jsx',
    python: 'py',
    py: 'py',
    sql: 'sql',
    css: 'css',
    bash: 'sh',
    sh: 'sh',
  };
  return map[artifact.language.toLowerCase()] ?? 'txt';
}

export function ArtifactCanvas({
  artifact,
  onClose,
  onIterate,
  isStreaming = false,
}: ArtifactCanvasProps) {
  const canPreview =
    artifact.kind === 'html' || artifact.kind === 'svg' || artifact.kind === 'markdown';
  const [tab, setTab] = useState<'preview' | 'code'>(canPreview ? 'preview' : 'code');
  const [copied, setCopied] = useState(false);
  const [iterateInput, setIterateInput] = useState('');

  const lines = useMemo(() => artifact.content.split('\n'), [artifact.content]);
  const srcDoc = useMemo(() => buildSandboxedSrcDoc(artifact), [artifact]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleDownload = () => {
    const ext = getFileExtension(artifact);
    const safeName = artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'bharat-artifact';
    const blob = new Blob([artifact.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitIteration = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = iterateInput.trim();
    if (!trimmed || !onIterate || isStreaming) return;
    onIterate(`Refine the artifact "${artifact.title}": ${trimmed}`);
    setIterateInput('');
  };

  return (
    <section
      aria-label={`Artifact Canvas: ${artifact.title}`}
      className="flex h-full flex-col border-l border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#13161C]"
    >
      {/* Canvas Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[#E6E3DA] px-4 py-3 dark:border-[#232730]">
        <div className="min-w-0">
          <h2 className="truncate font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            {artifact.title}
          </h2>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#73716B] dark:text-[#8E96A8] tabular-nums">
            <span>{artifact.language.toUpperCase()}</span>
            <span aria-hidden="true">·</span>
            <span>{lines.length} lines</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canPreview && (
            <div
              role="tablist"
              aria-label="Canvas display mode"
              className="flex items-center rounded-lg bg-[#F3F1EC] p-0.5 dark:bg-[#1B1F28]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'preview'}
                onClick={() => setTab('preview')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'preview'
                    ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#615F59] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'code'}
                onClick={() => setTab('code')}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                  tab === 'code'
                    ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#615F59] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                <span>Code</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy artifact source"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[#E2DFD6] px-2.5 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] dark:border-[#262B36] dark:text-[#D5DAE5] dark:hover:bg-[#1D222D] whitespace-nowrap"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownload}
            aria-label={`Download ${artifact.title}`}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2DFD6] text-[#3A3936] hover:bg-[#F3F1EC] dark:border-[#262B36] dark:text-[#D5DAE5] dark:hover:bg-[#1D222D]"
          >
            <Download className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Artifact Canvas"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#615F59] hover:bg-[#F3F1EC] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:bg-[#1D222D] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Canvas Viewport */}
      <div className="flex-1 overflow-auto bg-[#FAF9F6] dark:bg-[#0D0F12]">
        {tab === 'preview' && (artifact.kind === 'html' || artifact.kind === 'svg') ? (
          <iframe
            title={`Live preview of ${artifact.title}`}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            srcDoc={srcDoc}
            className="h-full w-full border-0 bg-[#FAF9F6]"
          />
        ) : tab === 'preview' && artifact.kind === 'markdown' ? (
          <div className="mx-auto max-w-2xl p-6 bharat-prose text-[#141413] dark:text-[#EAECEF]">
            <ReactMarkdown remarkPlugins={[remarkGfm]}>{artifact.content}</ReactMarkdown>
          </div>
        ) : (
          <div className="p-4">
            <pre className="overflow-x-auto rounded-lg border border-[#E6E3DA] bg-[#FFFFFF] p-4 text-xs leading-relaxed text-[#1B1B18] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#E5E8EE]">
              <code className="font-mono">
                {lines.map((line, i) => (
                  <div key={i} className="table-row">
                    <span className="table-cell select-none pr-4 text-right text-[#9A978F] dark:text-[#5C6475] tabular-nums">
                      {i + 1}
                    </span>
                    <span className="table-cell whitespace-pre">{line}</span>
                  </div>
                ))}
              </code>
            </pre>
          </div>
        )}
      </div>

      {/* Quick Iterate Bar */}
      {onIterate && (
        <form
          onSubmit={handleSubmitIteration}
          className="border-t border-[#E6E3DA] bg-[#FFFFFF] p-3 dark:border-[#232730] dark:bg-[#13161C]"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={iterateInput}
              onChange={(e) => setIterateInput(e.target.value)}
              disabled={isStreaming}
              placeholder="Ask Bharat AI to refine this artifact..."
              aria-label="Refine artifact instruction"
              className="flex-1 rounded-lg border border-[#E2DFD6] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] placeholder:text-[#84817A] focus:border-[#2D4FE0] focus:outline-none disabled:opacity-60 dark:border-[#262B36] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:placeholder:text-[#6E7687] dark:focus:border-[#5B7CFA]"
            />
            <button
              type="submit"
              disabled={isStreaming || !iterateInput.trim()}
              aria-label="Send refinement request"
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3 text-xs font-medium text-white transition-colors hover:bg-[#2340BE] disabled:opacity-45 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              <SendHorizontal className="h-3.5 w-3.5" />
              <span>Refine</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
