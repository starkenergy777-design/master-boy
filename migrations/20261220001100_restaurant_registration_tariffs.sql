BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_restaurant_top15.registration_tariffs (
 scope text PRIMARY KEY CHECK(length(scope) BETWEEN 1 AND 64),
 amount_minor integer NOT NULL CHECK(amount_minor BETWEEN 0 AND 10000000)
);
INSERT INTO masterboy_restaurant_top15.registration_tariffs VALUES ('*',0);
CREATE TABLE masterboy_restaurant_top15.registration_orders (
 id uuid PRIMARY KEY,
 account_phone varchar(16),
 password_hash varchar(255),
 venue jsonb,
 city_id varchar(64) NOT NULL,
 amount_minor integer NOT NULL CHECK(amount_minor BETWEEN 1 AND 10000000),
 environment text NOT NULL CHECK(environment IN ('sandbox','live')),
 terms_version text NOT NULL,
 bank_id varchar(128),
 redirect_url text,
 state text NOT NULL CHECK(state IN ('PENDING','ACTIVE','FAILED','REVIEW','REFUNDED')),
 settled_minor integer NOT NULL DEFAULT 0 CHECK(settled_minor>=0),
 refunded_minor integer NOT NULL DEFAULT 0 CHECK(refunded_minor>=0),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK ((state='PENDING')=(account_phone IS NOT NULL AND password_hash IS NOT NULL AND venue IS NOT NULL))
);
CREATE UNIQUE INDEX restaurant_registration_active_phone ON masterboy_restaurant_top15.registration_orders(account_phone) WHERE state='PENDING';
CREATE UNIQUE INDEX restaurant_registration_bank_id ON masterboy_restaurant_top15.registration_orders(environment,bank_id) WHERE bank_id IS NOT NULL;
ALTER TABLE masterboy_restaurant_top15.registration_tariffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_restaurant_top15.registration_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_restaurant_top15.registration_tariffs,masterboy_restaurant_top15.registration_orders FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON masterboy_restaurant_top15.registration_tariffs TO masterboy_app;
GRANT SELECT,INSERT,UPDATE ON masterboy_restaurant_top15.registration_orders TO masterboy_app;
CREATE POLICY restaurant_registration_tariff_backend ON masterboy_restaurant_top15.registration_tariffs TO masterboy_app USING(true) WITH CHECK(true);
CREATE POLICY restaurant_registration_order_backend ON masterboy_restaurant_top15.registration_orders TO masterboy_app USING(true) WITH CHECK(true);
DO $$ BEGIN
 IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
  CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_restaurant_top15.registration_tariffs FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_restaurant_top15.registration_orders FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
 END IF;
END $$;
COMMIT;
