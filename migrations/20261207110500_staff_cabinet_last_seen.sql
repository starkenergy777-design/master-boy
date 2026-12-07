-- Last confirmed cabinet activity only, never an activity history.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE masterboy_staff.cabinet_last_seen (
  user_id varchar(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL
);
ALTER TABLE masterboy_staff.cabinet_last_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_staff.cabinet_last_seen FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_staff.cabinet_last_seen TO masterboy_app;
CREATE POLICY backend_cabinet_last_seen ON masterboy_staff.cabinet_last_seen TO masterboy_app USING (true) WITH CHECK (true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_staff.cabinet_last_seen
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
