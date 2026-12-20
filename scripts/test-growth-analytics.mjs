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
 for(const [id,role] of [['admin','ADMIN'],['super','SUPER_ADMIN'],['craft','CRAFTSMAN'],['restaurant','RESTAURANT_OWNER']]){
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
 assert.equal((await evt({id:randomUUID(),event:'visit'},{'User-Agent':'crawler bot'})).status,204);
 assert.equal((await evt({id:randomUUID(),event:'visit'},{DNT:'1'})).status,204);
 assert.equal((await evt({id,event:'visit'},{'Sec-Fetch-Site':'cross-site'})).status,403);
 assert.equal((await evt({id,event:'visit',password:'not-collected'})).status,400);
 assert.equal((await evt({id,event:'craft_search',city:'not-a-city'})).status,400);
 assert.equal((await evt({id,event:'source',detail:'https://private.example/path'})).status,400);
 assert.equal((await evt({id,event:'craft_standard_step',detail:'99'})).status,400);
 // Verify positive LIVE order counts, sandbox/free and refunds excluded, and restaurant data aggregation.
 await pg.exec('RESET ROLE; CREATE TABLE public.restaurants(status text,created_at timestamptz); CREATE SCHEMA masterboy_restaurant_top15; CREATE TABLE masterboy_restaurant_top15.orders(state text,ends_at timestamptz,created_at timestamptz,environment text,amount_minor int,gross_minor int,refunded_minor int); GRANT USAGE ON SCHEMA masterboy_restaurant_top15 TO masterboy_app; GRANT SELECT ON public.restaurants,masterboy_restaurant_top15.orders TO masterboy_app;');
 await pg.exec("INSERT INTO public.restaurants VALUES('ACTIVE',now()),('BLOCKED',now()); INSERT INTO masterboy_restaurant_top15.orders VALUES('ACTIVE',now()+interval '1 day',now(),'live',3000,3000,0),('ACTIVE',now()+interval '1 day',now(),'sandbox',3000,3000,0),('REFUNDED',now()+interval '1 day',now(),'live',3000,3000,3000),('PENDING',NULL,now(),'live',3000,0,0); SET ROLE masterboy_app");
 const makeOrder=(id,kind,environment,status,extra={})=>db.paymentIntents.set(id,{id,amountMinor:1000,status,createdAt:now,providerCheckout:{kind,environment,...extra}});
 makeOrder('normal','REGISTRATION','live','SUCCEEDED');
 makeOrder('guided','REGISTRATION','live','SUCCEEDED',{guidedRegistrationId:'private-hash'});
 makeOrder('test','REGISTRATION','sandbox','SUCCEEDED');
 makeOrder('refunded','TOP15','live','SUCCEEDED',{verifiedRefundMinor:1000});
 process.env.RESTAURANTS_ENABLED='true';
 const actual=await (await read('admin')).json();
 assert.equal(actual.restaurant.active,1);assert.equal(actual.restaurant.orders.created,3);assert.equal(actual.restaurant.orders.confirmed,1);
 assert.equal(actual.craftOrders.find(r=>r.kind==='REGISTRATION').confirmed,1);
 assert.equal(actual.craftOrders.find(r=>r.kind==='GUIDED_REGISTRATION').confirmed,1);
 assert.equal(actual.craftOrders.find(r=>r.kind==='TOP15').confirmed,0);
 assert.ok(!JSON.stringify(actual).includes('private-hash'));
 delete process.env.RESTAURANTS_ENABLED;
 const summary=await g.readGrowthAnalytics(pool,1);
 assert.equal(summary.counts.find(x=>x.event==='visit').n,2);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events WHERE browser_id=$1",[id])).rows[0].n,0);
 assert.equal((await pg.query("SELECT count(*)::int n FROM masterboy_growth.daily_events")).rows[0].n,7);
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
 assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),true);
 for(let i=1;i<40;i++)assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),true);
 assert.equal(g.allowGrowthEvent('isolated-budget',Date.now()+120000),false);
 console.log('PASS: private schema/RLS, anonymous event deduplication, allowed dimensions, both staff roles, unauthorized/known bots/staff/privacy exclusions, no credentials, independent rate budget, no runtime persistence');
}finally{if(server)await new Promise(r=>server.close(r));await pg.close();}
