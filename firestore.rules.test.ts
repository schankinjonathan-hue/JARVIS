/**
 * Payload-First Security TDD Test Suite for J.A.R.V.I.S. Account Chat History
 * Verifies all "Dirty Dozen" payloads fail against hardened Firestore rules.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Read',
    path: '/users/userA/chats/chat1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User Chat Hijack (IDOR)',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userB', email_verified: true },
    payload: { id: 'chat1', ownerId: 'userB', title: 'Hijack', preview: '', searchText: '', messageCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Owner Spoofing on Own Path',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'chat1', ownerId: 'userB', title: 'Spoof', preview: '', searchText: '', messageCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / Ghost Field Injection',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'chat1', ownerId: 'userA', title: 'Ghost', preview: '', searchText: '', messageCount: 0, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified Email Write',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { id: 'chat1', ownerId: 'userA', title: 'Unverified', preview: '', searchText: '', messageCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning Path Traversal',
    path: '/users/userA/chats/bad$id.with.dots',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'bad$id.with.dots', ownerId: 'userA', title: 'Poison', preview: '', searchText: '', messageCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Title Length Exhaustion (>140 chars)',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'chat1', ownerId: 'userA', title: 'A'.repeat(500), preview: '', searchText: '', messageCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Timestamp Forgery',
    path: '/users/userA/chats/chat1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'chat1', ownerId: 'userA', title: 'TimeSpoof', preview: '', searchText: '', messageCount: 0, createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Field Mutation',
    path: '/users/userA/chats/chat1',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', title: 'Updated' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Orphaned Message Creation',
    path: '/users/userA/chats/nonexistentChat/messages/msg1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'msg1', chatId: 'nonexistentChat', ownerId: 'userA', sender: 'user', text: 'Orphan', timestamp: '2026-01-01T00:00:00Z', orderIndex: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Invalid Message Sender Enum',
    path: '/users/userA/chats/chat1/messages/msg1',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'msg1', chatId: 'chat1', ownerId: 'userA', sender: 'system_root', text: 'Hi', timestamp: '2026-01-01T00:00:00Z', orderIndex: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Blanket User Enumeration',
    path: '/users',
    operation: 'list',
    auth: { uid: 'userA', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];
