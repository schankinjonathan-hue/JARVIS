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
  Mail,
} from 'lucide-react';

export const APP_ORDER_SENDER_EMAIL = 'schankin.jonathan@gmail.com';
export const APP_ORDER_RECIPIENT_EMAIL = 'jonathan.schankin@gmail.com';

export interface AppOrderItem {
  name: string;
  quantity?: string;
  price?: string;
}

export interface AppOrderPayload {
  appTitle: string;
  siteId: string;
  summary?: string;
  items: AppOrderItem[];
  total?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  address?: string;
  note?: string;
  fields: Array<{ label: string; value: string }>;
  source: 'explicit' | 'form' | 'button';
  timestamp: string;
}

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
  onOrderPlaced?: (order: AppOrderPayload) => void;
}

const QUICK_REFINEMENTS = [
  { label: 'Farbiger & lebendiger', prompt: 'Gestalte die Website deutlich farbiger, wärmer und lebendiger mit einer harmonischen, modernen Farbpalette, schönen Farbverläufen und hohem Kontrast.' },
  { label: 'Größer & ausführlicher', prompt: 'Erweitere die Website deutlich um weitere reichhaltige Sektionen, detailliertere Inhalte, zusätzliche interaktive Module und kunstvolle SVG-Illustrationen.' },
  { label: 'Hell-/Dunkel-Modus', prompt: 'Füge ein umschaltbares Hell-/Dunkel-Design mit optimalen Kontrasten und sanften Übergängen hinzu.' },
  { label: 'Mehr Interaktivität', prompt: 'Erweitere die Website um noch reichhaltigere Live-Interaktionen, Filter, Modal-Ansichten oder einen interaktiven Rechner/Warenkorb.' },
  { label: 'Mobil optimieren', prompt: 'Optimiere Abstände, Navigation und Touch-Flächen gezielt für Smartphones.' },
];

function createPreviewNonce(): string {
  try {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

function sanitizeText(value: unknown, maxLen: number): string {
  return String(value ?? '')
    .replace(/[\r\n\t\0]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeOrderPayload(
  raw: unknown,
  site: GeneratedWebsite
): AppOrderPayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, any>;

  const items: AppOrderItem[] = [];
  if (Array.isArray(src.items)) {
    for (const entry of src.items.slice(0, 25)) {
      if (typeof entry === 'string') {
        const clean = sanitizeText(entry, 160);
        if (clean) items.push({ name: clean });
      } else if (entry && typeof entry === 'object') {
        const name = sanitizeText(entry.name || entry.title || entry.product || entry.label, 140);
        if (!name) continue;
        const quantity = sanitizeText(entry.quantity ?? entry.qty ?? entry.count ?? entry.amount, 30);
        const price = sanitizeText(entry.price ?? entry.subtotal ?? entry.total, 40);
        items.push({
          name,
          ...(quantity ? { quantity } : {}),
          ...(price ? { price } : {}),
        });
      }
    }
  }

  const fields: Array<{ label: string; value: string }> = [];
  if (Array.isArray(src.fields)) {
    for (const entry of src.fields.slice(0, 20)) {
      if (!entry || typeof entry !== 'object') continue;
      const label = sanitizeText(entry.label, 60);
      const value = sanitizeText(entry.value, 240);
      if (label && value) fields.push({ label, value });
    }
  }

  const allowedSources = new Set(['explicit', 'form', 'button']);
  const source = allowedSources.has(src.source)
    ? (src.source as AppOrderPayload['source'])
    : 'explicit';

  return {
    appTitle: sanitizeText(site.title || 'JARVIS App', 120),
    siteId: site.id,
    summary: sanitizeText(src.summary, 300) || undefined,
    items,
    total: sanitizeText(src.total, 60) || undefined,
    customerName: sanitizeText(src.customerName || src.name, 120) || undefined,
    customerEmail: sanitizeText(src.customerEmail || src.email, 160) || undefined,
    customerPhone: sanitizeText(src.customerPhone || src.phone, 60) || undefined,
    address: sanitizeText(src.address, 260) || undefined,
    note: sanitizeText(src.note || src.message || src.comment, 500) || undefined,
    fields,
    source,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Injects an isolated runtime error listener + secure order bridge ONLY into the preview iframe srcDoc clone
 * (never mutates clean exportable website HTML).
 */
function buildMonitoredPreviewHtml(
  cleanHtml: string,
  siteId: string,
  previewNonce: string
): string {
  const monitorScript = `<script>
(function(){
  if (window.__jarvisMonitorAttached) return;
  window.__jarvisMonitorAttached = true;
  var SITE_ID = ${JSON.stringify(siteId)};
  var NONCE = ${JSON.stringify(previewNonce)};
  var lastOrderAt = 0;
  var lastExplicitOrderAt = 0;
  var lastOrderSig = '';

  var notifyError = function(msg){
    try {
      window.parent.postMessage({ type: 'jarvis-preview-error', siteId: SITE_ID, nonce: NONCE, message: String(msg || 'Skriptfehler') }, '*');
    } catch(e){}
  };

  var cleanStr = function(val, max){
    return String(val == null ? '' : val).replace(/[\\r\\n\\t\\0]+/g, ' ').replace(/\\s{2,}/g, ' ').trim().slice(0, max || 200);
  };

  var isSensitiveField = function(el){
    var type = String(el.type || '').toLowerCase();
    var meta = [el.name, el.id, el.autocomplete, el.placeholder].join(' ').toLowerCase();
    if (type === 'password' || type === 'hidden' || type === 'file') return true;
    return /\\b(passwort|password|pwd|cvv|cvc|cc-|card.?number|kreditkarte|iban|bic|pin|tan|secret|token)\\b/i.test(meta);
  };

  var findLabelFor = function(el, root){
    try {
      if (el.id && root) {
        var escapedId = (window.CSS && typeof window.CSS.escape === 'function')
          ? window.CSS.escape(String(el.id))
          : String(el.id).replace(/[^a-zA-Z0-9_-]/g, '');
        if (escapedId) {
          var lbl = root.querySelector('label[for="' + escapedId + '"]');
          if (lbl && lbl.textContent) return cleanStr(lbl.textContent, 60);
        }
      }
      var parentLbl = el.closest && el.closest('label');
      if (parentLbl && parentLbl.textContent) return cleanStr(parentLbl.textContent, 60);
    } catch(e){}
    return cleanStr(el.getAttribute('aria-label') || el.placeholder || el.name || el.id || 'Feld', 60);
  };

  var extractTotalFromText = function(text){
    var m = String(text || '').match(/(?:gesamt(?:betrag|preis|summe)?|summe|total|zu zahlen|endpreis|preis)[^0-9€$£]{0,20}((?:€|CHF|USD|\\$)?\\s*\\d{1,5}(?:[.,]\\d{1,2})?\\s*(?:€|EUR|CHF|USD|\\$)?)/i);
    if (m && m[1]) return cleanStr(m[1], 40);
    var cur = String(text || '').match(/(\\d{1,5}[.,]\\d{2}\\s*(?:€|EUR|CHF|USD|\\$)|(?:€|CHF|USD|\\$)\\s*\\d{1,5}[.,]\\d{2})/i);
    return cur && cur[1] ? cleanStr(cur[1], 40) : '';
  };

  var extractCartItemsFromDom = function(scope){
    var results = [];
    var seen = {};
    var selectors = [
      '[data-cart-item]', '.cart-item', '.order-item', '#cart-items li', '#cart-items > div',
      '[id*="cart"] li', '[class*="cart"] li', '[id*="warenkorb"] li', '[class*="warenkorb"] li'
    ];
    var roots = scope ? [scope, document] : [document];
    for (var r = 0; r < roots.length && results.length < 15; r++) {
      for (var s = 0; s < selectors.length && results.length < 15; s++) {
        var nodes = [];
        try { nodes = roots[r].querySelectorAll(selectors[s]); } catch(e){}
        for (var i = 0; i < nodes.length && results.length < 15; i++) {
          var txt = cleanStr(nodes[i].textContent, 140);
          if (!txt || txt.length < 2 || seen[txt]) continue;
          if (/leer|empty|keine artikel|noch nichts/i.test(txt)) continue;
          seen[txt] = true;
          results.push({ name: txt });
        }
      }
    }
    return results;
  };

  var sendOrder = function(order, source){
    if (!order || typeof order !== 'object') return false;
    var resolvedSource = source || order.source || 'explicit';
    var payload = {
      source: resolvedSource,
      summary: cleanStr(order.summary, 300),
      total: cleanStr(order.total, 60),
      customerName: cleanStr(order.customerName || order.name, 120),
      customerEmail: cleanStr(order.customerEmail || order.email, 160),
      customerPhone: cleanStr(order.customerPhone || order.phone, 60),
      address: cleanStr(order.address, 260),
      note: cleanStr(order.note || order.message || order.comment, 500),
      items: Array.isArray(order.items) ? order.items.slice(0, 25) : [],
      fields: Array.isArray(order.fields) ? order.fields.slice(0, 20) : []
    };
    var sig = JSON.stringify([payload.total, payload.customerEmail, payload.items.length, payload.fields.length, payload.summary]);
    var now = Date.now();
    if (resolvedSource === 'explicit') {
      if (now - lastExplicitOrderAt < 2500 && sig === lastOrderSig) return false;
      lastExplicitOrderAt = now;
    } else {
      if (now - lastExplicitOrderAt < 2000 || now - lastOrderAt < 1800) return false;
    }
    lastOrderAt = now;
    lastOrderSig = sig;
    try {
      window.parent.postMessage({ type: 'jarvis-app-order', siteId: SITE_ID, nonce: NONCE, order: payload }, '*');
      return true;
    } catch(e){
      return false;
    }
  };

  window.jarvisNotifyOrder = function(order){
    return sendOrder(order || {}, 'explicit');
  };

  var collectFormDetails = function(container){
    var fields = [];
    var extra = { name: '', email: '', phone: '', address: '', note: '' };
    if (!container || !container.querySelectorAll) return { fields: fields, extra: extra };
    var els = container.querySelectorAll('input, select, textarea');
    for (var i = 0; i < els.length && fields.length < 20; i++) {
      var el = els[i];
      if (isSensitiveField(el)) continue;
      var type = String(el.type || '').toLowerCase();
      if ((type === 'checkbox' || type === 'radio') && !el.checked) continue;
      var val = cleanStr(el.value, 240);
      if (!val) continue;
      var label = findLabelFor(el, container);
      fields.push({ label: label, value: val });
      var meta = (label + ' ' + String(el.name || '') + ' ' + String(el.id || '')).toLowerCase();
      if (!extra.email && (type === 'email' || /e-?mail/.test(meta))) extra.email = val;
      else if (!extra.phone && (type === 'tel' || /telefon|phone|handy|mobil/.test(meta))) extra.phone = val;
      else if (!extra.name && /vorname|nachname|name|kunde/.test(meta)) extra.name = val;
      else if (!extra.address && /adresse|straße|strasse|plz|ort|stadt|liefer|address/.test(meta)) extra.address = val;
      else if (!extra.note && /notiz|kommentar|nachricht|bemerkung|wunsch|note|message/.test(meta)) extra.note = val;
    }
    return { fields: fields, extra: extra };
  };

  var ORDER_INTENT_RE = /bestell|kaufen|zahlung|bezahl|checkout|order|warenkorb|buchen|buchung|reservier|jetzt\\s+sichern|place\\s+order|complete\\s+order|submit\\s+order|buy\\s+now/i;
  var NON_ORDER_RE = /\\b(newsletter|suche|search|login|anmelden|einloggen|registrier|passwort|filter)\\b/i;
  var FINAL_BTN_RE = /\\b(?:jetzt\\s+bestellen|bestellung\\s+(?:abschicken|absenden|abschließen|abschliessen|bestätigen|aufgeben)|zahlungspflichtig\\s+bestellen|verbindlich\\s+(?:bestellen|buchen|reservieren)|jetzt\\s+kaufen|kauf\\s+abschließen|kauf\\s+abschliessen|place\\s+order|complete\\s+order|submit\\s+order|confirm\\s+order|buy\\s+now)\\b/i;
  var SKIP_BTN_RE = /in\\s+den\\s+warenkorb|add\\s+to\\s+cart|hinzufügen|entfernen|löschen|leeren|abbrechen|schließen|cancel|close/i;

  document.addEventListener('submit', function(e){
    var form = e && e.target;
    if (!form || !form.tagName || form.tagName.toLowerCase() !== 'form') return;
    try { if (typeof form.checkValidity === 'function' && !form.checkValidity()) return; } catch(err){}
    var submitBtn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type])');
    var formMeta = [
      form.id || '', form.className || '', form.getAttribute('name') || '',
      form.getAttribute('aria-label') || '',
      submitBtn ? (submitBtn.textContent || submitBtn.value || '') : ''
    ].join(' ');
    if (NON_ORDER_RE.test(formMeta) && !ORDER_INTENT_RE.test(submitBtn ? (submitBtn.textContent || submitBtn.value || '') : '')) return;
    if (!ORDER_INTENT_RE.test(formMeta)) return;

    var collected = collectFormDetails(form);
    var scope = form.closest('section, aside, [role="dialog"], .modal, .drawer, main') || document;
    var items = extractCartItemsFromDom(scope);
    var total = extractTotalFromText(scope.textContent || '');
    var summary = cleanStr(submitBtn ? (submitBtn.textContent || submitBtn.value) : 'Bestellung über Formular', 140);
    window.setTimeout(function(){
      sendOrder({
        summary: summary,
        total: total,
        customerName: collected.extra.name,
        customerEmail: collected.extra.email,
        customerPhone: collected.extra.phone,
        address: collected.extra.address,
        note: collected.extra.note,
        items: items,
        fields: collected.fields
      }, 'form');
    }, 120);
  }, true);

  document.addEventListener('click', function(e){
    var btn = e && e.target && e.target.closest ? e.target.closest('button, [role="button"], input[type="submit"]') : null;
    if (!btn) return;
    var label = cleanStr(btn.textContent || btn.value || btn.getAttribute('aria-label'), 120);
    if (!label || SKIP_BTN_RE.test(label)) return;
    if (!FINAL_BTN_RE.test(label)) return;
    var parentForm = btn.closest('form');
    if (parentForm && (btn.type === 'submit' || !btn.getAttribute('type'))) {
      return; // handled cleanly by submit listener once validity passes
    }
    var scope = btn.closest('[role="dialog"], .modal, .drawer, aside, section, main') || document;
    var collected = collectFormDetails(scope);
    var items = extractCartItemsFromDom(scope);
    var total = extractTotalFromText(scope.textContent || '');
    window.setTimeout(function(){
      sendOrder({
        summary: label,
        total: total,
        customerName: collected.extra.name,
        customerEmail: collected.extra.email,
        customerPhone: collected.extra.phone,
        address: collected.extra.address,
        note: collected.extra.note,
        items: items,
        fields: collected.fields
      }, 'button');
    }, 120);
  }, true);

  window.addEventListener('error', function(e){
    if (e && e.message) notifyError(e.message + (e.lineno ? ' (Zeile ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function(e){
    var r = e && e.reason ? (e.reason.message || String(e.reason)) : 'Unbehandelte Promise-Ablehnung';
    notifyError(r);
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
  onOrderPlaced,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [editPrompt, setEditPrompt] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [orderNotice, setOrderNotice] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const revokeTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const lastOrderRef = useRef<{ sig: string; at: number }>({ sig: '', at: 0 });
  const onOrderPlacedRef = useRef(onOrderPlaced);
  onOrderPlacedRef.current = onOrderPlaced;

  const previewNonce = useMemo(
    () => createPreviewNonce(),
    [website?.id, reloadNonce]
  );

  useEffect(() => {
    setRuntimeErrors([]);
    setOrderNotice(null);
  }, [website?.id, reloadNonce]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      if (revokeTimerRef.current) window.clearTimeout(revokeTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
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
      if (!ev?.data || typeof ev.data !== 'object') return;
      if (ev.source !== iframeRef.current?.contentWindow) return;
      if (ev.data.siteId !== website.id || ev.data.nonce !== previewNonce) return;

      if (ev.data.type === 'jarvis-preview-error') {
        const msg = String(ev.data.message || '').trim();
        if (msg) {
          setRuntimeErrors((prev) => (prev.includes(msg) ? prev : [...prev, msg].slice(0, 4)));
        }
        return;
      }

      if (ev.data.type === 'jarvis-app-order') {
        const parsed = sanitizeOrderPayload(ev.data.order, website);
        if (!parsed) return;
        const sig = JSON.stringify([parsed.source, parsed.total, parsed.customerEmail, parsed.items]);
        const now = Date.now();
        if (now - lastOrderRef.current.at < 3000 && sig === lastOrderRef.current.sig) return;
        lastOrderRef.current = { sig, at: now };

        setOrderNotice(`Bestellung erkannt – E-Mail an ${APP_ORDER_RECIPIENT_EMAIL} vorbereitet.`);
        if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = window.setTimeout(() => setOrderNotice(null), 5000);
        onOrderPlacedRef.current?.(parsed);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onMessage);
    };
  }, [website, previewNonce, onClose]);

  const monitoredSrcDoc = useMemo(() => {
    if (!website) return '';
    return buildMonitoredPreviewHtml(website.html, website.id, previewNonce);
  }, [website, previewNonce]);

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
      role="dialog"
      aria-modal="true"
      aria-label="Website-Studio"
      className={`fixed inset-0 z-50 bg-[#020617]/94 flex items-center justify-center ${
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

        {/* Order Detection Banner */}
        {orderNotice && (
          <div className="px-4 py-2 bg-emerald-950/70 border-b border-emerald-500/40 flex items-center justify-between gap-3 text-xs text-emerald-200 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">{orderNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setOrderNotice(null)}
              className="p-0.5 text-emerald-300/70 hover:text-emerald-100 rounded cursor-pointer"
              aria-label="Hinweis schließen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Main Viewport / Code Area */}
        <div className="flex-1 min-h-0 bg-slate-900/60 flex items-center justify-center overflow-hidden p-2 sm:p-4 relative">
          {isGenerating && (
            <div className="absolute inset-0 z-10 bg-slate-950/78 flex items-center justify-center">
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
                ref={iframeRef}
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
                  : 'Änderungswunsch eingeben, z. B. farbiger, größer, wärmere Palette, mehr Sektionen oder neues Modul...'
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
