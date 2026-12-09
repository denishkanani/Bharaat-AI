import { useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  FileSearch,
  Film,
  FlaskConical,
  Globe,
  Headphones,
  Home,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquare,
  Moon,
  Pin,
  Route,
  Search,
  Server,
  Settings,
  SquarePen,
  Sun,
  Trash2,
  Workflow,
  X,
} from 'lucide-react';
import type { Conversation, WorkspaceView } from '../types/bharat';
import { BharatLogo } from './BharatLogo';

interface SidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewThread: () => void;
  onDeleteConversation: (id: string) => void;
  onTogglePinConversation: (id: string) => void;
  knowledgeCount: number;
  personaCount: number;
  onlineEngineCount: number;
  totalEngineCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onExportWorkspace: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const TOOL_VIEWS = new Set<WorkspaceView>([
  'research',
  'code',
  'agents',
  'image',
  'video',
  'audio',
  'documents',
  'models',
  'router',
  'training',
  'evaluation',
  'datasets',
  'knowledge',
  'analytics',
  'personas',
]);

function formatRelativeTime(timestamp: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (diffMin < 1) return 'Now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays === 1) return '1d';
  return `${diffDays}d`;
}

export function Sidebar({
  activeView,
  onSelectView,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewThread,
  onDeleteConversation,
  onTogglePinConversation,
  knowledgeCount,
  onlineEngineCount,
  totalEngineCount,
  isDark,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [toolsExpanded, setToolsExpanded] = useState(() => TOOL_VIEWS.has(activeView));

  const showTools = toolsExpanded || TOOL_VIEWS.has(activeView);

  const filtered = conversations
    .filter((c) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });

  const toolGroups: Array<{
    group: string;
    items: Array<{
      id: WorkspaceView;
      label: string;
      meta?: string;
      icon: typeof MessageSquare;
    }>;
  }> = [
    {
      group: 'Assistants',
      items: [
        { id: 'research', label: 'Deep Research', icon: Globe },
        { id: 'code', label: 'Coding Assistant', icon: Code2 },
        { id: 'agents', label: 'AI Agents', icon: Workflow },
      ],
    },
    {
      group: 'Media & Docs',
      items: [
        { id: 'image', label: 'Image Studio', icon: ImageIcon },
        { id: 'video', label: 'Video Studio', icon: Film },
        { id: 'audio', label: 'Audio Studio', icon: Headphones },
        { id: 'documents', label: 'Document Intelligence', icon: FileSearch },
      ],
    },
    {
      group: 'Models & Data',
      items: [
        {
          id: 'models',
          label: 'Model Library',
          meta: totalEngineCount > 0 ? `${onlineEngineCount}/${totalEngineCount}` : undefined,
          icon: Server,
        },
        { id: 'router', label: 'Model Router', icon: Route },
        { id: 'training', label: 'Model Training', icon: FlaskConical },
        { id: 'evaluation', label: 'Model Evaluation', icon: Award },
        { id: 'datasets', label: 'Dataset Manager', icon: Database },
        { id: 'knowledge', label: 'Knowledge Base', meta: String(knowledgeCount), icon: BookOpen },
        { id: 'analytics', label: 'Analytics Dashboard', icon: Activity },
      ],
    },
  ];

  const content = (
    <aside
      aria-label="Workspace navigation"
      className="flex h-full w-[260px] flex-col border-r border-[#E8E5DC] bg-[#F4F2ED] text-[#141413] dark:border-[#222630] dark:bg-[#111318] dark:text-[#F4F5F7]"
    >
      {/* Top Brand + New Chat Icon */}
      <div className="flex items-center justify-between px-3.5 pt-3.5 pb-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewThread();
            onCloseMobile();
          }}
          className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2D4FE0]"
        >
          <BharatLogo className="w-6 h-6 shrink-0" />
          <span className="font-display text-[15px] font-semibold tracking-tight whitespace-nowrap shrink-0">
            Bharat AI
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onNewThread();
              onCloseMobile();
            }}
            aria-label="New chat"
            title="New chat"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4B4A46] transition-colors hover:bg-black/[0.06] hover:text-[#141413] dark:text-[#9CA3AF] dark:hover:bg-white/10 dark:hover:text-white"
          >
            <SquarePen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="lg:hidden flex h-8 w-8 items-center justify-center rounded-lg text-[#5C5B57] hover:bg-black/5 dark:text-[#9CA3AF] dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Primary Clean Actions (ChatGPT-style) */}
      <div className="px-2.5 pb-2 space-y-0.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewThread();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[#141413] transition-colors hover:bg-black/[0.05] dark:text-[#F4F5F7] dark:hover:bg-white/[0.06]"
        >
          <SquarePen className="w-4 h-4 shrink-0 text-[#2D4FE0] dark:text-[#7B97FF]" />
          <span>New chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onSelectView('home');
            onCloseMobile();
          }}
          aria-current={activeView === 'home' ? 'page' : undefined}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === 'home'
              ? 'bg-[#FFFFFF] text-[#141413] shadow-2xs dark:bg-[#1B1F28] dark:text-[#F4F5F7]'
              : 'text-[#4B4A46] hover:bg-black/[0.05] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-white/[0.06] dark:hover:text-white'
          }`}
        >
          <Home className="w-4 h-4 shrink-0 opacity-80" />
          <span>Home</span>
        </button>

        <button
          type="button"
          onClick={() => setToolsExpanded((prev) => !prev)}
          aria-expanded={showTools}
          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-[13px] font-medium text-[#4B4A46] transition-colors hover:bg-black/[0.05] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-white/[0.06] dark:hover:text-white"
        >
          <span className="flex items-center gap-2.5">
            <LayoutGrid className="w-4 h-4 shrink-0 opacity-80" />
            <span>Explore Tools</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] text-[#7A7871] dark:text-[#7D8595]">
            <span className="font-mono tabular-nums">14</span>
            {showTools ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </span>
        </button>
      </div>

      {/* Scrollable Area: Collapsible Tools + Prominent Chat History */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-3">
        {showTools && (
          <nav
            aria-label="Explore AI tools"
            className="space-y-2 rounded-xl border border-[#E6E3DA] bg-[#FAF9F6] p-2 dark:border-[#222630] dark:bg-[#15181E]"
          >
            {toolGroups.map((section) => (
              <div key={section.group} className="space-y-0.5">
                <div className="px-2 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#84817A] dark:text-[#727A8B]">
                  {section.group}
                </div>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectView(item.id);
                        onCloseMobile();
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#EEF2FF] text-[#2D4FE0] dark:bg-[#1E2746] dark:text-[#8AA3FF]'
                          : 'text-[#575652] hover:bg-black/[0.04] hover:text-[#141413] dark:text-[#9AA1AE] dark:hover:bg-white/[0.05] dark:hover:text-[#F4F5F7]'
                      }`}
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.meta && (
                        <span className="text-[10px] font-mono tabular-nums text-[#7A7871] dark:text-[#7D8595]">
                          {item.meta}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        )}

        {/* Prominent Conversation History */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-2 pt-1">
            <span className="text-[11px] font-medium text-[#7A7871] dark:text-[#7D8595]">
              Your chats
            </span>
            {conversations.length > 0 && (
              <span className="font-mono text-[10px] tabular-nums text-[#8A8780] dark:text-[#6E7687]">
                {conversations.length}
              </span>
            )}
          </div>

          {conversations.length > 3 && (
            <div className="relative px-0.5">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#84817A] dark:text-[#727A8B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats..."
                aria-label="Search conversation history"
                className="w-full rounded-xl border border-[#E5E2D9] bg-[#FAF9F6] py-1.5 pl-8 pr-3 text-xs text-[#141413] placeholder:text-[#8A8780] focus:border-[#2D4FE0] focus:outline-none dark:border-[#242936] dark:bg-[#0D0F12] dark:text-[#F4F5F7] dark:placeholder:text-[#6E7687] dark:focus:border-[#5B7CFA]"
              />
            </div>
          )}

          {filtered.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-[#7A7871] dark:text-[#7D8595]">
              No chats yet. Start a conversation!
            </p>
          ) : (
            <div className="space-y-0.5">
              {filtered.map((conv) => {
                const isSelected = activeView === 'chat' && activeConversationId === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                      isSelected
                        ? 'bg-[#FFFFFF] text-[#141413] shadow-2xs dark:bg-[#1B1F28] dark:text-[#F4F5F7]'
                        : 'text-[#3D3C38] hover:bg-black/[0.04] dark:text-[#C0C6D4] dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectConversation(conv.id);
                        onCloseMobile();
                      }}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      <div className="flex items-center gap-1.5">
                        {conv.pinned && (
                          <Pin className="h-3 w-3 shrink-0 text-[#C85A17] dark:text-[#E07B39]" aria-hidden="true" />
                        )}
                        <span className="truncate text-[13px]">{conv.title}</span>
                      </div>
                    </button>

                    <span className="shrink-0 text-[10px] font-mono tabular-nums text-[#8A8780] group-hover:hidden dark:text-[#6E7687]">
                      {formatRelativeTime(conv.updatedAt)}
                    </span>

                    <div className="hidden items-center group-hover:flex focus-within:flex">
                      <button
                        type="button"
                        onClick={() => onTogglePinConversation(conv.id)}
                        aria-label={`${conv.pinned ? 'Unpin' : 'Pin'} "${conv.title}"`}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#77756F] hover:bg-black/5 hover:text-[#141413] dark:text-[#8A92A3] dark:hover:bg-white/10 dark:hover:text-white"
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(conv.id)}
                        aria-label={`Delete "${conv.title}"`}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-[#77756F] hover:bg-red-500/10 hover:text-red-600 dark:text-[#8A92A3] dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Clean Utility Bar: Settings + Theme Toggle */}
      <div className="border-t border-[#E6E3DA] p-2.5 shrink-0 dark:border-[#222630]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onSelectView('settings');
              onCloseMobile();
            }}
            aria-current={activeView === 'settings' ? 'page' : undefined}
            className={`flex flex-1 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors whitespace-nowrap ${
              activeView === 'settings'
                ? 'bg-[#FFFFFF] text-[#141413] shadow-2xs dark:bg-[#1B1F28] dark:text-[#F4F5F7]'
                : 'text-[#3A3936] hover:bg-black/[0.05] dark:text-[#D5DAE5] dark:hover:bg-white/[0.06]'
            }`}
          >
            <Settings className="h-4 w-4 shrink-0 opacity-80" />
            <span>Settings</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#4B4A46] transition-colors hover:bg-black/[0.05] hover:text-[#141413] dark:text-[#A4ACBC] dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{content}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
