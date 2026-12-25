// Isolated database and loopback HTTP. No provider, production database or real account.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
for(const k of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(k))delete process.env[k];
process.env.NODE_ENV='test';delete process.env.RESTAURANTS_ENABLED;
const [{default:express},{apiRouter},{db},{storage},{durableApiResponses},g,j,staff]=await Promise.all([
 import('express'),import('../server/routes.ts'),import('../server/db.ts'),import('../server/storage.ts'),import('../server/deployment-lifecycle.ts'),import('../server/growth-analytics.ts'),import('../server/growth-jarvis.ts'),import('../server/staff-jarvis.ts')]);
const pg=await PGlite.create();let server;
try{
 await pg.exec('CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE masterboy_app;');
 await pg.exec(await readFile(new URL('../migrations/20261219000200_growth_analytics.sql',import.meta.url),'utf8'));
 for(const role of ['anon','authenticated']){
  await pg.exec('SET ROLE '+role);
  await assert.rejects(pg.query('SELECT * FROM masterboy_growth.daily_events'));
  await pg.exec('RESET ROLE');
 }
 await pg.exec('SET ROLE masterboy_app');
 const pool={query:(sql,args)=>pg.query(sql,args)};
 storage.pool=pool;
 const app=express();app.use(express.json());app.use(durableApiResponses({assertWriter:async()=>{},persist:async()=>assert.fail('Telemetry must not persist runtime snapshot'),isDraining:()=>false,onPersistenceFailure:()=>{}}));app.use('/api/v1',apiRouter);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port+'/api/v1';
 const now=new Date().toISOString();
 for(const [id,role] of [['admin','ADMIN'],['super','SUPER_ADMIN'],['craft','CRAFTSMAN'],['restaurant','RESTAURANT_OWNER'],['accounting','ACCOUNTANT']]){
  db.users.set(id,{id,phone:'fixture',password:'unused',roles:[role],status:'ACTIVE',createdAt:now});
  db.sessions.set(id,{userId:id,createdAt:Date.now()});
 }
 const id=randomUUID(),second=randomUUID(),city=db.cities.find(c=>c.isActive).id,profession=db.professions[0].id;
 const evt=async(payload,extra={})=>fetch(base+'/public/growth-event',{method:'POST',headers:{'Content-Type':'application/json','Sec-Fetch-Site':'same-origin','X-Master-Boy-Browser':'session-v1','User-Agent':'Mozilla/5.0 Chrome/130.0',...extra},body:JSON.stringify(payload)});
 const read=role=>fetch(base+'/admin/growth-analytics?days=7',{headers:role?{Authorization:'Bearer '+role}:{}});
 assert.equal((await read()).status,401);assert.equal((await read('craft')).status,403);assert.equal((await read('restaurant')).status,403);
 for(const e of ['visit','visit','craft_search','craft_search','craft_empty','craft_call']){
  assert.equal((await evt({id,event:e,...(e==='visit'?{}:{city,profession})})).status,204);
 }
 assert.equal((await evt({id:second,event:'visit'})).status,204);
 assert.equal((await evt({id,event:'craft_standard_step',detail:'1'})).status,204);
 assert.equal((await evt({id,event:'source',detail:'google'})).status,204);
 for(const role of ['admin','super']){
  const r=await read(role);assert.equal(r.status,200);const data=await r.json();
  assert.equal(data.counts.find(x=>x.event==='visit').n,2);
  assert.equal(data.counts.find(x=>x.event==='craft_search').n,1);
  assert.equal(data.counts.find(x=>x.event==='craft_empty').n,1);
  assert.equal(data.breakdown.find(x=>x.event==='craft_call').city,city);
  assert.ok(!JSON.stringify(data).includes(id));
 }
 assert.equal((await evt({id:randomUUID(),event:'visit'},{Authorization:'Bearer admin'})).status,204);
 assert.equal((await evt({id:randomUUID(),event:'visit'},{Authorization:'Bearer accounting'})).status,204);
 assert.equal((await evt({id:randomUUID(),event:'visit'},{'User-Agent':'crawler bot'})).status,204);
 assert.equal((await evt({id:randomUUID(),event:'visit'},{DNT:'1'})).status,204);
 assert.equal((await evt({id,event:'visit'},{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await evt({id,event:'visit',password:'not-collected'})).status,400);
 assert.equal((await evt({id,event:'craft_search',city:'not-a-city'})).status,400);
 assert.equal((await evt({id,event:'source',detail:'https://private.example/path'})).status,400);
 assert.equal((await evt({id,event:'craft_standard_step',detail:'99'})).status,400);
 // Verify positive LIVE order counts, sandbox/free and refunds excluded, and restaurant data aggregation.
 await pg.exec(`RESET ROLE;
 CREATE TABLE public.top15_offer_uses(id text,membership_id text,status text,snapshot jsonb,starts_at timestamptz);
 CREATE TABLE public.audit_logs(id text,target_id text,action text,created_at timestamptz);
 GRANT SELECT ON public.top15_offer_uses,public.audit_logs TO masterboy_app;
 INSERT INTO public.top15_offer_uses SELECT 'offer-'||i,'m-'||i,'ACTIVATED','{"amountMinor":0}',now() FROM generate_series(1,18) i;
 INSERT INTO public.top15_offer_uses VALUES ('extra','paid','ACTIVATED','{"amountMinor":500}',now()),('hold',null,'HELD','{"amountMinor":0}',now()),('old','old','ACTIVATED','{"amountMinor":0}',now()-interval '31 days');
 INSERT INTO public.audit_logs VALUES ('base','base','TOP15_FREE_BASE_ACTIVATED',now()),('duplicate','m-1','TOP15_FREE_BASE_ACTIVATED',now());
 CREATE TABLE public.users(id text,status text,roles text[]);
 CREATE TABLE public.cities(id text,is_active boolean);
 CREATE TABLE public.restaurants(id text,city_id text,owner_user_id text,status text,created_at timestamptz);
 CREATE SCHEMA masterboy_restaurant_top15;
 CREATE TABLE masterboy_restaurant_top15.orders(restaurant_id text,state text,ends_at timestamptz,created_at timestamptz,environment text,amount_minor int,gross_minor int,refunded_minor int,bank_id text);
 CREATE TABLE masterboy_restaurant_top15.registration_orders(state text,created_at timestamptz,environment text,amount_minor int,settled_minor int,refunded_minor int,bank_id text);
 CREATE SCHEMA masterboy_card_color;
 CREATE TABLE masterboy_card_color.orders(kind text,state text,created_at timestamptz,environment text,amount_minor int,gross_minor int,refunded_minor int,bank_id text);
 CREATE SCHEMA masterboy_events;
 CREATE TABLE masterboy_events.businesses(id text,owner_user_id text);
 CREATE TABLE masterboy_events.listings(id text,business_id text,kind text,status text,city_ids text[],created_at timestamptz,owner_hidden boolean NOT NULL DEFAULT false,publication_consented_at timestamptz DEFAULT now(),rental_details jsonb DEFAULT '{"region":"imereti","settlement":"Kutaisi","latitude":42.26,"longitude":42.72,"nightlyMinor":12500,"openFrom":"2030-01-01","openUntil":"2030-12-31","blockedDates":[]}'::jsonb);
 CREATE TABLE masterboy_events.orders(id text,kind text,product text,state text,created_at timestamptz,environment text,amount_minor int,settled_minor int,refunded_minor int,bank_id text);
 CREATE TABLE masterboy_events.entitlements(listing_id text,order_id text,kind text,city_id text,product text,expires_at timestamptz);
 GRANT USAGE ON SCHEMA masterboy_restaurant_top15,masterboy_card_color,masterboy_events TO masterboy_app;
 GRANT SELECT ON public.restaurants,public.cities,public.users,ALL TABLES IN SCHEMA masterboy_restaurant_top15,masterboy_card_color,masterboy_events TO masterboy_app;
 `.replace('GRANT SELECT ON public.restaurants,public.cities,public.users,ALL TABLES IN SCHEMA','GRANT SELECT ON public.restaurants,public.cities,public.users TO masterboy_app; GRANT SELECT ON ALL TABLES IN SCHEMA'));
 await pg.exec(`INSERT INTO public.users VALUES('restaurant','ACTIVE',ARRAY['RESTAURANT_OWNER']),('event','ACTIVE',ARRAY['EVENT_OWNER']);
 INSERT INTO public.cities VALUES('fixture-city',true);
 INSERT INTO public.restaurants VALUES('r1','fixture-city','restaurant','ACTIVE',now()),('r2','fixture-city','restaurant','BLOCKED',now());
 INSERT INTO masterboy_restaurant_top15.orders VALUES('r1','ACTIVE',now()+interval '1 day',now(),'live',3000,3000,0,'bank1'),('r1','ACTIVE',now()+interval '1 day',now(),'sandbox',3000,3000,0,'test'),('r1','REFUNDED',now()+interval '1 day',now(),'live',3000,3000,3000,'bank2'),('r1','PENDING',NULL,now(),'live',3000,0,0,NULL);
 INSERT INTO masterboy_restaurant_top15.registration_orders VALUES('ACTIVE',now(),'live',1000,1000,0,'private-bank'),('ACTIVE',now(),'sandbox',1000,1000,0,'sandbox'),('REVIEW',now(),'live',1000,1000,0,'review'),('REFUNDED',now(),'live',1000,1000,1000,'refunded');
 INSERT INTO masterboy_card_color.orders VALUES('craftsman','PAID',now(),'live',500,500,0,'color1'),('restaurant','PENDING',now(),'live',500,0,0,NULL);
 INSERT INTO masterboy_events.businesses VALUES('bh',NULL),('bo','event');
 INSERT INTO masterboy_events.listings(id,business_id,kind,status,city_ids,created_at) VALUES('hall','bh','hall','APPROVED',ARRAY['fixture-city'],now()),('org','bo','organizer','APPROVED',ARRAY['fixture-city'],now()),('blocked','bo','organizer','BLOCKED',ARRAY['fixture-city'],now());
 INSERT INTO masterboy_events.orders VALUES('reg','organizer','registration','ACTIVE',now(),NULL,0,0,0,NULL),
 ('halltop','hall','top15','ACTIVE',now(),'live',3000,3000,0,'bank3'),('orgtop','organizer','top15','ACTIVE',now(),NULL,0,0,0,NULL),
 ('orgcolor','organizer','color','PENDING',now(),'live',500,0,0,NULL),('orgcolor2','organizer','color','ACTIVE',now(),'sandbox',500,500,0,'test2'),
 ('hallcolor','hall','color','ACTIVE',now(),'live',500,100,0,'bad-receipt');
 INSERT INTO masterboy_events.entitlements VALUES('org','reg','organizer','','registration',now()+interval '10 days'),('org','orgtop','organizer','fixture-city','top15',now()+interval '1 day'),('hall','halltop','hall','fixture-city','top15',now()+interval '1 day');
 SET ROLE masterboy_app;`);
 const makeOrder=(id,kind,environment,status,extra={})=>db.paymentIntents.set(id,{id,amountMinor:1000,status,createdAt:now,providerCheckout:{kind,environment,...extra}});
 makeOrder('normal','REGISTRATION','live','SUCCEEDED');
 makeOrder('guided','REGISTRATION','live','SUCCEEDED',{guidedRegistrationId:'private-hash'});
 makeOrder('test','REGISTRATION','sandbox','SUCCEEDED');
 makeOrder('refunded','TOP15','live','SUCCEEDED',{verifiedRefundMinor:1000});
 process.env.RESTAURANTS_ENABLED='true';process.env.EVENTS_DIRECTORY_ENABLED='true';
 const actual=await (await read('super')).json();
 assert.equal(actual.restaurant.active,1);assert.equal(actual.restaurant.top15,1);assert.equal(actual.restaurant.orders.created,3);assert.equal(actual.restaurant.orders.confirmed,1);
 assert.equal(actual.restaurant.orders.pending,1);assert.equal(actual.restaurant.orders.refunded,1);
 assert.deepEqual(actual.events,[{kind:'hall',active:1,new:1,top15:1},{kind:'organizer',active:1,new:1,top15:1}]);
 const stats=kind=>actual.extraOrders.find(o=>o.kind===kind);
 assert.equal(stats('RESTAURANT_REGISTRATION').created,3);
 assert.equal(stats('RESTAURANT_REGISTRATION').confirmed,1);
 assert.equal(stats('RESTAURANT_REGISTRATION').review,1);
 assert.equal(stats('RESTAURANT_REGISTRATION').refunded,1);
 assert.equal(stats('CRAFT_COLOR').confirmed,1);
 assert.equal(stats('RESTAURANT_COLOR').pending,1);
 assert.equal(stats('HALL_TOP15').confirmed,1);
 assert.equal(stats('HALL_COLOR').review,1);
 assert.equal(stats('ORGANIZER_REGISTRATION').free,1);
 assert.equal(stats('ORGANIZER_TOP15').free,1);
 assert.equal(stats('ORGANIZER_COLOR').created,1);
 assert.equal(stats('ORGANIZER_COLOR').pending,1);
 assert.deepEqual(actual.unavailable,[]);
 assert.equal(actual.craftOrders.find(o=>o.kind==='TOP15').free,19);
 const scoped=await g.readGrowthSnapshot(pool,db,7,'en',true,true,{eventKinds:['hall'],newFinancial:false});
 assert.deepEqual(scoped.events.map(x=>x.kind),['hall']);
 assert.equal(scoped.extraOrders.length,0,'ordinary admin has no newly introduced financial data');
 assert.ok(!JSON.stringify(actual).includes('private-bank'));
 for(const o of [...actual.craftOrders,actual.restaurant.orders,...actual.extraOrders])assert.equal(o.created,o.confirmed+o.failed+o.pending+o.review+o.refunded+o.other);
 await pg.exec('RESET ROLE; REVOKE SELECT ON masterboy_card_color.orders FROM masterboy_app; SET ROLE masterboy_app');
 const partial=await (await read('super')).json();assert.ok(partial.unavailable.includes('color_orders'));assert.equal(partial.restaurant.active,1);assert.equal(partial.events.length,2);
 await pg.exec('RESET ROLE; GRANT SELECT ON masterboy_card_color.orders TO masterboy_app; SET ROLE masterboy_app');
 assert.equal(actual.craftOrders.find(r=>r.kind==='REGISTRATION').confirmed,1);
 assert.equal(actual.craftOrders.find(r=>r.kind==='GUIDED_REGISTRATION').confirmed,1);
 assert.equal(actual.craftOrders.find(r=>r.kind==='TOP15').confirmed,0);
 assert.ok(!JSON.stringify(actual).includes('private-hash'));
 delete process.env.RESTAURANTS_ENABLED;delete process.env.EVENTS_DIRECTORY_ENABLED;
 const summary=await g.readGrowthAnalytics(pool,1);
 assert.equal(summary.counts.find(x=>x.event==='visit').n,2);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE browser_id=$1",[id])).rows[0].n,0);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events")).rows[0].n,7);
 // Private model receives complete metrics independent of question phrasing.
 const superModule=await import('../server/super-jarvis.ts');
 const question='ჯარვის რომელიმე ხელოსანთან კლიენტმა დარეკა ნომერზე?';
 const dailyMetrics=await superModule.readSuperDailyMetrics(pool);
 assert.equal(dailyMetrics.periods.today.counts.craft_call,1);
 assert.equal(dailyMetrics.periods.today.counts.restaurant_call,0);
 assert.equal(dailyMetrics.periods.today.counts.visit,2);
 assert.equal(dailyMetrics.periods.today.details.source.google,1);
 assert.equal(dailyMetrics.periods.today.details.craft_standard_step['1'],1);
 assert.equal(dailyMetrics.periods.today.details.craft_standard_step['3'],0);
 assert.equal(dailyMetrics.periods.last7.counts.craft_call,1);
 assert.ok(dailyMetrics.dimensionsDaily.rows.some(r=>r[1]==='craft_call'&&r[2]===city&&r[3]===profession&&r[4]===1));
 assert.ok(dailyMetrics.sourceActionsDaily.rows.some(r=>r[1]==='google'&&r[2]==='craft_call'&&r[3]===1));
 assert.ok(!JSON.stringify(dailyMetrics).includes(id)&&!JSON.stringify(dailyMetrics).includes('browser_id'));
 // Exact authenticated private route, with a simulated provider. Model
 // receives the same complete data and interprets any phrasing; no hardcoded Q&A.
 const originalLoad=storage.loadSuperAdminAgentSettings,originalPatch=storage.patchSuperAdminAgentSettings,originalAliases=storage.agentAdministratorAliases,originalHealth=storage.checkDatabaseHealth;
 const originalFetch=globalThis.fetch,originalAI={...db.providerConfig.ai},originalKey=db.openAiApiKey;
 let fixtureSettings={enabled:true,rules:'',messages:[]},modelCalls=[];
 storage.loadSuperAdminAgentSettings=async()=>fixtureSettings;
 storage.patchSuperAdminAgentSettings=async patch=>(fixtureSettings={...fixtureSettings,...patch});
 storage.agentAdministratorAliases=async()=>[];storage.checkDatabaseHealth=async()=>true;
 db.openAiApiKey='sk-super-fixture-not-real-123456789';db.providerConfig.ai={...originalAI,configured:true,selectedProvider:'openai',openaiModel:'fixture'};
 globalThis.fetch=async (url,options)=>{
   if(String(url)!=='https://api.openai.com/v1/responses')return originalFetch(url,options);
   const request=JSON.parse(options.body),payload=JSON.parse(request.input);
   modelCalls.push({payload,instructions:request.instructions});
   const n=payload.superDailyMetrics.periods.today.counts.craft_call;
   return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({type:'message',message:'Model fixture: '+n+' button taps; actual calls unverified.'})}]}]});
 };
 const privateApp=express();privateApp.use(express.json());privateApp.use('/api/v1',apiRouter);
 const privateServer=privateApp.listen(0,'127.0.0.1');await new Promise(r=>privateServer.once('listening',r));
 const privateBase='http://127.0.0.1:'+privateServer.address().port+'/api/v1';
 const askCall=(role,message)=>originalFetch(privateBase+'/admin/agent/chat',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+role,'Accept-Language':'ka'},body:JSON.stringify({message})});
 try{
   assert.equal((await askCall('admin',question)).status,403);
   const phrasings=[question,'ვინმემ ნომერი აირჩია და დაუკავშირდა სპეციალისტს?', 'მაინტერესებს რეალურად ვინმესთან კონტაქტის მცდელობა იყო თუ არა', 'მაჩვენე ხელოსნის ტელეფონის ღილაკის დაჭერის სტატისტიკა', 'Did anyone attempt to reach a tradesperson today?', 'Кто-нибудь нажал на номер мастера?', 'რას ფიქრობ ჩვენს შედეგებზე?'];
   for(const phrase of phrasings){
    const resp=await askCall('super',phrase);assert.equal(resp.status,200);
    assert.match((await resp.json()).messages.at(-1).content,/1 button taps/);
    const input=modelCalls.at(-1);
    assert.equal(input.payload.currentQuestion,phrase);
    assert.equal(input.payload.superDailyMetrics.periods.today.counts.craft_call,1);
    assert.equal(input.payload.superDailyMetrics.periods.today.counts.restaurant_call,0);
    assert.equal(input.payload.growthAnalytics.days,30);
    assert.ok(input.instructions.includes('Interpret the meaning of the current question yourself'));
    assert.ok(!JSON.stringify(input.payload).includes('browser_id'));
   }
   assert.equal(modelCalls.length,phrasings.length);
   for(let i=phrasings.length;i<7;i++)assert.equal((await askCall('super',question)).status,200);
   assert.equal(fixtureSettings.messages.length,14);
   assert.equal(fixtureSettings.messages[0].content,question);
   assert.equal(modelCalls.at(-1).payload.recentConversation.length,10);
 }finally{
   globalThis.fetch=originalFetch;db.providerConfig.ai=originalAI;db.openAiApiKey=originalKey;
   storage.loadSuperAdminAgentSettings=originalLoad;storage.patchSuperAdminAgentSettings=originalPatch;storage.agentAdministratorAliases=originalAliases;storage.checkDatabaseHealth=originalHealth;
   await new Promise(r=>privateServer.close(r));
 }

 // Fresh role-scoped Jarvis analytics, never raw browser IDs.
 assert.equal(await j.growthForStaff('CRAFTSMAN','statistics','en'),undefined);
 assert.equal(await j.growthForStaff('RESTAURANT_OWNER','statistics','en'),undefined);
 assert.equal(await j.growthForStaff('ADMIN','tell me about Master Boy','en'),undefined);
 assert.equal(j.growthPeriod('დღეს სტატისტიკა'),1);
 assert.equal(j.growthPeriod('ბოლო 30 დღის სტატისტიკა'),30);
 for(const role of ['ADMIN','SUPER_ADMIN']){
  const snapshot=await j.growthForStaff(role,'დღეს რამდენი ვიზიტორი იყო?', 'ka');
  assert.equal(snapshot.available,true);assert.equal(snapshot.counts.find(x=>x.event==='visit').n,2);
  assert.ok(!JSON.stringify(snapshot).includes(id));
  let received,published;
  const service=staff.createStaffJarvis({
   read:async()=>({question:'ჯარვის დღეს რამდენი ვიზიტორი იყო საიტზე?',messages:[]}),
   publish:async(_i,body)=>{published=body;},growth:j.growthForStaff,allowed:()=>true,enabled:async()=>true,rules:async()=>'',
   generate:async input=>{received=JSON.parse(input);return JSON.stringify({type:'message',message:'Two measured browser-days'});}
  });
  await service.run({actorRole:role,actorId:'fixture',cycle:'1',triggerId:role,requestId:randomUUID()},'ka');
  assert.equal(received.growthAnalytics.counts.find(x=>x.event==='visit').n,2);
  assert.equal(published,'Two measured browser-days');
 }
 const {superFunnel}=await import('../server/super-jarvis.ts');
 const add=(browser,event,detail='')=>g.writeGrowthEvent(pool,g.parseGrowthEvent({id:browser,event,detail},()=>true,()=>true));
 await add(id,'craft_guided_step','1');
 await add(id,'craft_guided_step','9');
 await add(second,'source','facebook');
 await add(second,'craft_standard_step','1');
 await add(second,'craft_standard_step','3');
 await add(second,'craft_registration_checkout');
 const f=await superFunnel(pool);
 assert.equal(f.today.visits,2);assert.equal(f.today.facebook_visits,1);
 assert.equal(f.today.registration_starts,2);assert.equal(f.today.facebook_starts,1);
 assert.equal(f.today.final_without_submit,1);assert.equal(f.today.final_without_success,2);
 assert.equal(f.today.checkout_without_success,1);
 await add(second,'craft_registration_success');
 const refreshed=await superFunnel(pool);
 assert.equal(refreshed.today.checkout_without_success,0);
 assert.equal(refreshed.today.final_without_success,1);
 assert.ok(!JSON.stringify(refreshed).includes('browser_id'));
 // New category telemetry accepts category-only dimensions and counts both
 // event registrations independently without counting the browser twice.
 for(const event of ['apartment_search','apartment_empty','apartment_call','holiday_home_search','holiday_home_empty','holiday_home_call']){
  assert.equal((await evt({id,event,city})).status,204);
 }
 for(const event of ['apartment_registration_step','holiday_home_registration_step']){
  await add(id,event,'1');await add(id,event,'3');
 }
 for(const event of ['apartment_registration_submit','apartment_registration_success','apartment_registration_purchase','apartment_top15_submit','apartment_color_submit','holiday_home_registration_submit','holiday_home_registration_success','holiday_home_registration_purchase','holiday_home_top15_submit','holiday_home_color_submit','craft_color_submit','restaurant_color_submit','restaurant_registration_checkout']){
  await add(id,event);
 }
 assert.equal((await evt({id,event:'apartment_search',city,profession})).status,400);
 const measured=await g.readGrowthAnalytics(pool,1);
 for(const event of ['apartment_search','holiday_home_search','apartment_call','holiday_home_call']){
  assert.equal(measured.counts.find(x=>x.event===event).n,1);
  assert.equal(measured.breakdown.find(x=>x.event===event).city,city);
  assert.ok(measured.trend.some(x=>x.event===event));
 }
 const both=await superFunnel(pool);assert.equal(both.today.registration_starts,2);assert.equal(both.today.apartment_starts,1);assert.equal(both.today.holiday_home_starts,1);

 assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),true);
 for(let i=1;i<40;i++)assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),true);
 assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),false);
 // Simulate the exact 30-day cycle boundary using the isolated database.
 // The previous cycle is hidden immediately even before cleanup, while current
 // events and real accounts/payments stay intact.
 await pg.exec("RESET ROLE; UPDATE masterboy_growth.started SET started_at=((now() AT TIME ZONE 'Asia/Tbilisi')::date-29)::timestamp AT TIME ZONE 'Asia/Tbilisi'; SET ROLE masterboy_app");
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event) VALUES((now() AT TIME ZONE 'Asia/Tbilisi')::date-29,$1,'visit')",['a'.repeat(64)]);
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event) VALUES((now() AT TIME ZONE 'Asia/Tbilisi')::date-30,$1,'visit')",['b'.repeat(64)]);
 const beforeReset=await g.readGrowthAnalytics(pool,30);
 assert.equal(beforeReset.counts.find(x=>x.event==='visit').n,3,'day 29 remains in the current cycle');
 await g.pruneGrowthEvents(pool);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE browser_id=$1",['a'.repeat(64)])).rows[0].n,1);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE browser_id=$1",['b'.repeat(64)])).rows[0].n,0);
 await pg.exec("RESET ROLE; UPDATE masterboy_growth.started SET started_at=((now() AT TIME ZONE 'Asia/Tbilisi')::date-30)::timestamp AT TIME ZONE 'Asia/Tbilisi'; SET ROLE masterboy_app");
 const afterReset=await g.readGrowthAnalytics(pool,30);
 assert.equal(afterReset.counts.find(x=>x.event==='visit').n,2,'cycle reset filters out day 0 of previous cycle before deletion');
 assert.equal((await superFunnel(pool)).daily.length,1,'Jarvis starts a fresh cycle');
 const oldCount=await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE day < (now() AT TIME ZONE 'Asia/Tbilisi')::date");
 assert.ok(oldCount.rows[0].n>0);
 let nextTick,delay,cleanupCount=0;
 const retention=g.startGrowthRetention(async()=>{cleanupCount++;return g.pruneGrowthEvents(pool);},{schedule:(cb,ms)=>{nextTick=cb;delay=ms;return 1;},cancel:()=>{nextTick=undefined;}});
 await retention.done();
 assert.equal(cleanupCount,1,'startup cleanup runs even without visits');
 assert.ok(delay>0&&delay<=3600000);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE day < (now() AT TIME ZONE 'Asia/Tbilisi')::date")).rows[0].n,0);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE event='visit'")).rows[0].n,2);
 assert.equal(db.paymentIntents.size,4);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_restaurant_top15.orders")).rows[0].n,4);
 assert.equal((await pg.query("SELECT count(*)::int n FROM public.restaurants")).rows[0].n,2);
 nextTick();await retention.done();assert.equal(cleanupCount,2,'periodic cleanup is idempotent');
 retention.stop();assert.equal(nextTick,undefined);
 // Multiple missed cycles (e.g. the server was offline) are cleaned in one run;
 // no traffic or manual administrator action is required.
 await pg.exec("RESET ROLE; UPDATE masterboy_growth.started SET started_at=((now() AT TIME ZONE 'Asia/Tbilisi')::date-60)::timestamp AT TIME ZONE 'Asia/Tbilisi'; SET ROLE masterboy_app");
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event) VALUES((now() AT TIME ZONE 'Asia/Tbilisi')::date-59,$1,'visit'),((now() AT TIME ZONE 'Asia/Tbilisi')::date-1,$2,'visit')",['c'.repeat(64),'d'.repeat(64)]);
 await g.pruneGrowthEvents(pool);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE day < (now() AT TIME ZONE 'Asia/Tbilisi')::date")).rows[0].n,0);
 assert.equal((await g.readGrowthAnalytics(pool,30)).counts.find(x=>x.event==='visit').n,2);
 const secondsToReset=g.startGrowthRetention(async()=>({serverNow:new Date(0),resetAt:new Date(1000)}),{schedule:(cb,ms)=>{delay=ms;return 1;},cancel:()=>{}});
 await secondsToReset.done();assert.equal(delay,1000);secondsToReset.stop();
 // Verify a superadmin can see every observed combination, whereas the
 // ordinary dashboard remains bounded to the original 100 rows.
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id,profession_id) SELECT (now() AT TIME ZONE 'Asia/Tbilisi')::date,$1,'craft_search','fixture-city-'||i,'fixture-profession' FROM generate_series(1,105) i",['f'.repeat(64)]);
 const limited=await g.readGrowthAnalytics(pool,1);
 assert.equal(limited.breakdown.length,100);
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id) SELECT (now() AT TIME ZONE 'Asia/Tbilisi')::date,$1,'holiday_home_search','new-city-'||i FROM generate_series(1,9) i",['f'.repeat(64)]);
 await pg.query("INSERT INTO masterboy_growth.daily_events(day,browser_id,event,city_id) SELECT (now() AT TIME ZONE 'Asia/Tbilisi')::date,$1,'holiday_home_empty','new-city-'||i FROM generate_series(1,4) i",['f'.repeat(64)]);
 const combos=(await g.readGrowthAnalytics(pool,1)).searchCombinations.find(r=>r.event==='holiday_home_search');
 const prior=limited.searchCombinations.find(r=>r.event==='holiday_home_search');
 assert.equal(combos.searches-(prior?.searches||0),9);
 assert.equal(combos.empty-(prior?.empty||0),4);
 assert.ok(limited.searchCombinations.find(r=>r.event==='craft_search').searches>=105);
 assert.ok(limited.counts.find(r=>r.event==='craft_search').n<105);
 assert.ok((await g.readGrowthAnalytics(pool,1,true)).breakdown.length>100);
 const comprehensive=await j.growthForStaff('SUPER_ADMIN','რას ფიქრობ?', 'ka',undefined,14);
 assert.equal(comprehensive.days,14);assert.ok(comprehensive.breakdown.length>100);
 assert.equal(await j.growthForStaff('ADMIN','რას ფიქრობ?', 'ka'),undefined);


 console.log('PASS: private schema/RLS, anonymous event deduplication, allowed dimensions, both staff roles, unauthorized/known bots/staff/privacy exclusions, no credentials, independent rate budget, no runtime persistence; 30-day boundary/retention, no-traffic cleanup, missed cycles and unrelated payment preservation');
}finally{if(server)await new Promise(r=>server.close(r));await pg.close();}
