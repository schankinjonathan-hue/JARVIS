import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface GoogleTask {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
}

export const listGoogleTasks = async (): Promise<GoogleTask[]> => {
  const token = await getAccessToken();
  if (!token) return [];

  try {
    // 1. Get primary tasklist
    const listsRes = await fetch(
      'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (listsRes.status === 401) {
      setAccessTokenInMemory(null);
      return [];
    }
    if (!listsRes.ok) return [];
    const listsData = await listsRes.json();
    const primaryListId = listsData.items?.[0]?.id || '@default';

    // 2. Fetch tasks
    const tasksRes = await fetch(
      `https://tasks.googleapis.com/tasks/v1/lists/${primaryListId}/tasks?maxResults=25&showCompleted=true`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (tasksRes.status === 401) {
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

  const res = await fetch(
    'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks',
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

  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/@default/tasks/${encodeURIComponent(taskId)}`,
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
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte neu verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error?.message || 'Aufgabenstatus konnte nicht aktualisiert werden.');
  }
};
