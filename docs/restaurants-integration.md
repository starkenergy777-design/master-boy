# Master Boy restaurants: integration audit and release gate

## Verified starting point (2026-12-07)
- The working branch was `feature/restaurants` at `cd7155a56c326b70f9aafdc7cfdc43f97472deb3`. It was 11 commits ahead of GitHub `main` (`354aeb532d943a6a90ae044e17b1b6a22ea84cf2`), not behind it.
- Render uses `codex/master-boy-supabase-render` (`d26f5cf83c981138ad59c6b9ede7d09aeccc140a` at audit). The working branch had 31 commits not in that branch and was missing 244 commits present there. This working branch is not a release candidate. A dry-run merge surfaced direct conflicts including routes, storage, App, migrations and CraftsmanDashboard. Do not resolve these by replacing the production files.
- The requested initial typecheck failed: city names from the existing catalog are already localized strings, but RestaurantSearch attempted to index them by language. Vite bundling previously did not catch the error.
- `008_restaurants.sql` is not in the migration runner. Its numeric prefix conflicts with an existing live migration. Assign a new unique name on the live-based release candidate, preserve all prior migration files and records, and do not run a full migration replay on production.
- There is no real Bank of Georgia gateway on this old feature base: the existing purchase flow is a legacy simulation/disabled in production. The verified live gateway and callback/reconciliation must be reused from a live-based integration candidate; do not turn on a development bank adapter.
- Existing craft link replacement avoids delete-before-write, but the old branch persists through a background runtime snapshot and is materially different from live transactional storage. Regression tests of this branch alone do not qualify the live release.

## Safe integration order
1. Validate additive migrations against an isolated database and test both flags disabled and enabled. Retain existing routes, account records, listings, payments and images.
2. With approval, prepare a release candidate based on the *then-live* branch, porting the restaurant-owned files and each narrow route/UI integration rather than directly merging this working branch. Compare the candidate to live; unrelated source, schema, permissions, SEO, PWA and UI should remain unchanged.
3. Validate isolated signed object upload, real image validation, failed replacement and cleanup with a non-production storage bucket. Keep flags disabled until the bucket, CORS/CSP and backend-only credentials are verified.
4. Use only official bank sandbox or simulated provider responses. Test simultaneous last-slot purchase, repeated callbacks, delayed confirmation, amount/currency mismatch, expirations and supported full/partial refund events before giving this code production access.
5. Require explicit approval before production migrations, any merge with `main` and a Render release. Keep old production commit and flag values. Roll back feature flags first and restore previous application commit if needed; keep additive data/tables intact. Never drop or reset them to roll back. Recorded external bank payments still require reconciliation even if a feature flag is disabled.

## Photo budget (worst case before cleanup/backups)
A 100,000-byte cap is 0.1 MB per image. At 1,000 craftsman photos and 100 restaurants with 50 photos each: about 600 MB retained. At 10,000 uncached photo views per month: about 1 GB transferred. Include existing organization traffic and staging/old objects in planning. Supabase currently lists 1 GB storage on Free and 100 GB on Pro, then $0.0213/GB-month on Pro excess; Free egress includes 5 GB uncached plus 5 GB cached and Pro includes 250 GB per type, subject to current terms/spending cap. Private signed objects may not always hit CDN cache; plan conservatively as uncached. See [storage pricing](https://supabase.com/docs/guides/storage/pricing) and [egress pricing](https://supabase.com/kb/faqs/platform/egress-cost).

## Work completed on the feature branch
- Public, flag-gated restaurant search uses the existing cities API and preserves the old craftsman entry points. Restaurant menu prices are in tetri in storage and presented as GEL, Maps uses bounded server-provided coordinates, and photos load lazily. Pagination restarts if a 30-minute ranking window changes.
- Restaurant account creation uses existing password hashing, users, sessions and login. The new RESTAURANT_OWNER role can operate only its own venue/menu. Staff moderation, statistics and TOP 15 configuration have separate superadmin-only endpoints and panel. DRAFT owners cannot self-publish. A blocked restaurant is not public.
- Restaurant TOP 15 is isolated from the craftsmen's inventory. Its ledger has city-scoped atomic slot allocation, a separate promotion limit, immutable price/receipt data, repeat callback protection and 30-day periods. **Bank payment is not enabled on this feature branch.** Tests use a mock existing-gateway adapter. Detail and required integration at [TOP 15 release gates](../server/restaurants/top15-integration.md).
- Craftsman and dish photos share a device-side WebP compressor and direct signed PUT flow. Browser canvas color-profile metadata is stripped before upload while the alpha/pixel chunks are retained. Owner-specific authorization and receipt checks precede swapping the reference. The authenticated craft registration attach happens after account creation; the legacy link remains an alternative. Private previews have a short-lived signed read. Old managed objects are eligible for removal only after a committed replacement/deletion and a rollback window.
- The HTTP regression exposed a pre-existing legacy snapshot issue: listing maps are keyed by craftsman ID, but the sync queried by listing ID. As on the current Render branch, the snapshot now passes actual listing IDs. The isolated signup+photo round-trip verifies the listing and photo reference survive a persistence reload.

## Verification and current limits
- `npm run typecheck`, `npm run build`, `npm run test:restaurants`: passed locally. They cover seven unit tests, isolated role/RLS checks, rollback, all new SQL files, feature-off behavior, existing craft signup and authenticated session, restaurant signup/cabinet/moderation, image validation and durable replacement, private/public photo access, rank and isolation, duplicate/mismatched bank events and partial/full refunds via fixtures. The HTTP harness prevents all external requests.
- Native isolated PostgreSQL additionally verified the 50-dish race (eight attempts for one remaining place), and the 15-slot race (twenty requests for thirteen remaining places). No live database was used.
- Chromium checks with intercepted APIs: 320 px and desktop public catalog, feature off, paging, Map destination, lazy dish image; 320 px owner/admin flows including failed and successful image replacement and the free TOP 15. Actual canvas output was separately parsed by the server validator. Production app integration and real provider/browser CORS are not established by mocks.
- The receipt validator structurally verifies static WebP bytes, dimensions, exact limits and chunk framing; it is not an independent pixel decoder. Unsupported/invalid data is rejected; original input is not retained by the server. Test the actual Supabase bucket with authenticated and unsigned access before enabling migration/capabilities.
- No production migration, merge, Render deployment, bucket provisioning, merchant settings change or real transaction was performed. The work is not production-ready while it still sits on the older branch. Staging with approved existing BOG sandbox and private Storage is outstanding. Paid craft-registration profile/checkout persistence on the live architecture must be independently exercised, not assumed based on this branch's older path.
- Public signed reads for existing managed craft photos can still work when only new photo writes are disabled, provided the server remains configured with the read-compatible storage API. During the first rollout capture current photo references/back up the database, keep the stable photo read path or an approved saved-reference restore plan during rollback, and never delete retained data or run destructive reset scripts. If the paid path is later enabled, stop accepting new orders before reverting and keep signed callback/pending reconciliation active until every outstanding order is resolved.

## Isolated migration order
Use the original base and other existing prerequisite migrations in a disposable database, then apply:
1. `008_restaurants.sql` (rename to a unique chronological ID in the prospective live-based candidate).
2. `20261207143001_restaurant_owners.sql`.
3. `20261207143100_restaurant_top15.sql`.
4. `20261207144500_managed_photos.sql`.
The development migration runner includes these files only with `MB_RESTAURANT_MIGRATIONS=true` outside production. Verify owner/anon/superadmin RLS, existing tables/counts, indexes, writer-fence behavior and no new grants on core private data before approval. Provision the approved private bucket separately using [managed photo setup](../server/photos/README.md). Runtime switches default off: `RESTAURANTS_ENABLED` and `MANAGED_PHOTOS_ENABLED`. The bank adapter remains disabled regardless.

## Changed / added files
- `docs/restaurants-integration.md`
- `migrations/20261207143001_restaurant_owners.sql`
- `migrations/20261207143100_restaurant_top15.sql`
- `migrations/20261207144500_managed_photos.sql`
- `migrations/run-migrations.ts`
- `package-lock.json`
- `package.json`
- `scripts/test-managed-photos-isolated.mjs`
- `scripts/test-restaurant-owner.mjs`
- `scripts/test-restaurant-top15.mjs`
- `scripts/test-restaurants-http.mjs`
- `server.ts`
- `server/photos/http.ts`
- `server/photos/managed-photos.test.ts`
- `server/photos/service.ts`
- `server/photos/supabase.ts`
- `server/photos/webp.ts`
- `server/restaurants/http.ts`
- `server/restaurants/owner.ts`
- `server/restaurants/top15-bank.ts`
- `server/restaurants/top15-integration.md`
- `server/restaurants/top15-routes.ts`
- `server/restaurants/top15.ts`
- `server/routes.ts`
- `server/storage.ts`
- `server/types.ts`
- `src/App.tsx`
- `src/components/ManagedPhotoPicker.tsx`
- `src/photos/managedPhoto.test.ts`
- `src/photos/managedPhoto.ts`
- `src/restaurants/RestaurantAdminPanel.tsx`
- `src/restaurants/RestaurantOwnerCabinet.tsx`
- `src/restaurants/RestaurantOwnerRegistration.tsx`
- `src/restaurants/RestaurantOwnerTop15.tsx`
- `src/restaurants/RestaurantSearch.tsx`
- `src/restaurants/catalog.ts`
- `src/restaurants/compressDishPhoto.ts`
- `src/restaurants/portalApi.ts`
- `src/restaurants/portalCopy.ts`
- `src/restaurants/portalMoney.ts`
- `src/restaurants/portalUtils.ts`
- `src/screens/CraftsmanDashboard.tsx`
- `src/screens/CraftsmanDetailScreen.tsx`
- `src/screens/MainScreen.tsx`
- `src/screens/RegistrationWizard.tsx`
- `src/screens/SearchResultsScreen.tsx`
- `src/screens/SuperAdminScreen.tsx`
- `src/types.ts`
- `server/photos/README.md`

### Follow-up Storage verification
The signed Storage protocol was cross-checked against the official Supabase Storage implementation, pinned at `686ececbbf8ae0b5b9dbc76260cf8e5aca46c268` ([signed upload](https://github.com/supabase/storage/blob/686ececbbf8ae0b5b9dbc76260cf8e5aca46c268/src/http/routes/object/getSignedUploadURL.ts), [binary PUT](https://github.com/supabase/storage/blob/686ececbbf8ae0b5b9dbc76260cf8e5aca46c268/src/http/routes/object/uploadSignedObject.ts)). The new loopback HTTP test verifies capability scope and expiry, no app token/cookie on browser PUT, byte limits, overwrite refusal, private reads and cleanup. Bucket preflight also fails closed if Supabase reports object versioning enabled/suspended; normal cleanup must not leave billed versions behind. A real staging bucket and CORS remain release gates.
