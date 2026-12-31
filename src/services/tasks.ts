import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface GoogleTask {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
}

let cachedPrimaryListId: string | null = null;
let cachedForToken: string | null = null;

async function resolvePrimaryTaskListId(token: string): Promise<string> {
  if (cachedForToken !== token) {
    cachedPrimaryListId = null;
    cachedForToken = token;
  }
  if (cachedPrimaryListId) return cachedPrimaryListId;
  try {
    const listsRes = await fetch(
      'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (listsRes.status === 401) {
      cachedPrimaryListId = null;
      cachedForToken = null;
      setAccessTokenInMemory(null);
      return '@default';
    }
    if (listsRes.ok) {
      const listsData = await listsRes.json();
      const firstId = listsData.items?.[0]?.id;
      if (firstId) {
        cachedPrimaryListId = firstId;
        return firstId;
      }
    }
  } catch {
    // Fallback to @default
  }
  return '@default';
}

export const listGoogleTasks = async (): Promise<GoogleTask[]> => {
  const token = await getAccessToken();
  if (!token) return [];

  try {
    const primaryListId = await resolvePrimaryTaskListId(token);

    const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(primaryListId)}/tasks?maxResults=40&showCompleted=true&showHidden=true`;
    let tasksRes: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        tasksRes = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (tasksRes.status < 500 || attempt === 1) break;
      } catch (err) {
        if (attempt === 1) throw err;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!tasksRes) return [];
    if (tasksRes.status === 401) {
      cachedPrimaryListId = null;
      cachedForToken = null;
      setAccessTokenInMemory(null);
      return [];
    }
    if (!tasksRes.ok) return [];
    const tasksData = await tasksRes.json();
    return (tasksData.items || []).map((t: any) => ({
      id: t.id,
      title: t.title || '(Aufgabe ohne Titel)',
      notes: t.notes,
      status: t.status || 'needsAction',
      due: t.due,
      updated: t.updated,
    }));
  } catch (err) {
    console.warn('Error fetching Google Tasks:', err);
    return [];
  }
};

export const createGoogleTask = async ({
  title,
  notes,
  due,
}: {
  title: string;
  notes?: string;
  due?: string;
}): Promise<GoogleTask> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const primaryListId = await resolvePrimaryTaskListId(token);
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(primaryListId)}/tasks`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title,
        notes,
        due,
      }),
    }
  );

  if (res.status === 401) {
    cachedPrimaryListId = null;
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte neu verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Fehler beim Erstellen der Aufgabe.');
  }

  return await res.json();
};

export const toggleGoogleTaskStatus = async (
  taskId: string,
  newStatus: 'needsAction' | 'completed'
): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const primaryListId = await resolvePrimaryTaskListId(token);
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(primaryListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: newStatus,
      }),
    }
  );

  if (res.status === 401) {
    cachedPrimaryListId = null;
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte neu verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Aufgabenstatus konnte nicht aktualisiert werden.');
  }
};

export const deleteGoogleTask = async (taskId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const primaryListId = await resolvePrimaryTaskListId(token);
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(primaryListId)}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (res.status === 401) {
    cachedPrimaryListId = null;
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte neu verbinden.');
  }

  if (!res.ok && res.status !== 404) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Aufgabe konnte nicht gelöscht werden.');
  }
};

export function findMatchingTasks(
  query: string,
  tasks: GoogleTask[],
  opts?: { taskId?: string; title?: string; completedOnly?: boolean; bulk?: boolean }
): GoogleTask[] {
  if (!tasks.length) return [];

  if (opts?.taskId) {
    const exact = tasks.find((t) => t.id === opts.taskId);
    if (exact) return [exact];
  }

  let pool = tasks.slice();
  if (opts?.completedOnly) {
    pool = pool.filter((t) => t.status === 'completed');
    if (opts.bulk && !query.trim() && !opts.title) return pool;
  }

  const rawSearch = [query, opts?.title].filter(Boolean).join(' ').trim().toLowerCase();
  const tokens = rawSearch
    .replace(
      /(?:^|[\s,.;:!?])(?:lösch(?:e|en)?|loesch(?:e|en)?|entfern(?:e|en)?|streich(?:e|en)?|aufgabe(?:n)?|task(?:s)?|todo|to-?do|alle|die|der|den|das|meine|erledigte(?:n)?|abgehakte(?:n)?|bitte|mal|aus|liste|google)(?=$|[\s,.;:!?])/gi,
      ' '
    )
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return opts?.bulk && opts?.completedOnly ? pool : [];
  }

  const scored = pool
    .map((t) => {
      const hay = `${t.title || ''} ${t.notes || ''}`.toLowerCase();
      let score = 0;
      for (const token of tokens) {
        if ((t.title || '').toLowerCase().includes(token)) score += 5;
        else if (hay.includes(token)) score += 1;
      }
      return { task: t, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return [];
  if (opts?.bulk) return scored.map((s) => s.task);
  return [scored[0].task];
}
