-- Restaurant placement and money ledger. Never allocates any craftsman slot.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA masterboy_restaurant_top15;
REVOKE ALL ON SCHEMA masterboy_restaurant_top15 FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_restaurant_top15 TO masterboy_app;
CREATE TABLE masterboy_restaurant_top15.city_config (
  city_id varchar(64) PRIMARY KEY REFERENCES public.cities(id) ON DELETE RESTRICT,
  amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 1 AND 10000000),
  campaign_id uuid,
  campaign_limit integer,
  campaign_starts_at timestamptz,
  campaign_ends_at timestamptz,
  CHECK ((campaign_id IS NULL AND campaign_limit IS NULL AND campaign_starts_at IS NULL AND campaign_ends_at IS NULL)
    OR (campaign_id IS NOT NULL AND campaign_limit IS NOT NULL AND campaign_limit BETWEEN 1 AND 100000
      AND campaign_starts_at IS NOT NULL AND campaign_ends_at IS NOT NULL AND campaign_starts_at < campaign_ends_at)),
  updated_by varchar(64) REFERENCES public.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE masterboy_restaurant_top15.orders (
  id uuid PRIMARY KEY,
  client_request_id uuid NOT NULL,
  restaurant_id varchar(64) NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT,
  city_id varchar(64) NOT NULL REFERENCES public.cities(id) ON DELETE RESTRICT,
  slot smallint NOT NULL CHECK (slot BETWEEN 1 AND 15),
  amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 0 AND 10000000),
  currency char(3) NOT NULL DEFAULT 'GEL' CHECK (currency='GEL'),
  campaign_id uuid,
  environment text CHECK (environment IN ('sandbox','live')),
  terms_version varchar(100),
  bank_id varchar(128),
  redirect_url varchar(2048),
  state text NOT NULL CHECK (state IN ('PENDING','ACTIVE','EXPIRED','FAILED','STALE','REVIEW','REFUNDED')),
  review_reason text,
  gross_minor integer NOT NULL DEFAULT 0 CHECK (gross_minor BETWEEN 0 AND 10000000),
  refunded_minor integer NOT NULL DEFAULT 0,
  CHECK (refunded_minor BETWEEN 0 AND gross_minor),
  CHECK ((campaign_id IS NOT NULL AND amount_minor=0 AND environment IS NULL AND terms_version IS NULL AND bank_id IS NULL AND redirect_url IS NULL)
     OR (campaign_id IS NULL AND amount_minor>0 AND environment IS NOT NULL AND terms_version IS NOT NULL)),
  starts_at timestamptz,
  ends_at timestamptz,
  CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
  CHECK (state NOT IN ('ACTIVE','EXPIRED') OR (starts_at IS NOT NULL AND ends_at IS NOT NULL)),
  CHECK (ends_at IS NULL OR ends_at=starts_at+interval '720 hours'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (restaurant_id, client_request_id),
  UNIQUE (environment, bank_id)
);
CREATE UNIQUE INDEX restaurant_top15_slot ON masterboy_restaurant_top15.orders(city_id,slot) WHERE state IN ('PENDING','ACTIVE');
CREATE UNIQUE INDEX restaurant_top15_venue ON masterboy_restaurant_top15.orders(restaurant_id) WHERE state IN ('PENDING','ACTIVE');
CREATE UNIQUE INDEX restaurant_top15_campaign_venue ON masterboy_restaurant_top15.orders(city_id,campaign_id,restaurant_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX restaurant_top15_campaign_budget ON masterboy_restaurant_top15.orders(city_id,campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX restaurant_top15_pending ON masterboy_restaurant_top15.orders(created_at,id) WHERE state='PENDING';
ALTER TABLE masterboy_restaurant_top15.city_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_restaurant_top15.orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA masterboy_restaurant_top15 FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_restaurant_top15.city_config, masterboy_restaurant_top15.orders TO masterboy_app;
CREATE POLICY restaurant_top15_config_backend ON masterboy_restaurant_top15.city_config TO masterboy_app USING (true) WITH CHECK (true);
CREATE POLICY restaurant_top15_order_backend ON masterboy_restaurant_top15.orders TO masterboy_app USING (true) WITH CHECK (true);
-- Use the existing deployment writer fence when applying on the production-aligned branch.
DO $$
BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_restaurant_top15.city_config FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_restaurant_top15.orders FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
  END IF;
END $$;
COMMIT;
