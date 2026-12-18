-- Anonymous daily interaction measurements, separate from accounts and payments.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA masterboy_growth;
REVOKE ALL ON SCHEMA masterboy_growth FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA masterboy_growth TO masterboy_app;
CREATE TABLE masterboy_growth.started (
  singleton boolean PRIMARY KEY CHECK(singleton),
  started_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO masterboy_growth.started(singleton) VALUES(true);
CREATE TABLE masterboy_growth.daily_events (
  day date NOT NULL, browser_id varchar(64) NOT NULL CHECK(browser_id ~ '^[a-f0-9]{64}$'),
  event varchar(40) NOT NULL, city_id varchar(64) NOT NULL DEFAULT '',
  profession_id varchar(64) NOT NULL DEFAULT '', detail varchar(24) NOT NULL DEFAULT '',
  PRIMARY KEY(day,browser_id,event,city_id,profession_id,detail)
);
ALTER TABLE masterboy_growth.started ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_growth.daily_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA masterboy_growth FROM PUBLIC,anon,authenticated;
GRANT SELECT ON masterboy_growth.started TO masterboy_app;
GRANT SELECT,INSERT,DELETE ON masterboy_growth.daily_events TO masterboy_app;
CREATE POLICY growth_started_backend ON masterboy_growth.started TO masterboy_app USING(true);
CREATE POLICY growth_events_backend ON masterboy_growth.daily_events TO masterboy_app USING(true) WITH CHECK(true);
DO $$ BEGIN
 IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
  EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR DELETE ON masterboy_growth.daily_events FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
 END IF;
END $$;
COMMIT;
