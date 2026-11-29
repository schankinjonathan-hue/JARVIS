# Security Specification: J.A.R.V.I.S. Account Chat History

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` (profile, chat sessions, chat messages) strictly belongs to `userId == request.auth.uid`. Cross-user reads, list queries, creates, updates, or deletes are denied.
2. **Verified Email Identity**: Standard writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Path & Identity Consistency**: `uid`, `ownerId`, `id`, and `chatId` fields must match their respective document IDs and `request.auth.uid`, and remain immutable after creation.
4. **Parent Existence & Master Gate**: A `ChatSession` requires the parent `UserProfile` document to exist. A `ChatMessageRecord` requires its parent `ChatSession` to exist and belong to `request.auth.uid` (verified via `get()` on single-doc operations, while `allow list` validates `resource.data.ownerId == request.auth.uid` without `get()`/`exists()`).
5. **Strict Key & Volumetric Boundaries**: Every write validates exact allowed/required keys (`hasAll` + `hasOnly`), type safety, string lengths (sync'd with `firebase-blueprint.json`), ID regex (`^[a-zA-Z0-9_\-]+$`), and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write**: Signed-out client attempting `getDoc('/users/uid1/chats/chat1')`.
2. **Cross-User Chat Hijack (IDOR)**: Authenticated user `uid2` writing to `/users/uid1/chats/chat1`.
3. **Owner Spoofing**: User `uid1` writing `{ ownerId: "uid2" }` inside `/users/uid1/chats/chat1`.
4. **Shadow/Ghost Field Injection**: User `uid1` creating a chat with extra `{ isAdmin: true, role: "superadmin" }` field.
5. **Unverified Email Spoof**: Token with `email_verified: false` attempting any write.
6. **ID Poisoning Attack**: Writing a document with path ID `../../etc/passwd` or 500-char garbage ID.
7. **Denial of Wallet Size Exhaustion**: Writing `title` with 5,000 characters (exceeds maxLength `140`).
8. **Timestamp Forgery**: Setting `createdAt` or `updatedAt` to a past/future client timestamp instead of `request.time`.
9. **Immutable Field Mutation**: Updating `createdAt`, `id`, or `ownerId` on an existing `ChatSession`.
10. **Orphaned Message Write**: Creating a message under `/users/uid1/chats/nonexistent/messages/msg1`.
11. **Role Injection in Sender**: Creating a `ChatMessageRecord` with `sender: "system_admin"` (outside `['user', 'jarvis']`).
12. **Blanket User Enumeration (`list`)**: Attempting `getDocs('/users')` or listing another user's `/users/uid2/chats`.
