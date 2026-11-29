import { getAccessToken, setAccessTokenInMemory } from './auth';

export const GOOGLE_CHAT_CONSOLE_CONFIG_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=gen-lang-client-0863820819';

export interface ChatSpace {
  name: string; // e.g., "spaces/AAAA..."
  displayName?: string;
  spaceType?: 'ROOM' | 'DM' | 'SPACE' | 'GROUP_CHAT' | string;
  type?: string;
  singleUserBotDm?: boolean;
  spaceDetails?: {
    description?: string;
    guidelines?: string;
  };
  membershipCount?: {
    joinedDirectHumanUserCount?: number;
  };
}

export interface ChatMessageItem {
  name: string; // e.g., "spaces/.../messages/..."
  sender?: {
    name?: string;
    displayName?: string;
    type?: 'HUMAN' | 'BOT' | string;
  };
  createTime?: string;
  text?: string;
  formattedText?: string;
  thread?: {
    name?: string;
  };
}

export interface ChatMember {
  name: string;
  member?: {
    name?: string;
    displayName?: string;
    type?: 'HUMAN' | 'BOT' | string;
  };
  role?: string;
}

export class GoogleChatApiError extends Error {
  code: 'UNAUTHENTICATED' | 'CHAT_APP_NOT_CONFIGURED' | 'WORKSPACE_REQUIRED' | 'API_ERROR';
  rawStatus?: number;
  consoleUrl?: string;

  constructor(
    message: string,
    code: 'UNAUTHENTICATED' | 'CHAT_APP_NOT_CONFIGURED' | 'WORKSPACE_REQUIRED' | 'API_ERROR',
    rawStatus?: number
  ) {
    super(message);
    this.name = 'GoogleChatApiError';
    this.code = code;
    this.rawStatus = rawStatus;
    this.consoleUrl = GOOGLE_CHAT_CONSOLE_CONFIG_URL;
  }
}

async function handleChatResponse(res: Response) {
  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new GoogleChatApiError(
      'Ihre Google-Sitzung ist abgelaufen. Bitte verbinden Sie sich erneut.',
      'UNAUTHENTICATED',
      401
    );
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const rawMsg: string = errBody?.error?.message || res.statusText || 'Unbekannter API-Fehler';

    if (
      res.status === 404 &&
      (rawMsg.toLowerCase().includes('chat app not found') ||
        rawMsg.toLowerCase().includes('configure the app') ||
        rawMsg.toLowerCase().includes('hangouts'))
    ) {
      throw new GoogleChatApiError(
        'Google Chat app not found. Die Google Chat App muss einmalig in der Google Cloud Console (Name, Avatar, Beschreibung) konfiguriert werden.',
        'CHAT_APP_NOT_CONFIGURED',
        404
      );
    }

    if (
      res.status === 403 ||
      rawMsg.toLowerCase().includes('workspace') ||
      rawMsg.toLowerCase().includes('permission') ||
      rawMsg.toLowerCase().includes('insufficient')
    ) {
      throw new GoogleChatApiError(
        `Zugriff auf Google Chat verweigert (${rawMsg}). Hinweis: Die Google Chat API erfordert ein Google Workspace Business/Enterprise-Konto (keine privaten @gmail.com-Konten) sowie die einmalige App-Konfiguration in der Cloud Console.`,
        'WORKSPACE_REQUIRED',
        res.status
      );
    }

    throw new GoogleChatApiError(`Google Chat API Fehler: ${rawMsg}`, 'API_ERROR', res.status);
  }

  return res.json();
}

export const listChatSpaces = async (): Promise<ChatSpace[]> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GoogleChatApiError('Nicht authentifiziert. Bitte mit Google verbinden.', 'UNAUTHENTICATED');
  }

  const res = await fetch('https://chat.googleapis.com/v1/spaces?pageSize=50', {
    headers: { Authorization: `Bearer ${token}` },
  });

  const data = await handleChatResponse(res);
  return data.spaces || [];
};

export const listSpaceMessages = async (spaceName: string): Promise<ChatMessageItem[]> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GoogleChatApiError('Nicht authentifiziert.', 'UNAUTHENTICATED');
  }

  const res = await fetch(
    `https://chat.googleapis.com/v1/${spaceName}/messages?pageSize=30&orderBy=createTime%20desc`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  const data = await handleChatResponse(res);
  const items: ChatMessageItem[] = data.messages || [];
  return [...items].reverse();
};

export const listSpaceMembers = async (spaceName: string): Promise<ChatMember[]> => {
  const token = await getAccessToken();
  if (!token) return [];

  try {
    const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/members?pageSize=30`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data.memberships || [];
  } catch {
    return [];
  }
};

export const sendChatMessage = async (
  spaceName: string,
  text: string
): Promise<ChatMessageItem> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GoogleChatApiError('Nicht authentifiziert.', 'UNAUTHENTICATED');
  }

  const res = await fetch(`https://chat.googleapis.com/v1/${spaceName}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ text }),
  });

  return await handleChatResponse(res);
};

export const createChatSpace = async (
  displayName: string,
  spaceType: 'SPACE' | 'GROUP_CHAT' = 'SPACE'
): Promise<ChatSpace> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GoogleChatApiError('Nicht authentifiziert.', 'UNAUTHENTICATED');
  }

  const res = await fetch('https://chat.googleapis.com/v1/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      displayName,
      spaceType,
    }),
  });

  return await handleChatResponse(res);
};

export const deleteChatMessage = async (messageName: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GoogleChatApiError('Nicht authentifiziert.', 'UNAUTHENTICATED');
  }

  const res = await fetch(`https://chat.googleapis.com/v1/${messageName}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new GoogleChatApiError('Sitzung abgelaufen.', 'UNAUTHENTICATED', 401);
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new GoogleChatApiError(
      errBody?.error?.message || 'Nachricht konnte nicht gelöscht werden.',
      'API_ERROR',
      res.status
    );
  }
};
