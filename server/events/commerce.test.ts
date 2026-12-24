import {rentalFixtureSchema} from './rental-test-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {listEvents,listPromotedEvents,requireRentalContentChangeAllowed,type EventPool} from './repository.js';
import {eventRegistrationPaid,quoteEventCommerce,startEventCommerce,reconcileEventOrder,EVENT_COMMERCE_TERMS_VERSION,type EventGateway} from './commerce.js';
test('event registration, city-specific paid TOP15, color, isolated kinds, idempotence, refund and capacity',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE masterboy_app;CREATE TYPE public.user_role AS ENUM ('ADMIN');CREATE TABLE public.users(id varchar(64) PRIMARY KEY,status text,roles public.user_role[] DEFAULT ARRAY['ADMIN']::public.user_role[]);CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL);INSERT INTO cities VALUES('poti',true),('batumi',true);INSERT INTO users VALUES('owner','ACTIVE'),('other','ACTIVE');`);
 for(const file of ['20261220000200_event_directory.sql','20261220000300_event_listing_revision.sql','20261220000400_event_create_intents.sql','20261220000500_event_staff_paging.sql','20261220000600_event_service_settings.sql','20261220000700_event_owner_accounts.sql','20261220000800_event_commerce.sql','20261220001000_event_registration_city_tariffs.sql'])await db.exec(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));
 await db.exec(rentalFixtureSchema);
 await db.exec("UPDATE users SET roles=ARRAY['EVENT_OWNER']::public.user_role[] WHERE id='owner'");
 const b=randomUUID(),other=randomUUID(),a=randomUUID(),h=randomUUID(),h2=randomUUID();
 await db.query("INSERT INTO masterboy_events.businesses(id,name,name_key,phone,owner_user_id) VALUES($1,'business','business','+995555123456','owner'),($2,'other','other','+995555123457','other')",[b,other]);
 await db.query("INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,status,address,capacity) VALUES($1,$2,'organizer',ARRAY['poti','batumi'],'Organizer','APPROVED',null,null),($3,$2,'hall',ARRAY['poti'],'Hall','APPROVED','Address',100),($4,$2,'hall',ARRAY['batumi'],'Hall2','APPROVED','Address2',100)",[a,b,h,h2]);
 await db.exec("UPDATE masterboy_events.tariffs SET amount_minor=1000 WHERE kind='organizer' AND product='registration'; INSERT INTO masterboy_events.tariffs VALUES('organizer','poti','top15',3000),('organizer','poti','color',500),('organizer','batumi','top15',2000),('organizer','batumi','color',350),('organizer','poti','registration',1700),('organizer','batumi','registration',1300)");
 let tail=Promise.resolve();async function acquire(){const before=tail;let release!:()=>void;tail=new Promise<void>(r=>release=r);await before;return release;}
 const pool={query:async(q:string,p?:unknown[])=>{const release=await acquire();try{return await db.query(q,p);}finally{release();}},connect:async()=>({query:db.query.bind(db),release:await acquire()})} as unknown as EventPool;
 let calls=0;let status='completed';let settled:number|null=null;let refund:number|null=null;
 const gateway:EventGateway={environment:'sandbox',available:()=>true,create:async(id)=>{calls++;return {bankId:'bank-'+id,redirectUrl:'https://payment-sandbox.bog.ge/?id='+id};},receipt:async(_id,_bank,amount)=>({status,settledMinor:settled??amount,refundedMinor:refund})};
 const buy=(id:string,product:'registration'|'top15'|'color',amount:number,cityId?:string,requestKey=randomUUID())=>startEventCommerce(pool,'owner',id,{product,cityId,requestKey,expectedAmountMinor:amount,acceptedTermsVersion:EVENT_COMMERCE_TERMS_VERSION},gateway);
 await assert.rejects(quoteEventCommerce(pool,'other',a),{code:'EVENT_LISTING_NOT_FOUND'});
 await assert.rejects(buy(a,'registration',0),{code:'EVENT_PRICE_CHANGED'});
 await assert.rejects(buy(a,'top15',3000,'poti'),{code:'EVENT_REGISTRATION_REQUIRED'});
 const quoted=await quoteEventCommerce(pool,'owner',a);assert.equal(quoted.registrationFeeTetri,1700);assert.equal(quoted.registrationCityId,'poti');
 await assert.rejects(buy(a,'registration',1000),{code:'EVENT_PRICE_CHANGED'});
 await assert.rejects(buy(a,'registration',1300),{code:'EVENT_PRICE_CHANGED'});
 const keyRegistration=randomUUID();
 const reg=await buy(a,'registration',1700,undefined,keyRegistration);assert.equal(reg.state,'PENDING');assert.equal(await eventRegistrationPaid(pool,a),false);
 await db.exec("UPDATE masterboy_events.tariffs SET amount_minor=2500 WHERE kind='organizer' AND city_id='poti' AND product='registration'");
 assert.equal((await buy(a,'registration',1700,undefined,keyRegistration)).id,reg.id);
 assert.equal((await quoteEventCommerce(pool,'owner',a)).registrationFeeTetri,2500);
 await assert.rejects(startEventCommerce(pool,'owner',a,{product:'registration',expectedAmountMinor:2500,requestKey:randomUUID(),expectedRegistrationCityId:'batumi'},gateway),{code:'EVENT_PRICE_CHANGED'});
 await db.exec("UPDATE cities SET is_active=false WHERE id='poti'");
 const inactive=await quoteEventCommerce(pool,'owner',a);assert.equal(inactive.registrationCityAvailable,false);assert.equal(inactive.orders[0]?.id,reg.id);
 await db.exec("UPDATE cities SET is_active=true WHERE id='poti'");

 await reconcileEventOrder(pool,reg.id,gateway);assert.equal(await eventRegistrationPaid(pool,a),true);assert.equal(await eventRegistrationPaid(pool,h),false);
 assert.equal((await buy(h,'registration',0)).state,'ACTIVE');assert.equal(await eventRegistrationPaid(pool,h2),true);
 await assert.rejects(buy(h2,'registration',0),{code:'EVENT_SERVICE_ACTIVE'});
 const key=randomUUID(),top=await buy(a,'top15',3000,'poti',key);assert.equal((await buy(a,'top15',3000,'poti',key)).id,top.id);assert.equal(calls,2);
 await assert.rejects(buy(a,'color',500,'poti'),{code:'EVENT_TOP15_REQUIRED'});
 settled=2999;assert.equal((await reconcileEventOrder(pool,top.id,gateway))?.state,'REVIEW');assert.equal((await quoteEventCommerce(pool,'owner',a)).cities[0].top15ExpiresAt,null);
 // Independent city and kind capacity; reviewed order reserves its city until explicit reconciliation.
 settled=null;const bat=await buy(a,'top15',2000,'batumi');assert.equal(bat.state,'PENDING');await assert.rejects(requireRentalContentChangeAllowed(pool,a),{code:'RENTAL_EDIT_PAYMENT_PENDING'});await db.query('UPDATE masterboy_events.listings SET owner_hidden=true WHERE id=$1',[a]);assert.equal((await reconcileEventOrder(pool,bat.id,gateway))?.state,'ACTIVE');await db.query('UPDATE masterboy_events.listings SET owner_hidden=false WHERE id=$1',[a]);
 const color=await buy(a,'color',350,'batumi');assert.equal(color.state,'PENDING');assert.equal((await reconcileEventOrder(pool,color.id,gateway))?.state,'ACTIVE');
 const all=await quoteEventCommerce(pool,'owner',a);assert.ok(all.cities.find(c=>c.cityId==='batumi')?.colorExpiresAt);assert.equal(all.cities.find(c=>c.cityId==='poti')?.colorExpiresAt,null);
 assert.equal(String(all.cities.find(c=>c.cityId==='batumi')?.top15ExpiresAt),String(all.cities.find(c=>c.cityId==='batumi')?.colorExpiresAt));
 // Fifteen simultaneous hall entitlements share capacity only in the same city and kind.
 const hallIds=Array.from({length:16},()=>randomUUID());
 for(const [i,id] of hallIds.entries())await db.query("INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,status,address,capacity) VALUES($1,$2,'hall',ARRAY['poti'],$3,'APPROVED','Address',100)",[id,b,'Hall '+i]);
 for(const id of hallIds.slice(0,14))assert.equal((await buy(id,'top15',0,'poti')).state,'ACTIVE');
 const last=await Promise.allSettled(hallIds.slice(14).map(id=>buy(id,'top15',0,'poti')));
 assert.equal(last.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((last.find(r=>r.status==='rejected') as PromiseRejectedResult).reason.code,'EVENT_TOP15_FULL');
 assert.equal((await quoteEventCommerce(pool,'owner',h)).cities[0].occupied,15);
 assert.equal((await listEvents(pool,{ownerFilter:true,kind:'organizer'})).listings[0]?.id,a);
 assert.equal((await listPromotedEvents(pool,'organizer','batumi'))[0]?.colorHighlighted,true);
 // Refund the paid registration: the permanently registered entitlement is revoked.
 status='refunded';refund=1700;settled=0;
 assert.equal((await reconcileEventOrder(pool,reg.id,gateway))?.state,'REFUNDED');assert.equal(await eventRegistrationPaid(pool,a),false);
 assert.equal((await listEvents(pool,{ownerFilter:true,kind:'organizer'})).listings.length,0);
 assert.equal((await listPromotedEvents(pool,'organizer','batumi')).length,0);
 await db.exec('SET ROLE anon');await assert.rejects(db.query('SELECT * FROM masterboy_events.orders'),{code:'42501'});await db.exec('RESET ROLE');
 }finally{await db.close();}
});
