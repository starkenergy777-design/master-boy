-- Rename only the existing sewer-cleaning catalog entry; retain all IDs and financial records.
BEGIN;
SET LOCAL lock_timeout = '5s';
UPDATE public.professions
SET name_ka = 'კანალიზაციის გაწმენდა',
    name_ru = 'Прочистка канализации',
    name_en = 'Sewer cleaning'
WHERE id = 'prof-sewer-cleaning';
COMMIT;
