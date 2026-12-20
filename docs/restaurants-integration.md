# Restaurant integration candidate

## Base and scope

The candidate `codex/restaurants-complete` is based on the deployed Master Boy commit `d26f5cf83c981138ad59c6b9ede7d09aeccc140a`. The source feature branch is `feature/restaurants` at `3b7aea70c260659adb5976ef67e650ccefe73b8f`. That feature has no merge base with production; do not merge its old application files into the live branch.

Only restaurant-owned files and narrow integration points were transferred. Existing craftsman registration, photos, payment states, timers, staff chat, Jarvis, public tools, SEO and desktop/mobile presentation are preserved. Generic photo helpers retain isolated tests, but their craftsman/anonymous-registration HTTP endpoints are not mounted by this candidate.

## Implemented

- Public city search, menu prices in GEL, safe Google Maps navigation and public telephone links; Georgian, Russian and English.
- Separate restaurant registration/login/cabinet. Existing hashing, users and sessions are reused. The server assigns `RESTAURANT_OWNER`; clients cannot assign roles, publish a venue, or edit another owner's menu.
- One venue per owner, moderated DRAFT/ACTIVE/BLOCKED states, up to 50 dishes, bounded fields and integer tetri prices. Blocked/inactive owners and unavailable dishes are excluded from public results.
- Private, compressed WebP dish photos, maximum 800 pixels and 100,000 bytes. Signed upload capabilities expose no storage secret. Existing references change only after validated bytes and SQL commit; retired objects receive a rollback grace period.
- A collapsed restaurant management section for superadmins: publication/blocking, city prices, free campaign dates/limits, availability and confirmed revenue.
- Separate restaurant TOP 15 inventory: 15 places per city, SQL serialization/unique constraints, per-campaign one-use eligibility, immutable amount and consent version, fixed 720-hour service term. Repeated requests do not create additional orders.
- Paid checkout reuses the existing BOG configuration, credentials, environment checks, order creator, receipt transport and RSA callback verifier. Shared craftsman payment state mapping is unchanged. Restaurant receipts additionally validate cumulative settled/refunded amounts.
- Full verified settlement activates service once. Mismatched/late payments go to review. Partial refunds preserve the original term; verified full refunds revoke placement. A checkout redirect never proves payment.
- Lost redirects can be resumed from the cabinet using the stored request key. Only an authenticated owner can request receipt reconciliation. Old orders retain their original bank environment, including when new sales/provider availability are disabled.
- Existing server reconciliation checks one restaurant receipt per tick and rotates attempts. Turning off the restaurant feature does not strand issued payments. Photo cleanup uses a bounded batch and participates in graceful shutdown.
- Lazy-loaded restaurant screens. The new home entry shares the existing tools navigation slot and does not add home height in the tested viewport/language matrix.

## Additive SQL

Apply these three files in order, once, after the existing production schema:

1. `migrations/20261207143001_restaurant_owners.sql` — catalog, owner role, grants/RLS and restricted superadmin moderation function. The obsolete numeric `008_restaurants.sql` has been folded into this already-existing timestamp migration, avoiding collision with live migration 008.
2. `migrations/20261207143100_restaurant_top15.sql` — private city configuration/order ledger and capacity constraints.
3. `migrations/20261207144500_managed_photos.sql` — private upload receipts and photo-field grant.

No existing records or paid terms are rewritten. All five new tables inherit the existing deployment writer fence. Browser `anon` and `authenticated` roles receive no direct access. The optional historical migration runner includes these only with `MB_RESTAURANT_MIGRATIONS=true` outside production; never replay that runner against a live database.

## Configuration and release gate

`RESTAURANTS_ENABLED=true` exposes the restaurant UI/API after its schema is ready. It defaults off. New sales require the existing active BOG configuration. Do not change the production BOG environment or disable its provider to test restaurants: that would affect existing craftsman payments.

Dish uploads additionally need `MANAGED_PHOTOS_ENABLED=true`, server-only `PHOTO_STORAGE_SUPABASE_URL` and `PHOTO_STORAGE_SERVICE_KEY`, plus a separately provisioned private bucket `masterboy-managed-photos` with only `image/webp`, a 100,000-byte limit and versioning disabled. No bucket is created at startup, and no key belongs in the browser or repository. Only that configured Supabase origin is added to production upload CSP.

Before production publication/SQL/deployment:

- Confirm a usable database backup and preserve the current deployment rollback reference.
- Verify these additive migrations and writer handoff on an isolated staging database with the restricted runtime role.
- Verify real Storage signed PUT/CORS, private reads, byte validation and cleanup from the app origin.
- Complete a real BOG sandbox checkout, callback/receipt, return, duplicate retry and refund exercise in isolated staging. Local bank fixtures do not substitute for this.
- Review the restaurant-specific payment consent with the existing merchant disclosures. Deploy code with flags off, apply only the approved additive SQL, then enable only after staging verification.

No production SQL, bucket provisioning, live payments, merge, public push or Render deployment has been performed for this candidate.

## Verification

- `npm run build` — TypeScript checks and production bundle.
- `npm run audit` — existing application audit, auth/account actions, craftsman persistence/payments, deployment fencing, HTTP roles and offers.
- `npm run test:restaurants` — unit tests, isolated PostgreSQL ownership/capacity/quotas, managed media, and current-schema HTTP tests with synthetic BOG/Storage responses. Includes paid activation, ownership/signature/mismatch rejection, duplicate requests, partial/full refunds, disabled-provider and feature-off reconciliation, and all five new writer fences.
- Browser check: first run `RESTAURANT_PREVIEW=true node --import tsx scripts/test-restaurants-http.mjs`, then run `RESTAURANT_PREVIEW_URL=<printed loopback URL> node scripts/test-restaurants-browser.mjs`. Optionally set `CHROME_BIN` and `RESTAURANT_BROWSER_OUTPUT`. The preview is test-only, uses synthetic accounts/in-memory PostgreSQL and intercepts bank/storage traffic; never expose it publicly.
- Browser matrix: 320x568, 390x844 and 1440x900, all three languages. Catalog/menu/Maps navigation, registration forms, signup, dish create/delete, horizontal bounds, JavaScript exceptions and feature-off/on home-height comparison passed. Small-screen overflow that already exists with restaurants disabled was not changed under this scope; the new entry introduces no additional height.

## City tariffs and the combined Super Admin editor

- Registration inherits the shared 0.00 GEL default until a city override is explicitly saved. The seven-day clock still starts on staff activation. A positive quote requires explicit acceptance and a verified Bank of Georgia settlement before creating the owner and draft restaurant. The pre-payment draft is private; no automatic renewal or bank charge at 0.00 GEL.
- In **Restaurants → Prices and tariffs**, select a city or all active cities, select the prices to change, and save once. All selected updates commit together. The individual registration, TOP 15, and card color panels remain available. All-city operations ask for confirmation, and do not revise existing invoices, checkouts, campaigns, or memberships. A disabled color sale is distinct from using the default color tariff.
- Restaurant city tariffs never modify craftsman or Events prices. The new schema changes are additive: `01100` adds the private registration ledger and tariffs, and `01200` the private restaurant color overrides. Verify migrations and CI before release. Exercise a positive price with the existing isolated bank integration before setting a live city price.

The regular positive TOP15 price and one free promotion can coexist: the normal price applies when the customer is not eligible for the promotion. To disable or replace a promotion, confirm the previous city's promotion and its dates. Bulk price changes list the affected city tariffs rather than silently overwriting them. New or changed conflicts after a preview must be rechecked before accepting the change.
