-- Isolated Events service controls. No settings, users, sales or entitlements in other modules change.
BEGIN;
SET LOCAL lock_timeout='5s';

CREATE TABLE masterboy_events.service_settings (
  kind varchar(12) PRIMARY KEY CHECK (kind IN ('hall','organizer')),
  sms_enabled boolean NOT NULL DEFAULT false,
  revision int NOT NULL DEFAULT 1 CHECK (revision > 0)
);
INSERT INTO masterboy_events.service_settings(kind) VALUES ('hall'), ('organizer');

CREATE TABLE masterboy_events.tariffs (
  kind varchar(12) NOT NULL REFERENCES masterboy_events.service_settings(kind),
  city_id varchar(64) NOT NULL CHECK (city_id = '' OR city_id ~ '^[a-zA-Z0-9_-]{1,64}$'),
  product varchar(16) NOT NULL CHECK (product IN ('registration','top15','color')),
  amount_minor int NOT NULL CHECK (amount_minor BETWEEN 0 AND 50000),
  CHECK (product <> 'registration' OR city_id = ''),
  PRIMARY KEY(kind,city_id,product)
);
INSERT INTO masterboy_events.tariffs(kind,city_id,product,amount_minor)
SELECT kind,'',product,0 FROM masterboy_events.service_settings
CROSS JOIN (VALUES ('registration'),('top15'),('color')) p(product);

CREATE TABLE masterboy_events.staff_scopes (
  kind varchar(12) NOT NULL REFERENCES masterboy_events.service_settings(kind),
  user_id varchar(64) NOT NULL CHECK (char_length(btrim(user_id)) > 0),
  enabled boolean NOT NULL,
  PRIMARY KEY(kind,user_id)
);

ALTER TABLE masterboy_events.service_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_events.tariffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_events.staff_scopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_events.service_settings, masterboy_events.tariffs, masterboy_events.staff_scopes
  FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE(sms_enabled,revision) ON masterboy_events.service_settings TO masterboy_app;
GRANT SELECT, INSERT, UPDATE(amount_minor), DELETE ON masterboy_events.tariffs TO masterboy_app;
GRANT SELECT, INSERT, UPDATE(enabled) ON masterboy_events.staff_scopes TO masterboy_app;
CREATE POLICY event_service_settings_backend ON masterboy_events.service_settings
  TO masterboy_app USING (true) WITH CHECK (true);
CREATE POLICY event_tariffs_read ON masterboy_events.tariffs
  FOR SELECT TO masterboy_app USING (true);
CREATE POLICY event_tariffs_insert ON masterboy_events.tariffs
  FOR INSERT TO masterboy_app WITH CHECK (true);
CREATE POLICY event_tariffs_update ON masterboy_events.tariffs
  FOR UPDATE TO masterboy_app USING (true) WITH CHECK (true);
CREATE POLICY event_tariffs_delete_override ON masterboy_events.tariffs
  FOR DELETE TO masterboy_app USING (city_id <> '');
CREATE POLICY event_staff_scopes_backend ON masterboy_events.staff_scopes
  TO masterboy_app USING (true) WITH CHECK (true);

DO $$ BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    CREATE TRIGGER deployment_writer_fence BEFORE UPDATE ON masterboy_events.service_settings
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_events.tariffs
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
    CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON masterboy_events.staff_scopes
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
  END IF;
END $$;
COMMIT;
