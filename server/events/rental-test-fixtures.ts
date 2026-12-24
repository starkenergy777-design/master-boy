export const rentalFixture={region:'imereti',settlement:'Test village',latitude:42.26,longitude:42.72,nightlyMinor:12500,openFrom:'2030-01-01',openUntil:'2030-12-31',blockedDates:['2030-02-03']};
export const rentalFixtureJson=JSON.stringify(rentalFixture);
// Individual older unit fixtures intentionally omit unrelated extension tables.
// The actual full migration is exercised separately by the mounted HTTP test.
export const rentalFixtureSchema=`ALTER TABLE masterboy_events.listings DROP CONSTRAINT listings_check, DROP CONSTRAINT listings_check1;
 DROP INDEX masterboy_events.event_single_organizer;
 DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='masterboy_events.listings'::regclass AND conname='event_organizer_logo_only') THEN ALTER TABLE masterboy_events.listings DROP CONSTRAINT event_organizer_logo_only; END IF; END $$;
 ALTER TABLE masterboy_events.listings ADD COLUMN publication_consented_at timestamptz DEFAULT now(), ADD COLUMN owner_hidden boolean NOT NULL DEFAULT false, ADD COLUMN rental_details jsonb DEFAULT '${rentalFixtureJson}'::jsonb;`;
