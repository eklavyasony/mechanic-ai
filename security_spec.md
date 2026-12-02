# MechanicAI Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every job card under `/users/{userId}/jobCards/{jobCardId}` contains customer PII (`customerName`, `contact`) and MUST only be readable, listable, creatable, updatable, or deletable by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Identity Integrity**: `incoming().ownerId == request.auth.uid` and `incoming().ownerId == userId` on create; `ownerId`, `id`, `jobId`, and `createdAt` are strictly immutable on update.
3. **Path Variable Hardening**: Document IDs (`userId`, `jobCardId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
4. **Strict Keys & Schema Boundaries**: Every document creation enforces `keys().hasAll(...)` and `keys().hasOnly(...)`; every update enforces `affectedKeys().hasOnly(...)` AND invokes `isValidJobCard(incoming(), userId, jobCardId)`.
5. **Bounded Strings & Arrays**: Every string enforces explicit `.size()` limits matching `firebase-blueprint.json`. Arrays `partsUsed` and `checks` are strictly bounded to `<= 30` elements with first-element type validation when non-empty.
6. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
7. **Terminal State Locking**: Once a job card reaches `status == 'Completed'`, further client updates are denied to preserve completed repair records.
8. **Secure List Queries**: `allow list` on `/users/{userId}/jobCards` explicitly evaluates `resource.data.ownerId == request.auth.uid` without `get()` lookups.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: `auth = null` attempting `get` or `create` on `/users/u1/jobCards/job-1`.
2. **Unverified Email Spoof**: `auth = { uid: 'u1', token: { email_verified: false } }` creating `/users/u1/jobCards/job-1`.
3. **Cross-User PII Read**: `auth = { uid: 'u2', token: { email_verified: true } }` reading `/users/u1/jobCards/job-1`.
4. **Cross-User Owner Spoofing**: `u1` creating `/users/u1/jobCards/job-1` with `{ ownerId: 'u2' }`.
5. **Shadow / Ghost Field Injection**: `u1` creating or updating a job card with extra undeclared key `{ isAdmin: true }`.
6. **ID Poisoning Attack**: `u1` targeting `/users/u1/jobCards/../../evil$id` or a 200-char document ID.
7. **Denial-of-Wallet Oversized String**: `u1` submitting `complaint` with 5,000 characters (`> 1000` limit).
8. **Array Overflow Attack**: `u1` submitting `partsUsed` with 35 entries (`> 30` limit).
9. **Value Poisoning on Update**: `u1` updating `status` to an invalid enum value `'Hacked'` or boolean `true`.
10. **Immortal Field Mutation**: `u1` modifying `createdAt`, `jobId`, or `ownerId` during an update.
11. **Client Timestamp Forgery**: `u1` setting `updatedAt` to a client-chosen timestamp instead of `request.time`.
12. **Terminal State Mutation**: `u1` attempting to modify a job card whose `existing().status == 'Completed'`.
