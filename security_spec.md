# Flavorist Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unspecified Firestore paths reject all reads and writes.
2. **Admin-Only Mutations**: Only verified admin accounts (`isAdmin()`) can create, update, or delete categories, products, settings, or admin records.
3. **Email Spoofing Guard**: Bootstrapped admin accounts (`microsoftreward74025@gmail.com`, `basitraaja52@gmail.com`, `flavorist.pk@gmail.com` / UID `PXXNlytYEMYMJDwxjYfs0R0PqWu2`) MUST also satisfy `request.auth.token.email_verified == true`.
4. **Referential Integrity**: Every product's `cat` field MUST reference an existing (or atomically batch-created) category document in `/categories/{cat}` via `existsAfter()`.
5. **Document ID Integrity**: Path IDs MUST match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and stored `id` / `uid` fields MUST match the document ID on creation and remain immutable on update.
6. **Temporal & Structural Strictness**: All writes validate exact key sets (`hasAll` + `hasOnly`), field types, string `.size()` bounds, bounded `included` arrays (`<= 20`), and server-assigned `createdAt` / `updatedAt == request.time`.
7. **PII Isolation**: `/admins/{adminId}` forbids collection listing (`allow list: if false`) and restricts `get` strictly to the matching user or an existing admin. `/orders/{orderId}` contains customer PII (`customerName`, `phone`, `address`) and strictly restricts `get`, `list`, `update`, and `delete` to verified admins (`isAdmin()`), while allowing validated `create` with initial `status == 'New'`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Product Create**: Anonymous request writing to `/products/evil-burger` -> `PERMISSION_DENIED`.
2. **Spoofed Unverified Email Admin**: Signed-in user with `email: "microsoftreward74025@gmail.com"` and `email_verified: false` attempting `/products/zinger-burger` update -> `PERMISSION_DENIED`.
3. **Self-Assigned Admin Escalation**: Non-admin signed-in user attempting to create `/admins/{myUid}` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Create**: Admin payload including extra ghost key `isFeaturedHack: true` -> `PERMISSION_DENIED`.
5. **Shadow Update / AffectedKeys Bypass**: Admin update attempting to overwrite immutable `createdAt` or `id` -> `PERMISSION_DENIED`.
6. **Resource Poisoning via Oversized ID**: Document ID > 128 chars or containing invalid characters (`../hack`) -> `PERMISSION_DENIED`.
7. **Resource Poisoning via Oversized Description**: Product `desc` > 500 chars or `img` > 450,000 chars -> `PERMISSION_DENIED`.
8. **Value Poisoning on Prices**: `prices: { base: "free" }` or negative price `-50` or extra key `{ hack: 1 }` -> `PERMISSION_DENIED`.
9. **Orphaned Product Category**: Product referencing nonexistent `cat: "ghost-category"` -> `PERMISSION_DENIED`.
10. **Unbounded Array Attack**: Product `included` array with > 20 entries or non-string first element -> `PERMISSION_DENIED`.
11. **Client-Forged Timestamp**: Payload passing client `Date` for `createdAt` / `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
12. **PII Listing Scrape on Admins & Orders**: Non-admin user attempting `getDocs(collection(db, 'admins'))`, `getDocs(collection(db, 'orders'))`, or reading `/settings/other` -> `PERMISSION_DENIED`.
13. **Order Status Shortcut Attack**: Customer creating `/orders/{id}` with `status: "Delivered"` instead of `"New"` -> `PERMISSION_DENIED`.
