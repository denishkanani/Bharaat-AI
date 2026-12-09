import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Cpu,
  Database,
  Download,
  Moon,
  RefreshCw,
  Route,
  Save,
  Server,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
} from 'lucide-react';
import type {
  BackendArchitectureSummary,
  EngineHealthItem,
  RuntimeEngineSettings,
  WorkspaceView,
} from '../types/bharat';
import {
  fetchBackendArchitectureApi,
  fetchEngineSettingsApi,
  updateEngineSettingsApi,
} from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import {
  DatabaseSchemaPanel,
  DeploymentAndHardwarePanel,
  SecurityHardeningPanel,
} from './SettingsOpsPanels';

interface SettingsViewProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onExportWorkspace: () => void;
  onRefreshEngines: () => Promise<void>;
  engines?: EngineHealthItem[];
  onNavigate: (view: WorkspaceView) => void;
}

type SettingsSection = 'general' | 'engines' | 'security' | 'database' | 'system';

const ENGINE_FIELDS = [
  {
    key: 'ollamaUrl' as const,
    engineId: 'ollama',
    title: 'Ollama (Local Chat & Reasoning)',
    whatItDoes: 'Runs open-weight models like Qwen, Llama, and DeepSeek privately on your machine.',
    placeholder: 'http://127.0.0.1:11434',
  },
  {
    key: 'vllmUrl' as const,
    engineId: 'vllm',
    title: 'vLLM / llama.cpp (High-Speed Server)',
    whatItDoes: 'Fast GPU model server for high-throughput chat, coding, and batch inference.',
    placeholder: 'http://127.0.0.1:8000',
  },
  {
    key: 'comfyUrl' as const,
    engineId: 'comfyui',
    title: 'ComfyUI (Image & Video Studio)',
    whatItDoes: 'Creates images and videos locally using Flux, SDXL, or Wan models.',
    placeholder: 'http://127.0.0.1:8188',
  },
  {
    key: 'whisperUrl' as const,
    engineId: 'whisper',
    title: 'Faster-Whisper (Voice to Text)',
    whatItDoes: 'Transcribes your microphone voice recordings and uploaded audio files.',
    placeholder: 'http://127.0.0.1:8001',
  },
  {
    key: 'ttsUrl' as const,
    engineId: 'tts',
    title: 'Kokoro / Piper (Read Aloud Voice)',
    whatItDoes: 'Speaks AI answers aloud using natural local voices.',
    placeholder: 'http://127.0.0.1:8880',
  },
  {
    key: 'searxngUrl' as const,
    engineId: 'searxng',
    title: 'SearXNG (Private Web Search)',
    whatItDoes: 'Optional self-hosted web search engine for Deep Research without tracking.',
    placeholder: 'http://127.0.0.1:8080',
  },
  {
    key: 'trainerUrl' as const,
    engineId: 'trainer',
    title: 'PyTorch Trainer Worker (Fine-Tuning)',
    whatItDoes: 'Optional local GPU worker that runs LoRA and QLoRA training jobs.',
    placeholder: 'http://127.0.0.1:8090',
  },
];

function describeTemperature(temp: number): string {
  if (temp <= 0.2) return 'Very focused & factual';
  if (temp <= 0.6) return 'Balanced (recommended)';
  if (temp <= 1.0) return 'Expressive & creative';
  return 'Highly experimental';
}

export function SettingsView({
  isDark,
  onToggleTheme,
  onExportWorkspace,
  onRefreshEngines,
  engines = [],
  onNavigate,
}: SettingsViewProps) {
  const { getIdToken } = useAuth();
  const [section, setSection] = useState<SettingsSection>('general');
  const [settings, setSettings] = useState<RuntimeEngineSettings | null>(null);
  const [arch, setArch] = useState<BackendArchitectureSummary | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchEngineSettingsApi().then(setSettings).catch(() => {});
    void fetchBackendArchitectureApi().then(setArch).catch(() => {});
  }, []);

  const handleSaveSettings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setError(null);
    setSavedOk(false);
    try {
      const token = await getIdToken();
      const updated = await updateEngineSettingsApi(settings, token);
      setSettings(updated);
      await onRefreshEngines();
      setSavedOk(true);
      setTimeout(() => setSavedOk(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings right now.');
    } finally {
      setSaving(false);
    }
  };

  const navItems: Array<{
    id: SettingsSection;
    label: string;
    subtitle: string;
    icon: typeof Sliders;
  }> = [
    {
      id: 'general',
      label: 'General',
      subtitle: 'Theme, reply style & backup',
      icon: Sliders,
    },
    {
      id: 'engines',
      label: 'Local AI Engines',
      subtitle: 'Connect Ollama, ComfyUI & voice',
      icon: Server,
    },
    {
      id: 'security',
      label: 'Account & Security',
      subtitle: 'Sign in, safety checks & logs',
      icon: ShieldCheck,
    },
    {
      id: 'database',
      label: 'Database & Storage',
      subtitle: 'PostgreSQL tables & health',
      icon: Database,
    },
    {
      id: 'system',
      label: 'System & Deployment',
      subtitle: 'Hardware, backend & guides',
      icon: Cpu,
    },
  ];

  const onlineCount = engines.filter((e) => e.online).length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
      {/* Clean Page Title */}
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
          Settings
        </h1>
        <p className="mt-1 text-sm text-[#6B6962] dark:text-[#8E96A8]">
          Manage how Bharat AI looks, responds, connects to local AI engines, and keeps your data safe.
        </p>
      </div>

      {/* ChatGPT-Style 2-Column Settings Layout */}
      <div className="flex flex-col gap-6 md:flex-row md:items-start">
        {/* Left Category Menu */}
        <nav
          aria-label="Settings categories"
          className="flex gap-1.5 overflow-x-auto pb-1 md:w-60 md:shrink-0 md:flex-col md:overflow-visible md:pb-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setError(null);
                  setSavedOk(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors md:w-full md:px-3.5 md:py-2.5 ${
                  active
                    ? 'bg-[#FFFFFF] text-[#141413] shadow-xs ring-1 ring-[#E4E1D8] dark:bg-[#181C24] dark:text-[#F4F5F7] dark:ring-[#262C39]'
                    : 'text-[#575652] hover:bg-black/[0.04] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:bg-white/[0.05] dark:hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[#2D4FE0] dark:text-[#7B97FF]' : 'opacity-75'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-medium whitespace-nowrap md:text-sm">{item.label}</div>
                  <div className="hidden text-[11px] text-[#7A7871] dark:text-[#7D8595] md:block truncate">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Right Content Pane */}
        <div className="min-w-0 flex-1 space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
            >
              {error}
            </div>
          )}

          {/* ==================== 1. GENERAL ==================== */}
          {section === 'general' && (
            <div className="space-y-4">
              {/* Theme */}
              <section className="rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      Appearance
                    </h2>
                    <p className="mt-1 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Choose a light paper look or a dark theme for comfortable reading.
                    </p>
                  </div>

                  <div className="inline-flex rounded-xl border border-[#E4E1D8] bg-[#F5F3EE] p-1 dark:border-[#272D3A] dark:bg-[#0D0F12]">
                    <button
                      type="button"
                      onClick={() => {
                        if (isDark) onToggleTheme();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        !isDark
                          ? 'bg-white text-[#141413] shadow-2xs'
                          : 'text-[#8E96A8] hover:text-white'
                      }`}
                    >
                      <Sun className="h-3.5 w-3.5" />
                      <span>Light</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isDark) onToggleTheme();
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                        isDark
                          ? 'bg-[#222733] text-white shadow-2xs'
                          : 'text-[#5F5D57] hover:text-[#141413]'
                      }`}
                    >
                      <Moon className="h-3.5 w-3.5" />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>
              </section>

              {/* AI Response Style */}
              {settings && (
                <form
                  onSubmit={handleSaveSettings}
                  className="space-y-5 rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      AI Response Style
                    </h2>
                    <p className="mt-1 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Control how creative or concise answers are when using your local AI models.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between text-xs">
                        <label
                          htmlFor="setting-temp"
                          className="font-medium text-[#141413] dark:text-[#F4F5F7]"
                        >
                          Creativity (Temperature)
                        </label>
                        <span className="font-mono text-[#2D4FE0] dark:text-[#7B97FF]">
                          {settings.defaultTemperature.toFixed(1)} · {describeTemperature(settings.defaultTemperature)}
                        </span>
                      </div>
                      <input
                        id="setting-temp"
                        type="range"
                        min={0}
                        max={1.4}
                        step={0.1}
                        value={settings.defaultTemperature}
                        onChange={(e) =>
                          setSettings({ ...settings, defaultTemperature: Number(e.target.value) })
                        }
                        className="mt-2 w-full accent-[#2D4FE0]"
                      />
                      <div className="mt-1 flex justify-between text-[11px] text-[#7A7871] dark:text-[#7D8595]">
                        <span>Exact &amp; Factual</span>
                        <span>Balanced</span>
                        <span>Creative Writing</span>
                      </div>
                    </div>

                    <div className="border-t border-[#ECE9E0] pt-4 dark:border-[#232730]">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <label
                            htmlFor="setting-max-tokens"
                            className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]"
                          >
                            Maximum Reply Length
                          </label>
                          <p className="mt-0.5 text-[11px] text-[#7A7871] dark:text-[#8E96A8]">
                            Higher limits allow longer articles, essays, or full code files.
                          </p>
                        </div>
                        <select
                          id="setting-max-tokens"
                          value={settings.defaultMaxTokens}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              defaultMaxTokens: Number(e.target.value) || 2048,
                            })
                          }
                          className="h-9 rounded-xl border border-[#DDD9CE] bg-[#FAF9F6] px-3 text-xs font-medium text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                        >
                          <option value={512}>Short (~350 words / 512 tokens)</option>
                          <option value={1024}>Medium (~750 words / 1,024 tokens)</option>
                          <option value={2048}>Standard (~1,500 words / 2,048 tokens)</option>
                          <option value={4096}>Long (~3,000 words / 4,096 tokens)</option>
                          <option value={8192}>Very Long (~6,000 words / 8,192 tokens)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-[#ECE9E0] pt-3.5 dark:border-[#232730]">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
                    >
                      {savedOk ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                      <span>{savedOk ? 'Saved' : saving ? 'Saving...' : 'Save Preferences'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Export Backup */}
              <section className="rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      Download Your Data Backup
                    </h2>
                    <p className="mt-1 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      Export all your chat conversations, saved documents, and settings into one portable JSON file.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onExportWorkspace}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#DDD9CE] bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#141413] transition-colors hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Backup</span>
                  </button>
                </div>
              </section>

              {/* Quick Shortcuts */}
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onNavigate('router')}
                  className="flex items-start gap-3 rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#2D4FE0]/60 dark:border-[#232730] dark:bg-[#15181E]"
                >
                  <Route className="mt-0.5 h-4 w-4 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
                  <div>
                    <div className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      Model Router Rules
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                      Choose whether Bharat AI picks the best model automatically or uses one you select.
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('personas')}
                  className="flex items-start gap-3 rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#2D4FE0]/60 dark:border-[#232730] dark:bg-[#15181E]"
                >
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
                  <div>
                    <div className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      Custom Assistants
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                      Create custom instructions and assistant personalities for specialized tasks.
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* ==================== 2. LOCAL AI ENGINES ==================== */}
          {section === 'engines' && settings && (
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      Connected Local AI Engines
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#6B6962] dark:text-[#8E96A8]">
                      Bharat AI connects directly to local open-weight tools running on your computer or private server — never paid third-party AI APIs. If none are started yet, built-in local chat still works automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void onRefreshEngines()}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Check Status ({onlineCount}/{engines.length || ENGINE_FIELDS.length})</span>
                  </button>
                </div>

                <div className="mt-5 divide-y divide-[#ECE9E0] dark:divide-[#232730]">
                  {ENGINE_FIELDS.map((field) => {
                    const live = engines.find(
                      (e) =>
                        e.id === field.engineId ||
                        e.name.toLowerCase().includes(field.engineId)
                    );
                    const isOnline = Boolean(live?.online);

                    return (
                      <div
                        key={field.key}
                        className="flex flex-col gap-2.5 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0 sm:max-w-[54%]">
                          <div className="flex items-center gap-2">
                            <label
                              htmlFor={`setting-${field.key}`}
                              className="text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]"
                            >
                              {field.title}
                            </label>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                isOnline
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-[#84817A] dark:text-[#7D8595]'
                              }`}
                            >
                              {isOnline ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : (
                                <Circle className="h-2.5 w-2.5" />
                              )}
                              <span>{isOnline ? 'Connected' : 'Not running'}</span>
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#6B6962] dark:text-[#8E96A8]">
                            {field.whatItDoes}
                          </p>
                        </div>

                        <div className="sm:w-64 shrink-0">
                          <input
                            id={`setting-${field.key}`}
                            type="url"
                            value={settings[field.key]}
                            onChange={(e) =>
                              setSettings({ ...settings, [field.key]: e.target.value })
                            }
                            placeholder={field.placeholder}
                            className="w-full rounded-xl border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 font-mono text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#ECE9E0] pt-4 dark:border-[#232730]">
                  <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">
                    All addresses are checked safely on the server before connecting.
                  </span>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
                  >
                    {savedOk ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                    <span>{savedOk ? 'Saved & Tested' : saving ? 'Saving...' : 'Save & Test Connections'}</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* ==================== 3. ACCOUNT & SECURITY ==================== */}
          {section === 'security' && <SecurityHardeningPanel />}

          {/* ==================== 4. DATABASE & STORAGE ==================== */}
          {section === 'database' && <DatabaseSchemaPanel />}

          {/* ==================== 5. SYSTEM & DEPLOYMENT ==================== */}
          {section === 'system' && <DeploymentAndHardwarePanel arch={arch} />}
        </div>
      </div>
    </div>
  );
}
