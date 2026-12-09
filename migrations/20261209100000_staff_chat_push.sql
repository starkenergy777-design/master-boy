-- Staff chat notification state only; existing chat and accounts are not modified.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE masterboy_staff.push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id varchar(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  subscription jsonb NOT NULL,
  lang text NOT NULL CHECK (lang IN ('ka','ru','en')),
  refreshed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON masterboy_staff.push_subscriptions(user_id,refreshed_at DESC);
CREATE TABLE masterboy_staff.push_read (
  user_id varchar(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  last_read_id bigint NOT NULL
);
CREATE TABLE masterboy_staff.push_key (
  singleton boolean PRIMARY KEY CHECK(singleton),
  public_key text NOT NULL,
  private_key text NOT NULL
);
DO $$
DECLARE n text;
BEGIN
  FOREACH n IN ARRAY ARRAY['push_subscriptions','push_read','push_key'] LOOP
    EXECUTE format('ALTER TABLE masterboy_staff.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE masterboy_staff.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON masterboy_staff.%I FROM PUBLIC, anon, authenticated',n);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON masterboy_staff.%I TO masterboy_app',n);
    EXECUTE format('CREATE POLICY staff_push_backend ON masterboy_staff.%I TO masterboy_app USING (true) WITH CHECK (true)',n);
    EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_staff.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',n);
  END LOOP;
END $$;
COMMIT;
