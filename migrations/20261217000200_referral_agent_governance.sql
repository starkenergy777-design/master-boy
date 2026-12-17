BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE TABLE public.referral_agent_proposals (
 id text PRIMARY KEY, code text NOT NULL UNIQUE, actor_id text NOT NULL,
 audience text NOT NULL CHECK(audience IN ('PRIVATE','SHARED')),chat_cycle text,
 payload jsonb NOT NULL, digest text NOT NULL, electorate jsonb NOT NULL,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','EXECUTED','REJECTED','EXPIRED','STALE')),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,
 executed_at timestamptz,result jsonb, CHECK(expires_at>created_at)
);
CREATE INDEX referral_agent_pending ON public.referral_agent_proposals(expires_at) WHERE status='PENDING';
CREATE TABLE public.referral_agent_votes (
 proposal_id text NOT NULL REFERENCES public.referral_agent_proposals(id),
 user_id text NOT NULL, decision text NOT NULL CHECK(decision IN ('APPROVE','REJECT')),
 acknowledged boolean NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(proposal_id,user_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['referral_agent_proposals','referral_agent_votes'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.%I TO masterboy_app',t);
  EXECUTE format('CREATE POLICY referral_agent_backend ON public.%I TO masterboy_app USING(true) WITH CHECK(true)',t);
  EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',t);
 END LOOP;
END $$;
COMMIT;
