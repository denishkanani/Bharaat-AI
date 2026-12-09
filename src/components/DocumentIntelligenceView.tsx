import { useRef, useState } from 'react';
import {
  BookOpen,
  FileSearch,
  Loader2,
  MessageSquare,
  Upload,
} from 'lucide-react';
import type { DocumentIntelligenceResult } from '../types/bharat';
import { analyzeDocumentIntelligenceApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';

interface DocumentIntelligenceViewProps {
  onOpenKnowledgeBase: () => void;
  onDiscussInChat: (prompt: string) => void;
}

const SAMPLE_DOC_TEXT = `# Bharat AI Sovereign Infrastructure Specification

## 1. Inference Architecture
Bharat AI runs open-weight language, reasoning, coding, vision, and audio models on self-hosted Ollama, vLLM, ComfyUI, Faster-Whisper, and Kokoro-TTS nodes. Paid third-party inference APIs are disabled by policy.

## 2. Performance Targets
Target first-token latency (TTFT) is under 120 ms for 7B quantized models (Q4_K_M / AWQ-4bit) with KV caching enabled. Continuous batching scales throughput to 8-24 concurrent requests on 24 GB GPUs while maintaining sub-1% error rates.

## 3. Security & Governance
PostgreSQL rows enforce user ownership via Firebase Authentication tokens. File uploads validate filename patterns and confine all reads and writes inside dedicated sandbox directories.`;

function readAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      resolve(s.slice(s.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function DocumentIntelligenceView({
  onOpenKnowledgeBase,
  onDiscussInChat,
}: DocumentIntelligenceViewProps) {
  const { getIdToken } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [filename, setFilename] = useState('bharat-infrastructure-spec.md');
  const [rawText, setRawText] = useState(SAMPLE_DOC_TEXT);
  const [stagedBase64, setStagedBase64] = useState<string | null>(null);
  const [stagedMime, setStagedMime] = useState<string>('text/markdown');
  const [question, setQuestion] = useState('What are the target latency and security policies?');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DocumentIntelligenceResult | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setFilename(file.name);
    setStagedMime(file.type || 'application/octet-stream');

    const lower = file.name.toLowerCase();
    if (/\.(txt|md|csv|html|htm|json)$/.test(lower)) {
      const text = await file.text();
      setRawText(text.slice(0, 120000));
      setStagedBase64(null);
    } else {
      const b64 = await readAsBase64(file);
      setStagedBase64(b64);
      setRawText('');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const token = await getIdToken();
      const analyzed = await analyzeDocumentIntelligenceApi(
        {
          filename,
          mimeType: stagedMime,
          rawText: stagedBase64 ? undefined : rawText,
          base64Data: stagedBase64 ?? undefined,
          question: question.trim() || undefined,
        },
        token
      );
      setResult(analyzed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Document Intelligence
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Upload PDF, DOCX, TXT, CSV, XLSX, Markdown, or HTML documents to extract clean text, summarize key points, identify entities, profile tables, and answer direct questions.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenKnowledgeBase}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] whitespace-nowrap"
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>Open Knowledge Base (RAG)</span>
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Input Form */}
        <form
          onSubmit={handleAnalyze}
          className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="doc-filename" className="text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Document Source
            </label>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt,.csv,.xlsx,.md,.html,.htm"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Upload File</span>
            </button>
          </div>

          <input
            id="doc-filename"
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
          />

          {stagedBase64 ? (
            <div className="rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#CBD2E1]">
              Binary file staged: <strong className="font-mono">{filename}</strong> ({stagedMime}). Click Analyze Document to extract and summarize.
            </div>
          ) : (
            <div>
              <label htmlFor="doc-raw-text" className="sr-only">
                Document text
              </label>
              <textarea
                id="doc-raw-text"
                rows={8}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Paste document text, CSV rows, Markdown, or HTML..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              />
            </div>
          )}

          <div>
            <label htmlFor="doc-question" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Question over Document (Optional)
            </label>
            <input
              id="doc-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a specific question about this document..."
              className="mt-1.5 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (!rawText.trim() && !stagedBase64)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#2D4FE0] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
            <span>{loading ? 'Extracting & Analyzing...' : 'Analyze Document'}</span>
          </button>
        </form>

        {/* Analysis Output */}
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          {result ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECE9E0] pb-3 dark:border-[#232730]">
                <div>
                  <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    {result.filename}
                  </h2>
                  <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                    {result.format.toUpperCase()} · {result.wordCount} words · {result.chunkCount} chunks · ~{result.readingMinutes} min read
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onDiscussInChat(
                      `Analyze this extracted document (${result.filename}) further:\n\n${result.extractedPreview}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] whitespace-nowrap"
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>Discuss in Chat</span>
                </button>
              </div>

              {result.qaAnswer && (
                <div className="rounded-lg border border-[#D8E1FF] bg-[#F5F7FF] p-3.5 text-xs leading-relaxed text-[#141413] dark:border-[#293556] dark:bg-[#161C2E] dark:text-[#E5E8EE]">
                  <div className="font-semibold text-[#2D4FE0] dark:text-[#8AA3FF]">Direct Q&amp;A Match</div>
                  <p className="mt-1 whitespace-pre-wrap">{result.qaAnswer}</p>
                </div>
              )}

              <div>
                <h3 className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Executive Summary
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#3A3936] dark:text-[#CBD2E1]">
                  {result.summary}
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Key Extracted Statements
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-[#3A3936] dark:text-[#CBD2E1]">
                  {result.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>

              {result.entities.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Key Entities &amp; Terms
                  </h3>
                  <div className="mt-1 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                    {result.entities.join(' · ')}
                  </div>
                </div>
              )}

              {result.csvStats && (
                <div>
                  <h3 className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    Structured CSV Table Profile ({result.csvStats.rowCount} rows)
                  </h3>
                  <pre className="mt-1.5 overflow-x-auto rounded-lg bg-[#FAF9F6] p-3 font-mono text-[11px] text-[#141413] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
                    {result.csvStats.markdownTable}
                  </pre>
                </div>
              )}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center py-12 text-center">
              <FileSearch className="h-7 w-7 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
              <h2 className="mt-3 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Document Output Appears Here
              </h2>
              <p className="mt-1 max-w-sm text-xs text-[#6B6962] dark:text-[#8E96A8]">
                Click Analyze Document on the sample spec or upload your own PDF, DOCX, CSV, XLSX, Markdown, or HTML file.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
