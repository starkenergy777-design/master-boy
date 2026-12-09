-- Private, reversible account-abuse controls. No change to existing access by
-- this migration alone; the server flag controls enforcement.
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE SCHEMA masterboy_block;
REVOKE ALL ON SCHEMA masterboy_block FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA masterboy_block TO masterboy_app;
CREATE TABLE masterboy_block.observed_access (
  user_id varchar(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  browser_id text NOT NULL CHECK (browser_id ~ '^[a-f0-9]{64}$'),
  ip inet,
  ip_key text GENERATED ALWAYS AS (COALESCE(host(ip), '')) STORED,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,browser_id,ip_key)
);
CREATE INDEX ON masterboy_block.observed_access(last_seen);
CREATE INDEX ON masterboy_block.observed_access(ip_key,last_seen DESC) WHERE ip_key <> '';
CREATE TABLE masterboy_block.cases (
  user_id varchar(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  case_id uuid NOT NULL UNIQUE,
  blocked_at timestamptz,
  blocked_by varchar(64),
  mode text NOT NULL DEFAULT 'partial' CHECK (mode IN ('partial','full')),
  released_at timestamptz,
  phones text[] NOT NULL,
  bank_accounts text[] NOT NULL,
  profiles jsonb NOT NULL CHECK (jsonb_typeof(profiles) = 'array'),
  observed jsonb NOT NULL CHECK (jsonb_typeof(observed) = 'array')
);
CREATE TABLE masterboy_block.report_access (
  id uuid PRIMARY KEY,
  user_id varchar(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  case_id uuid NOT NULL,
  actor_id varchar(64) NOT NULL,
  action text NOT NULL CHECK (action IN ('VIEW','EXPORT')),
  accessed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON masterboy_block.report_access(user_id,accessed_at);
-- Already-blocked profiles: preserve known identifiers only. Historic
-- IP/browser data was not recorded and must not be guessed from other logs.
INSERT INTO masterboy_block.cases(user_id, case_id, blocked_at, blocked_by, phones, bank_accounts, profiles, observed)
SELECT u.id, gen_random_uuid(), a.created_at, a.actor_id,
       array_agg(DISTINCT ph.phone) FILTER (WHERE length(ph.phone) > 0),
       COALESCE(array_agg(DISTINCT b.iban) FILTER (WHERE length(b.iban) > 0), ARRAY[]::text[]),
       jsonb_agg(DISTINCT jsonb_build_object('id', c.id, 'name', c.name, 'cityId', c.city_id, 'professionId', c.profession_id)), '[]'
FROM public.users u JOIN public.craftsmen c ON c.user_id = u.id AND c.status NOT IN ('DELETED','PURGED')
CROSS JOIN LATERAL (VALUES (regexp_replace(u.phone,'[^0-9]','','g')), (regexp_replace(c.phone,'[^0-9]','','g'))) ph(phone)
CROSS JOIN LATERAL (VALUES (upper(regexp_replace(COALESCE(c.bank_account,''),'[[:space:]-]','','g')))) b(iban)
LEFT JOIN LATERAL (
  SELECT created_at,actor_id FROM public.audit_logs
    WHERE action = 'BLOCK_USER' AND target_id = u.id
    ORDER BY created_at DESC,id DESC LIMIT 1
) a ON true
WHERE u.status = 'BLOCKED' AND 'CRAFTSMAN'=ANY(u.roles)
  AND NOT (u.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[])
GROUP BY u.id,a.created_at,a.actor_id
HAVING count(*) FILTER (WHERE length(ph.phone) > 0) > 0;

DO $$
DECLARE n text;
BEGIN
  FOREACH n IN ARRAY ARRAY['observed_access','cases','report_access'] LOOP
    EXECUTE format('ALTER TABLE masterboy_block.%I ENABLE ROW LEVEL SECURITY',n);
    EXECUTE format('ALTER TABLE masterboy_block.%I FORCE ROW LEVEL SECURITY',n);
    EXECUTE format('REVOKE ALL ON masterboy_block.%I FROM PUBLIC, anon, authenticated',n);
    EXECUTE format('CREATE POLICY block_backend ON masterboy_block.%I TO masterboy_app USING (true) WITH CHECK (true)',n);
    EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_block.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',n);
  END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON masterboy_block.observed_access TO masterboy_app;
GRANT SELECT, INSERT, UPDATE ON masterboy_block.cases TO masterboy_app;
GRANT SELECT, INSERT ON masterboy_block.report_access TO masterboy_app;
COMMIT;
