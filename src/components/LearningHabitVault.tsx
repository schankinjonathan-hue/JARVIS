import React, { useState } from 'react';
import {
  Brain,
  SlidersHorizontal,
  Plus,
  Trash2,
  RotateCcw,
  Sparkles,
  CheckCircle,
} from 'lucide-react';
import {
  UserMemory,
  HabitInsight,
  AutonomousActionLog,
  PersonalityConfig,
  DEFAULT_PERSONALITY_CONFIG,
  addMemory,
  removeMemory,
  loadMemories,
} from '../services/memory';

interface Props {
  memories: UserMemory[];
  habits: HabitInsight[];
  actionLogs: AutonomousActionLog[];
  personality: PersonalityConfig;
  onPersonalityChange: (next: PersonalityConfig) => void;
  onMemoriesUpdated: (updated: UserMemory[], added?: UserMemory, removedId?: string) => void;
  onTriggerHabitAnalysis: () => Promise<void>;
  isAnalyzing: boolean;
}

export const LearningHabitVault: React.FC<Props> = ({
  memories,
  habits,
  actionLogs,
  personality,
  onPersonalityChange,
  onMemoriesUpdated,
  onTriggerHabitAnalysis,
  isAnalyzing,
}) => {
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newCategory, setNewCategory] = useState<UserMemory['category']>('Kommunikation');
  const [activeTab, setActiveTab] = useState<'personality' | 'memories' | 'habits' | 'logs'>('personality');

  const handleAddMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim()) return;

    const created = addMemory(newMemoryText.trim(), newCategory, 'Manuell', 98);
    const updated = loadMemories();
    onMemoriesUpdated(updated, created, undefined);
    setNewMemoryText('');
  };

  const handleDeleteMemory = (id: string) => {
    const updated = removeMemory(id);
    onMemoriesUpdated(updated, undefined, id);
  };

  const humorHint =
    personality.humor <= 20
      ? 'Rein sachlich'
      : personality.humor <= 55
        ? 'Dezent geistreich'
        : 'Schlagfertig & locker';

  const sarcasmHint =
    personality.sarcasm <= 15
      ? 'Deaktiviert'
      : personality.sarcasm <= 55
        ? 'Subtile Ironie'
        : 'Trocken & pointiert';

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="p-5 rounded-2xl bg-slate-900/60 border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-cyan-400">
            <Brain className="w-4 h-4 shrink-0" />
            <span className="text-xs font-medium text-slate-400">Persönlichkeit & Langzeitgedächtnis</span>
          </div>
          <h2 className="text-lg font-bold text-white tracking-tight">
            Gesprächsstil und gelernte Vorlieben
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
            Steuern Sie Humor, Sarkasmus und Antwortlänge für J.A.R.V.I.S. Bei ernsten Themen schaltet das System automatisch in einen ruhigen, sachlichen Modus.
          </p>
        </div>

        <button
          type="button"
          onClick={onTriggerHabitAnalysis}
          disabled={isAnalyzing}
          className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-semibold text-xs flex items-center gap-2 transition cursor-pointer self-start md:self-auto disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <Sparkles className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
          <span>{isAnalyzing ? 'Analysiere...' : 'Gewohnheiten aktualisieren'}</span>
        </button>
      </div>

      {/* Flat Metric Strip (unboxed divider columns) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-800 rounded-xl border border-slate-800 bg-slate-950">
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Erinnerungen</span>
          <p className="text-lg font-bold text-white font-mono tabular-nums mt-0.5">{memories.length}</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Humor</span>
          <p className="text-lg font-bold text-cyan-300 font-mono tabular-nums mt-0.5">{personality.humor}%</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Sarkasmus</span>
          <p className="text-lg font-bold text-sky-300 font-mono tabular-nums mt-0.5">{personality.sarcasm}%</p>
        </div>
        <div className="px-4 py-3">
          <span className="text-xs text-slate-400">Erkannte Muster</span>
          <p className="text-lg font-bold text-slate-100 font-mono tabular-nums mt-0.5">{habits.length}</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('personality')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
            activeTab === 'personality'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Tonfall & Persönlichkeit</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('memories')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'memories'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Präferenzen & Gedächtnis ({memories.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('habits')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'habits'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Routinen ({habits.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('logs')}
          className={`pb-3 px-4 text-xs font-semibold transition border-b-2 cursor-pointer whitespace-nowrap shrink-0 ${
            activeTab === 'logs'
              ? 'border-cyan-400 text-cyan-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Aktivitäten ({actionLogs.length})
        </button>
      </div>

      {/* 1. Personality Configurator */}
      {activeTab === 'personality' && (
        <div className="rounded-2xl bg-slate-950 border border-slate-800 p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
            <div>
              <h3 className="text-sm font-semibold text-white">Gesprächscharakter konfigurieren</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Änderungen greifen sofort im nächsten Satz und werden sitzungsübergreifend gespeichert.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onPersonalityChange(DEFAULT_PERSONALITY_CONFIG)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 hover:text-white flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Standardwerte</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Humor Slider */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="jarvis-humor-slider" className="text-xs font-semibold text-slate-200">
                  Humor
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">{humorHint}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono font-semibold tabular-nums text-cyan-300">
                    {personality.humor}%
                  </span>
                </div>
              </div>
              <input
                id="jarvis-humor-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={personality.humor}
                onChange={(e) =>
                  onPersonalityChange({ ...personality, humor: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Nüchtern</span>
                <span>Ausgewogen</span>
                <span>Pointiert</span>
              </div>
            </div>

            {/* Sarcasm Slider */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="jarvis-sarcasm-slider" className="text-xs font-semibold text-slate-200">
                  Sarkasmus
                </label>
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-slate-400">{sarcasmHint}</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono font-semibold tabular-nums text-cyan-300">
                    {personality.sarcasm}%
                  </span>
                </div>
              </div>
              <input
                id="jarvis-sarcasm-slider"
                type="range"
                min={0}
                max={100}
                step={5}
                value={personality.sarcasm}
                onChange={(e) =>
                  onPersonalityChange({ ...personality, sarcasm: Number(e.target.value) })
                }
                className="w-full accent-cyan-400 cursor-pointer h-2 bg-slate-800 rounded-lg"
              />
              <div className="flex justify-between text-[11px] text-slate-500">
                <span>Keiner</span>
                <span>Leicht ironisch</span>
                <span>Trocken-britisch</span>
              </div>
            </div>

            {/* Response Length */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-200">Antwortlänge</span>
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1 flex-wrap">
                {(
                  [
                    { id: 'kurz', label: 'Kurz' },
                    { id: 'ausgewogen', label: 'Ausgewogen' },
                    { id: 'ausfuehrlich', label: 'Ausführlich' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onPersonalityChange({ ...personality, responseLength: opt.id })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      personality.responseLength === opt.id
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Formality */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-200">Anrede</span>
              <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 gap-1">
                {(
                  [
                    { id: 'sie', label: 'Sie (Respektvoll)' },
                    { id: 'du', label: 'Du (Locker)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      onPersonalityChange({ ...personality, formality: opt.id })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 ${
                      personality.formality === opt.id
                        ? 'bg-cyan-400 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Memories Tab */}
      {activeTab === 'memories' && (
        <div className="space-y-4">
          <form
            onSubmit={handleAddMemory}
            className="p-4 rounded-2xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row gap-3 items-center"
          >
            <input
              type="text"
              value={newMemoryText}
              onChange={(e) => setNewMemoryText(e.target.value)}
              placeholder="Neue Vorliebe speichern, z. B. 'Keine Emojis in Statusberichten'"
              className="flex-1 w-full px-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 focus:border-cyan-400 focus:outline-none text-xs text-white placeholder-slate-500"
            />

            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as UserMemory['category'])}
              className="px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-200 focus:outline-none w-full sm:w-auto"
            >
              <option value="Kommunikation">Kommunikation</option>
              <option value="Gewohnheit">Gewohnheit</option>
              <option value="Arbeitszeiten">Arbeitszeiten</option>
              <option value="Kontakt">Kontakt</option>
              <option value="Persönlich">Persönlich</option>
            </select>

            <button
              type="submit"
              className="px-4 py-2.5 text-xs font-semibold rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 w-full sm:w-auto"
            >
              <Plus className="w-4 h-4" />
              <span>Speichern</span>
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {memories.map((mem) => (
              <div
                key={mem.id}
                className="p-4 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 flex flex-col justify-between gap-3 group transition"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <span className="font-medium text-cyan-300">{mem.category}</span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {mem.confidence}% Konfidenz
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-100 leading-relaxed">{mem.text}</p>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-slate-900 text-[11px] text-slate-500">
                  <span>Quelle: {mem.source}</span>
                  <button
                    type="button"
                    onClick={() => handleDeleteMemory(mem.id)}
                    className="text-slate-500 hover:text-rose-400 p-1 rounded transition cursor-pointer"
                    title="Erinnerung löschen"
                    aria-label="Erinnerung löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Habits Tab */}
      {activeTab === 'habits' && (
        <div className="space-y-3">
          {habits.map((habit) => (
            <div
              key={habit.id}
              className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-cyan-300 font-medium">{habit.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{habit.confidence}% Sicherheit</span>
                  </div>
                  <h3 className="text-sm font-bold text-white mt-1">{habit.title}</h3>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{habit.description}</p>

              <p className="text-xs text-slate-400 pt-2 border-t border-slate-900">
                <span className="text-slate-200 font-medium">Angewandtes Verhalten: </span>
                {habit.appliedBehavior}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* 4. Action Logs Tab */}
      {activeTab === 'logs' && (
        <div className="space-y-2.5">
          {actionLogs.length === 0 ? (
            <div className="p-8 text-center rounded-2xl bg-slate-950 border border-slate-800 text-slate-400 text-xs">
              Noch keine aufgezeichneten Aktionen. Sobald J.A.R.V.I.S. E-Mails prüft oder Präferenzen speichert, erscheinen sie hier.
            </div>
          ) : (
            actionLogs.map((log) => (
              <div
                key={log.id}
                className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-200 truncate">{log.description}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                  {(() => {
                    const d = new Date(log.timestamp);
                    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('de-DE');
                  })()}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
