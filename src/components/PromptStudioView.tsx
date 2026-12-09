import { useState } from 'react';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import { MODEL_TIERS, type ModelTierId, type Persona } from '../types/bharat';

interface PromptStudioViewProps {
  personas: Persona[];
  activePersonaId: string;
  onStartChatWithPersona: (persona: Persona) => void;
  onCreatePersona: (persona: Persona) => void;
  onDeletePersona: (id: string) => void;
}

export function PromptStudioView({
  personas,
  activePersonaId,
  onStartChatWithPersona,
  onCreatePersona,
  onDeletePersona,
}: PromptStudioViewProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [defaultTierId, setDefaultTierId] = useState<ModelTierId>('core');
  const [defaultWebSearch, setDefaultWebSearch] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Persona name is required.');
      return;
    }
    if (systemPrompt.trim().length < 20) {
      setError('System instruction should be at least 20 characters to meaningfully guide Bharat AI.');
      return;
    }

    const created: Persona = {
      id: `persona-${Date.now()}`,
      name: name.trim(),
      role: role.trim() || 'Custom Specialist',
      description: description.trim() || 'Custom workspace instruction profile.',
      systemPrompt: systemPrompt.trim(),
      defaultTierId,
      defaultWebSearch,
      isBuiltIn: false,
    };

    onCreatePersona(created);
    setName('');
    setRole('');
    setDescription('');
    setSystemPrompt('');
    setDefaultTierId('core');
    setDefaultWebSearch(false);
    setShowCreate(false);
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Prompt Studio
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Configure reusable system prompts, reasoning tiers, and grounding defaults for specialized workflows.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="flex items-center gap-2 self-start rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] dark:hover:bg-[#718EFF] whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreate ? 'Close Builder' : 'New Persona'}</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-xl border border-[#DDD9CE] bg-[#FFFFFF] p-5 dark:border-[#272D3A] dark:bg-[#15181E]"
        >
          <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
            Create Custom Persona
          </h2>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="persona-name"
                className="mb-1.5 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
              >
                Persona Name
              </label>
              <input
                id="persona-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Security Code Auditor"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:focus:border-[#5B7CFA]"
              />
            </div>

            <div>
              <label
                htmlFor="persona-role"
                className="mb-1.5 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
              >
                Domain Focus
              </label>
              <input
                id="persona-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g., AppSec & Threat Modeling"
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:focus:border-[#5B7CFA]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="persona-desc"
              className="mb-1.5 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
            >
              Short Description
            </label>
            <input
              id="persona-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Briefly describe what this specialist helps you accomplish..."
              className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:focus:border-[#5B7CFA]"
            />
          </div>

          <div>
            <label
              htmlFor="persona-prompt"
              className="mb-1.5 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
            >
              System Instruction
            </label>
            <textarea
              id="persona-prompt"
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Define tone, output format, technical depth, and constraints..."
              className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:focus:border-[#5B7CFA]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="persona-tier"
                  className="text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]"
                >
                  Default Tier
                </label>
                <select
                  id="persona-tier"
                  value={defaultTierId}
                  onChange={(e) => setDefaultTierId(e.target.value as ModelTierId)}
                  className="rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs text-[#141413] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  {MODEL_TIERS.map((tier) => (
                    <option key={tier.id} value={tier.id}>
                      {tier.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                <input
                  type="checkbox"
                  checked={defaultWebSearch}
                  onChange={(e) => setDefaultWebSearch(e.target.checked)}
                  className="h-4 w-4 rounded border-[#DDD9CE] accent-[#2D4FE0]"
                />
                <span>Enable Web Search by default</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreate(false);
                  setError(null);
                }}
                className="rounded-lg border border-[#DDD9CE] px-4 py-2 text-xs font-medium text-[#4B4A46] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:text-[#B1B7C4] dark:hover:bg-[#1E232E]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
              >
                Save Persona
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Personas Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {personas.map((persona) => {
          const tier = MODEL_TIERS.find((t) => t.id === persona.defaultTierId);
          const isCurrent = persona.id === activePersonaId;
          return (
            <div
              key={persona.id}
              className={`flex flex-col justify-between rounded-xl border bg-[#FFFFFF] p-5 transition-colors dark:bg-[#15181E] ${
                isCurrent
                  ? 'border-[#2D4FE0] dark:border-[#5B7CFA]'
                  : 'border-[#E6E3DA] dark:border-[#232730]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      {persona.name}
                    </h2>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                      <span>{persona.role}</span>
                      <span aria-hidden="true">·</span>
                      <span>{tier?.name ?? 'Bharat Core'}</span>
                      {persona.defaultWebSearch && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Web Grounded</span>
                        </>
                      )}
                    </div>
                  </div>

                  {!persona.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => onDeletePersona(persona.id)}
                      aria-label={`Delete persona ${persona.name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#77756F] hover:bg-red-500/10 hover:text-red-600 dark:text-[#8E96A8] dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <p className="mt-3 text-sm leading-relaxed text-[#4B4A46] dark:text-[#B1B7C4]">
                  {persona.description}
                </p>

                <p className="mt-3 line-clamp-2 border-t border-[#ECE9E0] pt-3 font-mono text-[11px] leading-relaxed text-[#73716B] dark:border-[#232730] dark:text-[#7D8595]">
                  {persona.systemPrompt}
                </p>
              </div>

              <div className="mt-4 pt-2 flex items-center justify-between">
                <span className="text-xs text-[#7A7871] dark:text-[#7D8595]">
                  {isCurrent ? 'Active in current thread' : persona.isBuiltIn ? 'Built-in' : 'Custom'}
                </span>

                <button
                  type="button"
                  onClick={() => onStartChatWithPersona(persona)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-medium text-[#141413] transition-colors hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7] dark:hover:border-[#5B7CFA] dark:hover:text-[#7B97FF] whitespace-nowrap"
                >
                  <span>Start Chat</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
