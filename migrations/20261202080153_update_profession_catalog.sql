-- Catalog data only. Preserve the heating id, existing profiles and all prices.
BEGIN;

UPDATE public.professions
SET name_ka = 'გათბობის ქვაბის ხელოსანი',
    name_ru = 'Мастер по котлам отопления',
    name_en = 'Heating boiler technician',
    icon = 'Heater'
WHERE id = 'prof-heating';

INSERT INTO public.professions (id, name_ka, name_ru, name_en, icon, display_order, is_active)
VALUES
    ('prof-house-cleaning', 'დალაგება სახლის, რემონტის შემდეგ დალაგება', 'Уборка дома, уборка после ремонта', 'House cleaning, post-renovation cleaning', 'BrushCleaning', 21, true),
    ('prof-apartment-renovation', 'ბინის სრული რემონტი', 'Полный ремонт квартиры', 'Complete apartment renovation', 'HousePlus', 22, true),
    ('prof-house-construction', 'სახლის აშენება', 'Строительство дома', 'House construction', 'HardHat', 23, true)
ON CONFLICT (id) DO NOTHING;

-- Enable the existing purchase flow for the new categories using each city's
-- most common configured GEL price. Never overwrite an existing price.
INSERT INTO public.top15_prices (id, city_id, profession_id, amount_minor, currency, updated_at)
SELECT c.id || ':' || p.id, c.id, p.id, defaults.amount_minor, 'GEL', NOW()
FROM public.cities c
JOIN (
    SELECT city_id, mode() WITHIN GROUP (ORDER BY amount_minor) AS amount_minor
    FROM public.top15_prices
    WHERE currency = 'GEL'
      AND profession_id NOT IN ('prof-house-cleaning', 'prof-apartment-renovation', 'prof-house-construction')
    GROUP BY city_id
) defaults ON defaults.city_id = c.id
CROSS JOIN public.professions p
WHERE p.id IN ('prof-house-cleaning', 'prof-apartment-renovation', 'prof-house-construction')
ON CONFLICT (id) DO NOTHING;

COMMIT;
