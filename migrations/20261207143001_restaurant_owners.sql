-- Requires the additive restaurants catalog migration. No existing records are rewritten.
BEGIN;
ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'RESTAURANT_OWNER';

-- One venue per owner in the first version. Fail rather than discarding
-- existing rows if a test database already contains inconsistent fixtures.
CREATE UNIQUE INDEX IF NOT EXISTS restaurants_one_venue_per_owner
  ON public.restaurants(owner_user_id);

CREATE POLICY restaurant_owner_read ON public.restaurants FOR SELECT TO masterboy_app
  USING (owner_user_id = current_setting('masterboy.restaurant_owner_id', true));
CREATE POLICY restaurant_owner_create ON public.restaurants FOR INSERT TO masterboy_app
  WITH CHECK (owner_user_id = current_setting('masterboy.restaurant_owner_id', true) AND status = 'DRAFT');
CREATE POLICY restaurant_owner_edit ON public.restaurants FOR UPDATE TO masterboy_app
  USING (owner_user_id = current_setting('masterboy.restaurant_owner_id', true) AND status IN ('DRAFT','ACTIVE'))
  WITH CHECK (owner_user_id = current_setting('masterboy.restaurant_owner_id', true) AND status IN ('DRAFT','ACTIVE'));

-- The runtime can insert profiles and edit only profile fields. Restaurant
-- status and identity are never owner-editable.
GRANT INSERT (id, owner_user_id, city_id, name, address, phone, latitude, longitude, description)
  ON public.restaurants TO masterboy_app;
GRANT UPDATE (city_id, name, address, phone, latitude, longitude, description, updated_at)
  ON public.restaurants TO masterboy_app;

CREATE POLICY restaurant_dish_owner_read ON public.restaurant_dishes FOR SELECT TO masterboy_app
  USING (EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id
                  AND r.owner_user_id = current_setting('masterboy.restaurant_owner_id', true)));
CREATE POLICY restaurant_dish_owner_create ON public.restaurant_dishes FOR INSERT TO masterboy_app
  WITH CHECK (EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id
                      AND r.owner_user_id = current_setting('masterboy.restaurant_owner_id', true)
                      AND r.status IN ('DRAFT','ACTIVE')));
CREATE POLICY restaurant_dish_owner_edit ON public.restaurant_dishes FOR UPDATE TO masterboy_app
  USING (EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id
                 AND r.owner_user_id = current_setting('masterboy.restaurant_owner_id', true)
                 AND r.status IN ('DRAFT','ACTIVE')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id
                      AND r.owner_user_id = current_setting('masterboy.restaurant_owner_id', true)
                      AND r.status IN ('DRAFT','ACTIVE')));
CREATE POLICY restaurant_dish_owner_remove ON public.restaurant_dishes FOR DELETE TO masterboy_app
  USING (EXISTS (SELECT 1 FROM public.restaurants r WHERE r.id = restaurant_id
                 AND r.owner_user_id = current_setting('masterboy.restaurant_owner_id', true)
                 AND r.status IN ('DRAFT','ACTIVE')));

GRANT INSERT (id, restaurant_id, name, description, price_tetri, is_available, display_order)
  ON public.restaurant_dishes TO masterboy_app;
GRANT UPDATE (name, description, price_tetri, is_available, display_order, updated_at)
  ON public.restaurant_dishes TO masterboy_app;
GRANT DELETE ON public.restaurant_dishes TO masterboy_app;
-- The ordinary service role cannot directly UPDATE the status column.
-- Both the read policy and the isolated status function verify the persisted
-- staff account; callers must also check the authenticated session in Express.
CREATE POLICY restaurant_staff_review_read ON public.restaurants FOR SELECT TO masterboy_app
  USING (EXISTS (
    SELECT 1 FROM public.users u
      WHERE u.id = current_setting('masterboy.restaurant_staff_id', true)
        AND u.status = 'ACTIVE' AND 'SUPER_ADMIN' = ANY(u.roles)
  ));
CREATE FUNCTION public.review_masterboy_restaurant(p_actor varchar, p_restaurant varchar, p_status varchar)
RETURNS SETOF public.restaurants
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  active_writer uuid;
  fencing_enabled boolean;
BEGIN
  IF p_actor IS DISTINCT FROM pg_catalog.current_setting('masterboy.restaurant_staff_id', true) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'RESTAURANT_REVIEW_FORBIDDEN';
  END IF;
  -- The definer role would bypass the ordinary service trigger's role check;
  -- preserve the deployment handoff guarantee explicitly in that case.
  IF pg_catalog.to_regclass('masterboy_deploy.writer_control') IS NOT NULL THEN
    EXECUTE 'SELECT writer_token, enforced FROM masterboy_deploy.writer_control WHERE singleton = true FOR SHARE'
      INTO active_writer, fencing_enabled;
    IF fencing_enabled AND (active_writer IS NULL OR
        pg_catalog.current_setting('masterboy.writer_token', true) IS DISTINCT FROM active_writer::text) THEN
      RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'DEPLOYMENT_WRITER_RETIRED';
    END IF;
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('ACTIVE','BLOCKED') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_RESTAURANT_STATUS';
  END IF;
  PERFORM 1 FROM public.users u
    WHERE u.id = p_actor AND u.status = 'ACTIVE' AND 'SUPER_ADMIN' = ANY(u.roles) FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'RESTAURANT_REVIEW_FORBIDDEN';
  END IF;
  RETURN QUERY UPDATE public.restaurants r SET status = p_status, updated_at = pg_catalog.now()
    WHERE r.id = p_restaurant
      AND (p_status = 'BLOCKED' OR EXISTS (
        SELECT 1 FROM public.users o WHERE o.id = r.owner_user_id
          AND o.status = 'ACTIVE' AND 'RESTAURANT_OWNER'::text = ANY(o.roles::text[])
      ))
    RETURNING r.*;
END;
$function$;
REVOKE ALL ON FUNCTION public.review_masterboy_restaurant(varchar,varchar,varchar) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_masterboy_restaurant(varchar,varchar,varchar) TO masterboy_app;

-- The older feature branch has no deployment guard. When ported onto the
-- active Render branch, fence the newly writable tables as well.
DO $fence$
BEGIN
  IF pg_catalog.to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON public.restaurants
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON public.restaurant_dishes
      FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
  END IF;
END;
$fence$;
COMMIT;
