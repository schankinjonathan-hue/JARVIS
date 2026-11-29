import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Monitor,
  Tablet,
  Smartphone,
  Code2,
  Eye,
  Copy,
  Check,
  Download,
  Send,
  Maximize2,
  Minimize2,
  RotateCw,
  AlertTriangle,
  Wrench,
  History,
} from 'lucide-react';

export interface GeneratedWebsite {
  id: string;
  title: string;
  summary: string;
  html: string;
  sizeBytes?: number;
  createdAt: string;
}

interface Props {
  website: GeneratedWebsite | null;
  historyVersions?: GeneratedWebsite[];
  isGenerating?: boolean;
  onSelectVersion?: (site: GeneratedWebsite) => void;
  onClose: () => void;
  onIterateWebsite: (instruction: string) => Promise<void>;
}

const QUICK_REFINEMENTS = [
  { label: 'Dunkel-Modus', prompt: 'Füge ein umschaltbares Dunkel-/Hell-Design mit optimalen Kontrasten hinzu.' },
  { label: 'Mobil optimieren', prompt: 'Optimiere Abstände, Navigation und Touch-Flächen gezielt für Smartphones.' },
  { label: 'Mehr Interaktivität', prompt: 'Erweitere die Website um noch reichhaltigere Live-Interaktionen, Filter oder ein interaktives Formular.' },
  { label: 'Typografie verfeinern', prompt: 'Verfeinere Typografie-Hierarchie, Kontraste und den visuellen Feinschliff.' },
];

/**
 * Injects an isolated runtime error listener ONLY into the preview iframe srcDoc clone
 * (never mutates clean exportable website HTML).
 */
function buildMonitoredPreviewHtml(cleanHtml: string, siteId: string): string {
  const monitorScript = `<script>
(function(){
  if (window.__jarvisMonitorAttached) return;
  window.__jarvisMonitorAttached = true;
  var notify = function(msg){
    try { window.parent.postMessage({ type: 'jarvis-preview-error', siteId: ${JSON.stringify(siteId)}, message: String(msg || 'Skriptfehler') }, '*'); } catch(e){}
  };
  window.addEventListener('error', function(e){
    if (e && e.message) notify(e.message + (e.lineno ? ' (Zeile ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(e){
    var r = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unbehandelte Promise-Ablehnung';
    notify(r);
  });
})();
</script>`;

  if (/<head[^>]*>/i.test(cleanHtml)) {
    return cleanHtml.replace(/<head([^>]*)>/i, `<head$1>\n${monitorScript}`);
  }
  return `${monitorScript}\n${cleanHtml}`;
}

export const WebsiteStudioModal: React.FC<Props> = ({
  website,
  historyVersions = [],
  isGenerating = false,
  onSelectVersion,
  onClose,
  onIterateWebsite,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const copyTimerRef = useRef<number | null>(null);
  const revokeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setRuntimeErrors([]);
  }, [website?.id, reloadNonce]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!website) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const onMessage = (ev: MessageEvent) => {
      if (ev?.data?.type === 'jarvis-preview-error' && ev.data.siteId === website.id) {
        const msg = String(ev.data.message || '').trim();
        if (msg) {
          setRuntimeErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg].slice(0, 4)));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onMessage);
    };
  }, [website, onClose]);

  const monitoredSrcDoc = useMemo(() => {
    if (!website) return '';
    return buildMonitoredPreviewHtml(website.html, website.id);
  }, [website]);

  const codeDisplayHtml = useMemo(() => {
    if (!website?.html) return '';
    if (website.html.length <= 220000) return website.html;
    return website.html.replace(
      /<!--\s*JARVIS_EXTENDED_PAYLOAD\s+targetBytes=(\d+)[\s\S]*?JARVIS_EXTENDED_PAYLOAD_END\s*-->/g,
      (_m, bytesStr) => {
        const mb = (Number(bytesStr || 0) / (1024 * 1024)).toFixed(1);
        return `<!-- JARVIS_EXTENDED_PAYLOAD: ${mb} MB Datenpaket (beim Download & Kopieren vollständig enthalten) -->`;
      }
    );
  }, [website]);

  if (!website) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(website.html);
      setCopied(true);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleDownload = () => {
    const slug = (website.title || 'website')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([website.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'website'}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    revokeTimerRef.current = window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editPrompt.trim();
    if (!trimmed || isGenerating) return;
    setEditPrompt('');
    await onIterateWebsite(trimmed);
  };

  const handleAutoFixRuntimeError = async () => {
    if (isGenerating || runtimeErrors.length === 0) return;
    await onIterateWebsite(
      `Behebe diesen JavaScript-Laufzeitfehler sauber im Code, ohne Design oder bestehende Features zu verlieren: ${runtimeErrors.join('; ')}`
    );
  };

  const viewportContainerClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full'
      : viewport === 'tablet'
      ? 'w-[768px] max-w-full'
      : 'w-full';

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#020617]/90 backdrop-blur-xl flex items-center justify-center ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-5'
      }`}
    >
      <div
        className={`w-full bg-[#030712]/95 border border-blue-500/25 shadow-[0_25px_80px_rgba(2,6,23,0.95)] flex flex-col overflow-hidden ${
          isFullscreen ? 'h-screen max-w-none rounded-none border-0' : 'max-w-7xl h-[93vh] rounded-2xl'
        }`}
      >
        {/* Top Toolbar */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#04091a]/90 flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <h3 className="text-sm font-display font-semibold tracking-wide text-white truncate max-w-[240px] sm:max-w-sm">
              {website.title}
            </h3>

            {/* Version Switcher if multiple versions exist in current session */}
            {historyVersions.length > 1 && onSelectVersion && (
              <div className="hidden md:flex items-center gap-1 text-[11px] text-slate-400">
                <History className="w-3.5 h-3.5 text-slate-500 mr-0.5" />
                {historyVersions.map((ver, idx) => {
                  const isActive = ver.id === website.id;
                  return (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => onSelectVersion(ver)}
                      className={`px-2 py-0.5 rounded-md font-mono transition cursor-pointer ${
                        isActive
                          ? 'bg-blue-600/25 text-blue-300 border border-blue-500/50'
                          : 'bg-slate-900/90 text-slate-400 hover:text-white border border-white/10'
                      }`}
                      title={ver.summary || ver.title}
                    >
                      v{idx + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Preview / Code Segmented Toggle */}
            <div className="flex items-center p-0.5 rounded-lg bg-slate-900/90 border border-white/10">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'preview'
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Vorschau</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  viewMode === 'code'
                    ? 'bg-blue-600 text-white font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Code2 className="w-3.5 h-3.5" />
                <span>Code</span>
              </button>
            </div>

            {viewMode === 'preview' && (
              <div className="hidden sm:flex items-center p-0.5 rounded-lg bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setViewport('desktop')}
                  className={`p-1.5 rounded-md transition cursor-pointer ${
                    viewport === 'desktop'
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Desktop-Ansicht"
                >
                  <Monitor className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('tablet')}
                  className={`p-1.5 rounded-md transition cursor-pointer ${
                    viewport === 'tablet'
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Tablet-Ansicht (768px)"
                >
                  <Tablet className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewport('mobile')}
                  className={`p-1.5 rounded-md transition cursor-pointer ${
                    viewport === 'mobile'
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-white'
                  }`}
                  title="Mobil-Ansicht (390px)"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {viewMode === 'preview' && (
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
                title="Vorschau neu laden"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="HTML kopieren"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="Als HTML herunterladen"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((prev) => !prev)}
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
              title={isFullscreen ? 'Vollbild beenden' : 'Vollbild'}
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 hover:text-white transition cursor-pointer"
              title="Schließen (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Runtime Error Detection Banner (1-Click Auto-Fix) */}
        {runtimeErrors.length > 0 && (
          <div className="px-4 py-2 bg-rose-950/70 border-b border-rose-500/40 flex items-center justify-between gap-3 text-xs text-rose-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="truncate font-mono">
                Skript-Hinweis erkannt: {runtimeErrors[0]}
              </span>
            </div>
            <button
              type="button"
              onClick={handleAutoFixRuntimeError}
              disabled={isGenerating}
              className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-slate-950 font-bold text-[11px] flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Wrench className="w-3 h-3" />
              <span>Automatisch beheben</span>
            </button>
          </div>
        )}

        {/* Main Viewport / Code Area */}
        <div className="flex-1 min-h-0 bg-slate-900/60 flex items-center justify-center overflow-hidden p-2 sm:p-4 relative">
          {isGenerating && (
            <div className="absolute inset-0 z-10 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center">
              <div className="px-4 py-3 rounded-xl bg-slate-900 border border-cyan-500/40 text-xs text-cyan-200 flex items-center gap-2.5 shadow-xl">
                <div className="w-4 h-4 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin shrink-0" />
                <span>J.A.R.V.I.S. konstruiert und prüft den Code...</span>
              </div>
            </div>
          )}

          {viewMode === 'preview' ? (
            <div
              className={`h-full bg-white rounded-xl overflow-hidden border border-slate-700/80 shadow-xl transition-all duration-200 ${viewportContainerClass}`}
            >
              <iframe
                key={`${website.id}-${reloadNonce}`}
                title={website.title}
                srcDoc={monitoredSrcDoc}
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                className="w-full h-full border-0 bg-white"
              />
            </div>
          ) : (
            <div className="w-full h-full rounded-xl bg-slate-950 border border-slate-800 overflow-auto p-4">
              <pre className="text-xs font-mono text-slate-200 leading-relaxed whitespace-pre-wrap break-words">
                <code>{codeDisplayHtml}</code>
              </pre>
            </div>
          )}
        </div>

        {/* Quick Refinement Chips + Custom Edit Bar */}
        <div className="border-t border-white/10 bg-[#04091a]/90 px-4 py-2.5 space-y-2 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_REFINEMENTS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                disabled={isGenerating}
                onClick={() => onIterateWebsite(chip.prompt)}
                className="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-blue-200 text-[11px] font-medium transition cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-40"
              >
                {chip.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitEdit} className="flex items-center gap-2">
            <input
              type="text"
              value={editPrompt}
              onChange={(e) => setEditPrompt(e.target.value)}
              placeholder={
                isGenerating
                  ? 'Website wird überarbeitet...'
                  : 'Änderungswunsch eingeben, z. B. größer, 10 MB, schlichter, oder neues Modul hinzufügen...'
              }
              disabled={isGenerating}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-900/90 border border-white/10 focus:border-blue-500 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={!editPrompt.trim() || isGenerating}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap shadow-[0_0_16px_rgba(37,99,235,0.35)]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{isGenerating ? 'Aktualisiere...' : 'Anpassen'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
