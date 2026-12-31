import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  ChefHat,
  Code2,
  Dumbbell,
  FileText,
  Grid2x2,
  Languages,
  Plane,
  Scale,
  Search,
  Sparkles,
  Timer,
  Wrench,
} from 'lucide-react';
import { JARVIS_TOOLS_CATALOG, JarvisToolId } from '../services/jarvisTools';
import {
  CodeDoctorToolPanel,
  DecisionAdvisorToolPanel,
  NotesSummarizerToolPanel,
  QuizTrainerToolPanel,
  TranslatorToolPanel,
} from './tools/ProductivityTools';
import {
  CalculatorFinanceToolPanel,
  FocusVaultHabitsToolPanel,
  RecipePlannerToolPanel,
  TravelPlannerToolPanel,
  WorkoutCoachToolPanel,
} from './tools/LifestyleAndUtilityTools';

const TOOL_ICONS: Record<JarvisToolId, React.ComponentType<{ className?: string }>> = {
  translator: Languages,
  code: Code2,
  quiz: BookOpen,
  decision: Scale,
  recipe: ChefHat,
  workout: Dumbbell,
  travel: Plane,
  notes: FileText,
  calculator: Calculator,
  focus: Timer,
};

interface JarvisToolsHubProps {
  initialToolId?: JarvisToolId;
  initialShowOverview?: boolean;
  onToolChange?: (id: JarvisToolId) => void;
  onSpeak?: (text: string) => void;
  onAddTask?: (title: string, opts?: { notes?: string }) => Promise<boolean | void>;
}

export const JarvisToolsHub: React.FC<JarvisToolsHubProps> = ({
  initialToolId = 'translator',
  initialShowOverview = false,
  onToolChange,
  onSpeak,
  onAddTask,
}) => {
  const [activeTool, setActiveTool] = useState<JarvisToolId>(initialToolId);
  const [showOverview, setShowOverview] = useState<boolean>(initialShowOverview);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setActiveTool(initialToolId);
    if (!initialShowOverview) {
      setShowOverview(false);
    }
  }, [initialToolId, initialShowOverview]);

  const handleSelectTool = (id: JarvisToolId) => {
    setActiveTool(id);
    setShowOverview(false);
    onToolChange?.(id);
  };

  const activeMeta = useMemo(
    () => JARVIS_TOOLS_CATALOG.find((t) => t.id === activeTool) ?? JARVIS_TOOLS_CATALOG[0],
    [activeTool]
  );

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return JARVIS_TOOLS_CATALOG;
    return JARVIS_TOOLS_CATALOG.filter(
      (t) =>
        t.label.toLowerCase().includes(q) ||
        t.shortLabel.toLowerCase().includes(q) ||
        t.subtitle.toLowerCase().includes(q) ||
        t.voiceExample.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const ActiveIcon = TOOL_ICONS[activeMeta.id];

  return (
    <section className="w-full space-y-4">
      {/* Header Bar */}
      <div className="rounded-2xl bg-[#050d1f] border border-white/10 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <Wrench className="w-5 h-5 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-semibold text-white tracking-tight">Kommando-Center</h2>
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-semibold text-cyan-200 uppercase tracking-wider">
                10 neue Fähigkeiten
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {showOverview
                ? 'Alle neuen Werkzeuge auf einen Blick – auch direkt per Sprache oder Chat startbar.'
                : `${activeMeta.label} · ${activeMeta.subtitle}`}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowOverview((prev) => !prev)}
          className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
            showOverview
              ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
              : 'bg-slate-900 hover:bg-slate-800 border-white/10 text-slate-200'
          }`}
        >
          <Grid2x2 className="w-3.5 h-3.5" />
          <span>{showOverview ? 'Aktives Tool öffnen' : 'Alle 10 anzeigen'}</span>
        </button>
      </div>

      {/* Compact Tool Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {JARVIS_TOOLS_CATALOG.map((tool) => {
          const Icon = TOOL_ICONS[tool.id];
          const isActive = !showOverview && activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => handleSelectTool(tool.id)}
              className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-100'
                  : 'bg-[#050d1f] hover:bg-slate-900 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>{tool.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {showOverview ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tool suchen (z. B. Übersetzer, Quiz, Rezept, Rechner, Pomodoro)..."
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#050d1f] border border-white/10 focus:border-cyan-400/70 focus:outline-none text-xs text-slate-100 placeholder-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredTools.map((tool) => {
              const Icon = TOOL_ICONS[tool.id];
              const isSelected = activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleSelectTool(tool.id)}
                  className={`text-left rounded-2xl p-4 border transition cursor-pointer space-y-2.5 flex flex-col justify-between ${
                    isSelected
                      ? 'bg-cyan-950/35 border-cyan-400/60'
                      : 'bg-[#050d1f] hover:bg-slate-900/90 border-white/10 hover:border-cyan-400/40'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="w-9 h-9 rounded-xl bg-slate-900 border border-white/10 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-cyan-300" />
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wider border ${
                          tool.badge === 'LIVE'
                            ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                            : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-200'
                        }`}
                      >
                        {tool.badge}
                      </span>
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{tool.label}</h3>
                      <p className="text-xs text-slate-400 mt-1 leading-relaxed">{tool.subtitle}</p>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-white/10 flex items-center gap-1.5 text-[11px] text-cyan-200/80">
                    <Sparkles className="w-3 h-3 shrink-0 text-cyan-400" />
                    <span className="truncate">{tool.voiceExample}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {filteredTools.length === 0 && (
            <div className="rounded-2xl bg-[#050d1f] border border-white/10 p-8 text-center text-xs text-slate-400">
              Kein Tool passt zu „{searchQuery}“.
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2 text-xs text-slate-300 min-w-0">
              <ActiveIcon className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="font-semibold text-white truncate">{activeMeta.label}</span>
              <span className="hidden sm:inline text-slate-500">•</span>
              <span className="hidden sm:inline text-slate-400 truncate">Sprachbefehl: {activeMeta.voiceExample}</span>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wider border shrink-0 ${
                activeMeta.badge === 'LIVE'
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-cyan-500/15 border-cyan-400/30 text-cyan-200'
              }`}
            >
              {activeMeta.badge === 'LIVE' ? 'SOFORT & LOKAL' : 'KI-POWERED'}
            </span>
          </div>

          {activeTool === 'translator' && <TranslatorToolPanel onSpeak={onSpeak} />}
          {activeTool === 'code' && <CodeDoctorToolPanel />}
          {activeTool === 'quiz' && <QuizTrainerToolPanel />}
          {activeTool === 'decision' && <DecisionAdvisorToolPanel />}
          {activeTool === 'recipe' && <RecipePlannerToolPanel onAddTask={onAddTask} />}
          {activeTool === 'workout' && <WorkoutCoachToolPanel />}
          {activeTool === 'travel' && <TravelPlannerToolPanel />}
          {activeTool === 'notes' && <NotesSummarizerToolPanel onAddTask={onAddTask} />}
          {activeTool === 'calculator' && <CalculatorFinanceToolPanel />}
          {activeTool === 'focus' && <FocusVaultHabitsToolPanel />}
        </div>
      )}
    </section>
  );
};
