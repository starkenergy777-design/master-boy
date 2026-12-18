-- Restaurant-only seven-day registration window; no immediate deletion at migration.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.restaurants ADD COLUMN registration_started_at timestamptz;
ALTER TABLE public.restaurants ADD COLUMN registration_removed_at timestamptz;
-- Existing active venues receive a full new grace period; paid terms remain intact.
UPDATE public.restaurants SET registration_started_at=clock_timestamp() WHERE status='ACTIVE';
CREATE INDEX restaurant_registration_grace_idx ON public.restaurants(registration_started_at)
  WHERE status='ACTIVE' AND registration_removed_at IS NULL;
CREATE FUNCTION public.start_restaurant_registration_grace()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.status='ACTIVE' AND NEW.registration_started_at IS NULL THEN
    NEW.registration_started_at:=pg_catalog.clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER restaurant_registration_grace_start BEFORE INSERT OR UPDATE OF status ON public.restaurants
FOR EACH ROW EXECUTE FUNCTION public.start_restaurant_registration_grace();

-- No public RPC and no caller-supplied identity: only a due, single-role
-- restaurant can be removed. The same city lock serializes paid checkout and
-- settlement. An unresolved bank order defers deletion.
CREATE FUNCTION public.expire_one_restaurant_registration()
RETURNS TABLE(owner_id varchar, retained boolean, replacement_phone varchar)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
  candidate record; locked_venue record; active_writer uuid; fencing_enabled boolean;
  has_history boolean; placeholder varchar(32);
BEGIN
  IF pg_catalog.to_regclass('masterboy_deploy.writer_control') IS NOT NULL THEN
    EXECUTE 'SELECT writer_token, enforced FROM masterboy_deploy.writer_control WHERE singleton = true FOR SHARE'
      INTO active_writer, fencing_enabled;
    IF fencing_enabled AND (active_writer IS NULL OR
      pg_catalog.current_setting('masterboy.writer_token',true) IS DISTINCT FROM active_writer::text) THEN
      RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='DEPLOYMENT_WRITER_RETIRED';
    END IF;
  END IF;
  SELECT r.id,r.owner_user_id,r.city_id INTO candidate FROM public.restaurants r
    JOIN public.users u ON u.id=r.owner_user_id
    JOIN masterboy_restaurant_top15.city_config cc ON cc.city_id=r.city_id
    WHERE r.status='ACTIVE' AND r.registration_removed_at IS NULL AND r.registration_started_at IS NOT NULL
      AND u.status='ACTIVE' AND u.roles=ARRAY['RESTAURANT_OWNER']::public.user_role[]
      AND r.registration_started_at + interval '168 hours'<=pg_catalog.clock_timestamp()
      AND NOT EXISTS(SELECT 1 FROM public.craftsmen WHERE user_id=r.owner_user_id)
      AND NOT EXISTS(SELECT 1 FROM public.craftsman_drafts WHERE user_id=r.owner_user_id)
      AND NOT EXISTS(SELECT 1 FROM masterboy_restaurant_top15.orders o WHERE o.restaurant_id=r.id
        AND ((CASE WHEN o.state='REFUNDED' AND o.ends_at IS NOT NULL THEN least(o.ends_at,o.updated_at) ELSE o.ends_at END) + interval '168 hours'>pg_catalog.clock_timestamp()
          OR o.state='REVIEW' OR (o.state='PENDING' AND (o.bank_id IS NOT NULL OR o.created_at+interval '15 minutes'>pg_catalog.clock_timestamp()))))
    ORDER BY r.registration_started_at,r.id LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  -- Missing city pricing must not result in deletion if the owner cannot buy.
  PERFORM 1 FROM masterboy_restaurant_top15.city_config c WHERE c.city_id=candidate.city_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM public.users u WHERE u.id=candidate.owner_user_id AND u.status='ACTIVE'
    AND u.roles=ARRAY['RESTAURANT_OWNER']::public.user_role[] FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT r.* INTO locked_venue FROM public.restaurants r WHERE r.id=candidate.id AND r.owner_user_id=candidate.owner_user_id
    AND r.city_id=candidate.city_id AND r.status='ACTIVE' AND r.registration_removed_at IS NULL
    AND r.registration_started_at + interval '168 hours'<=pg_catalog.clock_timestamp() FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  -- Every relevant allocator/receipt writer takes the same city lock.
  IF EXISTS(SELECT 1 FROM masterboy_restaurant_top15.orders o WHERE o.restaurant_id=candidate.id
      AND ((CASE WHEN o.state='REFUNDED' AND o.ends_at IS NOT NULL THEN least(o.ends_at,o.updated_at) ELSE o.ends_at END) + interval '168 hours'>pg_catalog.clock_timestamp()
        OR o.state='REVIEW' OR (o.state='PENDING' AND (o.bank_id IS NOT NULL OR o.created_at+interval '15 minutes'>pg_catalog.clock_timestamp()))))
    THEN RETURN; END IF;
  -- Never destroy another kind of profile, or a blocked account's evidence.
  IF EXISTS(SELECT 1 FROM public.craftsmen WHERE user_id=candidate.owner_user_id)
    OR EXISTS(SELECT 1 FROM public.craftsman_drafts WHERE user_id=candidate.owner_user_id) THEN RETURN; END IF;
  UPDATE masterboy_restaurant_top15.orders o SET state='STALE',updated_at=pg_catalog.clock_timestamp()
    WHERE o.restaurant_id=candidate.id AND o.state='PENDING' AND o.bank_id IS NULL
      AND o.created_at+interval '15 minutes'<=pg_catalog.clock_timestamp();
  UPDATE masterboy_restaurant_top15.orders o SET state='EXPIRED',updated_at=pg_catalog.clock_timestamp()
    WHERE o.restaurant_id=candidate.id AND o.state='ACTIVE' AND o.ends_at<=pg_catalog.clock_timestamp();
  -- Revoke photo references immediately; use the existing durable storage
  -- cleanup queue so temporary signed capabilities cannot create orphans.
  UPDATE masterboy_photos.uploads p SET state='RETIRED',
    purge_after=greatest(p.purge_after,p.expires_at,pg_catalog.clock_timestamp()+interval '24 hours')
    WHERE p.kind='restaurant-dish' AND p.owner_id=candidate.owner_user_id AND p.state<>'RETIRED';
  DELETE FROM public.restaurant_dishes WHERE restaurant_id=candidate.id;
  DELETE FROM public.user_sessions WHERE user_id=candidate.owner_user_id;
  SELECT EXISTS(SELECT 1 FROM masterboy_restaurant_top15.orders WHERE restaurant_id=candidate.id)
    OR EXISTS(SELECT 1 FROM masterboy_card_color.orders co WHERE co.kind='restaurant' AND co.owner_id=candidate.owner_user_id)
    INTO has_history;
  IF has_history THEN
    -- Existing order FKs intentionally protect the ledger. Keep only an
    -- inaccessible, anonymized anchor, not the user's account or listing.
    placeholder:='x'||pg_catalog.left(pg_catalog.md5(candidate.owner_user_id),31);
    UPDATE public.restaurants SET name='Removed restaurant',address='',phone='',latitude=0,longitude=0,description='',
      status='BLOCKED',registration_removed_at=pg_catalog.clock_timestamp(),updated_at=pg_catalog.clock_timestamp()
      WHERE id=candidate.id;
    UPDATE public.users SET phone=placeholder,password_hash='',roles=ARRAY[]::public.user_role[],status='DELETED',
      updated_at=pg_catalog.clock_timestamp() WHERE id=candidate.owner_user_id;
  ELSE
    DELETE FROM public.restaurants WHERE id=candidate.id;
    DELETE FROM public.users WHERE id=candidate.owner_user_id;
  END IF;
  RETURN QUERY SELECT candidate.owner_user_id::varchar,has_history,placeholder;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_one_restaurant_registration() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_one_restaurant_registration() TO masterboy_app;
REVOKE ALL ON FUNCTION public.start_restaurant_registration_grace() FROM PUBLIC,anon,authenticated;
COMMIT;
