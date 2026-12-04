# Security Summary

**Reviewed Files**: 34
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unused Legacy Setup Surface | `server.ts` | 1–50 | Unused legacy SQLite CRUD routes and an unclaimed `/api/admin/setup` endpoint were still exposed alongside the Firebase backend. | Medium | Fixed | Removed unused SQLite and `/api/admin/*` routes, leaving only `/api/health`, a 404 handler for unknown `/api/*` paths, Vite/static serving, and `/admin/` redirect. |
| Internal Auth Email Leak in Orders | `src/components/CheckoutPage.tsx` | 274–281 | Orders placed with a phone-based account could fall back to the internal `@phone.flavorist.pk` auth identifier in `customerEmail`. | Low | Fixed | Added `isSyntheticPhoneEmail` filtering so internal phone-auth identifiers are omitted from persisted order records. |
| Misleading Verification Screen & Identity Display | `src/components/AdminPortal.tsx` | 1063–1082 | Regular customer phone accounts visiting `/admin` saw an email verification prompt showing the internal `@phone.flavorist.pk` identifier. | Low | Fixed | Restricted verification prompts to non-synthetic bootstrapped admin candidates and masked the synthetic domain to display a clean customer phone label. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firestore Default-Deny & RBAC | `firestore.rules` | Uses a global default-deny catch-all (`allow read, write: if false`), separates admin privileges in `admins/{uid}` (verified email/UID bootstrap or admin record), and restricts order status updates and menu edits to admins only. |
| Customer Profile & Order Privacy | `firestore.rules` | Enforces owner-only read/write (`request.auth.uid == customerId`) on `customers/{customerId}`, prevents self-listing (`list` restricted to admins), and scopes non-admin `orders` queries strictly to `resource.data.customerId == request.auth.uid`. |
| Password Storage & Auth | `src/store/customerStore.ts` | Delegates all credential hashing and session persistence (`browserLocalPersistence` / `browserSessionPersistence`) to Firebase Auth; zero passwords or secrets are ever saved in Firestore or `localStorage`. |
| Phone-to-Auth Mapping Safety | `src/store/customerStore.ts` | Phone numbers are normalized to digits and mapped strictly server/auth-side via `{digits}@phone.flavorist.pk`, preventing cross-account collisions and keeping public inquiries free of real email spoofing. |
| Cash on Delivery & Price Bounds | `firestore.rules` | Rejects any order where `paymentMethod != 'Cash on Delivery'`, requires `status == 'New'` and server timestamps on creation, and enforces integer bounds on prices and quantities. |
| Server-Side Secrets & Client Config | `src/firebase.ts` | Firebase config reads from public client environment variables and checked-in applet config with no private server keys, admin credentials, or API secrets embedded in the bundle. |
| Safe Rendering & Output Escaping | `src/` | Uses React JSX text bindings everywhere with zero raw HTML sinks (`dangerouslySetInnerHTML`, `innerHTML`, `document.write`) and zero `window.alert` / `window.open` calls; phone links are stripped cleanly via `sanitizePhoneHref`. |

---

## PoC Verification

### Legacy Unclaimed `/api/admin/setup` Endpoint Removal

#### Summary
| Field | Value |
|---|---|
| Issue Type | Exposed Unused Backend Setup Route |
| Impact | Medium |
| Affected File | `server.ts` (all routes consolidated to lines 1–50) |
| Test Scenario | `POST /api/admin/setup` or `GET /api/admin/status` sent to the Express server |

#### How It Was Fixed
Removed the unused legacy SQLite database initialization and all `/api/admin/*` and `/api/store` routes from `server.ts`, since all live data and authentication are served through Firebase Auth and Firestore with strict security rules. Unknown `/api/*` requests now hit a terminal 404 middleware.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request `POST /api/admin/setup` reaches `app` in `server.ts:12` | Enters Express router |
| 2 | Only `GET /api/health` (`server.ts:16`) matches defined `/api/*` endpoints, so execution falls through to `app.use('/api', ...)` at `server.ts:21` | Matches catch-all API handler |
| 3 | Catch-all returns HTTP `404` `{ error: 'API endpoint not found.' }` (`server.ts:22`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - No unauthenticated visitor can initialize a stale SQLite admin account or read/write backend setup endpoints.

---

### Internal Phone-Auth Identifier Filtered from Customer Orders

#### Summary
| Field | Value |
|---|---|
| Issue Type | Internal Identifier Exposure in Order Records |
| Impact | Low |
| Affected File | `src/components/CheckoutPage.tsx:274` |
| Test Scenario | Signed-in customer using phone `03001234567` (auth email `923001234567@phone.flavorist.pk`) with no optional real email submits checkout |

#### How It Was Fixed
Before submitting the order object to Firestore, `CheckoutPage.tsx` checks `customerProfile?.email` and passes `customerUser?.email` through `isSyntheticPhoneEmail(...)`, substituting an empty string when the auth email uses the internal `@phone.flavorist.pk` domain.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Customer clicks Place Order triggering `handleSubmit` at `src/components/CheckoutPage.tsx:246` | Checkout handler starts |
| 2 | Evaluates `resolvedEmail` at `src/components/CheckoutPage.tsx:274-276`: `customerProfile?.email` is empty and `isSyntheticPhoneEmail('923001234567@phone.flavorist.pk')` returns `true` | Resolves `resolvedEmail = ''` |
| 3 | `onPlaceOrder` saves `customerEmail: ''` while preserving real phone number in `phone` (`src/components/CheckoutPage.tsx:278-284`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Internal synthetic auth emails never leak into order confirmation screens, WhatsApp links, or Admin order cards.

---

### Admin Access Guard for Customer Phone Accounts

#### Summary
| Field | Value |
|---|---|
| Issue Type | Misleading Unauthorized Screen & Internal Email Display |
| Impact | Low |
| Affected File | `src/components/AdminPortal.tsx:1063` |
| Test Scenario | Customer signed in with phone account `923001234567@phone.flavorist.pk` navigates directly to `/admin` |

#### How It Was Fixed
`AdminPortal.tsx` checks `isSyntheticPhoneEmail(rawEmail)` and verifies whether the UID or email belongs to a bootstrapped admin candidate before ever showing an email-verification prompt. Unauthorized phone accounts are denied admin access cleanly and never shown the internal `@phone.flavorist.pk` suffix.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `onAuthStateChanged` runs `checkAdminAccess(user)` (`src/components/AdminPortal.tsx:292`), returning `false` for customer phone UID | `isAuthorizedAdmin` set to `false` |
| 2 | Unauthorized view computes `isPhoneAccount = true` and `needsVerification = false` (`src/components/AdminPortal.tsx:1063-1070`) | Skips email verification prompt |
| 3 | Renders `"Admin Access Required"` with `"customer phone account (923001234567)"` and `"Sign Out & Switch Account"` button (`src/components/AdminPortal.tsx:1071-1082`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Regular customer accounts cannot access Admin views, cannot trigger misleading verification flows, and are cleanly prompted to switch accounts.
