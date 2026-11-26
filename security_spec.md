# PROJECT NEWT Firestore Security Specification

## 1. Data Invariants
1. Every `/projects/{projectId}` document belongs exclusively to its creator (`ownerId == request.auth.uid`) and has verified email (`request.auth.token.email_verified == true`).
2. Every `/projects/{projectId}/memory/{entryId}` sub-collection document requires the parent `/projects/{projectId}` document to exist and be owned by `request.auth.uid`, and `incoming().projectId == projectId`.
3. `ownerId`, `projectId`, and `createdAt` are immutable after creation.
4. `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
5. No user may write shadow fields outside the explicit allowlist in `isValidWorkspaceProject`, `isValidMemoryEntry`, `isValidGovernance`, or `isValidUsageRecord`.
6. User governance settings (`/users/{userId}/governance/{settingId}`) and usage records (`/users/{userId}/usage/{recordId}`) are strictly readable and writable only by `userId == request.auth.uid`.
7. List queries on `/projects` and `/projects/{projectId}/memory` must enforce `resource.data.ownerId == request.auth.uid`.

## 2. The Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated project creation**: `auth: null` -> create `/projects/proj_1` -> DENIED.
2. **Unverified email write**: `auth: { uid: "u1", token: { email_verified: false } }` -> create `/projects/proj_1` -> DENIED.
3. **Identity spoofing on create**: `auth: { uid: "u1", token: { email_verified: true } }` -> create `/projects/proj_1` with `ownerId: "u2"` -> DENIED.
4. **Shadow field injection**: create `/projects/proj_1` with valid fields + `isAdmin: true` -> DENIED.
5. **Path ID poisoning**: create `/projects/invalid$id!` -> DENIED (`isValidId` fails).
6. **Oversized objective string (>2000 chars)**: create `/projects/proj_1` with 2500-char `objective` -> DENIED.
7. **Orphaned memory write**: create `/projects/nonexistent/memory/m1` -> DENIED (Master Gate `exists` fails).
8. **Cross-tenant memory read/write**: `u2` reads or writes `/projects/proj_owned_by_u1/memory/m1` -> DENIED.
9. **Client-forged timestamp**: create `/projects/proj_1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
10. **Immutable ownerId mutation**: update `/projects/proj_1` changing `ownerId` -> DENIED.
11. **Unfiltered list scraping**: `u2` queries `/projects` without `where('ownerId', '==', 'u2')` -> DENIED (`allow list` requires `resource.data.ownerId == request.auth.uid`).
12. **Usage record tampering**: update or delete `/users/u1/usage/rec1` or write negative `estimatedCostUsd` -> DENIED.
