// Shared types, API client helpers, safe client-side engines & local persistence
// for J.A.R.V.I.S.'s 10 new capabilities.

export type JarvisToolId =
  | 'translator'
  | 'code'
  | 'quiz'
  | 'decision'
  | 'recipe'
  | 'workout'
  | 'travel'
  | 'notes'
  | 'calculator'
  | 'focus';

export interface ToolMeta {
  id: JarvisToolId;
  shortLabel: string;
  label: string;
  subtitle: string;
  badge: string;
  voiceExample: string;
}

export const JARVIS_TOOLS_CATALOG: ToolMeta[] = [
  {
    id: 'translator',
    shortLabel: 'Übersetzer',
    label: 'Live-Übersetzer & Tonfall',
    subtitle: '10 Sprachen, Tonfall-Anpassung, Aussprache & Vorlesen',
    badge: 'KI',
    voiceExample: '„Öffne den Übersetzer“',
  },
  {
    id: 'code',
    shortLabel: 'Code-Doktor',
    label: 'Code-Doktor & Generator',
    subtitle: 'Debuggen, erklären, refactoren & Tests erstellen',
    badge: 'KI',
    voiceExample: '„Öffne den Code-Doktor“',
  },
  {
    id: 'quiz',
    shortLabel: 'Quiz & Karten',
    label: 'Quiz- & Lernkarten-Trainer',
    subtitle: 'Multiple-Choice, Flashcards & gespeicherte Decks',
    badge: 'KI',
    voiceExample: '„Erstell ein Quiz“',
  },
  {
    id: 'decision',
    shortLabel: 'Entscheidung',
    label: 'Pro-Contra-Entscheidungsberater',
    subtitle: 'Gewichtete Matrix, Risiken, Blind Spots & Empfehlung',
    badge: 'KI',
    voiceExample: '„Hilf mir bei einer Entscheidung“',
  },
  {
    id: 'recipe',
    shortLabel: 'Rezepte',
    label: 'Rezepte- & Einkaufs-Planer',
    subtitle: 'Aus Zutaten oder Ziel, skalierbar + Einkaufsliste',
    badge: 'KI',
    voiceExample: '„Gib mir ein Rezept“',
  },
  {
    id: 'workout',
    shortLabel: 'Workout',
    label: 'Trainings- & Fitness-Coach',
    subtitle: 'Trainingspläne, Satz-Checkliste & Pausen-Timer',
    badge: 'KI',
    voiceExample: '„Starte ein Workout“',
  },
  {
    id: 'travel',
    shortLabel: 'Reise',
    label: 'Reise- & Budget-Planer',
    subtitle: 'Tagesplan, Budget-Aufschlüsselung & Packliste',
    badge: 'KI',
    voiceExample: '„Plane eine Reise“',
  },
  {
    id: 'notes',
    shortLabel: 'Notizen',
    label: 'Notizen- & Meeting-Zusammenfasser',
    subtitle: 'TL;DR, Action-Items → Aufgaben, Follow-up-Mail & Archiv',
    badge: 'KI',
    voiceExample: '„Fasse meine Notiz zusammen“',
  },
  {
    id: 'calculator',
    shortLabel: 'Rechner',
    label: 'Rechner, Einheiten & Finanzen',
    subtitle: 'Wissenschaftlich, Umrechner, Zinseszins, Kredit & MwSt',
    badge: 'LIVE',
    voiceExample: '„Öffne den Rechner“',
  },
  {
    id: 'focus',
    shortLabel: 'Fokus & Tresor',
    label: 'Pomodoro, Passwörter & Habits',
    subtitle: 'Fokus-Timer mit Gong, CSPRNG-Passwörter & Streak-Tracker',
    badge: 'LIVE',
    voiceExample: '„Starte einen Pomodoro“',
  },
];

// --- Result Interfaces ---

export interface TranslationResult {
  detectedLanguage: string;
  translatedText: string;
  pronunciationTip: string;
  alternative: string;
  notes: string;
}

export interface TranslationHistoryItem extends TranslationResult {
  id: string;
  sourceText: string;
  targetLanguage: string;
  tone: string;
  createdAt: string;
}

export interface CodeAssistResult {
  language: string;
  summary: string;
  code: string;
  issues: string[];
  improvements: string[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface FlashcardItem {
  front: string;
  back: string;
}

export interface QuizResult {
  id: string;
  topic: string;
  difficulty: string;
  questions: QuizQuestion[];
  flashcards: FlashcardItem[];
  createdAt: string;
}

export interface WeightedFactor {
  text: string;
  weight: number; // 1-10
}

export interface DecisionResult {
  question: string;
  recommendation: string;
  confidence: number;
  riskScore: number;
  pros: WeightedFactor[];
  cons: WeightedFactor[];
  blindSpots: string[];
  bestCase: string;
  worstCase: string;
  nextStep: string;
}

export interface RecipeIngredient {
  name: string;
  amount: number;
  unit: string;
}

export interface RecipeResult {
  title: string;
  summary: string;
  prepMinutes: number;
  baseServings: number;
  caloriesPerServing: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  tip: string;
}

export interface WorkoutExercise {
  name: string;
  sets: number;
  reps: string;
  restSeconds: number;
  cue: string;
}

export interface WorkoutResult {
  title: string;
  durationMinutes: number;
  estimatedCalories: number;
  warmup: string[];
  exercises: WorkoutExercise[];
  cooldown: string[];
}

export interface TravelDay {
  day: number;
  title: string;
  morning: string;
  afternoon: string;
  evening: string;
}

export interface TravelResult {
  destination: string;
  days: number;
  style: string;
  bestTime: string;
  estimatedBudgetEur: {
    transport: number;
    lodging: number;
    food: number;
    activities: number;
    total: number;
  };
  itinerary: TravelDay[];
  packingList: string[];
  insiderTips: string[];
  localNote: string;
}

export interface NoteActionItem {
  text: string;
  priority: 'Hoch' | 'Mittel' | 'Normal';
}

export interface NoteSummaryResult {
  id: string;
  title: string;
  tldr: string;
  keyPoints: string[];
  decisions: string[];
  actionItems: NoteActionItem[];
  followUpEmail: string;
  rawPreview: string;
  createdAt: string;
}

export interface DailyHabit {
  id: string;
  name: string;
  color: string;
  completedDates: string[]; // YYYY-MM-DD
}

// --- API Caller ---

async function callToolsApi<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/gemini/tools', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string' ? data.error : 'Anfrage konnte nicht verarbeitet werden.'
    );
  }
  return data as T;
}

export async function runTranslateTool(params: {
  text: string;
  targetLanguage: string;
  tone: string;
}): Promise<TranslationResult> {
  return callToolsApi<TranslationResult>({ action: 'translate', ...params });
}

export async function runCodeAssistTool(params: {
  mode: 'explain' | 'debug' | 'generate' | 'optimize' | 'tests';
  language: string;
  prompt: string;
  code: string;
}): Promise<CodeAssistResult> {
  return callToolsApi<CodeAssistResult>({ action: 'code_assist', ...params });
}

export async function runQuizTool(params: {
  topic: string;
  difficulty: 'Leicht' | 'Mittel' | 'Profi';
  questionCount: number;
}): Promise<Omit<QuizResult, 'id' | 'createdAt'>> {
  return callToolsApi<Omit<QuizResult, 'id' | 'createdAt'>>({ action: 'generate_quiz', ...params });
}

export async function runDecisionTool(params: {
  question: string;
  context: string;
  options: string;
}): Promise<DecisionResult> {
  return callToolsApi<DecisionResult>({ action: 'decision_matrix', ...params });
}

export async function runRecipeTool(params: {
  query: string;
  diet: string;
  servings: number;
}): Promise<RecipeResult> {
  return callToolsApi<RecipeResult>({ action: 'recipe', ...params });
}

export async function runWorkoutTool(params: {
  goal: string;
  equipment: string;
  durationMinutes: number;
  level: string;
}): Promise<WorkoutResult> {
  return callToolsApi<WorkoutResult>({ action: 'workout_plan', ...params });
}

export async function runTravelTool(params: {
  destination: string;
  days: number;
  style: string;
  notes: string;
}): Promise<TravelResult> {
  return callToolsApi<TravelResult>({ action: 'travel_plan', ...params });
}

export async function runSummarizeNotesTool(params: {
  title: string;
  text: string;
}): Promise<Omit<NoteSummaryResult, 'id' | 'rawPreview' | 'createdAt'>> {
  return callToolsApi<Omit<NoteSummaryResult, 'id' | 'rawPreview' | 'createdAt'>>({
    action: 'summarize_notes',
    ...params,
  });
}

// --- Local Storage Helpers ---

const STORAGE_KEYS = {
  TRANSLATIONS: 'jarvis_tools_translations_v1',
  QUIZZES: 'jarvis_tools_quizzes_v1',
  NOTES: 'jarvis_tools_notes_v1',
  HABITS: 'jarvis_tools_habits_v1',
  POMODORO_MINUTES: 'jarvis_tools_pomodoro_v1',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota fallback ignored
  }
}

export function loadTranslationHistory(): TranslationHistoryItem[] {
  return readJson<TranslationHistoryItem[]>(STORAGE_KEYS.TRANSLATIONS, []);
}
export function saveTranslationHistory(items: TranslationHistoryItem[]): void {
  writeJson(STORAGE_KEYS.TRANSLATIONS, items.slice(0, 20));
}

export function loadSavedQuizzes(): QuizResult[] {
  return readJson<QuizResult[]>(STORAGE_KEYS.QUIZZES, []);
}
export function saveSavedQuizzes(items: QuizResult[]): void {
  writeJson(STORAGE_KEYS.QUIZZES, items.slice(0, 15));
}

export function loadSavedNotes(): NoteSummaryResult[] {
  return readJson<NoteSummaryResult[]>(STORAGE_KEYS.NOTES, []);
}
export function saveSavedNotes(items: NoteSummaryResult[]): void {
  writeJson(STORAGE_KEYS.NOTES, items.slice(0, 25));
}

export function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getRecentIsoDates(count = 7): string[] {
  const out: string[] = [];
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(base.getTime() - i * 86400000);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    out.push(`${y}-${m}-${day}`);
  }
  return out;
}

export function computeHabitStreak(completedDates: string[]): number {
  const set = new Set(completedDates);
  const base = new Date();
  base.setHours(0, 0, 0, 0);
  let streak = 0;
  let offset = set.has(getTodayIsoDate()) ? 0 : 1;
  while (offset < 366) {
    const d = new Date(base.getTime() - offset * 86400000);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!set.has(iso)) break;
    streak += 1;
    offset += 1;
  }
  return streak;
}

const DEFAULT_HABITS: DailyHabit[] = [
  { id: 'h-water', name: '2L Wasser trinken', color: '#38bdf8', completedDates: [] },
  { id: 'h-move', name: '30 Min. Bewegung / Sport', color: '#34d399', completedDates: [] },
  { id: 'h-read', name: '20 Min. Lernen oder Lesen', color: '#fbbf24', completedDates: [] },
];

export function loadHabits(): DailyHabit[] {
  return readJson<DailyHabit[]>(STORAGE_KEYS.HABITS, DEFAULT_HABITS);
}
export function saveHabits(items: DailyHabit[]): void {
  writeJson(STORAGE_KEYS.HABITS, items.slice(0, 20));
}

export function loadTodayPomodoroMinutes(): number {
  const data = readJson<{ date: string; minutes: number }>(STORAGE_KEYS.POMODORO_MINUTES, {
    date: getTodayIsoDate(),
    minutes: 0,
  });
  return data.date === getTodayIsoDate() ? Math.max(0, Number(data.minutes) || 0) : 0;
}

export function addTodayPomodoroMinutes(addMinutes: number): number {
  const next = loadTodayPomodoroMinutes() + Math.max(0, Math.round(addMinutes));
  writeJson(STORAGE_KEYS.POMODORO_MINUTES, { date: getTodayIsoDate(), minutes: next });
  return next;
}

// --- Safe Mathematical Expression Parser (ZERO eval / Function!) ---

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const MATH_FUNCTIONS: Record<string, (x: number) => number> = {
  sin: (x) => Math.sin((x * Math.PI) / 180),
  cos: (x) => Math.cos((x * Math.PI) / 180),
  tan: (x) => Math.tan((x * Math.PI) / 180),
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  log: (x) => Math.log10(x),
  ln: (x) => Math.log(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
};

export function evaluateMathExpression(rawInput: string): { ok: true; value: number } | { ok: false; error: string } {
  const src = rawInput
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!src) return { ok: false, error: 'Bitte Ausdruck eingeben.' };
  if (src.length > 160) return { ok: false, error: 'Ausdruck zu lang.' };

  let pos = 0;

  const peek = () => src[pos] || '';

  const parseExpression = (): number => {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = src[pos++];
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = src[pos++];
      const right = parsePower();
      if (op === '*') val *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division durch 0');
        val /= right;
      } else {
        if (right === 0) throw new Error('Modulo durch 0');
        val %= right;
      }
    }
    return val;
  };

  const parsePower = (): number => {
    const base = parseUnary();
    if (peek() === '^') {
      pos++;
      const exp = parsePower();
      return Math.pow(base, exp);
    }
    return base;
  };

  const parseUnary = (): number => {
    if (peek() === '+') {
      pos++;
      return parseUnary();
    }
    if (peek() === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): number => {
    if (peek() === '(') {
      pos++;
      const val = parseExpression();
      if (peek() !== ')') throw new Error('Schließende Klammer fehlt');
      pos++;
      return val;
    }

    if (/[0-9.]/.test(peek())) {
      const start = pos;
      let dots = 0;
      while (pos < src.length && /[0-9.]/.test(src[pos])) {
        if (src[pos] === '.') dots++;
        if (dots > 1) throw new Error('Ungültige Zahl');
        pos++;
      }
      const num = Number(src.slice(start, pos));
      if (!Number.isFinite(num)) throw new Error('Ungültige Zahl');
      return num;
    }

    if (/[a-zA-Z]/.test(peek())) {
      const start = pos;
      while (pos < src.length && /[a-zA-Z]/.test(src[pos])) pos++;
      const name = src.slice(start, pos).toLowerCase();
      if (name in MATH_CONSTANTS) {
        return MATH_CONSTANTS[name];
      }
      if (name in MATH_FUNCTIONS) {
        if (peek() !== '(') throw new Error(`Klammer nach ${name} erwartet`);
        pos++;
        const arg = parseExpression();
        if (peek() !== ')') throw new Error(`Schließende Klammer nach ${name}(...) fehlt`);
        pos++;
        return MATH_FUNCTIONS[name](arg);
      }
      throw new Error(`Unbekannte Funktion: ${name}`);
    }

    throw new Error('Ungültiges Zeichen');
  };

  try {
    const value = parseExpression();
    if (pos !== src.length) throw new Error('Syntaxfehler');
    if (!Number.isFinite(value)) throw new Error('Ergebnis nicht endlich');
    return { ok: true, value };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : 'Syntaxfehler' };
  }
}

// --- Unit Converter ---

export type UnitCategory =
  | 'length'
  | 'weight'
  | 'temp'
  | 'speed'
  | 'data'
  | 'energy'
  | 'area'
  | 'time';

export const UNIT_CATEGORIES: Record<
  UnitCategory,
  { label: string; units: Array<{ id: string; label: string; toBase: number }> }
> = {
  length: {
    label: 'Länge',
    units: [
      { id: 'mm', label: 'mm', toBase: 0.001 },
      { id: 'cm', label: 'cm', toBase: 0.01 },
      { id: 'm', label: 'Meter', toBase: 1 },
      { id: 'km', label: 'Kilometer', toBase: 1000 },
      { id: 'in', label: 'Zoll (in)', toBase: 0.0254 },
      { id: 'ft', label: 'Fuß (ft)', toBase: 0.3048 },
      { id: 'mi', label: 'Meile (mi)', toBase: 1609.344 },
    ],
  },
  weight: {
    label: 'Gewicht',
    units: [
      { id: 'g', label: 'Gramm', toBase: 0.001 },
      { id: 'kg', label: 'Kilogramm', toBase: 1 },
      { id: 't', label: 'Tonne', toBase: 1000 },
      { id: 'oz', label: 'Unze (oz)', toBase: 0.0283495 },
      { id: 'lb', label: 'Pfund (lb)', toBase: 0.45359237 },
    ],
  },
  temp: {
    label: 'Temperatur',
    units: [
      { id: 'c', label: '°C (Celsius)', toBase: 1 },
      { id: 'f', label: '°F (Fahrenheit)', toBase: 1 },
      { id: 'k', label: 'K (Kelvin)', toBase: 1 },
    ],
  },
  speed: {
    label: 'Tempo',
    units: [
      { id: 'ms', label: 'm/s', toBase: 1 },
      { id: 'kmh', label: 'km/h', toBase: 1 / 3.6 },
      { id: 'mph', label: 'mph', toBase: 0.44704 },
      { id: 'kn', label: 'Knoten', toBase: 0.514444 },
    ],
  },
  data: {
    label: 'Daten',
    units: [
      { id: 'b', label: 'Byte', toBase: 1 },
      { id: 'kb', label: 'KB', toBase: 1024 },
      { id: 'mb', label: 'MB', toBase: 1024 ** 2 },
      { id: 'gb', label: 'GB', toBase: 1024 ** 3 },
      { id: 'tb', label: 'TB', toBase: 1024 ** 4 },
    ],
  },
  energy: {
    label: 'Energie',
    units: [
      { id: 'j', label: 'Joule', toBase: 1 },
      { id: 'kj', label: 'kJ', toBase: 1000 },
      { id: 'kcal', label: 'kcal', toBase: 4184 },
      { id: 'kwh', label: 'kWh', toBase: 3_600_000 },
    ],
  },
  area: {
    label: 'Fläche',
    units: [
      { id: 'm2', label: 'm²', toBase: 1 },
      { id: 'ha', label: 'Hektar', toBase: 10000 },
      { id: 'km2', label: 'km²', toBase: 1_000_000 },
      { id: 'sqft', label: 'ft²', toBase: 0.092903 },
    ],
  },
  time: {
    label: 'Zeit',
    units: [
      { id: 's', label: 'Sek.', toBase: 1 },
      { id: 'min', label: 'Min.', toBase: 60 },
      { id: 'h', label: 'Std.', toBase: 3600 },
      { id: 'd', label: 'Tage', toBase: 86400 },
      { id: 'w', label: 'Wochen', toBase: 604800 },
    ],
  },
};

export function convertUnitValue(
  category: UnitCategory,
  value: number,
  fromId: string,
  toId: string
): number {
  if (!Number.isFinite(value)) return 0;
  if (category === 'temp') {
    let c = value;
    if (fromId === 'f') c = ((value - 32) * 5) / 9;
    else if (fromId === 'k') c = value - 273.15;
    if (toId === 'f') return (c * 9) / 5 + 32;
    if (toId === 'k') return c + 273.15;
    return c;
  }
  const cat = UNIT_CATEGORIES[category];
  const from = cat.units.find((u) => u.id === fromId) || cat.units[0];
  const to = cat.units.find((u) => u.id === toId) || cat.units[0];
  return (value * from.toBase) / to.toBase;
}

// --- Cryptographically Secure Password Generator ---

export function generateSecurePassword(opts: {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
}): { password: string; entropyBits: number; strengthLabel: string } {
  const pools: string[] = [];
  if (opts.upper) pools.push('ABCDEFGHJKLMNPQRSTUVWXYZ');
  if (opts.lower) pools.push('abcdefghijkmnopqrstuvwxyz');
  if (opts.digits) pools.push('23456789');
  if (opts.symbols) pools.push('!@#$%&*_-+=.?');
  if (pools.length === 0) pools.push('abcdefghijkmnopqrstuvwxyz23456789');

  const fullAlphabet = pools.join('');
  const len = Math.max(8, Math.min(64, Math.round(opts.length)));
  const randomBuf = new Uint32Array(len);
  crypto.getRandomValues(randomBuf);

  const chars: string[] = [];
  for (let i = 0; i < len; i++) {
    chars.push(fullAlphabet[randomBuf[i] % fullAlphabet.length]);
  }
  // Ensure at least one character from each enabled class
  const idxBuf = new Uint32Array(pools.length);
  crypto.getRandomValues(idxBuf);
  const usedPositions = new Set<number>();
  for (let p = 0; p < pools.length && p < len; p++) {
    let pos = idxBuf[p] % len;
    while (usedPositions.has(pos)) pos = (pos + 1) % len;
    usedPositions.add(pos);
    const pool = pools[p];
    const cBuf = new Uint32Array(1);
    crypto.getRandomValues(cBuf);
    chars[pos] = pool[cBuf[0] % pool.length];
  }

  const entropyBits = Math.round(len * Math.log2(fullAlphabet.length));
  const strengthLabel =
    entropyBits >= 100
      ? 'Sehr stark'
      : entropyBits >= 72
        ? 'Stark'
        : entropyBits >= 52
          ? 'Solide'
          : 'Mittel';

  return { password: chars.join(''), entropyBits, strengthLabel };
}

// --- Natural German Voice/Chat Direct Intent Detection for the 10 New Tools ---

export function detectJarvisToolIntent(text: string): JarvisToolId | null {
  const s = text.toLowerCase().trim();
  const hasLaunchVerb =
    /(?:^|[\s,.;:!?])(?:öffne|oeffne|starte|zeig(?:e)?|mach\s+auf|brauch(?:e)?|nutz(?:e)?|erstell(?:e)?|plane|hilf|gib\s+mir|fasse)(?=$|[\s,.;:!?])/.test(
      s
    ) || /(?:^|[\s,.;:!?])(?:tool|kommando)(?=$|[\s,.;:!?])/.test(s);

  if (hasLaunchVerb && s.length <= 120) {
    if (/(übersetz|uebersetz|translat|tonfall)/.test(s)) return 'translator';
    if (/(code[-\s]?doktor|debug|code\s+prüf|code\s+pruef|code\s+erkl)/.test(s)) return 'code';
    if (/(quiz|lernkart|flashcard|abfrage)/.test(s)) return 'quiz';
    if (/(entscheid|pro[\s-]+contra|abwäg|abwaeg)/.test(s)) return 'decision';
    if (/(rezept|einkaufsliste|kühlschrank|kuehlschrank)/.test(s)) return 'recipe';
    if (/(workout|training|fitness|übung|uebung)/.test(s)) return 'workout';
    if (/(reiseplan|reise|urlaub|packliste|budgetplan)/.test(s)) return 'travel';
    if (/(notiz|meeting|zusammenfass)/.test(s)) return 'notes';
    if (/(rechner|umrechner|einheiten|zinseszins|kreditrechner|mwst)/.test(s)) return 'calculator';
    if (/(pomodoro|fokus[-\s]?timer|passwort[-\s]?generator|habit|gewohnheits)/.test(s)) return 'focus';
  }
  if (/^\s*(?:übersetzer|uebersetzer|code[-\s]?doktor|quiz|taschenrechner|rechner|pomodoro|passwortgenerator|reiseplaner|workout|rezepte)\s*[!.]?\s*$/i.test(s)) {
    if (/übersetz|uebersetz/.test(s)) return 'translator';
    if (/code/.test(s)) return 'code';
    if (/quiz/.test(s)) return 'quiz';
    if (/rechner/.test(s)) return 'calculator';
    if (/pomodoro|passwort/.test(s)) return 'focus';
    if (/reise/.test(s)) return 'travel';
    if (/workout/.test(s)) return 'workout';
    if (/rezept/.test(s)) return 'recipe';
  }
  return null;
}
