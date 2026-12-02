-- Catalog data only. Existing professions, profiles and prices stay unchanged.
BEGIN;

INSERT INTO public.professions (id, name_ka, name_ru, name_en, icon, display_order, is_active)
VALUES ('prof-stairwell-cleaning', 'სადარბაზოების დალაგება', 'Уборка подъездов', 'Stairwell cleaning', 'BrushCleaning', 24, true)
ON CONFLICT (id) DO NOTHING;

-- Use the existing city's most common configured GEL price for the new category.
-- A configured price for this category is never overwritten on a repeated run.
INSERT INTO public.top15_prices (id, city_id, profession_id, amount_minor, currency, updated_at)
SELECT c.id || ':prof-stairwell-cleaning', c.id, 'prof-stairwell-cleaning', defaults.amount_minor, 'GEL', NOW()
FROM public.cities c
JOIN (
    SELECT city_id, mode() WITHIN GROUP (ORDER BY amount_minor) AS amount_minor
    FROM public.top15_prices
    WHERE currency = 'GEL' AND profession_id <> 'prof-stairwell-cleaning'
    GROUP BY city_id
) defaults ON defaults.city_id = c.id
ON CONFLICT (id) DO NOTHING;

COMMIT;
