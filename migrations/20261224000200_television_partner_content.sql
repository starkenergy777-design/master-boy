-- Independent, bounded creative for each existing advertising partner.
-- The active TV source and Super Admin content retain the original protected setting.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA IF NOT EXISTS masterboy_tv;
REVOKE ALL ON SCHEMA masterboy_tv FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_tv TO masterboy_app;
CREATE TABLE masterboy_tv.partner_content (
  ad_id text PRIMARY KEY CHECK (length(ad_id) BETWEEN 1 AND 128),
  message text NOT NULL CHECK (length(message)<=240),
  photo text NOT NULL DEFAULT '' CHECK (length(photo)<=133359),
  revision uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE masterboy_tv.partner_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_tv.partner_content FORCE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_tv.partner_content FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_tv.partner_content TO masterboy_app;
CREATE POLICY tv_partner_backend ON masterboy_tv.partner_content TO masterboy_app USING (true) WITH CHECK (true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_tv.partner_content
FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
-- Confirmed receipts and independent paid periods; no legacy simulated payments.
CREATE TABLE masterboy_tv.orders (
 id uuid PRIMARY KEY,
 ad_id text NOT NULL CHECK (length(ad_id) BETWEEN 1 AND 128),
 owner_id text NOT NULL CHECK (length(owner_id) BETWEEN 1 AND 128),
 request_key uuid NOT NULL,
 amount_minor integer NOT NULL CHECK (amount_minor BETWEEN 1 AND 100000000),
 duration_days integer NOT NULL CHECK (duration_days BETWEEN 1 AND 3650),
 environment text NOT NULL CHECK (environment IN ('live','sandbox')),
 terms_version text NOT NULL,
 bank_id text UNIQUE CHECK (bank_id IS NULL OR bank_id ~ '^[A-Za-z0-9_-]{1,128}$'),
 redirect_url text,
 state text NOT NULL CHECK (state IN ('PENDING','ACTIVE','FAILED','REVIEW','REFUNDED')),
 settled_minor integer NOT NULL DEFAULT 0 CHECK (settled_minor>=0),
 refunded_minor integer NOT NULL DEFAULT 0 CHECK (refunded_minor BETWEEN 0 AND settled_minor),
 starts_at timestamptz,
 expires_at timestamptz,
 paid_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(ad_id,owner_id,request_key),
 CHECK (state<>'ACTIVE' OR (bank_id IS NOT NULL AND settled_minor=amount_minor AND refunded_minor=0 AND starts_at IS NOT NULL AND expires_at>starts_at AND paid_at IS NOT NULL))
);
CREATE UNIQUE INDEX tv_one_unresolved_order ON masterboy_tv.orders(ad_id) WHERE state IN ('PENDING','REVIEW');
CREATE INDEX tv_ad_paid_period ON masterboy_tv.orders(ad_id,owner_id,expires_at DESC) WHERE state='ACTIVE';
ALTER TABLE masterboy_tv.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_tv.orders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_tv.orders FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_tv.orders TO masterboy_app;
CREATE POLICY tv_order_backend ON masterboy_tv.orders TO masterboy_app USING (true) WITH CHECK (true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_tv.orders
FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
