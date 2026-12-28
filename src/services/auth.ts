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

const LEGACY_ACCESS_TOKEN_KEY = 'jarvis_google_access_token';
const LEGACY_ACCESS_TOKEN_META_KEY = 'jarvis_google_access_token_meta';

function clearLegacyStoredTokens(): void {
  try {
    sessionStorage.removeItem(LEGACY_ACCESS_TOKEN_KEY);
    localStorage.removeItem(LEGACY_ACCESS_TOKEN_META_KEY);
  } catch {
    // ignore storage access errors
  }
}

clearLegacyStoredTokens();

// Strictly in-memory OAuth access token cache (never stored in Web Storage)
let cachedAccessToken: string | null = null;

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
  return cachedAccessToken;
};

export const setAccessTokenInMemory = (token: string | null) => {
  cachedAccessToken = token;
  clearLegacyStoredTokens();
  tokenListeners.forEach((cb) => cb(token));
};

export const logout = async () => {
  await auth.signOut();
  setAccessTokenInMemory(null);
};
