-- Pilot-only compatible upgrade: listings already in a test database start at revision 1.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE masterboy_events.listings
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);
COMMIT;
