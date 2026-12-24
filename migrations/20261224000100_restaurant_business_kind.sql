-- Additive classification. Existing profiles and pre-existing pending checkouts
-- retain NULL until the owner chooses; there is deliberately no default.
BEGIN;
ALTER TABLE public.restaurants ADD COLUMN IF NOT EXISTS business_kind text
  CHECK (business_kind IS NULL OR business_kind IN ('RESTAURANT','BAKERY'));
GRANT INSERT (business_kind), UPDATE (business_kind) ON public.restaurants TO masterboy_app;
COMMIT;
