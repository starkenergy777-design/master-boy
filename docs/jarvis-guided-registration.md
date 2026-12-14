# Craftsman registration with Jarvis

Adds an optional guided interface beside the existing registration form in Georgian, Russian and English. Each step contains one question or related fields, with Back, local help, optional-field skipping, review/editing and explicit consent. Catalog choices use exact existing IDs. Standard-form transfer is memory-only and allowlisted; passwords, SMS proofs and consents never transfer. Browser history stores only the surface marker, so reload stays in registration but starts a fresh form without persisted personal data.

The existing `/auth/craftsman/register` handler performs validation, SMS verification, account/profile/listing inserts and session issuance. Only new unauthenticated registrations carrying an unexpired server-issued workflow ticket may use automatic activation. A client boolean is ignored. Paid registration remains in the ordinary form and existing bank checkout, with separate explicit consent. The current registration tariff is rechecked in SQL inside the account transaction; a changed/unknown tariff fails closed and never opens a bank automatically.

No migration or new table is required. A receipt uses the existing private `audit_logs` metadata, with only actor/profile IDs, terms version, the optional activation consent and outcome. It contains no form text, phone, password, SMS code/proof or raw workflow token. The existing snapshot reconciler preserves this record. An opaque receipt lookup returns only confirmed completion and the activation outcome, never account identifiers or a session; if the existing session is unavailable, the user must sign in normally. Authenticated cabinet lookup is restricted to the current craftsman.

The existing `saveFreeCraftsmanRegistration` transaction accepts an optional post-insert operation. That operation reuses `activateFreeOffer`, with its category locking, quota checks, full standard-listing coverage rule and existing offer ledger. A savepoint isolates optional activation failure from successful registration. The durable receipt and account commit together, so a lost response can be checked without submitting registration again. No attempt runs on later logins. A repeated token cannot create a second account or consume quota twice. No registration/model/SMS/bank business system is duplicated.

Clarifications are local, approved explanations in all three languages. No registration form or raw clarification text is sent to an external model. The existing role-scoped support chat remains available beside the TOP 15 card, including the initial focused cabinet view. The existing SMS service still enforces ten minutes between sends and at most five per number per 24 hours, including its other limits; this workflow cannot bypass enabled verification.

## Validation

- `npm run typecheck`, `npm run build`, `git diff --check`.
- `node --import tsx scripts/test-guided-registration.mjs`: isolated PGlite database and actual Express routes; free registration, session, duplicate and concurrent requests, forged marker, optional consent, authoritative price change/rollback, category scope, full listing term, changed/exhausted offer, last place, activation SQL fault, receipt write rollback, lost-response lookup, own-account authorization, snapshot retention, ticket expiry, SMS on/off, wrong code and cross-phone/replayed proof.
- The same isolated suite covers paid ordinary registration plus a free offer with capacity: pending, rejected and successful synthetic BOG sandbox settlement must not activate automatic TOP 15 or consume campaign quota.
- `node scripts/test-guided-registration-browser.mjs`: actual App in headless Chrome at 320×568 Georgian, 390×844 Russian and 1440×900 English; complete flow, help/native Back, editing, double-click guard, lost-response recovery, credential-free standard-form transfer and reload without persisted personal data. All API responses are synthetic, and external hosts are blocked.
- Existing production audit: 55/55. Existing craftsman action, transactional storage and TOP 15 offer regression suites pass. Existing server/component unit tests pass (62 tests); local TypeScript compilation is used where the Windows sandbox cannot run tsx's OS-account lookup.
- `Verify Master Boy` now includes both new suites. `Profile regression` remains unchanged.

PGlite serializes its single backend; parallel HTTP and SQL locking paths are exercised, but this is not a multi-process production load test. Headless reduced viewports exercise scroll access; physical iOS/Android keyboard behavior still deserves a device smoke test after an approved deployment. No live account, real SMS, payment or production database mutation is used for testing.

## Release boundary

This change is prepared in a separate `codex/` branch targeting `codex/master-boy-supabase-render`. It does not modify `main`, branch protection, Render settings, restaurant functionality or existing prices. Review and passing required checks precede any separately authorized merge/deployment.
