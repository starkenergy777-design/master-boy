-- Optional, bounded organizer profile logo. No backfill.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE masterboy_events.listings
  ADD COLUMN organizer_logo text,
  ADD CONSTRAINT event_organizer_logo_only
    CHECK (organizer_logo IS NULL OR
      (kind = 'organizer' AND octet_length(organizer_logo) <= 32791
       AND left(organizer_logo, 23) = 'data:image/webp;base64,'));
COMMIT;
