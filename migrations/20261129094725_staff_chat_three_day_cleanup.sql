-- Only the private staff chat receives a persisted 72-hour full-clear schedule.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE masterboy_staff.retention (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  cycle bigint NOT NULL DEFAULT 1 CHECK(cycle > 0),
  reset_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '72 hours')
);
INSERT INTO masterboy_staff.retention(singleton) VALUES(true);
ALTER TABLE masterboy_staff.retention ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_staff.retention FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON masterboy_staff.retention TO masterboy_app;
CREATE POLICY backend_retention ON masterboy_staff.retention TO masterboy_app USING(true) WITH CHECK(true);
CREATE TRIGGER deployment_writer_fence BEFORE UPDATE ON masterboy_staff.retention
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
GRANT DELETE ON masterboy_staff.messages TO masterboy_app;
CREATE POLICY backend_messages_cleanup ON masterboy_staff.messages FOR DELETE TO masterboy_app USING(true);
DROP TRIGGER deployment_writer_fence ON masterboy_staff.messages;
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR DELETE ON masterboy_staff.messages
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
