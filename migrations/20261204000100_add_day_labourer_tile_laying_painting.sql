-- Catalog data only. These are separate categories requested by the owner;
-- existing tiler/painter categories, profiles and configured prices stay unchanged.
BEGIN;

INSERT INTO public.professions (id, name_ka, name_ru, name_en, icon, display_order, is_active)
VALUES
    ('prof-day-labourer', 'დღიური მუშა', 'Разнорабочий с подённой оплатой', 'Day labourer', 'HardHat', 25, true),
    ('prof-tile-laying', 'ფილების დაგება', 'Укладка плитки', 'Tile laying', 'Grid2X2', 26, true),
    ('prof-painting', 'მალიარი', 'Маляр', 'Painter', 'PaintRoller', 27, true)
ON CONFLICT (id) DO NOTHING;

-- Follow the existing catalog-addition convention for each city's default GEL
-- price. Never overwrite a configured price, including on a repeated run.
INSERT INTO public.top15_prices (id, city_id, profession_id, amount_minor, currency, updated_at)
SELECT c.id || ':' || p.id, c.id, p.id, defaults.amount_minor, 'GEL', NOW()
FROM public.cities c
JOIN (
    SELECT city_id, mode() WITHIN GROUP (ORDER BY amount_minor) AS amount_minor
    FROM public.top15_prices
    WHERE currency = 'GEL'
      AND profession_id NOT IN ('prof-day-labourer', 'prof-tile-laying', 'prof-painting')
    GROUP BY city_id
) defaults ON defaults.city_id = c.id
CROSS JOIN public.professions p
WHERE p.id IN ('prof-day-labourer', 'prof-tile-laying', 'prof-painting')
ON CONFLICT (id) DO NOTHING;

COMMIT;
