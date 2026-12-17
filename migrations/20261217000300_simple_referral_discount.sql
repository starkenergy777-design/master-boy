BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.referral_campaigns ADD COLUMN program text NOT NULL DEFAULT 'LEGACY' CHECK(program IN ('LEGACY','SIMPLE_V1'));
ALTER TABLE public.referral_campaigns ADD COLUMN discount_bps integer NOT NULL DEFAULT 0 CHECK(discount_bps BETWEEN 0 AND 10000);
DO $$ DECLARE r record; BEGIN
 FOR r IN SELECT conname FROM pg_constraint WHERE conrelid='public.referral_campaigns'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%ends_at%' LOOP
  EXECUTE format('ALTER TABLE public.referral_campaigns DROP CONSTRAINT %I',r.conname);
 END LOOP;
END $$;
ALTER TABLE public.referral_campaigns ADD CONSTRAINT referral_campaign_term CHECK(ends_at>starts_at AND (program='SIMPLE_V1' OR ends_at<=starts_at+interval '30 days'));
ALTER TABLE public.referral_campaigns ADD CONSTRAINT referral_simple_terms CHECK(program<>'SIMPLE_V1' OR (group_limit=10 AND discount_bps=3000));
CREATE UNIQUE INDEX referral_single_simple_program ON public.referral_campaigns(program) WHERE program='SIMPLE_V1';
ALTER TABLE public.top15_reservations ADD COLUMN referral_discount jsonb;
ALTER TABLE public.referral_groups ADD COLUMN invitation_active boolean NOT NULL DEFAULT false;
ALTER TABLE public.referral_groups ADD COLUMN invitation_membership_id text;
CREATE INDEX referral_active_inviters ON public.referral_groups(campaign_id) WHERE invitation_active;
COMMIT;
