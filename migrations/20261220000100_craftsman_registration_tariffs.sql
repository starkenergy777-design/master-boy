-- New registrations only. Existing prices and all payment/listing records stay intact.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE public.system_config
  ADD COLUMN IF NOT EXISTS registration_tariffs jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(registration_tariffs) = 'object');
GRANT SELECT (registration_tariffs), UPDATE (registration_tariffs) ON public.system_config TO masterboy_app;
COMMIT;
