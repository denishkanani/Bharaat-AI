import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Database,
  Download,
  FileUp,
  FolderPlus,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  KnowledgeDocument,
  RagChunkRecord,
  RagChunkStrategy,
  RagDocumentRecord,
  RagEmbeddingModelId,
  RagFileFormat,
  RagKnowledgeBase,
  RagPipelineRunResult,
  RagPipelineStageMetric,
  RagQueryLogItem,
  RagRerankerModelId,
  RagSearchMode,
  RagVectorBackend,
  RagVisibility,
} from '../types/bharat';
import { useAuth } from '../contexts/AuthContext';
import {
  SUPPORTED_RAG_FORMATS,
  chunkStructuredText,
  cleanExtractedText,
  computeLocalSemanticVector,
  generatePythonRagStackScript,
  getStarterRagDocuments,
} from '../utils/ragEngine';
import { computeDeterministicHash } from '../utils/trainingCore';
import {
  createKnowledgeBaseApi,
  deleteKnowledgeBaseApi,
  deleteRagDocumentApi,
  extractLocalRagFileApi,
  fetchRagStateApi,
  runLocalRagQueryApi,
  runRagQueryApi,
  updateRagDocumentPermissionsApi,
  uploadRagDocumentApi,
} from '../services/api';
import { RagRunResultsPanel, RagStageStepper } from './RagPipelinePanel';

interface KnowledgeVaultViewProps {
  documents: KnowledgeDocument[];
  onAddDocument: (doc: KnowledgeDocument) => void;
  onUpdateDocument: (doc: KnowledgeDocument) => void;
  onDeleteDocument: (id: string) => void;
  onAskWithVault: (query: string) => void;
}

type RagTab = 'retrieve' | 'upload' | 'kbs' | 'export';

interface LocalWorkspaceSeed {
  kbs: RagKnowledgeBase[];
  docs: RagDocumentRecord[];
  chunks: RagChunkRecord[];
}

function buildInitialLocalWorkspace(): LocalWorkspaceSeed {
  const defaultKb: RagKnowledgeBase = {
    id: 1,
    ownerUid: 'local-architect',
    name: 'Bharat AI Sovereign Docs',
    description:
      'Multi-format workspace corpus demonstrating Hybrid RRF, BGE reranking, metadata filters, and document permissions.',
    embeddingModel: 'BAAI/bge-base-en-v1.5',
    vectorBackend: 'faiss_hnsw',
    rerankerModel: 'BAAI/bge-reranker-v2-m3',
    defaultVisibility: 'private',
    documentCount: 3,
    chunkCount: 0,
    createdAt: new Date().toISOString(),
  };

  const starters = getStarterRagDocuments();
  const docs: RagDocumentRecord[] = [];
  const chunks: RagChunkRecord[] = [];
  let chunkCounter = 1;

  starters.forEach((s, idx) => {
    const docId = idx + 1;
    const { cleaned } = cleanExtractedText(s.rawContent, s.fileFormat);
    const drafts = chunkStructuredText(cleaned, {
      chunkSizeChars: 540,
      overlapChars: 80,
      strategy: 'recursive_semantic',
    });

    docs.push({
      id: docId,
      kbId: 1,
      ownerUid: 'local-architect',
      ownerEmail: 'architect@bharat.ai',
      title: s.title,
      filename: s.filename,
      fileFormat: s.fileFormat,
      category: s.category,
      department: s.department,
      tags: s.tags,
      visibility: s.visibility,
      allowedEmails: s.allowedEmails,
      rawCharCount: s.rawContent.length,
      cleanCharCount: cleaned.length,
      chunkCount: drafts.length,
      contentHash: computeDeterministicHash(cleaned),
      embeddingModel: 'BAAI/bge-base-en-v1.5',
      embeddingDim: 128,
      indexStatus: 'indexed',
      createdAt: new Date().toISOString(),
    });

    drafts.forEach((d) => {
      chunks.push({
        id: `local-c-${chunkCounter++}`,
        documentId: docId,
        kbId: 1,
        docTitle: s.title,
        filename: s.filename,
        fileFormat: s.fileFormat,
        category: s.category,
        department: s.department,
        tags: s.tags,
        visibility: s.visibility,
        ownerUid: 'local-architect',
        ownerEmail: 'architect@bharat.ai',
        allowedEmails: s.allowedEmails,
        chunkIndex: d.chunkIndex,
        content: d.content,
        tokenCount: d.tokenCount,
        pageOrSection: d.pageOrSection,
        embedding: computeLocalSemanticVector(d.content, 128),
        embeddingProvider: 'local_dense_fallback (BAAI/bge-base-en-v1.5)',
      });
    });
  });

  defaultKb.chunkCount = chunks.length;
  return { kbs: [defaultKb], docs, chunks };
}

function downloadTextFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const SIMULATED_PRINCIPALS = [
  { id: 'owner', label: 'Owner (architect@bharat.ai)', uid: 'local-architect', email: 'architect@bharat.ai' },
  { id: 'org', label: 'Org Colleague (dev@bharat.ai)', uid: 'local-dev', email: 'dev@bharat.ai' },
  { id: 'finance', label: 'Finance Invited (finance-lead@bharat.ai)', uid: 'local-fin', email: 'finance-lead@bharat.ai' },
  { id: 'guest', label: 'External Guest (public only)', uid: null, email: null },
] as const;

export function KnowledgeVaultView({
  onAddDocument,
  onAskWithVault,
}: KnowledgeVaultViewProps) {
  const { user, authError, signInWithGoogle, signOutUser, getIdToken } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const initialLocal = useMemo(() => buildInitialLocalWorkspace(), []);
  const [activeTab, setActiveTab] = useState<RagTab>('retrieve');

  // Knowledge Bases, Documents, Chunks & Query History (PostgreSQL when signed in, local session otherwise)
  const [knowledgeBases, setKnowledgeBases] = useState<RagKnowledgeBase[]>(initialLocal.kbs);
  const [ragDocs, setRagDocs] = useState<RagDocumentRecord[]>(initialLocal.docs);
  const [localChunks, setLocalChunks] = useState<RagChunkRecord[]>(initialLocal.chunks);
  const [queryLogs, setQueryLogs] = useState<RagQueryLogItem[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceNotice, setWorkspaceNotice] = useState<string | null>(null);

  // Retrieve, Rerank & Verify state
  const [query, setQuery] = useState(
    'How does Bharat AI combine vector search, BM25, and BGE reranking?'
  );
  const [searchMode, setSearchMode] = useState<RagSearchMode>('hybrid');
  const [rerankerEnabled, setRerankerEnabled] = useState(true);
  const [topK, setTopK] = useState(6);
  const [maxContextTokens, setMaxContextTokens] = useState(1200);
  const [hybridAlpha, setHybridAlpha] = useState(0.6);
  const [filterKbId, setFilterKbId] = useState<number | 'all'>('all');
  const [filterFormat, setFilterFormat] = useState<RagFileFormat | 'all'>('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterDepartment, setFilterDepartment] = useState('all');
  const [filterVisibility, setFilterVisibility] = useState<RagVisibility | 'all'>('all');
  const [filterTag, setFilterTag] = useState('');
  const [simPrincipalId, setSimPrincipalId] = useState<(typeof SIMULATED_PRINCIPALS)[number]['id']>('owner');
  const [runningQuery, setRunningQuery] = useState(false);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [pipelineResult, setPipelineResult] = useState<RagPipelineRunResult | null>(null);

  // Upload & Ingest state
  const [uploadKbId, setUploadKbId] = useState<number>(1);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadFilename, setUploadFilename] = useState('engineering_runbook.md');
  const [uploadFormat, setUploadFormat] = useState<RagFileFormat>('md');
  const [uploadPlainText, setUploadPlainText] = useState('');
  const [uploadBase64, setUploadBase64] = useState<string | null>(null);
  const [uploadCategory, setUploadCategory] = useState('Technical Spec');
  const [uploadDepartment, setUploadDepartment] = useState('Engineering');
  const [uploadTagsInput, setUploadTagsInput] = useState('rag, architecture, production');
  const [uploadVisibility, setUploadVisibility] = useState<RagVisibility>('organization');
  const [uploadAllowedEmails, setUploadAllowedEmails] = useState('');
  const [chunkStrategy, setChunkStrategy] = useState<RagChunkStrategy>('recursive_semantic');
  const [chunkSize, setChunkSize] = useState(620);
  const [chunkOverlap, setChunkOverlap] = useState(100);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [lastIngestStages, setLastIngestStages] = useState<RagPipelineStageMetric[] | null>(null);

  // Create KB state
  const [newKbName, setNewKbName] = useState('');
  const [newKbDesc, setNewKbDesc] = useState('');
  const [newKbEmbedder, setNewKbEmbedder] = useState<RagEmbeddingModelId>('BAAI/bge-base-en-v1.5');
  const [newKbVectorBackend, setNewKbVectorBackend] = useState<RagVectorBackend>('faiss_hnsw');
  const [newKbReranker, setNewKbReranker] = useState<RagRerankerModelId>('BAAI/bge-reranker-v2-m3');
  const [newKbDefaultVis, setNewKbDefaultVis] = useState<RagVisibility>('private');
  const [creatingKb, setCreatingKb] = useState(false);

  // Load PostgreSQL workspace automatically when signed in with Google
  const syncSignedInState = async () => {
    const token = await getIdToken();
    if (!token) return;
    setLoadingWorkspace(true);
    setWorkspaceNotice(null);
    try {
      const state = await fetchRagStateApi(token);
      setKnowledgeBases(state.knowledgeBases);
      setRagDocs(state.documents);
      setQueryLogs(state.queryLogs);
      if (state.knowledgeBases[0]) {
        setUploadKbId(state.knowledgeBases[0].id);
      }
    } catch (err) {
      setWorkspaceNotice(
        err instanceof Error ? err.message : 'Unable to load saved knowledge bases.'
      );
    } finally {
      setLoadingWorkspace(false);
    }
  };

  useEffect(() => {
    if (user) {
      void syncSignedInState();
    } else {
      setKnowledgeBases(initialLocal.kbs);
      setRagDocs(initialLocal.docs);
      setLocalChunks(initialLocal.chunks);
      setQueryLogs([]);
      setUploadKbId(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const activeKb = useMemo(
    () =>
      knowledgeBases.find((k) => k.id === (filterKbId === 'all' ? uploadKbId : filterKbId)) ??
      knowledgeBases[0],
    [knowledgeBases, filterKbId, uploadKbId]
  );

  const uniqueCategories = useMemo(
    () => Array.from(new Set(ragDocs.map((d) => d.category))).sort(),
    [ragDocs]
  );
  const uniqueDepartments = useMemo(
    () => Array.from(new Set(ragDocs.map((d) => d.department))).sort(),
    [ragDocs]
  );

  const handleFilePickerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      setUploadError('File exceeds 6 MB maximum upload limit.');
      return;
    }

    const ext = (file.name.split('.').pop() || 'txt').toLowerCase();
    const detected: RagFileFormat =
      ext === 'markdown'
        ? 'md'
        : ext === 'htm'
        ? 'html'
        : (SUPPORTED_RAG_FORMATS as string[]).includes(ext)
        ? (ext as RagFileFormat)
        : 'txt';

    setUploadFilename(file.name);
    setUploadFormat(detected);
    setUploadTitle(file.name.replace(/\.[^.]+$/, ''));
    setUploadError(null);

    if (detected === 'pdf' || detected === 'docx' || detected === 'xlsx') {
      const reader = new FileReader();
      reader.onload = () => {
        setUploadBase64(typeof reader.result === 'string' ? reader.result : null);
        setUploadPlainText(`[Binary ${detected.toUpperCase()} file loaded: ${file.name} (${(file.size / 1024).toFixed(1)} KB) — ready for server-side extraction]`);
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        setUploadBase64(null);
        setUploadPlainText(typeof reader.result === 'string' ? reader.result : '');
      };
      reader.readAsText(file);
    }
  };

  const handleIngestDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    setLastIngestStages(null);

    if (!uploadBase64 && uploadPlainText.trim().length < 20) {
      setUploadError('Upload a file (PDF, DOCX, XLSX, CSV, HTML, MD, TXT) or paste at least 20 characters.');
      return;
    }

    setUploading(true);
    const tags = uploadTagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const allowedEmails = uploadAllowedEmails
      .split(',')
      .map((em) => em.trim().toLowerCase())
      .filter((em) => em.includes('@'));

    try {
      const token = await getIdToken();
      if (user && token) {
        const res = await uploadRagDocumentApi(token, {
          kbId: uploadKbId,
          title: uploadTitle.trim() || undefined,
          filename: uploadFilename.trim() || `document.${uploadFormat}`,
          fileFormat: uploadFormat,
          base64Data: uploadBase64 || undefined,
          plainText: uploadBase64 ? undefined : uploadPlainText,
          category: uploadCategory,
          department: uploadDepartment,
          tags,
          visibility: uploadVisibility,
          allowedEmails,
          chunkSizeChars: chunkSize,
          overlapChars: chunkOverlap,
          chunkStrategy,
        });
        setLastIngestStages(res.stages);
        setWorkspaceNotice(
          `Ingested "${res.document.title}" (${res.document.fileFormat.toUpperCase()}, ${res.document.chunkCount} ${res.document.chunkCount === 1 ? 'chunk' : 'chunks'}).`
        );
        await syncSignedInState();
      } else {
        // Real server-side multi-format extraction & chunking for local session mode
        const preview = await extractLocalRagFileApi({
          filename: uploadFilename.trim() || `document.${uploadFormat}`,
          fileFormat: uploadFormat,
          base64Data: uploadBase64 || undefined,
          plainText: uploadBase64 ? undefined : uploadPlainText,
          embeddingModel: activeKb?.embeddingModel || 'BAAI/bge-base-en-v1.5',
          chunkSizeChars: chunkSize,
          overlapChars: chunkOverlap,
          chunkStrategy,
        });

        const nextDocId = Math.max(0, ...ragDocs.map((d) => d.id)) + 1;
        const cleanTitle =
          uploadTitle.trim() || uploadFilename.replace(/\.[^.]+$/, '') || 'Uploaded Document';

        const newDoc: RagDocumentRecord = {
          id: nextDocId,
          kbId: uploadKbId,
          ownerUid: 'local-architect',
          ownerEmail: 'architect@bharat.ai',
          title: cleanTitle,
          filename: uploadFilename.trim() || `document.${preview.format}`,
          fileFormat: preview.format,
          category: uploadCategory,
          department: uploadDepartment,
          tags,
          visibility: uploadVisibility,
          allowedEmails,
          rawCharCount: preview.rawCharCount,
          cleanCharCount: preview.cleanCharCount,
          chunkCount: preview.chunks.length,
          contentHash: preview.contentHash,
          embeddingModel: activeKb?.embeddingModel || 'BAAI/bge-base-en-v1.5',
          embeddingDim: preview.embeddingDim,
          indexStatus: 'indexed',
          createdAt: new Date().toISOString(),
        };

        const newChunks: RagChunkRecord[] = preview.chunks.map((c) => ({
          id: `local-c-${nextDocId}-${c.chunkIndex}`,
          documentId: nextDocId,
          kbId: uploadKbId,
          docTitle: cleanTitle,
          filename: newDoc.filename,
          fileFormat: preview.format,
          category: uploadCategory,
          department: uploadDepartment,
          tags,
          visibility: uploadVisibility,
          ownerUid: 'local-architect',
          ownerEmail: 'architect@bharat.ai',
          allowedEmails,
          chunkIndex: c.chunkIndex,
          content: c.content,
          tokenCount: c.tokenCount,
          pageOrSection: c.pageOrSection,
          embedding: c.embedding,
          embeddingProvider: preview.embeddingProvider,
        }));

        setRagDocs((prev) => [newDoc, ...prev]);
        setLocalChunks((prev) => [...newChunks, ...prev]);
        setKnowledgeBases((prev) =>
          prev.map((kb) =>
            kb.id === uploadKbId
              ? {
                  ...kb,
                  documentCount: (kb.documentCount ?? 0) + 1,
                  chunkCount: (kb.chunkCount ?? 0) + newChunks.length,
                }
              : kb
          )
        );
        setLastIngestStages(preview.stages);
        setWorkspaceNotice(
          `Extracted & indexed "${cleanTitle}" (${preview.format.toUpperCase()}, ${newChunks.length} ${newChunks.length === 1 ? 'chunk' : 'chunks'}). Sign in with Google to save permanently across sessions.`
        );

        // Also sync into Bharat AI Chat Knowledge Vault
        onAddDocument({
          id: `rag-doc-${nextDocId}`,
          title: cleanTitle,
          category: uploadCategory,
          content: preview.cleanedContent,
          charCount: preview.cleanCharCount,
          chunkCount: newChunks.length,
          embeddingStatus: 'indexed',
          createdAt: Date.now(),
          chunks: preview.chunks.map((c) => ({
            id: `rag-doc-${nextDocId}-c-${c.chunkIndex}`,
            docId: `rag-doc-${nextDocId}`,
            docTitle: cleanTitle,
            index: c.chunkIndex,
            text: c.content,
            embedding: c.embedding,
          })),
        });
      }

      setUploadTitle('');
      setUploadPlainText('');
      setUploadBase64(null);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Document ingestion failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRunRagQuery = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!query.trim()) return;
    setRunningQuery(true);
    setQueryError(null);

    const filter = {
      kbId: filterKbId === 'all' ? undefined : filterKbId,
      fileFormats: filterFormat === 'all' ? undefined : [filterFormat],
      category: filterCategory,
      department: filterDepartment,
      visibility: filterVisibility,
      tag: filterTag.trim() || undefined,
    };

    try {
      const token = await getIdToken();
      if (user && token) {
        const result = await runRagQueryApi(token, {
          query: query.trim(),
          filter,
          searchMode,
          topK,
          rerankerEnabled,
          maxContextTokens,
          hybridAlpha,
        });
        setPipelineResult(result);
        void syncSignedInState();
      } else {
        const sim =
          SIMULATED_PRINCIPALS.find((p) => p.id === simPrincipalId) ?? SIMULATED_PRINCIPALS[0];
        const result = await runLocalRagQueryApi({
          query: query.trim(),
          chunks: localChunks,
          principal: { uid: sim.uid, email: sim.email },
          filter,
          searchMode,
          topK,
          rerankerEnabled,
          rerankerModel: activeKb?.rerankerModel || 'BAAI/bge-reranker-v2-m3',
          embeddingModel: activeKb?.embeddingModel || 'BAAI/bge-base-en-v1.5',
          vectorBackend: activeKb?.vectorBackend || 'faiss_hnsw',
          maxContextTokens,
          hybridAlpha,
        });
        setPipelineResult(result);
      }
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : 'RAG pipeline execution failed.');
    } finally {
      setRunningQuery(false);
    }
  };

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreatingKb(true);
    try {
      const token = await getIdToken();
      if (user && token) {
        const kb = await createKnowledgeBaseApi(token, {
          name: newKbName.trim(),
          description: newKbDesc.trim(),
          embeddingModel: newKbEmbedder,
          vectorBackend: newKbVectorBackend,
          rerankerModel: newKbReranker,
          defaultVisibility: newKbDefaultVis,
        });
        setKnowledgeBases((prev) => [kb, ...prev]);
        setUploadKbId(kb.id);
      } else {
        const nextId = Math.max(0, ...knowledgeBases.map((k) => k.id)) + 1;
        const kb: RagKnowledgeBase = {
          id: nextId,
          ownerUid: 'local-architect',
          name: newKbName.trim(),
          description: newKbDesc.trim(),
          embeddingModel: newKbEmbedder,
          vectorBackend: newKbVectorBackend,
          rerankerModel: newKbReranker,
          defaultVisibility: newKbDefaultVis,
          documentCount: 0,
          chunkCount: 0,
          createdAt: new Date().toISOString(),
        };
        setKnowledgeBases((prev) => [kb, ...prev]);
        setUploadKbId(kb.id);
      }
      setNewKbName('');
      setNewKbDesc('');
    } finally {
      setCreatingKb(false);
    }
  };

  const handleDeleteKb = async (kbId: number) => {
    const token = await getIdToken();
    if (user && token) {
      await deleteKnowledgeBaseApi(token, kbId);
      await syncSignedInState();
    } else {
      setKnowledgeBases((prev) => prev.filter((k) => k.id !== kbId));
      setRagDocs((prev) => prev.filter((d) => d.kbId !== kbId));
      setLocalChunks((prev) => prev.filter((c) => c.kbId !== kbId));
    }
  };

  const handleUpdatePermission = async (
    doc: RagDocumentRecord,
    nextVisibility: RagVisibility,
    nextEmailsCsv?: string
  ) => {
    const allowedEmails =
      nextEmailsCsv !== undefined
        ? nextEmailsCsv
            .split(',')
            .map((e) => e.trim().toLowerCase())
            .filter((e) => e.includes('@'))
        : doc.allowedEmails;

    const token = await getIdToken();
    if (user && token) {
      const updated = await updateRagDocumentPermissionsApi(token, doc.id, {
        visibility: nextVisibility,
        allowedEmails,
      });
      setRagDocs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    } else {
      setRagDocs((prev) =>
        prev.map((d) =>
          d.id === doc.id ? { ...d, visibility: nextVisibility, allowedEmails } : d
        )
      );
      setLocalChunks((prev) =>
        prev.map((c) =>
          c.documentId === doc.id ? { ...c, visibility: nextVisibility, allowedEmails } : c
        )
      );
    }
  };

  const handleDeleteRagDoc = async (docId: number) => {
    const token = await getIdToken();
    if (user && token) {
      await deleteRagDocumentApi(token, docId);
      await syncSignedInState();
    } else {
      setRagDocs((prev) => prev.filter((d) => d.id !== docId));
      setLocalChunks((prev) => prev.filter((c) => c.documentId !== docId));
    }
  };

  const pythonStackCode = useMemo(
    () =>
      generatePythonRagStackScript({
        kbName: activeKb?.name || 'Bharat AI Sovereign Docs',
        embeddingModel: activeKb?.embeddingModel || 'BAAI/bge-base-en-v1.5',
        vectorBackend: activeKb?.vectorBackend || 'faiss_hnsw',
        rerankerModel: activeKb?.rerankerModel || 'BAAI/bge-reranker-v2-m3',
      }),
    [activeKb]
  );

  const totalChunksCount = useMemo(
    () => ragDocs.reduce((sum, d) => sum + d.chunkCount, 0),
    [ragDocs]
  );

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-8">
      {/* Header Row with Google Sign-In for Persistent Multi-User Knowledge Bases */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7]">
            RAG &amp; Knowledge Engine
          </h1>
          <p className="mt-1 text-sm text-[#5F5D57] dark:text-[#98A0B0]">
            10-stage pipeline (Upload → Extract → Clean → Chunk → Embed → Index → Retrieve → Rerank → Generate → Verify) across PDF, DOCX, TXT, CSV, XLSX, Markdown, and HTML.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user ? (
            <div className="flex items-center gap-2 rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]">
              <span className="max-w-[180px] truncate font-medium text-[#141413] dark:text-[#F4F5F7]">
                {user.email}
              </span>
              <button
                type="button"
                onClick={() => void signOutUser()}
                className="inline-flex items-center gap-1 text-[#5F5D57] hover:text-red-600 dark:text-[#98A0B0]"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2340BE] dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </div>

      {authError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          {authError}
        </div>
      )}

      {workspaceNotice && (
        <div
          role="status"
          className="rounded-lg border border-[#DDD9CE] bg-[#F3F1EC] px-3.5 py-2.5 text-xs text-[#3A3936] dark:border-[#272D3A] dark:bg-[#191D26] dark:text-[#CBD2E1]"
        >
          {workspaceNotice}
        </div>
      )}

      {/* Compact Stack & Inventory KPI Strip */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#E6E3DA] bg-[#E6E3DA] sm:grid-cols-4 dark:border-[#232730] dark:bg-[#232730]">
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Knowledge Bases</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {loadingWorkspace ? '…' : knowledgeBases.length}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Indexed Documents</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#141413] dark:text-[#F4F5F7]">
            {ragDocs.length}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Embedded Chunks</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-[#2D4FE0] dark:text-[#7B97FF]">
            {totalChunksCount}
          </div>
        </div>
        <div className="bg-[#FFFFFF] px-4 py-3 dark:bg-[#15181E]">
          <div className="text-[11px] text-[#6B6962] dark:text-[#8E96A8]">Supported Formats</div>
          <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 font-mono text-[11px] font-semibold text-[#141413] dark:text-[#F4F5F7]">
            {SUPPORTED_RAG_FORMATS.map((fmt) => (
              <span key={fmt}>{fmt.toUpperCase()}</span>
            ))}
          </div>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div
        role="tablist"
        aria-label="RAG and Knowledge Engine sections"
        className="flex flex-wrap items-center gap-1 rounded-lg bg-[#EFECE5] p-1 dark:bg-[#171B24]"
      >
        {(
          [
            { id: 'retrieve' as const, label: 'Retrieve, Rerank & Verify', icon: Search },
            { id: 'upload' as const, label: 'Upload & Ingest (7 Formats)', icon: Upload },
            {
              id: 'kbs' as const,
              label: `Knowledge Bases & Permissions (${ragDocs.length})`,
              icon: Shield,
            },
            { id: 'export' as const, label: 'BGE / FAISS / Chroma / PG Code', icon: Code2 },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white text-[#141413] shadow-2xs dark:bg-[#272D3B] dark:text-white'
                  : 'text-[#5F5D57] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RETRIEVE, RERANK & VERIFY */}
      {activeTab === 'retrieve' && (
        <div className="space-y-5">
          <form
            onSubmit={handleRunRagQuery}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            {/* Query Bar */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A7871]" />
                <input
                  type="text"
                  aria-label="RAG pipeline query"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Ask a question across your indexed documents..."
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] py-2.5 pl-9 pr-3 text-xs text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                />
              </div>
              <button
                type="submit"
                disabled={runningQuery || !query.trim()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12] whitespace-nowrap"
              >
                {runningQuery ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Search className="h-3.5 w-3.5" />
                )}
                <span>{runningQuery ? 'Running 10-Stage Pipeline...' : 'Run RAG Pipeline'}</span>
              </button>
            </div>

            {/* Quick Sample Queries */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#6B6962] dark:text-[#8E96A8]">Try:</span>
              {[
                'How does Bharat AI combine vector search, BM25, and BGE reranking?',
                'What are the compliance controls for access control and auditability?',
                'What is the Q4 GPU cluster procurement budget?',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setQuery(sample)}
                  className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-2 py-0.5 text-[#4B4A46] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#B1B7C4]"
                >
                  {sample}
                </button>
              ))}
            </div>

            {/* Retrieval, Reranker & Context Controls */}
            <div className="grid gap-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 sm:grid-cols-2 lg:grid-cols-5 dark:border-[#232730] dark:bg-[#0D0F12]">
              <div>
                <label htmlFor="rag-mode" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Search Mode
                </label>
                <select
                  id="rag-mode"
                  value={searchMode}
                  onChange={(e) => setSearchMode(e.target.value as RagSearchMode)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                >
                  <option value="hybrid">Hybrid (Vector + BM25 RRF)</option>
                  <option value="vector">Vector Dense (BGE/E5)</option>
                  <option value="lexical">Lexical BM25 Only</option>
                </select>
              </div>

              <div>
                <label htmlFor="rag-topk" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Top-K Passages
                </label>
                <input
                  id="rag-topk"
                  type="number"
                  min={1}
                  max={20}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value) || 6)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>

              <div>
                <label htmlFor="rag-ctx" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Context Token Budget
                </label>
                <input
                  id="rag-ctx"
                  type="number"
                  min={200}
                  max={8000}
                  step={100}
                  value={maxContextTokens}
                  onChange={(e) => setMaxContextTokens(Number(e.target.value) || 1200)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>

              <div>
                <label htmlFor="rag-alpha" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Vector Weight (α = {hybridAlpha.toFixed(1)})
                </label>
                <input
                  id="rag-alpha"
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={hybridAlpha}
                  onChange={(e) => setHybridAlpha(Number(e.target.value))}
                  className="mt-2 w-full accent-[#2D4FE0]"
                />
              </div>

              <div className="flex flex-col justify-between">
                <span className="text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Optional Reranker
                </span>
                <label className="mt-1 inline-flex items-center gap-2 text-xs text-[#141413] dark:text-[#F4F5F7]">
                  <input
                    type="checkbox"
                    checked={rerankerEnabled}
                    onChange={(e) => setRerankerEnabled(e.target.checked)}
                  />
                  <span>Enable Cross-Encoder</span>
                </label>
              </div>
            </div>

            {/* Metadata Filtering & Permission Context Bar */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#5F5D57] dark:text-[#98A0B0]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Metadata Filters &amp; Access Context</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <select
                  aria-label="Filter by knowledge base"
                  value={filterKbId}
                  onChange={(e) =>
                    setFilterKbId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="all">All KBs</option>
                  {knowledgeBases.map((kb) => (
                    <option key={kb.id} value={kb.id}>
                      {kb.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by file format"
                  value={filterFormat}
                  onChange={(e) => setFilterFormat(e.target.value as RagFileFormat | 'all')}
                  className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="all">All Formats</option>
                  {SUPPORTED_RAG_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      .{f.toUpperCase()}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by category"
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="all">All Categories</option>
                  {uniqueCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by department"
                  value={filterDepartment}
                  onChange={(e) => setFilterDepartment(e.target.value)}
                  className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="all">All Departments</option>
                  {uniqueDepartments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by document visibility"
                  value={filterVisibility}
                  onChange={(e) => setFilterVisibility(e.target.value as RagVisibility | 'all')}
                  className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="all">All Visibility</option>
                  <option value="public">Public</option>
                  <option value="organization">Organization</option>
                  <option value="private">Private</option>
                  <option value="restricted">Restricted</option>
                </select>

                {!user ? (
                  <select
                    aria-label="Simulate user access principal"
                    value={simPrincipalId}
                    onChange={(e) =>
                      setSimPrincipalId(
                        e.target.value as (typeof SIMULATED_PRINCIPALS)[number]['id']
                      )
                    }
                    className="rounded-md border border-[#2D4FE0]/50 bg-[#2D4FE0]/[0.04] px-2.5 py-1.5 text-xs font-medium text-[#141413] dark:border-[#5B7CFA]/50 dark:bg-[#5B7CFA]/[0.08] dark:text-[#F4F5F7]"
                  >
                    {SIMULATED_PRINCIPALS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    aria-label="Filter by tag"
                    value={filterTag}
                    onChange={(e) => setFilterTag(e.target.value)}
                    placeholder="Filter tag..."
                    className="rounded-md border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                  />
                )}
              </div>
            </div>

            {queryError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
              >
                {queryError}
              </div>
            )}
          </form>

          {pipelineResult && (
            <RagRunResultsPanel result={pipelineResult} onSendToChat={onAskWithVault} />
          )}

          {queryLogs.length > 0 && (
            <div className="rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]">
              <div className="mb-2 text-xs font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Recent Query Audit History
              </div>
              <div className="divide-y divide-[#E6E3DA] text-xs dark:divide-[#232730]">
                {queryLogs.slice(0, 5).map((log) => (
                  <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="truncate text-[#141413] dark:text-[#F4F5F7]">
                      {log.queryText}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                      {log.searchMode} · {log.citationsCount} cites · {log.verificationScore}% verified · {log.latencyMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: UPLOAD & INGEST (7 FORMATS) */}
      {activeTab === 'upload' && (
        <div className="space-y-5">
          <form
            onSubmit={handleIngestDocument}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  Multi-Format Document Ingestion
                </h2>
                <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                  Upload PDF, DOCX, TXT, CSV, XLSX, Markdown, or HTML — runs Upload → Extract → Clean → Chunk → Embed → Index.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,.txt,.csv,.xlsx,.md,.markdown,.html,.htm"
                  onChange={handleFilePickerChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  <span>Select File (PDF/DOCX/XLSX/CSV/HTML/MD/TXT)</span>
                </button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="up-kb" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Target Knowledge Base
                </label>
                <select
                  id="up-kb"
                  value={uploadKbId}
                  onChange={(e) => setUploadKbId(Number(e.target.value))}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  {knowledgeBases.map((kb) => (
                    <option key={kb.id} value={kb.id}>
                      {kb.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="up-title" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Document Title
                </label>
                <input
                  id="up-title"
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="e.g., Sovereign RAG Deployment Guide"
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="up-fmt" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Format
                </label>
                <select
                  id="up-fmt"
                  value={uploadFormat}
                  onChange={(e) => {
                    const fmt = e.target.value as RagFileFormat;
                    setUploadFormat(fmt);
                    setUploadFilename(`document.${fmt}`);
                  }}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs uppercase dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  {SUPPORTED_RAG_FORMATS.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Metadata & Document Permissions */}
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="up-cat" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Category
                </label>
                <input
                  id="up-cat"
                  type="text"
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="up-dept" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Department
                </label>
                <input
                  id="up-dept"
                  type="text"
                  value={uploadDepartment}
                  onChange={(e) => setUploadDepartment(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="up-tags" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Tags (comma-separated)
                </label>
                <input
                  id="up-tags"
                  type="text"
                  value={uploadTagsInput}
                  onChange={(e) => setUploadTagsInput(e.target.value)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="up-vis" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Document Permission
                </label>
                <select
                  id="up-vis"
                  value={uploadVisibility}
                  onChange={(e) => setUploadVisibility(e.target.value as RagVisibility)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="public">Public (Anyone)</option>
                  <option value="organization">Organization (Same Domain)</option>
                  <option value="private">Private (Owner Only)</option>
                  <option value="restricted">Restricted (Allowed Emails)</option>
                </select>
              </div>
            </div>

            {uploadVisibility === 'restricted' && (
              <div>
                <label htmlFor="up-emails" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Allowed Emails (comma-separated)
                </label>
                <input
                  id="up-emails"
                  type="text"
                  value={uploadAllowedEmails}
                  onChange={(e) => setUploadAllowedEmails(e.target.value)}
                  placeholder="finance-lead@bharat.ai, security@bharat.ai"
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
            )}

            {/* Chunking Configuration */}
            <div className="grid gap-3 rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-3.5 sm:grid-cols-3 dark:border-[#232730] dark:bg-[#0D0F12]">
              <div>
                <label htmlFor="up-strat" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Chunking Strategy
                </label>
                <select
                  id="up-strat"
                  value={chunkStrategy}
                  onChange={(e) => setChunkStrategy(e.target.value as RagChunkStrategy)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#15181E]"
                >
                  <option value="recursive_semantic">Recursive Semantic (Headings)</option>
                  <option value="sentence_window">Sentence Window</option>
                  <option value="fixed_tokens">Fixed Window</option>
                </select>
              </div>
              <div>
                <label htmlFor="up-csize" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Chunk Size (chars)
                </label>
                <input
                  id="up-csize"
                  type="number"
                  min={200}
                  max={2400}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value) || 620)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>
              <div>
                <label htmlFor="up-coverlap" className="mb-1 block text-[11px] font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Chunk Overlap (chars)
                </label>
                <input
                  id="up-coverlap"
                  type="number"
                  min={0}
                  max={400}
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value) || 100)}
                  className="w-full rounded-md border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-xs tabular-nums dark:border-[#272D3A] dark:bg-[#15181E]"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="up-body" className="text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Document Content (or select PDF/DOCX/XLSX above)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setUploadBase64(null);
                    setUploadFilename('e5_faiss_benchmark.html');
                    setUploadFormat('html');
                    setUploadTitle('E5 Multilingual & FAISS HNSW Latency Report');
                    setUploadCategory('Benchmark');
                    setUploadDepartment('Research');
                    setUploadPlainText(
                      `<html><body><h1>E5 Multilingual & FAISS HNSW Benchmark</h1><p>Self-hosted intfloat/multilingual-e5-large paired with FAISS HNSW (M=32, efSearch=128) achieved 11.4ms p95 vector recall across 250,000 Indic and English technical chunks.</p><p>Adding BAAI/bge-reranker-v2-m3 on top-20 hybrid candidates raised MRR@5 from 0.74 to 0.89.</p></body></html>`
                    );
                  }}
                  className="text-[11px] font-medium text-[#2D4FE0] hover:underline dark:text-[#7B97FF]"
                >
                  Load Sample HTML Report
                </button>
              </div>
              <textarea
                id="up-body"
                rows={7}
                readOnly={Boolean(uploadBase64)}
                value={uploadPlainText}
                onChange={(e) => setUploadPlainText(e.target.value)}
                placeholder="Paste Markdown, HTML, CSV, or TXT content here, or use Select File above for PDF, DOCX, and XLSX..."
                className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] p-3 font-mono text-xs leading-relaxed text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#E5E8EE]"
              />
            </div>

            {uploadError && (
              <div
                role="alert"
                className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
              >
                {uploadError}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={uploading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2D4FE0] px-4 py-2 text-xs font-medium text-white hover:bg-[#2340BE] disabled:opacity-50 dark:bg-[#5B7CFA] dark:text-[#0B0D12]"
              >
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{uploading ? 'Extracting & Indexing...' : 'Extract, Chunk, Embed & Index'}</span>
              </button>
            </div>
          </form>

          {lastIngestStages && (
            <RagStageStepper
              stages={lastIngestStages}
              title="Completed Ingestion Pipeline (Stages 1–6)"
            />
          )}
        </div>
      )}

      {/* TAB 3: KNOWLEDGE BASES & DOCUMENT PERMISSIONS */}
      {activeTab === 'kbs' && (
        <div className="space-y-6">
          {/* Create New Knowledge Base */}
          <form
            onSubmit={handleCreateKb}
            className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]"
          >
            <div className="flex items-center gap-2">
              <FolderPlus className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Create Knowledge Base
              </h2>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="kb-name" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Name
                </label>
                <input
                  id="kb-name"
                  type="text"
                  value={newKbName}
                  onChange={(e) => setNewKbName(e.target.value)}
                  placeholder="e.g., Legal & Compliance Vault"
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                />
              </div>
              <div>
                <label htmlFor="kb-emb" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Embedding Model (Sentence Transformers)
                </label>
                <select
                  id="kb-emb"
                  value={newKbEmbedder}
                  onChange={(e) => setNewKbEmbedder(e.target.value as RagEmbeddingModelId)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="BAAI/bge-base-en-v1.5">BAAI/bge-base-en-v1.5</option>
                  <option value="BAAI/bge-m3">BAAI/bge-m3 (Multilingual)</option>
                  <option value="intfloat/multilingual-e5-large">intfloat/multilingual-e5-large</option>
                  <option value="sentence-transformers/all-MiniLM-L6-v2">all-MiniLM-L6-v2</option>
                </select>
              </div>
              <div>
                <label htmlFor="kb-vec" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Vector Index Backend
                </label>
                <select
                  id="kb-vec"
                  value={newKbVectorBackend}
                  onChange={(e) => setNewKbVectorBackend(e.target.value as RagVectorBackend)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="faiss_hnsw">FAISS (HNSW / FlatIP)</option>
                  <option value="chromadb">ChromaDB Persistent</option>
                  <option value="postgresql_hybrid">PostgreSQL Hybrid Store</option>
                </select>
              </div>
              <div>
                <label htmlFor="kb-rerank" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Optional Reranker
                </label>
                <select
                  id="kb-rerank"
                  value={newKbReranker}
                  onChange={(e) => setNewKbReranker(e.target.value as RagRerankerModelId)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 font-mono text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="BAAI/bge-reranker-v2-m3">BAAI/bge-reranker-v2-m3</option>
                  <option value="cross-encoder/ms-marco-MiniLM-L-6-v2">ms-marco-MiniLM-L-6-v2</option>
                  <option value="none">Disabled</option>
                </select>
              </div>
              <div>
                <label htmlFor="kb-vis" className="mb-1 block text-xs font-medium text-[#4B4A46] dark:text-[#B1B7C4]">
                  Default Document Permission
                </label>
                <select
                  id="kb-vis"
                  value={newKbDefaultVis}
                  onChange={(e) => setNewKbDefaultVis(e.target.value as RagVisibility)}
                  className="w-full rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-2.5 py-1.5 text-xs dark:border-[#272D3A] dark:bg-[#0D0F12]"
                >
                  <option value="private">Private</option>
                  <option value="organization">Organization</option>
                  <option value="public">Public</option>
                  <option value="restricted">Restricted</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  disabled={creatingKb || !newKbName.trim()}
                  className="w-full rounded-lg bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#2B2B28] disabled:opacity-50 dark:bg-[#F4F5F7] dark:text-[#0D0F12]"
                >
                  {creatingKb ? 'Creating...' : 'Create Knowledge Base'}
                </button>
              </div>
            </div>
          </form>

          {/* Knowledge Base Cards */}
          <div className="grid gap-3 md:grid-cols-2">
            {knowledgeBases.map((kb) => (
              <div
                key={kb.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-4 dark:border-[#232730] dark:bg-[#15181E]"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                      <Database className="h-4 w-4 text-[#2D4FE0] dark:text-[#7B97FF]" />
                      {kb.name}
                    </span>
                    {knowledgeBases.length > 1 && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteKb(kb.id)}
                        aria-label={`Delete knowledge base ${kb.name}`}
                        className="rounded p-1 text-[#6B6962] hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {kb.description && (
                    <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">{kb.description}</p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#5F5D57] dark:text-[#98A0B0]">
                  <span className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-1.5 py-0.5 dark:border-[#272D3A] dark:bg-[#0D0F12]">
                    {kb.embeddingModel}
                  </span>
                  <span className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-1.5 py-0.5 dark:border-[#272D3A] dark:bg-[#0D0F12]">
                    {kb.vectorBackend}
                  </span>
                  <span className="rounded border border-[#E6E3DA] bg-[#FAF9F6] px-1.5 py-0.5 dark:border-[#272D3A] dark:bg-[#0D0F12]">
                    {kb.documentCount ?? 0} docs · {kb.chunkCount ?? 0} chunks
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Document Inventory & Inline Permissions Table */}
          <div className="overflow-x-auto rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] dark:border-[#232730] dark:bg-[#15181E]">
            <div className="border-b border-[#E6E3DA] px-4 py-3 dark:border-[#232730]">
              <h2 className="font-display text-sm font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Documents &amp; Access Permissions ({ragDocs.length})
              </h2>
            </div>
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-[#E6E3DA] bg-[#FAF9F6] text-[10px] uppercase tracking-wider text-[#6B6962] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#8E96A8]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Document &amp; Format</th>
                  <th className="px-4 py-2.5 font-medium">Metadata</th>
                  <th className="px-4 py-2.5 font-medium">Chunks &amp; Hash</th>
                  <th className="px-4 py-2.5 font-medium">Permission Policy</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E3DA] dark:divide-[#232730]">
                {ragDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#141413] dark:text-[#F4F5F7]">
                        {doc.title}
                      </div>
                      <div className="mt-0.5 font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                        {doc.filename} · {doc.fileFormat.toUpperCase()}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#4B4A46] dark:text-[#B1B7C4]">
                      <div>
                        {doc.category} · {doc.department}
                      </div>
                      {doc.tags.length > 0 && (
                        <div className="mt-0.5 font-mono text-[10px] text-[#6B6962]">
                          {doc.tags.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] tabular-nums text-[#5F5D57] dark:text-[#98A0B0]">
                      <div>
                        {doc.chunkCount} {doc.chunkCount === 1 ? 'chunk' : 'chunks'} · {doc.embeddingDim}d
                      </div>
                      <div className="text-[10px]">{doc.contentHash}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <div className="inline-flex items-center gap-1.5">
                          <Lock className="h-3 w-3 text-[#6B6962]" />
                          <select
                            aria-label={`Permission for ${doc.title}`}
                            value={doc.visibility}
                            onChange={(e) =>
                              void handleUpdatePermission(doc, e.target.value as RagVisibility)
                            }
                            className="rounded border border-[#DDD9CE] bg-[#FAF9F6] px-2 py-1 text-[11px] dark:border-[#272D3A] dark:bg-[#0D0F12]"
                          >
                            <option value="public">Public</option>
                            <option value="organization">Organization</option>
                            <option value="private">Private</option>
                            <option value="restricted">Restricted</option>
                          </select>
                        </div>
                        {doc.visibility === 'restricted' && doc.allowedEmails.length > 0 && (
                          <span className="font-mono text-[10px] text-[#6B6962] dark:text-[#8E96A8]">
                            Allow: {doc.allowedEmails.join(', ')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteRagDoc(doc.id)}
                        aria-label={`Delete document ${doc.title}`}
                        className="rounded border border-[#DDD9CE] p-1.5 text-[#5F5D57] hover:border-red-500 hover:text-red-600 dark:border-[#272D3A] dark:text-[#98A0B0]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SELF-HOSTED PYTHON STACK EXPORT (SENTENCE TRANSFORMERS / BGE / E5 / FAISS / CHROMADB / POSTGRESQL) */}
      {activeTab === 'export' && (
        <div className="space-y-4 rounded-xl border border-[#E6E3DA] bg-[#FFFFFF] p-5 dark:border-[#232730] dark:bg-[#15181E]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-[#141413] dark:text-[#F4F5F7]">
                Self-Hosted Python RAG Worker Export
              </h2>
              <p className="text-xs text-[#5F5D57] dark:text-[#98A0B0]">
                Runnable Sentence Transformers ({activeKb?.embeddingModel}) +{' '}
                {activeKb?.vectorBackend === 'chromadb' ? 'ChromaDB' : 'FAISS'} + PostgreSQL +
                Cross-Encoder Reranker worker.
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadTextFile('bharat_rag_worker.py', pythonStackCode)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DDD9CE] bg-[#FAF9F6] px-3 py-1.5 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#0D0F12] dark:text-[#F4F5F7]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download bharat_rag_worker.py</span>
            </button>
          </div>

          <pre className="max-h-[460px] overflow-auto rounded-lg border border-[#E6E3DA] bg-[#FAF9F6] p-4 font-mono text-[11px] leading-relaxed text-[#141413] dark:border-[#232730] dark:bg-[#0D0F12] dark:text-[#D5DAE5]">
            {pythonStackCode}
          </pre>
        </div>
      )}
    </div>
  );
}
