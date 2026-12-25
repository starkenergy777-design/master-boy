-- Permit standard free placement without a campaign. Preserve all paid order checks.
BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE masterboy_restaurant_top15.city_config
  DROP CONSTRAINT city_config_amount_minor_check,
  ADD CONSTRAINT city_config_amount_minor_check CHECK (amount_minor BETWEEN 0 AND 10000000),
  DROP CONSTRAINT IF EXISTS restaurant_zero_without_campaign,
  ADD CONSTRAINT restaurant_zero_without_campaign CHECK (amount_minor > 0 OR campaign_id IS NULL);
ALTER TABLE masterboy_restaurant_top15.orders
  DROP CONSTRAINT orders_check1,
  ADD CONSTRAINT orders_check1 CHECK (
    (amount_minor=0 AND environment IS NULL AND terms_version IS NULL AND bank_id IS NULL
      AND redirect_url IS NULL AND gross_minor=0 AND refunded_minor=0)
    OR (campaign_id IS NULL AND amount_minor>0 AND environment IS NOT NULL AND terms_version IS NOT NULL)
  );
COMMIT;
