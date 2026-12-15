# Paid additional craftsman professions

Registered craftsmen can add another catalog profession in their existing cabinet,
in their registration city. Each additional profession costs **10 GEL / 180 days**.
Renewal extends its own remaining term by 180 days. The primary profile, profession,
listing price, listing term, account and photos remain unchanged.

## Payment and activation

- `POST /craftsmen/me/professions/pay` requires the existing authenticated craftsman
  session, current financial-terms consent, explicit purchase consent, Georgian
  bank-account IBAN, and an idempotency key. Price/currency/term are server-owned.
- Only the enabled existing BoG integration is used. Missing integration or storage
  fails before a bank order is opened. No simulated success path is added.
- The existing `payment_intents` ledger stores kind `ADDITIONAL_PROFESSION` and the
  target profession in `provider_checkout`; financial product type stays `LISTING`.
  Existing redirect validation, bank callback verification, server receipt lookup,
  amount/environment/order checks, pending-order recovery and financial cases apply.
- Only verified full payment activates an entitlement. The entitlement and settled
  ledger record commit in one transaction in the existing persistence queue.
  Memory publishes after commit. Retries cannot duplicate activation or charges.
- Existing bank accounts remain private. Customers receive only the existing
  public profile projection and its established phone-visibility setting.

## Additional-profession TOP 15

The additional profession does **not** include TOP 15. The existing purchase screen
opens with that profession selected and also lets the owner select their other
active professions. Every secondary quote uses the ordinary category tariff;
campaign snapshots and zero ordinary tariffs are rejected, including forged requests.
No fallback price is invented if an administrator sets an ordinary tariff to zero.

The selected profession's active paid listing must cover the complete TOP 15 term.
If necessary, the owner renews that profession from the same cabinet. Existing
candidate TTL, first-click arbitration window, paid hold, per-category capacity
locking, 15-place maximum and bank reconciliation remain in use. A valid primary
membership and valid secondary membership can coexist. Search, localized public
pages and Jarvis contact lookup use the same category-specific eligibility.

## Storage and release

`20261215080120_paid_additional_professions.sql` creates one new table and index.
It does not change existing columns, unique constraints, prices or primary rows.
The table has RLS, no PUBLIC/anon/authenticated grants, and an existing
`masterboy_app` backend policy. Profile deletion uses its existing cascade and
pending-payment protection. A valid secondary entitlement prevents primary-listing
cleanup from deleting the paid profile underneath it.

The new map is hydrated from this table on startup. Existing global snapshots do
not write or delete its rows; the dedicated verified-payment transaction owns
them. Expiry is enforced from the stored timestamp at every eligibility check,
without requiring a timer job to run first.

Before production rollout, verify a usable database backup and the current Render
source. Apply only the additive migration, then deploy the reviewed commit through
the protected production branch. Existing code can run with the empty table; new
code fails closed on additional-profession purchases if it is absent. Never drop
paid entitlements or payment evidence to roll back. Once secondary services have
been sold, rolling back to old eligibility/purge logic requires a service-preserving
recovery plan.

## Verification

- `npm run build`
- `node --import tsx scripts/test-additional-professions.mjs`: isolated PGlite,
  synthetic bank receipts, no production data, external traffic or real charges.
  Covers authentication/ownership, terms, fixed price, concurrent idempotency,
  pending/failed/mismatched receipts, rollback/retry, 180-day activation/renewal,
  restart/snapshot persistence, campaign exclusion, three-language search, private
  IBAN, expiry/blocking/purge and 20 simultaneous buyers for one remaining slot.
- `node scripts/test-mobile-light-theme-browser.mjs`: existing UI regressions plus
  mobile/desktop, three languages, form fields, consent, single submit, readable
  contrast, no horizontal overflow and the selected secondary TOP 15 category.
- Existing offer, profile, security, persistence, account-action and restaurant
  regression checks remain required.
