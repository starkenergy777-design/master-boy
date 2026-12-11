-- Add the requested profession without changing existing catalog entries or prices.
BEGIN;
SET LOCAL lock_timeout = '5s';

INSERT INTO public.professions (id, name_ka, name_ru, name_en, icon, display_order, is_active)
VALUES ('prof-thermal-insulation', 'თბოიზოლაცია', 'Теплоизоляция', 'Thermal insulation', 'Layers', 28, true)
ON CONFLICT (id) DO NOTHING;

-- Use each city's most common existing GEL price, as with the previous
-- profession additions. Re-running preserves any independently set price.
INSERT INTO public.top15_prices (id, city_id, profession_id, amount_minor, currency, updated_at)
SELECT city_id || ':prof-thermal-insulation', city_id, 'prof-thermal-insulation',
       mode() WITHIN GROUP (ORDER BY amount_minor), 'GEL', NOW()
FROM public.top15_prices
WHERE currency = 'GEL' AND profession_id <> 'prof-thermal-insulation'
GROUP BY city_id
ON CONFLICT (city_id, profession_id) DO NOTHING;

COMMIT;
