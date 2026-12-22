BEGIN;
SET LOCAL lock_timeout='5s';
-- Only current credentials and open, unapproved drafts can be removed through guarded routes. Audit and ledger stay immutable.
GRANT DELETE ON masterboy_accounting.accounts, masterboy_accounting.rs_secret, masterboy_accounting.tax_drafts, masterboy_accounting.payroll TO masterboy_app;
COMMIT;
