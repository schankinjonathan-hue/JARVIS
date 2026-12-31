import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  location?: string;
  start: {
    dateTime?: string;
    date?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
  };
  htmlLink?: string;
}

function formatBerlinLocalIso(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}:${get('second')}`;
}

function getBerlinOffsetIsoForLocal(localIso: string): string {
  // Given YYYY-MM-DDTHH:mm:ss in Europe/Berlin, return same string cleanly (Google API uses timeZone: 'Europe/Berlin')
  const match = localIso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return localIso;
  const [, y, m, d, hh, mm, ss = '00'] = match;
  return `${y}-${m}-${d}T${hh}:${mm}:${ss}`;
}

function addMinutesToWallClock(localIso: string, addMinutes: number): string {
  const match = localIso.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) {
    return formatBerlinLocalIso(new Date(Date.now() + addMinutes * 60000));
  }
  const [, y, m, d, hh, mm, ss = '00'] = match;
  const utcPseudo = new Date(
    Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm) + addMinutes, Number(ss))
  );
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${utcPseudo.getUTCFullYear()}-${pad(utcPseudo.getUTCMonth() + 1)}-${pad(utcPseudo.getUTCDate())}T${pad(utcPseudo.getUTCHours())}:${pad(utcPseudo.getUTCMinutes())}:${pad(utcPseudo.getUTCSeconds())}`;
}

export const listCalendarEvents = async (
  daysAhead = 14
): Promise<CalendarEvent[]> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert. Bitte melden Sie sich bei Google an.');

  const now = new Date();
  const timeMinDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const timeMin = timeMinDate.toISOString();
  const future = new Date(timeMinDate.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString();

  const url = `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
    timeMin
  )}&timeMax=${encodeURIComponent(
    future
  )}&timeZone=Europe%2FBerlin&singleEvents=true&orderBy=startTime&maxResults=40`;

  let res: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.status < 500 || attempt === 1) break;
    } catch (err) {
      if (attempt === 1) throw err;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!res) throw new Error('Fehler beim Abrufen des Kalenders.');

  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte oben rechts erneut verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Fehler beim Abrufen des Kalenders.');
  }

  const data = await res.json();
  return (data.items || []).map((item: any) => ({
    id: item.id,
    summary: item.summary || '(Kein Titel)',
    description: item.description,
    location: item.location,
    start: item.start || {},
    end: item.end || {},
    htmlLink: item.htmlLink,
  }));
};

function normalizeCalendarDateTime(raw: string, fallbackOffsetMs = 0): string {
  const trimmed = String(raw || '').trim().replace(' ', 'T');
  if (!trimmed) {
    return formatBerlinLocalIso(new Date(Date.now() + fallbackOffsetMs));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T09:00:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return getBerlinOffsetIsoForLocal(trimmed);
  }
  // Has explicit offset (Z or +/-HH:MM): convert to Berlin wall-clock so start & end share identical Europe/Berlin timeZone semantics
  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    return formatBerlinLocalIso(new Date(parsedMs));
  }
  return formatBerlinLocalIso(new Date(Date.now() + fallbackOffsetMs));
}

export const createCalendarEvent = async ({
  summary,
  startDateTime,
  endDateTime,
  description,
  location,
}: {
  summary: string;
  startDateTime: string;
  endDateTime: string;
  description?: string;
  location?: string;
}): Promise<CalendarEvent> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const safeStart = normalizeCalendarDateTime(startDateTime, 3600000);
  let safeEnd =
    endDateTime && String(endDateTime).trim()
      ? normalizeCalendarDateTime(endDateTime, 7200000)
      : addMinutesToWallClock(safeStart, 60);
  if (safeEnd <= safeStart) {
    safeEnd = addMinutesToWallClock(safeStart, 60);
  }

  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary,
        description,
        location,
        start: { dateTime: safeStart, timeZone: 'Europe/Berlin' },
        end: { dateTime: safeEnd, timeZone: 'Europe/Berlin' },
        reminders: { useDefault: true },
      }),
    }
  );

  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte oben rechts erneut verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Fehler beim Erstellen des Kalendertermins.');
  }

  return await res.json();
};

export const deleteCalendarEvent = async (eventId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte oben rechts erneut verbinden.');
  }

  if (!res.ok && res.status !== 404) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Fehler beim Löschen des Termins.');
  }
};

export function findMatchingCalendarEvents(
  query: string,
  events: CalendarEvent[],
  opts?: { eventId?: string; title?: string; date?: string; time?: string; bulk?: boolean }
): CalendarEvent[] {
  if (!events.length) return [];

  if (opts?.eventId) {
    const exact = events.find((e) => e.id === opts.eventId);
    if (exact) return [exact];
  }

  let pool = events.slice();
  if (opts?.date) {
    const targetDate = String(opts.date).slice(0, 10);
    const byDate = pool.filter((ev) => {
      const raw = ev.start?.dateTime || ev.start?.date || '';
      if (!raw) return false;
      const dStr = raw.includes('T')
        ? new Date(raw).toLocaleDateString('en-CA', { timeZone: 'Europe/Berlin' })
        : raw.slice(0, 10);
      return dStr === targetDate;
    });
    if (byDate.length > 0) pool = byDate;
    else if (!opts.title && !query.trim()) return [];
  }

  if (opts?.time) {
    const timeNorm = String(opts.time).slice(0, 5);
    const byTime = pool.filter((ev) => {
      const raw = ev.start?.dateTime || '';
      if (!raw) return false;
      const tStr = new Date(raw).toLocaleTimeString('en-GB', {
        timeZone: 'Europe/Berlin',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
      return tStr.startsWith(timeNorm);
    });
    if (byTime.length > 0) pool = byTime;
  }

  const rawSearch = [query, opts?.title].filter(Boolean).join(' ').trim().toLowerCase();
  const tokens = rawSearch
    .replace(
      /(?:^|[\s,.;:!?])(?:lösch(?:e|en)?|loesch(?:e|en)?|entfern(?:e|en)?|absagen|sag(?:e)?|ab|streich(?:e|en)?|den|die|das|der|mein(?:en|e)?|alle|termin(?:e)?|kalendereintrag|eintrag|kalender|event|meeting|google|heute|morgen|übermorgen|um|am|uhr|bitte|aus|dem|mal|mir)(?=$|[\s,.;:!?])/gi,
      ' '
    )
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    if (opts?.bulk && (opts.date || opts.time)) return pool;
    return opts?.date || opts?.time ? pool.slice(0, 1) : [];
  }

  const scored = pool
    .map((ev) => {
      const haystack = `${ev.summary || ''} ${ev.location || ''} ${ev.description || ''}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if ((ev.summary || '').toLowerCase().includes(token)) score += 5;
        else if ((ev.location || '').toLowerCase().includes(token)) score += 2;
        else if (haystack.includes(token)) score += 1;
      }
      return { event: ev, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return [];
  if (opts?.bulk) return scored.map((s) => s.event);
  return [scored[0].event];
}
