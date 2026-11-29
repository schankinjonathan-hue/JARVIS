import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Download,
  Globe,
  Maximize2,
  RotateCw,
  X,
} from 'lucide-react';
import type { GeneratedWebsite } from './WebsiteStudioModal';

interface Props {
  website: GeneratedWebsite | null;
  historyVersions?: GeneratedWebsite[];
  isBuilding: boolean;
  buildBytes?: number;
  buildPercent?: number;
  buildError?: string | null;
  popNonce?: number;
  isMinimized: boolean;
  onToggleMinimize: (minimized: boolean) => void;
  onExpandStudio: (site: GeneratedWebsite) => void;
  onSelectVersion?: (site: GeneratedWebsite) => void;
  onDismissError?: () => void;
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export const WebsiteCornerDock: React.FC<Props> = ({
  website,
  historyVersions = [],
  isBuilding,
  buildBytes = 0,
  buildPercent = 0,
  buildError = null,
  isMinimized,
  onToggleMinimize,
  onExpandStudio,
  onSelectVersion,
  onDismissError,
}) => {
  const [reloadNonce, setReloadNonce] = useState(0);
  const revokeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    };
  }, []);

  const siteBytes = useMemo(() => {
    if (!website?.html) return 0;
    return website.sizeBytes || new Blob([website.html]).size;
  }, [website]);

  if (!isBuilding && !website && !buildError) return null;

  const fallbackPercent =
    buildBytes > 0 ? Math.min(95, Math.max(12, Math.round((buildBytes / 8200) * 88) + 8)) : 8;
  const safePercent = isBuilding
    ? Math.min(99, Math.max(0, Math.round(buildPercent > 0 ? buildPercent : fallbackPercent)))
    : 100;
  const sizeLabel = isBuilding ? formatByteSize(buildBytes) : formatByteSize(siteBytes);

  const buildPhaseLabel =
    safePercent < 20
      ? 'Systemstruktur wird initialisiert'
      : safePercent < 85
        ? 'Module & Interface entstehen'
        : 'Vorschau wird kalibriert';

  const handleDownload = (site: GeneratedWebsite) => {
    const slug = (site.title || 'website')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([site.html], { type: 'text/html;charset=utf-8' });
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

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-4 z-40 max-w-[calc(100vw-2rem)]">
        <div className="relative flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#030712]/92 backdrop-blur-2xl border border-blue-500/30 shadow-[0_14px_45px_rgba(2,6,23,0.85),0_0_25px_rgba(29,78,216,0.18)] overflow-hidden">
          <div className="pointer-events-none absolute top-0 inset-x-4 h-px bg-gradient-to-r from-transparent via-blue-400/70 to-transparent" />
          {isBuilding ? (
            <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
          ) : buildError ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          )}

          <span className="text-xs font-display font-semibold tracking-wide text-slate-100 truncate max-w-[140px] sm:max-w-[180px]">
            {isBuilding
              ? website
                ? 'Aktualisiere...'
                : 'Erstelle Website...'
              : buildError
                ? 'Fehler bei Website'
                : website?.title || 'Website'}
          </span>

          {!buildError && (
            <span className="text-xs font-mono font-semibold tabular-nums text-blue-300 shrink-0">
              {safePercent}%
            </span>
          )}

          {!isBuilding && website && (
            <>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                {sizeLabel}
              </span>
              <button
                type="button"
                onClick={() => handleDownload(website)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                title="Als HTML herunterladen"
                aria-label="Als HTML herunterladen"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExpandStudio(website)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                title="Großansicht & Code öffnen"
                aria-label="Großansicht öffnen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onToggleMinimize(false)}
            className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-blue-300 hover:text-white transition cursor-pointer shrink-0"
            title="Vorschau einblenden"
            aria-label="Vorschau einblenden"
          >
            <ChevronUp className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Website-Vorschau unten"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-4 z-40 w-[330px] sm:w-[396px] max-w-[calc(100vw-2rem)] rounded-2xl bg-[#030712]/92 backdrop-blur-2xl border border-blue-500/30 shadow-[0_24px_65px_rgba(2,6,23,0.9),0_0_32px_rgba(29,78,216,0.18)] overflow-hidden flex flex-col"
    >
      {/* Subtle Top Holographic Light Line & Corner Micro-Brackets */}
      <div className="pointer-events-none absolute top-0 inset-x-8 h-px bg-gradient-to-r from-transparent via-blue-400/75 to-transparent" />
      <span className="pointer-events-none absolute top-1.5 left-1.5 w-2 h-2 border-t border-l border-blue-400/60 rounded-tl-xs" />
      <span className="pointer-events-none absolute top-1.5 right-1.5 w-2 h-2 border-t border-r border-blue-400/60 rounded-tr-xs" />

      {/* Sleek Futuristic Header Bar */}
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#04091a]/85 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isBuilding ? (
            <div className="w-3.5 h-3.5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin shrink-0" />
          ) : buildError ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-blue-400 shrink-0" />
          )}
          <span className="text-xs font-display font-semibold tracking-wide text-slate-100 truncate">
            {isBuilding
              ? website
                ? 'Website wird aktualisiert'
                : 'Website wird erstellt'
              : buildError && !website
                ? 'Website-Erstellung fehlgeschlagen'
                : website?.title || 'Website'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(!buildError || isBuilding) && (
            <span className="text-xs font-mono font-semibold tabular-nums text-blue-300 mr-1 whitespace-nowrap shrink-0">
              {safePercent}%
            </span>
          )}

          {!isBuilding && website && (
            <span className="text-[11px] font-mono tabular-nums text-slate-400 mr-1 whitespace-nowrap shrink-0">
              {sizeLabel}
            </span>
          )}

          {!isBuilding && website && historyVersions.length > 1 && onSelectVersion && (
            <div className="flex items-center gap-1 mr-1">
              {historyVersions.slice(-3).map((ver, idx) => {
                const isActive = ver.id === website.id;
                const versionNumber =
                  historyVersions.length - Math.min(3, historyVersions.length) + idx + 1;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => onSelectVersion(ver)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-blue-600 text-white font-semibold shadow-[0_0_12px_rgba(37,99,235,0.5)]'
                        : 'bg-slate-900/90 text-slate-400 hover:text-white border border-white/10'
                    }`}
                    title={ver.title}
                  >
                    v{versionNumber}
                  </button>
                );
              })}
            </div>
          )}

          {!isBuilding && website && (
            <>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                title="Vorschau neu laden"
                aria-label="Vorschau neu laden"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDownload(website)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                title="Als HTML herunterladen"
                aria-label="Als HTML herunterladen"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExpandStudio(website)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-blue-300 hover:text-white transition cursor-pointer shrink-0"
                title="Im Studio vergrößern"
                aria-label="Im Studio vergrößern"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {buildError && !isBuilding && !website && onDismissError ? (
            <button
              type="button"
              onClick={onDismissError}
              className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title="Schließen"
              aria-label="Schließen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleMinimize(true)}
              className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-blue-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title="In Ecke einklappen"
              aria-label="In Ecke einklappen"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body: Live Build Percentage, Error Notice, or Live Scaled Interactive Preview */}
      {isBuilding ? (
        <div className="p-4 space-y-3.5 bg-[#030712]/85">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-slate-200 truncate">
                {buildPhaseLabel}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                <span>Bereit bei 100 %</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-blue-300/80">{sizeLabel}</span>
              </div>
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-blue-300 leading-none shrink-0">
              {safePercent}%
            </div>
          </div>

          <div
            className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden border border-white/10"
            role="progressbar"
            aria-valuenow={safePercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full bg-gradient-to-r from-blue-700 via-blue-500 to-sky-400 shadow-[0_0_14px_rgba(59,130,246,0.7)] transition-[width] duration-300 ease-out"
              style={{ width: `${safePercent}%` }}
            />
          </div>

          {website && (
            <p className="text-[11px] text-slate-400 truncate">
              Basis: {website.title}
            </p>
          )}
        </div>
      ) : buildError && !website ? (
        <div className="p-4 bg-[#030712]/85 text-xs text-rose-200 leading-relaxed">
          {buildError}
        </div>
      ) : website ? (
        <div className="relative w-full h-[230px] sm:h-[250px] bg-slate-950 overflow-hidden">
          <iframe
            key={`${website.id}-${reloadNonce}`}
            title={website.title}
            srcDoc={website.html}
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            className="border-0 bg-white origin-top-left"
            style={{
              width: '200%',
              height: '200%',
              transform: 'scale(0.5)',
            }}
          />
        </div>
      ) : null}
    </aside>
  );
};
