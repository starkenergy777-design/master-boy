# Master Boy event directory pilot

This feature branch adds a new directory, with separate public views for venues and event organizers. The event data lives in its own schema. The app does not ship or seed any real or demo businesses by default. Enable only on an isolated preview.

## Local/preview setup

1. Use the repository's usual non-production configuration with **an isolated PostgreSQL database**, prepared with the legacy schema/roles using the existing setup instructions. Never point this pilot at the live Master Boy database.
2. On that database, run the normal non-production migrator with `MB_EVENT_DIRECTORY_MIGRATIONS=true` (`npm run migrate`). The event migration is not included by default and the migrator will not select it in production.
3. Start the app with `EVENTS_DIRECTORY_ENABLED=true`. The Events entrance and the staff management panel are hidden without this flag.
4. Sign in with a test administrator. In Event directory management, create a draft, then publish it. Only an approved listing in an active city is public. Use the existing business action when entering another hall or adding an organizer profile for the same business. Organizers can serve several cities; an individual hall belongs to one.
5. An approved listing becomes a draft when edited. It can be published again after review. Blocking hides it. Public pages display only public business fields. Only publish business contact details and photo links that the business authorized for public use. Photo links must be HTTPS and should come from trusted image hosting.

## Scope

This is a staff-curated pilot, not self-service sign-up or a business login portal. One business record can own several hall cards and one organizer profile. Payments, offers, reservations, self-service registration, existing restaurant logic and existing user records are unchanged. No automatic expiry or deletion. Production rollout and migrations require separate review and authorization.
