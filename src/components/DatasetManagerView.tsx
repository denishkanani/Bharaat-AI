import { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  FlaskConical,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ManagedDatasetRecord, TrainingPipelineType } from '../types/bharat';
import {
  createManagedDatasetApi,
  deleteManagedDatasetApi,
  fetchManagedDatasetsApi,
} from '../services/api';
import { formatBytes } from '../utils/aiLogic';
import { useAuth } from '../contexts/AuthContext';

interface DatasetManagerViewProps {
  onOpenTraining: () => void;
}

export function DatasetManagerView({ onOpenTraining }: DatasetManagerViewProps) {
  const { getIdToken } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [datasets, setDatasets] = useState<ManagedDatasetRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<'jsonl' | 'csv' | 'txt'>('jsonl');
  const [pipelineType, setPipelineType] = useState<TrainingPipelineType>('pretrained_finetune');
  const [rawContent, setRawContent] = useState('');

  const loadDatasets = async () => {
    setLoading(true);
    try {
      const list = await fetchManagedDatasetsApi();
      setDatasets(list);
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load datasets.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDatasets();
  }, []);

  const selectedDataset = datasets.find((d) => d.id === selectedId) ?? datasets[0] ?? null;

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setRawContent(text.slice(0, 500000));
    if (!name) setName(file.name.replace(/\.[^.]+$/, ''));
    if (file.name.endsWith('.csv')) setFormat('csv');
    else if (file.name.endsWith('.txt')) setFormat('txt');
    else setFormat('jsonl');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !rawContent.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getIdToken();
      const res = await createManagedDatasetApi(
        {
          name: name.trim(),
          description: description.trim(),
          format,
          pipelineType,
          rawContent,
        },
        token
      );
      setDatasets((prev) => [res.dataset, ...prev]);
      setSelectedId(res.dataset.id);
      setName('');
      setDescription('');
      setRawContent('');
      setNotice(
        `Registered "${res.dataset.name}" (${res.dataset.validRows} valid rows, ${res.dataset.duplicateRows} duplicates removed).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dataset validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      const token = await getIdToken();
      await deleteManagedDatasetApi(id, token);
      setDatasets((prev) => prev.filter((d) => d.id !== id));
      if (selectedId === id) setSelectedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete dataset.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownload = (ds: ManagedDatasetRecord) => {
    const blob = new Blob([ds.rawContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${ds.id}.${ds.format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Dataset Manager
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Upload, validate, deduplicate, inspect token distributions, and split JSONL, CSV, and text corpora for LoRA/QLoRA fine-tuning, custom embeddings, and scratch training.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenTraining}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
        >
          <FlaskConical className="h-3.5 w-3.5" />
          <span>Open Model Training</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-3.5 py-2.5 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#CBD2E1]">
          {notice}
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Left: Dataset Registry + Inspector */}
        <div className="space-y-4 lg:col-span-3">
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex items-center justify-between border-b border-[#ECE9E0] px-4 py-3 dark:border-[#232730]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Registered Corpora ({datasets.length})
              </h2>
              <span className="font-mono text-[11px] tabular-nums text-[#7A7871] dark:text-[#8E96A8]">
                {datasets.reduce((acc, d) => acc + d.validRows, 0)} valid rows total
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-xs text-[#6B6962] dark:text-[#8E96A8]">Loading datasets...</div>
            ) : datasets.length === 0 ? (
              <div className="p-6 text-xs text-[#6B6962] dark:text-[#8E96A8]">
                No datasets registered yet. Upload or create one using the form.
              </div>
            ) : (
              <div className="divide-y divide-[#ECE9E0] dark:divide-[#232730]">
                {datasets.map((ds) => {
                  const active = selectedDataset?.id === ds.id;
                  return (
                    <div
                      key={ds.id}
                      className={`flex items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        active ? 'bg-[#F5F7FF] dark:bg-[#1A2030]' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedId(ds.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                          {ds.name}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                          <span>{ds.format.toUpperCase()}</span>
                          <span>·</span>
                          <span>{ds.validRows} rows</span>
                          <span>·</span>
                          <span>~{ds.avgTokensPerRow} tok/row</span>
                          <span>·</span>
                          <span>{formatBytes(ds.sizeBytes)}</span>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDownload(ds)}
                          aria-label={`Download ${ds.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5F5D57] hover:bg-black/5 dark:text-[#98A0B0] dark:hover:bg-white/10"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ds.id)}
                          aria-label={`Delete ${ds.name}`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5F5D57] hover:bg-red-500/10 hover:text-red-600 dark:text-[#98A0B0]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Dataset Inspector */}
          {selectedDataset && (
            <div className="space-y-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                    {selectedDataset.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                    {selectedDataset.description || 'Validated training corpus.'}
                  </p>
                </div>
                <Database className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-4 gap-2 rounded-lg bg-[#FAF9F6] p-3 font-mono text-xs tabular-nums dark:bg-[#0D0F12]">
                <div>
                  <div className="text-[10px] text-[#7A7871] dark:text-[#8E96A8]">Train</div>
                  <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">{selectedDataset.trainCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#7A7871] dark:text-[#8E96A8]">Val</div>
                  <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">{selectedDataset.valCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#7A7871] dark:text-[#8E96A8]">Test</div>
                  <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">{selectedDataset.testCount}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#7A7871] dark:text-[#8E96A8]">Deduped</div>
                  <div className="font-semibold text-[#141413] dark:text-[#F4F5F7]">{selectedDataset.duplicateRows}</div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
                  Sample Validated Rows
                </div>
                <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg bg-[#FAF9F6] p-3 font-mono text-[11px] leading-relaxed text-[#141413] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
                  {selectedDataset.sampleRows.join('\n')}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Right: Upload / Create New Dataset */}
        <form
          onSubmit={handleCreate}
          className="space-y-3.5 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 lg:col-span-2 dark:border-[#232730] dark:bg-[#15181E]"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
              Add &amp; Validate Dataset
            </h2>
            <input
              ref={fileRef}
              type="file"
              accept=".jsonl,.csv,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#1B1F28] dark:text-[#F4F5F7]"
            >
              <Upload className="h-3 w-3" />
              <span>Load File</span>
            </button>
          </div>

          <div>
            <label htmlFor="ds-name" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Dataset Name
            </label>
            <input
              id="ds-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Python Debugging SFT v1"
              className="mt-1 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
          </div>

          <div>
            <label htmlFor="ds-desc" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Description
            </label>
            <input
              id="ds-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Purpose, domain, and source notes"
              className="mt-1 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-2 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="ds-format" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                Format
              </label>
              <select
                id="ds-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as 'jsonl' | 'csv' | 'txt')}
                className="mt-1 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value="jsonl">JSONL</option>
                <option value="csv">CSV</option>
                <option value="txt">Plain Text</option>
              </select>
            </div>

            <div>
              <label htmlFor="ds-pipeline" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                Target Pipeline
              </label>
              <select
                id="ds-pipeline"
                value={pipelineType}
                onChange={(e) => setPipelineType(e.target.value as TrainingPipelineType)}
                className="mt-1 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-2 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                <option value="pretrained_finetune">LoRA / QLoRA Fine-Tuning</option>
                <option value="custom_embedding">Custom Embeddings</option>
                <option value="scratch_nn">Scratch Neural Network</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ds-content" className="block text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
              Rows (JSONL / CSV / TXT)
            </label>
            <textarea
              id="ds-content"
              rows={7}
              required
              value={rawContent}
              onChange={(e) => setRawContent(e.target.value)}
              placeholder='{"instruction":"Write a binary search in Python","output":"def binary_search(a, x): ..."}'
              className="mt-1 w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-2.5 font-mono text-[11px] text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !name.trim() || !rawContent.trim()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{busy ? 'Validating...' : 'Validate & Register Dataset'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
