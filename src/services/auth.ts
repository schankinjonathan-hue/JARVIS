import {
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import { auth } from './firebase';

export { auth };

export const SCOPES = [
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/chat.spaces',
  'https://www.googleapis.com/auth/chat.spaces.create',
  'https://www.googleapis.com/auth/chat.spaces.readonly',
  'https://www.googleapis.com/auth/chat.messages',
  'https://www.googleapis.com/auth/chat.messages.create',
  'https://www.googleapis.com/auth/chat.messages.readonly',
  'https://www.googleapis.com/auth/chat.messages.reactions',
  'https://www.googleapis.com/auth/chat.messages.reactions.create',
  'https://www.googleapis.com/auth/chat.messages.reactions.readonly',
  'https://www.googleapis.com/auth/chat.memberships',
  'https://www.googleapis.com/auth/chat.memberships.readonly',
  'https://www.googleapis.com/auth/chat.delete',
  'https://www.googleapis.com/auth/chat.users.readstate',
  'https://www.googleapis.com/auth/chat.users.readstate.readonly',
  'https://www.googleapis.com/auth/chat.users.sections',
  'https://www.googleapis.com/auth/chat.users.sections.readonly',
  'https://www.googleapis.com/auth/chat.users.spacesettings',
  'https://www.googleapis.com/auth/chat.customemojis',
  'https://www.googleapis.com/auth/chat.customemojis.readonly',
  'https://www.googleapis.com/auth/chat.admin.spaces.readonly',
  'https://www.googleapis.com/auth/chat.admin.memberships.readonly',
];

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

const ACCESS_TOKEN_KEY = 'jarvis_google_access_token';
const ACCESS_TOKEN_META_KEY = 'jarvis_google_access_token_meta';
const TOKEN_MAX_AGE_MS = 55 * 60 * 1000;

function readStoredAccessToken(): string | null {
  try {
    const sess = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (sess) return sess;
  } catch {
    // ignore
  }
  try {
    const raw = localStorage.getItem(ACCESS_TOKEN_META_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed.token === 'string' &&
      parsed.token &&
      typeof parsed.savedAt === 'number' &&
      Date.now() - parsed.savedAt < TOKEN_MAX_AGE_MS
    ) {
      return parsed.token;
    }
    localStorage.removeItem(ACCESS_TOKEN_META_KEY);
  } catch {
    // ignore
  }
  return null;
}

let cachedAccessToken: string | null = readStoredAccessToken();

const tokenListeners = new Set<(token: string | null) => void>();

export const subscribeWorkspaceToken = (cb: (token: string | null) => void): (() => void) => {
  tokenListeners.add(cb);
  return () => {
    tokenListeners.delete(cb);
  };
};

/**
 * Observes Firebase Auth identity independently from Workspace OAuth token lifetime
 * so the user's J.A.R.V.I.S. account and Firestore chat history stay signed in across browser restarts.
 */
export const initAuth = (
  onAuthChange: (user: User | null, workspaceToken: string | null) => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      const token = await getAccessToken();
      onAuthChange(user, token);
    } else {
      setAccessTokenInMemory(null);
      onAuthChange(null, null);
    }
  });
};

export const googleSignIn = async (): Promise<{
  user: User;
  accessToken: string | null;
} | null> => {
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken || null;
  if (token) {
    setAccessTokenInMemory(token);
  }
  return { user: result.user, accessToken: token };
};

export const getAccessToken = async (): Promise<string | null> => {
  if (cachedAccessToken) return cachedAccessToken;
  const stored = readStoredAccessToken();
  if (stored) {
    cachedAccessToken = stored;
    return stored;
  }
  return null;
};

export const setAccessTokenInMemory = (token: string | null) => {
  cachedAccessToken = token;
  try {
    if (token) {
      sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
      localStorage.setItem(
        ACCESS_TOKEN_META_KEY,
        JSON.stringify({ token, savedAt: Date.now() })
      );
    } else {
      sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      localStorage.removeItem(ACCESS_TOKEN_META_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  tokenListeners.forEach((cb) => cb(token));
};

export const logout = async () => {
  await auth.signOut();
  setAccessTokenInMemory(null);
};
