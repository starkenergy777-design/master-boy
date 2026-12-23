-- Separate optional marketing push state; no existing accounts or staff subscriptions changed.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS masterboy_staff.member_push_consent (
  user_id varchar(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  enabled boolean NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS masterboy_staff.member_push_consent_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id varchar(64) NOT NULL,
  enabled boolean NOT NULL,
  version text NOT NULL,
  lang text NOT NULL CHECK(lang IN ('ka','ru','en')),
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_push_consent_log_user ON masterboy_staff.member_push_consent_log(user_id,at);
CREATE TABLE IF NOT EXISTS masterboy_staff.member_push_subscriptions (
  endpoint text PRIMARY KEY,
  user_id varchar(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_hash char(64) NOT NULL,
  subscription jsonb NOT NULL,
  lang text NOT NULL CHECK(lang IN ('ka','ru','en')),
  refreshed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_push_subscriptions_user ON masterboy_staff.member_push_subscriptions(user_id,refreshed_at DESC);
CREATE TABLE IF NOT EXISTS masterboy_staff.member_push_schedule (
  singleton boolean PRIMARY KEY CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  weekday integer NOT NULL DEFAULT 1 CHECK(weekday BETWEEN 1 AND 7),
  hour integer NOT NULL DEFAULT 10 CHECK(hour BETWEEN 0 AND 23),
  last_run_at timestamptz,
  last_accepted integer CHECK(last_accepted>=0),
  last_candidates integer CHECK(last_candidates>=0)
);
INSERT INTO masterboy_staff.member_push_schedule(singleton) VALUES(true) ON CONFLICT DO NOTHING;
DO $$
DECLARE n text;
BEGIN
  FOREACH n IN ARRAY ARRAY['member_push_consent','member_push_consent_log','member_push_subscriptions','member_push_schedule'] LOOP
    EXECUTE format('ALTER TABLE masterboy_staff.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE masterboy_staff.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON masterboy_staff.%I FROM PUBLIC, anon, authenticated',n);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON masterboy_staff.%I TO masterboy_app',n);
    EXECUTE format('CREATE POLICY member_push_backend ON masterboy_staff.%I TO masterboy_app USING (true) WITH CHECK (true)',n);
    EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_staff.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',n);
  END LOOP;
END $$;
-- Account deletion terminates processing; retain only its consent history
-- for the statutory post-termination period rather than keeping it indefinitely.
CREATE FUNCTION masterboy_staff.member_push_consent_removed() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,masterboy_staff AS $$
BEGIN
  IF OLD.enabled THEN
    INSERT INTO masterboy_staff.member_push_consent_log(user_id,enabled,version,lang)
    VALUES(OLD.user_id,false,'member-marketing-push-v1',COALESCE((SELECT lang FROM masterboy_staff.member_push_consent_log WHERE user_id=OLD.user_id ORDER BY at DESC LIMIT 1),'ka'));
  END IF;
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION masterboy_staff.member_push_consent_removed() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION masterboy_staff.member_push_consent_removed() TO masterboy_app;
CREATE TRIGGER member_push_account_termination AFTER DELETE ON masterboy_staff.member_push_consent
FOR EACH ROW EXECUTE FUNCTION masterboy_staff.member_push_consent_removed();
COMMIT;
