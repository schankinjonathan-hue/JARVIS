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

export const listCalendarEvents = async (
  daysAhead = 7
): Promise<CalendarEvent[]> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert. Bitte melden Sie sich bei Google an.');

  const now = new Date();
  const timeMin = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const future = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000).toISOString();

  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
      timeMin
    )}&timeMax=${encodeURIComponent(
      future
    )}&singleEvents=true&orderBy=startTime&maxResults=25`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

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
    return new Date(Date.now() + fallbackOffsetMs).toISOString();
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T09:00:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
    return `${trimmed}:00`;
  }
  return trimmed;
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
  const safeEnd = endDateTime
    ? normalizeCalendarDateTime(endDateTime, 7200000)
    : new Date((Date.parse(safeStart) || Date.now() + 3600000) + 3600000).toISOString();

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
