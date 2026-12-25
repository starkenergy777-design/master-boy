import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import * as service from '../server/restaurants/top15.ts';
import { openRestaurantTop15, reconcileRestaurantTop15BankOrder } from '../server/restaurants/top15-bank.ts';

// Only a fresh in-process PostgreSQL is used; no live database/bank settings are read.
const { PGlite } = await import(process.env.PGLITE_TEST_MODULE || '@electric-sql/pglite');
const pg=await PGlite.create();
let tail=Promise.resolve();
async function connect() {
  let release;const previous=tail;tail=new Promise(resolve=>release=resolve);
  await previous;
  return {query:(sql,args)=>pg.query(sql,args),release};
}
const pool={connect,query:async(sql,args)=>{const c=await connect();try{return await c.query(sql,args);}finally{c.release();}}};
const now=new Date();
const orderAmount=700;
let receiptState='SUCCEEDED', settled=orderAmount, refunded=0, overrideReceipt={};
const opened=new Map();
const fakeBank={
  environment:'sandbox',activeFinancialTermsVersion:'restaurant-v1',isAvailable:()=>true,
  createOrder:async({id,amountMinor,environment})=>{
    assert.equal(amountMinor,orderAmount);assert.equal(environment,'sandbox');
    if(!opened.has(id)) opened.set(id,{bankId:`bank-${id}`,redirectUrl:`https://payment-sandbox.bog.ge/order/${id}`});
    return opened.get(id);
  },
  readReceipt:async({id,bankId,amountMinor,environment})=>({externalOrderId:id,bankId,environment,
    currency:'GEL',requestedMinor:amountMinor,settledMinor:settled,refundedMinor:refunded,state:receiptState,...overrideReceipt}),
};
const top=(idx,amountMinor=orderAmount,requestKey=randomUUID())=>({ownerId:`u${idx}`,restaurantId:`r${idx}`,requestKey,expectedAmountMinor:amountMinor});
const catchCode=(p,code)=>assert.rejects(p, error=>error?.code===code);
const m=async file=>pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
try {
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
    CREATE TABLE public.users(id varchar(64) primary key,status text NOT NULL DEFAULT 'ACTIVE',roles text[] NOT NULL);
    CREATE TABLE public.cities(id varchar(64) primary key, is_active boolean NOT NULL DEFAULT true);
    INSERT INTO public.cities(id) VALUES('poti'),('tbilisi');
    GRANT SELECT, UPDATE ON public.users,public.cities TO masterboy_app;
    INSERT INTO public.users(id,roles) VALUES('super',ARRAY['SUPER_ADMIN']),('admin',ARRAY['ADMIN']);`);
  await pg.exec((await readFile(new URL('../migrations/20261207143001_restaurant_owners.sql',import.meta.url),'utf8')).split('-- Requires the additive')[0]);
  await m('20261207143100_restaurant_top15.sql');
  await m('20261225000200_restaurant_zero_top15.sql');
  await m('20261219000100_restaurant_bank_accounts.sql');
  await m('20261224000100_restaurant_business_kind.sql');
  await pg.exec(`INSERT INTO public.users(id,roles) SELECT 'u'||n,ARRAY['RESTAURANT_OWNER'] FROM generate_series(1,70)n;
    INSERT INTO public.restaurants(id,owner_user_id,city_id,name,address,phone,latitude,longitude,status)
    SELECT 'r'||n,'u'||n,CASE WHEN n=70 THEN 'tbilisi' ELSE 'poti' END,lpad(n::text,3,'0'),
      'Synthetic address','+995555555555',42.15,41.67,'ACTIVE' FROM generate_series(1,70)n;
    GRANT UPDATE ON public.restaurants TO masterboy_app;
    SET ROLE masterboy_app;`);
  await catchCode(service.setRestaurantTop15CityConfig(pool,'admin','poti',{amountMinor:orderAmount,campaign:null}),'RESTAURANT_TOP15_FORBIDDEN');
  await catchCode(service.quoteRestaurantTop15(pool,'u2','r1'),'RESTAURANT_TOP15_NOT_FOUND');
  const campaign={id:randomUUID(),limit:1,startsAt:new Date(now.getTime()-60_000).toISOString(),endsAt:new Date(now.getTime()+3_600_000).toISOString()};
  await service.setRestaurantTop15CityConfig(pool,'super','poti',{amountMinor:orderAmount,campaign});
  await service.setRestaurantTop15CityConfig(pool,'super','tbilisi',{amountMinor:orderAmount,campaign:null});
  const freeRequest=top(1,0);
  assert.equal((await service.quoteRestaurantTop15(pool,'u1','r1')).amountMinor,0);
  const free=await openRestaurantTop15(pool,freeRequest);
  assert.equal(free.state,'ACTIVE');
  assert.equal(Date.parse(free.endsAt)-Date.parse(free.startsAt),30*86400000);
  assert.equal((await openRestaurantTop15(pool,freeRequest)).id,free.id);
  await catchCode(openRestaurantTop15(pool,top(2,0)),'RESTAURANT_TOP15_PRICE_CHANGED');
  await catchCode(openRestaurantTop15(pool,top(2)),'RESTAURANT_TOP15_PAID_CHECKOUT_UNAVAILABLE_OR_TERMS_REQUIRED');
  await catchCode(openRestaurantTop15(pool,{...top(2),acceptedTermsVersion:'wrong'},fakeBank),'RESTAURANT_TOP15_PAID_CHECKOUT_UNAVAILABLE_OR_TERMS_REQUIRED');
  const fixtureIban='GE71ZZ0000000000000001',changedIban='GE44ZZ0000000000000002';
  await catchCode(openRestaurantTop15(pool,{...top(2),acceptedTermsVersion:'restaurant-v1'},fakeBank),'RESTAURANT_BANK_ACCOUNT_REQUIRED');
  await catchCode(openRestaurantTop15(pool,{...top(2),acceptedTermsVersion:'restaurant-v1',bankAccount:'GE00ZZ0000000000000001'},fakeBank),'INVALID_RESTAURANT_BANK_ACCOUNT');
  assert.equal(opened.size,0);
  assert.equal((await service.quoteRestaurantTop15(pool,'u2','r2')).bankAccount,null);
  assert.equal((await service.quoteRestaurantTop15(pool,'u1','r1')).bankAccount,null,'Free promotion requires no IBAN');
  const pay=(i,key=randomUUID())=>openRestaurantTop15(pool,{...top(i,orderAmount,key),bankAccount:fixtureIban,acceptedTermsVersion:'restaurant-v1'},fakeBank);
  const unique=randomUUID();
  const [first,retry]=await Promise.all([pay(2,unique),pay(2,unique)]);
  assert.equal(first.id,retry.id); assert.ok(first.redirectUrl.startsWith('https://payment-sandbox.bog.ge/'));
  assert.equal(opened.size,1);
  assert.equal((await service.quoteRestaurantTop15(pool,'u2','r2')).bankAccount,fixtureIban);
  assert.equal(first.bankAccount,undefined,'IBAN is not part of an order');
  await catchCode(service.updateRestaurantBankAccount(pool,'u3','r2',changedIban),'RESTAURANT_TOP15_NOT_FOUND');
  assert.equal((await service.updateRestaurantBankAccount(pool,'u2','r2',changedIban)).bankAccount,changedIban);
  assert.equal((await service.quoteRestaurantTop15(pool,'u2','r2')).bankAccount,changedIban);
  assert.equal((await service.quoteRestaurantTop15(pool,'u3','r3')).bankAccount,null);

  const results=await Promise.allSettled(Array.from({length:20},(_,i)=>pay(i+3)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,13);
  assert.ok(results.filter(r=>r.status==='rejected').every(r=>r.reason.code==='RESTAURANT_TOP15_CITY_FULL'));
  const separate=await pay(70);assert.equal(separate.cityId,'tbilisi');assert.equal(separate.state,'PENDING');
  // Independent uniqueness constraint remains a last-line defense even outside the allocator.
  await assert.rejects(pg.query(`INSERT INTO masterboy_restaurant_top15.orders
    (id,client_request_id,restaurant_id,city_id,slot,amount_minor,state,environment,terms_version)
    VALUES($1,$2,'r62','poti',1,700,'PENDING','sandbox','restaurant-v1')`,[randomUUID(),randomUUID()]),/duplicate key/);
  await catchCode(service.getRestaurantTop15OwnerOrder(pool,'u3','r2',first.id),'RESTAURANT_TOP15_NOT_FOUND');
  await catchCode(reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank,{bankId:'wrong',environment:'sandbox'}),'RESTAURANT_BANK_ORDER_MISMATCH');
  overrideReceipt={externalOrderId:randomUUID()};
  await catchCode(reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank),'RESTAURANT_BANK_ORDER_MISMATCH');overrideReceipt={};
  const active=await reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank);
  assert.equal(active.state,'ACTIVE');
  assert.equal(Date.parse(active.endsAt)-Date.parse(active.startsAt),30*86400000);
  const repeat=await reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank);
  assert.equal(Date.parse(repeat.endsAt),Date.parse(active.endsAt));
  const firstCatalog=await service.listRankedRestaurants(pool,'poti');
  assert.equal(firstCatalog.restaurants.length,50);assert.equal(firstCatalog.hasMore,true);
  assert.deepEqual(firstCatalog.restaurants.slice(0,2).map(x=>x.id).sort(),['r1','r2']);
  assert.equal(firstCatalog.restaurants.find(x=>x.id==='r1').isPaidPlacement,false);
  assert.equal(firstCatalog.restaurants.find(x=>x.id==='r2').isPaidPlacement,true);
  const next=await service.listRankedRestaurants(pool,'poti',50,firstCatalog.rankingWindow);
  assert.equal(new Set([...firstCatalog.restaurants,...next.restaurants].map(x=>x.id)).size,69);
  await catchCode(service.listRankedRestaurants(pool,'poti',50,firstCatalog.rankingWindow-1),'RESTAURANT_RANKING_WINDOW_CHANGED');
  // Verify stale, failed and partial outcomes do not grant a paid slot.
  receiptState='FAILED'; settled=0;
  assert.equal((await reconcileRestaurantTop15BankOrder(pool,separate.id,fakeBank)).state,'FAILED');
  const paid=results.find(r=>r.status==='fulfilled').value;
  receiptState='SUCCEEDED';settled=300;
  assert.equal((await reconcileRestaurantTop15BankOrder(pool,paid.id,fakeBank)).state,'REVIEW');
  assert.equal((await pay(60)).state,'PENDING'); // review released its reserved slot
  receiptState='REFUND_CONFIRMED';settled=700;refunded=200;
  assert.equal((await reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank)).state,'ACTIVE');
  refunded=700;assert.equal((await reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank)).state,'REFUNDED');
  assert.equal((await reconcileRestaurantTop15BankOrder(pool,first.id,fakeBank)).state,'REFUNDED');
  await service.setRestaurantTop15Prices(pool,'super','tbilisi',0);
  await pg.exec("RESET ROLE; UPDATE public.restaurants SET city_id='tbilisi' WHERE id='r69'; SET ROLE masterboy_app");
  const standardFree={...top(69,0),expectedCampaignId:null};
  const activeFree=await openRestaurantTop15(pool,standardFree);
  assert.equal(activeFree.state,'ACTIVE');
  assert.equal(Date.parse(activeFree.endsAt)-Date.parse(activeFree.startsAt),30*86400000);
  assert.equal((await openRestaurantTop15(pool,standardFree)).id,activeFree.id);
  const adminRows=await service.restaurantTop15AdminSummary(pool,'super');
  assert.equal(adminRows.find(x=>x.cityId==='poti').netMinor,'0','sandbox money excluded from receipts');
  await catchCode(service.restaurantTop15AdminSummary(pool,'admin'),'RESTAURANT_TOP15_FORBIDDEN');
  await pg.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(pg.query('SELECT * FROM masterboy_restaurant_top15.orders'),/permission denied/);
  await assert.rejects(pg.query('SELECT * FROM masterboy_restaurant_top15.bank_accounts'),/permission denied/);
  await pg.exec('RESET ROLE; SET ROLE authenticated');
  await assert.rejects(pg.query('SELECT * FROM masterboy_restaurant_top15.city_config'),/permission denied/);
  console.log('PASS: isolated PostgreSQL roles, per-city unique 15-slot capacity, free quota, ranking/paging, stable settlement/terms, mismatched receipts, partial and full refunds; mocked bank only');
} finally {await pg.close();}
