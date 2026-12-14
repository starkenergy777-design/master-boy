-- Add four requested professions. Existing catalog entries and prices are preserved.
BEGIN;
SET LOCAL lock_timeout = '5s';

INSERT INTO public.professions (id, name_ka, name_ru, name_en, icon, display_order, is_active)
VALUES
    ('prof-metal-plastic', 'მეტალო პლასტმასის ხელოსანი', 'Мастер по металлопластиковым окнам и дверям', 'uPVC window and door specialist', 'Frame', 29, true),
    ('prof-flooring', 'იატაკის ხელოსანი', 'Мастер по напольным покрытиям', 'Flooring specialist', 'Layers', 30, true),
    ('prof-gas-heater', 'გაზის გამათბობლის ხელოსანი', 'Мастер по газовым обогревателям', 'Gas heater technician', 'Flame', 31, true),
    ('prof-refrigerator', 'მაცივრის ხელოსანი', 'Мастер по ремонту холодильников', 'Refrigerator repair technician', 'Refrigerator', 32, true)
ON CONFLICT (id) DO NOTHING;

-- Follow the existing per-city catalog default for only the new professions.
INSERT INTO public.top15_prices (id, city_id, profession_id, amount_minor, currency, updated_at)
SELECT c.id || ':' || p.id, c.id, p.id, defaults.amount_minor, 'GEL', NOW()
FROM public.cities c
JOIN (
    SELECT city_id, mode() WITHIN GROUP (ORDER BY amount_minor) AS amount_minor
    FROM public.top15_prices
    WHERE currency = 'GEL'
      AND profession_id NOT IN ('prof-metal-plastic', 'prof-flooring', 'prof-gas-heater', 'prof-refrigerator')
    GROUP BY city_id
) defaults ON defaults.city_id = c.id
CROSS JOIN public.professions p
WHERE p.id IN ('prof-metal-plastic', 'prof-flooring', 'prof-gas-heater', 'prof-refrigerator')
ON CONFLICT (city_id, profession_id) DO NOTHING;

COMMIT;
