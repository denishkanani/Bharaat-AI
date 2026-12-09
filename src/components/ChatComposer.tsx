import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  BookOpen,
  Bot,
  Calculator,
  FileText,
  Globe,
  Languages,
  Loader2,
  Mic,
  MicOff,
  Plus,
  SlidersHorizontal,
  Square,
  X,
} from 'lucide-react';
import {
  INDIC_LANGUAGES,
  type ComposerToolsState,
  type IndicLanguage,
  type MessageAttachment,
} from '../types/bharat';
import { formatBytes } from '../utils/aiLogic';
import { transcribeAudioBlob } from '../services/api';

interface ChatComposerProps {
  value: string;
  onChange: (value: string) => void;
  attachments: MessageAttachment[];
  onAddAttachments: (files: MessageAttachment[]) => void;
  onRemoveAttachment: (id: string) => void;
  tools: ComposerToolsState;
  onChangeTools: (next: ComposerToolsState) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  knowledgeDocCount: number;
}

const MAX_FILE_BYTES = 8 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsText(file);
  });
}

export function ChatComposer({
  value,
  onChange,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  tools,
  onChangeTools,
  onSend,
  onStop,
  isStreaming,
  knowledgeDocCount,
}: ChatComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const toolsPopoverRef = useRef<HTMLDivElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [composerNotice, setComposerNotice] = useState<string | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  useEffect(() => {
    if (!toolsOpen) return;
    const handleClickOutside = (ev: MouseEvent) => {
      if (toolsPopoverRef.current && !toolsPopoverRef.current.contains(ev.target as Node)) {
        setToolsOpen(false);
      }
    };
    const handleEsc = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setToolsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [toolsOpen]);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setComposerNotice(null);
    const parsed: MessageAttachment[] = [];

    for (const file of files.slice(0, 4)) {
      if (file.size > MAX_FILE_BYTES) {
        setComposerNotice(`"${file.name}" exceeds the 8 MB limit and was skipped.`);
        continue;
      }

      const lower = file.name.toLowerCase();
      const mime = file.type || 'application/octet-stream';

      try {
        if (mime.startsWith('image/')) {
          const base64 = await readFileAsBase64(file);
          parsed.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            mimeType: mime,
            size: file.size,
            kind: 'image',
            data: base64,
            previewUrl: `data:${mime};base64,${base64}`,
          });
        } else if (mime === 'application/pdf') {
          const base64 = await readFileAsBase64(file);
          parsed.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            mimeType: mime,
            size: file.size,
            kind: 'document',
            data: base64,
          });
        } else if (mime.startsWith('audio/')) {
          const base64 = await readFileAsBase64(file);
          parsed.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            mimeType: mime,
            size: file.size,
            kind: 'audio',
            data: base64,
          });
        } else if (mime.startsWith('video/')) {
          parsed.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            mimeType: mime,
            size: file.size,
            kind: 'video',
            data: '',
          });
        } else if (
          mime.startsWith('text/') ||
          mime === 'application/json' ||
          /\.(md|txt|csv|json|ts|tsx|js|jsx|py|html|css|sql|yaml|yml|xml)$/.test(lower)
        ) {
          const text = await readFileAsText(file);
          parsed.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name,
            mimeType: mime.startsWith('text/') ? mime : 'text/plain',
            size: file.size,
            kind: 'code',
            data: text.slice(0, 48000),
          });
        } else {
          setComposerNotice(`Unsupported file type: "${file.name}". Attach images, PDFs, audio, or text/code files.`);
        }
      } catch {
        setComposerNotice(`Could not read "${file.name}".`);
      }
    }

    if (parsed.length > 0) {
      onAddAttachments(parsed);
    }
  };

  const handleToggleRecording = async () => {
    setComposerNotice(null);

    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setComposerNotice('Microphone recording is not supported in this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 200) return;

        setIsTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const s = String(reader.result || '');
              resolve(s.slice(s.indexOf(',') + 1));
            };
            reader.onerror = () => reject(new Error('Failed to encode audio'));
            reader.readAsDataURL(blob);
          });

          const { text: transcript } = await transcribeAudioBlob(mimeType, base64);
          if (transcript) {
            onChange(value ? `${value.trim()} ${transcript}` : transcript);
          } else {
            setComposerNotice('No speech was detected in the recording.');
          }
        } catch (err) {
          setComposerNotice(
            err instanceof Error
              ? err.message
              : 'Local Faster-Whisper transcription is not running yet. You can configure it in Settings.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setComposerNotice('Microphone access was denied.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0);
  const activeToolCount =
    (tools.webSearch ? 1 : 0) +
    (tools.knowledgeRag ? 1 : 0) +
    (tools.language !== 'auto' ? 1 : 0);

  return (
    <div className="mx-auto w-full max-w-3xl">
      {composerNotice && (
        <div
          role="status"
          className="mb-2 flex items-center justify-between rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
        >
          <span>{composerNotice}</span>
          <button
            type="button"
            onClick={() => setComposerNotice(null)}
            aria-label="Dismiss notice"
            className="ml-2 rounded p-0.5 hover:bg-black/10"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-[26px] border border-[#DFDCD2] bg-[#FFFFFF] shadow-sm transition-colors focus-within:border-[#2D4FE0]/70 dark:border-[#282E3B] dark:bg-[#171A21] dark:focus-within:border-[#5B7CFA]/80">
        {/* Staged Attachments */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 border-b border-[#ECE9E0] px-4 pt-3 pb-2.5 dark:border-[#232730]">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-xl border border-[#E6E3DA] bg-[#FAF9F6] py-1 pl-2 pr-1.5 text-xs dark:border-[#272D3A] dark:bg-[#1E232E]"
              >
                {att.kind === 'image' && att.previewUrl ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    referrerPolicy="no-referrer"
                    className="h-7 w-7 rounded-lg object-cover"
                  />
                ) : (
                  <FileText className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                )}
                <div className="min-w-0">
                  <div className="max-w-[140px] truncate font-medium text-[#141413] dark:text-[#F4F5F7]">
                    {att.name}
                  </div>
                  <div className="text-[10px] text-[#7A7871] dark:text-[#8E96A8] tabular-nums">
                    {formatBytes(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Remove attachment ${att.name}`}
                  className="ml-1 flex h-6 w-6 items-center justify-center rounded-md text-[#77756F] hover:bg-black/10 hover:text-[#141413] dark:text-[#8E96A8] dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Textarea */}
        <div className="px-4.5 pt-3.5 pb-1.5">
          <label htmlFor="bharat-prompt-input" className="sr-only">
            Message Bharat AI
          </label>
          <textarea
            id="bharat-prompt-input"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message Bharat AI..."
            className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#141413] placeholder:text-[#8A8780] focus:outline-none dark:text-[#F4F5F7] dark:placeholder:text-[#6E7687]"
          />
        </div>

        {/* Clean Controls Bar */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,.pdf,.txt,.md,.json,.csv,.ts,.tsx,.js,.jsx,.py,.html,.css,.sql,audio/*"
              onChange={handleFilePick}
              className="hidden"
              aria-hidden="true"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach files, images, audio, or video"
              title="Attach files, images, PDFs, code, or media"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#4B4A46] transition-colors hover:bg-[#F3F1EC] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-[#232836] dark:hover:text-white"
            >
              <Plus className="h-4.5 w-4.5" />
            </button>

            {/* Compact ChatGPT-style Tools Popover */}
            <div ref={toolsPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setToolsOpen((prev) => !prev)}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  toolsOpen || activeToolCount > 0
                    ? 'bg-[#EEF2FF] text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                    : 'text-[#4B4A46] hover:bg-[#F3F1EC] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-[#232836] dark:hover:text-white'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span>Tools{activeToolCount > 0 ? ` (${activeToolCount})` : ''}</span>
              </button>

              {toolsOpen && (
                <div
                  role="menu"
                  className="absolute bottom-11 left-0 z-30 w-68 rounded-2xl border border-[#E4E1D8] bg-[#FFFFFF] p-2 shadow-lg dark:border-[#282E3B] dark:bg-[#181C24]"
                >
                  <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#7A7871] dark:text-[#8E96A8]">
                    Chat capabilities
                  </div>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={tools.webSearch}
                    onClick={() => onChangeTools({ ...tools, webSearch: !tools.webSearch })}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F3EE] dark:hover:bg-[#222733]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Globe className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                      <span>
                        <span className="block font-medium text-[#141413] dark:text-[#F4F5F7]">Web Research</span>
                        <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">Search open web &amp; arXiv</span>
                      </span>
                    </span>
                    <span className={`h-2 w-2 rounded-full ${tools.webSearch ? 'bg-[#2D4FE0] dark:bg-[#7B97FF]' : 'bg-[#D6D3C9] dark:bg-[#323846]'}`} />
                  </button>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={tools.knowledgeRag}
                    onClick={() => onChangeTools({ ...tools, knowledgeRag: !tools.knowledgeRag })}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F3EE] dark:hover:bg-[#222733]"
                  >
                    <span className="flex items-center gap-2.5">
                      <BookOpen className="h-4 w-4 text-[#C85A17] dark:text-[#E07B39]" />
                      <span>
                        <span className="block font-medium text-[#141413] dark:text-[#F4F5F7]">
                          Knowledge Base ({knowledgeDocCount})
                        </span>
                        <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">Answer from your documents</span>
                      </span>
                    </span>
                    <span className={`h-2 w-2 rounded-full ${tools.knowledgeRag ? 'bg-[#C85A17] dark:bg-[#E07B39]' : 'bg-[#D6D3C9] dark:bg-[#323846]'}`} />
                  </button>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={tools.mathSolver}
                    onClick={() => onChangeTools({ ...tools, mathSolver: !tools.mathSolver })}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F3EE] dark:hover:bg-[#222733]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Calculator className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                      <span>
                        <span className="block font-medium text-[#141413] dark:text-[#F4F5F7]">Math Solver</span>
                        <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">Verify algebra &amp; equations</span>
                      </span>
                    </span>
                    <span className={`h-2 w-2 rounded-full ${tools.mathSolver ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-[#D6D3C9] dark:bg-[#323846]'}`} />
                  </button>

                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={tools.agentMode}
                    onClick={() => onChangeTools({ ...tools, agentMode: !tools.agentMode })}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F3EE] dark:hover:bg-[#222733]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Bot className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                      <span>
                        <span className="block font-medium text-[#141413] dark:text-[#F4F5F7]">Smart Tools</span>
                        <span className="text-[11px] text-[#7A7871] dark:text-[#8E96A8]">Auto-run code &amp; verifiers</span>
                      </span>
                    </span>
                    <span className={`h-2 w-2 rounded-full ${tools.agentMode ? 'bg-[#2D4FE0] dark:bg-[#7B97FF]' : 'bg-[#D6D3C9] dark:bg-[#323846]'}`} />
                  </button>

                  <div className="mt-1.5 border-t border-[#ECE9E0] pt-2 px-2.5 pb-1 dark:border-[#262C39]">
                    <label
                      htmlFor="bharat-lang-select"
                      className="flex items-center gap-1.5 text-[11px] font-medium text-[#7A7871] dark:text-[#8E96A8]"
                    >
                      <Languages className="h-3.5 w-3.5" />
                      <span>Reply language</span>
                    </label>
                    <select
                      id="bharat-lang-select"
                      value={tools.language}
                      onChange={(e) =>
                        onChangeTools({ ...tools, language: e.target.value as IndicLanguage })
                      }
                      className="mt-1.5 w-full rounded-lg border border-[#E2DFD6] bg-[#FAF9F6] px-2.5 py-1.5 text-xs font-medium text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#2A303E] dark:bg-[#111318] dark:text-[#F4F5F7]"
                    >
                      {INDIC_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang === 'auto' ? 'Auto-detect language' : lang}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Active subtle quick-clear hints for Web Research / RAG */}
            {tools.webSearch && (
              <button
                type="button"
                onClick={() => onChangeTools({ ...tools, webSearch: false })}
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#EEF2FF] px-2.5 py-1 text-[11px] font-medium text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]"
              >
                <Globe className="h-3 w-3" />
                <span>Search</span>
                <X className="h-3 w-3 opacity-70" />
              </button>
            )}
            {tools.knowledgeRag && (
              <button
                type="button"
                onClick={() => onChangeTools({ ...tools, knowledgeRag: false })}
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#FFF3E8] px-2.5 py-1 text-[11px] font-medium text-[#B84E10] dark:bg-[#2F1F16] dark:text-[#F09A60]"
              >
                <BookOpen className="h-3 w-3" />
                <span>Docs</span>
                <X className="h-3 w-3 opacity-70" />
              </button>
            )}
          </div>

          {/* Right Controls: Mic + Circular Send / Stop */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleRecording}
              disabled={isTranscribing}
              aria-label={isRecording ? 'Stop voice recording' : 'Voice input'}
              title={isRecording ? 'Stop recording' : 'Voice input'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                isRecording
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'text-[#4B4A46] hover:bg-[#F3F1EC] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-[#232836] dark:hover:text-white'
              }`}
            >
              {isTranscribing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : isRecording ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop generating response"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#141413] text-white transition-colors hover:bg-[#2B2B28] dark:bg-[#F4F5F7] dark:text-[#0D0F12] dark:hover:bg-white"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!canSend}
                aria-label="Send message to Bharat AI"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[#141413] text-white transition-colors hover:bg-[#2D4FE0] disabled:opacity-30 dark:bg-[#F4F5F7] dark:text-[#0D0F12] dark:hover:bg-[#7B97FF]"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
