import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  CheckSquare,
  Code2,
  Copy,
  FileText,
  Languages,
  Loader2,
  Mail,
  RotateCw,
  Scale,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  CodeAssistResult,
  DecisionResult,
  loadSavedNotes,
  loadSavedQuizzes,
  loadTranslationHistory,
  NoteSummaryResult,
  QuizResult,
  runCodeAssistTool,
  runDecisionTool,
  runQuizTool,
  runSummarizeNotesTool,
  runTranslateTool,
  saveSavedNotes,
  saveSavedQuizzes,
  saveTranslationHistory,
  TranslationHistoryItem,
  TranslationResult,
} from '../../services/jarvisTools';

const INPUT_CLS =
  'w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 focus:border-cyan-400/70 focus:outline-none text-xs text-slate-100 placeholder-slate-500';
const PANEL_CLS = 'rounded-2xl bg-[#050d1f] border border-white/10 p-4 space-y-4';
const BTN_PRIMARY =
  'px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap';

function CopyButton({ text, label = 'Kopieren' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).catch(() => {});
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
      className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
      <span>{copied ? 'Kopiert' : label}</span>
    </button>
  );
}

// ============================================================
// 1. Live-Übersetzer & Tonfall-Studio
// ============================================================
const LANGUAGES = [
  'Englisch',
  'Deutsch',
  'Spanisch',
  'Französisch',
  'Italienisch',
  'Japanisch',
  'Türkisch',
  'Russisch',
  'Arabisch',
  'Chinesisch',
];
const TONES = ['Professionell', 'Locker', 'Direkt', 'Höflich', 'Überzeugend'];

export const TranslatorToolPanel: React.FC<{ onSpeak?: (text: string) => void }> = ({ onSpeak }) => {
  const [text, setText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('Englisch');
  const [tone, setTone] = useState('Professionell');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [history, setHistory] = useState<TranslationHistoryItem[]>(() => loadTranslationHistory());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runTranslateTool({ text: text.trim(), targetLanguage, tone });
      setResult(res);
      const entry: TranslationHistoryItem = {
        ...res,
        id: `tr-${Date.now()}`,
        sourceText: text.trim(),
        targetLanguage,
        tone,
        createdAt: new Date().toISOString(),
      };
      const next = [entry, ...history].slice(0, 20);
      setHistory(next);
      saveTranslationHistory(next);
    } catch (err: any) {
      setError(err?.message || 'Übersetzung fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSubmit} className={PANEL_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Languages className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Live-Übersetzer &amp; Tonfall-Studio</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              aria-label="Zielsprache"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 focus:border-cyan-400/70 focus:outline-none"
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  Ziel: {l}
                </option>
              ))}
            </select>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              aria-label="Tonfall"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 focus:border-cyan-400/70 focus:outline-none"
            >
              {TONES.map((t) => (
                <option key={t} value={t}>
                  Ton: {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Text eingeben oder einfügen (Ausgangssprache wird automatisch erkannt)..."
          className={INPUT_CLS}
        />

        <div className="flex items-center justify-between gap-3">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Inklusive Aussprachehilfe &amp; Stil-Variante</span>}
          <button type="submit" disabled={loading || !text.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Übersetzen</span>
          </button>
        </div>
      </form>

      {result && (
        <div className={PANEL_CLS}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-cyan-300">
              Erkannt: {result.detectedLanguage} <ArrowRight className="w-3 h-3 inline mx-1" /> {targetLanguage} ({tone})
            </span>
            <div className="flex items-center gap-1.5">
              {onSpeak && (
                <button
                  type="button"
                  onClick={() => onSpeak(result.translatedText)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Vorlesen</span>
                </button>
              )}
              <CopyButton text={result.translatedText} />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950 border border-cyan-500/25 text-sm text-white leading-relaxed whitespace-pre-wrap">
            {result.translatedText}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Aussprache-Tipp</span>
              <p className="text-slate-200">{result.pronunciationTip || '–'}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1">
              <span className="text-[11px] font-medium text-slate-400">Alternative Formulierung</span>
              <p className="text-slate-200">{result.alternative || '–'}</p>
            </div>
          </div>
          {result.notes && <p className="text-[11px] text-slate-400 leading-relaxed">{result.notes}</p>}
        </div>
      )}

      {history.length > 0 && (
        <div className={PANEL_CLS}>
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Verlauf ({history.length})</span>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                saveTranslationHistory([]);
              }}
              className="text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer"
            >
              Verlauf leeren
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {history.slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setText(item.sourceText);
                  setTargetLanguage(item.targetLanguage);
                  setTone(item.tone);
                  setResult(item);
                }}
                className="w-full text-left p-2.5 rounded-xl bg-slate-950 hover:bg-slate-900 border border-white/5 hover:border-cyan-400/30 transition cursor-pointer"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-0.5">
                  <span>{item.detectedLanguage} → {item.targetLanguage}</span>
                  <span>{item.tone}</span>
                </div>
                <p className="text-xs text-slate-100 truncate">{item.translatedText}</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 2. Code-Doktor & Generator
// ============================================================
const CODE_LANGS = ['TypeScript', 'Python', 'JavaScript', 'HTML/CSS', 'SQL', 'Bash', 'C++', 'Rust', 'Go'];
const CODE_MODES = [
  { id: 'debug', label: 'Fehler fixen' },
  { id: 'explain', label: 'Erklären' },
  { id: 'generate', label: 'Generieren' },
  { id: 'optimize', label: 'Optimieren' },
  { id: 'tests', label: 'Tests schreiben' },
] as const;

export const CodeDoctorToolPanel: React.FC = () => {
  const [mode, setMode] = useState<'explain' | 'debug' | 'generate' | 'optimize' | 'tests'>('debug');
  const [language, setLanguage] = useState('TypeScript');
  const [prompt, setPrompt] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CodeAssistResult | null>(null);

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!prompt.trim() && !code.trim()) || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runCodeAssistTool({ mode, language, prompt: prompt.trim(), code: code.trim() });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Code-Analyse fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleRun} className={PANEL_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Code2 className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Code-Doktor &amp; Generator</h3>
          </div>
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            aria-label="Programmiersprache"
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 focus:border-cyan-400/70 focus:outline-none"
          >
            {CODE_LANGS.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CODE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                mode === m.id
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                  : 'bg-slate-950 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Aufgabe oder Fehlermeldung beschreiben (z.B. „Sortiere Liste ohne Duplikate“ oder Stacktrace)..."
          className={INPUT_CLS}
        />

        <textarea
          rows={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Code hier einfügen (optional beim Generieren)..."
          className={`${INPUT_CLS} font-mono text-[11px] leading-relaxed`}
        />

        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Erkennt Bugs, Edge Cases &amp; Optimierungen</span>}
          <button type="submit" disabled={loading || (!prompt.trim() && !code.trim())} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
            <span>Ausführen</span>
          </button>
        </div>
      </form>

      {result && (
        <div className={PANEL_CLS}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-cyan-300">{result.language}</span>
              <p className="text-xs text-slate-300 mt-0.5">{result.summary}</p>
            </div>
            <CopyButton text={result.code} label="Code kopieren" />
          </div>

          <pre className="p-3.5 rounded-xl bg-slate-950 border border-white/10 text-[11px] font-mono text-sky-100 overflow-x-auto leading-relaxed max-h-96">
            <code>{result.code}</code>
          </pre>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            {result.issues.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/25 space-y-1.5">
                <span className="text-[11px] font-semibold text-rose-300">Gefundene Probleme</span>
                <ul className="space-y-1 text-slate-200 list-disc pl-4">
                  {result.issues.map((it, idx) => (
                    <li key={idx}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
            {result.improvements.length > 0 && (
              <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/25 space-y-1.5">
                <span className="text-[11px] font-semibold text-emerald-300">Verbesserungen</span>
                <ul className="space-y-1 text-slate-200 list-disc pl-4">
                  {result.improvements.map((it, idx) => (
                    <li key={idx}>{it}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 3. Quiz- & Lernkarten-Trainer
// ============================================================
export const QuizTrainerToolPanel: React.FC = () => {
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<'Leicht' | 'Mittel' | 'Profi'>('Mittel');
  const [questionCount, setQuestionCount] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<QuizResult | null>(null);
  const [savedDecks, setSavedDecks] = useState<QuizResult[]>(() => loadSavedQuizzes());
  const [subMode, setSubMode] = useState<'quiz' | 'cards'>('quiz');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [cardIdx, setCardIdx] = useState(0);
  const [cardFlipped, setCardFlipped] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await runQuizTool({ topic: topic.trim(), difficulty, questionCount });
      const created: QuizResult = {
        ...data,
        id: `qz-${Date.now()}`,
        createdAt: new Date().toISOString(),
      };
      setActiveQuiz(created);
      setAnswers({});
      setCardIdx(0);
      setCardFlipped(false);
      const next = [created, ...savedDecks].slice(0, 15);
      setSavedDecks(next);
      saveSavedQuizzes(next);
    } catch (err: any) {
      setError(err?.message || 'Quiz konnte nicht erstellt werden.');
    } finally {
      setLoading(false);
    }
  };

  const score = activeQuiz
    ? activeQuiz.questions.reduce((acc, q, i) => (answers[i] === q.correctIndex ? acc + 1 : acc), 0)
    : 0;
  const answeredCount = Object.keys(answers).length;

  return (
    <div className="space-y-4">
      <form onSubmit={handleGenerate} className={PANEL_CLS}>
        <div className="flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Quiz- &amp; Lernkarten-Trainer</h3>
        </div>

        <div className="grid sm:grid-cols-[1fr_auto_auto] gap-2">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Thema (z.B. Quantenphysik, Zweiter Weltkrieg, Python Grundlagen, Anatomie)..."
            className={INPUT_CLS}
          />
          <select
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as 'Leicht' | 'Mittel' | 'Profi')}
            aria-label="Schwierigkeit"
            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100"
          >
            <option value="Leicht">Leicht</option>
            <option value="Mittel">Mittel</option>
            <option value="Profi">Profi</option>
          </select>
          <select
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            aria-label="Fragenanzahl"
            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100"
          >
            {[3, 5, 6, 8].map((n) => (
              <option key={n} value={n}>{n} Fragen</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Decks werden automatisch lokal gespeichert</span>}
          <button type="submit" disabled={loading || !topic.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Quiz erstellen</span>
          </button>
        </div>
      </form>

      {activeQuiz && (
        <div className={PANEL_CLS}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">{activeQuiz.topic}</h4>
              <p className="text-[11px] text-slate-400">
                {activeQuiz.difficulty} · {activeQuiz.questions.length} Fragen · {activeQuiz.flashcards.length} Lernkarten
              </p>
            </div>
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-white/10">
              <button
                type="button"
                onClick={() => setSubMode('quiz')}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  subMode === 'quiz' ? 'bg-cyan-500/25 text-cyan-100' : 'text-slate-400 hover:text-white'
                }`}
              >
                Quiz {answeredCount > 0 ? `(${score}/${activeQuiz.questions.length})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setSubMode('cards')}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  subMode === 'cards' ? 'bg-cyan-500/25 text-cyan-100' : 'text-slate-400 hover:text-white'
                }`}
              >
                Lernkarten
              </button>
            </div>
          </div>

          {subMode === 'quiz' ? (
            <div className="space-y-3">
              {activeQuiz.questions.map((q, qi) => {
                const picked = answers[qi];
                const isAnswered = picked !== undefined;
                return (
                  <div key={qi} className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-2.5">
                    <p className="text-xs font-semibold text-white">
                      {qi + 1}. {q.question}
                    </p>
                    <div className="grid sm:grid-cols-2 gap-1.5">
                      {q.options.map((opt, oi) => {
                        const isCorrect = oi === q.correctIndex;
                        const isPicked = picked === oi;
                        let cls = 'bg-slate-900 border-white/10 text-slate-200 hover:border-cyan-400/50';
                        if (isAnswered) {
                          if (isCorrect) cls = 'bg-emerald-950/60 border-emerald-400/70 text-emerald-100';
                          else if (isPicked) cls = 'bg-rose-950/60 border-rose-400/70 text-rose-100';
                          else cls = 'bg-slate-900/50 border-white/5 text-slate-500';
                        }
                        return (
                          <button
                            key={oi}
                            type="button"
                            disabled={isAnswered}
                            onClick={() => setAnswers((prev) => ({ ...prev, [qi]: oi }))}
                            className={`text-left px-3 py-2 rounded-lg border text-xs transition cursor-pointer disabled:cursor-default ${cls}`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {isAnswered && (
                      <p className="text-[11px] text-slate-300 border-t border-white/5 pt-2">
                        {picked === q.correctIndex ? 'Richtig! ' : 'Nicht ganz: '}
                        {q.explanation}
                      </p>
                    )}
                  </div>
                );
              })}
              {answeredCount === activeQuiz.questions.length && activeQuiz.questions.length > 0 && (
                <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-400/40 flex items-center justify-between text-xs">
                  <span className="text-cyan-100 font-semibold">
                    Ergebnis: {score} von {activeQuiz.questions.length} richtig ({Math.round((score / activeQuiz.questions.length) * 100)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => setAnswers({})}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
                  >
                    Nochmal
                  </button>
                </div>
              )}
            </div>
          ) : (
            activeQuiz.flashcards.length > 0 && (
              <div className="space-y-3">
                <button
                  type="button"
                  onClick={() => setCardFlipped((f) => !f)}
                  className="w-full min-h-[168px] p-6 rounded-2xl bg-slate-950 border border-cyan-400/35 hover:border-cyan-400/70 flex flex-col items-center justify-center text-center gap-3 transition cursor-pointer"
                >
                  <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                    {cardFlipped ? 'Antwort' : 'Frage'} · Karte {cardIdx + 1}/{activeQuiz.flashcards.length}
                  </span>
                  <p className="text-sm font-medium text-white leading-relaxed max-w-lg">
                    {cardFlipped
                      ? activeQuiz.flashcards[cardIdx]?.back
                      : activeQuiz.flashcards[cardIdx]?.front}
                  </p>
                  <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                    <RotateCw className="w-3 h-3" /> Zum Umdrehen klicken
                  </span>
                </button>
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIdx((i) => (i - 1 + activeQuiz.flashcards.length) % activeQuiz.flashcards.length);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-slate-200 cursor-pointer"
                  >
                    Zurück
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCardFlipped(false);
                      setCardIdx((i) => (i + 1) % activeQuiz.flashcards.length);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-xs text-cyan-100 cursor-pointer"
                  >
                    Nächste Karte
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {savedDecks.length > 0 && (
        <div className={PANEL_CLS}>
          <span className="text-xs font-semibold text-slate-200">Gespeicherte Decks ({savedDecks.length})</span>
          <div className="grid sm:grid-cols-2 gap-2">
            {savedDecks.map((deck) => (
              <div
                key={deck.id}
                className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveQuiz(deck);
                    setAnswers({});
                    setCardIdx(0);
                    setCardFlipped(false);
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-xs font-medium text-white truncate">{deck.topic}</p>
                  <p className="text-[10px] text-slate-400">{deck.difficulty} · {deck.questions.length} Fragen</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = savedDecks.filter((d) => d.id !== deck.id);
                    setSavedDecks(next);
                    saveSavedQuizzes(next);
                    if (activeQuiz?.id === deck.id) setActiveQuiz(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                  aria-label="Deck löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 4. Pro-Contra-Entscheidungsberater
// ============================================================
export const DecisionAdvisorToolPanel: React.FC = () => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState('');
  const [context, setContext] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DecisionResult | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runDecisionTool({
        question: question.trim(),
        options: options.trim(),
        context: context.trim(),
      });
      setResult(res);
    } catch (err: any) {
      setError(err?.message || 'Analyse fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const proTotal = result ? result.pros.reduce((s, p) => s + p.weight, 0) : 0;
  const conTotal = result ? result.cons.reduce((s, c) => s + c.weight, 0) : 0;

  return (
    <div className="space-y-4">
      <form onSubmit={handleAnalyze} className={PANEL_CLS}>
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Pro-Contra-Entscheidungsberater</h3>
        </div>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Welche Entscheidung steht an? (z.B. „MacBook Air oder ThinkPad kaufen?“)"
          className={INPUT_CLS}
        />
        <input
          type="text"
          value={options}
          onChange={(e) => setOptions(e.target.value)}
          placeholder="Optionen (optional, z.B. Option A: Leasen, Option B: Kaufen)"
          className={INPUT_CLS}
        />
        <textarea
          rows={3}
          value={context}
          onChange={(e) => setContext(e.target.value)}
          placeholder="Budget, Ziele, Zeitrahmen oder Bauchgefühl (optional)..."
          className={INPUT_CLS}
        />
        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Gewichtete Matrix + Blind-Spot-Check</span>}
          <button type="submit" disabled={loading || !question.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Scale className="w-3.5 h-3.5" />}
            <span>Analysieren</span>
          </button>
        </div>
      </form>

      {result && (
        <div className={PANEL_CLS}>
          <div className="p-3.5 rounded-xl bg-cyan-950/30 border border-cyan-400/35 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-cyan-300">
                J.A.R.V.I.S. Empfehlung
              </span>
              <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                <span className="text-emerald-300">Sicherheit: {result.confidence}%</span>
                <span className={result.riskScore >= 7 ? 'text-rose-300' : 'text-amber-300'}>
                  Risiko: {result.riskScore}/10
                </span>
              </div>
            </div>
            <p className="text-sm font-medium text-white leading-relaxed">{result.recommendation}</p>
            {result.nextStep && (
              <p className="text-xs text-cyan-200 pt-1">Nächster Schritt: {result.nextStep}</p>
            )}
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-300">
                <span>Pro</span>
                <span className="font-mono tabular-nums">{proTotal} Pkt.</span>
              </div>
              {result.pros.map((p, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-200 gap-2">
                    <span>{p.text}</span>
                    <span className="font-mono text-[10px] text-emerald-300 shrink-0">{p.weight}/10</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div className="h-full bg-emerald-400 rounded-full" style={{ width: `${p.weight * 10}%` }} />
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-slate-950 border border-rose-500/20 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
                <span>Contra</span>
                <span className="font-mono tabular-nums">{conTotal} Pkt.</span>
              </div>
              {result.cons.map((c, i) => (
                <div key={i} className="space-y-1">
                  <div className="flex justify-between text-xs text-slate-200 gap-2">
                    <span>{c.text}</span>
                    <span className="font-mono text-[10px] text-rose-300 shrink-0">{c.weight}/10</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div className="h-full bg-rose-400 rounded-full" style={{ width: `${c.weight * 10}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-950 border border-white/5">
              <span className="text-[11px] font-semibold text-emerald-300">Best Case</span>
              <p className="text-slate-300 mt-1 leading-relaxed">{result.bestCase}</p>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-white/5">
              <span className="text-[11px] font-semibold text-rose-300">Worst Case</span>
              <p className="text-slate-300 mt-1 leading-relaxed">{result.worstCase}</p>
            </div>
          </div>

          {result.blindSpots.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/25 space-y-1 text-xs">
              <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Blinde Flecken &amp; versteckte Risiken
              </span>
              <ul className="list-disc pl-4 space-y-1 text-slate-200">
                {result.blindSpots.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================
// 8. Notizen- & Meeting-Zusammenfasser
// ============================================================
export const NotesSummarizerToolPanel: React.FC<{
  onAddTask?: (title: string, opts?: { notes?: string }) => Promise<boolean | void>;
}> = ({ onAddTask }) => {
  const [title, setTitle] = useState('');
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<NoteSummaryResult | null>(null);
  const [saved, setSaved] = useState<NoteSummaryResult[]>(() => loadSavedNotes());
  const [addedTasks, setAddedTasks] = useState<Record<number, boolean>>({});

  const handleSummarize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await runSummarizeNotesTool({
        title: title.trim() || 'Meeting-Notiz',
        text: rawText.trim(),
      });
      const entry: NoteSummaryResult = {
        ...data,
        id: `nt-${Date.now()}`,
        rawPreview: rawText.trim().slice(0, 140),
        createdAt: new Date().toISOString(),
      };
      setResult(entry);
      setAddedTasks({});
      const next = [entry, ...saved].slice(0, 25);
      setSaved(next);
      saveSavedNotes(next);
    } catch (err: any) {
      setError(err?.message || 'Zusammenfassung fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleSummarize} className={PANEL_CLS}>
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Notizen- &amp; Meeting-Zusammenfasser</h3>
        </div>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Titel (optional, z.B. „Kunden-Call Website Relaunch“)"
          className={INPUT_CLS}
        />
        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Meeting-Transkript, lange Notizen oder Artikel hier einfügen..."
          className={INPUT_CLS}
        />
        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Erzeugt TL;DR, Action-Items &amp; Follow-up-Mail</span>}
          <button type="submit" disabled={loading || !rawText.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Zusammenfassen</span>
          </button>
        </div>
      </form>

      {result && (
        <div className={PANEL_CLS}>
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-white">{result.title}</h4>
            <CopyButton text={`${result.title}\n\nTL;DR:\n${result.tldr}\n\nKernaussagen:\n${result.keyPoints.map((k) => '- ' + k).join('\n')}`} />
          </div>
          <div className="p-3 rounded-xl bg-cyan-950/25 border border-cyan-400/25 text-xs text-slate-100 leading-relaxed">
            <span className="font-semibold text-cyan-300 mr-1.5">TL;DR:</span>
            {result.tldr}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-300">Kernaussagen</span>
              <ul className="list-disc pl-4 space-y-1 text-slate-200">
                {result.keyPoints.map((k, i) => (
                  <li key={i}>{k}</li>
                ))}
              </ul>
            </div>
            {result.decisions.length > 0 && (
              <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1.5">
                <span className="text-[11px] font-semibold text-emerald-300">Entscheidungen</span>
                <ul className="list-disc pl-4 space-y-1 text-slate-200">
                  {result.decisions.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {result.actionItems.length > 0 && (
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <CheckSquare className="w-3.5 h-3.5 text-cyan-400" /> Action-Items
              </span>
              {result.actionItems.map((item, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-slate-100">{item.text}</span>
                    <span
                      className={`ml-2 text-[10px] font-mono ${
                        item.priority === 'Hoch'
                          ? 'text-rose-300'
                          : item.priority === 'Mittel'
                            ? 'text-amber-300'
                            : 'text-slate-400'
                      }`}
                    >
                      [{item.priority}]
                    </span>
                  </div>
                  {onAddTask && (
                    <button
                      type="button"
                      disabled={addedTasks[i]}
                      onClick={async () => {
                        await onAddTask(item.text, { notes: `Aus Notiz: ${result.title}` });
                        setAddedTasks((prev) => ({ ...prev, [i]: true }));
                      }}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:text-emerald-300 border border-white/10 text-[11px] text-cyan-200 shrink-0 cursor-pointer"
                    >
                      {addedTasks[i] ? 'Gespeichert' : '+ Aufgabe'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {result.followUpEmail && (
            <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-cyan-400" /> Follow-up E-Mail-Entwurf
                </span>
                <CopyButton text={result.followUpEmail} label="Mail kopieren" />
              </div>
              <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">{result.followUpEmail}</p>
            </div>
          )}
        </div>
      )}

      {saved.length > 0 && (
        <div className={PANEL_CLS}>
          <span className="text-xs font-semibold text-slate-200">Gespeichertes Notiz-Archiv ({saved.length})</span>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {saved.map((n) => (
              <div key={n.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setResult(n);
                    setAddedTasks({});
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-xs font-medium text-white truncate">{n.title}</p>
                  <p className="text-[10px] text-slate-400 truncate">{n.tldr}</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next = saved.filter((s) => s.id !== n.id);
                    setSaved(next);
                    saveSavedNotes(next);
                    if (result?.id === n.id) setResult(null);
                  }}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 cursor-pointer"
                  aria-label="Notiz löschen"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
