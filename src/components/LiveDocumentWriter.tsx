import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileText, Minimize2, Maximize2, Sparkles, X } from 'lucide-react';
import { copyTextToComputerClipboard } from '../services/computerControl';

export interface LiveDocumentState {
  id: string;
  title: string;
  appName: string;
  fullText: string;
  openOnly?: boolean;
}

interface Props {
  documentState: LiveDocumentState | null;
  onClose: () => void;
  onUpdateText?: (nextText: string) => void;
}

function downloadAsWordDoc(title: string, content: string): void {
  const safeTitle = (title || 'Dokument').trim() || 'Dokument';
  const cleanFile = safeTitle
    .toLowerCase()
    .replace(/[^a-z0-9äöüß_-]+/gi, '-')
    .replace(/^-+|-+$/g, '') || 'jarvis-dokument';

  const escapedBody = content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .split(/\n{2,}/)
    .map((para) => `<p style="margin:0 0 12pt 0;line-height:1.55;">${para.replace(/\n/g, '<br/>')}</p>`)
    .join('\n');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="de">
<head>
  <meta charset="UTF-8" />
  <title>${safeTitle.replace(/[<>"']/g, '')}</title>
</head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11.5pt;color:#111827;margin:2.5cm;">
  <h1 style="font-size:18pt;color:#185abd;margin:0 0 14pt 0;">${safeTitle.replace(/[<>"']/g, '')}</h1>
  ${escapedBody}
</body>
</html>`;

  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cleanFile}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const LiveDocumentWriter: React.FC<Props> = ({ documentState, onClose, onUpdateText }) => {
  const [displayedText, setDisplayedText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [copied, setCopied] = useState(false);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }

    if (!documentState) {
      setDisplayedText('');
      setIsTyping(false);
      return;
    }

    setIsMinimized(false);
    setCopied(false);

    const target = documentState.fullText || '';
    if (documentState.openOnly || !target) {
      setDisplayedText(target);
      setIsTyping(false);
      return;
    }

    setDisplayedText('');
    setIsTyping(true);

    let index = 0;
    const totalLen = target.length;
    // Scale step size smoothly so short notes write char-by-char and long essays stay crisp (~4.5s max)
    const charsPerTick = totalLen > 900 ? 4 : totalLen > 450 ? 2 : 1;
    const baseDelayMs = totalLen > 900 ? 18 : totalLen > 350 ? 20 : 28;
    let lastCursorAt = 0;

    const step = () => {
      index = Math.min(totalLen, index + charsPerTick);
      const nextSlice = target.slice(0, index);
      setDisplayedText(nextSlice);

      if (sheetRef.current) {
        sheetRef.current.scrollTop = sheetRef.current.scrollHeight;
      }

      const now = performance.now();
      if (now - lastCursorAt > 180 && sheetRef.current) {
        lastCursorAt = now;
        const rect = sheetRef.current.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const lineCount = nextSlice.split('\n').length;
          const progress = index / Math.max(1, totalLen);
          const cx = rect.left + Math.min(rect.width - 42, 48 + ((index * 19) % Math.max(140, rect.width - 110)));
          const cy = rect.top + Math.min(rect.height - 32, 64 + Math.min(rect.height - 110, (lineCount * 22 + progress * 120)));
          window.dispatchEvent(
            new CustomEvent('jarvis-virtual-cursor', {
              detail: { x: Math.round(cx), y: Math.round(cy), click: false, label: 'Schreibt…' },
            })
          );
        }
      }

      if (index < totalLen) {
        const ch = target[index - 1] || '';
        const extraPause = ch === '.' || ch === '!' || ch === '?' ? 70 : ch === '\n' ? 95 : 0;
        typingTimerRef.current = window.setTimeout(step, baseDelayMs + extraPause);
      } else {
        setIsTyping(false);
        typingTimerRef.current = null;
      }
    };

    typingTimerRef.current = window.setTimeout(step, 160);

    return () => {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [documentState]);

  if (!documentState) return null;

  const activeContent = isTyping ? displayedText : displayedText;
  const wordCount = activeContent.trim() ? activeContent.trim().split(/\s+/).length : 0;

  const handleFinishNow = () => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    setDisplayedText(documentState.fullText);
    setIsTyping(false);
  };

  const handleCopy = async () => {
    const ok = await copyTextToComputerClipboard(activeContent);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  if (isMinimized) {
    return (
      <div
        className="fixed bottom-16 left-4 z-40 flex items-center gap-2 px-3 py-2 rounded-xl bg-[#071127] border border-sky-400/50 shadow-[0_12px_32px_rgba(2,6,23,0.9)] text-slate-100 pointer-events-auto"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="w-6 h-6 rounded-md bg-[#185abd] text-white font-bold text-xs flex items-center justify-center shrink-0">
          W
        </div>
        <div className="min-w-0 max-w-[180px]">
          <div className="text-xs font-semibold truncate">{documentState.title || 'Word-Dokument'}</div>
          <div className="text-[10px] text-sky-300">
            {isTyping ? 'Schreibt live…' : `${wordCount} Wörter`}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsMinimized(false)}
          className="p-1.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 text-sky-100 transition cursor-pointer"
          title="Dokument öffnen"
          aria-label="Dokument öffnen"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
          title="Schließen"
          aria-label="Schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed top-14 left-1/2 -translate-x-1/2 z-40 w-[min(94vw,760px)] max-h-[calc(100vh-8.5rem)] flex flex-col rounded-xl overflow-hidden bg-[#071127] border border-sky-400/50 shadow-[0_24px_60px_rgba(2,6,23,0.92)] pointer-events-auto"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Word-Style Title Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[#185abd] text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-md bg-white/15 border border-white/25 font-bold text-sm flex items-center justify-center shrink-0">
            W
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold truncate flex items-center gap-2">
              <span className="truncate">{documentState.title || 'Neues Dokument'}</span>
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-black/25 text-sky-100 shrink-0">
                {documentState.appName || 'Word'}
              </span>
            </div>
            <div className="text-[11px] text-blue-100/90 flex items-center gap-2">
              <span>{isTyping ? 'J.A.R.V.I.S. schreibt gerade live…' : 'Dokument bereit zum Bearbeiten'}</span>
              <span className="opacity-60">•</span>
              <span className="tabular-nums">{wordCount} Wörter</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/90 hover:text-white transition cursor-pointer"
            title="Minimieren"
            aria-label="Minimieren"
          >
            <Minimize2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-rose-500/70 text-white/90 hover:text-white transition cursor-pointer"
            title="Dokument schließen"
            aria-label="Dokument schließen"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Ribbon Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#0d1a35] border-b border-sky-500/20 text-xs shrink-0">
        <div className="flex items-center gap-2 text-slate-300">
          <FileText className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span className="text-[11px] text-slate-300">
            Direktes Live-Schreiben ohne PC-Brücke
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isTyping && (
            <button
              type="button"
              onClick={handleFinishNow}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 text-amber-100 font-medium flex items-center gap-1 transition cursor-pointer"
            >
              <Sparkles className="w-3 h-3" />
              <span>Sofort komplett</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600/60 text-slate-100 font-medium flex items-center gap-1.5 transition cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-sky-300" />}
            <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
          </button>
          <button
            type="button"
            onClick={() => downloadAsWordDoc(documentState.title, activeContent)}
            className="px-2.5 py-1 rounded-lg bg-[#185abd] hover:bg-[#1e6ad8] text-white font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Word (.doc)</span>
          </button>
        </div>
      </div>

      {/* Document Page Sheet */}
      <div
        ref={sheetRef}
        className="flex-1 overflow-y-auto bg-[#121c33] p-3 sm:p-5"
      >
        <div className="mx-auto max-w-[660px] min-h-[260px] bg-white text-slate-900 rounded-md shadow-[0_8px_28px_rgba(0,0,0,0.45)] border border-slate-300/70 px-5 py-6 sm:px-9 sm:py-8">
          <h2 className="text-lg sm:text-xl font-bold text-[#185abd] mb-3 pb-2 border-b border-slate-200">
            {documentState.title || 'Dokument'}
          </h2>

          {isTyping ? (
            <div className="whitespace-pre-wrap text-[14px] sm:text-[15px] leading-relaxed text-slate-800 font-sans">
              {displayedText}
              <span
                aria-hidden="true"
                className="inline-block w-[2.5px] h-[1.15em] bg-[#185abd] align-text-bottom ml-0.5 animate-pulse"
              />
            </div>
          ) : (
            <textarea
              value={displayedText}
              onChange={(e) => {
                setDisplayedText(e.target.value);
                onUpdateText?.(e.target.value);
              }}
              placeholder="Schreibe hier oder bitte J.A.R.V.I.S., einen Text zu verfassen…"
              aria-label="Dokumenttext bearbeiten"
              rows={11}
              className="w-full min-h-[220px] resize-y bg-transparent text-[14px] sm:text-[15px] leading-relaxed text-slate-800 font-sans focus:outline-none"
            />
          )}
        </div>
      </div>
    </div>
  );
};
