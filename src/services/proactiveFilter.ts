export type ProactiveSourceKind = 'email' | 'calendar' | 'system' | 'custom';

export interface ProactiveSuggestedAction {
  type: string;
  title: string;
  description?: string;
  payload?: Record<string, any>;
}

export interface ProactiveCheckRequest {
  kind: ProactiveSourceKind;
  sourceId?: string;
  title?: string;
  summary?: string;
  body?: string;
  from?: string;
  senderEmail?: string;
  startIso?: string;
  data?: string;
  currentTime?: string;
}

export interface ProactiveCheckResult {
  decision: 'IGNORE' | 'NOTIFY';
  raw: string;
  message: string | null;
  urgency: 'none' | 'high' | 'critical';
  sourceId?: string;
  kind?: ProactiveSourceKind;
  suggestedActions: ProactiveSuggestedAction[];
  checkedAt: string;
}

export interface ProactiveAlertItem {
  id: string;
  kind: ProactiveSourceKind;
  message: string;
  urgency: 'high' | 'critical';
  title?: string;
  suggestedActions: ProactiveSuggestedAction[];
  createdAt: string;
}

export interface ProactiveLogEntry {
  id: string;
  kind: ProactiveSourceKind;
  decision: 'IGNORE' | 'NOTIFY';
  label: string;
  message: string | null;
  createdAt: string;
}

const SEEN_KEYS_STORAGE = 'jarvis_proactive_seen_keys_v1';
const ENABLED_STORAGE = 'jarvis_proactive_enabled_v1';
const HISTORY_STORAGE = 'jarvis_proactive_history_v1';

export function loadProactiveEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(ENABLED_STORAGE);
    if (raw === '0' || raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveProactiveEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ENABLED_STORAGE, enabled ? '1' : '0');
  } catch {
    // Ignore storage quota issues
  }
}

export function loadSeenProactiveKeys(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(SEEN_KEYS_STORAGE);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((v): v is string => typeof v === 'string').slice(-300));
  } catch {
    return new Set();
  }
}

export function saveSeenProactiveKeys(keys: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const compact = Array.from(keys).slice(-300);
    window.localStorage.setItem(SEEN_KEYS_STORAGE, JSON.stringify(compact));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadProactiveHistory(): ProactiveLogEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.slice(0, 25) : [];
  } catch {
    return [];
  }
}

export function saveProactiveHistory(items: ProactiveLogEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HISTORY_STORAGE, JSON.stringify(items.slice(0, 25)));
  } catch {
    // Ignore storage quota issues
  }
}

export async function runProactiveCheck(
  request: ProactiveCheckRequest
): Promise<ProactiveCheckResult> {
  const currentTime =
    request.currentTime ||
    new Date().toLocaleString('de-CH', {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

  const res = await fetch('/api/gemini/proactive-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...request, currentTime }),
  });

  if (!res.ok) {
    return {
      decision: 'IGNORE',
      raw: 'IGNORE',
      message: null,
      urgency: 'none',
      suggestedActions: [],
      checkedAt: new Date().toISOString(),
    };
  }

  const data = await res.json();
  const isIgnore =
    data?.decision !== 'NOTIFY' ||
    !data?.message ||
    /^(?:IGNORE|\[SILENCE\])$/i.test(String(data.message).trim());

  if (isIgnore) {
    return {
      decision: 'IGNORE',
      raw: 'IGNORE',
      message: null,
      urgency: 'none',
      sourceId: request.sourceId,
      kind: request.kind,
      suggestedActions: [],
      checkedAt: data?.checkedAt || new Date().toISOString(),
    };
  }

  return {
    decision: 'NOTIFY',
    raw: String(data.message).trim(),
    message: String(data.message).trim(),
    urgency: data.urgency === 'critical' ? 'critical' : 'high',
    sourceId: request.sourceId,
    kind: request.kind,
    suggestedActions: Array.isArray(data.suggestedActions) ? data.suggestedActions : [],
    checkedAt: data?.checkedAt || new Date().toISOString(),
  };
}
