-- Restaurant IBANs are private owner data, never part of the public catalog or bank order.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_restaurant_top15.bank_accounts (
  restaurant_id varchar(64) PRIMARY KEY REFERENCES public.restaurants(id) ON DELETE CASCADE,
  owner_user_id varchar(64) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  iban varchar(22) NOT NULL CHECK (iban ~ '^GE[0-9]{2}[A-Z]{2}[0-9]{16}$'),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX restaurant_bank_account_owner_idx ON masterboy_restaurant_top15.bank_accounts(owner_user_id);
ALTER TABLE masterboy_restaurant_top15.bank_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_restaurant_top15.bank_accounts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON masterboy_restaurant_top15.bank_accounts TO masterboy_app;
CREATE POLICY restaurant_bank_account_owner ON masterboy_restaurant_top15.bank_accounts TO masterboy_app
USING (owner_user_id=current_setting('masterboy.restaurant_owner_id',true)
 AND EXISTS(SELECT 1 FROM public.restaurants r
   JOIN public.users u ON u.id=r.owner_user_id
   WHERE r.id=bank_accounts.restaurant_id AND r.owner_user_id=bank_accounts.owner_user_id
     AND r.status='ACTIVE' AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])))
WITH CHECK (owner_user_id=current_setting('masterboy.restaurant_owner_id',true)
 AND EXISTS(SELECT 1 FROM public.restaurants r
   JOIN public.users u ON u.id=r.owner_user_id
   WHERE r.id=bank_accounts.restaurant_id AND r.owner_user_id=bank_accounts.owner_user_id
     AND r.status='ACTIVE' AND u.status='ACTIVE' AND 'RESTAURANT_OWNER'=ANY(u.roles::text[])));
-- Existing grace cleanup may retain an anonymized ledger anchor, never an IBAN.
CREATE FUNCTION masterboy_restaurant_top15.purge_deleted_owner_bank_account()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='DELETED' AND OLD.status IS DISTINCT FROM NEW.status THEN
    DELETE FROM masterboy_restaurant_top15.bank_accounts WHERE owner_user_id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION masterboy_restaurant_top15.purge_deleted_owner_bank_account() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER restaurant_bank_account_owner_deleted AFTER UPDATE OF status ON public.users
FOR EACH ROW EXECUTE FUNCTION masterboy_restaurant_top15.purge_deleted_owner_bank_account();
DO $$
BEGIN
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
    EXECUTE 'CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE ON masterboy_restaurant_top15.bank_accounts FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()';
  END IF;
END;
$$;
COMMIT;
