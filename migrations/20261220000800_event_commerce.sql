-- Independent event commerce ledger. Never edits craftsman/restaurant membership.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_events.orders (
  id uuid PRIMARY KEY, listing_id uuid NOT NULL REFERENCES masterboy_events.listings(id),
  kind varchar(12) NOT NULL CHECK(kind IN ('hall','organizer')),
  city_id varchar(64) NOT NULL, product varchar(16) NOT NULL CHECK(product IN ('registration','top15','color')),
  request_key uuid NOT NULL, amount_minor int NOT NULL CHECK(amount_minor>=0),
  environment varchar(8) CHECK(environment IN ('live','sandbox')),
  terms_version varchar(100), bank_id varchar(128), redirect_url text,
  state varchar(16) NOT NULL CHECK(state IN ('PENDING','ACTIVE','FAILED','REVIEW','REFUNDED')),
  settled_minor int NOT NULL DEFAULT 0 CHECK(settled_minor>=0), refunded_minor int NOT NULL DEFAULT 0 CHECK(refunded_minor>=0),
  paid_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(listing_id,request_key), UNIQUE(environment,bank_id),
  CHECK((product='registration')=(city_id='')),
  CHECK((amount_minor=0 AND environment IS NULL AND bank_id IS NULL AND state='ACTIVE') OR
        (amount_minor>0 AND environment IS NOT NULL AND terms_version IS NOT NULL)),
  CHECK(refunded_minor<=settled_minor)
);
CREATE UNIQUE INDEX event_pending_product ON masterboy_events.orders(listing_id,city_id,product) WHERE state IN ('PENDING','REVIEW');
CREATE INDEX event_paid_receipts ON masterboy_events.orders(updated_at,id) WHERE bank_id IS NOT NULL;
CREATE TABLE masterboy_events.entitlements(
  listing_id uuid NOT NULL REFERENCES masterboy_events.listings(id),
  kind varchar(12) NOT NULL CHECK(kind IN ('hall','organizer')),
  city_id varchar(64) NOT NULL, product varchar(16) NOT NULL CHECK(product IN ('registration','top15','color')),
  order_id uuid NOT NULL REFERENCES masterboy_events.orders(id),
  starts_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
  PRIMARY KEY(listing_id,city_id,product),
  CHECK(expires_at>starts_at), CHECK((product='registration')=(city_id=''))
);
CREATE INDEX event_entitlement_capacity ON masterboy_events.entitlements(kind,city_id,product,expires_at);
ALTER TABLE masterboy_events.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_events.entitlements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_events.orders,masterboy_events.entitlements FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON masterboy_events.orders,masterboy_events.entitlements TO masterboy_app;
CREATE POLICY event_order_backend ON masterboy_events.orders TO masterboy_app USING(true) WITH CHECK(true);
CREATE POLICY event_entitlement_backend ON masterboy_events.entitlements TO masterboy_app USING(true) WITH CHECK(true);
DO $$ BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.orders FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.entitlements FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  END IF;
END $$;
COMMIT;
