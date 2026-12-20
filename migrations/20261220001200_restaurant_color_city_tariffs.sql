-- Separate restaurant overrides; existing unmapped cities keep their existing global price.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE masterboy_card_color.restaurant_city_prices (
  city_id varchar(64) PRIMARY KEY REFERENCES public.cities(id),
  amount_minor integer CHECK(amount_minor BETWEEN 1 AND 10000000),
  updated_by varchar(64) NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE masterboy_card_color.restaurant_city_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON masterboy_card_color.restaurant_city_prices FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON masterboy_card_color.restaurant_city_prices TO masterboy_app;
CREATE POLICY restaurant_color_city_backend ON masterboy_card_color.restaurant_city_prices TO masterboy_app USING(true) WITH CHECK(true);
CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON masterboy_card_color.restaurant_city_prices
FOR EACH STATEMENT EXECUTE FUNCTION masterboy_deploy.require_current_writer();
COMMIT;
