import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import {
  checkLocalBridgeStatus,
  copyTextToComputerClipboard,
  downloadPcBridgeScript,
  getOrCreateBridgeToken,
  type LocalBridgeStatus,
} from '../services/computerControl';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onStatusChange?: (connected: boolean) => void;
}

export const PcBridgeModal: React.FC<Props> = ({ isOpen, onClose, onStatusChange }) => {
  const [status, setStatus] = useState<LocalBridgeStatus>({ connected: false });
  const [checking, setChecking] = useState(false);
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedMacCmd, setCopiedMacCmd] = useState(false);
  const [downloadedFile, setDownloadedFile] = useState<string | null>(null);
  const token = getOrCreateBridgeToken();

  const refreshStatus = async () => {
    setChecking(true);
    try {
      const next = await checkLocalBridgeStatus(900);
      setStatus(next);
      onStatusChange?.(next.connected);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void refreshStatus();
    const poll = window.setInterval(() => {
      void checkLocalBridgeStatus(650).then((next) => {
        setStatus(next);
        onStatusChange?.(next.connected);
      });
    }, 2000);
    return () => window.clearInterval(poll);
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#040a1a] border border-sky-500/40 shadow-[0_24px_70px_rgba(2,6,23,0.95)] overflow-hidden text-slate-100 max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#071127] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Laptop className="w-4 h-4 text-sky-400 shrink-0" />
            <h2 className="text-sm font-semibold tracking-wide truncate">
              PC-Brücke — Dauerhafte Voll-Steuerung
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs overflow-y-auto">
          <div
            className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
              status.connected
                ? 'bg-emerald-950/40 border-emerald-500/45 text-emerald-100'
                : 'bg-slate-900/80 border-white/10 text-slate-300'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold">
                  {status.connected
                    ? `Verbunden mit ${status.hostname || 'deinem PC'}`
                    : 'Hintergrund-Brücke noch nicht gestartet'}
                </p>
                {status.connected && status.autostart && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-medium whitespace-nowrap">
                    <ShieldCheck className="w-3 h-3" />
                    Autostart / Hintergrund aktiv
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">
                {status.connected
                  ? 'J.A.R.V.I.S. läuft aktiv im Hintergrund — auch wenn du auf anderen Programmen bist. Maus, Tastatur, Apps, Fenster, Ordner, Lautstärke, Helligkeit, Desktop-Sicht und System-Einstellungen sind bereit.'
                  : 'Installiere die Brücke einmalig: Sie läuft unsichtbar im Hintergrund weiter (auch wenn du nicht im Browser-Tab bist) und startet automatisch beim Hochfahren.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refreshStatus()}
              disabled={checking}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>Prüfen</span>
            </button>
          </div>

          <div className="space-y-2.5">
            <p className="font-semibold text-slate-200">
              1. Einmalig installieren (läuft immer im Hintergrund):
            </p>

            <button
              type="button"
              onClick={() => {
                const file = downloadPcBridgeScript('windows-autostart');
                setDownloadedFile(file);
              }}
              className="w-full p-3.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-sky-100 text-[13px]">
                  <Download className="w-4 h-4 text-sky-300 shrink-0" />
                  <span>Dauerhaft im Hintergrund (Windows Autostart .bat)</span>
                </div>
                <span className="px-2 py-0.5 rounded-md bg-sky-400/20 border border-sky-300/40 text-sky-200 text-[10px] font-semibold whitespace-nowrap shrink-0">
                  Empfohlen
                </span>
              </div>
              <p className="text-[11px] text-slate-200 mt-1.5 leading-relaxed">
                Einmal doppelklicken: Richtet Autostart + unsichtbaren Hintergrunddienst ein (kein offenes Fenster, startet bei jedem PC-Start automatisch und startet bei Abbruch sofort neu).
              </p>
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const file = downloadPcBridgeScript('windows-bat');
                  setDownloadedFile(file);
                }}
                className="p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 font-semibold text-slate-100">
                  <Download className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>Windows Live-Fenster (.bat)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Nur für diese Sitzung mit sichtbarem Konsolenfenster.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  const file = downloadPcBridgeScript('node-mjs');
                  setDownloadedFile(file);
                }}
                className="p-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/15 text-left transition cursor-pointer"
              >
                <div className="flex items-center gap-2 font-semibold text-slate-100">
                  <Terminal className="w-4 h-4 text-cyan-400 shrink-0" />
                  <span>Mac / Linux (.mjs)</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Mit <span className="font-mono text-slate-200">--install-autostart</span> dauerhaft einrichten.
                </p>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/80 border border-white/10">
              <code className="font-mono text-[11px] text-slate-300 truncate">
                node jarvis-pc-bridge.mjs --install-autostart
              </code>
              <button
                type="button"
                onClick={() => {
                  void copyTextToComputerClipboard('node jarvis-pc-bridge.mjs --install-autostart').then(
                    (ok) => {
                      if (ok) {
                        setCopiedMacCmd(true);
                        window.setTimeout(() => setCopiedMacCmd(false), 1800);
                      }
                    }
                  );
                }}
                className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedMacCmd ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedMacCmd ? 'Kopiert' : 'Befehl'}</span>
              </button>
            </div>

            {downloadedFile && (
              <p className="text-[11px] text-sky-300">
                Heruntergeladen: <span className="font-mono">{downloadedFile}</span> — starte die Datei, die Verbindung springt innerhalb weniger Sekunden automatisch auf „Verbunden“.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="font-semibold text-slate-200">
              2. Dein persönlicher Sicherheitsschlüssel (bereits eingebaut):
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-white/10 font-mono text-[11px] text-sky-200 truncate">
                {token}
              </code>
              <button
                type="button"
                onClick={() => {
                  void copyTextToComputerClipboard(token).then((ok) => {
                    if (ok) {
                      setCopiedToken(true);
                      window.setTimeout(() => setCopiedToken(false), 1800);
                    }
                  });
                }}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 flex items-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedToken ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedToken ? 'Kopiert' : 'Kopieren'}</span>
              </button>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-900/60 border border-white/10 text-[11px] text-slate-300 space-y-1 leading-relaxed">
            <p className="font-semibold text-slate-200">Alles auf dem Computer direkt steuern:</p>
            <p>
              „Minimiere Chrome“ · „Zeig meinen Desktop“ · „Öffne meinen Downloads-Ordner“ · „Lautstärke auf 40 %“ · „Helligkeit hoch“ · „Dark Mode an“ · „Drück Win+E“ · „Schreib in Discord …“ · „Mach einen Screenshot“ · „Sperr den PC“
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
