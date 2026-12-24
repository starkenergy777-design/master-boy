import {rentalFixtureSchema} from './rental-test-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {readEventOverview} from './overview.js';
import type {EventPool} from './repository.js';

test('event overview counts eligible promotions, reservations and verified live TOP15 revenue only',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
 CREATE TABLE public.cities(id text PRIMARY KEY,is_active boolean);
 INSERT INTO public.cities VALUES('kutaisi',true),('poti',true),('hidden',false);
 CREATE TABLE public.users(id varchar(64) PRIMARY KEY,status text,roles text[]);
 GRANT SELECT ON public.users,public.cities TO masterboy_app;`);
 for(const file of ['20261220000200_event_directory.sql','20261220000800_event_commerce.sql'])
   await db.exec(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));
 await db.exec('ALTER TABLE masterboy_events.businesses ADD COLUMN owner_user_id varchar(64);');
 await db.exec(rentalFixtureSchema);
 const uuid=(n:number)=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
 await db.query("INSERT INTO masterboy_events.businesses(id,name,name_key,phone) VALUES($1,'Biz','biz','+995555333222')",[uuid(100)]);
 const entries=[
   ['hall','APPROVED','kutaisi',0,null,'ACTIVE',0,0,true],
   ['hall','APPROVED','kutaisi',1500,'live','ACTIVE',1500,0,true],
   ['hall','APPROVED','kutaisi',2000,'live','REFUNDED',2000,500,false],
   ['hall','APPROVED','kutaisi',3000,'sandbox','ACTIVE',3000,0,true],
   ['hall','APPROVED','kutaisi',4000,'live','REVIEW',4000,0,false],
   ['hall','BLOCKED','kutaisi',0,null,'ACTIVE',0,0,true],
   ['organizer','APPROVED','kutaisi',900,'live','ACTIVE',900,0,true],
   ['hall','APPROVED','poti',850,'live','ACTIVE',850,0,true],
 ] as const;
 for(const [idx,[kind,status,city,amount,env,state,settled,refunded,entitled]] of entries.entries()){
   const id=uuid(idx+1), order=uuid(idx+201);
   await db.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,address,capacity,status)
   VALUES($1,$2,$3::varchar,ARRAY[$4::varchar], 'Venue',CASE WHEN $3='hall' THEN 'Address' END,CASE WHEN $3='hall' THEN 50 END,$5)`,[id,uuid(100),kind,city,status]);
   await db.query(`INSERT INTO masterboy_events.orders(id,listing_id,kind,city_id,product,request_key,amount_minor,environment,terms_version,bank_id,state,settled_minor,refunded_minor,paid_at)
   VALUES($1,$2,$3,$4,'top15',$5,$6,$7,CASE WHEN $6>0 THEN 'terms' END,CASE WHEN $6>0 THEN ($1::uuid)::text END,$8,$9,$10,CASE WHEN $9::int>0 THEN now() END)`,[order,id,kind,city,uuid(idx+301),amount,env,state,settled,refunded]);
   if(entitled)await db.query(`INSERT INTO masterboy_events.entitlements VALUES($1,$2,$3,'top15',$4,now(),now()+interval '1 day')`,[id,kind,city,order]);
 }
 await db.exec('SET ROLE masterboy_app');
 const pool={query:db.query.bind(db)} as unknown as EventPool;
 const publicOverview=await readEventOverview(pool,'hall',30,false);
 assert.deepEqual(publicOverview.cities[0],{cityId:'kutaisi',profiles:5,top15Active:2,top15Free:1,top15Paid:1,slotsRemaining:10,nonVisibleReserved:3});
 const finance=await readEventOverview(pool,'hall',30,true);
 assert.deepEqual(finance.cities[0].financial,{grossMinor:3500,refundedMinor:500,netMinor:3000,pending:0,review:1});
 assert.equal(finance.cities[1].financial?.grossMinor,850);
 assert.equal((await readEventOverview(pool,'organizer',7,true)).cities[0].financial?.grossMinor,900);
 }finally{await db.close();}
});
