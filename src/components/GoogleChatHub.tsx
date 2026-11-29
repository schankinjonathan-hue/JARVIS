import React, { useState, useEffect, useCallback } from 'react';
import {
  MessageSquare,
  RefreshCw,
  Send,
  Plus,
  Users,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Hash,
  Sparkles,
  LogIn,
} from 'lucide-react';
import {
  ChatSpace,
  ChatMessageItem,
  ChatMember,
  GoogleChatApiError,
  GOOGLE_CHAT_CONSOLE_CONFIG_URL,
  listChatSpaces,
  listSpaceMessages,
  listSpaceMembers,
  sendChatMessage,
  createChatSpace,
  deleteChatMessage,
} from '../services/googleChat';
import { ConfirmationRequest } from './ConfirmationModal';

interface Props {
  isLoggedIn: boolean;
  onLoginRequest: () => void;
  onRequestConfirm: (req: ConfirmationRequest) => void;
  onNotifyJarvis?: (msg: string) => void;
}

export const GoogleChatHub: React.FC<Props> = ({
  isLoggedIn,
  onLoginRequest,
  onRequestConfirm,
  onNotifyJarvis,
}) => {
  const [spaces, setSpaces] = useState<ChatSpace[]>([]);
  const [selectedSpace, setSelectedSpace] = useState<ChatSpace | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoadingSpaces, setIsLoadingSpaces] = useState(false);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [apiError, setApiError] = useState<{
    message: string;
    code?: string;
    consoleUrl?: string;
  } | null>(null);

  const [messageInput, setMessageInput] = useState('');
  const [isDraftingAi, setIsDraftingAi] = useState(false);
  const [showCreateSpace, setShowCreateSpace] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');

  const selectedSpaceRef = React.useRef<ChatSpace | null>(selectedSpace);
  selectedSpaceRef.current = selectedSpace;

  const loadSpaces = useCallback(async () => {
    if (!isLoggedIn) return;
    setIsLoadingSpaces(true);
    setApiError(null);
    try {
      const fetched = await listChatSpaces();
      setSpaces(fetched);
      if (fetched.length > 0 && !selectedSpaceRef.current) {
        setSelectedSpace(fetched[0]);
      }
    } catch (err: any) {
      if (err instanceof GoogleChatApiError) {
        setApiError({
          message: err.message,
          code: err.code,
          consoleUrl: err.consoleUrl,
        });
      } else {
        setApiError({
          message: err?.message || 'Fehler beim Laden der Google Chat Bereiche.',
        });
      }
    } finally {
      setIsLoadingSpaces(false);
    }
  }, [isLoggedIn]);

  const loadSpaceDetails = useCallback(async (space: ChatSpace) => {
    setIsLoadingMessages(true);
    try {
      const [msgs, mems] = await Promise.all([
        listSpaceMessages(space.name),
        listSpaceMembers(space.name),
      ]);
      setMessages(msgs);
      setMembers(mems);
    } catch (err: any) {
      setMembers([]);
      if (err instanceof GoogleChatApiError) {
        setApiError({
          message: err.message,
          code: err.code,
          consoleUrl: err.consoleUrl,
        });
      }
    } finally {
      setIsLoadingMessages(false);
    }
  }, []);

  useEffect(() => {
    if (isLoggedIn) {
      loadSpaces();
    }
  }, [isLoggedIn, loadSpaces]);

  useEffect(() => {
    if (selectedSpace && isLoggedIn) {
      loadSpaceDetails(selectedSpace);
    }
  }, [selectedSpace, isLoggedIn, loadSpaceDetails]);

  const handleSendMessageConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSpace || !messageInput.trim()) return;
    const textToSend = messageInput.trim();
    const spaceLabel = selectedSpace.displayName || selectedSpace.name;

    onRequestConfirm({
      type: 'chat_action',
      title: 'Google Chat Nachricht absenden',
      description: `Möchten Sie folgende Nachricht in "${spaceLabel}" senden?`,
      details: {
        Bereich: spaceLabel,
        Nachricht: textToSend,
      },
      onConfirm: async () => {
        await sendChatMessage(selectedSpace.name, textToSend);
        setMessageInput('');
        await loadSpaceDetails(selectedSpace);
        if (onNotifyJarvis) {
          onNotifyJarvis(`Nachricht wurde in Google Chat Bereich ${spaceLabel} gesendet, Sir.`);
        }
      },
    });
  };

  const handleCreateSpaceConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSpaceName.trim()) return;
    const displayName = newSpaceName.trim();

    onRequestConfirm({
      type: 'chat_action',
      title: 'Neuen Google Chat Bereich erstellen',
      description: `Möchten Sie den Google Chat Bereich "${displayName}" anlegen?`,
      details: {
        Name: displayName,
        Typ: 'SPACE (Team-Bereich)',
      },
      onConfirm: async () => {
        const created = await createChatSpace(displayName, 'SPACE');
        setNewSpaceName('');
        setShowCreateSpace(false);
        await loadSpaces();
        setSelectedSpace(created);
        if (onNotifyJarvis) {
          onNotifyJarvis(`Google Chat Bereich ${displayName} wurde erstellt, Sir.`);
        }
      },
    });
  };

  const handleDeleteMessageConfirm = (msg: ChatMessageItem) => {
    onRequestConfirm({
      type: 'delete_task',
      title: 'Google Chat Nachricht löschen',
      description: 'Möchten Sie diese Nachricht dauerhaft aus dem Google Chat Bereich entfernen?',
      details: {
        Absender: msg.sender?.displayName || 'Unbekannt',
        Inhalt: msg.text || '(Medien/Anhang)',
      },
      onConfirm: async () => {
        await deleteChatMessage(msg.name);
        if (selectedSpace) {
          await loadSpaceDetails(selectedSpace);
        }
      },
    });
  };

  const handleAiDraft = async () => {
    if (!selectedSpace) return;
    setIsDraftingAi(true);
    try {
      const recentContext = messages
        .slice(-5)
        .map((m) => `${m.sender?.displayName || 'Mitglied'}: ${m.text || ''}`)
        .join('\n');

      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: `Formuliere einen kurzen, professionellen Google-Chat-Antwortvorschlag (nur den Nachrichtentext, ohne Begrüßung an Sir) passend zu diesem Chatverlauf im Bereich "${
            selectedSpace.displayName || selectedSpace.name
          }":\n${recentContext || 'Kurze freundliche Status-Nachricht an das Team.'}`,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.reply) {
          setMessageInput(data.reply);
        }
      }
    } catch (e) {
      console.warn('AI chat draft error:', e);
    } finally {
      setIsDraftingAi(false);
    }
  };

  const filteredSpaces = spaces.filter((s) =>
    (s.displayName || s.name).toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-3.5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-950/60 border border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-emerald-400" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Google Chat Workspace-Zentrale
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Bereiche, Direktnachrichten & Team-Kommunikation direkt mit J.A.R.V.I.S. verwalten.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadSpaces}
            disabled={isLoadingSpaces || !isLoggedIn}
            className="p-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-500/40 text-slate-300 hover:text-white transition cursor-pointer disabled:opacity-40"
            title="Aktualisieren"
          >
            <RefreshCw className={`w-4 h-4 ${isLoadingSpaces ? 'animate-spin text-emerald-400' : ''}`} />
          </button>

          {isLoggedIn && (
            <button
              type="button"
              onClick={() => setShowCreateSpace(!showCreateSpace)}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 hover:brightness-110 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Neuer Bereich</span>
            </button>
          )}
        </div>
      </div>

      {/* Create New Space inline form */}
      {showCreateSpace && isLoggedIn && (
        <form
          onSubmit={handleCreateSpaceConfirm}
          className="p-3.5 rounded-2xl bg-slate-950/90 border border-emerald-500/40 flex flex-col sm:flex-row gap-2.5 items-center"
        >
          <input
            type="text"
            required
            value={newSpaceName}
            onChange={(e) => setNewSpaceName(e.target.value)}
            placeholder="Name des neuen Chat-Bereichs (z.B. Stark Engineering)"
            className="flex-1 w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 focus:outline-none text-xs text-white"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowCreateSpace(false)}
              className="px-3 py-2 text-xs rounded-xl bg-slate-800 text-slate-300 cursor-pointer"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 cursor-pointer"
            >
              Weiter zur Bestätigung
            </button>
          </div>
        </form>
      )}

      {/* Prerequisite / Error Banner */}
      {apiError && (
        <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-500/50 text-xs text-amber-200 space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p className="font-semibold text-amber-100">{apiError.message}</p>
              <p className="text-[11px] text-amber-200/80 leading-relaxed">
                <strong>Voraussetzungen für Google Chat:</strong> (1) Ein <strong>Google Workspace Business- oder Enterprise-Konto</strong> (private @gmail.com-Konten werden von Google Chat API nicht unterstützt). (2) Einmalige Konfiguration der Chat-App (Name, Avatar-URL, Beschreibung) in der Google Cloud Console.
              </p>
              <a
                href={apiError.consoleUrl || GOOGLE_CHAT_CONSOLE_CONFIG_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-semibold transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Google Chat App in Cloud Console konfigurieren</span>
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Not Logged In State */}
      {!isLoggedIn ? (
        <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-slate-800 space-y-3">
          <MessageSquare className="w-8 h-8 text-emerald-400 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-white">Mit Google Workspace verbinden</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Melden Sie sich mit Ihrem Google Workspace Business/Enterprise-Konto an, um Ihre Google Chat Bereiche und Nachrichten anzuzeigen.
            </p>
          </div>
          <button
            type="button"
            onClick={onLoginRequest}
            className="px-4 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-bold text-xs inline-flex items-center gap-2 transition cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Mit Google verbinden</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Spaces Sidebar */}
          <div className="lg:col-span-4 rounded-2xl bg-slate-950/75 border border-slate-800 p-3 flex flex-col gap-2.5 h-[calc(100vh-270px)] min-h-[380px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Chat-Bereich suchen..."
              className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-emerald-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />

            <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
              {filteredSpaces.length === 0 && !isLoadingSpaces && (
                <p className="text-xs text-slate-500 text-center py-6">
                  Keine Google Chat Bereiche gefunden.
                </p>
              )}

              {filteredSpaces.map((space) => {
                const isSelected = selectedSpace?.name === space.name;
                return (
                  <button
                    key={space.name}
                    type="button"
                    onClick={() => setSelectedSpace(space)}
                    className={`w-full text-left p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 ${
                      isSelected
                        ? 'bg-emerald-950/40 border-emerald-500/60 text-white'
                        : 'bg-slate-900/50 border-slate-800/80 hover:border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Hash className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {space.displayName || 'Direktnachricht'}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {space.spaceType || space.type || 'SPACE'}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages Panel */}
          <div className="lg:col-span-8 rounded-2xl bg-slate-950/85 border border-slate-800 flex flex-col overflow-hidden h-[calc(100vh-270px)] min-h-[380px]">
            {selectedSpace ? (
              <>
                <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-950 flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <Hash className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h3 className="text-sm font-bold text-white truncate">
                      {selectedSpace.displayName || selectedSpace.name}
                    </h3>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{members.length} Mitglieder</span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {isLoadingMessages ? (
                    <div className="text-center text-xs text-slate-400 py-8 font-mono">
                      Lade Nachrichten...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="text-center text-xs text-slate-500 py-8">
                      Noch keine Nachrichten in diesem Bereich.
                    </div>
                  ) : (
                    messages.map((msg) => (
                      <div
                        key={msg.name}
                        className="p-3 rounded-xl bg-slate-900/75 border border-slate-800/90 group flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-emerald-300">
                              {msg.sender?.displayName || 'Workspace-Mitglied'}
                            </span>
                            {msg.createTime && (
                              <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                {new Date(msg.createTime).toLocaleString('de-DE', {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed">
                            {msg.text || msg.formattedText || '(Anhang/Karte)'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleDeleteMessageConfirm(msg)}
                          className="p-1 text-slate-500 hover:text-rose-400 rounded opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                          title="Nachricht löschen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={handleSendMessageConfirm}
                  className="p-2.5 border-t border-slate-800 bg-slate-950 flex items-center gap-2 shrink-0"
                >
                  <button
                    type="button"
                    onClick={handleAiDraft}
                    disabled={isDraftingAi}
                    className="px-2.5 py-2 rounded-xl bg-slate-900 border border-slate-700 hover:border-emerald-400 text-emerald-300 text-xs font-semibold flex items-center gap-1 transition cursor-pointer shrink-0"
                    title="KI-Antwort vorschlagen"
                  >
                    <Sparkles className={`w-3.5 h-3.5 ${isDraftingAi ? 'animate-spin' : ''}`} />
                    <span className="hidden sm:inline">KI-Entwurf</span>
                  </button>

                  <input
                    type="text"
                    value={messageInput}
                    onChange={(e) => setMessageInput(e.target.value)}
                    placeholder={`Nachricht an ${selectedSpace.displayName || 'Bereich'}...`}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-400 focus:outline-none text-xs text-white placeholder-slate-500"
                  />

                  <button
                    type="submit"
                    disabled={!messageInput.trim()}
                    className="px-3.5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Senden</span>
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs p-6 text-center space-y-2">
                <MessageSquare className="w-7 h-7 text-slate-600" />
                <p>Wählen Sie links einen Google Chat Bereich aus.</p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
