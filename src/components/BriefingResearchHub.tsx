import React, { useEffect, useState } from 'react';
import {
  Compass,
  Sun,
  Globe,
  FileText,
  ExternalLink,
  Volume2,
  RefreshCw,
  Loader2,
  CheckSquare,
  Timer,
  Play,
  Trash2,
  Sparkles,
  Layout,
  Plus,
  LogIn,
} from 'lucide-react';
import { EmailMessage } from '../services/gmail';
import { CalendarEvent } from '../services/calendar';
import { GoogleTask } from '../services/tasks';
import {
  fetchGoogleDocOrSlidesContent,
  GoogleWorkspaceDocumentData,
} from '../services/googleDocs';
import { GeneratedWebsite } from './WebsiteStudioModal';

export interface ActiveTimerItem {
  id: number;
  label: string;
  endsAtMs: number;
}

interface BriefingResult {
  generatedAt: string;
  city: string;
  rawWeather: string;
  greeting: string;
  weatherSummary: string;
  scheduleSummary: string;
  priorities: string[];
  speechSummary: string;
}

interface ResearchResult {
  summary: string;
  keyPoints: string[];
  suggestedTasks: string[];
  sources: Array<{ title: string; uri: string }>;
}

interface Props {
  emails: EmailMessage[];
  events: CalendarEvent[];
  tasks: GoogleTask[];
  userName?: string;
  isWorkspaceConnected: boolean;
  onConnectGoogle: () => void;
  onSpeak: (text: string) => void;
  onCreateTask: (title: string) => Promise<void | boolean>;
  onBuildWebsite: (prompt: string) => void;
  activeTimers: ActiveTimerItem[];
  onStartTimer: (seconds: number, label: string) => void;
  onCancelTimer: (id: number) => void;
  websiteVersions: GeneratedWebsite[];
  onOpenWebsiteStudio: (site?: GeneratedWebsite) => void;
}

const CITY_STORAGE_KEY = 'jarvis_briefing_city';

export const BriefingResearchHub: React.FC<Props> = ({
  emails,
  events,
  tasks,
  userName = 'Chef',
  isWorkspaceConnected,
  onConnectGoogle,
  onSpeak,
  onCreateTask,
  onBuildWebsite,
  activeTimers,
  onStartTimer,
  onCancelTimer,
  websiteVersions,
  onOpenWebsiteStudio,
}) => {
  const [section, setSection] = useState<'briefing' | 'research' | 'docs'>('briefing');

  // Briefing state
  const [city, setCity] = useState<string>(() => {
    try {
      return localStorage.getItem(CITY_STORAGE_KEY) || 'Berlin';
    } catch {
      return 'Berlin';
    }
  });
  const [briefing, setBriefing] = useState<BriefingResult | null>(null);
  const [isLoadingBriefing, setIsLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);

  // Research state
  const [researchQuery, setResearchQuery] = useState('');
  const [researchUrl, setResearchUrl] = useState('');
  const [researchResult, setResearchResult] = useState<ResearchResult | null>(null);
  const [isResearching, setIsResearching] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);

  // Google Docs & Slides analyzer state
  const [docUrlInput, setDocUrlInput] = useState('');
  const [docPromptInput, setDocPromptInput] = useState('');
  const [loadedDoc, setLoadedDoc] = useState<GoogleWorkspaceDocumentData | null>(null);
  const [docAnalysis, setDocAnalysis] = useState<ResearchResult | null>(null);
  const [isLoadingDoc, setIsLoadingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);

  // Timer creation inputs
  const [customMinutes, setCustomMinutes] = useState('15');
  const [customTimerLabel, setCustomTimerLabel] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [savedTaskNotice, setSavedTaskNotice] = useState<string | null>(null);
  const [newSitePrompt, setNewSitePrompt] = useState('');

  useEffect(() => {
    if (activeTimers.length === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeTimers.length]);

  const runBriefing = async (overrideCity?: string) => {
    const targetCity = (overrideCity ?? city).trim() || 'Berlin';
    try {
      localStorage.setItem(CITY_STORAGE_KEY, targetCity);
    } catch {
      // ignore
    }
    setIsLoadingBriefing(true);
    setBriefingError(null);
    try {
      const res = await fetch('/api/gemini/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weatherCity: targetCity,
          userName,
          emails: emails.slice(0, 8).map((e) => ({
            sender: e.senderName,
            subject: e.subject,
            isUnread: e.isUnread,
            category: e.category,
          })),
          events: events.slice(0, 8).map((ev) => ({
            title: ev.summary,
            start: ev.start?.dateTime || ev.start?.date || '',
            location: ev.location || '',
          })),
          tasks: tasks
            .filter((t) => t.status !== 'completed')
            .slice(0, 10)
            .map((t) => ({ title: t.title, due: t.due || '' })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Briefing konnte nicht geladen werden.');
      setBriefing(data);
    } catch (err: any) {
      setBriefingError(err?.message || 'Briefing fehlgeschlagen.');
    } finally {
      setIsLoadingBriefing(false);
    }
  };

  useEffect(() => {
    if (!briefing) {
      void runBriefing();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRunResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!researchQuery.trim() && !researchUrl.trim()) return;
    setIsResearching(true);
    setResearchError(null);
    try {
      const res = await fetch('/api/gemini/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: researchQuery.trim(),
          url: researchUrl.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Recherche fehlgeschlagen.');
      setResearchResult(data);
    } catch (err: any) {
      setResearchError(err?.message || 'Fehler bei der Live-Recherche.');
    } finally {
      setIsResearching(false);
    }
  };

  const handleAnalyzeGoogleDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUrlInput.trim()) return;
    setIsLoadingDoc(true);
    setDocError(null);
    setDocAnalysis(null);
    try {
      const docData = await fetchGoogleDocOrSlidesContent(docUrlInput.trim());
      setLoadedDoc(docData);
      const res = await fetch('/api/gemini/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: docPromptInput.trim() || 'Fasse die wichtigsten Aussagen und konkreten Aufgaben zusammen.',
          documentTitle: docData.title,
          documentText: docData.content,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || 'Dokumentanalyse fehlgeschlagen.');
      setDocAnalysis(data);
    } catch (err: any) {
      setDocError(err?.message || 'Dokument konnte nicht gelesen werden.');
    } finally {
      setIsLoadingDoc(false);
    }
  };

  const handleSaveTaskQuick = async (title: string) => {
    if (!isWorkspaceConnected) {
      onConnectGoogle();
      return;
    }
    const result = await onCreateTask(title);
    if (result === false) return;
    setSavedTaskNotice(`Aufgabe „${title}“ in Google Tasks gespeichert.`);
    window.setTimeout(() => setSavedTaskNotice(null), 3500);
  };

  const formatRemaining = (endsAtMs: number) => {
    const diffSec = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="p-4 rounded-2xl bg-slate-950/75 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Compass className="w-4 h-4 text-cyan-400 shrink-0" />
            <h2 className="text-base font-bold text-white tracking-wide">
              Briefing, Live-Recherche & Docs-Analyse
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            Tagesüberblick mit Echtzeit-Wetter, Web- und URL-Analyse, Google Docs/Slides Reader sowie Timer & Website Studio.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1 self-start md:self-auto">
          {(
            [
              { id: 'briefing', label: 'Tages-Briefing' },
              { id: 'research', label: 'Web & URL' },
              { id: 'docs', label: 'Docs & Slides' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                section === tab.id
                  ? 'bg-cyan-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {savedTaskNotice && (
        <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200">
          {savedTaskNotice}
        </div>
      )}

      {/* 1. TAGES-BRIEFING */}
      {section === 'briefing' && (
        <div className="space-y-4">
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2.5">
                <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {briefing?.greeting || `Tages-Briefing für ${userName}`}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isWorkspaceConnected
                      ? `${events.length} Termine · ${emails.filter((e) => e.isUnread).length} ungelesene Mails · ${tasks.filter((t) => t.status !== 'completed').length} offene Aufgaben`
                      : 'Google Workspace optional im Menü verbinden für E-Mails, Kalender & Aufgaben.'}
                  </p>
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runBriefing();
                }}
                className="flex items-center gap-2 flex-wrap"
              >
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Stadt (z. B. Berlin)"
                  className="w-32 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={isLoadingBriefing}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingBriefing ? 'animate-spin text-cyan-400' : ''}`} />
                  <span>Aktualisieren</span>
                </button>
                {briefing?.speechSummary && (
                  <button
                    type="button"
                    onClick={() => onSpeak(briefing.speechSummary)}
                    className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Vorlesen</span>
                  </button>
                )}
              </form>
            </div>

            {briefingError && (
              <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
                <span>{briefingError}</span>
                <button
                  type="button"
                  onClick={() => void runBriefing()}
                  disabled={isLoadingBriefing}
                  className="px-2.5 py-1 rounded-lg bg-rose-900/60 hover:bg-rose-800/80 border border-rose-400/40 text-rose-100 font-medium whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  Erneut versuchen
                </button>
              </div>
            )}

            {isLoadingBriefing && !briefing ? (
              <div className="space-y-3.5" aria-label="Lade Live-Briefing">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="h-24 rounded-xl bg-slate-900/60 border border-slate-800 animate-pulse" />
                  <div className="h-24 rounded-xl bg-slate-900/60 border border-slate-800 animate-pulse" />
                  <div className="md:col-span-2 h-28 rounded-xl bg-slate-900/60 border border-slate-800 animate-pulse" />
                </div>
                <div className="flex items-center justify-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                  <span>Erstelle Live-Briefing aus Wetter und Workspace...</span>
                </div>
              </div>
            ) : briefing ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                  <span className="text-xs font-semibold text-amber-300">Wetter in {briefing.city}</span>
                  <p className="text-xs text-slate-200 leading-relaxed">{briefing.weatherSummary}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                  <span className="text-xs font-semibold text-cyan-300">Tageslage & Termine</span>
                  <p className="text-xs text-slate-200 leading-relaxed">{briefing.scheduleSummary}</p>
                </div>

                <div className="md:col-span-2 p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                  <span className="text-xs font-semibold text-white">Top-Prioritäten</span>
                  {briefing.priorities.length === 0 ? (
                    <p className="text-xs text-slate-400">Aktuell keine dringenden Punkte markiert.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {briefing.priorities.map((prio, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-slate-200 flex items-center justify-between gap-2 bg-slate-950/60 px-3 py-2 rounded-lg border border-slate-800/80"
                        >
                          <span>{prio}</span>
                          <button
                            type="button"
                            onClick={() => void handleSaveTaskQuick(prio)}
                            className="text-[11px] text-cyan-300 hover:text-cyan-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            + Aufgabe
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null}
          </div>

          {/* Focus Timers & Website Studio Launcher */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Timers */}
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Timer className="w-4 h-4 text-cyan-400" />
                  <h3 className="text-sm font-bold text-white">Fokus-Timer & Erinnerungen</h3>
                </div>
                <div className="flex items-center gap-1.5">
                  {[5, 15, 25].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => onStartTimer(mins * 60, `${mins} Min. Fokus`)}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono tabular-nums text-cyan-300 cursor-pointer transition whitespace-nowrap shrink-0"
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const mins = Math.max(1, Number(customMinutes) || 10);
                  onStartTimer(mins * 60, customTimerLabel.trim() || `${mins} Minuten`);
                  setCustomTimerLabel('');
                }}
                className="flex gap-2"
              >
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="w-20 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs font-mono tabular-nums text-white"
                  title="Minuten"
                />
                <input
                  type="text"
                  value={customTimerLabel}
                  onChange={(e) => setCustomTimerLabel(e.target.value)}
                  placeholder="Bezeichnung (z. B. Deep Work, Tee)..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3 h-3" />
                  <span>Start</span>
                </button>
              </form>

              {activeTimers.length > 0 ? (
                <div className="space-y-1.5">
                  {activeTimers.map((t) => (
                    <div
                      key={t.id}
                      className="px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-200 truncate">{t.label}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-semibold tabular-nums text-cyan-300">
                          {formatRemaining(t.endsAtMs)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onCancelTimer(t.id)}
                          className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                          title="Timer abbrechen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">Kein aktiver Timer gestartet.</p>
              )}
            </div>

            {/* Website Studio Launcher */}
            <div className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layout className="w-4 h-4 text-blue-400" />
                  <h3 className="text-sm font-bold text-white">Website Studio</h3>
                </div>
                {websiteVersions.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenWebsiteStudio(websiteVersions[websiteVersions.length - 1])}
                    className="px-2.5 py-1 rounded-lg bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-xs text-blue-200 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Letzte Website öffnen
                  </button>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!newSitePrompt.trim()) return;
                  onBuildWebsite(newSitePrompt.trim());
                  setNewSitePrompt('');
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={newSitePrompt}
                  onChange={(e) => setNewSitePrompt(e.target.value)}
                  placeholder="Neue Website / Web-App beschreiben (z. B. Portfolio für Architekt)..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  disabled={!newSitePrompt.trim()}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Bauen</span>
                </button>
              </form>

              {websiteVersions.length > 0 ? (
                <div className="space-y-1.5 max-h-28 overflow-y-auto">
                  {websiteVersions.slice(-3).reverse().map((site) => (
                    <button
                      key={site.id}
                      type="button"
                      onClick={() => onOpenWebsiteStudio(site)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900/70 hover:bg-slate-800 border border-slate-800 flex items-center justify-between gap-2 text-xs text-left cursor-pointer transition"
                    >
                      <span className="text-slate-100 font-medium truncate">{site.title}</span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                        {Math.max(1, Math.round((site.sizeBytes || site.html.length) / 1024))} KB
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Starte eine interaktive Web-App per Sprache oder Eingabe — die Live-Vorschau öffnet sich automatisch.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. WEB & URL RECHERCHE */}
      {section === 'research' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
          <form onSubmit={handleRunResearch} className="space-y-2.5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={researchQuery}
                onChange={(e) => setResearchQuery(e.target.value)}
                placeholder="Suchfrage (z. B. Aktuelle KI-Trends DACH 2026)..."
                className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
              <div className="flex gap-2">
                <input
                  type="url"
                  value={researchUrl}
                  onChange={(e) => setResearchUrl(e.target.value)}
                  placeholder="Optional: Konkrete URL zum Analysieren (https://...)"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  disabled={isResearching || (!researchQuery.trim() && !researchUrl.trim())}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {isResearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  <span>{isResearching ? 'Recherchiere...' : 'Analysieren'}</span>
                </button>
              </div>
            </div>
          </form>

          {researchError && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {researchError}
            </div>
          )}

          {researchResult && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">Ergebnis</h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSpeak(researchResult.summary)}
                    className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Vorlesen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onBuildWebsite(
                        `Erstelle eine übersichtliche, interaktive Info-Seite zu folgendem Thema: ${researchResult.summary}`
                      )
                    }
                    className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Layout className="w-3.5 h-3.5" />
                    <span>Als Website bauen</span>
                  </button>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
                {researchResult.summary}
              </p>

              {researchResult.keyPoints.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-300">Wichtigste Erkenntnisse</span>
                  <ul className="space-y-1.5">
                    {researchResult.keyPoints.map((pt, i) => (
                      <li
                        key={i}
                        className="text-xs text-slate-300 px-3 py-2 rounded-lg bg-slate-900/40 border border-slate-800/80 flex items-center justify-between gap-2"
                      >
                        <span>{pt}</span>
                        <button
                          type="button"
                          onClick={() => void handleSaveTaskQuick(pt.slice(0, 120))}
                          className="text-[11px] text-cyan-300 hover:text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          + Aufgabe
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {researchResult.sources.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-400">Verifizierte Quellen</span>
                  <div className="flex flex-wrap gap-2">
                    {researchResult.sources.map((src, i) => (
                      <a
                        key={i}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-cyan-300 flex items-center gap-1.5 transition"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate max-w-[240px]">{src.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 3. GOOGLE DOCS & SLIDES ANALYSE */}
      {section === 'docs' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-4">
          {!isWorkspaceConnected ? (
            <div className="p-6 text-center rounded-xl bg-slate-900/50 border border-slate-800 space-y-2.5">
              <FileText className="w-7 h-7 text-slate-500 mx-auto" />
              <p className="text-xs text-slate-300">
                Verbinde dein Google-Konto, damit J.A.R.V.I.S. deine Google Docs und Google Slides direkt auslesen und zusammenfassen kann.
              </p>
              <button
                type="button"
                onClick={onConnectGoogle}
                className="px-3.5 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Mit Google verbinden</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleAnalyzeGoogleDoc} className="space-y-2.5">
              <input
                type="text"
                value={docUrlInput}
                onChange={(e) => setDocUrlInput(e.target.value)}
                placeholder="Google Docs oder Slides URL einfügen (https://docs.google.com/document/d/...)"
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={docPromptInput}
                  onChange={(e) => setDocPromptInput(e.target.value)}
                  placeholder="Analysefokus (optional, z. B. Alle To-Dos und Risiken extrahieren)"
                  className="flex-1 min-w-0 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
                />
                <button
                  type="submit"
                  disabled={isLoadingDoc || !docUrlInput.trim()}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  {isLoadingDoc ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{isLoadingDoc ? 'Lese Dokument...' : 'Auslesen & Analysieren'}</span>
                </button>
              </div>
            </form>
          )}

          {docError && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200">
              {docError}
            </div>
          )}

          {loadedDoc && docAnalysis && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">{loadedDoc.title}</h3>
                  <p className="text-[11px] text-slate-400 font-mono">
                    {loadedDoc.type === 'slides' ? 'Google Slides' : 'Google Docs'} · {loadedDoc.pageCount}{' '}
                    {loadedDoc.type === 'slides' ? 'Folien' : 'Seiten'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSpeak(docAnalysis.summary)}
                    className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Vorlesen</span>
                  </button>
                  <a
                    href={loadedDoc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-cyan-300 flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Öffnen</span>
                  </a>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
                {docAnalysis.summary}
              </p>

              {docAnalysis.suggestedTasks.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>Erkannte Aufgaben direkt in Google Tasks übernehmen</span>
                  </span>
                  <div className="space-y-1.5">
                    {docAnalysis.suggestedTasks.map((t, i) => (
                      <div
                        key={i}
                        className="px-3 py-2 rounded-xl bg-slate-900/50 border border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-200"
                      >
                        <span>{t}</span>
                        <button
                          type="button"
                          onClick={() => void handleSaveTaskQuick(t)}
                          className="px-2.5 py-1 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 text-cyan-300 font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Speichern</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
