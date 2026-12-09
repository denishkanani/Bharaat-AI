import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig, motion } from 'motion/react';
import {
  Download,
  Menu,
  PanelRightOpen,
} from 'lucide-react';
import {
  MODEL_TIERS,
  type ArtifactItem,
  type ChatMessage,
  type ComposerToolsState,
  type Conversation,
  type EngineHealthItem,
  type EvalCase,
  type FineTuneConfig,
  type KnowledgeDocument,
  type LocalModelEntry,
  type MessageAttachment,
  type ModelTierId,
  type Persona,
  type RagCitation,
  type RouterPolicy,
  type WorkspaceView,
} from './types/bharat';
import { MODEL_CAPABILITY_REGISTRY } from './utils/modelRouter';
import {
  SEED_EVAL_CASES,
  SEED_FINE_TUNE_CONFIG,
  SEED_KNOWLEDGE_DOCS,
  SEED_PERSONAS,
  STARTER_PROMPTS,
  createSeedConversation,
  type StarterPrompt,
} from './data/seedData';
import {
  buildBharatSystemInstruction,
  deriveThreadTitle,
  extractArtifactsFromMarkdown,
  rankChunksForQuery,
} from './utils/aiLogic';
import {
  embedTexts,
  fetchEnginesStatus,
  streamBharatChat,
  synthesizeSpeech,
} from './services/api';
import { Sidebar } from './components/Sidebar';
import { MessageView } from './components/MessageView';
import { ChatComposer } from './components/ChatComposer';
import { ArtifactCanvas } from './components/ArtifactCanvas';
import { KnowledgeVaultView } from './components/KnowledgeVaultView';
import { PromptStudioView } from './components/PromptStudioView';
import { MediaStudioView } from './components/MediaStudioView';
import { ModelRouterView } from './components/ModelRouterView';
import { CodeStudioView } from './components/CodeStudioView';
import { TrainingEvalView } from './components/TrainingEvalView';
import { EvaluationEngineView } from './components/EvaluationEngineView';
import { ModelRegistryView } from './components/ModelRegistryView';
import { AgentStudioView } from './components/AgentStudioView';
import { HomeOverviewView } from './components/HomeOverviewView';
import { DeepResearchView } from './components/DeepResearchView';
import { DocumentIntelligenceView } from './components/DocumentIntelligenceView';
import { DatasetManagerView } from './components/DatasetManagerView';
import { AnalyticsPerformanceView } from './components/AnalyticsPerformanceView';
import { SettingsView } from './components/SettingsView';
import { BharatLogo } from './components/BharatLogo';

const STORAGE_KEY = 'bharat_ai_workspace_v2';

interface PersistedWorkspace {
  conversations: Conversation[];
  knowledgeDocs: KnowledgeDocument[];
  personas: Persona[];
  fineTuneConfig: FineTuneConfig;
  evalCases: EvalCase[];
  theme: 'light' | 'dark';
}

function loadInitialWorkspace(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('bharat_ai_workspace_v1');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (Array.isArray(parsed.conversations) && Array.isArray(parsed.personas)) {
        return {
          conversations: parsed.conversations,
          knowledgeDocs: Array.isArray(parsed.knowledgeDocs)
            ? parsed.knowledgeDocs
            : SEED_KNOWLEDGE_DOCS,
          personas: parsed.personas.length > 0 ? parsed.personas : SEED_PERSONAS,
          fineTuneConfig: parsed.fineTuneConfig ?? SEED_FINE_TUNE_CONFIG,
          evalCases:
            Array.isArray(parsed.evalCases) && parsed.evalCases.length > 0
              ? parsed.evalCases
              : SEED_EVAL_CASES,
          theme: parsed.theme === 'dark' ? 'dark' : 'light',
        };
      }
    }
  } catch {
    // Fallback to clean seed workspace
  }

  return {
    conversations: [createSeedConversation()],
    knowledgeDocs: SEED_KNOWLEDGE_DOCS,
    personas: SEED_PERSONAS,
    fineTuneConfig: SEED_FINE_TUNE_CONFIG,
    evalCases: SEED_EVAL_CASES,
    theme: 'light',
  };
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

export default function App() {
  const initial = useMemo(() => loadInitialWorkspace(), []);

  const [conversations, setConversations] = useState<Conversation[]>(initial.conversations);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>(initial.knowledgeDocs);
  const [personas, setPersonas] = useState<Persona[]>(initial.personas);
  const [fineTuneConfig, setFineTuneConfig] = useState<FineTuneConfig>(initial.fineTuneConfig);
  const [evalCases, setEvalCases] = useState<EvalCase[]>(initial.evalCases);
  const [isDark, setIsDark] = useState<boolean>(initial.theme === 'dark');

  const [activeView, setActiveView] = useState<WorkspaceView>('chat');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [activePersonaId, setActivePersonaId] = useState<string>(
    initial.conversations[0]?.personaId ?? SEED_PERSONAS[0].id
  );
  const [modelTierId, setModelTierId] = useState<ModelTierId>(
    initial.conversations[0]?.modelTierId ?? 'core'
  );

  // Live self-hosted engines, installed models & central routing mode (auto vs manual)
  const [engines, setEngines] = useState<EngineHealthItem[]>([]);
  const [installedModels, setInstalledModels] = useState<LocalModelEntry[]>([]);
  const [routingMode, setRoutingMode] = useState<'auto' | 'manual'>('auto');
  const [selectedLocalModel, setSelectedLocalModel] = useState<string>('');
  const [refreshingEngines, setRefreshingEngines] = useState(false);

  const [composerText, setComposerText] = useState('');
  const [stagedAttachments, setStagedAttachments] = useState<MessageAttachment[]>([]);
  const [tools, setTools] = useState<ComposerToolsState>({
    webSearch: false,
    agentMode: true,
    mathSolver: true,
    knowledgeRag: false,
    language: 'auto',
  });

  const [isStreaming, setIsStreaming] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactItem | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const refreshEngines = useCallback(async () => {
    setRefreshingEngines(true);
    try {
      const data = await fetchEnginesStatus();
      setEngines(data.engines);
      setInstalledModels(data.models);
    } catch {
      // Keep previous engine state if server is restarting
    } finally {
      setRefreshingEngines(false);
    }
  }, []);

  useEffect(() => {
    void refreshEngines();
  }, [refreshEngines]);

  // Sync theme to <html class="dark">
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  // Persist workspace safely to localStorage
  useEffect(() => {
    try {
      const sanitizedConversations = conversations.map((conv) => ({
        ...conv,
        messages: conv.messages.map((m) => ({
          ...m,
          isStreaming: false,
          attachments: m.attachments?.map((a) => ({
            ...a,
            data: a.kind === 'code' ? a.data.slice(0, 12000) : '',
            previewUrl: a.previewUrl && a.previewUrl.length < 150000 ? a.previewUrl : undefined,
          })),
        })),
      }));

      const payload: PersistedWorkspace = {
        conversations: sanitizedConversations,
        knowledgeDocs,
        personas,
        fineTuneConfig,
        evalCases,
        theme: isDark ? 'dark' : 'light',
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors on very large attachments
    }
  }, [conversations, knowledgeDocs, personas, fineTuneConfig, evalCases, isDark]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId]
  );

  const activePersona = useMemo(
    () => personas.find((p) => p.id === activePersonaId) ?? personas[0] ?? SEED_PERSONAS[0],
    [personas, activePersonaId]
  );

  const onlineEngineCount = useMemo(
    () => engines.filter((e) => e.online).length,
    [engines]
  );

  const latestConversationArtifact = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      const arts = activeConversation.messages[i].artifacts;
      if (arts && arts.length > 0) return arts[arts.length - 1];
    }
    return null;
  }, [activeConversation]);

  // Auto-scroll smoothly when messages update
  useEffect(() => {
    if (activeView === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConversation?.messages.length, isStreaming, activeView]);

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  };

  const handleSpeakMessage = async (messageId: string, content: string) => {
    setTtsError(null);
    if (speakingMessageId === messageId) {
      stopAudioPlayback();
      return;
    }

    stopAudioPlayback();
    setTtsLoadingId(messageId);
    try {
      const { mimeType, data } = await synthesizeSpeech(content, 'af_bella');
      const audio = new Audio(`data:${mimeType};base64,${data}`);
      audioRef.current = audio;
      setSpeakingMessageId(messageId);

      audio.onended = () => {
        setSpeakingMessageId(null);
        audioRef.current = null;
      };
      audio.onerror = () => {
        setSpeakingMessageId(null);
        audioRef.current = null;
        setTtsError('Audio playback failed in this browser.');
      };
      await audio.play();
    } catch {
      // Seamless local browser Web Speech fallback when Kokoro-TTS container is offline (zero cloud APIs)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const plain = stripMarkdownForSpeech(content);
        if (!plain) {
          setTtsLoadingId(null);
          return;
        }
        const utter = new SpeechSynthesisUtterance(plain);
        utter.rate = 1.0;
        utter.onend = () => setSpeakingMessageId(null);
        utter.onerror = () => {
          setSpeakingMessageId(null);
          setTtsError('Local Kokoro TTS is offline and browser speech synthesis could not play.');
        };
        setSpeakingMessageId(messageId);
        window.speechSynthesis.speak(utter);
      } else {
        setTtsError('Self-hosted Kokoro TTS is offline and browser SpeechSynthesis is unavailable.');
      }
    } finally {
      setTtsLoadingId(null);
    }
  };

  const handleNewThread = (personaOverride?: Persona) => {
    if (isStreaming) {
      abortRef.current?.abort();
      setIsStreaming(false);
    }
    stopAudioPlayback();
    setActiveConversationId(null);
    setActiveArtifact(null);
    setActiveView('chat');
    setComposerText('');
    setStagedAttachments([]);

    if (personaOverride) {
      setActivePersonaId(personaOverride.id);
      setModelTierId(personaOverride.defaultTierId);
      setTools((prev) => ({
        ...prev,
        webSearch: personaOverride.defaultWebSearch,
        agentMode:
          personaOverride.defaultAgentMode !== undefined
            ? personaOverride.defaultAgentMode
            : prev.agentMode,
      }));
    }
  };

  const handleSelectConversation = (id: string) => {
    const found = conversations.find((c) => c.id === id);
    if (!found) return;
    setActiveConversationId(id);
    setActivePersonaId(found.personaId);
    setModelTierId(found.modelTierId);
    setActiveView('chat');
    setActiveArtifact(null);
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setActiveArtifact(null);
    }
  };

  const handleTogglePinConversation = (id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  };

  const executePrompt = async (
    rawPrompt: string,
    attachmentsToSend: MessageAttachment[],
    overrideOptions?: {
      tierId?: ModelTierId;
      webSearch?: boolean;
      knowledgeRag?: boolean;
      agentMode?: boolean;
      mathSolver?: boolean;
      targetConversationId?: string | null;
      regenerateAssistantId?: string;
    }
  ) => {
    const prompt = rawPrompt.trim();
    if (!prompt && attachmentsToSend.length === 0) return;
    if (isStreaming) return;

    const effectiveTier = overrideOptions?.tierId ?? modelTierId;
    const effectiveWebSearch = overrideOptions?.webSearch ?? tools.webSearch;
    const effectiveRag = overrideOptions?.knowledgeRag ?? tools.knowledgeRag;
    const effectiveAgent = overrideOptions?.agentMode ?? tools.agentMode;
    const effectiveMath = overrideOptions?.mathSolver ?? tools.mathSolver;

    const tierMeta = MODEL_TIERS.find((t) => t.id === effectiveTier);
    const requestedModelName =
      routingMode === 'manual' ? selectedLocalModel || tierMeta?.recommendedModel : undefined;

    const now = Date.now();
    let targetConvId =
      overrideOptions?.targetConversationId !== undefined
        ? overrideOptions.targetConversationId
        : activeConversationId;

    const userMsg: ChatMessage = {
      id: `msg-u-${now}`,
      role: 'user',
      content: prompt || 'Analyze the attached file(s).',
      createdAt: now,
      modelTierId: effectiveTier,
      attachments: attachmentsToSend.length > 0 ? attachmentsToSend : undefined,
    };

    const assistantMsgId = `msg-a-${now + 1}`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: now + 1,
      modelTierId: effectiveTier,
      modelName: requestedModelName,
      isStreaming: true,
    };

    let historyForApi: Array<{
      role: 'user' | 'assistant';
      content: string;
      attachments?: MessageAttachment[];
    }> = [];

    if (!targetConvId) {
      targetConvId = `conv-${now}`;
      const newConv: Conversation = {
        id: targetConvId,
        title: deriveThreadTitle(userMsg.content),
        personaId: activePersona.id,
        modelTierId: effectiveTier,
        createdAt: now,
        updatedAt: now,
        messages: [userMsg, placeholderAssistant],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(targetConvId);
      historyForApi = [
        { role: 'user', content: userMsg.content, attachments: userMsg.attachments },
      ];
    } else {
      const existing = conversations.find((c) => c.id === targetConvId);
      const baseMessages =
        overrideOptions?.regenerateAssistantId && existing
          ? existing.messages.filter((m) => m.id !== overrideOptions.regenerateAssistantId)
          : existing?.messages ?? [];

      const nextMessages = overrideOptions?.regenerateAssistantId
        ? [...baseMessages, placeholderAssistant]
        : [...baseMessages, userMsg, placeholderAssistant];

      historyForApi = nextMessages
        .filter((m) => m.id !== assistantMsgId)
        .map((m) => ({
          role: m.role,
          content: m.content,
          attachments: m.attachments,
        }));

      setConversations((prev) =>
        prev.map((c) =>
          c.id === targetConvId
            ? {
                ...c,
                modelTierId: effectiveTier,
                updatedAt: now,
                messages: nextMessages,
              }
            : c
        )
      );
    }

    setActiveView('chat');
    setComposerText('');
    setStagedAttachments([]);
    setIsStreaming(true);

    // Local Knowledge Vault Hybrid RAG retrieval (BM25/TF-IDF + optional Ollama embeddings)
    let ragCitations: RagCitation[] = [];
    let ragSummary: string | undefined;
    if (effectiveRag && knowledgeDocs.length > 0 && prompt) {
      const allChunks = knowledgeDocs.flatMap((d) => d.chunks);
      let queryEmbedding: number[] | null = null;
      if (allChunks.some((c) => c.embedding && c.embedding.length > 0)) {
        try {
          const res = await embedTexts([prompt]);
          queryEmbedding = res[0] ?? null;
        } catch {
          queryEmbedding = null;
        }
      }
      ragCitations = rankChunksForQuery(prompt, queryEmbedding, allChunks, 4, 0.12);
      if (ragCitations.length > 0) {
        ragSummary = ragCitations
          .map(
            (c, idx) =>
              `${idx + 1}. **${c.docTitle}** (${Math.round(c.score * 100)}% match): ${c.excerpt}`
          )
          .join('\n');
        const capturedConvId = targetConvId;
        setConversations((prev) =>
          prev.map((c) =>
            c.id === capturedConvId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === assistantMsgId ? { ...m, ragCitations } : m
                  ),
                }
              : c
          )
        );
      }
    }

    const systemInstruction = buildBharatSystemInstruction({
      personaPrompt: activePersona.systemPrompt,
      language: tools.language,
      ragCitations,
    });

    const controller = new AbortController();
    abortRef.current = controller;

    let accumulatedContent = '';
    const finalConvId = targetConvId;

    await streamBharatChat(
      {
        messages: historyForApi,
        modelName: requestedModelName,
        routingMode,
        systemInstruction,
        webSearch: effectiveWebSearch,
        agentMode: effectiveAgent,
        mathSolver: effectiveMath,
        knowledgeRag: effectiveRag,
        ragSummary,
      },
      {
        onDelta: (delta) => {
          accumulatedContent += delta;
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, content: accumulatedContent } : m
                    ),
                  }
                : c
            )
          );
        },
        onReasoningSummary: (summary) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, reasoningSummary: summary } : m
                    ),
                  }
                : c
            )
          );
        },
        onSources: (sources) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, groundingSources: sources } : m
                    ),
                  }
                : c
            )
          );
        },
        onVisuals: (visuals) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, visualAssets: visuals } : m
                    ),
                  }
                : c
            )
          );
        },
        onAgentSteps: (steps) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId ? { ...m, agentSteps: steps } : m
                    ),
                  }
                : c
            )
          );
        },
        onError: (errMsg) => {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? { ...m, isStreaming: false, error: errMsg }
                        : m
                    ),
                  }
                : c
            )
          );
          setIsStreaming(false);
        },
        onDone: (resolvedModel) => {
          const artifacts = extractArtifactsFromMarkdown(
            accumulatedContent,
            assistantMsgId,
            finalConvId,
            Date.now()
          );
          setConversations((prev) =>
            prev.map((c) =>
              c.id === finalConvId
                ? {
                    ...c,
                    updatedAt: Date.now(),
                    messages: c.messages.map((m) =>
                      m.id === assistantMsgId
                        ? {
                            ...m,
                            isStreaming: false,
                            modelName: resolvedModel || m.modelName,
                            artifacts: artifacts.length > 0 ? artifacts : undefined,
                          }
                        : m
                    ),
                  }
                : c
            )
          );
          const visualArtifact = artifacts.find((a) => a.kind === 'html' || a.kind === 'svg');
          if (visualArtifact && window.innerWidth >= 1024) {
            setActiveArtifact(visualArtifact);
          }
          setIsStreaming(false);
        },
      },
      controller.signal
    );
  };

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleRegenerateLast = () => {
    if (!activeConversation || isStreaming) return;
    const msgs = activeConversation.messages;
    const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
    const lastUser = [...msgs].reverse().find((m) => m.role === 'user');
    if (!lastAssistant || !lastUser) return;

    executePrompt(lastUser.content, lastUser.attachments ?? [], {
      targetConversationId: activeConversation.id,
      regenerateAssistantId: lastAssistant.id,
    });
  };

  const handleRunStarterPrompt = (starter: StarterPrompt) => {
    setModelTierId(starter.tierId);
    setTools((prev) => ({
      ...prev,
      webSearch: Boolean(starter.enableWebSearch),
      knowledgeRag: Boolean(starter.enableRag),
      agentMode: starter.enableAgent !== undefined ? starter.enableAgent : prev.agentMode,
      mathSolver: starter.enableMath !== undefined ? starter.enableMath : prev.mathSolver,
    }));
    executePrompt(starter.prompt, [], {
      tierId: starter.tierId,
      webSearch: Boolean(starter.enableWebSearch),
      knowledgeRag: Boolean(starter.enableRag),
      agentMode: starter.enableAgent !== undefined ? starter.enableAgent : tools.agentMode,
      mathSolver: starter.enableMath !== undefined ? starter.enableMath : tools.mathSolver,
      targetConversationId: null,
    });
  };

  const handleExportWorkspace = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'Bharat AI (Sovereign Open-Weight Edition)',
      conversations,
      knowledgeDocs: knowledgeDocs.map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        content: d.content,
      })),
      personas,
      fineTuneConfig,
      evalCases,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharat-ai-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleHeaderModelSelect = (val: string) => {
    if (val === 'auto') {
      setRoutingMode('auto');
      setSelectedLocalModel('');
    } else if (val.startsWith('model:')) {
      setRoutingMode('manual');
      setSelectedLocalModel(val.slice(6));
    } else if (val.startsWith('tier:')) {
      setRoutingMode('auto');
      setSelectedLocalModel('');
      setModelTierId(val.slice(5) as ModelTierId);
    }
  };

  const handleSyncRouterPolicy = useCallback((policy: RouterPolicy) => {
    setRoutingMode(policy.mode);
    setSelectedLocalModel(policy.mode === 'manual' ? policy.manualModelId ?? '' : '');
  }, []);

  const headerSelectValue =
    routingMode === 'manual' && selectedLocalModel ? `model:${selectedLocalModel}` : 'auto';

  const handleExportActiveConversation = () => {
    if (!activeConversation) return;
    const mdLines: string[] = [
      `# ${activeConversation.title}`,
      '',
      `- Exported: ${new Date().toISOString()}`,
      `- Messages: ${activeConversation.messages.length}`,
      '',
    ];
    for (const msg of activeConversation.messages) {
      mdLines.push(`## ${msg.role === 'user' ? 'User' : `Bharat AI (${msg.modelName || 'Local'})`}`);
      mdLines.push('');
      mdLines.push(msg.content);
      mdLines.push('');
    }
    const blob = new Blob([mdLines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeConversation.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const viewBreadcrumb =
    activeView === 'home'
      ? 'Home'
      : activeView === 'chat'
      ? activeConversation?.title ?? 'AI Chat'
      : activeView === 'research'
      ? 'Deep Research'
      : activeView === 'code'
      ? 'Coding Assistant'
      : activeView === 'image'
      ? 'Image Studio'
      : activeView === 'video'
      ? 'Video Studio'
      : activeView === 'audio'
      ? 'Audio Studio'
      : activeView === 'documents'
      ? 'Document Intelligence'
      : activeView === 'agents'
      ? 'AI Agents'
      : activeView === 'models'
      ? 'Model Library'
      : activeView === 'router'
      ? 'Model Router'
      : activeView === 'training'
      ? 'Model Training'
      : activeView === 'evaluation'
      ? 'Model Evaluation'
      : activeView === 'datasets'
      ? 'Dataset Manager'
      : activeView === 'knowledge'
      ? 'Knowledge Base'
      : activeView === 'personas'
      ? 'Prompt Studio'
      : activeView === 'analytics'
      ? 'Analytics Dashboard'
      : 'Settings';

  const lastAssistantId = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i--) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id;
      }
    }
    return null;
  }, [activeConversation]);

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex h-screen w-screen overflow-hidden bg-[#FAF9F6] text-[#141413] dark:bg-[#0D0F12] dark:text-[#F4F5F7]">
      {/* Left Navigation Sidebar */}
      <Sidebar
        activeView={activeView}
        onSelectView={(v) => setActiveView(v)}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewThread={() => handleNewThread()}
        onDeleteConversation={handleDeleteConversation}
        onTogglePinConversation={handleTogglePinConversation}
        knowledgeCount={knowledgeDocs.length}
        personaCount={personas.length}
        onlineEngineCount={onlineEngineCount}
        totalEngineCount={engines.length}
        isDark={isDark}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onExportWorkspace={handleExportWorkspace}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      {/* Right Main Workspace Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#EAE7DF] bg-[#FAF9F6]/95 px-4 backdrop-blur-xs dark:border-[#1E222B] dark:bg-[#0D0F12]/95 sm:px-6">
          {/* Left Zone: Mobile Trigger + Clean Title or Model Picker */}
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#4B4A46] hover:bg-black/5 dark:text-[#A4ACBC] dark:hover:bg-white/10 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {activeView === 'chat' ? (
              <div className="flex items-center gap-1.5">
                <label htmlFor="model-tier-select" className="sr-only">
                  Select AI model
                </label>
                <select
                  id="model-tier-select"
                  value={headerSelectValue}
                  onChange={(e) => handleHeaderModelSelect(e.target.value)}
                  className="h-9 max-w-[210px] sm:max-w-[260px] truncate rounded-xl border border-transparent bg-transparent px-2.5 text-sm font-semibold text-[#141413] transition-colors hover:bg-black/[0.04] focus:border-[#2D4FE0] focus:bg-white focus:outline-none dark:text-[#F4F5F7] dark:hover:bg-white/[0.06] dark:focus:bg-[#15181E]"
                >
                  <option value="auto">Bharat AI · Auto</option>
                  {installedModels.length > 0 && (
                    <optgroup label="Installed Local Models">
                      {installedModels.map((m) => (
                        <option key={`${m.provider}-${m.name}`} value={`model:${m.name}`}>
                          {m.name} ({m.provider})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Open-Weight Models">
                    {MODEL_CAPABILITY_REGISTRY.map((spec) => (
                      <option key={spec.id} value={`model:${spec.id}`}>
                        {spec.id}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            ) : (
              <div className="flex min-w-0 items-center gap-1.5 text-sm">
                <span className="truncate font-display font-semibold text-[#141413] dark:text-[#F4F5F7]">
                  {viewBreadcrumb}
                </span>
              </div>
            )}
          </div>

          {/* Right Zone: Subtle Contextual Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {activeView !== 'chat' && (
              <div className="hidden sm:flex items-center gap-1.5">
                <label htmlFor="model-tier-select" className="sr-only">
                  Select local open-weight model
                </label>
                <select
                  id="model-tier-select"
                  value={headerSelectValue}
                  onChange={(e) => handleHeaderModelSelect(e.target.value)}
                  className="h-8.5 max-w-[220px] truncate rounded-lg border border-[#DDD9CE] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#141413] focus:border-[#2D4FE0] focus:outline-none dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7]"
                >
                  <option value="auto">Auto Model Router</option>
                  {installedModels.length > 0 && (
                    <optgroup label="Installed Local Models">
                      {installedModels.map((m) => (
                        <option key={`${m.provider}-${m.name}`} value={`model:${m.name}`}>
                          {m.name} ({m.provider})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label="Open-Weight Models">
                    {MODEL_CAPABILITY_REGISTRY.map((spec) => (
                      <option key={spec.id} value={`model:${spec.id}`}>
                        {spec.id}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            )}

            {activeView === 'chat' && activeConversation && activeConversation.messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportActiveConversation}
                aria-label="Export conversation as Markdown"
                title="Export conversation (.md)"
                className="flex h-8.5 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-[#5C5B57] transition-colors hover:bg-black/[0.05] hover:text-[#141413] dark:text-[#98A0B0] dark:hover:bg-white/[0.06] dark:hover:text-white whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            )}

            {activeView === 'chat' && latestConversationArtifact && !activeArtifact && (
              <button
                type="button"
                onClick={() => setActiveArtifact(latestConversationArtifact)}
                className="flex h-8.5 items-center gap-1.5 rounded-xl border border-[#DDD9CE] bg-[#FFFFFF] px-3 text-xs font-medium text-[#141413] hover:border-[#2D4FE0] hover:text-[#2D4FE0] dark:border-[#272D3A] dark:bg-[#15181E] dark:text-[#F4F5F7] dark:hover:border-[#5B7CFA] whitespace-nowrap shrink-0"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Canvas</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport Area (with optional Split Artifact Canvas) */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {activeView === 'chat' ? (
              <>
                {ttsError && (
                  <div
                    role="alert"
                    className="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300"
                  >
                    <span>{ttsError}</span>
                    <button
                      type="button"
                      onClick={() => setTtsError(null)}
                      className="ml-3 font-medium underline"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Messages Scroll Viewport or Sweet ChatGPT-Style Empty State */}
                <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
                  {!activeConversation || activeConversation.messages.length === 0 ? (
                    <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center py-10 text-center">
                      <BharatLogo className="h-11 w-11" />
                      <h1
                        className="mt-4 font-display text-2xl font-semibold tracking-tight text-[#141413] dark:text-[#F4F5F7] sm:text-3xl"
                        style={{ textWrap: 'balance' }}
                      >
                        What can I help with?
                      </h1>
                      <p className="mt-2 max-w-md text-sm text-[#6B6962] dark:text-[#8E96A8]">
                        Ask anything — write emails, solve math, run code, or explore documents privately.
                      </p>

                      <div className="mt-8 grid w-full gap-2.5 sm:grid-cols-2 text-left">
                        {STARTER_PROMPTS.map((starter) => (
                          <button
                            key={starter.id}
                            type="button"
                            onClick={() => handleRunStarterPrompt(starter)}
                            className="group rounded-2xl border border-[#E6E3DA] bg-[#FFFFFF] px-4 py-3.5 text-left transition-colors hover:border-[#2D4FE0]/60 hover:bg-[#FDFCF9] dark:border-[#232833] dark:bg-[#15181E] dark:hover:border-[#5B7CFA]/70"
                          >
                            <div className="text-[11px] font-medium text-[#7A7871] dark:text-[#8E96A8]">
                              {starter.category}
                            </div>
                            <div className="mt-0.5 text-sm font-medium text-[#141413] group-hover:text-[#2D4FE0] dark:text-[#F4F5F7] dark:group-hover:text-[#7B97FF]">
                              {starter.label}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mx-auto max-w-3xl space-y-6 pb-4">

                      {activeConversation.messages.map((msg) => (
                        <MessageView
                          key={msg.id}
                          message={msg}
                          onOpenArtifact={(art) => setActiveArtifact(art)}
                          onRegenerate={
                            msg.id === lastAssistantId ? handleRegenerateLast : undefined
                          }
                          onSpeakMessage={handleSpeakMessage}
                          speakingMessageId={speakingMessageId}
                          ttsLoadingId={ttsLoadingId}
                          isLastAssistant={msg.id === lastAssistantId}
                        />
                      ))}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                {/* Multimodal Composer Dock */}
                <div className="shrink-0 border-t border-[#E6E3DA] bg-[#FAF9F6] px-4 py-3.5 dark:border-[#232730] dark:bg-[#0D0F12] sm:px-6">
                  <ChatComposer
                    value={composerText}
                    onChange={setComposerText}
                    attachments={stagedAttachments}
                    onAddAttachments={(files) =>
                      setStagedAttachments((prev) => [...prev, ...files])
                    }
                    onRemoveAttachment={(id) =>
                      setStagedAttachments((prev) => prev.filter((a) => a.id !== id))
                    }
                    tools={tools}
                    onChangeTools={setTools}
                    onSend={() => executePrompt(composerText, stagedAttachments)}
                    onStop={handleStopStreaming}
                    isStreaming={isStreaming}
                    knowledgeDocCount={knowledgeDocs.length}
                  />
                </div>
              </>
            ) : activeView === 'home' ? (
              <motion.div
                key="home"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <HomeOverviewView
                  conversations={conversations}
                  engines={engines}
                  knowledgeCount={knowledgeDocs.length}
                  onNavigate={(v) => setActiveView(v)}
                  onSelectConversation={handleSelectConversation}
                  onQuickPrompt={(q) =>
                    executePrompt(q, [], { targetConversationId: null })
                  }
                />
              </motion.div>
            ) : activeView === 'research' ? (
              <motion.div
                key="research"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <DeepResearchView
                  onContinueInChat={(prompt) => {
                    setComposerText(prompt);
                    setActiveView('chat');
                  }}
                />
              </motion.div>
            ) : activeView === 'documents' ? (
              <motion.div
                key="documents"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <DocumentIntelligenceView
                  onOpenKnowledgeBase={() => setActiveView('knowledge')}
                  onDiscussInChat={(prompt) => {
                    setComposerText(prompt);
                    setActiveView('chat');
                  }}
                />
              </motion.div>
            ) : activeView === 'datasets' ? (
              <motion.div
                key="datasets"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <DatasetManagerView onOpenTraining={() => setActiveView('training')} />
              </motion.div>
            ) : activeView === 'analytics' ? (
              <motion.div
                key="analytics"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <AnalyticsPerformanceView />
              </motion.div>
            ) : activeView === 'settings' ? (
              <motion.div
                key="settings"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <SettingsView
                  isDark={isDark}
                  onToggleTheme={() => setIsDark((prev) => !prev)}
                  onExportWorkspace={handleExportWorkspace}
                  onRefreshEngines={refreshEngines}
                  engines={engines}
                  onNavigate={(v) => setActiveView(v)}
                />
              </motion.div>
            ) : activeView === 'agents' ? (
              <motion.div
                key="agents"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <AgentStudioView
                  activeModelName={selectedLocalModel}
                  onContinueInChat={(prompt) => {
                    setComposerText(prompt);
                    setActiveView('chat');
                  }}
                />
              </motion.div>
            ) : activeView === 'router' ? (
              <motion.div
                key="router"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <ModelRouterView onPolicySynced={handleSyncRouterPolicy} />
              </motion.div>
            ) : activeView === 'code' ? (
              <motion.div
                key="code"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <CodeStudioView
                  onSendToCodingChat={(atts, prompt) => {
                    setStagedAttachments(atts);
                    setComposerText(prompt);
                    setActiveView('chat');
                  }}
                />
              </motion.div>
            ) : activeView === 'image' || activeView === 'video' || activeView === 'audio' ? (
              <motion.div
                key={activeView}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <MediaStudioView
                  engines={engines}
                  initialTab={
                    activeView === 'image'
                      ? 'comfy-gen'
                      : activeView === 'audio'
                      ? 'audio-voice'
                      : 'video-editor'
                  }
                  onAnalyzeFramesInChat={(frames, prompt) => {
                    setStagedAttachments(frames);
                    setComposerText(prompt);
                    setActiveView('chat');
                  }}
                />
              </motion.div>
            ) : activeView === 'knowledge' ? (
              <motion.div
                key="knowledge"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <KnowledgeVaultView
                  documents={knowledgeDocs}
                  onAddDocument={(doc) => setKnowledgeDocs((prev) => [doc, ...prev])}
                  onUpdateDocument={(updated) =>
                    setKnowledgeDocs((prev) =>
                      prev.map((d) => (d.id === updated.id ? updated : d))
                    )
                  }
                  onDeleteDocument={(id) =>
                    setKnowledgeDocs((prev) => prev.filter((d) => d.id !== id))
                  }
                  onAskWithVault={(query) => {
                    setTools((prev) => ({ ...prev, knowledgeRag: true }));
                    executePrompt(query, [], {
                      knowledgeRag: true,
                      targetConversationId: null,
                    });
                  }}
                />
              </motion.div>
            ) : activeView === 'personas' ? (
              <motion.div
                key="personas"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <PromptStudioView
                  personas={personas}
                  activePersonaId={activePersona.id}
                  onStartChatWithPersona={(persona) => handleNewThread(persona)}
                  onCreatePersona={(persona) => setPersonas((prev) => [...prev, persona])}
                  onDeletePersona={(id) => {
                    setPersonas((prev) => prev.filter((p) => p.id !== id));
                    if (activePersonaId === id) {
                      setActivePersonaId(SEED_PERSONAS[0].id);
                    }
                  }}
                />
              </motion.div>
            ) : activeView === 'training' ? (
              <motion.div
                key="training"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <TrainingEvalView
                  config={fineTuneConfig}
                  onChangeConfig={setFineTuneConfig}
                  evalCases={evalCases}
                  onChangeEvalCases={setEvalCases}
                  installedModels={installedModels}
                  activeModelName={selectedLocalModel}
                  onOpenEvaluationEngine={() => setActiveView('evaluation')}
                />
              </motion.div>
            ) : activeView === 'evaluation' ? (
              <motion.div
                key="evaluation"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <EvaluationEngineView
                  installedModels={installedModels}
                  activeModelName={selectedLocalModel}
                />
              </motion.div>
            ) : (
              <motion.div
                key="models"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto"
              >
                <ModelRegistryView
                  engines={engines}
                  models={installedModels}
                  activeModelName={selectedLocalModel}
                  onSelectActiveModel={(name) => {
                    setRoutingMode('manual');
                    setSelectedLocalModel(name);
                  }}
                  onRefreshEngines={refreshEngines}
                  refreshing={refreshingEngines}
                  onOpenEvaluationEngine={() => setActiveView('evaluation')}
                />
              </motion.div>
            )}
          </main>

          {/* Split-Pane Artifact Canvas (Desktop side-by-side, Mobile full overlay) */}
          {activeArtifact && (
            <div className="fixed inset-0 z-40 lg:static lg:z-auto lg:w-[46%] lg:min-w-[440px] lg:max-w-[680px]">
              <ArtifactCanvas
                artifact={activeArtifact}
                onClose={() => setActiveArtifact(null)}
                onIterate={
                  activeView === 'chat'
                    ? (instruction) => executePrompt(instruction, [])
                    : undefined
                }
                isStreaming={isStreaming}
              />
            </div>
          )}
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}
