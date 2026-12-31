import { getAccessToken, setAccessTokenInMemory } from './auth';

export interface EmailMessage {
  id: string;
  threadId: string;
  messageIdHeader?: string;
  subject: string;
  from: string;
  senderName: string;
  to: string;
  cc?: string;
  date: string;
  snippet: string;
  bodyText: string;
  isUnread: boolean;
  isSent?: boolean;
  hasAttachments?: boolean;
  attachmentNames?: string[];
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

export interface EmailAttachment {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  contentBase64: string; // standard base64 (without data: prefix)
}

export interface EmailContactSuggestion {
  name: string;
  email: string;
  label: string;
}

export type GmailErrorCode =
  | 'NOT_AUTHENTICATED'
  | 'TOKEN_EXPIRED'
  | 'MISSING_SCOPE'
  | 'INVALID_RECIPIENT'
  | 'ATTACHMENT_TOO_LARGE'
  | 'API_ERROR';

export class GmailServiceError extends Error {
  code: GmailErrorCode;
  status?: number;

  constructor(code: GmailErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GmailServiceError';
    this.code = code;
    this.status = status;
  }
}

export interface SendEmailInput {
  from?: string;
  to: string;
  cc?: string;
  bcc?: string;
  replyTo?: string;
  subject: string;
  body: string;
  inReplyTo?: string;
  references?: string;
  threadId?: string;
  attachments?: EmailAttachment[];
}

export const MAX_TOTAL_ATTACHMENT_BYTES = 18 * 1024 * 1024; // 18 MB raw (~24 MB MIME, safely below Gmail 25 MB limit)

const SIMPLE_EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

function stripHeaderControlChars(value: string): string {
  return String(value || '')
    .replace(/[\r\n\0]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function encodeBase64UrlUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  return encodeBytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Encodes a header value using RFC 2047 UTF-8 Base64 words if it contains non-ASCII chars,
 * splitting cleanly so no encoded-word exceeds 75 characters.
 */
function encodeRfc2047Header(raw: string): string {
  const clean = stripHeaderControlChars(raw);
  if (!clean) return '';
  if (/^[\x20-\x7E]+$/.test(clean)) return clean;

  const encoder = new TextEncoder();
  const words: string[] = [];
  let current = '';
  let currentByteLen = 0;

  for (const ch of clean) {
    const chBytes = encoder.encode(ch).length;
    if (current && currentByteLen + chBytes > 42) {
      words.push(`=?UTF-8?B?${encodeBytesToBase64(encoder.encode(current))}?=`);
      current = ch;
      currentByteLen = chBytes;
    } else {
      current += ch;
      currentByteLen += chBytes;
    }
  }
  if (current) {
    words.push(`=?UTF-8?B?${encodeBytesToBase64(encoder.encode(current))}?=`);
  }
  return words.join(' ');
}

function wrapBase64Lines(base64: string, width = 76): string {
  const clean = base64.replace(/\s+/g, '');
  const lines: string[] = [];
  for (let i = 0; i < clean.length; i += width) {
    lines.push(clean.slice(i, i + width));
  }
  return lines.join('\r\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildPlainTextToHtml(plainBody: string): string {
  const normalized = plainBody.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const paragraphs = normalized.split(/\n{2,}/).map((para) => {
    const lines = escapeHtml(para).replace(/\n/g, '<br>');
    return `<p style="margin:0 0 12px 0;">${lines}</p>`;
  });
  return `<!DOCTYPE html><html><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.55;color:#111827;margin:0;padding:0;">${paragraphs.join('')}</body></html>`;
}

function createMimeBoundary(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `==JARVIS_${prefix}_${rand}==`;
}

function sanitizeAttachmentFilename(name: string): string {
  const cleaned = stripHeaderControlChars(name).replace(/[\\/:"*?<>|]/g, '_');
  return cleaned || 'anhang.bin';
}

function sanitizeMimeType(mime: string): string {
  const cleaned = stripHeaderControlChars(mime).toLowerCase();
  if (/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(cleaned)) {
    return cleaned;
  }
  return 'application/octet-stream';
}

/**
 * Parses and validates single or comma/semicolon-separated email addresses,
 * supporting both plain (`max@firma.de`) and display-name (`Max <max@firma.de>`) forms.
 */
export function parseAndValidateRecipients(raw: string, fieldLabel = 'Empfänger'): string {
  const clean = stripHeaderControlChars(raw);
  if (!clean) return '';

  const parts = clean
    .split(/[;,]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 0) return '';

  const formatted: string[] = [];
  for (const entry of parts) {
    const angleMatch = entry.match(/^(.*?)<\s*([^<>\s]+)\s*>$/);
    if (angleMatch) {
      const displayName = stripHeaderControlChars(angleMatch[1].replace(/^["']|["']$/g, ''));
      const addr = angleMatch[2].trim();
      if (!SIMPLE_EMAIL_REGEX.test(addr)) {
        throw new GmailServiceError(
          'INVALID_RECIPIENT',
          `Ungültige ${fieldLabel}-Adresse: "${addr}"`
        );
      }
      if (displayName) {
        const encodedName = /^[\x20-\x7E]+$/.test(displayName)
          ? `"${displayName.replace(/["\\]/g, '')}"`
          : encodeRfc2047Header(displayName);
        formatted.push(`${encodedName} <${addr}>`);
      } else {
        formatted.push(addr);
      }
    } else {
      if (!SIMPLE_EMAIL_REGEX.test(entry)) {
        throw new GmailServiceError(
          'INVALID_RECIPIENT',
          `Ungültige ${fieldLabel}-Adresse: "${entry}"`
        );
      }
      formatted.push(entry);
    }
  }

  return formatted.join(', ');
}

function sanitizeMessageIdHeader(value?: string): string {
  const clean = stripHeaderControlChars(value || '');
  if (!clean) return '';
  const match = clean.match(/<[^<>\s]+@[^<>\s]+>/);
  return match ? match[0] : '';
}

function buildMultipartMimeBody(
  plainBody: string,
  attachments: EmailAttachment[] = []
): { contentTypeHeader: string; bodyContent: string } {
  const normalizedPlain = String(plainBody || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n/g, '\r\n');
  const htmlBody = buildPlainTextToHtml(normalizedPlain);

  const plainBase64 = wrapBase64Lines(
    encodeBytesToBase64(new TextEncoder().encode(normalizedPlain))
  );
  const htmlBase64 = wrapBase64Lines(
    encodeBytesToBase64(new TextEncoder().encode(htmlBody))
  );

  const altBoundary = createMimeBoundary('ALT');
  const altPart = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    plainBase64,
    `--${altBoundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    htmlBase64,
    `--${altBoundary}--`,
  ].join('\r\n');

  if (!attachments || attachments.length === 0) {
    return {
      contentTypeHeader: `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
      bodyContent: altPart,
    };
  }

  const totalSize = attachments.reduce((sum, a) => sum + (a.size || 0), 0);
  if (totalSize > MAX_TOTAL_ATTACHMENT_BYTES) {
    throw new GmailServiceError(
      'ATTACHMENT_TOO_LARGE',
      'Die Anhänge sind insgesamt größer als 18 MB. Bitte verkleinern oder aufteilen.'
    );
  }

  const mixedBoundary = createMimeBoundary('MIX');
  const attachmentParts = attachments.map((att) => {
    const safeName = sanitizeAttachmentFilename(att.filename);
    const encodedName = encodeRfc2047Header(safeName);
    const safeMime = sanitizeMimeType(att.mimeType);
    const cleanB64 = wrapBase64Lines(att.contentBase64);
    return [
      `--${mixedBoundary}`,
      `Content-Type: ${safeMime}; name="${encodedName}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${encodedName}"`,
      '',
      cleanB64,
    ].join('\r\n');
  });

  const mixedBody = [
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    '',
    altPart,
    ...attachmentParts,
    `--${mixedBoundary}--`,
  ].join('\r\n');

  return {
    contentTypeHeader: `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    bodyContent: mixedBody,
  };
}

function buildRawRfc2822Message(
  input: Omit<SendEmailInput, 'to'> & { to?: string },
  requireRecipient: boolean
): string {
  const toHeader = input.to ? parseAndValidateRecipients(input.to, 'Empfänger') : '';
  if (requireRecipient && !toHeader) {
    throw new GmailServiceError(
      'INVALID_RECIPIENT',
      'Bitte geben Sie mindestens eine gültige Empfänger-E-Mail-Adresse an.'
    );
  }

  let fromHeader = '';
  if (input.from) {
    try {
      fromHeader = parseAndValidateRecipients(input.from, 'Absender');
    } catch {
      fromHeader = '';
    }
  }

  const ccHeader = input.cc ? parseAndValidateRecipients(input.cc, 'CC') : '';
  const bccHeader = input.bcc ? parseAndValidateRecipients(input.bcc, 'BCC') : '';
  const replyToHeader = input.replyTo ? parseAndValidateRecipients(input.replyTo, 'Reply-To') : '';

  const fallbackSubj = requireRecipient ? 'Mitteilung' : 'Entwurf';
  const cleanSubject = stripHeaderControlChars(input.subject || fallbackSubj) || fallbackSubj;
  const encodedSubject = encodeRfc2047Header(cleanSubject);

  const inReplyToId = sanitizeMessageIdHeader(input.inReplyTo);
  const referencesHeader = sanitizeMessageIdHeader(input.references) || inReplyToId;

  const { contentTypeHeader, bodyContent } = buildMultipartMimeBody(
    input.body,
    input.attachments || []
  );

  const headers: string[] = [
    ...(fromHeader ? [`From: ${fromHeader}`] : []),
    ...(toHeader ? [`To: ${toHeader}`] : []),
    ...(ccHeader ? [`Cc: ${ccHeader}`] : []),
    ...(bccHeader ? [`Bcc: ${bccHeader}`] : []),
    ...(replyToHeader ? [`Reply-To: ${replyToHeader}`] : []),
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    contentTypeHeader,
    ...(inReplyToId ? [`In-Reply-To: ${inReplyToId}`] : []),
    ...(referencesHeader ? [`References: ${referencesHeader}`] : []),
  ];

  const rfc2822 = `${headers.join('\r\n')}\r\n\r\n${bodyContent}`;
  return encodeBase64UrlUtf8(rfc2822);
}

async function mapGmailErrorResponse(res: Response, fallbackMsg: string): Promise<GmailServiceError> {
  if (res.status === 401) {
    setAccessTokenInMemory(null);
    return new GmailServiceError(
      'TOKEN_EXPIRED',
      'Google-Sitzung abgelaufen. Bitte erneut mit Google Workspace verbinden.',
      401
    );
  }
  const errorData = await res.json().catch(() => ({}));
  const apiMessage = String(errorData?.error?.message || '');
  const apiReason = String(errorData?.error?.errors?.[0]?.reason || '');

  if (
    res.status === 403 &&
    /insufficient|permission|scope/i.test(`${apiMessage} ${apiReason}`)
  ) {
    return new GmailServiceError(
      'MISSING_SCOPE',
      'Fehlende Gmail-Berechtigung. Bitte verbinden Sie Google Workspace erneut und erlauben Sie den E-Mail-Versand.',
      403
    );
  }

  return new GmailServiceError(
    'API_ERROR',
    apiMessage || `${fallbackMsg} (Status ${res.status}).`,
    res.status
  );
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

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&auml;/g, 'ä')
    .replace(/&ouml;/g, 'ö')
    .replace(/&uuml;/g, 'ü')
    .replace(/&Auml;/g, 'Ä')
    .replace(/&Ouml;/g, 'Ö')
    .replace(/&Uuml;/g, 'Ü')
    .replace(/&szlig;/g, 'ß')
    .replace(/&euro;/gi, '€')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
    });
}

function collectAttachmentNames(payload: any, acc: string[] = []): string[] {
  if (!payload) return acc;
  if (payload.filename && payload.body?.attachmentId) {
    acc.push(String(payload.filename));
  }
  if (Array.isArray(payload.parts)) {
    for (const child of payload.parts) {
      collectAttachmentNames(child, acc);
    }
  }
  return acc;
}

const extractEmailBody = (payload: any, fallbackSnippet = ''): string => {
  if (!payload) return decodeHtmlEntities(fallbackSnippet);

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
  if (plain) return plain.replace(/\r\n/g, '\n').trim();

  const html = findPart(payload, 'text/html');
  if (html) {
    const cleaned = html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ' ');
    return decodeHtmlEntities(cleaned)
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n')
      .trim();
  }

  return decodeHtmlEntities(fallbackSnippet);
};

export function extractEmailAddress(raw: string): string {
  const match = String(raw || '').match(/([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)/);
  return match ? match[1].trim() : '';
}

export function extractRecentContacts(
  emails: EmailMessage[],
  ownEmail?: string | null
): EmailContactSuggestion[] {
  const seen = new Map<string, EmailContactSuggestion>();

  const addCandidate = (rawName: string, rawAddr: string) => {
    const email = extractEmailAddress(rawAddr).toLowerCase();
    if (!email || !SIMPLE_EMAIL_REGEX.test(email)) return;
    if (/no-?reply|noreply|mailer-daemon|notification/i.test(email)) return;
    if (seen.has(email)) return;
    const cleanName = stripHeaderControlChars(rawName.replace(/<[^>]+>/g, '').replace(/"/g, '')) || email.split('@')[0];
    seen.set(email, {
      name: cleanName,
      email,
      label: cleanName && cleanName.toLowerCase() !== email ? `${cleanName} (${email})` : email,
    });
  };

  for (const m of emails || []) {
    if (m.isSent) {
      for (const part of `${m.to || ''},${m.cc || ''}`.split(/[;,]+/)) {
        addCandidate(part, part);
      }
    } else {
      addCandidate(m.senderName || '', m.from || '');
      if (m.to) {
        for (const part of m.to.split(/[;,]+/)) {
          addCandidate(part, part);
        }
      }
    }
  }
  if (ownEmail) {
    addCandidate('Eigene E-Mail', ownEmail);
  }

  return Array.from(seen.values()).slice(0, 25);
}

export function resolveContactEmailByName(
  nameOrQuery: string,
  emails: EmailMessage[],
  ownEmail?: string | null
): string | null {
  const raw = stripHeaderControlChars(nameOrQuery);
  if (!raw) return null;
  const direct = extractEmailAddress(raw);
  if (direct && SIMPLE_EMAIL_REGEX.test(direct)) return direct;

  const q = raw.toLowerCase();
  if (/^(?:mich|mir|selbst|meine\s+e-?mail)$/i.test(q) && ownEmail) {
    return ownEmail;
  }

  const contacts = extractRecentContacts(emails, ownEmail);
  const exactName = contacts.find((c) => c.name.toLowerCase() === q);
  if (exactName) return exactName.email;

  const partial = contacts.find(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.email.toLowerCase().startsWith(q)
  );
  return partial ? partial.email : null;
}

export function findMatchingEmailForReply(
  query: string,
  emails: EmailMessage[]
): EmailMessage | null {
  if (!emails.length) return null;
  const clean = stripHeaderControlChars(query).toLowerCase();
  const explicitAddr = extractEmailAddress(clean).toLowerCase();
  if (explicitAddr) {
    const byAddr = emails.find(
      (e) =>
        !e.isSent &&
        (e.from.toLowerCase().includes(explicitAddr) ||
          extractEmailAddress(e.from).toLowerCase() === explicitAddr)
    );
    if (byAddr) return byAddr;
  }

  const cleanedTokens = clean
    .replace(
      /\b(?:antworte|beantworte|antwort|reagiere|schreib(?:e)?|zurück|auf|die|der|den|eine|einer|letzte|neueste|aktuelle|e-?mail|mail|nachricht|von|an|mit|wegen|über|betreff)\b/gi,
      ' '
    )
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (cleanedTokens.length === 0) {
    return emails.find((e) => !e.isSent) || emails[0] || null;
  }

  let best: { email: EmailMessage; score: number } | null = null;
  for (const e of emails) {
    if (e.isSent) continue;
    const haystack = `${e.senderName} ${e.from} ${e.subject} ${e.snippet}`.toLowerCase();
    let score = 0;
    for (const token of cleanedTokens) {
      if (e.senderName.toLowerCase().includes(token)) score += 4;
      else if (e.from.toLowerCase().includes(token)) score += 3;
      else if (e.subject.toLowerCase().includes(token)) score += 2;
      else if (haystack.includes(token)) score += 1;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { email: e, score };
    }
  }
  return best ? best.email : null;
}

async function fetchGmailMessagesByQuery(
  token: string,
  query: string,
  maxResults: number,
  isSent = false
): Promise<EmailMessage[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=${encodeURIComponent(query)}`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );

  if (!listRes.ok) {
    throw await mapGmailErrorResponse(listRes, 'Fehler beim Abrufen der E-Mails');
  }

  const listData = await listRes.json();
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
      const cc = getHeader('cc') || '';
      const messageIdHeader = getHeader('message-id') || '';
      const isUnread = !isSent && Boolean(data.labelIds?.includes('UNREAD'));
      const bodyText = extractEmailBody(data.payload, data.snippet || '');
      const attachmentNames = collectAttachmentNames(data.payload);

      return {
        id: data.id,
        threadId: data.threadId,
        messageIdHeader,
        subject: decodeHtmlEntities(subject),
        from: fromRaw,
        senderName,
        to,
        cc,
        date,
        snippet: decodeHtmlEntities(data.snippet || ''),
        bodyText: bodyText.slice(0, 8000),
        isUnread,
        isSent,
        hasAttachments: attachmentNames.length > 0,
        attachmentNames: attachmentNames.slice(0, 10),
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
}

export const listEmails = async (maxResults = 15): Promise<EmailMessage[]> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GmailServiceError(
      'NOT_AUTHENTICATED',
      'Nicht authentifiziert. Bitte melden Sie sich bei Google Workspace an.'
    );
  }

  let inbox = await fetchGmailMessagesByQuery(token, 'in:inbox', maxResults, false);
  if (inbox.length === 0) {
    inbox = await fetchGmailMessagesByQuery(token, '-in:trash -in:spam', maxResults, false);
  }
  return inbox;
};

export const listSentEmails = async (maxResults = 12): Promise<EmailMessage[]> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GmailServiceError(
      'NOT_AUTHENTICATED',
      'Nicht authentifiziert. Bitte melden Sie sich bei Google Workspace an.'
    );
  }
  return fetchGmailMessagesByQuery(token, 'in:sent', maxResults, true);
};

// Send an email via Gmail API with safe RFC 2822 / multipart MIME (HTML + plain + optional attachments)
export const sendEmail = async (input: SendEmailInput): Promise<{ id: string; threadId?: string }> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GmailServiceError(
      'NOT_AUTHENTICATED',
      'Nicht authentifiziert. Bitte melden Sie sich bei Google Workspace an.'
    );
  }

  const raw = buildRawRfc2822Message(input, true);
  const payload: Record<string, string> = { raw };
  if (input.threadId) {
    payload.threadId = stripHeaderControlChars(input.threadId);
  }

  let lastErr: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        return await res.json();
      }
      if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 650));
        continue;
      }
      throw await mapGmailErrorResponse(res, 'Fehler beim Senden der E-Mail');
    } catch (err: any) {
      lastErr = err;
      if (err instanceof GmailServiceError || attempt === 1) throw err;
      await new Promise((r) => setTimeout(r, 650));
    }
  }
  throw lastErr || new GmailServiceError('API_ERROR', 'Fehler beim Senden der E-Mail.');
};

// Save an email (including optional attachments) as a real Gmail Draft
export const saveEmailDraft = async (
  input: Omit<SendEmailInput, 'to'> & { to?: string }
): Promise<{ id: string; message?: { id: string; threadId?: string } }> => {
  const token = await getAccessToken();
  if (!token) {
    throw new GmailServiceError(
      'NOT_AUTHENTICATED',
      'Nicht authentifiziert. Bitte melden Sie sich bei Google Workspace an.'
    );
  }

  const raw = buildRawRfc2822Message(input, false);
  const messagePayload: Record<string, string> = { raw };
  if (input.threadId) {
    messagePayload.threadId = stripHeaderControlChars(input.threadId);
  }

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: messagePayload }),
  });

  if (!res.ok) {
    throw await mapGmailErrorResponse(res, 'Entwurf konnte nicht in Gmail gespeichert werden');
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
  if (!token) throw new GmailServiceError('NOT_AUTHENTICATED', 'Nicht authentifiziert.');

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
  if (!res.ok) {
    throw await mapGmailErrorResponse(res, 'E-Mail konnte nicht als ungelesen markiert werden');
  }
};

export const archiveEmail = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new GmailServiceError('NOT_AUTHENTICATED', 'Nicht authentifiziert.');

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
  if (!res.ok) {
    throw await mapGmailErrorResponse(res, 'E-Mail konnte nicht archiviert werden');
  }
};

export const trashEmail = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new GmailServiceError('NOT_AUTHENTICATED', 'Nicht authentifiziert.');

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/trash`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!res.ok && res.status !== 404) {
    throw await mapGmailErrorResponse(res, 'E-Mail konnte nicht in den Papierkorb verschoben werden');
  }
};

export const untrashEmail = async (messageId: string): Promise<void> => {
  const token = await getAccessToken();
  if (!token) throw new GmailServiceError('NOT_AUTHENTICATED', 'Nicht authentifiziert.');

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}/untrash`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!res.ok) {
    throw await mapGmailErrorResponse(res, 'E-Mail konnte nicht wiederhergestellt werden');
  }
};

export function findMatchingEmails(
  query: string,
  emails: EmailMessage[],
  opts?: {
    emailId?: string;
    sender?: string;
    subject?: string;
    category?: string;
    unreadOnly?: boolean;
    readOnly?: boolean;
    bulk?: boolean;
  }
): EmailMessage[] {
  if (!emails.length) return [];

  if (opts?.emailId) {
    const exact = emails.find((e) => e.id === opts.emailId);
    if (exact) return [exact];
  }

  let pool = emails.slice();
  if (opts?.unreadOnly) {
    pool = pool.filter((e) => e.isUnread);
  }
  if (opts?.readOnly) {
    pool = pool.filter((e) => !e.isUnread);
  }
  if (opts?.category) {
    const cat = opts.category.toLowerCase();
    const catMatches = pool.filter((e) => (e.category || '').toLowerCase() === cat);
    if (catMatches.length > 0) {
      pool = catMatches;
    } else if (cat === 'newsletter') {
      pool = pool.filter((e) =>
        /newsletter|unsubscribe|abmelden|marketing|angebot|rabatt|deal|werbung/i.test(
          `${e.subject} ${e.from} ${e.snippet}`
        )
      );
    } else if (cat === 'spam') {
      pool = pool.filter((e) =>
        /spam|gewinn|lottery|werbung|promo/i.test(`${e.subject} ${e.from} ${e.snippet}`)
      );
    }
  }

  const rawSearch = [query, opts?.sender, opts?.subject].filter(Boolean).join(' ').trim().toLowerCase();
  const explicitAddr = extractEmailAddress(rawSearch).toLowerCase();

  if (explicitAddr) {
    const byAddr = pool.filter(
      (e) =>
        e.from.toLowerCase().includes(explicitAddr) ||
        e.to.toLowerCase().includes(explicitAddr) ||
        extractEmailAddress(e.from).toLowerCase() === explicitAddr
    );
    if (byAddr.length > 0) {
      return opts?.bulk ? byAddr : [byAddr[0]];
    }
  }

  const cleanedTokens = rawSearch
    .replace(
      /(?:^|[\s,.;:!?])(?:lösch(?:e|en)?|loesch(?:e|en)?|entfern(?:e|en)?|archivier(?:e|en)?|papierkorb|alle|all|die|der|den|das|eine|einer|einem|letzte|neueste|aktuelle|e-?mails?|mails?|nachricht(?:en)?|von|an|mit|betreff|über|wegen|aus|dem|posteingang|bitte|mal|mir|sofort|gleich)(?=$|[\s,.;:!?])/gi,
      ' '
    )
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  if (cleanedTokens.length === 0) {
    if (opts?.bulk && (opts.category || opts.unreadOnly || opts.readOnly)) {
      return pool;
    }
    return pool.slice(0, 1);
  }

  const scored = pool
    .map((e) => {
      const haystack = `${e.senderName} ${e.from} ${e.to} ${e.subject} ${e.snippet}`.toLowerCase();
      let score = 0;
      for (const token of cleanedTokens) {
        if (e.senderName.toLowerCase().includes(token)) score += 5;
        else if (e.from.toLowerCase().includes(token)) score += 4;
        else if (e.subject.toLowerCase().includes(token)) score += 3;
        else if (haystack.includes(token)) score += 1;
      }
      return { email: e, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) return [];
  if (opts?.bulk) return scored.map((s) => s.email);
  return [scored[0].email];
}
