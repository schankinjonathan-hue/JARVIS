import React, { useState, useMemo, useEffect, useRef } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import {
  X,
  Plus,
  Search,
  MessageSquare,
  Trash2,
  Check,
  LogIn,
  LogOut,
  Loader2,
  SlidersHorizontal,
  Camera,
  CameraOff,
  Mic,
  MicOff,
  VolumeX,
  PhoneCall,
  PhoneOff,
  Compass,
  Monitor,
  MonitorOff,
  ExternalLink,
  Laptop,
  Mail,
  Calendar,
  CheckSquare,
  Music,
  Smartphone,
  Sparkles,
  MessagesSquare,
  Wrench,
} from 'lucide-react';
import type { ChatSession } from '../services/chatHistory';

export type DrawerAppTab =
  | 'core'
  | 'briefing'
  | 'emails'
  | 'calendar'
  | 'chat'
  | 'music'
  | 'learning'
  | 'tasks'
  | 'android'
  | 'voice'
  | 'tools';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  chats: ChatSession[];
  activeChatId: string;
  activeTab?: DrawerAppTab;
  onSelectTab?: (tab: DrawerAppTab) => void;
  unreadEmailsCount?: number;
  openTasksCount?: number;
  eventsCount?: number;
  isLoadingChats?: boolean;
  isLoggingIn?: boolean;
  isCameraEnabled?: boolean;
  onToggleCamera?: (next?: boolean) => void;
  isScreenShared?: boolean;
  isScreenShareStarting?: boolean;
  screenShareError?: { message: string; isIframeBlocked?: boolean } | null;
  onToggleScreenShare?: () => void;
  isAlwaysListening?: boolean;
  isSpeaking?: boolean;
  onToggleAlwaysListening?: () => void;
  onStopSpeaking?: () => void;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onDeleteChat: (chatId: string) => void | Promise<void>;
  onDeleteAllChats?: () => void | Promise<void>;
  onOpenLearning?: () => void;
  onOpenBlueprints?: () => void;
  isPcBridgeConnected?: boolean;
  onOpenPcBridge?: () => void;
  isLiveVoiceActive?: boolean;
  onToggleLiveVoice?: () => void;
  onLogin: () => void;
  onLogout: () => void;
}

function formatRelativeTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Gerade eben';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `vor ${diffMin} Min.`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) {
    return new Date(ms).toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const diffDays = Math.floor(diffHour / 24);
  if (diffDays === 1) return 'Gestern';
  if (diffDays < 7) return `vor ${diffDays} Tagen`;
  return new Date(ms).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  });
}

function getBucketLabel(ms: number): 'Heute' | 'Letzte 7 Tage' | 'Älter' {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const todayMs = startOfToday.getTime();
  if (ms >= todayMs) return 'Heute';
  if (ms >= todayMs - 6 * 86400000) return 'Letzte 7 Tage';
  return 'Älter';
}

function getSearchSnippet(chat: ChatSession, queryLower: string): string {
  if (!queryLower) return chat.preview || 'Keine Nachrichten';
  const source = chat.searchText || `${chat.title} ${chat.preview}`.toLowerCase();
  const idx = source.indexOf(queryLower);
  if (idx === -1) return chat.preview || '';
  const start = Math.max(0, idx - 28);
  const end = Math.min(source.length, idx + queryLower.length + 52);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < source.length ? '...' : '';
  return `${prefix}${source.slice(start, end)}${suffix}`;
}

export const ChatHistoryDrawer: React.FC<Props> = ({
  isOpen,
  onClose,
  user,
  chats,
  activeChatId,
  activeTab = 'core',
  onSelectTab,
  unreadEmailsCount = 0,
  openTasksCount = 0,
  eventsCount = 0,
  isLoadingChats = false,
  isLoggingIn = false,
  isCameraEnabled = false,
  onToggleCamera,
  isScreenShared = false,
  isScreenShareStarting = false,
  screenShareError = null,
  onToggleScreenShare,
  isAlwaysListening = false,
  isSpeaking = false,
  onToggleAlwaysListening,
  onStopSpeaking,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onDeleteAllChats,
  onOpenLearning,
  onOpenBlueprints,
  isPcBridgeConnected = false,
  onOpenPcBridge,
  isLiveVoiceActive = false,
  onToggleLiveVoice,
  onLogin,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [deletingChatId, setDeletingChatId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDeleteId(null);
      setConfirmDeleteAll(false);
      return;
    }
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isOpen, onClose]);

  const queryLower = searchQuery.trim().toLowerCase();

  const filteredChats = useMemo(() => {
    if (!queryLower) return chats;
    return chats.filter((chat) => {
      const titleMatch = chat.title.toLowerCase().includes(queryLower);
      const previewMatch = chat.preview.toLowerCase().includes(queryLower);
      const textMatch = chat.searchText.includes(queryLower);
      return titleMatch || previewMatch || textMatch;
    });
  }, [chats, queryLower]);

  const groupedChats = useMemo(() => {
    const groups: Record<'Heute' | 'Letzte 7 Tage' | 'Älter', ChatSession[]> = {
      Heute: [],
      'Letzte 7 Tage': [],
      Älter: [],
    };
    for (const chat of filteredChats) {
      groups[getBucketLabel(chat.updatedAtMs)].push(chat);
    }
    return groups;
  }, [filteredChats]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/82 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Futuristic HUD Drawer Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Steuerung und Chatverlauf"
        className="relative z-10 w-[86vw] max-w-xs sm:max-w-sm h-full bg-[#030712]/97 border-r border-blue-500/20 shadow-[0_0_50px_rgba(2,6,23,0.95)] flex flex-col overflow-hidden"
      >
        {/* Top Header + Close */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-display font-semibold text-white tracking-wide truncate">
              Steuerung &amp; Verlauf
            </h2>
            <p className="text-[11px] text-slate-400 truncate">
              {user ? 'Im Google-Konto gespeichert' : 'Lokaler Sitzungsverlauf'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
            aria-label="Menü schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Drawer Body so Workspace nav + controls + chats never clip on shorter screens */}
        <div className="flex-1 overflow-y-auto">
          {onSelectTab && (
            <div className="px-3.5 pt-3 pb-2.5 border-b border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Bereiche</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'core', label: '3D Sphäre', icon: Sparkles },
                    { id: 'briefing', label: 'Briefing', icon: Compass },
                    {
                      id: 'emails',
                      label: unreadEmailsCount > 0 ? `E-Mails (${unreadEmailsCount})` : 'E-Mails',
                      icon: Mail,
                    },
                    {
                      id: 'calendar',
                      label: eventsCount > 0 ? `Kalender (${eventsCount})` : 'Kalender',
                      icon: Calendar,
                    },
                    {
                      id: 'tasks',
                      label: openTasksCount > 0 ? `Aufgaben (${openTasksCount})` : 'Aufgaben',
                      icon: CheckSquare,
                    },
                    { id: 'chat', label: 'Google Chat', icon: MessagesSquare },
                    { id: 'music', label: 'Musik', icon: Music },
                    { id: 'tools', label: 'Tools (10)', icon: Wrench },
                    { id: 'voice', label: 'Sprachstudio', icon: PhoneCall },
                    { id: 'android', label: 'Android USB', icon: Smartphone },
                    { id: 'learning', label: 'Einstellungen', icon: SlidersHorizontal },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        onClose();
                      }}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition cursor-pointer whitespace-nowrap min-w-0 ${
                        isActive
                          ? 'bg-cyan-400/15 border-cyan-400/60 text-cyan-200'
                          : 'bg-slate-900/75 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-white'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
                      <span className="truncate tabular-nums">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

        {/* Controls + Search Input */}
        <div className="p-3.5 space-y-2 border-b border-white/10">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="w-full py-2.5 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shadow-[0_0_20px_rgba(37,99,235,0.35)]"
          >
            <Plus className="w-4 h-4" />
            <span>Neuer Chat</span>
          </button>

          {onToggleCamera && (
            <button
              type="button"
              onClick={() => onToggleCamera(!isCameraEnabled)}
              className={`w-full py-2 px-3.5 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                isCameraEnabled
                  ? 'bg-blue-600/20 border-blue-400/50 text-blue-200 hover:bg-blue-600/30'
                  : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-blue-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {isCameraEnabled ? (
                  <Camera className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                ) : (
                  <CameraOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span>Kamera (Live-Sicht & Gesten)</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {isCameraEnabled ? 'EIN' : 'AUS'}
              </span>
            </button>
          )}

          {onToggleScreenShare && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={onToggleScreenShare}
                aria-busy={isScreenShareStarting}
                className={`w-full py-2 px-3.5 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                  isScreenShared
                    ? 'bg-sky-600/20 border-sky-400/50 text-sky-200 hover:bg-sky-600/30'
                    : isScreenShareStarting
                      ? 'bg-sky-950/70 border-sky-400/50 text-sky-200'
                      : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-sky-300'
                }`}
              >
                <span className="flex items-center gap-2">
                  {isScreenShareStarting ? (
                    <Loader2 className="w-3.5 h-3.5 text-sky-300 animate-spin shrink-0" />
                  ) : isScreenShared ? (
                    <Monitor className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                  ) : (
                    <MonitorOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>{isScreenShareStarting ? 'Wähle Bildschirm...' : 'Bildschirm teilen'}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {isScreenShareStarting ? '...' : isScreenShared ? 'EIN' : 'AUS'}
                </span>
              </button>
              {screenShareError && (
                <div className="px-2.5 py-2 rounded-xl bg-amber-950/50 border border-amber-500/35 text-[11px] text-amber-100 space-y-1.5">
                  <p className="leading-snug">{screenShareError.message}</p>
                  {screenShareError.isIframeBlocked && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold transition cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Im neuen Tab öffnen</span>
                    </a>
                  )}
                </div>
              )}
            </div>
          )}

          {onToggleAlwaysListening && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onToggleAlwaysListening}
                className={`flex-1 py-2 px-3 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                  isAlwaysListening
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200 hover:bg-cyan-500/30'
                    : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-cyan-300'
                }`}
              >
                <span className="flex items-center gap-2">
                  {isAlwaysListening ? (
                    <Mic className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  )}
                  <span>Dauerhören</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums">
                  {isAlwaysListening ? 'EIN' : 'AUS'}
                </span>
              </button>

              {isSpeaking && onStopSpeaking && (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="px-2.5 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Sprachausgabe stoppen"
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>Stumm</span>
                </button>
              )}
            </div>
          )}

          {onToggleLiveVoice && (
            <button
              type="button"
              onClick={() => {
                onToggleLiveVoice();
                onClose();
              }}
              className={`w-full py-2 px-3 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                isLiveVoiceActive
                  ? 'bg-emerald-600/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-600/30'
                  : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-emerald-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {isLiveVoiceActive ? (
                  <PhoneOff className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                ) : (
                  <PhoneCall className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span>Live-Sprachgespräch</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {isLiveVoiceActive ? 'AKTIV' : 'START'}
              </span>
            </button>
          )}

          {onOpenPcBridge && (
            <button
              type="button"
              onClick={() => {
                onOpenPcBridge();
                onClose();
              }}
              className={`w-full py-2 px-3.5 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                isPcBridgeConnected
                  ? 'bg-emerald-600/15 border-emerald-400/45 text-emerald-200 hover:bg-emerald-600/25'
                  : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 hover:border-sky-500/40 text-slate-200 hover:text-sky-300'
              }`}
            >
              <span className="flex items-center gap-2">
                <Laptop className={`w-3.5 h-3.5 shrink-0 ${isPcBridgeConnected ? 'text-emerald-300' : 'text-sky-400'}`} />
                <span>PC-Brücke (Überall schreiben, Apps)</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {isPcBridgeConnected ? 'AKTIV' : 'SETUP'}
              </span>
            </button>
          )}

          {onOpenBlueprints && (
            <button
              type="button"
              onClick={() => {
                onOpenBlueprints();
                onClose();
              }}
              className="w-full py-2 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-800/90 border border-white/10 hover:border-sky-500/40 text-slate-200 hover:text-sky-300 font-medium text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Baupläne & Konstruktion</span>
            </button>
          )}

          {onOpenLearning && (
            <button
              type="button"
              onClick={() => {
                onOpenLearning();
                onClose();
              }}
              className="w-full py-2 px-3 rounded-xl bg-slate-900/80 hover:bg-slate-800/90 border border-white/10 hover:border-blue-500/40 text-slate-200 hover:text-blue-300 font-medium text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span>Persönlichkeit, Skills & USER.md</span>
            </button>
          )}

          <div className="relative pt-0.5">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Suchverlauf durchsuchen..."
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="p-1 text-slate-500 hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                title="Suche leeren"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {queryLower && (
            <div className="text-[11px] text-slate-400 flex items-center justify-between px-0.5 tabular-nums">
              <span>Treffer für „{searchQuery.trim()}“</span>
              <span className="font-mono text-cyan-300">{filteredChats.length}</span>
            </div>
          )}
        </div>

        {/* Chat Sessions List */}
        <div className="p-2.5 space-y-4">
          {!isLoadingChats && chats.length > 0 && onDeleteAllChats && (
            <div className="px-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-slate-400">
                Gespeicherte Chats ({chats.length})
              </span>
              {confirmDeleteAll ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteAllChats();
                      setConfirmDeleteAll(false);
                    }}
                    className="px-2 py-0.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold transition cursor-pointer"
                  >
                    Alle löschen
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition cursor-pointer"
                  >
                    Abbr.
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="text-[11px] text-slate-400 hover:text-rose-400 transition cursor-pointer"
                >
                  Alle löschen
                </button>
              )}
            </div>
          )}

          {isLoadingChats ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
              <span>Lade gespeicherte Chats...</span>
            </div>
          ) : filteredChats.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2 text-slate-500">
              <MessageSquare className="w-6 h-6 mx-auto text-slate-700" />
              <p className="text-xs leading-relaxed">
                {queryLower
                  ? 'Keine passenden Chats im Suchverlauf gefunden.'
                  : 'Noch keine gespeicherten Chats vorhanden. Schreiben oder sprechen Sie eine Nachricht, um den Verlauf zu starten.'}
              </p>
            </div>
          ) : (
            (['Heute', 'Letzte 7 Tage', 'Älter'] as const).map((bucket) => {
              const items = groupedChats[bucket];
              if (!items || items.length === 0) return null;

              return (
                <div key={bucket} className="space-y-1">
                  <div className="px-2 pb-1 text-[11px] font-medium text-slate-500">
                    {bucket}
                  </div>
                  {items.map((chat) => {
                    const isActive = chat.id === activeChatId;
                    const isConfirming = confirmDeleteId === chat.id;
                    const isDeleting = deletingChatId === chat.id;
                    const snippet = getSearchSnippet(chat, queryLower);

                    return (
                      <div
                        key={chat.id}
                        className={`group rounded-xl border transition flex items-start justify-between gap-2 px-2.5 py-2 ${
                          isActive
                            ? 'bg-blue-950/35 border-blue-500/45 text-white'
                            : 'bg-transparent border-transparent hover:bg-slate-900/70 hover:border-white/10 text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectChat(chat.id);
                            onClose();
                          }}
                          className="flex-1 min-w-0 text-left space-y-0.5 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold truncate ${
                                isActive ? 'text-blue-300' : 'text-slate-100'
                              }`}
                            >
                              {chat.title}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0 tabular-nums">
                              {formatRelativeTime(chat.updatedAtMs)}
                            </span>
                          </div>
                          {snippet && (
                            <p className="text-[11px] text-slate-400 line-clamp-1 leading-snug">
                              {snippet}
                            </p>
                          )}
                        </button>

                        <div className="flex items-center shrink-0 pt-0.5">
                          {isConfirming ? (
                            <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-500/40 rounded-lg px-1.5 py-0.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={async (e) => {
                                  e.stopPropagation();
                                  setDeletingChatId(chat.id);
                                  try {
                                    await onDeleteChat(chat.id);
                                  } finally {
                                    setDeletingChatId(null);
                                    setConfirmDeleteId(null);
                                  }
                                }}
                                className="px-1.5 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer flex items-center gap-1 disabled:opacity-50"
                                title="Chat endgültig löschen"
                              >
                                <Check className="w-3 h-3" />
                                <span>Ja</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(null);
                                }}
                                className="p-1 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
                                title="Abbrechen"
                                aria-label="Löschen abbrechen"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteAll(false);
                                setConfirmDeleteId(chat.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 opacity-75 hover:opacity-100 transition cursor-pointer"
                              title="Chat löschen"
                              aria-label="Chat löschen"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
        </div>

        {/* Account Footer inside Drawer */}
        <div className="p-3 border-t border-slate-800 bg-slate-950 shrink-0">
          {user ? (
            <div className="flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Nutzer'}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-lg object-cover border border-cyan-500/30 shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-lg bg-cyan-950 border border-cyan-500/40 text-cyan-300 flex items-center justify-center font-bold text-xs shrink-0">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {user.displayName || 'Google Konto'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {user.email || 'Synchronisiert'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-rose-400 transition cursor-pointer shrink-0"
                title="Abmelden"
                aria-label="Abmelden"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogin}
              disabled={isLoggingIn}
              className="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5 text-cyan-400" />
              <span>{isLoggingIn ? 'Verbinde...' : 'Mit Google anmelden (Konto-Verlauf)'}</span>
            </button>
          )}
        </div>
      </aside>
    </div>
  );
};
