// Audits 1 and 2: isolated persistence and real HTTP routes. No production calls.
import assert from 'node:assert/strict';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const [{apiRouter},{db},{storage},{createOperationSwitchStore,classifyNewOperation},{reconcileBogPayment}]=await Promise.all(
 ['routes','db','storage','operation-switches','bog-checkout-flow'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();
const app=express();
app.use(express.json());
app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');
await new Promise(resolve=>server.once('listening',resolve));
const base='http://127.0.0.1:'+server.address().port+'/api/v1';
const fetchNative=globalThis.fetch;
let outbound=0;
globalThis.fetch=async(url,opts)=>{
 if(String(url).startsWith(base))return fetchNative(url,opts);
 outbound++;throw Error('Sandbox: external bank, SMS and any other provider are blocked');
};
storage.pool=pg;
try {
 await pg.exec(`CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);
 INSERT INTO public.server_secrets VALUES ('provider_config','{"unrelated":{"keep":true}}'::jsonb,now());`);
 const independent=createOperationSwitchStore(()=>pg);
 const registrationDefaults={paused:false,revision:null};
 assert.deepEqual(await independent.read(),{registration:registrationDefaults,purchase:registrationDefaults});
 const [r,p]=await Promise.all([
   storage.operationSwitches.write('registration',true,null,'super'),
   independent.write('purchase',true,null,'super'),
 ]);
 assert.ok(r?.revision);assert.ok(p?.revision);assert.notEqual(p.revision,r.revision);
 assert.deepEqual(await createOperationSwitchStore(()=>pg).read(),{registration:r,purchase:p});
 assert.equal(await storage.operationSwitches.write('purchase',false,null,'super'),null);
 const competing=await Promise.all([1,2].map(()=>independent.write('purchase',false,p.revision,'super')));
 assert.equal(competing.filter(Boolean).length,1);
 assert.deepEqual((await pg.query("SELECT secret_value->'unrelated' AS kept FROM public.server_secrets")).rows[0].kept,{keep:true});
 assert.deepEqual((await independent.read()).registration,r);
 console.log('AUDIT 1 PASS: defaults, persistence on a new instance, isolated concurrent writes, stale update rejection, unrelated JSON preservation');

 const stamp=new Date().toISOString();
 for(const [id,roles] of [['super',['SUPER_ADMIN']],['regular',['ADMIN']],['owner',['CRAFTSMAN']]]){
  db.users.set(id,{id,phone:'+99555501000'+(id==='super'?1:id==='regular'?2:3),roles,status:'ACTIVE',createdAt:stamp});
  db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
 }
 async function call(path,{method='POST',role='super',body={}}={}){
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',
   ...(role?{Authorization:'Bearer '+role+'-session'}:{})},...(['GET','HEAD'].includes(method)?{}:{body:JSON.stringify(body)})});
  const result=await response.json().catch(()=>null);return {status:response.status,code:result?.code,data:result,cache:response.headers.get('cache-control')};
 }
 const route='/admin/operation-switches';
 for(const role of ['', 'regular','owner']){
  assert.equal((await call(route,{method:'GET',role})).status,role?403:401);
  assert.equal((await call(route+'/registration',{method:'PUT',role,body:{paused:false,expectedRevision:r.revision}})).status,role?403:401);
 }
 const publicStatus='/public/registration-status';
 const pausedPublic=await call(publicStatus,{method:'GET',role:''});
 assert.equal(pausedPublic.status,200);assert.equal(pausedPublic.cache,'no-store');
 assert.deepEqual(pausedPublic.data,{paused:true});
 const state=(await call(route,{method:'GET'})).data;
 assert.deepEqual(state.registration,r);
 assert.equal(Object.hasOwn(state.registration,'changedBy'),false);
 assert.equal((await call(route+'/typo',{method:'PUT',body:{paused:true,expectedRevision:null}})).status,400);
 assert.equal((await call(route+'/registration',{method:'PUT',body:{paused:'true',expectedRevision:r.revision}})).status,400);
 assert.equal((await call(route+'/registration',{method:'PUT',body:{paused:false,expectedRevision:null}})).status,409);

 const registrations=['/auth/register','/auth/craftsman/register','/AUTH/CRAFTSMAN/REGISTER/','/auth/craftsman/guided/prepare','/craftsmen/register',
 '/auth/registration-sms/send','/auth/registration-sms/verify','/auth/restaurant/register','/auth/event-owner/register','/events/me/listings',
 '/admin/admins','/admin/advertisements','/events/admin/listings'];
 const purchases=['/top15/reserve','/top15/pay','/top15/purchase','/craftsmen/me/professions/pay','/craftsmen/me/listing/pay','/craftsmen/me/listing/renew',
 '/restaurants/me/top15','/partner/pay','/card-colors/craftsman/fixture/purchase','/card-colors/restaurant/fixture/purchase','/events/owner/commerce/listing/orders'];
 for(const path of registrations){
   const result=await call(path);
   assert.equal(result.code,'GLOBAL_REGISTRATION_PAUSED',path);assert.equal(result.cache,'no-store');
 }
 assert.notEqual((await call('/top15/pay')).code,'GLOBAL_REGISTRATION_PAUSED');
 const paused=await call(route+'/purchase',{method:'PUT',body:{paused:true,expectedRevision:state.purchase.revision}});
 assert.equal(paused.status,200);
 for(const path of purchases){
   const result=await call(path);
   assert.equal(result.status,503,path);assert.equal(result.code,'GLOBAL_PURCHASE_PAUSED',path);
 }
 assert.equal((await call('/events/owner/commerce/listing/orders',{body:{product:'registration',expectedAmountMinor:0}})).code,'GLOBAL_REGISTRATION_PAUSED');
 const resumed=await call(route+'/registration',{method:'PUT',body:{paused:false,expectedRevision:r.revision}});
 assert.equal(resumed.status,200);
 assert.notEqual((await call('/auth/restaurant/register')).code,'GLOBAL_REGISTRATION_PAUSED');
 assert.deepEqual((await call(publicStatus,{method:'GET',role:''})).data,{paused:false});
 assert.notEqual((await call('/events/owner/commerce/listing/orders',{body:{product:'registration',expectedAmountMinor:0}})).code,'GLOBAL_PURCHASE_PAUSED');
 assert.equal((await call('/events/owner/commerce/listing/orders',{body:{product:'registration',expectedAmountMinor:10}})).code,'GLOBAL_PURCHASE_PAUSED');
 // This is an existing, unlinked pending order, not an amount that has been charged.
 const id='fixture-unlinked';db.paymentIntents.set(id,{id,providerId:'prov-bog',amountMinor:100,currency:'GEL',status:'PENDING',createdAt:stamp,providerCheckout:{kind:'TOP15',environment:'sandbox'}});
 await assert.rejects(()=>reconcileBogPayment(id),e=>e.code==='GLOBAL_PURCHASE_PAUSED');
 assert.equal(db.paymentIntents.get(id).status,'PENDING');

 for(const [method,path] of [['POST','/payments/bog/callback/live'],['POST','/payments/bog/payment/status'],
 ['POST','/restaurants/me/top15/order/reconcile'],['POST','/events/owner/commerce/listing/orders/order/reconcile'],
 ['POST','/card-color-orders/id/status'],['POST','/auth/password/recovery/send'],['POST','/auth/login'],
 ['POST','/financial/cases'],['PATCH','/admin/financial/cases/case'],['PATCH','/events/me/listings/id'],
 ['PUT','/craftsmen/me'],['PUT','/restaurants/me/top15/bank-account'],['GET','/auth/restaurant/registration-payment/id']]){
  assert.deepEqual(classifyNewOperation(method,path),[],path);
 }
 assert.equal(outbound,0);
 // Simulate unavailable storage, then restore; a read failure must not admit a new purchase.
 storage.pool={query:async()=>{throw Error('Isolated unavailable DB');}};
 assert.equal((await call('/partner/pay')).code,'OPERATION_STATUS_UNAVAILABLE');
 assert.equal((await call(publicStatus,{method:'GET',role:''})).status,503);
 storage.pool=pg;
 assert.equal((await call(route+'/purchase',{method:'PUT',body:{paused:false,expectedRevision:paused.data.revision}})).status,200);
 assert.notEqual((await call('/top15/pay')).code,'GLOBAL_PURCHASE_PAUSED');
 console.log('AUDIT 2 PASS: role restriction, real HTTP route coverage, independent gates, resume, normalized paths, recovery exemptions, fail-closed, no external requests');
 // Run the actual production write path against a disposable database that fences writes.
 await pg.exec(`CREATE ROLE masterboy_app;
 CREATE SCHEMA masterboy_deploy;
 CREATE TABLE masterboy_deploy.writer_control(singleton boolean PRIMARY KEY,writer_token text,enforced boolean,generation integer,claimed_at timestamptz);
 INSERT INTO masterboy_deploy.writer_control VALUES(true,NULL,true,0,NULL);
 GRANT USAGE ON SCHEMA masterboy_deploy TO masterboy_app;
 GRANT SELECT,UPDATE ON masterboy_deploy.writer_control TO masterboy_app;
 GRANT SELECT,INSERT,UPDATE ON public.server_secrets TO masterboy_app;
 CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $writer_fixture$
 BEGIN
  IF NULLIF(current_setting('masterboy.writer_token',true),'') IS DISTINCT FROM
   (SELECT writer_token FROM masterboy_deploy.writer_control WHERE singleton) THEN
    RAISE EXCEPTION 'writer token required';
  END IF;
  RETURN NEW;
 END;
 $writer_fixture$;
 CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON public.server_secrets
 FOR EACH ROW EXECUTE FUNCTION masterboy_deploy.require_current_writer();`);
 const sql={query:(...args)=>pg.query(...args)};
 storage.pool={...sql,connect:async()=>({...sql,release(){}})};
 process.env.NODE_ENV='production';
 try {
  await storage.claimDeploymentWriter();
  await assert.rejects(()=>pg.query("UPDATE public.server_secrets SET updated_at=now() WHERE secret_name='provider_config'"),/writer token required/);
  const before=(await call(route,{method:'GET'})).data;
  for(const kind of ['purchase','registration']){
   const saved=await call(route+'/'+kind,{method:'PUT',body:{paused:true,expectedRevision:before[kind].revision}});
   assert.equal(saved.status,200,kind);assert.equal(saved.data.paused,true);
   assert.deepEqual((await call(route,{method:'GET'})).data[kind],saved.data);
  }
  const stillPaused=(await call(route,{method:'GET'})).data;
  const resumedPurchase=await call(route+'/purchase',{method:'PUT',body:{paused:false,expectedRevision:stillPaused.purchase.revision}});
  assert.equal(resumedPurchase.status,200);assert.equal(resumedPurchase.data.paused,false);
  assert.equal((await call(route,{method:'GET'})).data.registration.paused,true);
  const resumedRegistration=await call(route+'/registration',{method:'PUT',body:{paused:false,expectedRevision:stillPaused.registration.revision}});
  assert.equal(resumedRegistration.status,200);assert.equal(resumedRegistration.data.paused,false);
  console.log('PASS: production deploy-writer fence rejects raw writes and admits independent protected switch writes');
 }finally{process.env.NODE_ENV='test';}
}finally{
 globalThis.fetch=fetchNative;
 await new Promise(resolve=>server.close(resolve));
 await pg.close();
}
