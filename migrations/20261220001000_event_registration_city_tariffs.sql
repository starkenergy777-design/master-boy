-- Registration prices may override the category default by city.
-- Orders and entitlements remain once per business/category, not per city.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE masterboy_events.tariffs DROP CONSTRAINT tariffs_check;
COMMIT;
