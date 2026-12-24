// Actual HTTP routes and isolated PostgreSQL-compatible store; no production traffic.
import assert from 'node:assert/strict';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const [{apiRouter},{db},{storage},{createExternalBannerStore}]=await Promise.all(['routes','db','storage','external-banner'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();storage.pool=pg;
const app=express();app.use(express.json());app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port+'/api/v1',publicPath='/public/external-banner',adminPath='/admin/external-banner';
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,options)=>{if(String(url).startsWith(origin))return nativeFetch(url,options);throw Error('Only loopback permitted')};
async function call(path,method='GET',role='',body){
 const response=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+role+'-session'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 return {status:response.status,data:await response.json(),cache:response.headers.get('cache-control')};
}
const write=(text,expectedRevision,role='super')=>call(adminPath,'PUT',role,{text,expectedRevision});
try{
 await pg.exec(`CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);
 INSERT INTO public.server_secrets VALUES('provider_config','{"unrelated":{"keep":true},"globalRegistrationGate":{"paused":false,"revision":"original"},"private":"fixture-private"}'::jsonb,now());`);
 for(const [i,[id,roles]] of [['super',['SUPER_ADMIN']],['admin',['ADMIN']],['craft',['CRAFTSMAN']],['accountant',['ACCOUNTANT']]].entries()){
  db.users.set(id,{id,phone:'+99555510000'+i,status:'ACTIVE',roles,createdAt:new Date().toISOString()});
  db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
 }
 assert.deepEqual((await call(publicPath)).data,{text:''});
 assert.deepEqual((await call(adminPath,'GET','super')).data,{text:'',revision:null});
 for(const role of ['','admin','craft','accountant']){
   assert.equal((await call(adminPath,'GET',role)).status,role?403:401);
   assert.equal((await write('unauthorized',null,role)).status,role?403:401);
 }
 for(const invalid of [null,12,{},'x'.repeat(241),'a\0b']){
  assert.equal((await write(invalid,null)).status,400);
 }
 assert.equal((await write('not a revision','fake')).status,400);
 const value='მოგესალმებით!\n<svg onload="evil()"> 😀';
 const a=await write(value,null);assert.equal(a.status,200);assert.equal(a.data.text,value);assert.ok(a.data.revision);
 const p=await call(publicPath);assert.equal(p.cache,'no-store');assert.deepEqual(p.data,{text:value});
 assert.deepEqual(await createExternalBannerStore(()=>pg).read(),a.data);
 // An existing row must not be overwritten by an out-of-date concurrent writer.
 const versions=await Promise.all([write('edited A',a.data.revision),write('edited B',a.data.revision)]);
 assert.deepEqual(versions.map(x=>x.status).sort(),[200,409]);
 const win=versions.find(x=>x.status===200);assert.deepEqual((await call(publicPath)).data,{text:win.data.text});
 assert.equal((await write('stale',a.data.revision)).status,409);
 const deleted=await write('',win.data.revision);assert.equal(deleted.status,200);assert.equal(deleted.data.text,'');
 assert.deepEqual((await call(publicPath)).data,{text:''});
 assert.deepEqual(await createExternalBannerStore(()=>pg).read(),deleted.data);
 const all=(await pg.query("SELECT secret_value FROM public.server_secrets WHERE secret_name='provider_config'")).rows[0].secret_value;
 assert.deepEqual(all.unrelated,{keep:true});assert.deepEqual(all.globalRegistrationGate,{paused:false,revision:'original'});assert.equal(all.private,'fixture-private');
 assert.equal(all.externalBannerText.text,'');
 db.users.get('super').status='BLOCKED';assert.notEqual((await write('blocked',deleted.data.revision)).status,200);db.users.get('super').status='ACTIVE';
 storage.pool={query:async()=>{throw Error('Unavailable')}};assert.equal((await call(publicPath)).status,503);assert.equal((await write('failed',deleted.data.revision)).status,503);storage.pool=pg;
 // Real server deployment writer fence; same protected storage path as operation controls.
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
   (SELECT writer_token FROM masterboy_deploy.writer_control WHERE singleton) THEN RAISE EXCEPTION 'writer token required'; END IF; RETURN NEW;
 END;
 $writer_fixture$;
 CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON public.server_secrets
 FOR EACH ROW EXECUTE FUNCTION masterboy_deploy.require_current_writer();`);
 const sql={query:(...args)=>pg.query(...args)};storage.pool={...sql,connect:async()=>({...sql,release(){}})};
 process.env.NODE_ENV='production';await storage.claimDeploymentWriter();
 await assert.rejects(()=>pg.query("UPDATE public.server_secrets SET updated_at=now() WHERE secret_name='provider_config'"),/writer token required/);
 const final=await write('ახალი ტექსტი',deleted.data.revision);assert.equal(final.status,200);
 assert.deepEqual((await call(publicPath)).data,{text:'ახალი ტექსტი'});
 assert.equal((await write('',final.data.revision)).status,200);
 console.log('PASS: actual HTTP public text only, Super Admin access, bounds, stale/concurrent edits, durable reopen, deletion, private setting isolation, blocked sessions, failure and production writer fence');
}finally{
 process.env.NODE_ENV='test';globalThis.fetch=nativeFetch;server.closeAllConnections();await new Promise(r=>server.close(r));await pg.close();
}
