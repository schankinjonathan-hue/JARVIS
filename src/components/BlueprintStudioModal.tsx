import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Download,
  FileCode2,
  Hammer,
  History,
  ListChecks,
  Maximize2,
  Minimize2,
  Package,
  RotateCcw,
  Send,
  ShieldAlert,
  Sun,
  Moon,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  buildBlueprintSvgDataUrl,
  GeneratedBlueprint,
  renderBlueprintSvgToPngDataUrl,
} from '../services/blueprintImage';

interface Props {
  isOpen: boolean;
  blueprint: GeneratedBlueprint | null;
  historyVersions?: GeneratedBlueprint[];
  isGenerating?: boolean;
  buildPercent?: number;
  buildError?: string | null;
  onSelectVersion?: (bp: GeneratedBlueprint) => void;
  onClose: () => void;
  onCreateBlueprint: (prompt: string) => Promise<void>;
  onRefineBlueprint: (instruction: string) => Promise<void>;
}

const EXAMPLE_BLUEPRINTS = [
  'Arc-Reaktor Schnittzeichnung',
  'Quadcopter-Drohne mit Rahmen & Elektronik',
  'Massivholz-Schreibtisch mit Kabelkanal',
  'Bürstenloser Elektromotor im Querschnitt',
  'Mechanisches Planetengetriebe',
  'Autarkes Balkon-Solarsystem',
];

export const BlueprintStudioModal: React.FC<Props> = ({
  isOpen,
  blueprint,
  historyVersions = [],
  isGenerating = false,
  buildPercent = 0,
  buildError = null,
  onSelectVersion,
  onClose,
  onCreateBlueprint,
  onRefineBlueprint,
}) => {
  const [activeTab, setActiveTab] = useState<'image' | 'guide'>('image');
  const [newPrompt, setNewPrompt] = useState('');
  const [refinePrompt, setRefinePrompt] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [cadLightPaper, setCadLightPaper] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const revokeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [blueprint?.id]);

  useEffect(() => {
    return () => {
      if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const imageSrc = useMemo(() => {
    if (!blueprint) return '';
    return blueprint.pngDataUrl || buildBlueprintSvgDataUrl(blueprint.svg);
  }, [blueprint]);

  if (!isOpen) return null;

  const handleDownloadPng = async () => {
    if (!blueprint) return;
    setIsExporting(true);
    try {
      const slug = (blueprint.title || 'bauplan')
        .toLowerCase()
        .replace(/[^a-z0-9äöüß]+/gi, '-')
        .replace(/^-|-$/g, '');
      const pngUrl =
        blueprint.pngDataUrl || (await renderBlueprintSvgToPngDataUrl(blueprint.svg, 3200, 2000));
      if (pngUrl) {
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${slug || 'bauplan'}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSvg = () => {
    if (!blueprint) return;
    const slug = (blueprint.title || 'bauplan')
      .toLowerCase()
      .replace(/[^a-z0-9äöüß]+/gi, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([blueprint.svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug || 'bauplan'}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
    revokeTimerRef.current = window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = newPrompt.trim();
    if (!q || isGenerating) return;
    setNewPrompt('');
    await onCreateBlueprint(q);
  };

  const handleRefineSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = refinePrompt.trim();
    if (!q || isGenerating || !blueprint) return;
    setRefinePrompt('');
    await onRefineBlueprint(q);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/82 backdrop-blur-md p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Bauplan-Konstruktionsstudio"
    >
      <div
        className={`flex flex-col bg-[#030712] border border-sky-500/30 shadow-[0_28px_80px_rgba(2,6,23,0.95)] overflow-hidden transition-all duration-200 ${
          isFullscreen
            ? 'w-full h-full rounded-none'
            : 'w-full max-w-6xl h-[92vh] rounded-2xl'
        }`}
      >
        {/* Top Bar */}
        <header className="px-4 py-3 border-b border-white/10 bg-[#050b1d] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center shrink-0">
              <Compass className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                {blueprint ? blueprint.title : 'Technischer Bauplan-Generator'}
              </h2>
              <p className="text-xs text-slate-400 truncate">
                {blueprint
                  ? `${blueprint.category} · Maßstab ${blueprint.scale} · ${blueprint.dimensions}`
                  : 'Detaillierte Bauplan-Bilder & Schritt-für-Schritt-Anleitungen zu jedem Thema'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            {blueprint && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-white/10">
                <button
                  type="button"
                  onClick={() => setActiveTab('image')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === 'image'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Bauplan-Bild
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('guide')}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    activeTab === 'guide'
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  <span>Bauanleitung ({blueprint.steps.length})</span>
                </button>
              </div>
            )}

            {blueprint && activeTab === 'image' && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Verkleinern"
                  aria-label="Verkleinern"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="px-1.5 text-xs font-mono tabular-nums text-sky-300 min-w-[44px] text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Vergrößern"
                  aria-label="Vergrößern"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                  title="Ansicht zurücksetzen"
                  aria-label="Ansicht zurücksetzen"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCadLightPaper((v) => !v)}
                  className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
                  title={cadLightPaper ? 'Blaupause dunkel' : 'CAD-Papier hell'}
                  aria-label="Papierfarbe wechseln"
                >
                  {cadLightPaper ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}

            {blueprint && (
              <>
                <button
                  type="button"
                  onClick={() => void handleDownloadPng()}
                  disabled={isExporting}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                  title="Hochauflösendes PNG-Bild herunterladen"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isExporting ? 'Export...' : 'PNG-Bild'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                  title="Vektorgrafik (SVG) herunterladen"
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  <span>SVG</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
              title={isFullscreen ? 'Normale Größe' : 'Vollbild'}
              aria-label="Vollbild umschalten"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white transition cursor-pointer"
              title="Schließen"
              aria-label="Schließen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* New Blueprint Prompt Strip + Saved Blueprints Selector */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-[#040917] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <form onSubmit={handleCreateSubmit} className="flex-1 min-w-[260px] flex items-center gap-2">
            <input
              type="text"
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Neuen Bauplan erstellen (z.B. Drohne, Elektromotor, Baumhaus, Getriebe, Raketenantrieb...)"
              className="flex-1 px-3.5 py-2 rounded-lg bg-slate-900/90 border border-slate-800 focus:border-sky-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={!newPrompt.trim() || isGenerating}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Bauplan erstellen</span>
            </button>
          </form>

          {historyVersions.length > 0 && onSelectVersion && (
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
              <History className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              {historyVersions.slice(-5).map((item, idx) => {
                const isActive = blueprint?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectVersion(item)}
                    className={`px-2.5 py-1 rounded-md text-xs transition cursor-pointer whitespace-nowrap shrink-0 max-w-[150px] truncate ${
                      isActive
                        ? 'bg-sky-600/30 border border-sky-400/50 text-sky-100 font-medium'
                        : 'bg-slate-900 border border-white/10 text-slate-400 hover:text-white'
                    }`}
                    title={item.title}
                  >
                    {idx + 1}. {item.title}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Main Viewport */}
        <div className="flex-1 min-h-0 relative overflow-hidden bg-[#06142c]">
          {isGenerating ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-10 h-10 border-2 border-sky-400 border-t-transparent rounded-full animate-spin" />
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-semibold text-white">
                  J.A.R.V.I.S. konstruiert Ihren detaillierten Bauplan...
                </p>
                <p className="text-xs text-slate-400">
                  Schnittansichten, Bemaßungen, Explosionszeichnung und Schritt-für-Schritt-Montage werden erzeugt.
                </p>
              </div>
              <div className="w-64 space-y-1.5">
                <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-sky-400 transition-[width] duration-300"
                    style={{ width: `${Math.min(99, Math.max(8, buildPercent))}%` }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-sky-300">
                  {Math.min(99, Math.max(8, Math.round(buildPercent)))}%
                </div>
              </div>
            </div>
          ) : buildError && !blueprint ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3">
              <p className="text-sm text-rose-300 max-w-md">{buildError}</p>
            </div>
          ) : !blueprint ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-5 overflow-y-auto">
              <div className="w-12 h-12 rounded-xl bg-sky-500/15 border border-sky-400/35 text-sky-300 flex items-center justify-center">
                <Compass className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-lg">
                <h3 className="text-base font-semibold text-white">
                  Detaillierte Bauplan-Bilder für jedes Objekt
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Geben Sie oben ein beliebiges Objekt, Gerät, Bauwerk oder System ein oder sprechen Sie mit J.A.R.V.I.S. Sie erhalten ein technisches Bauplan-Bild mit Bemaßungen, Schnittzeichnung, Teileliste und Schritt-für-Schritt-Anleitung.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
                {EXAMPLE_BLUEPRINTS.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => void onCreateBlueprint(ex)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/10 hover:border-sky-400/50 text-xs text-slate-200 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </div>
          ) : activeTab === 'image' ? (
            <div
              className={`w-full h-full overflow-hidden flex items-center justify-center select-none ${
                cadLightPaper ? 'bg-slate-100' : 'bg-[#06142c]'
              } ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
              onPointerDown={(e) => {
                setIsDragging(true);
                dragStartRef.current = {
                  x: e.clientX,
                  y: e.clientY,
                  panX: pan.x,
                  panY: pan.y,
                };
              }}
              onPointerMove={(e) => {
                if (!isDragging) return;
                setPan({
                  x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
                  y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
                });
              }}
              onPointerUp={() => setIsDragging(false)}
              onPointerLeave={() => setIsDragging(false)}
              onWheel={(e) => {
                const delta = e.deltaY < 0 ? 0.15 : -0.15;
                setZoom((z) => Math.max(0.5, Math.min(3.5, Number((z + delta).toFixed(2)))));
              }}
            >
              <img
                src={imageSrc}
                alt={`Technischer Bauplan: ${blueprint.title}`}
                referrerPolicy="no-referrer"
                draggable={false}
                className="max-w-full max-h-full object-contain transition-transform duration-75"
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  filter: cadLightPaper ? 'invert(0.92) hue-rotate(180deg) contrast(1.08)' : 'none',
                }}
              />
            </div>
          ) : (
            <div className="w-full h-full overflow-y-auto p-5 sm:p-7 bg-[#030712] space-y-6">
              <div className="max-w-4xl mx-auto space-y-6">
                <div className="space-y-1.5">
                  <h3 className="text-lg font-semibold text-white">{blueprint.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{blueprint.summary}</p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 pt-1">
                    <span>Kategorie: {blueprint.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Maßstab {blueprint.scale}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Maße: {blueprint.dimensions}</span>
                  </div>
                </div>

                {/* Materials & Tools */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-xl bg-slate-900/75 border border-white/10 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                      <Package className="w-4 h-4" />
                      <span>Teile- & Materialliste</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                      {blueprint.materials.map((m, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="font-mono text-sky-400 tabular-nums shrink-0">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span>{m}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-900/75 border border-white/10 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                      <Hammer className="w-4 h-4" />
                      <span>Benötigte Werkzeuge</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                      {blueprint.tools.map((tool, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <span className="text-sky-400 shrink-0">•</span>
                          <span>{tool}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Step-by-Step Guide */}
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-white">
                    Schritt-für-Schritt-Bauanleitung (So wird es gemacht)
                  </h4>
                  <div className="space-y-2.5">
                    {blueprint.steps.map((st, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-slate-900/65 border border-white/10 flex items-start gap-3.5"
                      >
                        <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/35 text-sky-300 font-mono text-xs font-semibold tabular-nums flex items-center justify-center shrink-0">
                          {st.step || idx + 1}
                        </div>
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs font-semibold text-white">{st.title}</div>
                          <p className="text-xs text-slate-300 leading-relaxed">{st.detail}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {blueprint.safetyNotes.length > 0 && (
                  <div className="p-4 rounded-xl bg-amber-950/35 border border-amber-500/30 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Wichtige Bau- & Sicherheitshinweise</span>
                    </div>
                    <ul className="space-y-1 text-xs text-amber-100/90 leading-relaxed">
                      {blueprint.safetyNotes.map((note, idx) => (
                        <li key={idx}>• {note}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Refinement Bar (when blueprint is loaded) */}
        {blueprint && (
          <form
            onSubmit={handleRefineSubmit}
            className="px-4 py-2.5 border-t border-white/10 bg-[#050b1d] flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={refinePrompt}
              onChange={(e) => setRefinePrompt(e.target.value)}
              placeholder="Diesen Bauplan verfeinern (z.B. Detailansicht vergrößern, Verkabelung ergänzen, Maße ändern...)"
              className="flex-1 px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-800 focus:border-sky-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={!refinePrompt.trim() || isGenerating}
              className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Anpassen</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
