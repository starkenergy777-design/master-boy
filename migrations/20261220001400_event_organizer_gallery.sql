-- Preserve existing gallery URLs and expand the element type for bounded WebP uploads.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE masterboy_events.listings
  ALTER COLUMN photos TYPE text[] USING photos::text[];
COMMIT;
