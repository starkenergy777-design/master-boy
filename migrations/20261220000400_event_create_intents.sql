-- Additive pilot-only migration. Existing listing IDs and publication state remain unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE masterboy_events.create_intents (
  idempotency_key uuid PRIMARY KEY,
  fingerprint char(64) NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  listing_id uuid UNIQUE NOT NULL REFERENCES masterboy_events.listings(id) DEFERRABLE INITIALLY DEFERRED
);
ALTER TABLE masterboy_events.create_intents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_events.create_intents FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON masterboy_events.create_intents TO masterboy_app;
CREATE POLICY event_create_intent_read ON masterboy_events.create_intents
  FOR SELECT TO masterboy_app USING (true);
CREATE POLICY event_create_intent_create ON masterboy_events.create_intents
  FOR INSERT TO masterboy_app WITH CHECK (true);
DO $$ BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT ON masterboy_events.create_intents
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  END IF;
END $$;
COMMIT;
