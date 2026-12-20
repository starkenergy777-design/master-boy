BEGIN;
SET LOCAL lock_timeout='5s';

ALTER TABLE masterboy_events.service_settings
  ADD COLUMN sms_revision bigint NOT NULL DEFAULT 1 CHECK (sms_revision > 0);

-- Track only SMS changes, including an OFF -> ON cycle. Price, staffing and
-- no-op saves must never invalidate a live code. Existing switches are unchanged.
CREATE FUNCTION masterboy_events.advance_sms_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  NEW.sms_revision := OLD.sms_revision + 1;
  RETURN NEW;
END
$$;
CREATE TRIGGER event_sms_revision
  BEFORE UPDATE OF sms_enabled ON masterboy_events.service_settings
  FOR EACH ROW WHEN (OLD.sms_enabled IS DISTINCT FROM NEW.sms_enabled)
  EXECUTE FUNCTION masterboy_events.advance_sms_revision();

COMMIT;
