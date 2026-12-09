import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  CheckCircle2,
  Code2,
  Download,
  FileCode2,
  FolderTree,
  Loader2,
  Play,
  Plus,
  SendHorizontal,
  Sparkles,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { CodeLanguage, MessageAttachment } from '../types/bharat';
import { analyzeProjectFiles, type RepoFileInput } from '../utils/modelOrchestrator';
import { runSandboxCode, type SandboxExecutionResponse } from '../services/api';

interface CodeStudioViewProps {
  onSendToCodingChat: (attachments: MessageAttachment[], prompt: string) => void;
}

const LANGUAGE_OPTIONS: Array<{ id: CodeLanguage; label: string; ext: string; runtimeNote: string }> = [
  { id: 'python', label: 'Python', ext: 'py', runtimeNote: 'Python 3 isolated sandbox' },
  { id: 'javascript', label: 'JavaScript', ext: 'js', runtimeNote: 'Node.js isolated sandbox' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts', runtimeNote: 'esbuild + Node.js sandbox' },
  { id: 'sql', label: 'SQL', ext: 'sql', runtimeNote: 'SQLite3 in-memory sandbox' },
  { id: 'cpp', label: 'C++', ext: 'cpp', runtimeNote: 'g++ C++17 isolated binary' },
  { id: 'html', label: 'HTML', ext: 'html', runtimeNote: 'Sandboxed browser iframe' },
  { id: 'css', label: 'CSS', ext: 'css', runtimeNote: 'Sandboxed style preview' },
  { id: 'java', label: 'Java', ext: 'java', runtimeNote: 'Static analysis + LLM (JDK optional)' },
  { id: 'csharp', label: 'C#', ext: 'cs', runtimeNote: 'Static analysis + LLM (.NET optional)' },
];

const INITIAL_PROJECT_FILES: RepoFileInput[] = [
  {
    path: 'src/analytics.py',
    language: 'python',
    content: `def moving_average(values, window=3):
    if window <= 0 or window > len(values):
        raise ValueError("Invalid window size")
    return [round(sum(values[i:i+window]) / window, 2) for i in range(len(values) - window + 1)]

series = [12, 18, 25, 30, 28, 35, 42]
print("Input series:", series)
print("3-point moving average:", moving_average(series, 3))
print("Sum of squares 1..10:", sum(x * x for x in range(1, 11)))
`,
  },
  {
    path: 'src/schema.sql',
    language: 'sql',
    content: `CREATE TABLE open_models (
  id INTEGER PRIMARY KEY,
  family TEXT NOT NULL,
  model_tag TEXT NOT NULL,
  params_b REAL NOT NULL,
  vram_q4_gb REAL NOT NULL
);

INSERT INTO open_models (family, model_tag, params_b, vram_q4_gb) VALUES
  ('Qwen', 'qwen2.5-coder:7b', 7.6, 5.5),
  ('Llama', 'llama3.3:70b', 70.0, 42.5),
  ('Mistral', 'codestral:22b', 22.0, 14.2),
  ('Gemma', 'gemma2:9b', 9.2, 6.4),
  ('DeepSeek', 'deepseek-r1:14b', 14.8, 9.8);

SELECT family, model_tag, params_b, vram_q4_gb
FROM open_models
WHERE vram_q4_gb <= 16
ORDER BY vram_q4_gb ASC;
`,
  },
  {
    path: 'src/router.ts',
    language: 'typescript',
    content: `interface TaskSpec {
  domain: 'general' | 'coding' | 'reasoning' | 'vision';
  maxVramGb: number;
}

function selectTarget(spec: TaskSpec): string {
  if (spec.domain === 'coding') return spec.maxVramGb >= 16 ? 'codestral:22b' : 'qwen2.5-coder:7b';
  if (spec.domain === 'vision') return 'qwen2.5-vl:7b';
  if (spec.domain === 'reasoning') return 'deepseek-r1:14b';
  return 'qwen2.5:7b';
}

console.log('Coding (12GB):', selectTarget({ domain: 'coding', maxVramGb: 12 }));
console.log('Reasoning (16GB):', selectTarget({ domain: 'reasoning', maxVramGb: 16 }));
`,
  },
  {
    path: 'src/matrix.cpp',
    language: 'cpp',
    content: `#include <iostream>
#include <vector>

int dotProduct(const std::vector<int>& a, const std::vector<int>& b) {
    int sum = 0;
    for (size_t i = 0; i < a.size(); ++i) sum += a[i] * b[i];
    return sum;
}

int main() {
    std::vector<int> q = {2, 4, 6, 8};
    std::vector<int> k = {1, 3, 5, 7};
    std::cout << "Attention dot(q, k) = " << dotProduct(q, k) << std::endl;
    return 0;
}
`,
  },
  {
    path: 'src/widget.html',
    language: 'html',
    content: `<!doctype html>
<html>
<head>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; padding: 20px; background: #FAF9F6; color: #141413; }
  .card { background: #fff; border: 1px solid #E2DFD6; border-radius: 12px; padding: 16px; max-width: 420px; }
  h2 { margin: 0 0 8px; font-size: 16px; }
  button { background: #2D4FE0; color: #fff; border: 0; border-radius: 8px; padding: 8px 14px; cursor: pointer; }
</style>
</head>
<body>
  <div class="card">
    <h2>Sandboxed HTML/CSS Preview</h2>
    <p id="out">Token budget ready: 4,096 context tokens</p>
    <button onclick="document.getElementById('out').textContent='Expanded to 32,768 context tokens'">Double Context</button>
  </div>
</body>
</html>`,
  },
];

const TEMPLATE_BY_LANG: Record<CodeLanguage, string> = {
  python: 'def solve(n):\n    return n * (n + 1) // 2\n\nprint("Triangular(100) =", solve(100))\n',
  javascript: 'const nums = [3, 1, 4, 1, 5, 9];\nconsole.log("Sorted:", [...nums].sort((a, b) => a - b));\n',
  typescript: 'function greet(name: string): string {\n  return `Hello, ${name} from Bharat AI`;\n}\nconsole.log(greet("Engineer"));\n',
  sql: 'CREATE TABLE items (id INT, label TEXT);\nINSERT INTO items VALUES (1, "Qwen"), (2, "Llama"), (3, "Mistral");\nSELECT * FROM items;\n',
  cpp: '#include <iostream>\nint main() {\n  std::cout << "Hello from C++17 Sandbox" << std::endl;\n  return 0;\n}\n',
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello from Bharat AI Java");\n  }\n}\n',
  csharp: 'using System;\nclass Program {\n  static void Main() {\n    Console.WriteLine("Hello from Bharat AI C#");\n  }\n}\n',
  html: '<div style="font-family:system-ui;padding:16px"><h3>Sandboxed HTML Component</h3><p>Edit and run safely.</p></div>',
  css: '.panel { background: #FAF9F6; color: #141413; border: 1px solid #E6E3DA; padding: 16px; border-radius: 10px; }',
};

export function CodeStudioView({ onSendToCodingChat }: CodeStudioViewProps) {
  const [files, setFiles] = useState<RepoFileInput[]>(INITIAL_PROJECT_FILES);
  const [activePath, setActivePath] = useState<string>(INITIAL_PROJECT_FILES[0].path);
  const [rightTab, setRightTab] = useState<'sandbox' | 'repo'>('sandbox');
  const [running, setRunning] = useState(false);
  const [execResult, setExecResult] = useState<SandboxExecutionResponse | null>(null);
  const [newFileLang, setNewFileLang] = useState<CodeLanguage>('python');
  const [newFileName, setNewFileName] = useState('');

  const activeFile = useMemo(
    () => files.find((f) => f.path === activePath) ?? files[0],
    [files, activePath]
  );

  const repoReport = useMemo(() => analyzeProjectFiles(files), [files]);

  const activeLangMeta = LANGUAGE_OPTIONS.find((l) => l.id === activeFile.language);

  const handleUpdateCode = (nextCode: string) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === activeFile.path ? { ...f, content: nextCode } : f))
    );
  };

  const handleChangeLanguage = (nextLang: CodeLanguage) => {
    setFiles((prev) =>
      prev.map((f) => (f.path === activeFile.path ? { ...f, language: nextLang } : f))
    );
  };

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    const meta = LANGUAGE_OPTIONS.find((l) => l.id === newFileLang);
    const cleaned = newFileName
      .trim()
      .replace(/[^a-zA-Z0-9._/-]/g, '')
      .slice(0, 60);
    const finalPath = cleaned || `src/module_${files.length + 1}.${meta?.ext ?? 'txt'}`;
    if (files.some((f) => f.path === finalPath)) return;

    const created: RepoFileInput = {
      path: finalPath,
      language: newFileLang,
      content: TEMPLATE_BY_LANG[newFileLang],
    };
    setFiles((prev) => [...prev, created]);
    setActivePath(finalPath);
    setNewFileName('');
  };

  const handleDeleteFile = (filePath: string) => {
    if (files.length <= 1) return;
    const next = files.filter((f) => f.path !== filePath);
    setFiles(next);
    if (activePath === filePath) {
      setActivePath(next[0].path);
    }
  };

  const handleRunSandbox = async () => {
    setRunning(true);
    setRightTab('sandbox');
    try {
      const res = await runSandboxCode(activeFile.language, activeFile.content);
      setExecResult(res);
    } catch (err) {
      setExecResult({
        language: activeFile.language,
        executed: false,
        runtime: 'Error',
        exitCode: 1,
        stdout: '',
        stderr: err instanceof Error ? err.message : 'Sandbox request failed.',
        durationMs: 0,
      });
    } finally {
      setRunning(false);
    }
  };

  const handleDownloadProject = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      platform: 'Bharat AI Code Studio',
      files,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bharat-ai-project.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const sendTaskToCodingEngine = (taskLabel: string, instruction: string) => {
    const attachments: MessageAttachment[] = files.slice(0, 4).map((f, idx) => ({
      id: `code-att-${Date.now()}-${idx}`,
      name: f.path,
      mimeType: 'text/plain',
      size: new Blob([f.content]).size,
      kind: 'code',
      data: f.content,
    }));
    const stderrNote = execResult?.stderr
      ? `\n\nLatest Sandbox Error (${execResult.runtime}):\n\`\`\`\n${execResult.stderr}\n\`\`\``
      : '';
    onSendToCodingChat(
      attachments,
      `[${taskLabel}] Active file: ${activeFile.path} (${activeFile.language}). ${instruction}${stderrNote}`
    );
  };

  const htmlPreviewSrcDoc = useMemo(() => {
    if (activeFile.language === 'html') return activeFile.content;
    if (activeFile.language === 'css') {
      return `<!doctype html><html><head><style>${activeFile.content}</style></head><body><div class="panel"><h3>CSS Live Preview</h3><p>Styled inside an isolated sandboxed iframe.</p></div></body></html>`;
    }
    return null;
  }, [activeFile]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            Coding Engine &amp; Isolated Sandbox
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            Write, run, debug, test, and statically analyze multi-file projects across Python, JS/TS, C++, SQL, Java, C#, HTML, and CSS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadProject}
            className="flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-2 text-xs font-medium text-[#3A3936] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#D5DAE5] dark:hover:bg-[#1E232E] whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Project</span>
          </button>
          <button
            type="button"
            disabled={running}
            onClick={handleRunSandbox}
            className="flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>Run in Sandbox</span>
          </button>
        </div>
      </div>

      {/* Main 3-Panel Studio Grid */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Multi-File Project Explorer */}
        <section
          aria-label="Project files"
          className="lg:col-span-3 flex flex-col justify-between rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 font-display text-xs font-semibold uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                <FolderTree className="h-3.5 w-3.5" />
                <span>Project Files ({files.length})</span>
              </h2>
            </div>

            <div className="space-y-1">
              {files.map((f) => {
                const isSelected = f.path === activeFile.path;
                return (
                  <div
                    key={f.path}
                    className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#EEF2FF] font-medium text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                        : 'text-[#4B4A46] hover:bg-[#F3F1EC] dark:text-[#B1B7C4] dark:hover:bg-[#1C202B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActivePath(f.path)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-75" />
                      <span className="truncate font-mono text-[11.5px]">{f.path}</span>
                    </button>
                    {files.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(f.path)}
                        aria-label={`Delete ${f.path}`}
                        className="opacity-0 group-hover:opacity-100 rounded p-1 text-[#7A7871] hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add New File Form */}
          <form onSubmit={handleAddFile} className="mt-4 space-y-2 border-t border-[#ECE9E0] pt-3 dark:border-[#232730]">
            <div className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8]">
              Add Multi-File Module
            </div>
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="src/helper.py"
              aria-label="New file path"
              className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            />
            <div className="flex gap-1.5">
              <select
                aria-label="New file language"
                value={newFileLang}
                onChange={(e) => setNewFileLang(e.target.value as CodeLanguage)}
                className="flex-1 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1.5 text-xs text-[#141413] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
              >
                {LANGUAGE_OPTIONS.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                aria-label="Create file"
                className="flex items-center justify-center rounded-lg border border-[#DDD9CE] px-2.5 py-1.5 text-xs font-medium text-[#141413] hover:bg-[#F3F1EC] dark:border-[#272D3A] dark:text-[#F4F5F7] dark:hover:bg-[#1E232E]"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>
        </section>

        {/* Center + Right: Editor & Sandbox Output / Repo Analysis */}
        <div className="lg:col-span-9 space-y-5">
          {/* Code Editor Card */}
          <div className="overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECE9E0] bg-[#F7F5EE] px-4 py-2.5 dark:border-[#232730] dark:bg-[#1A1E28]">
              <div className="flex items-center gap-2.5">
                <Code2 className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                <span className="font-mono text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                  {activeFile.path}
                </span>
                <span className="text-xs text-[#7A7871] dark:text-[#8E96A8]">
                  · {activeLangMeta?.runtimeNote}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <label htmlFor="active-code-lang" className="sr-only">
                  Active file language
                </label>
                <select
                  id="active-code-lang"
                  value={activeFile.language}
                  onChange={(e) => handleChangeLanguage(e.target.value as CodeLanguage)}
                  className="rounded-lg border border-[#DDD9CE] bg-white px-2.5 py-1 text-xs font-medium text-[#141413] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
                >
                  {LANGUAGE_OPTIONS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <textarea
              aria-label="Code editor"
              value={activeFile.content}
              onChange={(e) => handleUpdateCode(e.target.value)}
              spellCheck={false}
              rows={13}
              className="w-full resize-y bg-transparent p-4 font-mono text-[13px] leading-relaxed text-[#141413] focus:outline-none dark:text-[#EAECEF]"
            />

            {/* Coding Assistant Actions Bar */}
            <div className="flex flex-wrap items-center gap-2 border-t border-[#ECE9E0] bg-[#FAF9F6] px-4 py-2.5 dark:border-[#232730] dark:bg-[#12151C]">
              <span className="text-[11px] font-medium text-[#6B6962] dark:text-[#8E96A8] mr-1">
                Local Coding LLM:
              </span>
              <button
                type="button"
                onClick={() =>
                  sendTaskToCodingEngine(
                    'Debug & Error Analysis',
                    'Analyze any bugs, edge cases, or runtime errors and provide the corrected implementation.'
                  )
                }
                className="flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white px-2.5 py-1 text-xs font-medium text-[#3A3936] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#171B24] dark:text-[#D5DAE5]"
              >
                <Bug className="h-3 w-3" />
                <span>Debug</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  sendTaskToCodingEngine(
                    'Code Optimization',
                    'Optimize time/space complexity and code clarity while preserving exact behavior.'
                  )
                }
                className="flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white px-2.5 py-1 text-xs font-medium text-[#3A3936] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#171B24] dark:text-[#D5DAE5]"
              >
                <Wrench className="h-3 w-3" />
                <span>Optimize</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  sendTaskToCodingEngine(
                    'Unit Test Generation',
                    'Generate comprehensive unit tests covering normal cases, boundary inputs, and error conditions.'
                  )
                }
                className="flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white px-2.5 py-1 text-xs font-medium text-[#3A3936] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#171B24] dark:text-[#D5DAE5]"
              >
                <Sparkles className="h-3 w-3" />
                <span>Unit Tests</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  sendTaskToCodingEngine(
                    'Code Explanation',
                    'Explain the architecture, data flow, and complexity of this project concisely.'
                  )
                }
                className="flex items-center gap-1 rounded-md border border-[#DDD9CE] bg-white px-2.5 py-1 text-xs font-medium text-[#3A3936] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#171B24] dark:text-[#D5DAE5]"
              >
                <SendHorizontal className="h-3 w-3" />
                <span>Explain</span>
              </button>
            </div>
          </div>

          {/* Output & Repository Analysis Tabs */}
          <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <div className="flex items-center justify-between border-b border-[#ECE9E0] px-4 py-2 dark:border-[#232730]">
              <div role="tablist" aria-label="Sandbox output views" className="flex items-center gap-1">
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'sandbox'}
                  onClick={() => setRightTab('sandbox')}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    rightTab === 'sandbox'
                      ? 'bg-[#EEF2FF] text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                      : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0]'
                  }`}
                >
                  <Terminal className="h-3.5 w-3.5" />
                  <span>Sandbox Console</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={rightTab === 'repo'}
                  onClick={() => setRightTab('repo')}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                    rightTab === 'repo'
                      ? 'bg-[#EEF2FF] text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                      : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0]'
                  }`}
                >
                  <FolderTree className="h-3.5 w-3.5" />
                  <span>Repository Analysis ({repoReport.symbols.length} symbols)</span>
                </button>
              </div>

              {execResult && rightTab === 'sandbox' && (
                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[#6B6962] dark:text-[#8E96A8]">
                  <span>{execResult.runtime}</span>
                  <span aria-hidden="true">·</span>
                  <span>{execResult.durationMs} ms</span>
                  {execResult.exitCode !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          execResult.exitCode === 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }
                      >
                        exit {execResult.exitCode}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {rightTab === 'sandbox' ? (
              <div className="p-4 space-y-4">
                {htmlPreviewSrcDoc && (
                  <div className="space-y-2">
                    <div className="text-xs font-medium text-[#6B6962] dark:text-[#8E96A8]">
                      Isolated HTML/CSS Iframe Preview (no same-origin access)
                    </div>
                    <iframe
                      title="Sandboxed HTML/CSS Output"
                      sandbox="allow-scripts"
                      srcDoc={htmlPreviewSrcDoc}
                      className="h-56 w-full rounded-lg border border-[#E6E3DA] bg-white dark:border-[#272D3A]"
                    />
                  </div>
                )}

                {!execResult && !htmlPreviewSrcDoc ? (
                  <p className="py-6 text-center text-xs text-[#6B6962] dark:text-[#8E96A8]">
                    Click <strong>Run in Sandbox</strong> to execute {activeFile.path} in an isolated, stripped-environment runtime (4s timeout, no host env/network access).
                  </p>
                ) : execResult ? (
                  <div className="space-y-3">
                    {execResult.notice && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
                        {execResult.notice}
                      </div>
                    )}

                    {execResult.stdout && (
                      <div>
                        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-[#6B6962] dark:text-[#8E96A8]">
                          Standard Output
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 font-mono text-xs text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#E5E8EE]">
                          {execResult.stdout}
                        </pre>
                      </div>
                    )}

                    {execResult.stderr && (
                      <div>
                        <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-red-700 dark:text-red-400">
                          Standard Error / Guard Output
                        </div>
                        <pre className="max-h-48 overflow-auto rounded-lg border border-red-200 bg-red-50 p-3 font-mono text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
                          {execResult.stderr}
                        </pre>
                      </div>
                    )}

                    {execResult.sqlTables && execResult.sqlTables.length > 0 && (
                      <div className="space-y-3">
                        {execResult.sqlTables.map((tbl, tIdx) => (
                          <div key={tIdx} className="overflow-x-auto rounded-lg border border-[#E6E3DA] dark:border-[#232730]">
                            <table className="w-full text-left text-xs">
                              <thead className="border-b border-[#E6E3DA] bg-[#F7F5EE] font-mono text-[11px] text-[#5F5D57] dark:border-[#232730] dark:bg-[#1A1E28] dark:text-[#98A0B0]">
                                <tr>
                                  {tbl.columns.map((col) => (
                                    <th key={col} className="px-3 py-2 font-medium">
                                      {col}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#EFECE5] dark:divide-[#20242E]">
                                {tbl.rows.map((row, rIdx) => (
                                  <tr key={rIdx}>
                                    {row.map((cell, cIdx) => (
                                      <td
                                        key={cIdx}
                                        className="px-3 py-2 font-mono tabular-nums text-[#141413] dark:text-[#EAECEF]"
                                      >
                                        {cell === null ? 'NULL' : String(cell)}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {/* Summary Strip */}
                <div className="grid grid-cols-3 gap-3 rounded-lg border border-[#ECE9E0] bg-[#FAF9F6] p-3 text-xs dark:border-[#232730] dark:bg-[#0D0F12]">
                  <div>
                    <div className="text-[#6B6962] dark:text-[#8E96A8]">Files Indexed</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                      {repoReport.fileCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B6962] dark:text-[#8E96A8]">Total Lines</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                      {repoReport.totalLines}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#6B6962] dark:text-[#8E96A8]">Static Findings</div>
                    <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
                      {repoReport.findings.length}
                    </div>
                  </div>
                </div>

                {/* Extracted Symbols */}
                <div>
                  <div className="mb-2 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                    Extracted Symbols (Functions, Classes, SQL Tables)
                  </div>
                  <div className="divide-y divide-[#EFECE5] rounded-lg border border-[#E6E3DA] dark:divide-[#20242E] dark:border-[#232730]">
                    {repoReport.symbols.map((sym, idx) => (
                      <div key={idx} className="flex items-center justify-between px-3 py-2 text-xs">
                        <span className="font-mono font-medium text-[#141413] dark:text-[#F4F5F7]">
                          {sym.name}
                        </span>
                        <span className="text-[#6B6962] dark:text-[#8E96A8]">
                          {sym.kind} · {sym.file}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Static Checks */}
                <div>
                  <div className="mb-2 text-xs font-medium text-[#141413] dark:text-[#F4F5F7]">
                    Static Security &amp; Quality Checks
                  </div>
                  {repoReport.findings.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>No dynamic eval(), hardcoded secrets, or unresolved TODO markers detected.</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {repoReport.findings.map((f, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
                        >
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>
                            <strong>{f.file}:</strong> {f.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
