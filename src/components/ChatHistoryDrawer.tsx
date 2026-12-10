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
} from 'lucide-react';
import type { ChatSession } from '../services/chatHistory';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  chats: ChatSession[];
  activeChatId: string;
  isLoadingChats?: boolean;
  isLoggingIn?: boolean;
  isCameraEnabled?: boolean;
  onToggleCamera?: (next?: boolean) => void;
  isScreenShared?: boolean;
  onToggleScreenShare?: () => void;
  isAlwaysListening?: boolean;
  isSpeaking?: boolean;
  onToggleAlwaysListening?: () => void;
  onStopSpeaking?: () => void;
  onSelectChat: (chatId: string) => void;
  onNewChat: () => void;
  onDeleteChat: (chatId: string) => void;
  onOpenLearning?: () => void;
  onOpenBlueprints?: () => void;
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
  isLoadingChats = false,
  isLoggingIn = false,
  isCameraEnabled = false,
  onToggleCamera,
  isScreenShared = false,
  onToggleScreenShare,
  isAlwaysListening = false,
  isSpeaking = false,
  onToggleAlwaysListening,
  onStopSpeaking,
  onSelectChat,
  onNewChat,
  onDeleteChat,
  onOpenLearning,
  onOpenBlueprints,
  isLiveVoiceActive = false,
  onToggleLiveVoice,
  onLogin,
  onLogout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setConfirmDeleteId(null);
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
        className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over Futuristic HUD Drawer Panel */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Steuerung und Chatverlauf"
        className="relative z-10 w-[86vw] max-w-xs sm:max-w-sm h-full bg-[#030712]/95 backdrop-blur-2xl border-r border-blue-500/20 shadow-[0_0_50px_rgba(2,6,23,0.95)] flex flex-col overflow-hidden"
      >
        {/* Top Header + Close */}
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-display font-semibold text-white tracking-wider uppercase truncate">
              Steuerung & Verlauf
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

        {/* Controls + Search Input */}
        <div className="p-3.5 space-y-2 border-b border-white/10 shrink-0">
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
            <button
              type="button"
              onClick={() => {
                onToggleScreenShare();
                onClose();
              }}
              className={`w-full py-2 px-3.5 rounded-xl border font-medium text-xs flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                isScreenShared
                  ? 'bg-sky-600/20 border-sky-400/50 text-sky-200 hover:bg-sky-600/30'
                  : 'bg-slate-900/80 hover:bg-slate-800/90 border-white/10 text-slate-200 hover:text-sky-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {isScreenShared ? (
                  <Monitor className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                ) : (
                  <MonitorOff className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
                <span>Bildschirm teilen</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums">
                {isScreenShared ? 'EIN' : 'AUS'}
              </span>
            </button>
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
        <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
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
                  <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {bucket}
                  </div>
                  {items.map((chat) => {
                    const isActive = chat.id === activeChatId;
                    const isConfirming = confirmDeleteId === chat.id;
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
                            <div className="flex items-center gap-0.5 bg-rose-950/90 border border-rose-500/40 rounded-lg px-1 py-0.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteChat(chat.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="p-1 text-rose-300 hover:text-white cursor-pointer"
                                title="Chat endgültig löschen"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(null);
                                }}
                                className="p-1 text-slate-400 hover:text-white cursor-pointer"
                                title="Abbrechen"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(chat.id);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-slate-800/80 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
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
