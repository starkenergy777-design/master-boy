# Master Boy event directory pilot

This feature branch adds a new directory, with separate public views for venues and event organizers. The event data lives in its own schema. The app does not ship or seed any real or demo businesses by default. Enable only on an isolated preview.

## Local/preview setup

1. Use the repository's usual non-production configuration with **an isolated PostgreSQL database**, prepared with the legacy schema/roles using the existing setup instructions. Never point this pilot at the live Master Boy database.
2. On that database, run the normal non-production migrator with `MB_EVENT_DIRECTORY_MIGRATIONS=true` (`npm run migrate`). All event migrations are opt-in and the migrator will not select them in production. An existing isolated preview must run any missing follow-up migrations before starting the updated app.
3. Start the app with `EVENTS_DIRECTORY_ENABLED=true`. The Events entrance and the staff management panel are hidden without this flag or if the database schema/permissions are not ready.
4. Sign in with a test administrator. In Event directory management, create a draft, then publish it. Only an approved listing in an active city is public. Use the existing business action when entering another hall or adding an organizer profile for the same business. Organizers can serve several cities; an individual hall belongs to one.
5. Public pagination uses the last displayed title and ID, so hiding a previously displayed card does not skip the next page. Newly published cards that sort before that boundary are shown after a refresh. Staff pages use immutable creation order so editing, blocking, or approving an older listing does not reshuffle pages. Existing pilot listings share the paging-migration timestamp and have a stable ID tie-break. An approved listing becomes a draft when edited. A staff member must confirm that the business authorized public contact details and photos to publish it again. The operator attestation is not a separate consent record. A newer edit or status change is not overwritten by a stale staff form. The same creation request can be retried without adding a duplicate. The staff draft stays in memory when switching cabinet sections during the same session, not across a full reload or logout. Blocking hides it. Public pages display only public business fields. Only publish business contact details and photo links that the business authorized for public use. Photo links must be HTTPS and should come from trusted image hosting.

## Scope

With business self-service mode off, this is a staff-curated pilot. One business record can own several hall cards and one organizer profile. Payments, offers, reservations, self-service registration, existing restaurant logic and existing user records are unchanged. No automatic expiry or deletion. Production rollout and migrations require separate review and authorization.

## Checks

Run `npm run build` and `CHROME_BIN=/path/to/chrome npm run test:events` for the isolated database, public directory, and staff browser checks. These checks use test records only. Before an actual release, repeat a cold boot with configured TLS and durable storage in a separate preview, exercise concurrent staff actions on native PostgreSQL, and verify physical Android/iOS. Do not point preview services at production credentials or data.

## Business self-service and management extension

On the isolated preview, the three opt-in migrations ending in `00600`, `00700`, and `00800` add separate service settings, event-owner accounts, and order/entitlement records respectively. Keep owner mode off until all three have been installed; enable `EVENTS_OWNER_ENABLED=true` alongside `EVENTS_DIRECTORY_ENABLED=true` only in the isolated preview. Nothing seeds businesses or changes restaurant/craftsman pricing.

- On the Events page, use Register a business. A business signs up with a private account phone and password, then selects venue, organizer, or both. A venue has one city, street address and guest capacity; an organizer can list several cities. The contact shown publicly may differ from the login phone. Listings stay in draft until registration is activated and staff review approves publication.
- Super Admin → Events → Venues or Event organizers → Rates, SMS and staff access. The registration fee applies per business and type. Default TOP15 and color rates can be overridden per city; blank means inherit, while zero means free. Both types start with zero-priced tariffs and SMS disabled. Before exposing positive prices, confirm merchant and financial terms and validate the payment flow in a non-production environment. If SMS is enabled, validate the shared provider setup with a designated test number.
- Super Admin can delegate card moderation for either type independently to active Administrators. Only Super Admin can change prices or SMS. Other roles do not get moderation access. An existing phone used by a different Master Boy role cannot be silently converted into an event owner.
- The owner can buy TOP15 per city and type. A matching active placement is required for color, which ends with that placement. Restricted, unapproved, or unregistered owner listings do not enter the public catalog or TOP15. Payment precedes activation only after server verification; neither the browser redirect nor a client-submitted price proves payment.

## Focused management panels, TOP15 statistics and promotions

Opening Events from either administrative dashboard hides the other sections and navigation shortcuts until Back. The two business categories share the same tools but never share prices, campaigns, or access. Super Admin manages registration, TOP15 and color fees, SMS verification, promotions and delegated administrators independently for each category. An ordinary Administrator with category access gets the listing review controls and operating counts, not revenues or settings. An ordinary Administrator without category access has no listings or overview for that category.

The overview shows current eligible listings, occupied TOP15 placements and remaining capacity by city. Super Admin also sees a 7, 30 or 90-day TOP15 verified-live-payment cohort: gross, refunds on those payments, and gross less those refunds. Sandbox and unverified/reviewed payments are not reported as revenue. This is not a bank balance or a refund-date cash-flow report.

The optional migration ending in `00900` adds private promotion and claim tables. A free promotion is scoped to one business category and city and has start and end times (Tbilisi local time in the cabinet) and a maximum number of distinct listing claims. It is only used when the normal tariff is positive. A valid claim occupies a regular TOP15 slot and keeps the normal duration; the campaign window limits when it can be claimed, not how long the placement remains active. Existing listings, city tariffs and prior payments are not changed. Confirming a replacement creates a new campaign and preserves the previous claim history. A changed or exhausted offer is re-quoted and never automatically starts a paid checkout.

## City-based registration pricing

The optional migration ending in `01000` permits registration overrides in the existing Events tariff table, with no change to historical orders. A venue uses its city. For an organizer covering more than one city, the explicitly displayed first selected city sets the one-time business/category registration price. The combined Super Admin editor saves registration, TOP15 and color charges for the current category in one transaction; the individual editors still work. Defaults preserve city exceptions unless replacement is explicitly confirmed.

An enabled limited TOP15 promotion requires a positive regular city tariff. If a new zero tariff would supersede an enabled or scheduled promotion in its category and city, the cabinet lists the affected promotions before saving. Bulk edits also list the specific active-city overrides being replaced. The confirmation is checked against current revisions and committed with the tariff change; historical claims, purchases and other categories are unchanged. A paused promotion is not automatically re-enabled by a later price increase.

## Organizer profile logo

In the organizer cabinet, open the organizer listing and choose **Profile logo**. The original PNG/JPEG/WebP stays on the device. A 256 × 256 WebP (up to 24 KiB) is saved, with transparent padding where needed to preserve the complete mark. The owner can replace or remove it. Changes follow the existing draft and publication flow. Public cards load the small icon separately only for a visible approved organizer. Halls and gallery photos are unchanged. Migration `01300` adds an optional column; existing listings are not modified.
