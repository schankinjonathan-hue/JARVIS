import React, { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Volume2,
  Camera,
  CameraOff,
  Trash2,
  Send,
  ExternalLink,
  Hand,
} from 'lucide-react';
import type { JarvisVoiceName } from '../hooks/useJarvisVoice';
import type { LiveConversationStatus, LiveVoiceTurn } from '../hooks/useLiveVoiceConversation';

interface Props {
  status: LiveConversationStatus;
  isMicMuted: boolean;
  isAiSpeaking: boolean;
  isCameraShared: boolean;
  isCameraHardwareEnabled: boolean;
  inputLevel: number;
  outputLevel: number;
  liveUserText: string;
  liveAiText: string;
  turns: LiveVoiceTurn[];
  errorMessage: string | null;
  toolStatusText: string | null;
  startedAtMs: number | null;
  voiceName: JarvisVoiceName;
  onVoiceChange: (voiceName: JarvisVoiceName) => void;
  onStartConversation: () => void;
  onStopConversation: () => void;
  onToggleMicMute: () => void;
  onInterruptOutput: () => void;
  onToggleCameraShare: () => void;
  onRequestCameraPermission?: () => Promise<boolean>;
  onSendTextTurn: (text: string) => void;
  onClearTranscript: () => void;
  onOpenSphere: () => void;
}

const VOICE_OPTIONS: Array<{ id: JarvisVoiceName; label: string; character: string }> = [
  { id: 'Charon', label: 'Charon', character: 'Ruhig & präzise' },
  { id: 'Fenrir', label: 'Fenrir', character: 'Tief & markant' },
  { id: 'Puck', label: 'Puck', character: 'Lebendig & direkt' },
  { id: 'Kore', label: 'Kore', character: 'Klar & ausgewogen' },
  { id: 'Zephyr', label: 'Zephyr', character: 'Leicht & warm' },
];

const QUICK_STARTERS = [
  'Was steht heute in meinem Kalender?',
  'Fasse mir meine aktuellen Aufgaben zusammen.',
  'Wie wird das Wetter heute in Berlin?',
  'Stell einen Timer auf 5 Minuten.',
];

function formatDuration(startedAtMs: number | null, nowMs: number): string {
  if (!startedAtMs) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - startedAtMs) / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const VoiceConversationHub: React.FC<Props> = ({
  status,
  isMicMuted,
  isAiSpeaking,
  isCameraShared,
  isCameraHardwareEnabled,
  inputLevel,
  outputLevel,
  liveUserText,
  liveAiText,
  turns,
  errorMessage,
  toolStatusText,
  startedAtMs,
  voiceName,
  onVoiceChange,
  onStartConversation,
  onStopConversation,
  onToggleMicMute,
  onInterruptOutput,
  onToggleCameraShare,
  onRequestCameraPermission,
  onSendTextTurn,
  onClearTranscript,
  onOpenSphere,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [textDraft, setTextDraft] = useState('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  const isActive = status === 'connecting' || status === 'connected';

  useEffect(() => {
    if (!startedAtMs || status !== 'connected') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAtMs, status]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns.length, liveUserText, liveAiText]);

  const statusMeta =
    status === 'connected'
      ? { label: isAiSpeaking ? '● J.A.R.V.I.S. spricht' : '● Verbunden — hörbereit', tone: 'text-emerald-400' }
      : status === 'connecting'
        ? { label: '▲ Verbindung wird aufgebaut...', tone: 'text-amber-400' }
        : status === 'error'
          ? { label: '✖ Verbindung unterbrochen', tone: 'text-rose-400' }
          : { label: '○ Bereit für Gespräch', tone: 'text-slate-400' };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = textDraft.trim();
    if (!clean) return;
    setTextDraft('');
    onSendTextTurn(clean);
  };

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-lg font-semibold text-white tracking-tight">Live-Sprachgespräch</h1>
            <span className={`text-xs font-mono ${statusMeta.tone}`}>{statusMeta.label}</span>
            {startedAtMs && status === 'connected' && (
              <span className="text-xs font-mono tabular-nums text-slate-300">
                {formatDuration(startedAtMs, nowMs)}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Direktes Gegensprechen in Echtzeit — Sie können jederzeit unterbrechen, Tools auslösen oder zur 3D-Sphäre wechseln.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isActive && (
            <>
              <button
                type="button"
                onClick={onToggleMicMute}
                className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  isMicMuted
                    ? 'bg-amber-950/60 border-amber-500/40 text-amber-300 hover:bg-amber-900/60'
                    : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-cyan-400" />}
                <span>{isMicMuted ? 'Stummgeschaltet' : 'Mikro aktiv'}</span>
              </button>

              {isAiSpeaking && (
                <button
                  type="button"
                  onClick={onInterruptOutput}
                  className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Hand className="w-3.5 h-3.5 text-amber-400" />
                  <span>Unterbrechen</span>
                </button>
              )}
            </>
          )}

          <button
            type="button"
            onClick={isActive ? onStopConversation : onStartConversation}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
              isActive
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-blue-600 hover:bg-blue-500 text-white'
            }`}
          >
            {isActive ? <PhoneOff className="w-3.5 h-3.5" /> : <PhoneCall className="w-3.5 h-3.5" />}
            <span>{isActive ? 'Gespräch beenden' : 'Gespräch starten'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenSphere}
            className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
          >
            Zur 3D-Sphäre
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="bg-rose-950/60 border border-rose-500/40 rounded-xl px-4 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-3">
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onStartConversation}
            className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            Erneut verbinden
          </button>
        </div>
      )}

      {/* Main Split Console */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Parameter & Audio Column */}
        <div className="lg:col-span-4 space-y-3 bg-slate-900/80 border border-slate-800 rounded-xl p-4">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span className="uppercase tracking-wider font-medium">Audio-Pegel</span>
              <span className="font-mono tabular-nums text-slate-300">
                IN {String(inputLevel).padStart(2, '0')}% / OUT {String(outputLevel).padStart(2, '0')}%
              </span>
            </div>
            <div className="space-y-2">
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="flex items-center gap-1.5">
                    <Mic className="w-3 h-3 text-cyan-400" />
                    Mikrofon
                  </span>
                  <span className="font-mono tabular-nums">{inputLevel}%</span>
                </div>
                <div className="h-1.5 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-cyan-500 transition-[width] duration-75"
                    style={{ width: `${Math.min(100, inputLevel)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="w-3 h-3 text-blue-400" />
                    Sprachausgabe
                  </span>
                  <span className="font-mono tabular-nums">{outputLevel}%</span>
                </div>
                <div className="h-1.5 bg-slate-950 border border-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-[width] duration-75"
                    style={{ width: `${Math.min(100, outputLevel)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800">
            <div className="text-xs uppercase tracking-wider font-medium text-slate-400 mb-2">
              Stimme wählen
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              {VOICE_OPTIONS.map((v) => {
                const selected = v.id === voiceName;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => onVoiceChange(v.id)}
                    className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between transition cursor-pointer ${
                      selected
                        ? 'bg-blue-600/20 border-blue-500/60 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="font-medium">{v.label}</span>
                    <span className="text-[11px] text-slate-400">{v.character}</span>
                  </button>
                );
              })}
            </div>
            {isActive && (
              <p className="text-[11px] text-slate-400 mt-1.5">
                Ein Stimmwechsel wird beim nächsten Gesprächsstart wirksam.
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={onToggleCameraShare}
              className={`w-full px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between transition cursor-pointer ${
                isCameraShared
                  ? 'bg-blue-600/20 border-blue-500/50 text-blue-200'
                  : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="flex items-center gap-2">
                {isCameraShared ? (
                  <Camera className="w-3.5 h-3.5 text-blue-400" />
                ) : (
                  <CameraOff className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>Kamerabild im Gespräch teilen</span>
              </span>
              <span className="font-mono text-[11px]">
                {isCameraShared ? (isCameraHardwareEnabled ? 'AKTIV' : 'WARTET') : 'AUS'}
              </span>
            </button>
            {!isCameraHardwareEnabled && onRequestCameraPermission && (
              <button
                type="button"
                onClick={() => void onRequestCameraPermission()}
                className="w-full px-3 py-2 rounded-lg border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-900/40 text-cyan-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Kamera Zugriff erlauben</span>
              </button>
            )}
          </div>

          <div className="pt-3 border-t border-slate-800">
            <div className="text-xs uppercase tracking-wider font-medium text-slate-400 mb-2">
              Gesprächsimpulse
            </div>
            <div className="space-y-1.5">
              {QUICK_STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => onSendTextTurn(starter)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950/60 hover:bg-slate-800 text-left text-xs text-slate-300 hover:text-white transition cursor-pointer"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Live Transcript Stage */}
        <div className="lg:col-span-8 bg-slate-900/80 border border-slate-800 rounded-xl flex flex-col min-h-[460px] max-h-[68vh]">
          <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <span className="text-xs font-medium text-slate-300">Live-Protokoll</span>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {turns.length} {turns.length === 1 ? 'Beitrag' : 'Beiträge'}
              </span>
              {toolStatusText && (
                <span className="text-xs font-mono text-cyan-400 truncate">{toolStatusText}</span>
              )}
            </div>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={onClearTranscript}
                className="px-2.5 py-1 rounded-lg border border-slate-800 hover:border-slate-700 text-xs text-slate-400 hover:text-slate-200 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3 h-3" />
                <span>Leeren</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {turns.length === 0 && !liveUserText && !liveAiText ? (
              <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
                <p className="text-sm font-medium text-slate-200">
                  {isActive ? 'Ich höre zu — sprechen Sie einfach los.' : 'Noch kein Live-Gespräch aktiv.'}
                </p>
                <p className="text-xs text-slate-400 max-w-md mt-1.5 leading-relaxed">
                  Im Live-Sprachgespräch sprechen Sie flüssig hin und her wie am Telefon. Sie können Fragen stellen, Timer setzen, Musik starten oder Bereiche öffnen — auch wenn Sie wieder zur 3D-Sphäre wechseln.
                </p>
                {!isActive && (
                  <button
                    type="button"
                    onClick={onStartConversation}
                    className="mt-4 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>Gespräch jetzt starten</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {turns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed border ${
                        turn.role === 'user'
                          ? 'bg-blue-950/60 border-blue-800/60 text-blue-100'
                          : 'bg-slate-950/90 border-slate-800 text-slate-100'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-4 mb-1">
                        <span className="text-[11px] font-medium text-slate-400">
                          {turn.role === 'user' ? 'Sie' : 'J.A.R.V.I.S.'}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-500">
                          {new Date(turn.timestamp).toLocaleTimeString('de-DE', {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap">{turn.text}</p>
                      {turn.sources && turn.sources.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-slate-800/80 flex flex-wrap gap-2">
                          {turn.sources.map((src, idx) => (
                            <a
                              key={`${turn.id}-src-${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[11px] text-cyan-400 hover:text-cyan-300 inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[200px]">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {liveUserText && (
                  <div className="flex flex-col items-end">
                    <div className="max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm border border-blue-700/50 bg-blue-950/40 text-blue-200">
                      <span className="block text-[11px] font-medium text-blue-300 mb-0.5">
                        Sie (live)
                      </span>
                      <p>{liveUserText}</p>
                    </div>
                  </div>
                )}

                {liveAiText && (
                  <div className="flex flex-col items-start">
                    <div className="max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm border border-cyan-800/50 bg-slate-950 text-slate-100">
                      <span className="block text-[11px] font-medium text-cyan-400 mb-0.5">
                        J.A.R.V.I.S. (spricht)
                      </span>
                      <p>{liveAiText}</p>
                    </div>
                  </div>
                )}
                <div ref={transcriptEndRef} />
              </>
            )}
          </div>

          <form onSubmit={handleSubmitText} className="p-3 border-t border-slate-800 flex items-center gap-2">
            <input
              type="text"
              data-jarvis-command-input="true"
              value={textDraft}
              onChange={(e) => setTextDraft(e.target.value)}
              placeholder="Optional: Stichwort ins laufende Sprachgespräch senden..."
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-blue-500 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 outline-none"
            />
            <button
              type="submit"
              disabled={!textDraft.trim()}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Senden</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
