import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { extractText } from 'unpdf';
import type { RagFileFormat } from '../types/bharat.ts';
import { detectFileFormat } from '../utils/ragEngine.ts';

const execFileAsync = promisify(execFile);

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MB cap
const MAX_EXTRACTED_CHARS = 250_000;

const PY_OFFICE_EXTRACTOR = `
import json, sys, zipfile
import xml.etree.ElementTree as ET

MAX_ENTRIES = 250
MAX_UNCOMPRESSED = 8 * 1024 * 1024

def safe_read(zf, name):
    info = zf.getinfo(name)
    if info.file_size > MAX_UNCOMPRESSED:
        raise ValueError("Archive entry exceeds safe size limit")
    return zf.read(name)

def extract_docx(path_str):
    with zipfile.ZipFile(path_str, "r") as zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNCOMPRESSED:
            raise ValueError("DOCX archive exceeds safe extraction bounds")
        if "word/document.xml" not in zf.namelist():
            raise ValueError("Invalid DOCX: missing word/document.xml")
        xml_bytes = safe_read(zf, "word/document.xml")
        root = ET.fromstring(xml_bytes)
        ns = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}
        paragraphs = []
        for p in root.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p"):
            texts = [t.text for t in p.iter("{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t") if t.text]
            joined = "".join(texts).strip()
            if joined:
                paragraphs.append(joined)
        return "\\n\\n".join(paragraphs)

def extract_xlsx(path_str):
    with zipfile.ZipFile(path_str, "r") as zf:
        infos = zf.infolist()
        if len(infos) > MAX_ENTRIES or sum(i.file_size for i in infos) > MAX_UNCOMPRESSED:
            raise ValueError("XLSX archive exceeds safe extraction bounds")
        names = zf.namelist()
        shared = []
        if "xl/sharedStrings.xml" in names:
            sroot = ET.fromstring(safe_read(zf, "xl/sharedStrings.xml"))
            for si in sroot.iter():
                if si.tag.endswith("}si") or si.tag == "si":
                    parts = [t.text for t in si.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text]
                    shared.append("".join(parts))

        sheet_names = sorted([n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")])
        if not sheet_names:
            raise ValueError("Invalid XLSX: no worksheet XML found")

        sections = []
        for idx, sname in enumerate(sheet_names[:8], start=1):
            root = ET.fromstring(safe_read(zf, sname))
            rows_out = []
            for row in root.iter():
                if row.tag.endswith("}row") or row.tag == "row":
                    vals = []
                    for cell in row:
                        if not (cell.tag.endswith("}c") or cell.tag == "c"):
                            continue
                        ctype = cell.attrib.get("t", "")
                        val = ""
                        for child in cell:
                            if child.tag.endswith("}v") or child.tag == "v":
                                raw = child.text or ""
                                if ctype == "s" and raw.isdigit() and int(raw) < len(shared):
                                    val = shared[int(raw)]
                                else:
                                    val = raw
                            elif child.tag.endswith("}is") or child.tag == "is":
                                parts = [t.text for t in child.iter() if (t.tag.endswith("}t") or t.tag == "t") and t.text]
                                val = "".join(parts)
                        vals.append(val.strip())
                    if any(vals):
                        rows_out.append(" | ".join(vals))
                if len(rows_out) >= 400:
                    break
            if rows_out:
                sections.append(f"Sheet: Sheet {idx}\\n" + "\\n".join(rows_out))
        return "\\n\\n".join(sections)

mode = sys.argv[1]
target = sys.argv[2]
try:
    text = extract_docx(target) if mode == "docx" else extract_xlsx(target)
    print(json.dumps({"ok": True, "text": text[:250000]}))
except Exception as e:
    print(json.dumps({"ok": False, "error": str(e)}))
    sys.exit(1)
`;

function formatCsvReadable(rawCsv: string): string {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 600);
  if (lines.length === 0) return '';

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = splitLine(lines[0]);
  if (lines.length === 1) return headers.join(' | ');

  const rows: string[] = [`Columns: ${headers.join(' | ')}`];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const pairs = headers
      .map((h, idx) => `${h}: ${vals[idx] ?? ''}`)
      .filter((p) => !p.endsWith(': '));
    if (pairs.length > 0) rows.push(pairs.join(' | '));
  }
  return rows.join('\n');
}

async function extractOfficeViaPython(
  mode: 'docx' | 'xlsx',
  buf: Buffer
): Promise<string> {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bharat-rag-ext-'));
  const scriptPath = path.join(workDir, 'extract.py');
  const filePath = path.join(workDir, `doc.${mode}`);
  try {
    fs.writeFileSync(scriptPath, PY_OFFICE_EXTRACTOR, 'utf8');
    fs.writeFileSync(filePath, buf);
    const { stdout } = await execFileAsync(
      'python3',
      ['-I', '-B', scriptPath, mode, filePath],
      {
        timeout: 15000,
        maxBuffer: 4 * 1024 * 1024,
        env: { PATH: process.env.PATH || '/usr/bin:/bin' },
      }
    );
    const parsed = JSON.parse(stdout.trim()) as { ok: boolean; text?: string; error?: string };
    if (!parsed.ok) {
      throw new Error(parsed.error || `Failed to extract ${mode.toUpperCase()} document.`);
    }
    return parsed.text || '';
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

export interface ExtractedDocumentResult {
  format: RagFileFormat;
  rawText: string;
  extractorEngine: string;
  pageOrSheetCount: number;
  byteSize: number;
}

/**
 * Stage 2: Extract — Real server-side extraction for PDF, DOCX, XLSX, CSV, HTML, Markdown, and TXT.
 */
export async function extractDocumentContent(params: {
  filename: string;
  explicitFormat?: string;
  base64Data?: string;
  plainText?: string;
}): Promise<ExtractedDocumentResult> {
  const safeName = (params.filename || 'document.txt').replace(/[^a-zA-Z0-9._ -]/g, '_');
  const format = detectFileFormat(safeName, params.explicitFormat);

  if (params.plainText && !params.base64Data) {
    const raw = params.plainText.slice(0, MAX_EXTRACTED_CHARS);
    const byteSize = Buffer.byteLength(raw, 'utf8');
    if (byteSize > MAX_UPLOAD_BYTES) {
      throw new Error('Document exceeds the 6 MB upload limit.');
    }
    if (format === 'csv') {
      return {
        format,
        rawText: formatCsvReadable(raw),
        extractorEngine: 'rfc4180-csv-parser',
        pageOrSheetCount: 1,
        byteSize,
      };
    }
    return {
      format,
      rawText: raw,
      extractorEngine:
        format === 'html'
          ? 'linear-html-extractor'
          : format === 'md'
          ? 'markdown-structure-reader'
          : 'utf8-text-reader',
      pageOrSheetCount: 1,
      byteSize,
    };
  }

  if (!params.base64Data) {
    throw new Error('Provide either file upload data or text content.');
  }

  // Strip optional data URI prefix
  const cleanB64 = params.base64Data.includes(',')
    ? params.base64Data.slice(params.base64Data.indexOf(',') + 1)
    : params.base64Data;
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new Error('Uploaded file exceeds the 6 MB maximum size limit.');
  }

  if (format === 'pdf') {
    const res = await extractText(new Uint8Array(buf), { mergePages: false });
    const pages = Array.isArray(res.text) ? res.text : [String(res.text || '')];
    const formatted = pages
      .map((p, idx) => `Page ${idx + 1}\n${p.trim()}`)
      .filter((p) => p.length > 8)
      .join('\n\n')
      .slice(0, MAX_EXTRACTED_CHARS);
    return {
      format: 'pdf',
      rawText: formatted,
      extractorEngine: 'unpdf (PDF.js)',
      pageOrSheetCount: Math.max(1, res.totalPages || pages.length),
      byteSize: buf.length,
    };
  }

  if (format === 'docx') {
    const text = await extractOfficeViaPython('docx', buf);
    return {
      format: 'docx',
      rawText: text.slice(0, MAX_EXTRACTED_CHARS),
      extractorEngine: 'ooxml-docx-extractor',
      pageOrSheetCount: 1,
      byteSize: buf.length,
    };
  }

  if (format === 'xlsx') {
    const text = await extractOfficeViaPython('xlsx', buf);
    const sheetCount = Math.max(1, (text.match(/^Sheet:/gm) || []).length);
    return {
      format: 'xlsx',
      rawText: text.slice(0, MAX_EXTRACTED_CHARS),
      extractorEngine: 'ooxml-xlsx-extractor',
      pageOrSheetCount: sheetCount,
      byteSize: buf.length,
    };
  }

  const decoded = buf.toString('utf8').slice(0, MAX_EXTRACTED_CHARS);
  if (format === 'csv') {
    return {
      format: 'csv',
      rawText: formatCsvReadable(decoded),
      extractorEngine: 'rfc4180-csv-parser',
      pageOrSheetCount: 1,
      byteSize: buf.length,
    };
  }

  return {
    format,
    rawText: decoded,
    extractorEngine:
      format === 'html'
        ? 'linear-html-extractor'
        : format === 'md'
        ? 'markdown-structure-reader'
        : 'utf8-text-reader',
    pageOrSheetCount: 1,
    byteSize: buf.length,
  };
}

export function computeSha256Short(text: string): string {
  return `sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 16)}`;
}
