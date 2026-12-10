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

async function resolvePrimaryTaskListId(token: string): Promise<string> {
  if (cachedPrimaryListId) return cachedPrimaryListId;
  try {
    const listsRes = await fetch(
      'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (listsRes.status === 401) {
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

    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(primaryListId)}/tasks?maxResults=40&showCompleted=true&showHidden=true`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (tasksRes.status === 401) {
      cachedPrimaryListId = null;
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
