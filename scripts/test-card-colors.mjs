import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const {colorMembership,colorQuote,colorPrices,setColorPrice,setRestaurantColorCityPrice,restaurantColorAdminPrices,setColorGrant,startColorPurchase,reconcileColor,applyColorReceipt,listColorReviews}=await import('../server/card-color.ts');
const {highlightedIds}=await import('../server/card-color-public.ts');
const {listRankedRestaurants}=await import('../server/restaurants/top15.ts');
const {restaurantBulkTariffs,saveRestaurantBulkTariffs}=await import('../server/restaurants/bulk-tariffs.ts');
const {COLOR_TERMS_VERSION}=await import('../server/card-color-terms.ts');
const db=await PGlite.create();
const migration=async filename=>db.exec(await readFile(new URL('../migrations/'+filename,import.meta.url),'utf8'));
let tail=Promise.resolve();
async function connect(){const prior=tail;let release;tail=new Promise(r=>release=r);await prior;return {release,query:(sql,args)=>db.query(sql,args)}}
const pool={connect,query:async(sql,args)=>{const c=await connect();try{return await c.query(sql,args);}finally{c.release();}}};
const catchCode=(fn,code)=>assert.rejects(fn,x=>x?.code===code);
const rid=randomUUID(),r2=randomUUID(),end=new Date(Date.now()+86400000).toISOString();
const created=new Map();let receipt={status:'completed',settledMinor:500,refundedMinor:0};
const bank={environment:'sandbox',available:()=>true,checkout:async(id,amount,kind)=>{
 assert.ok([500,900].includes(amount));assert.ok(['craftsman','restaurant'].includes(kind));
 if(!created.has(id))created.set(id,{bankPaymentId:'bank-'+id,redirectUrl:'https://payment-sandbox.bog.ge/order/'+id});return created.get(id);
},receipt:async()=>receipt};
const order=(kind,id,actor,amount,requestKey=randomUUID())=>startColorPurchase(pool,kind,id,actor,{requestKey,expectedAmountMinor:amount,termsVersion:COLOR_TERMS_VERSION},bank);
try{
 await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
 CREATE SCHEMA masterboy_deploy; CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
 CREATE TABLE public.users(id varchar(64) PRIMARY KEY, status text NOT NULL, roles text[] NOT NULL);
 CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL DEFAULT true);
 INSERT INTO public.cities VALUES('city',true),('city-two',true),('inactive',false);
 INSERT INTO public.users VALUES('super','ACTIVE',ARRAY['SUPER_ADMIN']),('admin','ACTIVE',ARRAY['ADMIN']),('a','ACTIVE',ARRAY['CRAFTSMAN']),('b','ACTIVE',ARRAY['CRAFTSMAN']),('c','ACTIVE',ARRAY['CRAFTSMAN']),('ra','ACTIVE',ARRAY['RESTAURANT_OWNER']),('rb','ACTIVE',ARRAY['RESTAURANT_OWNER']);
 CREATE TABLE public.craftsmen(id text PRIMARY KEY,user_id text,city_id text,profession_id text,status text);
 CREATE TABLE public.top15_memberships(id varchar(64) PRIMARY KEY,craftsman_id text,city_id text,profession_id text,status text,starts_at timestamptz,expires_at timestamptz);
 CREATE TABLE public.craftsman_listings(craftsman_id text,status text,expires_at timestamptz);
 CREATE TABLE public.craftsman_additional_professions(craftsman_id text,profession_id text,status text,expires_at timestamptz);
 INSERT INTO public.craftsmen VALUES('ca','a','city','prof','ACTIVE'),('cb','b','city','prof','ACTIVE'),('cc','c','city','prof','ACTIVE');
 INSERT INTO public.craftsman_listings SELECT id,'ACTIVE',now()+interval '30 days' FROM public.craftsmen;
 INSERT INTO public.top15_memberships SELECT 'm'||id,id,'city','prof','ACTIVE',now()-interval '1 day','${end}' FROM public.craftsmen;
 GRANT UPDATE ON public.cities TO masterboy_app;
 GRANT SELECT ON public.users,public.cities,public.craftsmen,public.top15_memberships,public.craftsman_listings,public.craftsman_additional_professions TO masterboy_app;`);
 await db.exec((await readFile(new URL('../migrations/20261207143001_restaurant_owners.sql',import.meta.url),'utf8')).split('-- Requires the additive')[0]);
 await migration('20261207143100_restaurant_top15.sql');
 await migration('20261218000400_top15_card_colors.sql');
 await migration('20261220001200_restaurant_color_city_tariffs.sql');
 await migration('20261224000100_restaurant_business_kind.sql');
 await migration('20261220001100_restaurant_registration_tariffs.sql');
 await db.exec(`INSERT INTO public.restaurants(id,owner_user_id,city_id,name,address,phone,latitude,longitude,status) VALUES
 ('r1','ra','city','One','Address','+995555555555',42.1,41.1,'ACTIVE'),('r2','rb','city','Two','Address','+995555555556',42.1,41.1,'ACTIVE');
 INSERT INTO masterboy_restaurant_top15.city_config(city_id,amount_minor) VALUES('city',1000);
 INSERT INTO masterboy_restaurant_top15.orders(id,client_request_id,restaurant_id,city_id,slot,amount_minor,campaign_id,state,starts_at,ends_at)
 VALUES('${rid}','${randomUUID()}','r1','city',1,0,'${randomUUID()}','ACTIVE','${end}'::timestamptz-interval '720 hours','${end}'),
 ('${r2}','${randomUUID()}','r2','city',2,0,'${randomUUID()}','ACTIVE','${end}'::timestamptz-interval '720 hours','${end}');
 SET ROLE anon;`);
 await assert.rejects(db.query('SELECT * FROM masterboy_card_color.orders'),/permission denied/);
 await assert.rejects(db.query('SELECT * FROM masterboy_card_color.restaurant_city_prices'),/permission denied/);
 await db.exec('RESET ROLE; SET ROLE authenticated;');
 await assert.rejects(db.query('SELECT * FROM masterboy_card_color.prices'),/permission denied/);
 await db.exec('RESET ROLE; SET ROLE masterboy_app;');
 assert.deepEqual(await colorPrices(pool,'super'),[{kind:'craftsman',amountMinor:null},{kind:'restaurant',amountMinor:null}]);
 await catchCode(setColorPrice(pool,'admin','craftsman',500),'COLOR_FORBIDDEN');
 await catchCode(setColorPrice(pool,'super','restaurant',0),'COLOR_INVALID_PRICE');
 await setColorPrice(pool,'super','craftsman',500);await setColorPrice(pool,'super','restaurant',900);
 await catchCode(setRestaurantColorCityPrice(pool,'admin','all',500,false),'COLOR_FORBIDDEN');
 await catchCode(setRestaurantColorCityPrice(pool,'super','inactive',500,false),'COLOR_INVALID_CITY');
 await setRestaurantColorCityPrice(pool,'super','city',500,false);
 assert.equal((await colorQuote(pool,'restaurant',rid,'ra')).amountMinor,500);
 assert.deepEqual((await restaurantColorAdminPrices(pool,'super')).cities,[
  {cityId:'city',amountMinor:500,overridden:true},{cityId:'city-two',amountMinor:900,overridden:false},
 ]);
 await catchCode(order('restaurant',rid,'ra',900),'COLOR_PRICE_CHANGED');
 await setRestaurantColorCityPrice(pool,'super','city',null,false);
 assert.equal((await colorQuote(pool,'restaurant',rid,'ra')).amountMinor,null);
 await setRestaurantColorCityPrice(pool,'super','city',null,true);
 assert.equal((await colorQuote(pool,'restaurant',rid,'ra')).amountMinor,900);
 await setRestaurantColorCityPrice(pool,'super','city-two',500,false);
 await catchCode(setRestaurantColorCityPrice(pool,'super','all',900,false),'COLOR_TARIFF_CONFLICT');
 const beforeBulk=await restaurantColorAdminPrices(pool,'super');
 const expected={defaultAmountMinor:beforeBulk.defaultAmountMinor,overrides:beforeBulk.cities.filter(r=>r.overridden)};
 await setRestaurantColorCityPrice(pool,'super','city-two',600,false);
 await catchCode(setRestaurantColorCityPrice(pool,'super','all',900,false,expected),'COLOR_TARIFF_CONFLICT');
 const bulk=await setRestaurantColorCityPrice(pool,'super','all',900,false,{...expected,overrides:[{cityId:'city-two',amountMinor:600}]});
 assert.ok(bulk.cities.every(c=>c.amountMinor===900&&!c.overridden));
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).amountMinor,500);
 await catchCode(saveRestaurantBulkTariffs(pool,'admin',{cityId:'city',registration:200}),'RESTAURANT_TARIFF_FORBIDDEN');
 await catchCode(saveRestaurantBulkTariffs(pool,'super',{cityId:'*',registration:200,top15:0,color:900}),'RESTAURANT_TARIFF_INVALID');
 assert.equal((await restaurantBulkTariffs(pool,'super')).cities[0].registration,0);
 await saveRestaurantBulkTariffs(pool,'super',{cityId:'city-two',registration:200,top15:1500,color:null});
 assert.deepEqual((await restaurantBulkTariffs(pool,'super')).cities,[
   {cityId:'city',registration:0,top15:1000,color:900,registrationOverride:false,colorOverride:false},
   {cityId:'city-two',registration:200,top15:1500,color:null,registrationOverride:true,colorOverride:true}
 ]);
 const expectedBulk=(await restaurantBulkTariffs(pool,'super')).cities;
 await saveRestaurantBulkTariffs(pool,'super',{cityId:'city-two',registration:300});
 await catchCode(saveRestaurantBulkTariffs(pool,'super',{cityId:'*',registration:0,top15:1000,color:900,expected:expectedBulk}),'RESTAURANT_TARIFFS_CHANGED');
 assert.equal((await restaurantBulkTariffs(pool,'super')).cities[1].registration,300);
 assert.equal((await restaurantBulkTariffs(pool,'super')).cities[1].top15,1500);
 const refreshed=(await restaurantBulkTariffs(pool,'super')).cities;
 assert.deepEqual(await saveRestaurantBulkTariffs(pool,'super',{cityId:'*',registration:0,top15:1000,color:900,expected:refreshed}),{ok:true,affectedCities:2});
 for(const row of (await restaurantBulkTariffs(pool,'super')).cities)assert.deepEqual([row.registration,row.top15,row.color],[0,1000,900]);


 await catchCode(colorQuote(pool,'craftsman','mca','b'),'COLOR_NOT_ELIGIBLE');
 await catchCode(setColorGrant(pool,'admin','craftsman','mca',true),'COLOR_FORBIDDEN');
 await catchCode(setColorGrant(pool,'super','craftsman','nonexistent',true),'COLOR_NOT_ELIGIBLE');
 await setColorGrant(pool,'super','craftsman','mca',true);
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).highlighted,true);
 assert.deepEqual([...await highlightedIds(pool,'craftsman',['mca','mcb'])],['mca']);
 await catchCode(order('craftsman','mca','a',500),'COLOR_ALREADY_ACTIVE');
 await setColorGrant(pool,'super','craftsman','mca',false);
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).highlighted,false);
 await catchCode(order('craftsman','mca','b',500),'COLOR_NOT_ELIGIBLE');
 await catchCode(order('craftsman','mca','a',900),'COLOR_PRICE_CHANGED');
 const [first,duplicate]=await Promise.all([order('craftsman','mca','a',500),order('craftsman','mca','a',500)]);
 assert.equal(first.id,duplicate.id);assert.equal(created.size,1);
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).highlighted,false);
 await catchCode(setColorGrant(pool,'super','craftsman','mca',true),'COLOR_PAYMENT_PENDING');
 assert.equal(await reconcileColor(pool,first.id,'b',undefined,()=>bank),null);
 await catchCode(reconcileColor(pool,first.id,undefined,{bankId:'wrong',environment:'sandbox'},()=>bank),'COLOR_BANK_MISMATCH');
 const paid=await reconcileColor(pool,first.id,'a',undefined,()=>bank);assert.equal(paid.state,'PAID');
 assert.equal((await reconcileColor(pool,first.id,'a',undefined,()=>bank)).state,'PAID');
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).paid,true);
 await setColorGrant(pool,'super','craftsman','mca',false);
 assert.equal((await colorQuote(pool,'craftsman','mca','a')).highlighted,true,'admin cannot cancel paid service');
 const before=await listRankedRestaurants(pool,'city');
 await setColorGrant(pool,'super','restaurant',rid,true);
 const after=await listRankedRestaurants(pool,'city',0,before.rankingWindow);
 assert.deepEqual(before.restaurants.map(x=>x.id),after.restaurants.map(x=>x.id));
 assert.equal(after.restaurants.find(x=>x.id==='r1').highlightUntil,end);
 await setColorGrant(pool,'super','restaurant',rid,false);
 const ro=await order('restaurant',rid,'ra',900);receipt={status:'completed',settledMinor:900,refundedMinor:0};
 assert.equal((await reconcileColor(pool,ro.id,'ra',undefined,()=>bank)).state,'PAID');
 await setRestaurantColorCityPrice(pool,'super','all',500,false,{defaultAmountMinor:900,overrides:[]});
 const previouslyPaid=await colorQuote(pool,'restaurant',rid,'ra');
 assert.equal(previouslyPaid.amountMinor,500);
 assert.equal(previouslyPaid.purchase.amount_minor,900);

 assert.equal((await listRankedRestaurants(pool,'city')).restaurants.find(x=>x.id==='r1').highlightUntil,end);
 receipt={status:'refunded_partially',settledMinor:700,refundedMinor:200};
 await reconcileColor(pool,ro.id,'ra',undefined,()=>bank);
 assert.equal((await colorQuote(pool,'restaurant',rid,'ra')).paid,true);
 assert.equal((await listColorReviews(pool,'super','restaurant')).length,1);
 receipt={status:'refunded',settledMinor:0,refundedMinor:900};
 assert.equal((await reconcileColor(pool,ro.id,'ra',undefined,()=>bank)).state,'REFUNDED');
 assert.equal((await listRankedRestaurants(pool,'city')).restaurants.find(x=>x.id==='r1').highlightUntil,undefined);
 // Expiry and block cannot be bypassed by a late successful receipt.
 const late=await order('craftsman','mcb','b',500);
 await db.exec("RESET ROLE; UPDATE top15_memberships SET expires_at=now()-interval '1 second' WHERE id='mcb'; SET ROLE masterboy_app;");
 receipt={status:'completed',settledMinor:500,refundedMinor:0};
 assert.equal((await reconcileColor(pool,late.id,'b',undefined,()=>bank)).state,'REVIEW');
 await catchCode(colorQuote(pool,'craftsman','mcb','b'),'COLOR_NOT_ELIGIBLE');
 assert.equal((await highlightedIds(pool,'craftsman',['mcb'])).size,0);
 const failed=await order('craftsman','mcc','c',500);
 receipt={status:'rejected',settledMinor:0,refundedMinor:0};
 assert.equal((await reconcileColor(pool,failed.id,'c',undefined,()=>bank)).state,'FAILED');
 assert.equal((await highlightedIds(pool,'craftsman',['mcc'])).size,0);
 const next=await order('craftsman','mcc','c',500);assert.notEqual(next.id,failed.id);
 await db.exec("RESET ROLE; UPDATE craftsmen SET status='BLOCKED' WHERE id='cc'; SET ROLE masterboy_app;");
 receipt={status:'completed',settledMinor:500,refundedMinor:0};
 assert.equal((await reconcileColor(pool,next.id,'c',undefined,()=>bank)).state,'REVIEW');
 assert.equal((await colorMembership(pool,'craftsman','mcc')),undefined);
 const {rows}=await pool.query("SELECT expires_at FROM public.top15_memberships WHERE id='mca'");
 assert.equal(new Date(rows[0].expires_at).toISOString(),end);
 assert.equal((await listColorReviews(pool,'super','craftsman')).length,2);
 console.log('PASS: isolated migration, roles, separate tariffs, grants, duplicate checkout, verified settlement/refunds, blocked/expired membership, unchanged timers and ranking');
}finally{await db.close();}
