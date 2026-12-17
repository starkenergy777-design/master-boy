BEGIN;

-- Additive campaign state; private to the existing fenced backend role.
CREATE TABLE public.referral_campaigns (
 id text PRIMARY KEY, status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','ACTIVE','PAUSED')),
 version integer NOT NULL DEFAULT 1, terms_version text NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 budget_minor integer NOT NULL CHECK(budget_minor>0), committed_minor integer NOT NULL DEFAULT 0 CHECK(committed_minor>=0 AND committed_minor<=budget_minor),
 group_limit integer NOT NULL CHECK(group_limit BETWEEN 1 AND 20),
 cost_bps integer NOT NULL CHECK(cost_bps BETWEEN 0 AND 9000),
 fixed_cost_minor integer NOT NULL CHECK(fixed_cost_minor>=0), bonus_cost_minor integer NOT NULL CHECK(bonus_cost_minor>=0),
 risk_bps integer NOT NULL CHECK(risk_bps BETWEEN 0 AND 10000),
 costs_confirmed boolean NOT NULL DEFAULT false, manual_review boolean NOT NULL DEFAULT true,
 scopes jsonb NOT NULL CHECK(jsonb_typeof(scopes)='array' AND jsonb_array_length(scopes)>0),
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(ends_at>starts_at AND ends_at<=starts_at+interval '30 days')
);
CREATE UNIQUE INDEX referral_one_active_campaign ON public.referral_campaigns((true)) WHERE status='ACTIVE';
CREATE TABLE public.referral_groups (
 id text PRIMARY KEY, campaign_id text NOT NULL REFERENCES public.referral_campaigns(id),
 user_id text NOT NULL, craftsman_id text NOT NULL, code varchar(8) NOT NULL UNIQUE,
 city_id text NOT NULL, profession_id text NOT NULL, base_minor integer NOT NULL CHECK(base_minor>0),
 reserve_minor integer NOT NULL CHECK(reserve_minor>0), minimum_net_minor integer NOT NULL CHECK(minimum_net_minor>0),
 eligible_categories jsonb NOT NULL, snapshot jsonb NOT NULL,
 status text NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED','AVAILABLE','USED','EXPIRED','FROZEN')),
 frozen_status text CHECK(frozen_status IN ('RESERVED','AVAILABLE')),
 created_at timestamptz NOT NULL DEFAULT now(), earned_at timestamptz, reward_expires_at timestamptz,
 used_at timestamptz, earned_membership_id text, membership_id text, bonus_starts_at timestamptz, bonus_ends_at timestamptz,
 UNIQUE(campaign_id,user_id), UNIQUE(campaign_id,craftsman_id)
);
CREATE TABLE public.referral_bindings (
 id text PRIMARY KEY, group_id text NOT NULL REFERENCES public.referral_groups(id),
 user_id text NOT NULL, craftsman_id text NOT NULL UNIQUE,
 -- Survives account deletion without retaining phone/IBAN/password or blocking ordinary re-registration.
 identity_tag text NOT NULL UNIQUE,
 status text NOT NULL CHECK(status IN ('PENDING','REGISTERED','CANCELLED')),
 registration_payment_id text,
 phone_verified boolean NOT NULL, identity_reviewed_by text, identity_reviewed_at timestamptz,
 accepted_at timestamptz NOT NULL, deadline timestamptz NOT NULL,
 city_id text NOT NULL, profession_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id)
);
CREATE INDEX referral_bindings_group ON public.referral_bindings(group_id);
CREATE TABLE public.referral_events (
 payment_id text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, reason text
);
CREATE TABLE public.referral_conversions (
 id text PRIMARY KEY, binding_id text NOT NULL UNIQUE REFERENCES public.referral_bindings(id),
 payment_id text NOT NULL UNIQUE, membership_id text NOT NULL,
 activated_at timestamptz NOT NULL, mature_at timestamptz NOT NULL,
 net_minor integer NOT NULL DEFAULT 0, refunded_minor integer NOT NULL DEFAULT 0 CHECK(refunded_minor>=0),
 status text NOT NULL CHECK(status IN ('PENDING','REVIEW','ELIGIBLE','INVALID','SPENT')),
 reason text, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX referral_conversion_due ON public.referral_conversions(updated_at) WHERE status<>'SPENT';

-- A durable receipt is captured inside the EXISTING activation transaction.
-- Observe both insert orders (payment first or membership first), with one event per receipt.
CREATE FUNCTION public.capture_referral_receipt() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE pid text;
BEGIN
 IF TG_TABLE_NAME='payment_intents' THEN
   IF NEW.status<>'SUCCEEDED' OR NEW.product_type IS DISTINCT FROM 'TOP15' OR NEW.amount_minor<=0 THEN RETURN NEW; END IF;
   pid:=NEW.id;
 ELSE pid:=NEW.payment_id; END IF;
 INSERT INTO public.referral_events(payment_id)
 SELECT p.id FROM public.payment_intents p
 JOIN public.top15_memberships m ON m.payment_id=p.id
 JOIN public.craftsmen c ON c.id=m.craftsman_id AND c.profession_id=m.profession_id AND c.city_id=m.city_id
 JOIN public.referral_bindings b ON b.craftsman_id=c.id AND b.status='REGISTERED'
 WHERE p.id=pid AND p.status='SUCCEEDED' AND p.product_type='TOP15' AND p.amount_minor>0
 ON CONFLICT(payment_id) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_referral_receipt() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.capture_referral_receipt() TO masterboy_app;
CREATE TRIGGER referral_receipt_payment AFTER INSERT OR UPDATE OF status ON public.payment_intents FOR EACH ROW EXECUTE FUNCTION public.capture_referral_receipt();
CREATE TRIGGER referral_receipt_membership AFTER INSERT ON public.top15_memberships FOR EACH ROW EXECUTE FUNCTION public.capture_referral_receipt();

DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['referral_campaigns','referral_groups','referral_bindings','referral_events','referral_conversions'] LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
   EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public.%I TO masterboy_app',t);
   EXECUTE format('CREATE POLICY referral_backend ON public.%I TO masterboy_app USING(true) WITH CHECK(true)',t);
   EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',t);
 END LOOP;
END $$;
COMMIT;
