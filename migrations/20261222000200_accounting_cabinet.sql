BEGIN;
SET LOCAL lock_timeout='5s';
CREATE SCHEMA masterboy_accounting;
REVOKE ALL ON SCHEMA masterboy_accounting FROM PUBLIC,anon,authenticated;
GRANT USAGE ON SCHEMA masterboy_accounting TO masterboy_app;
CREATE TABLE masterboy_accounting.settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 paused boolean NOT NULL DEFAULT true, max_minor bigint NOT NULL DEFAULT 0 CHECK(max_minor BETWEEN 0 AND 1000000000),
 tax_regime text NOT NULL DEFAULT 'UNVERIFIED' CHECK(tax_regime IN ('UNVERIFIED','SMALL_BUSINESS','GENERAL','OTHER')),
 taxpayer_code varchar(20), treasury_code varchar(9), rule_reference text, rule_effective date,
 confirmed_by varchar(64), pending_tax jsonb, pending_tax_digest char(64), pending_tax_actor varchar(64), changed_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO masterboy_accounting.settings DEFAULT VALUES;
CREATE TABLE masterboy_accounting.accounts (
 user_id varchar(64) PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
 encrypted text NOT NULL, last4 char(4) NOT NULL, version uuid NOT NULL,
 verified_version uuid, verified_by varchar(64), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(verified_version IS NULL OR verified_version=version)
);
CREATE TABLE masterboy_accounting.documents (
 id uuid PRIMARY KEY, filename varchar(150) NOT NULL, mime varchar(100) NOT NULL,
 encrypted text NOT NULL, sha256 char(64) NOT NULL, period char(7) NOT NULL, review_note varchar(500), reviewed_by varchar(64), actor varchar(64) NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE masterboy_accounting.periods (
 period char(7) PRIMARY KEY, state text NOT NULL CHECK(state IN ('OPEN','CLOSED')),
 approved_basis_minor bigint, source_snapshot jsonb, closed_at timestamptz, closed_by varchar(64),
 CHECK(period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
CREATE TABLE masterboy_accounting.entries (
 id uuid PRIMARY KEY, period char(7) NOT NULL REFERENCES masterboy_accounting.periods(period), date date NOT NULL,
 category varchar(40) NOT NULL, debit varchar(40) NOT NULL, credit varchar(40) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000),
 description varchar(500) NOT NULL, source_key varchar(160) UNIQUE NOT NULL,
 document_id uuid REFERENCES masterboy_accounting.documents(id), actor varchar(64) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(debit<>credit)
);
CREATE TABLE masterboy_accounting.corrections (
 id uuid PRIMARY KEY, original_id uuid NOT NULL REFERENCES masterboy_accounting.entries(id),
 period char(7) NOT NULL REFERENCES masterboy_accounting.periods(period),
 replacement_account varchar(40) NOT NULL, document_id uuid NOT NULL REFERENCES masterboy_accounting.documents(id),
 reason varchar(500) NOT NULL, actor varchar(64) NOT NULL, approved_by varchar(64), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(original_id,period)
);
CREATE TABLE masterboy_accounting.payroll (
 period char(7) NOT NULL REFERENCES masterboy_accounting.periods(period),
 -- Retain the immutable historical ID after staff account deletion.
 user_id varchar(64) NOT NULL,
 kind text NOT NULL CHECK(kind IN ('SALARY','OWNER_DRAW','CONTRACTOR')),
 gross_minor bigint NOT NULL CHECK(gross_minor BETWEEN 0 AND 1000000000),
 withholding_minor bigint NOT NULL CHECK(withholding_minor>=0),
 pension_minor bigint NOT NULL CHECK(pension_minor>=0),
 rule_reference varchar(500) NOT NULL,
 proposed_by varchar(64) NOT NULL, approved_by varchar(64),
 PRIMARY KEY(period,user_id), CHECK(withholding_minor+pension_minor<=gross_minor)
);
CREATE TABLE masterboy_accounting.tax_drafts (
 period char(7) NOT NULL REFERENCES masterboy_accounting.periods(period),
 kind varchar(40) NOT NULL, basis_minor bigint NOT NULL CHECK(basis_minor BETWEEN 0 AND 1000000000),
 rate_bps integer NOT NULL CHECK(rate_bps BETWEEN 0 AND 10000),
 assessed_minor bigint NOT NULL CHECK(assessed_minor>=0),
 rule_reference varchar(500) NOT NULL, effective_date date NOT NULL, due_date date NOT NULL,
 actor varchar(64) NOT NULL, PRIMARY KEY(period,kind)
);
CREATE TABLE masterboy_accounting.batches (
 id uuid PRIMARY KEY, request_key uuid UNIQUE NOT NULL, period char(7) NOT NULL REFERENCES masterboy_accounting.periods(period),
 kind text NOT NULL CHECK(kind IN ('PAYROLL','TREASURY')),
 state text NOT NULL CHECK(state IN ('DRAFT','APPROVED','SIMULATED','SIMULATION_FAILED','SIMULATION_REVIEW','CANCELLED')),
 payload jsonb NOT NULL, digest char(64) NOT NULL,
 total_minor bigint NOT NULL CHECK(total_minor>0), actor varchar(64) NOT NULL,
 approved_by varchar(64), approved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_accounting_batch ON masterboy_accounting.batches(period,kind) WHERE state IN ('DRAFT','APPROVED','SIMULATION_REVIEW');
CREATE UNIQUE INDEX one_treasury_batch ON masterboy_accounting.batches(period,kind) WHERE kind='TREASURY' AND state='SIMULATED';
CREATE TABLE masterboy_accounting.bank_snapshots (period char(7) PRIMARY KEY REFERENCES masterboy_accounting.periods(period), payload jsonb NOT NULL, digest char(64) NOT NULL, fetched_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE masterboy_accounting.simulation_balance (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 available_minor bigint NOT NULL CHECK(available_minor>=0)
);
CREATE TABLE masterboy_accounting.simulated_receipts (
 batch_id uuid PRIMARY KEY REFERENCES masterboy_accounting.batches(id),
 amount_minor bigint NOT NULL CHECK(amount_minor>0), fee_minor bigint NOT NULL CHECK(fee_minor>=0),
 remaining_minor bigint NOT NULL CHECK(remaining_minor>=0), completed_user_ids jsonb NOT NULL DEFAULT '[]'::jsonb, outcome text NOT NULL DEFAULT 'SUCCESS' CHECK(outcome IN ('SUCCESS','PARTIAL')), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE masterboy_accounting.audit (
 id uuid PRIMARY KEY, actor varchar(64) NOT NULL, action varchar(64) NOT NULL, target varchar(100) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE masterboy_accounting.rs_secret (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), encrypted text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN
 FOR t IN SELECT unnest(ARRAY['settings','accounts','documents','periods','entries','corrections','payroll','tax_drafts','batches','simulation_balance','bank_snapshots','simulated_receipts','audit','rs_secret']) LOOP
  EXECUTE format('ALTER TABLE masterboy_accounting.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON masterboy_accounting.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('CREATE POLICY backend_only ON masterboy_accounting.%I TO masterboy_app USING(true) WITH CHECK(true)',t);
  EXECUTE format('GRANT SELECT,INSERT ON masterboy_accounting.%I TO masterboy_app',t);
  IF t IN ('settings','accounts','documents','periods','corrections','payroll','tax_drafts','batches','simulation_balance','bank_snapshots','rs_secret') THEN
   EXECUTE format('GRANT UPDATE ON masterboy_accounting.%I TO masterboy_app',t);
  END IF;
  IF to_regprocedure('masterboy_deploy.require_current_writer()') IS NOT NULL THEN
   EXECUTE format('CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_accounting.%I FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer()',t);
  END IF;
 END LOOP;
END $$;
-- Closed periods cannot be silently overwritten through the data layer.
CREATE FUNCTION masterboy_accounting.guard_open_period() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM masterboy_accounting.periods WHERE period=NEW.period AND state='OPEN') THEN
  RAISE EXCEPTION 'Accounting period closed';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER entry_open_period BEFORE INSERT ON masterboy_accounting.entries FOR EACH ROW EXECUTE FUNCTION masterboy_accounting.guard_open_period();
CREATE TRIGGER payroll_open_period BEFORE INSERT OR UPDATE ON masterboy_accounting.payroll FOR EACH ROW EXECUTE FUNCTION masterboy_accounting.guard_open_period();
CREATE TRIGGER tax_open_period BEFORE INSERT OR UPDATE ON masterboy_accounting.tax_drafts FOR EACH ROW EXECUTE FUNCTION masterboy_accounting.guard_open_period();
REVOKE ALL ON FUNCTION masterboy_accounting.guard_open_period() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION masterboy_accounting.guard_open_period() TO masterboy_app;
COMMIT;
