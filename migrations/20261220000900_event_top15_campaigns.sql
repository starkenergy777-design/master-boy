-- Events-only promotional quotes and immutable free TOP15 claims.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_events.top15_campaigns (
  id uuid PRIMARY KEY, kind varchar(12) NOT NULL REFERENCES masterboy_events.service_settings(kind),
  city_id varchar(64) NOT NULL REFERENCES public.cities(id),
  revision integer NOT NULL CHECK(revision>0), is_current boolean NOT NULL DEFAULT true,
  enabled boolean NOT NULL DEFAULT false, claim_limit integer NOT NULL CHECK(claim_limit BETWEEN 1 AND 100000),
  starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
  CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '366 days'),
  CHECK(is_current OR NOT enabled)
);
CREATE UNIQUE INDEX event_top15_campaign_scope ON masterboy_events.top15_campaigns(kind,city_id) WHERE is_current;
CREATE TABLE masterboy_events.top15_campaign_claims (
  campaign_id uuid NOT NULL REFERENCES masterboy_events.top15_campaigns(id),
  listing_id uuid NOT NULL REFERENCES masterboy_events.listings(id),
  order_id uuid NOT NULL UNIQUE REFERENCES masterboy_events.orders(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(campaign_id,listing_id)
);
ALTER TABLE masterboy_events.top15_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_events.top15_campaign_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_events.top15_campaigns,masterboy_events.top15_campaign_claims FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON masterboy_events.top15_campaigns TO masterboy_app;
GRANT SELECT,INSERT ON masterboy_events.top15_campaign_claims TO masterboy_app;
CREATE POLICY event_top15_campaign_backend ON masterboy_events.top15_campaigns TO masterboy_app USING(true) WITH CHECK(true);
CREATE POLICY event_top15_campaign_claim_backend ON masterboy_events.top15_campaign_claims TO masterboy_app USING(true) WITH CHECK(true);
DO $$ BEGIN
 IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
  CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.top15_campaigns FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  CREATE TRIGGER deployment_writer_fence BEFORE INSERT ON masterboy_events.top15_campaign_claims FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
 END IF;
END $$;
COMMIT;
