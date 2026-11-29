import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { ensureUserProfile, sanitizeDocId, truncateUtf8Bytes } from './chatHistory';

export interface UserMemory {
  id: string;
  text: string;
  category: 'Arbeitszeiten' | 'Kommunikation' | 'Gewohnheit' | 'Kontakt' | 'Persönlich';
  learnedAt: string;
  source: 'Sprachbefehl' | 'E-Mail-Analyse' | 'Kalender-Muster' | 'Manuell' | 'Gespräch';
  confidence: number;
}

export type ResponseLengthMode = 'kurz' | 'ausgewogen' | 'ausfuehrlich';
export type FormalityMode = 'du' | 'sie';

export interface PersonalityConfig {
  humor: number;
  sarcasm: number;
  responseLength: ResponseLengthMode;
  formality: FormalityMode;
}

export interface HabitInsight {
  id: string;
  title: string;
  description: string;
  category: string;
  confidence: number;
  appliedBehavior: string;
  updatedAt: string;
}

export interface AutonomousActionLog {
  id: string;
  timestamp: string;
  type: 'email_triaged' | 'email_sent' | 'calendar_created' | 'task_created' | 'memory_learned' | 'conflict_detected' | 'music_played';
  description: string;
  status: 'completed' | 'pending_confirmation' | 'rejected';
}

const STORAGE_KEYS = {
  MEMORIES: 'jarvis_user_memories_v1',
  HABITS: 'jarvis_user_habits_v1',
  LOGS: 'jarvis_action_logs_v1',
  PERSONALITY: 'jarvis_personality_config_v1',
};

const VALID_CATEGORIES = new Set<UserMemory['category']>([
  'Arbeitszeiten',
  'Kommunikation',
  'Gewohnheit',
  'Kontakt',
  'Persönlich',
]);

const VALID_SOURCES = new Set<UserMemory['source']>([
  'Sprachbefehl',
  'E-Mail-Analyse',
  'Kalender-Muster',
  'Manuell',
  'Gespräch',
]);

export const DEFAULT_PERSONALITY_CONFIG: PersonalityConfig = {
  humor: 55,
  sarcasm: 35,
  responseLength: 'kurz',
  formality: 'sie',
};

export function normalizePersonalityConfig(raw?: Partial<PersonalityConfig> | null): PersonalityConfig {
  const clampInt = (val: unknown, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(100, Math.max(0, Math.round(n)));
  };

  const rawLen = raw?.responseLength;
  const responseLength: ResponseLengthMode =
    rawLen === 'kurz' || rawLen === 'ausgewogen' || rawLen === 'ausfuehrlich'
      ? rawLen
      : DEFAULT_PERSONALITY_CONFIG.responseLength;

  const rawFormality = raw?.formality;
  const formality: FormalityMode =
    rawFormality === 'du' || rawFormality === 'sie'
      ? rawFormality
      : DEFAULT_PERSONALITY_CONFIG.formality;

  return {
    humor: clampInt(raw?.humor, DEFAULT_PERSONALITY_CONFIG.humor),
    sarcasm: clampInt(raw?.sarcasm, DEFAULT_PERSONALITY_CONFIG.sarcasm),
    responseLength,
    formality,
  };
}

export const loadPersonalityConfig = (): PersonalityConfig => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.PERSONALITY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.PERSONALITY, JSON.stringify(DEFAULT_PERSONALITY_CONFIG));
      return DEFAULT_PERSONALITY_CONFIG;
    }
    return normalizePersonalityConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_PERSONALITY_CONFIG;
  }
};

export const savePersonalityConfig = (config: PersonalityConfig): PersonalityConfig => {
  const normalized = normalizePersonalityConfig(config);
  try {
    localStorage.setItem(STORAGE_KEYS.PERSONALITY, JSON.stringify(normalized));
  } catch (e) {
    console.error('Failed to save personality config:', e);
  }
  return normalized;
};

const DEFAULT_MEMORIES: UserMemory[] = [
  {
    id: 'mem-1',
    text: 'Bevorzugt Termine am Vormittag zwischen 10:00 und 12:30 Uhr.',
    category: 'Arbeitszeiten',
    learnedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
    source: 'Kalender-Muster',
    confidence: 94,
  },
  {
    id: 'mem-2',
    text: 'E-Mail-Entwürfe: Präzise, höflich, ohne unnötige Füllsätze (TL;DR-Stil).',
    category: 'Kommunikation',
    learnedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    source: 'E-Mail-Analyse',
    confidence: 98,
  },
  {
    id: 'mem-3',
    text: 'Freitagnachmittag ab 15:30 Uhr keine neuen externen Termine annehmen (Fokuszeit).',
    category: 'Gewohnheit',
    learnedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    source: 'Sprachbefehl',
    confidence: 99,
  },
  {
    id: 'mem-4',
    text: 'Wichtige Priorität: Sofortige Benachrichtigung bei dringenden Projekt-Anfragen.',
    category: 'Kommunikation',
    learnedAt: new Date().toISOString(),
    source: 'Manuell',
    confidence: 95,
  },
];

const DEFAULT_HABITS: HabitInsight[] = [
  {
    id: 'habit-1',
    title: 'Fokus-Phasen am frühen Nachmittag',
    description: 'Zwischen 13:30 und 15:00 Uhr werden Anfragen selten beantwortet. Dies ist die primäre Deep-Work-Phase.',
    category: 'Produktivität',
    confidence: 91,
    appliedBehavior: 'Terminvorschläge werden automatisch auf 10:00-12:30 oder nach 15:00 Uhr gelenkt.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'habit-2',
    title: 'Autonome E-Mail Vorfilterung',
    description: 'Newsletter und automatische Status-Updates werden erfasst und komprimiert zusammengefasst.',
    category: 'Kommunikation',
    confidence: 96,
    appliedBehavior: 'E-Mails von bekannten Kunden erhalten Prioritäts-Flags und sofortige Entwürfe.',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'habit-3',
    title: 'Regelmäßiger Tagesrückblick',
    description: 'Gegen 17:30 Uhr wird die Agenda für den Folgetag verifiziert.',
    category: 'Gewohnheit',
    confidence: 89,
    appliedBehavior: 'Jarvis generiert um 17:30 Uhr ein proaktives Vorabend-Briefing.',
    updatedAt: new Date().toISOString(),
  },
];

function sanitizeMemoryItem(raw: any): UserMemory | null {
  if (!raw || typeof raw !== 'object') return null;
  const text = truncateUtf8Bytes(String(raw.text || '').trim(), 600);
  if (!text) return null;
  const category = VALID_CATEGORIES.has(raw.category) ? raw.category : 'Persönlich';
  const source = VALID_SOURCES.has(raw.source) ? raw.source : 'Manuell';
  const confidenceRaw = Number(raw.confidence);
  const confidence = Number.isFinite(confidenceRaw)
    ? Math.min(100, Math.max(0, Math.round(confidenceRaw)))
    : 90;
  const learnedAt =
    typeof raw.learnedAt === 'string' && raw.learnedAt.trim()
      ? raw.learnedAt.slice(0, 64)
      : new Date().toISOString();
  const id = sanitizeDocId(String(raw.id || `mem-${Date.now()}`), 'mem');
  return { id, text, category, source, confidence, learnedAt };
}

export const loadMemories = (): UserMemory[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.MEMORIES);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(DEFAULT_MEMORIES));
      return DEFAULT_MEMORIES;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_MEMORIES;
    const cleaned = parsed
      .map(sanitizeMemoryItem)
      .filter((m): m is UserMemory => {
        if (!m) return false;
        return (
          m.id !== 'mem-emergency' &&
          !m.text.toLowerCase().includes('notfall-protokoll')
        );
      });
    return cleaned;
  } catch {
    return DEFAULT_MEMORIES;
  }
};

export const saveMemories = (memories: UserMemory[]) => {
  try {
    localStorage.setItem(STORAGE_KEYS.MEMORIES, JSON.stringify(memories));
  } catch (e) {
    console.error('Failed to save memories:', e);
  }
};

export const addMemory = (
  text: string,
  category: UserMemory['category'] = 'Persönlich',
  source: UserMemory['source'] = 'Sprachbefehl',
  confidence = 90
): UserMemory => {
  const current = loadMemories();
  const safeText = truncateUtf8Bytes(text.trim(), 600);
  const normalizedTarget = safeText.toLowerCase();
  const existing = current.find((m) => m.text.toLowerCase().trim() === normalizedTarget);
  if (existing) return existing;

  const newMem: UserMemory = {
    id: `mem-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    text: safeText,
    category: VALID_CATEGORIES.has(category) ? category : 'Persönlich',
    learnedAt: new Date().toISOString(),
    source: VALID_SOURCES.has(source) ? source : 'Sprachbefehl',
    confidence: Math.min(100, Math.max(0, Math.round(confidence))),
  };

  const updated = [newMem, ...current];
  saveMemories(updated);
  return newMem;
};

export const removeMemory = (id: string): UserMemory[] => {
  const current = loadMemories();
  const updated = current.filter((m) => m.id !== id);
  saveMemories(updated);
  return updated;
};

export async function loadAccountPreferences(uid: string): Promise<PersonalityConfig | null> {
  const path = `users/${uid}/preferences/assistant`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'preferences', 'assistant'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return normalizePersonalityConfig({
      humor: data.humor,
      sarcasm: data.sarcasm,
      responseLength: data.responseLength,
      formality: data.formality,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAccountPreferences(user: User, prefs: PersonalityConfig): Promise<void> {
  const normalized = normalizePersonalityConfig(prefs);
  const path = `users/${user.uid}/preferences/assistant`;
  try {
    await ensureUserProfile(user);
    const prefRef = doc(db, 'users', user.uid, 'preferences', 'assistant');
    const existingSnap = await getDoc(prefRef);

    if (existingSnap.exists()) {
      await updateDoc(prefRef, {
        humor: normalized.humor,
        sarcasm: normalized.sarcasm,
        responseLength: normalized.responseLength,
        formality: normalized.formality,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(prefRef, {
        id: 'assistant',
        ownerId: user.uid,
        humor: normalized.humor,
        sarcasm: normalized.sarcasm,
        responseLength: normalized.responseLength,
        formality: normalized.formality,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadAccountMemories(uid: string): Promise<UserMemory[]> {
  const path = `users/${uid}/memories`;
  try {
    const q = query(
      collection(db, 'users', uid, 'memories'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const items: UserMemory[] = [];
    snap.forEach((docSnap) => {
      const sanitized = sanitizeMemoryItem({ ...docSnap.data(), id: docSnap.id });
      if (sanitized) items.push(sanitized);
    });
    items.sort((a, b) => Date.parse(b.learnedAt) - Date.parse(a.learnedAt));
    return items;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveAccountMemory(user: User, memory: UserMemory): Promise<void> {
  const safeId = sanitizeDocId(memory.id, 'mem');
  const safeText = truncateUtf8Bytes(memory.text.trim(), 600);
  if (!safeText) return;

  const safeCategory = VALID_CATEGORIES.has(memory.category) ? memory.category : 'Persönlich';
  const safeSource = VALID_SOURCES.has(memory.source) ? memory.source : 'Manuell';
  const safeConfidence = Math.min(100, Math.max(0, Math.round(Number(memory.confidence) || 90)));
  const safeLearnedAt = truncateUtf8Bytes(memory.learnedAt || new Date().toISOString(), 64);

  const path = `users/${user.uid}/memories/${safeId}`;
  try {
    await ensureUserProfile(user);
    const memRef = doc(db, 'users', user.uid, 'memories', safeId);
    const existingSnap = await getDoc(memRef);

    if (existingSnap.exists()) {
      await updateDoc(memRef, {
        text: safeText,
        category: safeCategory,
        source: safeSource,
        confidence: safeConfidence,
        learnedAt: safeLearnedAt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(memRef, {
        id: safeId,
        ownerId: user.uid,
        text: safeText,
        category: safeCategory,
        source: safeSource,
        confidence: safeConfidence,
        learnedAt: safeLearnedAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteAccountMemory(uid: string, memoryId: string): Promise<void> {
  const safeId = sanitizeDocId(memoryId, 'mem');
  const path = `users/${uid}/memories/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'memories', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export const loadHabits = (): HabitInsight[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.HABITS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify(DEFAULT_HABITS));
      return DEFAULT_HABITS;
    }
    return JSON.parse(raw);
  } catch {
    return DEFAULT_HABITS;
  }
};

export const saveHabits = (habits: HabitInsight[]) => {
  try {
    localStorage.setItem(STORAGE_KEYS.HABITS, JSON.stringify(habits));
  } catch (e) {
    console.error('Failed to save habits:', e);
  }
};

export const loadActionLogs = (): AutonomousActionLog[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.LOGS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

export const addActionLog = (
  type: AutonomousActionLog['type'],
  description: string,
  status: AutonomousActionLog['status'] = 'completed'
) => {
  try {
    const current = loadActionLogs();
    const newLog: AutonomousActionLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString(),
      type,
      description,
      status,
    };
    const updated = [newLog, ...current].slice(0, 50);
    localStorage.setItem(STORAGE_KEYS.LOGS, JSON.stringify(updated));
  } catch (e) {
    console.error('Failed to add action log:', e);
  }
};
