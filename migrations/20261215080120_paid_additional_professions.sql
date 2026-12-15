-- Additive entitlement storage. Primary professions, prices and memberships stay intact.
CREATE TABLE public.craftsman_additional_professions (
  id varchar(64) PRIMARY KEY,
  craftsman_id varchar(64) NOT NULL REFERENCES public.craftsmen(id) ON DELETE CASCADE,
  city_id varchar(64) NOT NULL REFERENCES public.cities(id),
  profession_id varchar(64) NOT NULL REFERENCES public.professions(id),
  status craftsman_status NOT NULL DEFAULT 'ACTIVE',
  starts_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  last_payment_id varchar(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(craftsman_id, profession_id),
  CHECK(expires_at > starts_at)
);
CREATE INDEX craftsman_additional_professions_category
  ON public.craftsman_additional_professions(city_id,profession_id,expires_at);
ALTER TABLE public.craftsman_additional_professions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.craftsman_additional_professions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.craftsman_additional_professions TO masterboy_app;
CREATE POLICY craftsman_additional_professions_backend ON public.craftsman_additional_professions
  TO masterboy_app USING(true) WITH CHECK(true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE
  ON public.craftsman_additional_professions FOR EACH STATEMENT
  EXECUTE FUNCTION masterboy_deploy.require_current_writer();
