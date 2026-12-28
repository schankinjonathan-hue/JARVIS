import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Maximize2,
  X,
} from 'lucide-react';
import {
  buildBlueprintSvgDataUrl,
  GeneratedBlueprint,
  renderBlueprintSvgToPngDataUrl,
} from '../services/blueprintImage';

interface Props {
  blueprint: GeneratedBlueprint | null;
  historyVersions?: GeneratedBlueprint[];
  isBuilding: boolean;
  buildPercent?: number;
  buildError?: string | null;
  isMinimized: boolean;
  onToggleMinimize: (minimized: boolean) => void;
  onExpandStudio: (bp: GeneratedBlueprint) => void;
  onSelectVersion?: (bp: GeneratedBlueprint) => void;
  onDismissError?: () => void;
  onClose?: () => void;
}

export const BlueprintCornerDock: React.FC<Props> = ({
  blueprint,
  historyVersions = [],
  isBuilding,
  buildPercent = 0,
  buildError = null,
  isMinimized,
  onToggleMinimize,
  onExpandStudio,
  onSelectVersion,
  onDismissError,
  onClose,
}) => {
  const [isExporting, setIsExporting] = useState(false);
  const revokeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    };
  }, []);

  const previewImageSrc = useMemo(() => {
    if (!blueprint) return '';
    return blueprint.pngDataUrl || buildBlueprintSvgDataUrl(blueprint.svg);
  }, [blueprint]);

  if (!isBuilding && !blueprint && !buildError) return null;

  const safePercent = isBuilding
    ? Math.min(99, Math.max(8, Math.round(buildPercent)))
    : 100;

  const buildPhaseLabel =
    safePercent < 25
      ? 'Konstruktionsdaten & Maße werden berechnet'
      : safePercent < 80
        ? 'Schnittansichten & Bauschritte entstehen'
        : 'Technisches Bauplan-Bild wird gerendert';

  const handleDownloadPng = async (bp: GeneratedBlueprint) => {
    setIsExporting(true);
    try {
      const slug = (bp.title || 'bauplan')
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '-')
        .replace(/^-|-$/g, '');
      const pngUrl = bp.pngDataUrl || (await renderBlueprintSvgToPngDataUrl(bp.svg, 2400, 1500));
      if (pngUrl) {
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${slug || 'bauplan'}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const blob = new Blob([bp.svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug || 'bauplan'}.svg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
        revokeTimerRef.current = window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } finally {
      setIsExporting(false);
    }
  };

  if (isMinimized) {
    return (
      <div className="pointer-events-auto max-w-full">
        <div className="relative flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#030712]/95 border border-sky-500/35 shadow-[0_14px_45px_rgba(2,6,23,0.85)] overflow-hidden">
          {isBuilding ? (
            <div className="w-3.5 h-3.5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
          ) : buildError ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          )}

          <span className="text-xs font-semibold tracking-wide text-slate-100 truncate max-w-[160px] sm:max-w-[200px]">
            {isBuilding
              ? 'Erstelle Bauplan...'
              : buildError
                ? 'Bauplan fehlgeschlagen'
                : blueprint?.title || 'Bauplan'}
          </span>

          {!buildError && (
            <span className="text-xs font-mono font-semibold tabular-nums text-sky-300 shrink-0">
              {safePercent}%
            </span>
          )}

          {!isBuilding && blueprint && (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadPng(blueprint)}
                disabled={isExporting}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0 disabled:opacity-50"
                title="Als PNG-Bild herunterladen"
                aria-label="Als PNG-Bild herunterladen"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExpandStudio(blueprint)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-sky-300 hover:text-white transition cursor-pointer shrink-0"
                title="Bauplan vergrößern & Anleitung öffnen"
                aria-label="Bauplan öffnen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => onToggleMinimize(false)}
            className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-sky-300 hover:text-white transition cursor-pointer shrink-0"
            title="Vorschau ausklappen"
            aria-label="Vorschau ausklappen"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {!isBuilding && (onClose || onDismissError) && (
            <button
              type="button"
              onClick={() => {
                if (buildError && !blueprint && onDismissError) {
                  onDismissError();
                } else {
                  onClose?.();
                }
              }}
              className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-rose-950/80 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-200 transition cursor-pointer shrink-0"
              title="Bauplan-Vorschau schließen"
              aria-label="Bauplan-Vorschau schließen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <aside
      aria-label="Bauplan-Vorschau oben rechts"
      className="pointer-events-auto relative w-[340px] sm:w-[410px] max-w-full rounded-2xl bg-[#030712]/95 border border-sky-500/35 shadow-[0_24px_65px_rgba(2,6,23,0.9)] overflow-hidden flex flex-col"
    >
      <div className="px-3.5 py-2.5 border-b border-white/10 bg-[#040a1c]/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {isBuilding ? (
            <div className="w-3.5 h-3.5 border-2 border-sky-400 border-t-transparent rounded-full animate-spin shrink-0" />
          ) : buildError ? (
            <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          )}
          <span className="text-xs font-semibold tracking-wide text-slate-100 truncate">
            {isBuilding
              ? 'Bauplan wird gezeichnet'
              : buildError && !blueprint
                ? 'Bauplan-Erstellung fehlgeschlagen'
                : blueprint?.title || 'Bauplan'}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(!buildError || isBuilding) && (
            <span className="text-xs font-mono font-semibold tabular-nums text-sky-300 mr-1 whitespace-nowrap shrink-0">
              {safePercent}%
            </span>
          )}

          {!isBuilding && blueprint && historyVersions.length > 1 && onSelectVersion && (
            <div className="flex items-center gap-1 mr-1">
              {historyVersions.slice(-3).map((ver, idx) => {
                const isActive = ver.id === blueprint.id;
                const versionNumber =
                  historyVersions.length - Math.min(3, historyVersions.length) + idx + 1;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => onSelectVersion(ver)}
                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono tabular-nums transition cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-sky-600 text-white font-semibold'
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

          {!isBuilding && blueprint && (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadPng(blueprint)}
                disabled={isExporting}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0 disabled:opacity-50"
                title="Als PNG-Bild herunterladen"
                aria-label="Als PNG-Bild herunterladen"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onExpandStudio(blueprint)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-sky-300 hover:text-white transition cursor-pointer shrink-0"
                title="Vollansicht & Bauanleitung öffnen"
                aria-label="Vollansicht öffnen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {buildError && !isBuilding && !blueprint && onDismissError ? (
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
            <>
              <button
                type="button"
                onClick={() => onToggleMinimize(true)}
                className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-500/40 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                title="Nach oben einklappen"
                aria-label="Nach oben einklappen"
              >
                <ChevronUp className="w-3.5 h-3.5" />
              </button>
              {!isBuilding && onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg bg-slate-900/90 hover:bg-rose-950/80 border border-white/10 hover:border-rose-500/40 text-slate-400 hover:text-rose-200 transition cursor-pointer shrink-0"
                  title="Bauplan-Vorschau schließen"
                  aria-label="Bauplan-Vorschau schließen"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {isBuilding ? (
        <div className="p-4 space-y-3 bg-[#030712]/90">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-slate-200 truncate">
                {buildPhaseLabel}
              </div>
              <div className="text-[11px] text-slate-400">
                Ansichten · Maße · Bauschritte
              </div>
            </div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-sky-300 leading-none shrink-0">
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
              className="h-full bg-gradient-to-r from-blue-700 via-sky-500 to-sky-300 transition-[width] duration-300 ease-out"
              style={{ width: `${safePercent}%` }}
            />
          </div>
        </div>
      ) : buildError && !blueprint ? (
        <div className="p-4 bg-[#030712]/90 text-xs text-rose-200 leading-relaxed">
          {buildError}
        </div>
      ) : blueprint ? (
        <div className="flex flex-col bg-[#06142c]">
          <button
            type="button"
            onClick={() => onExpandStudio(blueprint)}
            className="relative w-full aspect-[16/10] bg-[#06142c] overflow-hidden cursor-pointer group focus:outline-none"
            title="Klicken für Bauplan-Zoom & detaillierte Bauanleitung"
          >
            <img
              src={previewImageSrc}
              alt={`Technischer Bauplan: ${blueprint.title}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 px-3 py-1.5 bg-gradient-to-t from-[#020617]/95 via-[#020617]/65 to-transparent flex items-center justify-between gap-2 text-[11px] text-slate-200">
              <span className="truncate">
                {blueprint.category} · {blueprint.scale} · {blueprint.steps.length} Bauschritte
              </span>
              <span className="text-sky-300 font-medium whitespace-nowrap shrink-0">
                Öffnen
              </span>
            </div>
          </button>
        </div>
      ) : null}
    </aside>
  );
};
