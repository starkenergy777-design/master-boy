import {rentalFixture} from '../server/events/rental-test-fixtures.ts';
// Exercise the actual API mount and database role on loopback; no network providers or live data.
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';

for(const v of ['DATABASE_URL','SUPABASE_DB_URL','SUPABASE_DB_CA_CERT'])delete process.env[v];
Object.assign(process.env,{NODE_ENV:'test',EVENTS_DIRECTORY_ENABLED:'true',EVENTS_OWNER_ENABLED:'true',RESTAURANTS_ENABLED:'true',REGISTRATION_SMS_ENCRYPTION_KEY:Buffer.alloc(32,11).toString('base64')});
const {apiRouter}=await import('../server/routes.ts');
const {storage}=await import('../server/storage.ts');
const {db}=await import('../server/db.ts');
const pg=await PGlite.create();
let queue=Promise.resolve(),server;
const pool={
 async connect(){
  const before=queue;let release;queue=new Promise(r=>{release=r;});await before;
  return {query:async(sql,params)=>{const r=await pg.query(sql,params);return {...r,rowCount:r.affectedRows??r.rows.length};},release};
 },
 async query(sql,params){const c=await this.connect();try{return await c.query(sql,params);}finally{c.release();}}
};
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 for(const f of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>n.endsWith('.sql')&&!n.startsWith('002_')).sort()){
  const policyMigration=f==='20261221000100_event_sms_policy_revision.sql';
  if(policyMigration)await pg.exec("UPDATE masterboy_events.service_settings SET sms_enabled=true,revision=revision+1 WHERE kind='organizer'");
  await pg.exec((await readFile(new URL('../migrations/'+f,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  if(policyMigration){
    const result=await pg.query("SELECT sms_enabled,revision,sms_revision::int AS sms_revision FROM masterboy_events.service_settings WHERE kind='organizer'");
    assert.deepEqual(result.rows,[{sms_enabled:true,revision:2,sms_revision:1}]);
    await pg.exec("UPDATE masterboy_events.service_settings SET sms_enabled=false WHERE kind='organizer'");
  }
 }
 await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES ('city-poti','ფოთი','Поти','Poti',42,41),('city-batumi','ბათუმი','Батуми','Batumi',42,41);
   INSERT INTO users(id,phone,password_hash,roles) VALUES
     ('fixture-super','+995555010600','fixture',ARRAY['SUPER_ADMIN']::user_role[]),
     ('fixture-staff','+995555010601','fixture',ARRAY['ADMIN']::user_role[]);`);
 await pg.exec('SET ROLE masterboy_app');
 storage.pool=pool;
 db.users.clear();db.sessions.clear();
 for(const [id,role,phone] of [['fixture-super','SUPER_ADMIN','+995555010600'],['fixture-staff','ADMIN','+995555010601']]){
  db.users.set(id,{id,roles:[role],phone,status:'ACTIVE',password:'fixture',createdAt:new Date().toISOString()});
  db.sessions.set(id,{userId:id,createdAt:Date.now()});
 }
 const {eventRegistrationJson}=await import('../server/events/owner.ts');
 const app=express();
 app.post('/api/v1/auth/event-owner/register',eventRegistrationJson);
 app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
 await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
 async function req(path,{method='GET',token,json,status=200}={}){
  const r=await fetch(origin+path,{method,redirect:'manual',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(json?{'Content-Type':'application/json'}:{})},body:json?JSON.stringify(json):undefined});
  const t=await r.text();assert.equal(r.status,status,path+': '+t);
  return t.startsWith('{')?JSON.parse(t):null;
 }
 const superToken='fixture-super',staffToken='fixture-staff',city='city-poti';
 assert.deepEqual(await req('/events/owner/availability'),{enabled:true});

 const network=globalThis.fetch, captures=[];
 globalThis.fetch=async (url,init)=>{
   const target=new URL(String(url));
   if(target.hostname==='127.0.0.1')return network(url,init);
   if(target.origin!=='https://api.gosms.ge')throw Error('No external traffic in this fixture');
   const body=JSON.parse(init.body);captures.push(target.pathname);
   if(target.pathname.endsWith('/sms-balance'))return Response.json({success:true,balance:50});
   if(target.pathname.endsWith('/otp/send'))return Response.json({success:true,hash:'simulated-code-reference',to:body.phone});
   if(target.pathname.endsWith('/otp/verify'))return Response.json({success:true,verify:body.code==='123456'});
   throw Error('Unexpected mocked endpoint');
 };
 const status=async purpose=>(await req('/auth/registration-sms?purpose='+purpose)).enabled;
 const categories=['craftsman','restaurant','event-hall','event-organizer','event-both'];
 const states=async()=>Promise.all(categories.map(status));
 assert.deepEqual(await states(),[false,false,false,false,false]);
 const settingsPath=k=>'/events/admin/settings/'+k;
 async function setEvent(k,enabled,token=superToken,expected=200){
   const s=(await req(settingsPath(k),{token:superToken})).settings;
   return req(settingsPath(k),{method:'PUT',token,status:expected,json:{revision:s.revision,registrationFeeTetri:s.registrationFeeTetri,
     top15FeeTetri:s.top15FeeTetri,defaultColorFeeTetri:s.defaultColorFeeTetri,smsEnabled:enabled}});
 }
 await setEvent('organizer',true,staffToken,403);
 assert.equal((await setEvent('organizer',true,superToken,422)).code,'REGISTRATION_SMS_KEY_REQUIRED');
 assert.equal((await setEvent('hall',true,superToken,422)).code,'REGISTRATION_SMS_KEY_REQUIRED');
 assert.deepEqual(await states(),[false,false,false,false,false]);
 const path='/auth/registration-sms/send', verifyPath='/auth/registration-sms/verify';
 const send=(phone,purpose,expected=200)=>req(path,{method:'POST',json:{phone,purpose},status:expected});
 const verify=(challengeId,code='123456',expected=200)=>req(verifyPath,{method:'POST',json:{challengeId,code},status:expected});
 await req('/admin/registration-sms',{method:'PUT',token:superToken,json:{apiKey:'SyntheticGoSMSProviderKey4242'}});
 await setEvent('organizer',true);
 await req('/admin/restaurants/registration-sms',{method:'PUT',token:superToken,json:{enabled:true}});
 assert.deepEqual(await states(),[false,true,false,true,true]);
 const organizer={address:'Test road',capacity:6,rentalDetails:rentalFixture,kind:'organizer',cityIds:[city],businessName:'Synthetic Organizer SMS Audit',title:'Synthetic Organizer',description:'Fixture registration',phone:'+995555010630'};
 const signup={accountPhone:'+995555010623',password:'synthetic-register-password',publicationConsent:true,listings:[organizer]};
 const noProof=await req('/auth/event-owner/register',{method:'POST',json:signup,status:428});
 assert.equal(noProof.code,'REGISTRATION_SMS_REQUIRED');
 const started=await send(signup.accountPhone,'event-organizer');
 const wrong=await verify(started.challengeId,'111111',422);
 assert.equal(wrong.code,'REGISTRATION_SMS_INVALID_CODE');
 const {proof}=await verify(started.challengeId);
 const result=await req('/auth/event-owner/register',{method:'POST',json:{...signup,registrationSmsProof:proof},status:201});
 assert.equal(result.listings[0].kind,'organizer');
 assert.equal(result.listings[0].status,'DRAFT');
 const organizerPending=await send('+995555010624','event-organizer');
 const restaurantPending=await send('+995555010625','restaurant');
 await req('/admin/registration-sms',{method:'PUT',token:superToken,json:{enabled:true}});
 assert.deepEqual(await states(),[true,true,false,true,true]);
 assert.ok((await verify(organizerPending.challengeId)).proof);
 assert.ok((await verify(restaurantPending.challengeId)).proof);
 assert.deepEqual(await req('/auth/password/recovery'),{enabled:false});
 await req('/admin/registration-sms/recovery',{method:'PUT',token:staffToken,status:403,json:{enabled:true}});
 await req('/admin/registration-sms/recovery',{method:'PUT',token:superToken,json:{enabled:true}});
 assert.deepEqual(await req('/auth/password/recovery'),{enabled:true});
 const organizerPendingAfterCraftsman=await send('+995555010626','event-organizer');
 await req('/admin/restaurants/registration-sms',{method:'PUT',token:superToken,json:{enabled:false}});
 await setEvent('hall',true);
 const orgConfig=(await req(settingsPath('organizer'),{token:superToken})).settings;
 await req(settingsPath('organizer')+'/cities/'+city,{method:'PUT',token:superToken,json:{revision:orgConfig.revision,registrationFeeTetri:100}});
 assert.deepEqual(await states(),[true,false,true,true,true]);
 assert.ok((await verify(organizerPendingAfterCraftsman.challengeId)).proof);
 const hall=await send('+995555010627','event-hall');
 const both=await send('+995555010628','event-both');
 await setEvent('hall',false);
 assert.deepEqual(await states(),[true,false,false,true,true]);
 await setEvent('hall',true);
 assert.equal((await verify(hall.challengeId,'123456',422)).code,'REGISTRATION_SMS_EXPIRED');
 assert.equal((await verify(both.challengeId,'123456',422)).code,'REGISTRATION_SMS_EXPIRED');
 const beforeKeySave=await send('+995555010629','event-organizer');
 await req('/admin/registration-sms',{method:'PUT',token:superToken,json:{apiKey:'SyntheticReplacementKey4242'}});
 assert.deepEqual(await states(),[true,false,true,true,true]);
 assert.equal((await verify(beforeKeySave.challengeId,'123456',422)).code,'REGISTRATION_SMS_EXPIRED');
 assert.ok(captures.includes('/api/otp/send')&&captures.includes('/api/otp/verify'));
 console.log('PASS: independent switches and recovery, provider setup gate, organizer signup, tariff and cross-category isolation, and revocation on scope or key changes.');
}finally{
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 storage.pool=null;await pg.close();
}
