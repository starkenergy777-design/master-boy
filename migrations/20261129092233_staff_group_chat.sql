-- Private staff chat only; existing business rows and account fields are unchanged.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA masterboy_staff;
REVOKE ALL ON SCHEMA masterboy_staff FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_staff TO masterboy_app;

CREATE TABLE masterboy_staff.aliases (
  code text PRIMARY KEY CHECK (code ~ '^[0-9]{6}$'),
  user_id varchar(64) UNIQUE REFERENCES public.users(id) ON DELETE SET NULL
);
CREATE TABLE masterboy_staff.messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sender_name text NOT NULL CHECK (sender_name = 'Master boy' OR sender_name ~ '^[0-9]{6}$'),
  request_id uuid NOT NULL,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (sender_name, request_id)
);
ALTER TABLE masterboy_staff.aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE masterboy_staff.messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA masterboy_staff FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON masterboy_staff.aliases TO masterboy_app;
GRANT SELECT, INSERT ON masterboy_staff.messages TO masterboy_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA masterboy_staff TO masterboy_app;
CREATE POLICY backend_aliases ON masterboy_staff.aliases TO masterboy_app USING (true) WITH CHECK (true);
CREATE POLICY backend_messages_read ON masterboy_staff.messages FOR SELECT TO masterboy_app USING (true);
CREATE POLICY backend_messages_write ON masterboy_staff.messages FOR INSERT TO masterboy_app WITH CHECK (true);

CREATE FUNCTION masterboy_staff.assign_alias(p_user_id varchar) RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE candidate text;
BEGIN
  IF EXISTS (SELECT 1 FROM masterboy_staff.aliases WHERE user_id = p_user_id) THEN RETURN; END IF;
  FOR attempt IN 1..100 LOOP
    candidate := lpad(floor(random() * 1000000)::text, 6, '0');
    BEGIN
      INSERT INTO masterboy_staff.aliases(code,user_id) VALUES(candidate,p_user_id)
        ON CONFLICT(user_id) DO NOTHING;
      RETURN;
    EXCEPTION WHEN unique_violation THEN
      -- Retry a numeric-code collision; old codes remain reserved after deletion.
    END;
  END LOOP;
  RAISE EXCEPTION 'Could not allocate staff chat code';
END;
$$;
CREATE FUNCTION masterboy_staff.on_admin_created() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  PERFORM masterboy_staff.assign_alias(NEW.id);
  RETURN NEW;
END;
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA masterboy_staff FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA masterboy_staff TO masterboy_app;
CREATE TRIGGER staff_chat_admin_alias AFTER INSERT OR UPDATE OF roles ON public.users
  FOR EACH ROW WHEN ('ADMIN' = ANY(NEW.roles) AND NOT ('SUPER_ADMIN' = ANY(NEW.roles)))
  EXECUTE FUNCTION masterboy_staff.on_admin_created();

DO $$ DECLARE admin_record record;
BEGIN
  FOR admin_record IN SELECT id FROM public.users WHERE 'ADMIN'=ANY(roles) AND NOT ('SUPER_ADMIN'=ANY(roles)) LOOP
    PERFORM masterboy_staff.assign_alias(admin_record.id);
  END LOOP;
END $$;

CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_staff.aliases
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
CREATE TRIGGER deployment_writer_fence BEFORE INSERT ON masterboy_staff.messages
  FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
