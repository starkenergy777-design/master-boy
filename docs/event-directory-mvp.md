# Master Boy event directory pilot

This feature branch adds a new directory, with separate public views for venues and event organizers. The event data lives in its own schema. The app does not ship or seed any real or demo businesses by default. Enable only on an isolated preview.

## Local/preview setup

1. Use the repository's usual non-production configuration with **an isolated PostgreSQL database**, prepared with the legacy schema/roles using the existing setup instructions. Never point this pilot at the live Master Boy database.
2. On that database, run the normal non-production migrator with `MB_EVENT_DIRECTORY_MIGRATIONS=true` (`npm run migrate`). All four event migrations are opt-in and the migrator will not select them in production. An existing isolated preview must run any missing follow-up migrations before starting the updated app.
3. Start the app with `EVENTS_DIRECTORY_ENABLED=true`. The Events entrance and the staff management panel are hidden without this flag or if the database schema/permissions are not ready.
4. Sign in with a test administrator. In Event directory management, create a draft, then publish it. Only an approved listing in an active city is public. Use the existing business action when entering another hall or adding an organizer profile for the same business. Organizers can serve several cities; an individual hall belongs to one.
5. Public pagination uses the last displayed title and ID, so hiding a previously displayed card does not skip the next page. Newly published cards that sort before that boundary are shown after a refresh. Staff pages use immutable creation order so editing, blocking, or approving an older listing does not reshuffle pages. Existing pilot listings share the paging-migration timestamp and have a stable ID tie-break. An approved listing becomes a draft when edited. A staff member must confirm that the business authorized public contact details and photos to publish it again. The operator attestation is not a separate consent record. A newer edit or status change is not overwritten by a stale staff form. The same creation request can be retried without adding a duplicate. The staff draft stays in memory when switching cabinet sections during the same session, not across a full reload or logout. Blocking hides it. Public pages display only public business fields. Only publish business contact details and photo links that the business authorized for public use. Photo links must be HTTPS and should come from trusted image hosting.

## Scope

This is a staff-curated pilot, not self-service sign-up or a business login portal. One business record can own several hall cards and one organizer profile. Payments, offers, reservations, self-service registration, existing restaurant logic and existing user records are unchanged. No automatic expiry or deletion. Production rollout and migrations require separate review and authorization.

## Checks

Run `npm run build` and `CHROME_BIN=/path/to/chrome npm run test:events` for the isolated database, public directory, and staff browser checks. These checks use test records only. Before an actual release, repeat a cold boot with configured TLS and durable storage in a separate preview, exercise concurrent staff actions on native PostgreSQL, and verify physical Android/iOS. Do not point preview services at production credentials or data.
