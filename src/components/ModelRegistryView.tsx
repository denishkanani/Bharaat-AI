import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import type { EngineHealthItem, LocalModelEntry, ModelFamily } from '../types/bharat';
import { deleteOllamaModel, pullOllamaModel } from '../services/api';
import { formatBytes } from '../utils/aiLogic';
import { generateSelfHostedComposeYaml } from '../utils/mlOpsLogic';
import { OPEN_WEIGHT_ECOSYSTEM_CATALOG } from '../utils/modelOrchestrator';

interface ModelRegistryViewProps {
  engines: EngineHealthItem[];
  models: LocalModelEntry[];
  activeModelName: string;
  onSelectActiveModel: (name: string) => void;
  onRefreshEngines: () => Promise<void>;
  refreshing: boolean;
  onOpenEvaluationEngine?: () => void;
}

const FAMILY_FILTERS: Array<'All' | ModelFamily> = [
  'All',
  'Qwen',
  'Llama',
  'Mistral',
  'Gemma',
  'DeepSeek',
];

export function ModelRegistryView({
  engines,
  models,
  activeModelName,
  onSelectActiveModel,
  onRefreshEngines,
  refreshing,
  onOpenEvaluationEngine,
}: ModelRegistryViewProps) {
  const [pullName, setPullName] = useState('qwen2.5-coder:7b');
  const [pulling, setPulling] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedCompose, setCopiedCompose] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<'All' | ModelFamily>('All');

  const composeYaml = generateSelfHostedComposeYaml();

  const filteredCatalog = useMemo(() => {
    if (familyFilter === 'All') return OPEN_WEIGHT_ECOSYSTEM_CATALOG;
    return OPEN_WEIGHT_ECOSYSTEM_CATALOG.filter((item) => item.family === familyFilter);
  }, [familyFilter]);

  const handlePullModel = async (targetName: string) => {
    const trimmed = targetName.trim();
    if (!trimmed) return;
    setNotice(null);
    setPulling(true);
    try {
      await pullOllamaModel(trimmed);
      setNotice(
        `Successfully pulled "${trimmed}" into local Ollama. Automatic 5-question Intelligence Evaluation has been triggered.`
      );
      await onRefreshEngines();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to pull model.');
    } finally {
      setPulling(false);
    }
  };

  const handlePullFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handlePullModel(pullName);
  };

  const handleDeleteModel = async (name: string) => {
    setNotice(null);
    try {
      await deleteOllamaModel(name);
      setNotice(`Removed "${name}" from local Ollama.`);
      await onRefreshEngines();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to remove model.');
    }
  };

  const handleCopyCompose = async () => {
    try {
      await navigator.clipboard.writeText(composeYaml);
      setCopiedCompose(true);
      setTimeout(() => setCopiedCompose(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDownloadCompose = () => {
    const blob = new Blob([composeYaml], { type: 'text/yaml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'docker-compose.yml';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Model Ecosystem &amp; Self-Hosted Registry
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Orchestrate Qwen, Llama, Mistral, Gemma, and DeepSeek open-weight models alongside local FFmpeg, ComfyUI, Whisper, and Kokoro engines.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          {onOpenEvaluationEngine && (
            <button
              type="button"
              onClick={onOpenEvaluationEngine}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#2D4FE0] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#7B97FF] whitespace-nowrap"
            >
              <span>Evaluation Engine</span>
            </button>
          )}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => onRefreshEngines()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3.5 py-2 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Probe Local Engines</span>
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-4 py-3 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#F4F5F7]">
          {notice}
        </div>
      )}

      {/* Open-Weight Ecosystem Catalog (Qwen, Llama, Mistral, Gemma, DeepSeek) */}
      <section aria-label="Open-weight model catalog" className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Supported Open-Weight Families &amp; Task Routing Catalog
          </h2>
          <div role="tablist" aria-label="Filter models by family" className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]">
            {FAMILY_FILTERS.map((fam) => (
              <button
                key={fam}
                type="button"
                role="tab"
                aria-selected={familyFilter === fam}
                onClick={() => setFamilyFilter(fam)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  familyFilter === fam
                    ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                    : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0]'
                }`}
              >
                {fam}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-[#ECE9E0] bg-[#F7F5EE] text-[11px] font-medium text-[#5F5D57] dark:border-[#232730] dark:bg-[#1A1E28] dark:text-[#98A0B0]">
              <tr>
                <th className="px-4 py-2.5">Family &amp; Tag</th>
                <th className="px-4 py-2.5">Params / VRAM</th>
                <th className="px-4 py-2.5">Routed Domains</th>
                <th className="px-4 py-2.5">Capabilities</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
              {filteredCatalog.map((item) => {
                const isInstalled = models.some((m) => m.name === item.tag);
                return (
                  <tr key={item.id}>
                    <td className="px-4 py-3 align-top">
                      <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {item.family}
                      </div>
                      <div className="font-mono text-[11px] text-[#2D4FE0] dark:text-[#7B97FF]">
                        {item.tag}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top font-mono tabular-nums text-[#5F5D57] dark:text-[#98A0B0] whitespace-nowrap">
                      {item.parameters} · ~{item.vramGb} GB
                    </td>
                    <td className="px-4 py-3 align-top text-[#5F5D57] dark:text-[#98A0B0] whitespace-nowrap">
                      {item.domains.join(', ')}
                    </td>
                    <td className="px-4 py-3 align-top text-[#4B4A46] dark:text-[#B1B7C4]">
                      {item.summary}
                    </td>
                    <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                      {isInstalled ? (
                        <button
                          type="button"
                          onClick={() => onSelectActiveModel(item.tag)}
                          className="rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300"
                        >
                          Use Installed
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={pulling}
                          onClick={() => {
                            setPullName(item.tag);
                            void handlePullModel(item.tag);
                          }}
                          className="rounded-md border border-[#DDD9CE] px-2.5 py-1 text-[11px] font-medium text-[#141413] hover:border-[#2D4FE0] hover:text-[#2D4FE0] disabled:opacity-50 dark:border-[#272D3A] dark:text-[#F4F5F7]"
                        >
                          Pull
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Local Engine Health Table */}
      <section aria-label="Self-hosted engine status" className="space-y-3">
        <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
          Local Engine Health
        </h2>
        <div className="divide-y divide-[#ECE9E0] rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:divide-[#20242E] dark:border-[#232730] dark:bg-[#15181E]">
          {engines.map((engine) => (
            <div
              key={engine.id}
              className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {engine.name}
                </div>
                <div className="mt-0.5 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                  {engine.capability} · <span className="font-mono text-[11px]">{engine.endpoint}</span>
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <div
                  className={`text-xs font-medium ${
                    engine.online
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-[#7A7871] dark:text-[#8E96A8]'
                  }`}
                >
                  {engine.online ? 'Online' : 'Offline'}
                </div>
                <div className="mt-0.5 text-[11px] text-[#7A7871] dark:text-[#7D8595]">
                  {engine.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Installed Local Models + Pull via Ollama */}
      <section aria-label="Installed local models" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Installed Open-Weight Models ({models.length})
          </h2>

          <form onSubmit={handlePullFormSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={pullName}
              onChange={(e) => setPullName(e.target.value)}
              placeholder="e.g. mistral-nemo:12b"
              aria-label="Ollama model tag to pull"
              className="w-52 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
            />
            <button
              type="submit"
              disabled={pulling}
              className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              {pulling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              <span>Pull via Ollama</span>
            </button>
          </form>
        </div>

        {models.length === 0 ? (
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-8 text-center dark:border-[#232730] dark:bg-[#15181E]">
            <Server className="mx-auto h-7 w-7 text-[#84817A]" />
            <p className="mt-2 text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
              No local Ollama or vLLM weights detected on this host
            </p>
            <p className="mx-auto mt-1 max-w-lg text-xs leading-relaxed text-[#6B6962] dark:text-[#8E96A8]">
              Start Ollama locally or launch the Docker Compose stack below, then click <strong>Probe Local Engines</strong>. Bharat AI never secretly substitutes paid external APIs.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#ECE9E0] rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:divide-[#20242E] dark:border-[#232730] dark:bg-[#15181E]">
            {models.map((m) => {
              const isSelected = activeModelName === m.name;
              return (
                <div
                  key={`${m.provider}-${m.name}`}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {m.name}
                      </span>
                      <span className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
                        · {m.provider}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-[#7A7871] dark:text-[#7D8595] tabular-nums">
                      {m.parameterSize && <span>{m.parameterSize}</span>}
                      {m.quantization && <span>· {m.quantization}</span>}
                      {m.sizeBytes ? <span>· {formatBytes(m.sizeBytes)}</span> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectActiveModel(m.name)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        isSelected
                          ? 'bg-[#2D4FE0] text-white dark:bg-[#5B7CFA] dark:text-[#0B0D12]'
                          : 'border border-[#DDD9CE] text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:text-[#F4F5F7]'
                      }`}
                    >
                      {isSelected ? 'Active Model' : 'Set Active'}
                    </button>
                    {m.provider === 'ollama' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteModel(m.name)}
                        aria-label={`Remove model ${m.name}`}
                        className="rounded-lg p-1.5 text-[#7A7871] hover:bg-red-500/10 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Self-Hosted Docker Compose Stack */}
      <section aria-label="Self-hosted Docker Compose stack" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Self-Hosted Open-Weight Stack (docker-compose.yml)
            </h2>
            <p className="text-xs text-[#6B6962] dark:text-[#8E96A8]">
              Run Ollama, ComfyUI, Faster-Whisper, Kokoro-TTS, and SearXNG locally on your GPU workstation or server.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyCompose}
              className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#D5DAE5]"
            >
              {copiedCompose ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedCompose ? 'Copied' : 'Copy YAML'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadCompose}
              className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#D5DAE5]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download docker-compose.yml</span>
            </button>
          </div>
        </div>

        <pre className="max-h-72 overflow-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 font-mono text-xs leading-relaxed text-[#1B1B18] dark:border-[#232730] dark:bg-[#15181E] dark:text-[#E5E8EE]">
          {composeYaml}
        </pre>
      </section>
    </div>
  );
}
