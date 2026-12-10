import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface EmailMessage {
  id: string;
  threadId: string;
  subject: string;
  from: string;
  senderName: string;
  to: string;
  date: string;
  snippet: string;
  bodyText: string;
  isUnread: boolean;
  category?: 'urgent' | 'action_needed' | 'fyi' | 'newsletter' | 'spam';
  urgencyScore?: number;
  summary?: string;
  suggestedReply?: string;
  actionItem?: string;
  meetingDetected?: {
    hasMeeting: boolean;
    proposedTitle?: string;
    proposedDate?: string;
    proposedTime?: string;
  };
  isEmergency?: boolean;
  emergencyReason?: string;
  emergencyDispatch?: {
    to: string;
    subject: string;
    body: string;
  };
  emergencyDispatched?: boolean;
  discordAlertSent?: boolean;
  isCustomerInquiry?: boolean;
  inquiryStatus?: 'draft_ready' | 'unklar' | 'not_inquiry';
  matchedOffer?: string;
  clarificationQuestion?: string;
  proposedSlot?: string;
}

const decodeBase64Utf8 = (base64Url: string): string => {
  try {
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
};

const extractEmailBody = (payload: any, fallbackSnippet = ''): string => {
  if (!payload) return fallbackSnippet;

  const findPart = (node: any, targetMime: string): string | null => {
    if (!node) return null;
    if (node.mimeType === targetMime && node.body?.data) {
      const decoded = decodeBase64Utf8(node.body.data);
      if (decoded) return decoded;
    }
    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        const res = findPart(child, targetMime);
        if (res) return res;
      }
    }
    return null;
  };

  const plain = findPart(payload, 'text/plain');
  if (plain) return plain;

  const html = findPart(payload, 'text/html');
  if (html) {
    return html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return fallbackSnippet;
};

export const listEmails = async (maxResults = 15): Promise<EmailMessage[]> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert. Bitte melden Sie sich bei Google an.');

  const fetchMessageList = async (query: string) => {
    const listRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(query)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );

    if (listRes.status === 401) {
      setAccessTokenInMemory(null);
      throw new Error('Google-Sitzung abgelaufen. Bitte oben links im Menü erneut mit Google verbinden.');
    }

    if (!listRes.ok) {
      const errorData = await listRes.json().catch(() => ({}));
      throw new Error(errorData.error?.message || 'Fehler beim Abrufen der E-Mails');
    }

    return await listRes.json();
  };

  let listData = await fetchMessageList('in:inbox');
  if (!listData.messages || listData.messages.length === 0) {
    listData = await fetchMessageList('-in:trash -in:spam');
  }
  if (!listData.messages || listData.messages.length === 0) {
    return [];
  }

  const results = await Promise.allSettled(
    listData.messages.map(async (item: { id: string }) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      if (!msgRes.ok) return null;
      const data = await msgRes.json();

      const headers = data.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      const fromRaw = getHeader('from');
      let senderName = fromRaw;
      if (fromRaw.includes('<')) {
        senderName = fromRaw.split('<')[0].replace(/"/g, '').trim();
      }

      const subject = getHeader('subject') || '(Kein Betreff)';
      const date = getHeader('date') || '';
      const to = getHeader('to') || '';
      const isUnread = Boolean(data.labelIds?.includes('UNREAD'));
      const bodyText = extractEmailBody(data.payload, data.snippet || '');

      return {
        id: data.id,
        threadId: data.threadId,
        subject,
        from: fromRaw,
        senderName,
        to,
        date,
        snippet: data.snippet || '',
        bodyText: bodyText.slice(0, 1500),
        isUnread,
      } as EmailMessage;
    })
  );

  const messages: EmailMessage[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled' && r.value) {
      messages.push(r.value);
    }
  }

  return messages;
};

// Send an email via Gmail API
export const sendEmail = async ({
  to,
  subject,
  body,
  inReplyTo,
  threadId,
}: {
  to: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  threadId?: string;
}): Promise<{ id: string }> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert. Bitte melden Sie sich bei Google Workspace an.');

  const cleanTo = (to || '').trim();
  if (!cleanTo.includes('@')) {
    throw new Error('Bitte geben Sie eine gültige Empfänger-E-Mail-Adresse an.');
  }

  // Proper UTF-8 subject encoding
  const subjectBytes = new TextEncoder().encode(subject || 'Mitteilung via J.A.R.V.I.S.');
  let subjectBinary = '';
  for (let i = 0; i < subjectBytes.length; i++) {
    subjectBinary += String.fromCharCode(subjectBytes[i]);
  }
  const encodedSubject = `=?UTF-8?B?${btoa(subjectBinary)}?=`;

  const emailLines = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'Content-Type: text/plain; charset=UTF-8',
    'MIME-Version: 1.0',
    ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    '',
    body,
  ];

  const fullEmailText = emailLines.join('\r\n');
  const fullBytes = new TextEncoder().encode(fullEmailText);
  let binary = '';
  for (let i = 0; i < fullBytes.length; i++) {
    binary += String.fromCharCode(fullBytes[i]);
  }

  const raw = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const payload: any = { raw };
  if (threadId) {
    payload.threadId = threadId;
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte oben rechts erneut verbinden.');
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    console.error('Gmail send API error:', errorData);
    throw new Error(errorData.error?.message || `Fehler beim Senden der E-Mail (Status ${res.status}).`);
  }

  return await res.json();
};

export const markEmailAsRead = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) return;

  try {
    const res = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          removeLabelIds: ['UNREAD'],
        }),
      }
    );
    if (res.status === 401) {
      setAccessTokenInMemory(null);
    }
  } catch (err) {
    console.warn('Mark email as read warning:', err);
  }
};

export const markEmailAsUnread = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        addLabelIds: ['UNREAD'],
      }),
    }
  );
  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte erneut verbinden.');
  }
  if (!res.ok) {
    throw new Error('E-Mail konnte nicht als ungelesen markiert werden.');
  }
};

export const archiveEmail = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new Error('Nicht authentifiziert.');

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/modify`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        removeLabelIds: ['INBOX'],
      }),
    }
  );
  if (res.status === 401) {
    setAccessTokenInMemory(null);
    throw new Error('Google-Sitzung abgelaufen. Bitte erneut verbinden.');
  }
  if (!res.ok) {
    throw new Error('E-Mail konnte nicht archiviert werden.');
  }
};
