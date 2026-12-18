-- Narrow restaurant moderation permission; financial and owner privileges unchanged.
BEGIN;
DROP POLICY IF EXISTS restaurant_staff_review_read ON public.restaurants;
CREATE POLICY restaurant_staff_review_read ON public.restaurants FOR SELECT TO masterboy_app
  USING (EXISTS (
    SELECT 1 FROM public.users u
      WHERE u.id = current_setting('masterboy.restaurant_staff_id', true)
        AND u.status = 'ACTIVE' AND u.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[]
  ));
CREATE OR REPLACE FUNCTION public.review_masterboy_restaurant(p_actor varchar, p_restaurant varchar, p_status varchar)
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
    WHERE u.id = p_actor AND u.status = 'ACTIVE' AND u.roles && ARRAY['ADMIN','SUPER_ADMIN']::public.user_role[] FOR SHARE;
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

COMMIT;
