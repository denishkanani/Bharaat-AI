import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import * as esbuild from 'esbuild';
import type { CodeLanguage } from '../types/bharat.ts';

const execFileAsync = promisify(execFile);

const MAX_CODE_BYTES = 32 * 1024;
const SANDBOX_TIMEOUT_MS = 4000;
const MAX_OUTPUT_BYTES = 128 * 1024;

export interface SandboxExecutionResult {
  language: CodeLanguage;
  executed: boolean;
  runtime: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  sqlTables?: Array<{ columns: string[]; rows: Array<Array<string | number | null>> }>;
  notice?: string;
}

const DISALLOWED_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /\bchild_process\b/i, reason: 'Process spawning (child_process) is disabled in the isolated sandbox.' },
  { re: /\bprocess\.env\b/i, reason: 'Environment variable access is disabled in the isolated sandbox.' },
  { re: /\bimport\s+subprocess\b|\bfrom\s+subprocess\b/i, reason: 'subprocess module is disabled in the isolated sandbox.' },
  { re: /\bos\.(system|popen|exec|spawn|fork|environ)\b/i, reason: 'OS process/env calls are disabled in the isolated sandbox.' },
  { re: /\bimport\s+socket\b|\burllib\b|\bhttp\.client\b|\brequests\b/i, reason: 'Outbound network calls are disabled in the isolated sandbox.' },
  { re: /\brequire\s*\(\s*['"](fs|net|http|https|dgram|tls|cluster|worker_threads)['"]\s*\)/i, reason: 'Host filesystem and network modules are disabled in the isolated sandbox.' },
  { re: /\b(system|popen|fork|execv|execl)\s*\(/i, reason: 'System process calls are disabled in the C++ sandbox.' },
  { re: /\/etc\/|\/proc\/|\/root\/|\.\.\/\.\.\//i, reason: 'Host path traversal is disabled in the isolated sandbox.' },
];

function checkStaticSandboxGuards(language: CodeLanguage, code: string): string | null {
  if (language === 'html' || language === 'css' || language === 'sql') return null;
  for (const rule of DISALLOWED_PATTERNS) {
    if (rule.re.test(code)) {
      return rule.reason;
    }
  }
  return null;
}

function makeSanitizedEnv(sandboxDir: string): NodeJS.ProcessEnv {
  return {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: sandboxDir,
    TMPDIR: sandboxDir,
    PYTHONDONTWRITEBYTECODE: '1',
    NODE_OPTIONS: '--max-old-space-size=128',
  };
}

/**
 * Executes code in a short-lived, stripped-environment temp directory with strict timeouts.
 * Supports real execution for Python, JavaScript, TypeScript, C++, and in-memory SQL.
 */
export async function executeCodeInSandbox(
  language: CodeLanguage,
  code: string
): Promise<SandboxExecutionResult> {
  const start = Date.now();

  if (typeof code !== 'string' || code.trim().length === 0) {
    return {
      language,
      executed: false,
      runtime: 'validation',
      exitCode: 1,
      stdout: '',
      stderr: 'Code snippet cannot be empty.',
      durationMs: 0,
    };
  }

  if (Buffer.byteLength(code, 'utf8') > MAX_CODE_BYTES) {
    return {
      language,
      executed: false,
      runtime: 'validation',
      exitCode: 1,
      stdout: '',
      stderr: `Code exceeds sandbox limit of ${MAX_CODE_BYTES / 1024} KB.`,
      durationMs: 0,
    };
  }

  if (language === 'html' || language === 'css') {
    return {
      language,
      executed: true,
      runtime: 'Browser Sandboxed Iframe',
      exitCode: 0,
      stdout: 'Rendered client-side inside an isolated <iframe sandbox="allow-scripts"> preview.',
      stderr: '',
      durationMs: Date.now() - start,
    };
  }

  const guardError = checkStaticSandboxGuards(language, code);
  if (guardError) {
    return {
      language,
      executed: false,
      runtime: 'Sandbox Security Guard',
      exitCode: 1,
      stdout: '',
      stderr: guardError,
      durationMs: Date.now() - start,
    };
  }

  const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-sandbox-'));
  const env = makeSanitizedEnv(sandboxDir);

  try {
    if (language === 'python') {
      const scriptPath = path.join(sandboxDir, 'main.py');
      fs.writeFileSync(scriptPath, code, 'utf8');
      const { stdout, stderr } = await execFileAsync(
        '/usr/bin/python3',
        ['-I', '-B', scriptPath],
        { cwd: sandboxDir, env, timeout: SANDBOX_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES }
      );
      return {
        language,
        executed: true,
        runtime: 'Python 3 (Isolated -I)',
        exitCode: 0,
        stdout: stdout.trimEnd(),
        stderr: stderr.trimEnd(),
        durationMs: Date.now() - start,
      };
    }

    if (language === 'javascript' || language === 'typescript') {
      let runnableJs = code;
      if (language === 'typescript') {
        const transformed = await esbuild.transform(code, {
          loader: 'ts',
          format: 'cjs',
          target: 'node20',
        });
        runnableJs = transformed.code;
      }

      const scriptPath = path.join(sandboxDir, 'main.cjs');
      fs.writeFileSync(scriptPath, runnableJs, 'utf8');
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [scriptPath],
        { cwd: sandboxDir, env, timeout: SANDBOX_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES }
      );
      return {
        language,
        executed: true,
        runtime: language === 'typescript' ? 'esbuild + Node.js Sandbox' : 'Node.js Sandbox',
        exitCode: 0,
        stdout: stdout.trimEnd(),
        stderr: stderr.trimEnd(),
        durationMs: Date.now() - start,
      };
    }

    if (language === 'cpp') {
      const srcPath = path.join(sandboxDir, 'main.cpp');
      const binPath = path.join(sandboxDir, 'main_bin');
      fs.writeFileSync(srcPath, code, 'utf8');

      await execFileAsync(
        '/usr/bin/g++',
        ['-std=c++17', '-O2', '-Wall', srcPath, '-o', binPath],
        { cwd: sandboxDir, env, timeout: 8000, maxBuffer: MAX_OUTPUT_BYTES }
      );

      const { stdout, stderr } = await execFileAsync(
        binPath,
        [],
        { cwd: sandboxDir, env, timeout: SANDBOX_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES }
      );
      return {
        language,
        executed: true,
        runtime: 'g++ C++17 Isolated Binary',
        exitCode: 0,
        stdout: stdout.trimEnd(),
        stderr: stderr.trimEnd(),
        durationMs: Date.now() - start,
      };
    }

    if (language === 'sql') {
      const sqlPath = path.join(sandboxDir, 'query.sql');
      fs.writeFileSync(sqlPath, code, 'utf8');

      const runnerPy = path.join(sandboxDir, 'run_sql.py');
      const pyScript = `
import json, sqlite3, sys

with open(sys.argv[1], 'r', encoding='utf-8') as f:
    sql_text = f.read()

conn = sqlite3.connect(':memory:')
def authorizer(action, arg1, arg2, db_name, trigger_name):
    if action in (sqlite3.SQLITE_ATTACH, sqlite3.SQLITE_DETACH):
        return sqlite3.SQLITE_DENY
    return sqlite3.SQLITE_OK

conn.set_authorizer(authorizer)
cur = conn.cursor()
tables = []
statements = []
buf = []
for line in sql_text.splitlines():
    buf.append(line)
    candidate = "\\n".join(buf)
    if sqlite3.complete_statement(candidate):
        if candidate.strip():
            statements.append(candidate.strip())
        buf = []
if "\\n".join(buf).strip():
    statements.append("\\n".join(buf).strip())

for stmt in statements:
    cur.execute(stmt)
    if cur.description:
        cols = [d[0] for d in cur.description]
        rows = [list(r) for r in cur.fetchmany(100)]
        tables.append({"columns": cols, "rows": rows})

conn.commit()
print(json.dumps({"tables": tables, "statementsExecuted": len(statements)}))
`;
      fs.writeFileSync(runnerPy, pyScript, 'utf8');

      const { stdout, stderr } = await execFileAsync(
        '/usr/bin/python3',
        ['-I', '-B', runnerPy, sqlPath],
        { cwd: sandboxDir, env, timeout: SANDBOX_TIMEOUT_MS, maxBuffer: MAX_OUTPUT_BYTES }
      );

      const parsed = JSON.parse(stdout || '{"tables":[],"statementsExecuted":0}') as {
        tables: Array<{ columns: string[]; rows: Array<Array<string | number | null>> }>;
        statementsExecuted: number;
      };

      return {
        language,
        executed: true,
        runtime: 'SQLite3 In-Memory Sandbox',
        exitCode: 0,
        stdout: `Executed ${parsed.statementsExecuted} SQL statement(s) in an isolated in-memory database.`,
        stderr: stderr.trimEnd(),
        sqlTables: parsed.tables,
        durationMs: Date.now() - start,
      };
    }

    if (language === 'java' || language === 'csharp') {
      const missingTool = language === 'java' ? 'JDK (javac/java)' : '.NET SDK (dotnet)';
      return {
        language,
        executed: false,
        runtime: `${missingTool} not installed in host container`,
        exitCode: null,
        stdout: '',
        stderr: '',
        notice: `${missingTool} is not installed in this runtime container. Static analysis, repository inspection, and local LLM debugging/unit-test generation remain available; install ${missingTool} on your self-hosted machine to execute ${language.toUpperCase()} natively.`,
        durationMs: Date.now() - start,
      };
    }

    return {
      language,
      executed: false,
      runtime: 'Unsupported',
      exitCode: 1,
      stdout: '',
      stderr: `Unsupported language: ${language}`,
      durationMs: Date.now() - start,
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: number; killed?: boolean };
    const timedOut = Boolean(e?.killed);
    return {
      language,
      executed: true,
      runtime: language,
      exitCode: typeof e?.code === 'number' ? e.code : 1,
      stdout: (e?.stdout ?? '').trimEnd(),
      stderr: timedOut
        ? `Execution timed out after ${SANDBOX_TIMEOUT_MS}ms (sandbox resource limit).`
        : (e?.stderr || e?.message || 'Execution failed.').trimEnd(),
      durationMs: Date.now() - start,
    };
  } finally {
    try {
      fs.rmSync(sandboxDir, { recursive: true, force: true });
    } catch {
      // Best-effort cleanup
    }
  }
}
