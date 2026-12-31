import React, { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  ChefHat,
  Clock,
  Copy,
  Dumbbell,
  Flame,
  KeyRound,
  Loader2,
  Pause,
  Plane,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Timer,
  Trash2,
} from 'lucide-react';
import {
  addTodayPomodoroMinutes,
  computeHabitStreak,
  convertUnitValue,
  DailyHabit,
  evaluateMathExpression,
  generateSecurePassword,
  getRecentIsoDates,
  getTodayIsoDate,
  loadHabits,
  loadTodayPomodoroMinutes,
  RecipeResult,
  runRecipeTool,
  runTravelTool,
  runWorkoutTool,
  saveHabits,
  TravelResult,
  UNIT_CATEGORIES,
  UnitCategory,
  WorkoutResult,
} from '../../services/jarvisTools';
import { playJarvisActionComplete, playJarvisWakeChime } from '../../services/audioFeedback';

const INPUT_CLS =
  'w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 focus:border-cyan-400/70 focus:outline-none text-xs text-slate-100 placeholder-slate-500';
const PANEL_CLS = 'rounded-2xl bg-[#050d1f] border border-white/10 p-4 space-y-4';
const BTN_PRIMARY =
  'px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap';

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

// ============================================================
// 5. Rezepte- & Einkaufs-Planer
// ============================================================
export const RecipePlannerToolPanel: React.FC<{
  onAddTask?: (title: string, opts?: { notes?: string }) => Promise<boolean | void>;
}> = ({ onAddTask }) => {
  const [query, setQuery] = useState('');
  const [diet, setDiet] = useState('Ausgewogen');
  const [servings, setServings] = useState(2);
  const [scaleServings, setScaleServings] = useState(2);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<RecipeResult | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [listAdded, setListAdded] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runRecipeTool({ query: query.trim(), diet, servings });
      setRecipe(res);
      setScaleServings(res.baseServings || servings);
      setCheckedSteps({});
      setListAdded(false);
    } catch (err: any) {
      setError(err?.message || 'Rezept konnte nicht erstellt werden.');
    } finally {
      setLoading(false);
    }
  };

  const scaleFactor = recipe && recipe.baseServings > 0 ? scaleServings / recipe.baseServings : 1;

  return (
    <div className="space-y-4">
      <form onSubmit={handleCreate} className={PANEL_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ChefHat className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Rezepte- &amp; Einkaufs-Planer</h3>
          </div>
          <select
            value={diet}
            onChange={(e) => setDiet(e.target.value)}
            aria-label="Ernährungsstil"
            className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100"
          >
            {['Ausgewogen', 'High-Protein', 'Vegetarisch', 'Vegan', 'Low-Carb', 'Schnell (<20 Min.)'].map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className="grid sm:grid-cols-[1fr_auto] gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Zutaten im Kühlschrank oder Gericht (z.B. „Hähnchen, Reis, Brokkoli, Knoblauch“)..."
            className={INPUT_CLS}
          />
          <select
            value={servings}
            onChange={(e) => setServings(Number(e.target.value))}
            aria-label="Portionen"
            className="px-2.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100"
          >
            {[1, 2, 3, 4, 6].map((n) => (
              <option key={n} value={n}>{n} Port.</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Live-Portionsskalierung &amp; Nährwerte</span>}
          <button type="submit" disabled={loading || !query.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ChefHat className="w-3.5 h-3.5" />}
            <span>Rezept erstellen</span>
          </button>
        </div>
      </form>

      {recipe && (
        <div className={PANEL_CLS}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-semibold text-white">{recipe.title}</h4>
              <p className="text-xs text-slate-300 mt-0.5">{recipe.summary}</p>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-300 bg-slate-950 border border-white/10 rounded-xl px-2.5 py-1.5">
              <Clock className="w-3.5 h-3.5 text-cyan-400" />
              <span className="tabular-nums">{recipe.prepMinutes} Min.</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            {[
              { label: 'kcal', val: recipe.caloriesPerServing },
              { label: 'Protein', val: `${recipe.proteinG}g` },
              { label: 'Carbs', val: `${recipe.carbsG}g` },
              { label: 'Fett', val: `${recipe.fatG}g` },
            ].map((m) => (
              <div key={m.label} className="p-2 rounded-xl bg-slate-950 border border-white/5">
                <p className="text-sm font-semibold text-white tabular-nums">{m.val}</p>
                <p className="text-[10px] text-slate-400">{m.label} / Port.</p>
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Zutaten</span>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                  <button
                    type="button"
                    onClick={() => setScaleServings((v) => Math.max(1, v - 1))}
                    className="w-6 h-6 rounded-md bg-slate-900 border border-white/10 text-white cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-12 text-center font-mono tabular-nums">{scaleServings} Port.</span>
                  <button
                    type="button"
                    onClick={() => setScaleServings((v) => Math.min(8, v + 1))}
                    className="w-6 h-6 rounded-md bg-slate-900 border border-white/10 text-white cursor-pointer"
                  >
                    +
                  </button>
                </div>
              </div>
              <ul className="space-y-1 text-xs">
                {recipe.ingredients.map((ing, i) => {
                  const scaled = Math.round(ing.amount * scaleFactor * 10) / 10;
                  return (
                    <li key={i} className="flex justify-between p-2 rounded-lg bg-slate-950 border border-white/5">
                      <span className="text-slate-200">{ing.name}</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {scaled} {ing.unit}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {onAddTask && (
                <button
                  type="button"
                  disabled={listAdded}
                  onClick={async () => {
                    const summary = recipe.ingredients
                      .map((ing) => `${Math.round(ing.amount * scaleFactor * 10) / 10} ${ing.unit} ${ing.name}`.trim())
                      .join(', ');
                    await onAddTask(`Einkaufen: ${recipe.title} (${scaleServings} Port.)`, { notes: summary });
                    setListAdded(true);
                  }}
                  className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:text-emerald-300 border border-white/10 text-xs font-medium text-cyan-200 cursor-pointer"
                >
                  {listAdded ? 'Einkaufsliste als Aufgabe gespeichert' : '+ Einkaufsliste als Aufgabe speichern'}
                </button>
              )}
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-200">Zubereitung</span>
              <div className="space-y-1.5">
                {recipe.steps.map((st, i) => {
                  const done = Boolean(checkedSteps[i]);
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setCheckedSteps((prev) => ({ ...prev, [i]: !prev[i] }))}
                      className={`w-full text-left p-2.5 rounded-xl border text-xs flex items-start gap-2 transition cursor-pointer ${
                        done
                          ? 'bg-emerald-950/20 border-emerald-500/30 text-slate-400 line-through'
                          : 'bg-slate-950 border-white/5 text-slate-200'
                      }`}
                    >
                      <span className="font-mono text-cyan-400 shrink-0">{i + 1}.</span>
                      <span className="leading-relaxed">{st}</span>
                    </button>
                  );
                })}
              </div>
              {recipe.tip && (
                <p className="text-[11px] text-amber-200 bg-amber-950/20 border border-amber-500/20 rounded-xl p-2.5">
                  Tipp: {recipe.tip}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 6. Trainings- & Fitness-Coach
// ============================================================
export const WorkoutCoachToolPanel: React.FC = () => {
  const [goal, setGoal] = useState('Muskelaufbau');
  const [equipment, setEquipment] = useState('Ohne Geräte');
  const [level, setLevel] = useState('Mittel');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<WorkoutResult | null>(null);
  const [doneSets, setDoneSets] = useState<Record<string, boolean>>({});
  const [restLeft, setRestLeft] = useState(0);
  const [restRunning, setRestRunning] = useState(false);

  useEffect(() => {
    if (!restRunning || restLeft <= 0) return;
    const id = window.setInterval(() => {
      setRestLeft((prev) => {
        if (prev <= 1) {
          setRestRunning(false);
          playJarvisActionComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [restRunning, restLeft]);

  const handleBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runWorkoutTool({ goal, equipment, level, durationMinutes });
      setPlan(res);
      setDoneSets({});
    } catch (err: any) {
      setError(err?.message || 'Trainingsplan fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const startRest = (sec: number) => {
    setRestLeft(sec);
    setRestRunning(true);
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleBuild} className={PANEL_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Dumbbell className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Trainings- &amp; Fitness-Coach</h3>
          </div>
          {restLeft > 0 && (
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-cyan-950/60 border border-cyan-400/50 text-xs font-mono text-cyan-200 tabular-nums">
              <Timer className="w-3.5 h-3.5" />
              <span>Pause: {formatClock(restLeft)}</span>
              <button
                type="button"
                onClick={() => setRestRunning((r) => !r)}
                className="text-white cursor-pointer"
                aria-label="Pause umschalten"
              >
                {restRunning ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRestRunning(false);
                  setRestLeft(0);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ×
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <select value={goal} onChange={(e) => setGoal(e.target.value)} className={INPUT_CLS}>
            {['Muskelaufbau', 'Abnehmen', 'Ausdauer', 'Rücken & Mobilisation', 'Ganzkörper Kraft'].map((g) => (
              <option key={g} value={g}>{g}</option>
            ))}
          </select>
          <select value={equipment} onChange={(e) => setEquipment(e.target.value)} className={INPUT_CLS}>
            {['Ohne Geräte', 'Kurzhanteln', 'Fitnessstudio', 'Widerstandsbänder'].map((eq) => (
              <option key={eq} value={eq}>{eq}</option>
            ))}
          </select>
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={INPUT_CLS}>
            {['Einsteiger', 'Mittel', 'Fortgeschritten'].map((lv) => (
              <option key={lv} value={lv}>{lv}</option>
            ))}
          </select>
          <select
            value={durationMinutes}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            className={INPUT_CLS}
          >
            {[15, 20, 30, 45, 60, 75].map((m) => (
              <option key={m} value={m}>{m} Min.</option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Interaktive Satz-Checkliste &amp; Pausen-Timer</span>}
          <button type="submit" disabled={loading} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Plan erstellen</span>
          </button>
        </div>
      </form>

      {plan && (
        <div className={PANEL_CLS}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">{plan.title}</h4>
              <p className="text-[11px] text-slate-400 tabular-nums">
                ca. {plan.durationMinutes} Min. · ~{plan.estimatedCalories} kcal
              </p>
            </div>
          </div>

          {plan.warmup.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-950 border border-white/5 text-xs space-y-1">
              <span className="text-[11px] font-semibold text-amber-300">Warm-up</span>
              <p className="text-slate-300">{plan.warmup.join(' · ')}</p>
            </div>
          )}

          <div className="space-y-2">
            {plan.exercises.map((ex, ei) => (
              <div key={ei} className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      {ei + 1}. {ex.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {ex.sets} × {ex.reps} · Pause {ex.restSeconds}s — {ex.cue}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startRest(ex.restSeconds)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Timer className="w-3 h-3" /> {ex.restSeconds}s Pause
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Array.from({ length: ex.sets }).map((_, si) => {
                    const key = `${ei}-${si}`;
                    const checked = Boolean(doneSets[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          setDoneSets((prev) => ({ ...prev, [key]: !prev[key] }));
                          if (!checked) startRest(ex.restSeconds);
                        }}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono transition cursor-pointer ${
                          checked
                            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                            : 'bg-slate-900 border-white/10 text-slate-300 hover:border-cyan-400/50'
                        }`}
                      >
                        {checked ? <Check className="w-3 h-3 inline mr-1" /> : null}Satz {si + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {plan.cooldown.length > 0 && (
            <div className="p-3 rounded-xl bg-slate-950 border border-white/5 text-xs space-y-1">
              <span className="text-[11px] font-semibold text-sky-300">Cool-down</span>
              <p className="text-slate-300">{plan.cooldown.join(' · ')}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================
// 7. Reise- & Budget-Planer
// ============================================================
export const TravelPlannerToolPanel: React.FC = () => {
  const [destination, setDestination] = useState('');
  const [days, setDays] = useState(4);
  const [style, setStyle] = useState('Ausgewogen');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<TravelResult | null>(null);
  const [packed, setPacked] = useState<Record<number, boolean>>({});

  const handlePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!destination.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await runTravelTool({
        destination: destination.trim(),
        days,
        style,
        notes: notes.trim(),
      });
      setPlan(res);
      setPacked({});
    } catch (err: any) {
      setError(err?.message || 'Reiseplan fehlgeschlagen.');
    } finally {
      setLoading(false);
    }
  };

  const budgetRows = plan
    ? [
        { label: 'Anreise', value: plan.estimatedBudgetEur.transport, color: 'bg-sky-400' },
        { label: 'Unterkunft', value: plan.estimatedBudgetEur.lodging, color: 'bg-indigo-400' },
        { label: 'Essen', value: plan.estimatedBudgetEur.food, color: 'bg-amber-400' },
        { label: 'Aktivitäten', value: plan.estimatedBudgetEur.activities, color: 'bg-emerald-400' },
      ]
    : [];

  return (
    <div className="space-y-4">
      <form onSubmit={handlePlan} className={PANEL_CLS}>
        <div className="flex items-center gap-2">
          <Plane className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-white">Reise- &amp; Budget-Planer</h3>
        </div>
        <div className="grid sm:grid-cols-[1fr_auto_auto] gap-2">
          <input
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="Reiseziel (z.B. Tokio, Lissabon, Rom, Island)..."
            className={INPUT_CLS}
          />
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={INPUT_CLS}>
            {[1, 2, 3, 4, 5, 6, 7, 10].map((d) => (
              <option key={d} value={d}>{d} Tage</option>
            ))}
          </select>
          <select value={style} onChange={(e) => setStyle(e.target.value)} className={INPUT_CLS}>
            {['Low-Budget', 'Ausgewogen', 'Komfort', 'Luxus', 'Abenteuer', 'Familie'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Interessen (optional, z.B. Essen, Museen, Natur, Fotografie)..."
          className={INPUT_CLS}
        />
        <div className="flex items-center justify-between gap-2">
          {error ? <p className="text-xs text-rose-400">{error}</p> : <span className="text-[11px] text-slate-500">Tagesplan, Budget-Schätzung in € &amp; Packliste</span>}
          <button type="submit" disabled={loading || !destination.trim()} className={BTN_PRIMARY}>
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plane className="w-3.5 h-3.5" />}
            <span>Reise planen</span>
          </button>
        </div>
      </form>

      {plan && (
        <div className={PANEL_CLS}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-white">
                {plan.destination} ({plan.days} Tage · {plan.style})
              </h4>
              <p className="text-[11px] text-slate-400">Beste Reisezeit: {plan.bestTime}</p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-cyan-950/40 border border-cyan-400/35 text-xs font-mono text-cyan-200 tabular-nums">
              ~{plan.estimatedBudgetEur.total.toLocaleString('de-DE')} € / Person
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-2">
            {budgetRows.map((b) => {
              const pct = plan.estimatedBudgetEur.total > 0 ? Math.round((b.value / plan.estimatedBudgetEur.total) * 100) : 0;
              return (
                <div key={b.label} className="p-2.5 rounded-xl bg-slate-950 border border-white/5 space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">{b.label}</span>
                    <span className="font-mono text-white tabular-nums">{b.value.toLocaleString('de-DE')} € ({pct}%)</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                    <div className={`h-full ${b.color} rounded-full`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-2">
            {plan.itinerary.map((d) => (
              <div key={d.day} className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1.5 text-xs">
                <p className="font-semibold text-cyan-300">
                  Tag {d.day}: {d.title}
                </p>
                <p className="text-slate-300"><strong className="text-slate-100">Morgens:</strong> {d.morning}</p>
                <p className="text-slate-300"><strong className="text-slate-100">Nachmittags:</strong> {d.afternoon}</p>
                <p className="text-slate-300"><strong className="text-slate-100">Abends:</strong> {d.evening}</p>
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-200">Packliste</span>
              <div className="space-y-1">
                {plan.packingList.map((item, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setPacked((p) => ({ ...p, [i]: !p[i] }))}
                    className={`w-full text-left flex items-center gap-2 px-2 py-1 rounded-lg transition cursor-pointer ${
                      packed[i] ? 'text-slate-500 line-through' : 'text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <Check className={`w-3 h-3 shrink-0 ${packed[i] ? 'text-emerald-400' : 'text-slate-600'}`} />
                    <span>{item}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <span className="text-[11px] font-semibold text-amber-300">Geheimtipps</span>
              <ul className="list-disc pl-4 space-y-1 text-slate-200">
                {plan.insiderTips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
              {plan.localNote && <p className="text-[11px] text-slate-400 pt-1 border-t border-white/5">{plan.localNote}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================
// 9. Rechner, Einheiten & Finanz-Toolkit (100% Client-Side Safe)
// ============================================================
export const CalculatorFinanceToolPanel: React.FC = () => {
  const [sub, setSub] = useState<'calc' | 'units' | 'finance'>('calc');
  // Scientific Calculator
  const [expr, setExpr] = useState('(125 * 4) + sqrt(144)');
  const calcRes = useMemo(() => evaluateMathExpression(expr), [expr]);
  // Unit Converter
  const [cat, setCat] = useState<UnitCategory>('length');
  const [unitVal, setUnitVal] = useState('10');
  const [fromUnit, setFromUnit] = useState('km');
  const [toUnit, setToUnit] = useState('mi');
  const converted = useMemo(() => {
    const n = Number(unitVal.replace(',', '.'));
    return convertUnitValue(cat, n, fromUnit, toUnit);
  }, [cat, unitVal, fromUnit, toUnit]);
  // Finance Toolkit
  const [principal, setPrincipal] = useState(5000);
  const [monthly, setMonthly] = useState(250);
  const [rate, setRate] = useState(6.5);
  const [years, setYears] = useState(15);
  const [vatAmount, setVatAmount] = useState(100);
  const [vatRate, setVatRate] = useState<19 | 7>(19);

  const growthData = useMemo(() => {
    const pts: Array<{ year: number; total: number; invested: number }> = [];
    let bal = principal;
    let inv = principal;
    const rMonthly = rate / 100 / 12;
    pts.push({ year: 0, total: bal, invested: inv });
    for (let y = 1; y <= years; y++) {
      for (let m = 0; m < 12; m++) {
        bal = bal * (1 + rMonthly) + monthly;
        inv += monthly;
      }
      pts.push({ year: y, total: Math.round(bal), invested: Math.round(inv) });
    }
    return pts;
  }, [principal, monthly, rate, years]);

  const finalPoint = growthData[growthData.length - 1];
  const maxY = Math.max(1, finalPoint?.total || 1);

  return (
    <div className="space-y-4">
      <div className={PANEL_CLS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Rechner, Einheiten &amp; Finanz-Toolkit</h3>
          </div>
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950 border border-white/10">
            {[
              { id: 'calc', label: 'Rechner' },
              { id: 'units', label: 'Einheiten' },
              { id: 'finance', label: 'Finanzen' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSub(t.id as 'calc' | 'units' | 'finance')}
                className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                  sub === t.id ? 'bg-cyan-500/25 text-cyan-100' : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {sub === 'calc' && (
          <div className="space-y-3">
            <input
              type="text"
              value={expr}
              onChange={(e) => setExpr(e.target.value)}
              placeholder="z.B. sin(30) + 2^8 / 4"
              className={`${INPUT_CLS} font-mono text-sm`}
            />
            <div className="p-4 rounded-xl bg-slate-950 border border-cyan-500/25 flex items-center justify-between">
              <span className="text-xs text-slate-400">Ergebnis</span>
              <span className={`text-xl font-mono font-semibold tabular-nums ${calcRes.ok ? 'text-cyan-200' : 'text-rose-400 text-xs'}`}>
                {calcRes.ok
                  ? calcRes.value.toLocaleString('de-DE', { maximumFractionDigits: 8 })
                  : calcRes.error}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['7', '8', '9', '/', '(', ')', '4', '5', '6', '*', 'sqrt(', '^', '1', '2', '3', '-', 'sin(', 'pi', '0', '.', '%', '+', 'cos(', 'log('].map(
                (tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => setExpr((e) => e + tok)}
                    className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs font-mono text-slate-200 cursor-pointer"
                  >
                    {tok}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setExpr('')}
                className="px-3 py-2 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 border border-rose-500/30 text-xs font-semibold text-rose-200 cursor-pointer"
              >
                AC
              </button>
            </div>
          </div>
        )}

        {sub === 'units' && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(UNIT_CATEGORIES) as UnitCategory[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setCat(k);
                    const units = UNIT_CATEGORIES[k].units;
                    setFromUnit(units[0].id);
                    setToUnit(units[1]?.id || units[0].id);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs border cursor-pointer ${
                    cat === k
                      ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                      : 'bg-slate-950 border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {UNIT_CATEGORIES[k].label}
                </button>
              ))}
            </div>
            <div className="grid sm:grid-cols-[1fr_auto_1fr] gap-2 items-center">
              <div className="flex gap-2">
                <input
                  type="number"
                  value={unitVal}
                  onChange={(e) => setUnitVal(e.target.value)}
                  className={`${INPUT_CLS} font-mono`}
                />
                <select
                  value={fromUnit}
                  onChange={(e) => setFromUnit(e.target.value)}
                  className="px-2 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100"
                >
                  {UNIT_CATEGORIES[cat].units.map((u) => (
                    <option key={u.id} value={u.id}>{u.label}</option>
                  ))}
                </select>
              </div>
              <span className="text-center text-slate-400 font-mono">=</span>
              <div className="flex gap-2 items-center">
                <div className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/30 font-mono text-xs text-cyan-200 tabular-nums">
                  {converted.toLocaleString('de-DE', { maximumFractionDigits: 6 })}
                </div>
                <select
                  value={toUnit}
                  onChange={(e) => setToUnit(e.target.value)}
                  className="px-2 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-slate-100"
                >
                  {UNIT_CATEGORIES[cat].units.map((u) => (
                    <option key={u.id} value={u.id}>{u.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {sub === 'finance' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Startkapital (€)</span>
                <input type="number" min={0} value={principal} onChange={(e) => setPrincipal(Number(e.target.value) || 0)} className={`${INPUT_CLS} font-mono`} />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Monatl. Sparrate (€)</span>
                <input type="number" min={0} value={monthly} onChange={(e) => setMonthly(Number(e.target.value) || 0)} className={`${INPUT_CLS} font-mono`} />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Rendite p.a. (%)</span>
                <input type="number" step={0.1} min={0} max={40} value={rate} onChange={(e) => setRate(Number(e.target.value) || 0)} className={`${INPUT_CLS} font-mono`} />
              </label>
              <label className="space-y-1">
                <span className="text-[11px] text-slate-400">Laufzeit (Jahre)</span>
                <input type="number" min={1} max={50} value={years} onChange={(e) => setYears(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} className={`${INPUT_CLS} font-mono`} />
              </label>
            </div>

            <div className="grid sm:grid-cols-3 gap-2 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/30">
                <p className="text-[11px] text-slate-400">Endkapital</p>
                <p className="text-base font-mono font-semibold text-cyan-200 tabular-nums">
                  {(finalPoint?.total || 0).toLocaleString('de-DE')} €
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-white/10">
                <p className="text-[11px] text-slate-400">Eingezahlt</p>
                <p className="text-base font-mono font-semibold text-slate-100 tabular-nums">
                  {(finalPoint?.invested || 0).toLocaleString('de-DE')} €
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
                <p className="text-[11px] text-slate-400">Zinsgewinn</p>
                <p className="text-base font-mono font-semibold text-emerald-300 tabular-nums">
                  {((finalPoint?.total || 0) - (finalPoint?.invested || 0)).toLocaleString('de-DE')} €
                </p>
              </div>
            </div>

            <svg viewBox="0 0 400 120" className="w-full h-32 rounded-xl bg-slate-950 border border-white/10 p-2">
              <polyline
                fill="none"
                stroke="#64748b"
                strokeWidth="2"
                strokeDasharray="4 3"
                points={growthData
                  .map((p, i) => `${(i / Math.max(1, growthData.length - 1)) * 390 + 5},${112 - (p.invested / maxY) * 100}`)
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2.5"
                points={growthData
                  .map((p, i) => `${(i / Math.max(1, growthData.length - 1)) * 390 + 5},${112 - (p.total / maxY) * 100}`)
                  .join(' ')}
              />
            </svg>

            <div className="p-3 rounded-xl bg-slate-950 border border-white/10 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold text-slate-200">MwSt-Schnellrechner:</span>
              <input
                type="number"
                value={vatAmount}
                onChange={(e) => setVatAmount(Number(e.target.value) || 0)}
                className="w-24 px-2 py-1 rounded-lg bg-slate-900 border border-white/10 font-mono text-slate-100"
              />
              <select value={vatRate} onChange={(e) => setVatRate(Number(e.target.value) as 19 | 7)} className="px-2 py-1 rounded-lg bg-slate-900 border border-white/10 text-slate-100">
                <option value={19}>19%</option>
                <option value={7}>7%</option>
              </select>
              <span className="font-mono text-cyan-200 tabular-nums">
                Netto → Brutto: {(vatAmount * (1 + vatRate / 100)).toFixed(2)} €
              </span>
              <span className="font-mono text-emerald-300 tabular-nums">
                Brutto → Netto: {(vatAmount / (1 + vatRate / 100)).toFixed(2)} €
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================
// 10. Fokus-Pomodoro, Passwort-Tresor & Habit-Streak-Tracker
// ============================================================
const HABIT_COLORS = ['#38bdf8', '#34d399', '#fbbf24', '#a78bfa', '#fb7185'];

export const FocusVaultHabitsToolPanel: React.FC = () => {
  // Pomodoro Timer
  const [presetWork, setPresetWork] = useState(25);
  const [phase, setPhase] = useState<'work' | 'break'>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [roundsDone, setRoundsDone] = useState(0);
  const [todayMinutes, setTodayMinutes] = useState(() => loadTodayPomodoroMinutes());

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (phase === 'work') {
            playJarvisWakeChime();
            setRoundsDone((r) => r + 1);
            setTodayMinutes(addTodayPomodoroMinutes(presetWork));
            setPhase('break');
            return (presetWork >= 50 ? 10 : 5) * 60;
          }
          playJarvisActionComplete();
          setPhase('work');
          return presetWork * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, phase, presetWork]);

  // CSPRNG Password Generator
  const [pwOpts, setPwOpts] = useState({ length: 20, upper: true, lower: true, digits: true, symbols: true });
  const [pwResult, setPwResult] = useState(() =>
    generateSecurePassword({ length: 20, upper: true, lower: true, digits: true, symbols: true })
  );
  const [pwCopied, setPwCopied] = useState(false);

  const regenPw = (nextOpts = pwOpts) => {
    setPwResult(generateSecurePassword(nextOpts));
    setPwCopied(false);
  };

  // Daily Habit Streak Tracker
  const [habits, setHabits] = useState<DailyHabit[]>(() => loadHabits());
  const [newHabitName, setNewHabitName] = useState('');
  const recentDates = useMemo(() => getRecentIsoDates(7), []);
  const todayIso = getTodayIsoDate();

  const toggleHabitToday = (id: string) => {
    const next = habits.map((h) => {
      if (h.id !== id) return h;
      const exists = h.completedDates.includes(todayIso);
      const completedDates = exists
        ? h.completedDates.filter((d) => d !== todayIso)
        : [...h.completedDates, todayIso];
      return { ...h, completedDates };
    });
    setHabits(next);
    saveHabits(next);
  };

  const addHabit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newHabitName.trim();
    if (!name) return;
    const next: DailyHabit[] = [
      ...habits,
      {
        id: `hb-${Date.now()}`,
        name: name.slice(0, 60),
        color: HABIT_COLORS[habits.length % HABIT_COLORS.length],
        completedDates: [],
      },
    ];
    setHabits(next);
    saveHabits(next);
    setNewHabitName('');
  };

  const totalPhaseSec = phase === 'work' ? presetWork * 60 : (presetWork >= 50 ? 10 : 5) * 60;
  const pctDone = Math.max(0, Math.min(100, ((totalPhaseSec - secondsLeft) / Math.max(1, totalPhaseSec)) * 100));

  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {/* Pomodoro Focus Timer */}
      <div className={PANEL_CLS}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Pomodoro-Fokus-Timer</h3>
          </div>
          <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
            Heute: {todayMinutes} Min. · Runde {roundsDone}
          </span>
        </div>

        <div className="flex gap-1.5">
          {[15, 25, 50, 90].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setRunning(false);
                setPresetWork(m);
                setPhase('work');
                setSecondsLeft(m * 60);
              }}
              className={`flex-1 py-1.5 rounded-lg text-xs border font-mono cursor-pointer ${
                presetWork === m
                  ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-100'
                  : 'bg-slate-950 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {m}/{m >= 50 ? 10 : 5}
            </button>
          ))}
        </div>

        <div className="py-5 rounded-2xl bg-slate-950 border border-white/10 text-center space-y-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            {phase === 'work' ? 'Fokus-Phase' : 'Kurze Pause'}
          </span>
          <p className="text-5xl font-mono font-bold text-white tabular-nums tracking-tight">
            {formatClock(secondsLeft)}
          </p>
          <div className="mx-6 h-1.5 rounded-full bg-slate-900 overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${phase === 'work' ? 'bg-cyan-400' : 'bg-emerald-400'}`}
              style={{ width: `${pctDone}%` }}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={() => setRunning((r) => !r)} className={`${BTN_PRIMARY} flex-1`}>
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{running ? 'Pause' : 'Starten'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRunning(false);
              setPhase('work');
              setSecondsLeft(presetWork * 60);
            }}
            className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
            aria-label="Zurücksetzen"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Cryptographic Password Generator */}
      <div className={PANEL_CLS}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-white">Passwort-Tresor-Generator</h3>
          </div>
          <span className="text-[11px] font-mono text-emerald-300 tabular-nums">
            {pwResult.strengthLabel} ({pwResult.entropyBits} Bit)
          </span>
        </div>

        <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/25 flex items-center justify-between gap-2">
          <code className="text-xs font-mono text-white break-all">{pwResult.password}</code>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => regenPw()}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
              aria-label="Neu generieren"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pwResult.password).catch(() => {});
                setPwCopied(true);
                window.setTimeout(() => setPwCopied(false), 1600);
              }}
              className="p-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 cursor-pointer"
              aria-label="Passwort kopieren"
            >
              {pwCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <label className="flex items-center gap-3 text-xs text-slate-300">
          <span>Länge</span>
          <input
            type="range"
            min={8}
            max={48}
            value={pwOpts.length}
            onChange={(e) => {
              const next = { ...pwOpts, length: Number(e.target.value) };
              setPwOpts(next);
              regenPw(next);
            }}
            className="flex-1 accent-cyan-400 cursor-pointer"
          />
          <span className="font-mono w-7 text-right tabular-nums">{pwOpts.length}</span>
        </label>

        <div className="grid grid-cols-2 gap-2 text-xs">
          {(
            [
              { key: 'upper', label: 'Großbuchstaben (A-Z)' },
              { key: 'lower', label: 'Kleinbuchstaben (a-z)' },
              { key: 'digits', label: 'Zahlen (2-9)' },
              { key: 'symbols', label: 'Symbole (!@#$...)' },
            ] as const
          ).map((item) => (
            <label
              key={item.key}
              className="flex items-center gap-2 p-2 rounded-xl bg-slate-950 border border-white/10 cursor-pointer"
            >
              <input
                type="checkbox"
                checked={pwOpts[item.key]}
                onChange={(e) => {
                  const next = { ...pwOpts, [item.key]: e.target.checked };
                  setPwOpts(next);
                  regenPw(next);
                }}
                className="accent-cyan-400"
              />
              <span className="text-slate-200">{item.label}</span>
            </label>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Erzeugt lokal über kryptografische Zufallszahlen (Web Crypto API).</p>
      </div>

      {/* Daily Habit Streak Tracker (full width) */}
      <div className={`${PANEL_CLS} lg:col-span-2`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-semibold text-white">Gewohnheits-Tracker &amp; 7-Tage-Heatmap</h3>
          </div>
          <form onSubmit={addHabit} className="flex items-center gap-1.5">
            <input
              type="text"
              value={newHabitName}
              onChange={(e) => setNewHabitName(e.target.value)}
              placeholder="Neue Gewohnheit..."
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-slate-100 focus:border-cyan-400/70 focus:outline-none w-44"
            />
            <button type="submit" className="px-2.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </form>
        </div>

        <div className="space-y-2">
          {habits.map((h) => {
            const doneToday = h.completedDates.includes(todayIso);
            const streak = computeHabitStreak(h.completedDates);
            return (
              <div
                key={h.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-950 border border-white/10"
              >
                <button
                  type="button"
                  onClick={() => toggleHabitToday(h.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition ${
                      doneToday ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200' : 'border-white/20 bg-slate-900'
                    }`}
                  >
                    {doneToday && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span className={`text-xs font-medium truncate ${doneToday ? 'text-white' : 'text-slate-200'}`}>
                    {h.name}
                  </span>
                </button>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="flex items-center gap-1" title="Letzte 7 Tage">
                    {recentDates.map((iso) => {
                      const active = h.completedDates.includes(iso);
                      return (
                        <span
                          key={iso}
                          title={iso}
                          className="w-3 h-3 rounded-sm border border-white/5"
                          style={{ backgroundColor: active ? h.color : '#0f172a' }}
                        />
                      );
                    })}
                  </div>
                  <span className="text-[11px] font-mono text-amber-300 tabular-nums w-16 text-right">
                    {streak}d Streak
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = habits.filter((x) => x.id !== h.id);
                      setHabits(next);
                      saveHabits(next);
                    }}
                    className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    aria-label="Gewohnheit löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
