-- Increase only the concurrent SIMPLE_V1 inviter limit; existing code holders,
-- accepted invitations, reward records and all financial terms are preserved.
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT pg_advisory_xact_lock(hashtext('masterboy.referrals.control'));
ALTER TABLE public.referral_campaigns DROP CONSTRAINT IF EXISTS referral_simple_terms;
UPDATE public.referral_campaigns
SET group_limit=14,version=version+1
WHERE program='SIMPLE_V1' AND group_limit=10;
ALTER TABLE public.referral_campaigns ADD CONSTRAINT referral_simple_terms
  CHECK(program<>'SIMPLE_V1' OR (group_limit=14 AND discount_bps=3000));
COMMIT;
