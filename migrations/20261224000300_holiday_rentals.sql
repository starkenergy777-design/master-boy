-- Conversion only when there is no existing event business or order to migrate.
BEGIN;
SET LOCAL lock_timeout='5s';
LOCK TABLE masterboy_events.listings, masterboy_events.businesses, masterboy_events.orders, masterboy_events.entitlements, masterboy_events.service_settings, masterboy_events.tariffs, masterboy_events.staff_scopes, masterboy_events.top15_campaigns IN ACCESS EXCLUSIVE MODE;
LOCK TABLE masterboy_growth.daily_events IN SHARE ROW EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM masterboy_events.listings) OR EXISTS(SELECT 1 FROM masterboy_events.businesses)
 OR EXISTS(SELECT 1 FROM masterboy_events.orders) OR EXISTS(SELECT 1 FROM masterboy_events.entitlements)
 OR EXISTS(SELECT 1 FROM public.users WHERE 'EVENT_OWNER'=ANY(roles))
 THEN RAISE EXCEPTION 'Holiday rental conversion requires explicit migration of existing event records'; END IF;
END $$;
ALTER TABLE masterboy_events.listings ADD COLUMN rental_details jsonb, ADD COLUMN publication_consented_at timestamptz, ADD COLUMN owner_hidden boolean NOT NULL DEFAULT false;
-- Drop exactly the two legacy location rules verified in the live catalog.
ALTER TABLE masterboy_events.listings DROP CONSTRAINT listings_check, DROP CONSTRAINT listings_check1;
DROP INDEX masterboy_events.event_single_organizer;
ALTER TABLE masterboy_events.listings DROP CONSTRAINT event_organizer_logo_only, ADD CONSTRAINT holiday_host_logo CHECK(organizer_logo IS NULL OR (octet_length(organizer_logo)<=32791 AND left(organizer_logo,23)='data:image/webp;base64,'));
ALTER TABLE masterboy_events.listings
 ADD CONSTRAINT holiday_rental_location CHECK(cardinality(city_ids)=1 AND nullif(btrim(address),'') IS NOT NULL AND capacity IS NOT NULL AND capacity BETWEEN 1 AND 100),
 ADD CONSTRAINT holiday_rental_details_required CHECK(rental_details IS NOT NULL AND jsonb_typeof(rental_details)='object');
-- Remove obsolete event-specific overrides and permissions, not shared users or cities.
DELETE FROM masterboy_events.tariffs WHERE city_id<>'';
UPDATE masterboy_events.tariffs SET amount_minor=0 WHERE city_id='';
DELETE FROM masterboy_events.staff_scopes;
UPDATE masterboy_events.service_settings SET sms_enabled=false,revision=revision+1,sms_revision=sms_revision+1;
DELETE FROM masterboy_events.top15_campaigns;
DELETE FROM masterboy_growth.daily_events WHERE event LIKE 'hall\_%' OR event LIKE 'organizer\_%';
-- Stale pre-conversion clients must not repopulate the removed event metrics.
ALTER TABLE masterboy_growth.daily_events ADD CONSTRAINT no_legacy_event_metrics CHECK(event NOT LIKE 'hall\_%' AND event NOT LIKE 'organizer\_%');
COMMIT;
