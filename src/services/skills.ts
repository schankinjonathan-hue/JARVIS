import type { CalendarEvent } from './calendar';

export interface KundenAnfrageResult {
  status: 'draft_ready' | 'unklar';
  matchedOffer: string | null;
  clarificationQuestion: string | null;
  draft: string;
  wordCount: number;
  proposedSlot: string | null;
  footer: string;
  calendarChecked: boolean;
  usedUserMd: boolean;
  availableSlots?: string[];
}

const USER_MD_STORAGE_KEY = 'jarvis_user_md_v1';

export const DEFAULT_USER_MD_TEMPLATE = `# USER.md — Angebote, Preise & Konditionen

Hinterlege hier deine konkreten Angebote und Preise.
Der Skill \`kunden-anfrage\` liest ausschließlich diese Datei und erfindet niemals Preise.

## Angebote & Preise
<!-- Trage hier deine echten Angebote ein, z.B.:
- **Erstberatung / Strategie-Call (60 Min.)**: 150 € netto
- **Website / Landingpage**: ab 1.800 € netto (Umsetzung ca. 2 Wochen)
- **Laufende Zusammenarbeit / Retainer**: 95 €/Std. netto oder 1.200 €/Monat (15 Std.)
-->

## Verfügbarkeit & Rahmenbedingungen
- Zeitzone: Europe/Berlin
- Erstgespräche: Montag bis Freitag, 09:00–17:00 Uhr (nur nach echtem Kalenderabgleich)
- Stil für Kundenantworten: Du-Form, direkt, maximal 120 Wörter, keine Floskeln
`;

export function stripHtmlComments(markdown: string): string {
  return String(markdown || '').replace(/<!--[\s\S]*?-->/g, '').trim();
}

export function hasConfiguredOffersInUserMd(markdown: string): boolean {
  const clean = stripHtmlComments(markdown);
  const offersSectionMatch = clean.match(/##\s*Angebote[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i);
  if (!offersSectionMatch) return false;
  const lines = offersSectionMatch[1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));
  return lines.length > 0;
}

export function getCachedUserMd(): string {
  try {
    const saved = localStorage.getItem(USER_MD_STORAGE_KEY);
    if (saved && saved.trim()) return saved;
  } catch {
    // ignore
  }
  return DEFAULT_USER_MD_TEMPLATE;
}

export async function loadUserMd(): Promise<{
  userMd: string;
  skillMd: string;
  hasConfiguredOffers: boolean;
}> {
  const local = getCachedUserMd();
  try {
    const res = await fetch('/api/skills/user-md');
    if (!res.ok) {
      return {
        userMd: local,
        skillMd: '',
        hasConfiguredOffers: hasConfiguredOffersInUserMd(local),
      };
    }
    const data = await res.json();
    const serverMd = typeof data?.userMd === 'string' && data.userMd.trim() ? data.userMd : local;
    try {
      localStorage.setItem(USER_MD_STORAGE_KEY, serverMd);
    } catch {
      // ignore
    }
    return {
      userMd: serverMd,
      skillMd: typeof data?.skillMd === 'string' ? data.skillMd : '',
      hasConfiguredOffers: Boolean(data?.hasConfiguredOffers ?? hasConfiguredOffersInUserMd(serverMd)),
    };
  } catch {
    return {
      userMd: local,
      skillMd: '',
      hasConfiguredOffers: hasConfiguredOffersInUserMd(local),
    };
  }
}

export async function saveUserMd(content: string): Promise<{
  userMd: string;
  hasConfiguredOffers: boolean;
}> {
  const normalized = String(content || '').trim() + '\n';
  try {
    localStorage.setItem(USER_MD_STORAGE_KEY, normalized);
  } catch {
    // ignore
  }
  const res = await fetch('/api/skills/user-md', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userMd: normalized }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error || 'USER.md konnte nicht gespeichert werden.');
  }
  const data = await res.json();
  return {
    userMd: typeof data?.userMd === 'string' ? data.userMd : normalized,
    hasConfiguredOffers: Boolean(data?.hasConfiguredOffers ?? hasConfiguredOffersInUserMd(normalized)),
  };
}

export function countWords(text: string): number {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export async function runKundenAnfrageSkill(params: {
  inquiryText: string;
  senderName?: string;
  senderEmail?: string;
  subject?: string;
  userMd?: string;
  calendarEvents?: CalendarEvent[];
  calendarConnected?: boolean;
  clarificationAnswer?: string;
  previousDraft?: string;
  changeInstruction?: string;
}): Promise<KundenAnfrageResult> {
  const res = await fetch('/api/gemini/kunden-anfrage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      inquiryText: params.inquiryText,
      senderName: params.senderName || '',
      senderEmail: params.senderEmail || '',
      subject: params.subject || '',
      userMd: params.userMd,
      calendarConnected: Boolean(params.calendarConnected),
      calendarEvents: (params.calendarEvents || []).slice(0, 25).map((ev) => ({
        summary: ev.summary,
        start: ev.start,
        end: ev.end,
      })),
      clarificationAnswer: params.clarificationAnswer || '',
      previousDraft: params.previousDraft || '',
      changeInstruction: params.changeInstruction || '',
    }),
    signal: AbortSignal.timeout(25000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'Kundenanfrage-Entwurf konnte nicht erstellt werden.');
  }
  return data as KundenAnfrageResult;
}
