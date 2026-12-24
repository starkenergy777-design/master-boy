import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRentalDetails,parseRentalSearch,rentalAvailable,rentalNights,rentalMatches,rentalRegions,georgiaToday,rentalHasFutureNight,rentalCost} from '../../shared/holiday-rental.js';
import {rentalFixture} from './rental-test-fixtures.js';
test('holiday rental validation, precise location, currency and half-open overnight availability',()=>{
 const fixture=rentalFixture;
 assert.deepEqual(parseRentalDetails(fixture),fixture);
 assert.equal(parseRentalDetails({...fixture,latitude:40.7128,longitude:-74.006}),null);
 assert.equal(parseRentalDetails({...fixture,region:'tbilisi'}),null);
 assert.ok(parseRentalDetails({...fixture,latitude:41.716,longitude:44.827,region:'tbilisi'}));
 assert.ok(parseRentalDetails({...fixture,latitude:41.6168,longitude:41.6367,region:'adjara'}));
 assert.equal(parseRentalDetails({...fixture,oneTimeFeeMinor:-1}),null);
 assert.equal(parseRentalDetails({...fixture,depositMinor:1.1}),null);
 assert.deepEqual(rentalCost({...fixture,oneTimeFeeMinor:1000,depositMinor:5000},2),{lodgingMinor:26000,depositMinor:5000,dueMinor:31000});
 assert.equal(rentalHasFutureNight({...fixture,openFrom:'2020-01-01',openUntil:'2020-01-02',blockedDates:[]}),false);
 assert.equal(rentalHasFutureNight({...fixture,openFrom:'2030-01-01',openUntil:'2030-01-02',blockedDates:['2030-01-01']},new Date('2030-01-01T00:00Z')),false);

 const {latitude,longitude,...base}=fixture;
 assert.deepEqual(parseRentalDetails({...base,mapsUrl:'https://www.google.com/maps?q=42.26,42.72'}),fixture);
 for(const bad of [
  {...base,mapsUrl:'https://maps.app.goo.gl/unknown'},
  {...base,mapsUrl:'https://evil.example/maps?q=42.26,42.72'},
  {...fixture,latitude:91},{...fixture,longitude:181},{...fixture,latitude:NaN},
  {...fixture,nightlyMinor:0},{...fixture,nightlyMinor:1.5},
  {...fixture,region:'other'},{...fixture,settlement:' '},
  {...fixture,openFrom:'2030-02-30'},{...fixture,openUntil:fixture.openFrom},
  {...fixture,blockedDates:['2031-01-01']},
 ])assert.equal(parseRentalDetails(bad),null,JSON.stringify(bad));
 assert.equal(rentalRegions.length,12);
 const regionalExamples=[
 ['tbilisi',41.7151,44.8271],['adjara',41.6168,41.6367],['guria',41.923,42.00],
 ['imereti',42.2662,42.7180],['kakheti',41.9198,45.4731],['kvemo-kartli',41.5495,44.9932],
 ['shida-kartli',41.9842,44.1158],['mtskheta-mtianeti',41.843,44.72],
 ['samegrelo-zemo-svaneti',42.5088,41.8709],['racha-lechkhumi-kvemo-svaneti',42.52,43.15],
 ['samtskhe-javakheti',41.6434,42.9934],['abkhazia',43.0015,41.0234],
 ] as const;
 for(const [region,latitude,longitude] of regionalExamples)assert.ok(parseRentalDetails({...fixture,region,latitude,longitude}),region);

 assert.equal(rentalNights('2030-02-01','2030-02-04'),3);
 assert.equal(rentalAvailable(fixture,'2030-02-01','2030-02-03'),true,'checkout day is not an occupied night');
 assert.equal(rentalAvailable(fixture,'2030-02-03','2030-02-04'),false);
 assert.equal(rentalAvailable(fixture,'2030-12-30','2030-12-31'),true);
 assert.equal(rentalAvailable(fixture,'2030-12-31','2031-01-01'),false);
 assert.equal(rentalAvailable(fixture,'2030-02-02','2030-02-02'),false);
 assert.equal(georgiaToday(new Date('2030-01-01T20:15:00Z')),'2030-01-02');
 assert.equal(parseRentalSearch({from:'2030-02-01'}),null);
 assert.equal(parseRentalSearch({guests:'0'}),null);
 assert.equal(parseRentalSearch({maxMinor:'1.5'}),null);
 assert.equal(parseRentalSearch({from:'2000-01-01',until:'2000-01-02'}),null);
 const search=parseRentalSearch({region:'imereti',settlement:'Village',from:'2030-02-01',until:'2030-02-03',guests:'5',maxMinor:'12500'});
 assert.ok(search);
 assert.ok(rentalMatches({rentalDetails:fixture,capacity:5},search));
 assert.ok(!rentalMatches({rentalDetails:fixture,capacity:4},search));
 assert.ok(!rentalMatches({rentalDetails:fixture,capacity:5},{...search,maxMinor:12499}));
});
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('conversion rejects real legacy accounts, removes only old event configuration and telemetry, preserves shared records',async()=>{
 const pg=new PGlite();
 try{
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
    CREATE TYPE public.user_role AS ENUM ('ADMIN','CRAFTSMAN');
    CREATE TABLE public.users(id varchar(64) PRIMARY KEY,roles public.user_role[]);
    CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean);
    INSERT INTO public.cities VALUES('poti',true);
    INSERT INTO public.users VALUES('craft',ARRAY['CRAFTSMAN']::public.user_role[]);`);
  const migration=(name:string)=>readFile(new URL('../../migrations/'+name,import.meta.url),'utf8');
  for(const name of [
   '20261219000200_growth_analytics.sql','20261220000200_event_directory.sql','20261220000300_event_listing_revision.sql','20261220000400_event_create_intents.sql',
   '20261220000500_event_staff_paging.sql','20261220000600_event_service_settings.sql','20261220000700_event_owner_accounts.sql','20261220000800_event_commerce.sql',
   '20261220000900_event_top15_campaigns.sql','20261220001000_event_registration_city_tariffs.sql','20261220001300_event_organizer_logo.sql',
   '20261220001400_event_organizer_gallery.sql','20261221000100_event_sms_policy_revision.sql'
  ])await pg.exec(await migration(name));
  await pg.exec(`INSERT INTO public.users VALUES('old-owner',ARRAY['EVENT_OWNER']::public.user_role[]);
   INSERT INTO masterboy_events.tariffs VALUES('hall','poti','top15',500);
   INSERT INTO masterboy_events.staff_scopes VALUES('hall','craft',true);
   UPDATE masterboy_events.service_settings SET sms_enabled=true,revision=revision+1 WHERE kind='hall';
   INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id,detail)
    VALUES(current_date,repeat('a',64),'hall_search','','',''),(current_date,repeat('a',64),'craft_search','','','');`);
  const conversion=await migration('20261224000300_holiday_rentals.sql');
  await assert.rejects(pg.exec(conversion),/requires explicit migration/);
  await pg.exec('ROLLBACK');
  assert.equal((await pg.query<{n:number}>('SELECT count(*)::int AS n FROM public.users')).rows[0].n,2);
  assert.equal((await pg.query<{amount_minor:number}>("SELECT amount_minor FROM masterboy_events.tariffs WHERE city_id='poti'")).rows[0].amount_minor,500);
  await pg.exec("DELETE FROM public.users WHERE id='old-owner'");
  await pg.exec(conversion);
  assert.equal((await pg.query<{n:number}>('SELECT count(*)::int AS n FROM public.users')).rows[0].n,1);
  assert.equal((await pg.query<{n:number}>('SELECT count(*)::int AS n FROM public.cities')).rows[0].n,1);
  assert.deepEqual((await pg.query('SELECT event FROM masterboy_growth.daily_events')).rows,[{event:'craft_search'}]);
  await assert.rejects(pg.exec("INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id,detail) VALUES(current_date,repeat('b',64),'hall_search','','','')"),{code:'23514'});
  await pg.exec("INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id,detail) VALUES(current_date,repeat('b',64),'apartment_search','','','')");
  assert.equal((await pg.query<{n:number}>('SELECT count(*)::int AS n FROM masterboy_events.staff_scopes')).rows[0].n,0);
  assert.equal((await pg.query<{n:number}>("SELECT count(*)::int AS n FROM masterboy_events.tariffs WHERE city_id<>'' OR amount_minor<>0")).rows[0].n,0);
  assert.equal((await pg.query<{n:number}>("SELECT count(*)::int AS n FROM masterboy_events.service_settings WHERE sms_enabled")).rows[0].n,0);
  await pg.exec('SET ROLE anon');
  await assert.rejects(pg.query('SELECT rental_details FROM masterboy_events.listings'),{code:'42501'});
 }finally{await pg.close();}
});
