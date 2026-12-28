import { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  limit,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { GeneratedWebsite } from '../components/WebsiteStudioModal';

export interface ChatMessage {
  id: string;
  sender: 'user' | 'jarvis';
  text: string;
  timestamp: string;
  website?: GeneratedWebsite;
  actions?: Array<{
    type: string;
    title: string;
    description?: string;
    payload?: any;
  }>;
  sources?: Array<{
    title: string;
    uri: string;
  }>;
}

// Volumetric bounds strictly synced with firebase-blueprint.json & firestore.rules
const MAX_ID_LEN = 128;
const MAX_TITLE_LEN = 140;
const MAX_PREVIEW_LEN = 240;
const MAX_SEARCH_TEXT_LEN = 20000;
const MAX_MESSAGE_TEXT_LEN = 16000;
const MAX_WEBSITE_TITLE_LEN = 140;
const MAX_WEBSITE_SUMMARY_LEN = 500;
const MAX_WEBSITE_HTML_LEN = 250000;

const LOCAL_CHATS_STORAGE_KEY = 'jarvis_local_chat_sessions_v1';

export interface ChatSession {
  id: string;
  ownerId: string;
  title: string;
  preview: string;
  searchText: string;
  messageCount: number;
  updatedAtMs: number;
  createdAtMs: number;
}

interface LocalStoredChat {
  session: ChatSession;
  messages: ChatMessage[];
}

export const INITIAL_JARVIS_GREETING =
  'Systeme sind online. Ich höre zu und bin bereit für Ihre Anfragen oder neue Website-Projekte.';

const utf8Encoder = new TextEncoder();

export function getUtf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).length;
}

/**
 * Truncates a string so its UTF-8 byte length never exceeds maxBytes
 * (Firestore Security Rules' `.size()` checks UTF-8 bytes, not JS UTF-16 `.length`)
 * and avoids splitting UTF-16 surrogate pairs.
 */
export function truncateUtf8Bytes(raw: string, maxBytes: number): string {
  const value = String(raw || '');
  if (maxBytes <= 0 || !value) return '';
  if (value.length * 4 <= maxBytes) return value;
  if (utf8Encoder.encode(value).length <= maxBytes) return value;

  let low = 0;
  let high = value.length;
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (utf8Encoder.encode(value.slice(0, mid)).length <= maxBytes) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  let cut = low;
  // Avoid cutting inside a UTF-16 surrogate pair
  if (cut > 0 && cut < value.length) {
    const code = value.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) {
      cut -= 1;
    }
  }
  return value.slice(0, cut);
}

export function sanitizeDocId(raw: string, fallbackPrefix = 'item'): string {
  const cleaned = (raw || '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, MAX_ID_LEN);
  if (!cleaned) {
    return `${fallbackPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }
  return cleaned;
}

export function createNewChatId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createUniqueMessageId(prefix = 'msg'): string {
  return `${sanitizeDocId(prefix, 'msg')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createInitialGreetingMessage(): ChatMessage {
  return {
    id: createUniqueMessageId('init'),
    sender: 'jarvis',
    text: INITIAL_JARVIS_GREETING,
    timestamp: new Date().toISOString(),
  };
}

export function deriveChatTitle(messages: ChatMessage[]): string {
  const firstUserMsg = messages.find(
    (m) => m.sender === 'user' && typeof m.text === 'string' && m.text.trim().length > 0
  );
  if (!firstUserMsg) return 'Neuer Chat';
  const normalized = firstUserMsg.text.replace(/\s+/g, ' ').trim();
  const short = normalized.length <= 54 ? normalized : `${normalized.slice(0, 51).trim()}...`;
  return truncateUtf8Bytes(short, MAX_TITLE_LEN).trim() || 'Neuer Chat';
}

export function deriveChatPreview(messages: ChatMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const txt = (messages[i]?.text || '').replace(/\s+/g, ' ').trim();
    if (txt) {
      return truncateUtf8Bytes(txt, MAX_PREVIEW_LEN);
    }
  }
  return '';
}

export function deriveSearchText(title: string, messages: ChatMessage[]): string {
  const joined = [
    title,
    ...messages.map((m) => `${m.text || ''} ${m.website?.title || ''}`.trim()),
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return truncateUtf8Bytes(joined, MAX_SEARCH_TEXT_LEN);
}

function toMillis(val: any, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val.toMillis === 'function') return val.toMillis();
  if (val && typeof val.seconds === 'number') return val.seconds * 1000;
  return fallback;
}

export function buildLocalSessionFromMessages(
  chatId: string,
  ownerId: string,
  messages: ChatMessage[],
  existingCreatedAtMs?: number
): ChatSession {
  const now = Date.now();
  const title = truncateUtf8Bytes(deriveChatTitle(messages), MAX_TITLE_LEN).trim() || 'Neuer Chat';
  const preview = truncateUtf8Bytes(deriveChatPreview(messages), MAX_PREVIEW_LEN);
  const searchText = deriveSearchText(title, messages);
  return {
    id: sanitizeDocId(chatId, 'chat'),
    ownerId: ownerId || 'local',
    title,
    preview,
    searchText,
    messageCount: messages.length,
    createdAtMs: existingCreatedAtMs || now,
    updatedAtMs: now,
  };
}

// --- LOCAL FALLBACK STORAGE (When User is Signed Out) ---

export function loadLocalChats(): LocalStoredChat[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CHATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item?.session?.id && Array.isArray(item?.messages))
      .sort((a, b) => (b.session.updatedAtMs || 0) - (a.session.updatedAtMs || 0));
  } catch {
    return [];
  }
}

function stripPayloadForStorage(html: string): string {
  return String(html || '')
    .replace(/\n?<!--\s*JARVIS_EXTENDED_PAYLOAD[\s\S]*?JARVIS_EXTENDED_PAYLOAD_END\s*-->/g, '')
    .trim();
}

export function saveLocalChat(chatId: string, messages: ChatMessage[]): LocalStoredChat[] {
  if (typeof window === 'undefined') return [];
  const all = loadLocalChats();
  const existingIdx = all.findIndex((c) => c.session.id === chatId);
  const existingCreatedAt = existingIdx >= 0 ? all[existingIdx].session.createdAtMs : Date.now();
  const session = buildLocalSessionFromMessages(chatId, 'local', messages, existingCreatedAt);

  // Strip extended payload padding for localStorage persistence so large 10 MB sites never overflow quota
  const storageMessages = messages.map((m) =>
    m.website?.html && m.website.html.length > MAX_WEBSITE_HTML_LEN
      ? {
          ...m,
          website: {
            ...m.website,
            html: truncateUtf8Bytes(stripPayloadForStorage(m.website.html), MAX_WEBSITE_HTML_LEN),
          },
        }
      : m
  );

  const entry: LocalStoredChat = { session, messages: storageMessages };
  const next = existingIdx >= 0
    ? all.map((c, idx) => (idx === existingIdx ? entry : c))
    : [entry, ...all];
  const sorted = next
    .sort((a, b) => b.session.updatedAtMs - a.session.updatedAtMs)
    .slice(0, 40);

  try {
    window.localStorage.setItem(LOCAL_CHATS_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Compact website HTML in older chats if localStorage approaches quota
    try {
      const compacted = sorted.map((c, i) =>
        i === 0
          ? c
          : {
              ...c,
              messages: c.messages.map((m) =>
                m.website ? { ...m, website: undefined } : m
              ),
            }
      );
      window.localStorage.setItem(LOCAL_CHATS_STORAGE_KEY, JSON.stringify(compacted));
    } catch {
      // Ignore unrecoverable quota error
    }
  }
  return sorted;
}

export function deleteLocalChat(chatId: string): LocalStoredChat[] {
  const next = loadLocalChats().filter((c) => c.session.id !== chatId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCAL_CHATS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function deleteAllLocalChats(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LOCAL_CHATS_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

// --- FIRESTORE ACCOUNT-SYNCED CHAT HISTORY ---

const ensuredProfileUids = new Set<string>();
const inFlightProfileSyncs = new Map<string, Promise<void>>();
const chatWriteQueues = new Map<string, Promise<void>>();

export function resetChatHistorySyncCache(uid?: string): void {
  if (uid) {
    const safeUid = sanitizeDocId(uid, 'user');
    ensuredProfileUids.delete(safeUid);
  } else {
    ensuredProfileUids.clear();
  }
}

export async function ensureUserProfile(user: User): Promise<void> {
  if (!user?.uid) return;
  const uid = sanitizeDocId(user.uid, 'user');
  if (ensuredProfileUids.has(uid)) return;

  const existingInFlight = inFlightProfileSyncs.get(uid);
  if (existingInFlight) {
    return existingInFlight;
  }

  const syncPromise = (async () => {
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);

    try {
      const snap = await getDoc(userRef);
      const email = truncateUtf8Bytes(user.email || '', 320);
      const displayName =
        truncateUtf8Bytes(user.displayName || email.split('@')[0] || 'Nutzer', 120).trim() ||
        'Nutzer';
      const photoURL = user.photoURL ? truncateUtf8Bytes(user.photoURL, 500) : '';

      if (!snap.exists()) {
        await setDoc(userRef, {
          uid,
          email,
          displayName,
          ...(photoURL ? { photoURL } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(userRef, {
          email,
          displayName,
          ...(photoURL ? { photoURL } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      ensuredProfileUids.add(uid);
    } catch (error) {
      ensuredProfileUids.delete(uid);
      handleFirestoreError(error, OperationType.WRITE, userPath);
    } finally {
      inFlightProfileSyncs.delete(uid);
    }
  })();

  inFlightProfileSyncs.set(uid, syncPromise);
  return syncPromise;
}

export function subscribeUserChats(
  uid: string,
  onChats: (chats: ChatSession[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeUid = sanitizeDocId(uid, 'user');
  const chatsPath = `users/${safeUid}/chats`;
  const q = query(
    collection(db, 'users', safeUid, 'chats'),
    where('ownerId', '==', safeUid),
    limit(100)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: ChatSession[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          ownerId: String(data.ownerId || safeUid),
          title: String(data.title || 'Neuer Chat'),
          preview: String(data.preview || ''),
          searchText: String(data.searchText || ''),
          messageCount: Number(data.messageCount || 0),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      });
      list.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onChats(list);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, chatsPath);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function loadAccountChatMessages(
  uid: string,
  chatId: string
): Promise<ChatMessage[]> {
  const safeUid = sanitizeDocId(uid, 'user');
  const safeChatId = sanitizeDocId(chatId, 'chat');
  const path = `users/${safeUid}/chats/${safeChatId}/messages`;

  try {
    const q = query(
      collection(db, 'users', safeUid, 'chats', safeChatId, 'messages'),
      where('ownerId', '==', safeUid)
    );
    const snap = await getDocs(q);

    const records = snap.docs.map((d) => {
      const data = d.data();
      const hasWebsite = Boolean(data.websiteHtml && String(data.websiteHtml).trim());
      const msg: ChatMessage = {
        id: String(data.id || d.id),
        sender: data.sender === 'user' ? 'user' : 'jarvis',
        text: String(data.text || ''),
        timestamp: String(data.timestamp || new Date().toISOString()),
        ...(hasWebsite
          ? {
              website: {
                id: String(data.websiteId || `site-${d.id}`),
                title: String(data.websiteTitle || 'Interaktive Website'),
                summary: String(data.websiteSummary || ''),
                html: String(data.websiteHtml || ''),
                createdAt: String(data.timestamp || new Date().toISOString()),
              },
            }
          : {}),
      };
      return {
        orderIndex: Number(data.orderIndex ?? 0),
        msg,
      };
    });

    records.sort((a, b) => a.orderIndex - b.orderIndex);
    return records.map((r) => r.msg);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function performSaveAccountChat(
  user: User,
  safeUid: string,
  safeChatId: string,
  messages: ChatMessage[]
): Promise<void> {
  const chatPath = `users/${safeUid}/chats/${safeChatId}`;

  await ensureUserProfile(user);

  const boundedMessages = messages.slice(-200);
  const title = truncateUtf8Bytes(deriveChatTitle(boundedMessages), MAX_TITLE_LEN).trim() || 'Neuer Chat';
  const preview = truncateUtf8Bytes(deriveChatPreview(boundedMessages), MAX_PREVIEW_LEN);
  const searchText = deriveSearchText(title, boundedMessages);

  try {
    const chatRef = doc(db, 'users', safeUid, 'chats', safeChatId);
    const existingSnap = await getDoc(chatRef);
    const batch = writeBatch(db);
    const chatExists = existingSnap.exists();

    if (!chatExists) {
      batch.set(chatRef, {
        id: safeChatId,
        ownerId: safeUid,
        title,
        preview,
        searchText,
        messageCount: boundedMessages.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(chatRef, {
        title,
        preview,
        searchText,
        messageCount: boundedMessages.length,
        updatedAt: serverTimestamp(),
      });
    }

    // Only query existing messages when the parent chat already exists
    const existingMsgsById = new Map<string, Record<string, any>>();
    if (chatExists) {
      const existingMsgsSnap = await getDocs(
        query(
          collection(db, 'users', safeUid, 'chats', safeChatId, 'messages'),
          where('ownerId', '==', safeUid)
        )
      );
      existingMsgsSnap.docs.forEach((d) => {
        existingMsgsById.set(d.id, d.data());
      });
    }

    const seenInBatch = new Set<string>();
    boundedMessages.forEach((m, idx) => {
      const safeMsgId = sanitizeDocId(m.id, 'msg');
      if (seenInBatch.has(safeMsgId)) return;
      seenInBatch.add(safeMsgId);

      const msgRef = doc(db, 'users', safeUid, 'chats', safeChatId, 'messages', safeMsgId);
      const safeText = truncateUtf8Bytes(String(m.text || ''), MAX_MESSAGE_TEXT_LEN);
      const rawTimestamp = String(m.timestamp || '').trim() || new Date().toISOString();
      const safeTimestamp = truncateUtf8Bytes(rawTimestamp, 64) || new Date().toISOString();

      const hasWebsite = Boolean(m.website && m.website.html);
      const safeWebsiteId = hasWebsite
        ? sanitizeDocId(m.website!.id || `site-${safeMsgId}`, 'site')
        : undefined;
      const safeWebsiteTitle = hasWebsite
        ? truncateUtf8Bytes(String(m.website!.title || 'Website'), MAX_WEBSITE_TITLE_LEN)
        : undefined;
      const safeWebsiteSummary = hasWebsite
        ? truncateUtf8Bytes(String(m.website!.summary || ''), MAX_WEBSITE_SUMMARY_LEN)
        : undefined;
      const safeWebsiteHtml = hasWebsite
        ? truncateUtf8Bytes(stripPayloadForStorage(String(m.website!.html)), MAX_WEBSITE_HTML_LEN)
        : undefined;

      const existingMsg = existingMsgsById.get(safeMsgId);
      if (!existingMsg) {
        const docPayload: Record<string, any> = {
          id: safeMsgId,
          chatId: safeChatId,
          ownerId: safeUid,
          sender: m.sender === 'user' ? 'user' : 'jarvis',
          text: safeText,
          timestamp: safeTimestamp,
          orderIndex: idx,
          createdAt: serverTimestamp(),
        };

        if (hasWebsite) {
          docPayload.websiteId = safeWebsiteId;
          docPayload.websiteTitle = safeWebsiteTitle;
          docPayload.websiteSummary = safeWebsiteSummary;
          docPayload.websiteHtml = safeWebsiteHtml;
        }

        batch.set(msgRef, docPayload);
      } else {
        // Update only allowed mutable fields without touching createdAt/id/chatId/ownerId
        const updates: Record<string, any> = {};
        if (String(existingMsg.text ?? '') !== safeText) {
          updates.text = safeText;
        }
        if (hasWebsite) {
          if (existingMsg.websiteId !== safeWebsiteId) updates.websiteId = safeWebsiteId;
          if (existingMsg.websiteTitle !== safeWebsiteTitle) updates.websiteTitle = safeWebsiteTitle;
          if (existingMsg.websiteSummary !== safeWebsiteSummary) {
            updates.websiteSummary = safeWebsiteSummary;
          }
          if (existingMsg.websiteHtml !== safeWebsiteHtml) updates.websiteHtml = safeWebsiteHtml;
        }
        if (Object.keys(updates).length > 0) {
          batch.update(msgRef, updates);
        }
      }
    });

    await batch.commit();
  } catch (error) {
    // If parent user doc check somehow drifted, allow re-verification on next attempt
    ensuredProfileUids.delete(safeUid);
    handleFirestoreError(error, OperationType.WRITE, chatPath);
  }
}

export async function saveAccountChat(
  user: User,
  chatId: string,
  messages: ChatMessage[]
): Promise<void> {
  if (!user?.uid) return;
  const safeUid = sanitizeDocId(user.uid, 'user');
  const safeChatId = sanitizeDocId(chatId, 'chat');
  const queueKey = `${safeUid}:${safeChatId}`;

  const previous = chatWriteQueues.get(queueKey) ?? Promise.resolve();
  const next = previous
    .catch(() => {})
    .then(() => performSaveAccountChat(user, safeUid, safeChatId, messages));

  chatWriteQueues.set(queueKey, next);
  try {
    await next;
  } finally {
    if (chatWriteQueues.get(queueKey) === next) {
      chatWriteQueues.delete(queueKey);
    }
  }
}

export async function deleteAccountChat(uid: string, chatId: string): Promise<void> {
  if (!uid || !chatId) return;
  const safeUid = sanitizeDocId(uid, 'user');
  const safeChatId = sanitizeDocId(chatId, 'chat');
  const chatPath = `users/${safeUid}/chats/${safeChatId}`;
  const queueKey = `${safeUid}:${safeChatId}`;

  // Wait for any pending save on this chat before deleting it
  const pendingSave = chatWriteQueues.get(queueKey);
  if (pendingSave) {
    await pendingSave.catch(() => {});
  }

  try {
    const chatRef = doc(db, 'users', safeUid, 'chats', safeChatId);
    const [chatSnap, msgsSnap] = await Promise.all([
      getDoc(chatRef),
      getDocs(
        query(
          collection(db, 'users', safeUid, 'chats', safeChatId, 'messages'),
          where('ownerId', '==', safeUid)
        )
      ),
    ]);

    const refs = msgsSnap.docs.map((d) => d.ref);
    for (let i = 0; i < refs.length; i += 400) {
      const chunk = refs.slice(i, i + 400);
      const batch = writeBatch(db);
      chunk.forEach((ref) => batch.delete(ref));
      if (i + 400 >= refs.length && chatSnap.exists()) {
        batch.delete(chatRef);
      }
      await batch.commit();
    }

    if (refs.length === 0 && chatSnap.exists()) {
      const batch = writeBatch(db);
      batch.delete(chatRef);
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, chatPath);
  }
}
