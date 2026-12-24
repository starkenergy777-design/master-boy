// Real partner provisioning and source controls + isolated PostgreSQL.
// No live bank, card or customer data is touched.
import assert from 'node:assert/strict';
import express from 'express';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
Object.assign(process.env,{NODE_ENV:'test',BOG_PAYMENT_ENV:'sandbox',BOG_SANDBOX_CLIENT_ID:'fixture-client',BOG_SANDBOX_CLIENT_SECRET:'fixture-secret',APP_ORIGIN:'https://example.test'});
const [{apiRouter},{db,hashPassword},{storage}]=await Promise.all(['routes','db','storage'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();
let tail=Promise.resolve();async function acquire(){const before=tail;let release;tail=new Promise(r=>release=r);await before;return release;}
const query=(q,p)=>pg.query(q,p?.map(v=>Array.isArray(v)?'{'+v.join(',')+'}':v));
storage.pool={query:async(q,p)=>{const release=await acquire();try{return await query(q,p);}finally{release();}},connect:async()=>({query,release:await acquire()})};
let paused=false;storage.operationSwitches.read=async()=>({registration:{paused:false,revision:null},purchase:{paused,revision:null}});
Object.assign(db.merchantDisclosure,{legalName:'Test company',identificationCode:'000000000',address:'Test address',phone:'+995555000000',email:'fixture@example.test'});
const bog=db.providerConfig.payment.find(p=>p.id==='prov-bog');bog.isActive=true;
const app=express();app.use('/api/v1/payments/bog/callback',express.raw({type:'application/json'}));app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,options)=>{if(String(url).startsWith(origin))return nativeFetch(url,options);throw Error('Network prohibited');};
const call=async(path,method='GET',role='',body)=>{const r=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+role+'-session'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()};};
let count=0;
function check(name,condition){assert.ok(condition,name);console.log('PASS '+(++count)+': '+name);}
const payload={company_name:'Fixture sponsor',phone_number:'+995555333001',password:'FixturePassword123!',days:30,price_gel:50.25};
const create=(patch={},role='super')=>call('/admin/advertisements','POST',role,{...payload,...patch});
const admin=()=>call('/admin/external-banner','GET','super');
const source=(id,rev,days,role='super')=>call('/admin/external-banner/source','PUT',role,{mode:'PARTNER',partnerId:id,expectedRevision:rev,...(days!==undefined?{manualDays:days}:{})});
const profile=(role,body)=>call('/partner/ad','PUT',role,body);
try{
 await pg.exec(`CREATE TYPE user_role AS ENUM('SUPER_ADMIN','AD_PARTNER','ADMIN','CRAFTSMAN');
 CREATE TYPE user_status AS ENUM('ACTIVE','BLOCKED','DELETED');
 CREATE TABLE public.users(id varchar(64) PRIMARY KEY,phone varchar(32) UNIQUE,password_hash text,roles user_role[],status user_status,created_at timestamptz,updated_at timestamptz);
 CREATE TABLE public.audit_logs(id text PRIMARY KEY,actor_type text,actor_id text,action text,target_type text,target_id text,reason text,created_at timestamptz);
 CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);
 INSERT INTO public.server_secrets VALUES('provider_config','{"unrelated":{"keep":true}}',now());
 CREATE ROLE masterboy_app;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA masterboy_deploy;
 CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;`);
 await pg.exec(await readFile(new URL('../migrations/003_advertisements_schema.sql',import.meta.url),'utf8'));
 await pg.exec(await readFile(new URL('../migrations/20261224000200_television_partner_content.sql',import.meta.url),'utf8'));
 for(const [id,phone,roles] of [['super','+995555110001',['SUPER_ADMIN']],['admin','+995555110002',['ADMIN']],['craft','555110003',['CRAFTSMAN']],['orphan','+995555110004',['AD_PARTNER']],['mixed','+995555110005',['AD_PARTNER','CRAFTSMAN']]]){
  const password=hashPassword('FixturePassword123!');
  db.users.set(id,{id,phone,roles,status:'ACTIVE',password,createdAt:new Date().toISOString()});db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
  await pg.query("INSERT INTO users VALUES($1,$2,$3,$4::user_role[],'ACTIVE',now(),now())",[id,phone,password,'{'+roles.join(',')+'}']);
 }
 check('empty source explicitly has no partners',(await admin()).data.partners.length===0);
 check('missing partner id rejected',(await source('',null)).status===400);
 for(const role of ['','admin','craft','mixed','orphan'])check('partner creation denied: '+(role||'anonymous'),(await create({},role)).status===(role?403:401));
 check('mixed role denied partner cabinet',(await call('/partner/ad','GET','mixed')).status===403);
 check('orphan cannot create ghost ad',(await call('/partner/ad','GET','orphan')).status===403&&db.advertisements.size===0);
 const invalid=[
 ['company null',{company_name:null}],['company object',{company_name:{}}],['company blanks',{company_name:'   '}],['company over 255',{company_name:'x'.repeat(256)}],['company control',{company_name:'x\0y'}],
 ['phone object',{phone_number:{}}],['phone blank',{phone_number:''}],['phone malformed',{phone_number:'555333001'}],['phone oversized',{phone_number:'+1'+'1'.repeat(40)}],
 ['password number',{password:123}],['password short',{password:'short'}],['password oversized',{password:'x'.repeat(129)}],['password whitespace',{password:' '.repeat(12)}],
 ['days string',{days:'30'}],['days fraction',{days:1.5}],['days zero',{days:0}],['days negative',{days:-1}],['days excessive',{days:3651}],
 ['price null',{price_gel:null}],['price string',{price_gel:'50'}],['price bool',{price_gel:true}],['price negative',{price_gel:-1}],['price sub-tetri',{price_gel:0.001}],['price excessive',{price_gel:1000001}]];
 for(const [name,patch] of invalid){const r=await create(patch);check(name+' rejected before writing',r.status===400);}
 check('normalized Georgian phone duplicate rejected',(await create({phone_number:'+995555110003'})).status===409);
 check('invalid submissions created no advertisement',(await pg.query('SELECT count(*)::int n FROM advertisements')).rows[0].n===0);
 const original=storage.createTelevisionPartner;storage.createTelevisionPartner=async()=>{throw Error('fixture write unavailable');};
 const failed=await create();storage.createTelevisionPartner=original;
 check('save failure is not success',failed.status===503&&db.advertisements.size===0);
 const pair=await Promise.all([create(),create()]);
 check('concurrent duplicate has one winner',pair.map(r=>r.status).sort().join(',')==='201,409');
 const created=pair.find(r=>r.status===201).data.advertisement,id=created.id;
 check('new account is unpaid',created.payment_status==='pending'&&!created.is_active);
 check('response contains no password',!Object.hasOwn(created,'password'));
 const owner=(await pg.query('SELECT * FROM users WHERE phone=$1',[payload.phone_number])).rows[0];
 check('password is hashed in durable account',owner.password_hash!==payload.password&&owner.password_hash.length>30);
 check('advertisement exists in persistent store',(await pg.query('SELECT id FROM advertisements WHERE id=$1',[id])).rows[0].id===id);
 check('creation audit is durable',(await pg.query("SELECT action FROM audit_logs WHERE target_id=$1",[id])).rows[0].action==='CREATE_AD_PARTNER');
 db.sessions.set('owner-session',{userId:owner.id,createdAt:Date.now()});
 const second=await create({phone_number:'+995555333002',price_gel:0});
 check('zero fee quote accepted',second.status===201&&second.data.advertisement.price_gel===0);
 check('independent partners receive independent IDs',second.data.advertisement.id!==id);
 check('unpaid owner can access cabinet',(await call('/partner/ad','GET','owner')).status===200);
 check('both partners listed',(await admin()).data.partners.length===2);
 let view=(await admin()).data;
 check('new unpaid partner reports missing terms',(await source(id,view.revision)).data.code==='TV_PARTNER_TERMS_REQUIRED');
 for(const days of [0,1.5,3651])check('invalid free duration '+days,(await source(id,view.revision,days)).status===400);
 check('normal admin cannot grant partner access',(await source(id,view.revision,7,'admin')).status===403);
 check('prepayment legal name can be corrected',(await profile('owner',{company_name:'Corrected sponsor'})).status===200);
 for(const target_url of ['http://example.test','https://user:password@example.test','garbage',42])check('invalid target rejected '+String(target_url),(await profile('owner',{target_url})).status===422);
 check('invalid combined edit does not modify name',(await profile('owner',{company_name:'Must not save',target_url:'bad'})).status===422&&(await call('/partner/ad','GET','owner')).data.ad.company_name==='Corrected sponsor');
 check('valid HTTPS target saved',(await profile('owner',{target_url:'https://example.test'})).status===200);
 check('target can be cleared',(await profile('owner',{target_url:''})).status===200&&(await call('/partner/ad','GET','owner')).data.ad.target_url==='');
 check('legacy raw photo rejected',(await profile('owner',{image_url:'https://example.test/p.jpg'})).data.code==='TV_USE_COMPRESSED_PHOTO');
 check('legacy activation bypass rejected',(await call('/admin/advertisements/'+id,'PUT','super',{is_active:true})).data.code==='TV_USE_SOURCE_CONTROL');
 check('terms acceptance is saved',(await call('/partner/accept-terms','POST','owner',{})).status===200&&(await pg.query('SELECT terms_accepted FROM advertisements WHERE id=$1',[id])).rows[0].terms_accepted===true);
 check('accepted but unpaid partner reports missing period',(await source(id,view.revision)).data.code==='TV_PARTNER_PERIOD_REQUIRED');
 const before=await call('/admin/external-banner','PUT','super',{text:'Admin original',expectedRevision:view.revision});
 check('admin content remains independent',before.status===200);
 const grant=await source(id,before.data.revision,7);
 check('free period selection works',grant.status===200&&grant.data.mode==='PARTNER'&&grant.data.partnerId===id);
 check('stale source revision rejected',(await source(id,before.data.revision,7)).status===409);
 const creative=await call('/partner/external-banner','PUT','owner',{text:'Partner creative',photo:'',expectedRevision:null,sourceRevision:grant.data.revision});
 check('selected partner can publish',creative.status===200);
 check('public sees selected partner',(await call('/public/external-banner')).data.text==='Partner creative');
 const blocked=await call('/admin/advertisements/'+id+'/block-and-delete','POST','super',{});
 check('block persists',blocked.status===200&&(await pg.query('SELECT status FROM users WHERE id=$1',[owner.id])).rows[0].status==='BLOCKED');
 check('blocked sessions revoked',!db.sessions.has('owner-session'));
 check('actual television content erased',(await pg.query('SELECT message,photo FROM masterboy_tv.partner_content WHERE ad_id=$1',[id])).rows[0].message==='');
 check('admin source restored after block',(await call('/public/external-banner')).data.text==='Admin original');
 check('blocked partner is visible with explicit diagnostic',(await admin()).data.partners.some(p=>p.id===id&&p.availability==='BLOCKED'));
 check('unrelated configuration preserved',(await pg.query("SELECT secret_value FROM server_secrets WHERE secret_name='provider_config'")).rows[0].secret_value.unrelated.keep===true);
 check('other partner not removed',(await pg.query('SELECT count(*)::int n FROM advertisements')).rows[0].n===2);
 console.log('TV_PARTNER_AUDIT_RESULT: '+count+'/'+count);
}finally{globalThis.fetch=nativeFetch;server.closeAllConnections();await new Promise(r=>server.close(r));await pg.close();}
