-- Isolated event-directory MVP. No restaurant, commerce or account data changes.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA masterboy_events;
REVOKE ALL ON SCHEMA masterboy_events FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_events TO masterboy_app;
CREATE TABLE masterboy_events.businesses (
  id uuid PRIMARY KEY,
  name varchar(120) NOT NULL CHECK (char_length(btrim(name)) > 0),
  name_key varchar(160) NOT NULL,
  phone varchar(13) NOT NULL CHECK (phone ~ '^\+995[345][0-9]{8}$'),
  UNIQUE (name_key, phone)
);
CREATE TABLE masterboy_events.listings (
  id uuid PRIMARY KEY,
  business_id uuid NOT NULL REFERENCES masterboy_events.businesses(id),
  kind varchar(12) NOT NULL CHECK (kind IN ('hall', 'organizer')),
  city_ids varchar(64)[] NOT NULL CHECK (cardinality(city_ids) BETWEEN 1 AND 64),
  title varchar(120) NOT NULL CHECK (char_length(btrim(title)) > 0),
  description varchar(2500) NOT NULL DEFAULT '',
  address varchar(240),
  capacity int CHECK (capacity BETWEEN 1 AND 100000),
  event_types varchar(120)[] NOT NULL DEFAULT '{}' CHECK (cardinality(event_types) <= 12),
  services varchar(120)[] NOT NULL DEFAULT '{}' CHECK (cardinality(services) <= 12),
  price_text varchar(120),
  photos varchar(2048)[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 8),
  catering boolean NOT NULL DEFAULT false,
  status varchar(12) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'APPROVED', 'BLOCKED')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'hall' OR (cardinality(city_ids) = 1 AND nullif(btrim(address), '') IS NOT NULL AND capacity IS NOT NULL)),
  CHECK (kind <> 'organizer' OR (address IS NULL AND capacity IS NULL))
);
CREATE UNIQUE INDEX event_single_organizer ON masterboy_events.listings(business_id) WHERE kind = 'organizer';
CREATE INDEX event_listing_public ON masterboy_events.listings(kind, status, title, id);
CREATE INDEX event_listing_business ON masterboy_events.listings(business_id);
CREATE INDEX event_listing_cities ON masterboy_events.listings USING gin(city_ids);
ALTER TABLE masterboy_events.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_events.listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA masterboy_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_events.businesses, masterboy_events.listings TO masterboy_app;
CREATE POLICY event_business_backend ON masterboy_events.businesses TO masterboy_app USING (true) WITH CHECK (true);
CREATE POLICY event_listing_backend ON masterboy_events.listings TO masterboy_app USING (true) WITH CHECK (true);
DO $$ BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.businesses
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.listings
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  END IF;
END $$;
COMMIT;
