import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileText,
  Lock,
  Minus,
  ShieldCheck,
} from 'lucide-react';
import type {
  RagPipelineRunResult,
  RagPipelineStageMetric,
} from '../types/bharat';

interface RagStageStepperProps {
  stages: RagPipelineStageMetric[];
  title?: string;
}

export function RagStageStepper({ stages, title }: RagStageStepperProps) {
  if (stages.length === 0) return null;

  return (
    <div className="space-y-2 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
      {title && (
        <div className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
          {title}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stages.map((st, idx) => (
          <div
            key={`${st.stage}-${idx}`}
            title={st.detail}
            className="rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-2.5 dark:border-[#232730] dark:bg-[#0D0F12]"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono text-[11px] font-semibold text-[#141413] dark:text-[#F4F5F7]">
                {idx + 1}. {st.stage}
              </span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  st.status === 'completed'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : st.status === 'degraded'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[#6B6962] dark:text-[#8E96A8]'
                }`}
              >
                {st.status === 'skipped' ? 'skip' : `${st.durationMs}ms`}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-[10px] leading-snug text-[#5F5D57] dark:text-[#98A0B0]">
              {st.detail}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

interface RagRunResultsPanelProps {
  result: RagPipelineRunResult;
  onSendToChat?: (query: string) => void;
}

export function RagRunResultsPanel({ result, onSendToChat }: RagRunResultsPanelProps) {
  const includedHits = result.hits.filter((h) => h.includedInContext);
  const ctxPercent = Math.min(
    100,
    Math.round((result.contextTokensUsed / Math.max(1, result.maxContextTokens)) * 100)
  );

  return (
    <div className="space-y-5">
      {/* 10-Stage Pipeline Stepper */}
      <RagStageStepper
        stages={result.stages}
        title={`10-Stage RAG Execution Trace (${result.totalLatencyMs}ms total · ${result.searchMode.toUpperCase()})`}
      />

      {/* KPI Strip: Access Control, Context Budget, Grounding Score */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FFFFFF] p-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Grounding Verification</div>
          <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {result.verification.overallScore}%
          </div>
          <div className="text-[10px] text-[#5F5D57] dark:text-[#98A0B0]">
            {result.verification.supportedClaims} supported · {result.verification.unsupportedClaims} flagged
          </div>
        </div>

        <div className="bg-[#FFFFFF] p-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Context Window Budget</div>
          <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {result.contextTokensUsed} / {result.maxContextTokens} tok
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-[#EFECE5] dark:bg-[#232730]">
            <div
              className="h-full bg-[#2D4FE0] dark:bg-[#5B7CFA]"
              style={{ width: `${ctxPercent}%` }}
            />
          </div>
        </div>

        <div className="bg-[#FFFFFF] p-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Permissions &amp; Filters</div>
          <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {result.permittedChunksCount} / {result.totalCandidateChunks}
          </div>
          <div className="text-[10px] text-[#5F5D57] dark:text-[#98A0B0]">
            {result.blockedByPermissionCount} permission-blocked · {result.filteredOutByMetadataCount} meta-filtered
          </div>
        </div>

        <div className="bg-[#FFFFFF] p-3.5 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Embedder &amp; Reranker</div>
          <div className="mt-0.5 truncate font-mono text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
            {result.embeddingModel}
          </div>
          <div className="truncate font-mono text-[10px] text-[#5F5D57] dark:text-[#98A0B0]">
            {result.rerankerEnabled ? result.rerankerModel : 'Reranker off'} · {result.vectorBackend}
          </div>
        </div>
      </div>

      {/* Generated Grounded Answer + Stage 10 Verification Audit */}
      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-3 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Stage 9: Grounded Answer &amp; Citations
              </h3>
              <p className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                {result.generationMode === 'local_llm'
                  ? `Synthesized by self-hosted ${result.generationModel}`
                  : 'Local Extractive Grounded Synthesis (connect local Ollama/vLLM for generative prose)'}
              </p>
            </div>
            {onSendToChat && includedHits.length > 0 && (
              <button
                type="button"
                onClick={() => onSendToChat(result.query)}
                className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#2D4FE0] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#7B97FF]"
              >
                Open in Chat with Vault →
              </button>
            )}
          </div>

          <div className="whitespace-pre-wrap rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-4 text-xs leading-relaxed text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
            {result.answer}
          </div>

          {includedHits.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                Source Citations ({includedHits.length})
              </div>
              <div className="flex flex-wrap gap-1.5">
                {includedHits.map((h) => (
                  <span
                    key={`${h.chunkId}-cite`}
                    className="inline-flex items-center gap-1 rounded border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-0.5 font-mono text-[10px] text-[#3A3936] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#D5DAE5]"
                  >
                    <span className="font-semibold text-[#2D4FE0] dark:text-[#7B97FF]">
                      [{h.citationNumber}]
                    </span>
                    <span className="max-w-[200px] truncate">{h.docTitle}</span>
                    <span className="uppercase text-[#6B6962] dark:text-[#8E96A8]">
                      ({h.fileFormat})
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Stage 10: Citation & Claim Verification */}
        <div className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-2 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Stage 10: Claim Verification
              </h3>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
              {result.verification.overallScore}%
            </span>
          </div>

          <p className="text-[11px] text-[#5F5D57] dark:text-[#98A0B0]">
            {result.verification.summary}
          </p>

          <div className="max-h-[260px] space-y-2 overflow-auto pr-1">
            {result.verification.claims.map((c, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-2.5 text-xs dark:border-[#232730] dark:bg-[#0D0F12]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase ${
                      c.status === 'supported'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : c.status === 'partial'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {c.status === 'supported' ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    <span>{c.status}</span>
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                    {Math.round(c.overlapScore * 100)}% overlap
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-[11px] text-[#141413] dark:text-[#E5E8EE]">
                  {c.claim}
                </p>
                <p className="mt-1 text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                  {c.reason}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Stage 7 & 8: Retrieved & Reranked Passages Table */}
      <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E3DA] px-4 py-3 dark:border-[#232730]">
          <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Retrieved &amp; Reranked Passages ({result.hits.length})
          </h3>
          <span className="font-mono text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
            Vector Cosine · BM25 Lexical · Hybrid RRF · Cross-Encoder Rerank
          </span>
        </div>

        {result.hits.length === 0 ? (
          <div className="p-6 text-center text-xs text-[#6B6962] dark:text-[#8E96A8]">
            No permitted chunks matched this query and metadata filter combination.
          </div>
        ) : (
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[10px] uppercase tracking-wider text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
              <tr>
                <th className="px-3 py-2 font-medium">Cite</th>
                <th className="px-3 py-2 font-medium">Source &amp; Passage</th>
                <th className="px-3 py-2 font-medium">Vector</th>
                <th className="px-3 py-2 font-medium">BM25</th>
                <th className="px-3 py-2 font-medium">Hybrid</th>
                <th className="px-3 py-2 font-medium">Rerank</th>
                <th className="px-3 py-2 font-medium">Delta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
              {result.hits.map((hit) => (
                <tr
                  key={`${hit.chunkId}-${hit.postRerankRank}`}
                  className={hit.includedInContext ? '' : 'opacity-60'}
                >
                  <td className="px-3 py-2.5 align-top font-mono font-semibold text-[#2D4FE0] dark:text-[#7B97FF]">
                    {hit.includedInContext ? `[${hit.citationNumber}]` : 'trim'}
                  </td>
                  <td className="max-w-md px-3 py-2.5 align-top">
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-[#141413] dark:text-[#F4F5F7]">
                      <FileText className="h-3.5 w-3.5 text-[#6B6962]" />
                      <span>{hit.docTitle}</span>
                      <span className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-1 py-0.5 font-mono text-[10px] uppercase text-[#5F5D57] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#98A0B0]">
                        {hit.fileFormat}
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded border border-[#E6E3DA] bg-[#FAF9F6] px-1 py-0.5 font-mono text-[10px] text-[#5F5D57] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#98A0B0]">
                        <Lock className="h-2.5 w-2.5" />
                        {hit.visibility}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                      {hit.pageOrSection} · {hit.category} / {hit.department} · {hit.tokenCount} tok
                    </div>
                    <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-[#4B4A46] dark:text-[#B1B7C4]">
                      {hit.content}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[11px] tabular-nums">
                    {hit.vectorScore.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[11px] tabular-nums">
                    {hit.bm25Score.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[11px] font-medium tabular-nums">
                    {hit.hybridScore.toFixed(3)}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[11px] font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
                    {hit.rerankScore !== null ? hit.rerankScore.toFixed(3) : '—'}
                  </td>
                  <td className="px-3 py-2.5 align-top font-mono text-[11px] tabular-nums">
                    {hit.rankDelta > 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400">
                        <ArrowUp className="h-3 w-3" />+{hit.rankDelta}
                      </span>
                    ) : hit.rankDelta < 0 ? (
                      <span className="inline-flex items-center gap-0.5 text-amber-700 dark:text-amber-400">
                        <ArrowDown className="h-3 w-3" />
                        {hit.rankDelta}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 text-[#6B6962]">
                        <Minus className="h-3 w-3" />0
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
