# GameWave Firestore Security Specification

## 1. Data Invariants
1. **PII Isolation**: Private email addresses live exclusively in `/users/{userId}/private/info` and are strictly readable/writable by the verified owner (`request.auth.uid == userId`). Public profiles (`/users/{userId}/public/profile`) contain zero email or sensitive PII.
2. **Atomic Unique Gamer Tags**: A user cannot create a `/users/{userId}/public/profile` without atomically reserving `/gamerTags/{gamerTag}` in the same write batch, and `/gamerTags/{tagLower}` cannot be overwritten or deleted once claimed.
3. **Verified Identity**: Every write requires `request.auth != null && request.auth.token.email_verified == true`. Author/owner UID fields must strictly match `request.auth.uid`.
4. **Atomic Like Synchronization**: Creating `/games/{gameId}/likes/{uid}` requires the parent game to exist, be public, and have `likesCount` incremented by exactly `1` in the same batch (`getAfter`). Deleting a like requires `likesCount` to decrement by exactly `1` in the same batch.
5. **Query Enforcer**: Listing `/games` requires `resource.data.isPublic == true || (isSignedIn() && resource.data.authorUid == request.auth.uid)`. Listing `/users/{userId}/scores` or `/users/{userId}/likedGames` strictly requires owner match and `resource.data.uid == request.auth.uid`.
6. **Strict Bounds & Anti-Update-Gap**: Every create and update executes `isValid[Entity]()` first, validates all string `.size()` limits, forbids shadow fields via `hasOnly()`, enforces immutable creation fields, and mandates `request.time` for `createdAt` / `updatedAt`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **PII Cross-Read**: User B attempts `get` on `/users/userA/private/info` -> `PERMISSION_DENIED`.
2. **GamerTag Hijack**: User B attempts to overwrite existing `/gamerTags/ace_racer` with `{ tagLower: "ace_racer", uid: "userB" }` -> `PERMISSION_DENIED`.
3. **Orphan Profile Without Tag Lock**: User A creates `/users/userA/public/profile` without batch-creating `/gamerTags/{tag}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Game Create**: User A posts `/games/g1` with extra field `isFeatured: true` -> `PERMISSION_DENIED`.
5. **Author Impersonation**: User A creates `/games/g2` with `authorUid: "userB"` or wrong `authorTag` -> `PERMISSION_DENIED`.
6. **Pre-Inflated Likes on Create**: User A creates `/games/g3` with `likesCount: 9999` -> `PERMISSION_DENIED`.
7. **Unbacked Like Counter Manipulation**: User B updates `/games/g1` setting `likesCount: existing + 50` without creating a like doc -> `PERMISSION_DENIED`.
8. **Type / Value Poisoning on Update**: User B updates `/games/g1` setting `playsCount: "999999"` -> `PERMISSION_DENIED`.
9. **Private Draft Scraping**: User B queries `/games` without `where('isPublic', '==', true)` -> `PERMISSION_DENIED`.
10. **ID Poisoning**: User A writes `/games/` with a 500-character invalid document ID containing spaces/symbols -> `PERMISSION_DENIED`.
11. **Oversized Pro Code Payload**: User A creates `/games/g4` with `proHtmlCode` > 180,000 characters -> `PERMISSION_DENIED`.
12. **Timestamp Forgery**: User A creates `/games/g5` with backdated client `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
