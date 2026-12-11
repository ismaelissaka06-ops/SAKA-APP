# SAKA Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the verified authenticated user (`request.auth.uid == userId` and `request.auth.token.email_verified == true`).
2. Subcollections (`hackach`, `transactions`, `clients`, `expenses`) cannot be created unless the parent `/users/{userId}` document already exists (`exists(...)` Master Gate) and `ownerId == request.auth.uid`.
3. `createdAt` and `ownerId` are immutable on all updates (`incoming().createdAt == existing().createdAt`, `incoming().ownerId == existing().ownerId`).
4. Server timestamps (`request.time`) are strictly enforced on `createdAt` (create) and `updatedAt` (create & update).
5. Every document ID must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
6. Every string field enforces strict `.size()` bounds; numeric amounts (`cfa`, `amt`, `paid`, `amountCfa`) enforce positive/bounded ranges; enums (`cur`, `mode`, `status`, `clientPaymentStatus`, `category`) are strictly allowlisted.
7. Listing all `/users` documents is denied (`allow list: if false`); subcollection `list` queries strictly require `resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write** on `/users/{uid}/transactions/tx1` -> Denied (`request.auth == null`).
2. **Unverified email** (`email_verified: false`) writing to `/users/{uid}` -> Denied.
3. **Cross-tenant read/list** by User B on `/users/{userA}/transactions` -> Denied.
4. **Identity Spoofing on create**: User A creates `/users/{userA}/transactions/tx1` with `ownerId: "userB"` -> Denied.
5. **Shadow Update / Ghost Field**: User A updates a transaction adding `isAdmin: true` or `extraField: "x"` -> Denied by `hasOnly` and `isValidTransaction`.
6. **Oversized ID Poisoning**: Document ID of 200 characters or invalid characters (`../bad`) -> Denied by `isValidId`.
7. **Timestamp Forgery**: Client passes a past `createdAt` or future `updatedAt` instead of `request.time` -> Denied.
8. **Immutable Field Mutation**: Client tries to modify `createdAt` or `ownerId` during update -> Denied.
9. **Orphaned Subcollection Create**: Creating a transaction when parent `/users/{uid}` does not exist -> Denied by Master Gate `exists()`.
10. **Invalid Enum Injection**: Transaction with `cur: "XYZ"` or `status: "hacked"` -> Denied.
11. **Negative / Invalid Monetary Values**: HACKACH batch with `cfa: -5000` or `amt: 0` -> Denied.
12. **PII Directory Scraping**: Attempt to `list` `/users` collection -> Denied (`allow list: if false`).
