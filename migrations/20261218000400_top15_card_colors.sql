-- Independent optional visual add-on. No changes to existing membership rows,
-- capacity, tariffs, sorting, payment orders or entitlements.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA masterboy_card_color;
REVOKE ALL ON SCHEMA masterboy_card_color FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_card_color TO masterboy_app;
CREATE TABLE masterboy_card_color.prices (
 kind text PRIMARY KEY CHECK(kind IN ('craftsman','restaurant')),
 amount_minor integer CHECK(amount_minor BETWEEN 1 AND 10000000),
 updated_by varchar(64),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO masterboy_card_color.prices(kind) VALUES ('craftsman'),('restaurant');
CREATE TABLE masterboy_card_color.grants (
 kind text NOT NULL REFERENCES masterboy_card_color.prices(kind),
 membership_id varchar(64) NOT NULL,
 enabled boolean NOT NULL,
 updated_by varchar(64) NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(kind,membership_id)
);
CREATE TABLE masterboy_card_color.orders (
 id uuid PRIMARY KEY,
 kind text NOT NULL REFERENCES masterboy_card_color.prices(kind),
 membership_id varchar(64) NOT NULL,
 owner_id varchar(64) NOT NULL,
 request_key uuid NOT NULL,
 amount_minor integer NOT NULL CHECK(amount_minor BETWEEN 1 AND 10000000),
 environment text NOT NULL CHECK(environment IN ('sandbox','live')),
 terms_version text NOT NULL,
 quoted_end timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'PENDING' CHECK(state IN ('PENDING','PAID','FAILED','REVIEW','REFUNDED')),
 bank_id varchar(128),
 redirect_url varchar(2048),
 gross_minor integer NOT NULL DEFAULT 0 CHECK(gross_minor BETWEEN 0 AND amount_minor),
 refunded_minor integer NOT NULL DEFAULT 0 CHECK(refunded_minor BETWEEN 0 AND gross_minor),
 review_reason text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(owner_id,request_key),
 UNIQUE(environment,bank_id)
);
CREATE UNIQUE INDEX card_color_one_purchase ON masterboy_card_color.orders(kind,membership_id)
 WHERE state IN ('PENDING','PAID');
CREATE INDEX card_color_receipts ON masterboy_card_color.orders(updated_at) WHERE bank_id IS NOT NULL;
ALTER TABLE masterboy_card_color.prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_card_color.grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_card_color.orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA masterboy_card_color FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE ON masterboy_card_color.prices TO masterboy_app;
GRANT SELECT,INSERT,UPDATE ON masterboy_card_color.grants,masterboy_card_color.orders TO masterboy_app;
CREATE POLICY color_price_backend ON masterboy_card_color.prices TO masterboy_app USING(true) WITH CHECK(true);
CREATE POLICY color_grant_backend ON masterboy_card_color.grants TO masterboy_app USING(true) WITH CHECK(true);
CREATE POLICY color_order_backend ON masterboy_card_color.orders TO masterboy_app USING(true) WITH CHECK(true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_card_color.prices FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_card_color.grants FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_card_color.orders FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
