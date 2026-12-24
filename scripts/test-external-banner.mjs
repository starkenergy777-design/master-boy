// Actual HTTP routes and isolated PostgreSQL-compatible store; no production traffic.
import assert from 'node:assert/strict';
import express from 'express';
import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
const [{apiRouter},{db,hashPassword},{storage},{createExternalBannerStore}]=await Promise.all(['routes','db','storage','external-banner'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();storage.pool=pg;
const app=express();app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port+'/api/v1',publicPath='/public/external-banner',adminPath='/admin/external-banner';
const nativeFetch=globalThis.fetch;
globalThis.fetch=(url,options)=>{if(String(url).startsWith(origin))return nativeFetch(url,options);throw Error('Only loopback permitted')};
async function call(path,method='GET',role='',body){
 const response=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+role+'-session'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 return {status:response.status,data:await response.json(),cache:response.headers.get('cache-control')};
}
const write=(text,expectedRevision,role='super',photo)=>call(adminPath,'PUT',role,{text,expectedRevision,...(photo!==undefined?{photo}: {})});
const partnerPath='/partner/external-banner',sourcePath=adminPath+'/source';
const change=(mode,partnerId,expectedRevision,role='super',manualDays)=>call(sourcePath,'PUT',role,{mode,partnerId,expectedRevision,...(manualDays!==undefined?{manualDays}:{})});
const partnerWrite=(role,text,photo,expectedRevision,sourceRevision)=>call(partnerPath,'PUT',role,{text,photo,expectedRevision,sourceRevision});
const pure=({partners,activePreview,...value})=>value;
const photoBytes=await readFile(new URL('../public/images/mobile-categories/craftsmen.webp',import.meta.url));
const photo='data:image/webp;base64,'+photoBytes.toString('base64');
const photoUrl='/api/v1/public/external-banner/photo?v='+createHash('sha256').update(photo).digest('hex');
async function checkPhoto(url,expectedStatus=200){const response=await nativeFetch(origin.replace('/api/v1','')+url);assert.equal(response.status,expectedStatus);if(expectedStatus===200){assert.equal(response.headers.get('content-type'),'image/webp');assert.deepEqual(Buffer.from(await response.arrayBuffer()),photoBytes);}}

try{
 await pg.exec(`CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);
 INSERT INTO public.server_secrets VALUES('provider_config','{"unrelated":{"keep":true},"globalRegistrationGate":{"paused":false,"revision":"original"},"private":"fixture-private"}'::jsonb,now());`);
 await pg.exec(`CREATE ROLE masterboy_app;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA masterboy_deploy;
 CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;`);
 await pg.exec(await readFile(new URL('../migrations/20261224000200_television_partner_content.sql',import.meta.url),'utf8'));
 for(const [i,[id,roles]] of [['super',['SUPER_ADMIN']],['admin',['ADMIN']],['craft',['CRAFTSMAN']],['accountant',['ACCOUNTANT']],['restaurant',['RESTAURANT_OWNER']],['event',['EVENT_OWNER']],['a',['AD_PARTNER']],['b',['AD_PARTNER']],['unpaid',['AD_PARTNER']],['blocked',['AD_PARTNER']],['expired',['AD_PARTNER']]].entries()){

  db.users.set(id,{id,phone:'+99555510000'+i,status:'ACTIVE',roles,password:hashPassword('FixturePassword123!'),createdAt:new Date().toISOString()});
  db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
 }
 assert.deepEqual((await call(publicPath)).data,{text:''});
 assert.deepEqual((await call(adminPath,'GET','super')).data,{text:'',photo:'',revision:null,mode:'ADMIN',partnerId:null,manualUntil:null,grants:{},partners:[]});
 for(const role of ['','admin','craft','accountant','restaurant','event','a','b']){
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
 assert.deepEqual(await createExternalBannerStore(()=>pg).read(),pure(a.data));
 // An existing row must not be overwritten by an out-of-date concurrent writer.
 const versions=await Promise.all([write('edited A',a.data.revision),write('edited B',a.data.revision)]);
 assert.deepEqual(versions.map(x=>x.status).sort(),[200,409]);
 const win=versions.find(x=>x.status===200);assert.deepEqual((await call(publicPath)).data,{text:win.data.text});
 assert.equal((await write('stale',a.data.revision)).status,409);
 const deleted=await write('',win.data.revision);assert.equal(deleted.status,200);assert.equal(deleted.data.text,'');
 assert.deepEqual((await call(publicPath)).data,{text:''});
 assert.deepEqual(await createExternalBannerStore(()=>pg).read(),pure(deleted.data));
 const all=(await pg.query("SELECT secret_value FROM public.server_secrets WHERE secret_name='provider_config'")).rows[0].secret_value;
 assert.deepEqual(all.unrelated,{keep:true});assert.deepEqual(all.globalRegistrationGate,{paused:false,revision:'original'});assert.equal(all.private,'fixture-private');
 assert.equal(all.externalBannerText.text,'');
 // Legacy saved text survives all source switches and content remains independent.
 for(const id of ['a','b','unpaid','blocked','expired']){
  const owner=db.users.get(id);if(id==='blocked')owner.status='BLOCKED';
  db.advertisements.set('ad-'+id,{id:'ad-'+id,company_name:'Sponsor '+id,phone_number:owner.phone,expires_at:new Date(Date.now()+(id==='expired'?-1:3600000)).toISOString(),image_url:'https://example.org/legacy.jpg',target_url:'https://example.org/'+id,is_active:true,payment_status:id==='unpaid'?'pending':'paid',terms_accepted:true,created_at:new Date().toISOString(),updated_at:new Date().toISOString()});
 }
 const adminPhoto=await write('Admin TV',deleted.data.revision,'super',photo);
 assert.equal(adminPhoto.status,200);assert.equal(adminPhoto.data.photo,photo);assert.deepEqual(adminPhoto.data.partners.map(p=>p.id),['ad-a','ad-b','ad-unpaid','ad-blocked','ad-expired']);
 assert.deepEqual((await call(publicPath)).data,{text:'Admin TV',photo:photoUrl});await checkPhoto(photoUrl);
 assert.equal((await write('invalid',adminPhoto.data.revision,'super','data:image/svg+xml;base64,PHN2Zz4=')).status,400);
 assert.equal((await write('oversized',adminPhoto.data.revision,'super','data:image/webp;base64,'+'A'.repeat(140000))).status,400);
 assert.equal((await write('bad format',adminPhoto.data.revision,'super','data:image/webp;base64,YWJj')).status,400);
 const legacy=await write('Legacy edit',adminPhoto.data.revision);
 assert.equal(legacy.status,200);assert.equal(legacy.data.photo,photo);
 for(const role of ['admin','craft','accountant','restaurant','event','a'])assert.equal((await change('PARTNER','ad-a',legacy.data.revision,role)).status,403);
 for(const id of ['ad-unpaid','ad-blocked','ad-expired','not-existing'])assert.equal((await change('PARTNER',id,legacy.data.revision)).status,403);
 for(const role of ['admin','craft','accountant','restaurant','event'])assert.equal((await call(partnerPath,'GET',role)).status,403);
 assert.equal((await partnerWrite('a','Before selection',photo,null,legacy.data.revision)).status,403);
 const chosen=await change('PARTNER','ad-a',legacy.data.revision);assert.equal(chosen.status,200);assert.equal(chosen.data.mode,'PARTNER');assert.equal(chosen.data.text,'Legacy edit');assert.equal(chosen.data.photo,photo);
 assert.equal((await change('ADMIN',null,legacy.data.revision)).status,409);
 assert.equal((await write('Admin denied',chosen.data.revision)).status,409);
 assert.equal((await partnerWrite('b','Wrong partner',photo,null,chosen.data.revision)).status,403);
 assert.equal((await partnerWrite('unpaid','Unpaid',photo,null,chosen.data.revision)).status,403);
 assert.equal((await partnerWrite('expired','Expired',photo,null,chosen.data.revision)).status,403);
 const pa=await call(partnerPath,'GET','a');assert.equal(pa.data.canEdit,true);
 const pb=await call(partnerPath,'GET','b');assert.equal(pb.data.canEdit,false);assert.equal(pb.data.text,'');
 const partnerA=await partnerWrite('a','Partner A',photo,null,chosen.data.revision);assert.equal(partnerA.status,200);
 const pubA=await call(publicPath);assert.equal(pubA.data.text,'Partner A');assert.equal(pubA.data.photo,photoUrl);await checkPhoto(photoUrl);assert.equal(pubA.data.sponsor,'Sponsor a');assert.equal(pubA.data.targetUrl,'https://example.org/a');assert.ok(!JSON.stringify(pubA.data).includes(db.users.get('a').phone));
 const legacyAd=await call('/advertisements/active');assert.equal(legacyAd.data.ad.id,'ad-a');assert.equal(legacyAd.data.ad.image_url,photoUrl);
 assert.equal((await partnerWrite('a','stale','',null,chosen.data.revision)).status,409);
 const newMode=await change('PARTNER','ad-b',chosen.data.revision);assert.equal(newMode.status,200);
 assert.equal((await partnerWrite('a','stale source','',partnerA.data.revision,chosen.data.revision)).status,403);
 const partnerB=await partnerWrite('b','Partner B','',null,newMode.data.revision);assert.equal(partnerB.status,200);assert.equal((await call(publicPath)).data.text,'Partner B');await checkPhoto(photoUrl,404);
 const noAdmin=await change('ADMIN',null,newMode.data.revision);assert.equal(noAdmin.status,200);assert.deepEqual((await call(publicPath)).data,{text:'Legacy edit',photo:photoUrl});assert.deepEqual((await call('/advertisements/active')).data,{ad:null});
 const again=await change('PARTNER','ad-a',noAdmin.data.revision);assert.equal(again.status,200);assert.equal((await call(publicPath)).data.text,'Partner A');
 const updated=await partnerWrite('a','A text only','',partnerA.data.revision,again.data.revision);assert.equal(updated.status,200);assert.equal((await call(publicPath)).data.photo,undefined);
 db.users.get('a').status='BLOCKED';assert.deepEqual((await call(publicPath)).data,{text:''});assert.notEqual((await partnerWrite('a','blocked','',updated.data.revision,again.data.revision)).status,200);db.users.get('a').status='ACTIVE';
 db.advertisements.get('ad-a').expires_at=new Date(Date.now()-1000).toISOString();assert.deepEqual((await call(publicPath)).data,{text:''});
 db.advertisements.get('ad-a').expires_at=new Date(Date.now()+3600000).toISOString();
 const reset=await change('ADMIN',null,again.data.revision);assert.equal(reset.status,200);
 const cleared=await write('',reset.data.revision,'super','');assert.equal(cleared.status,200);
 // Manual free lease and independent four-day grace period. Moving the source
 // does not delete the obligation, and restoring access never grants TV rights.
 const unpaid=db.advertisements.get('ad-unpaid');unpaid.is_active=false;unpaid.terms_accepted=false;
 const financialBefore=JSON.stringify(unpaid);
 for(const invalid of [0,-1,1.5,3651,'30',null])assert.equal((await change('PARTNER','ad-unpaid',cleared.data.revision,'super',invalid)).status,400);
 assert.equal((await change('PARTNER','ad-unpaid',cleared.data.revision,'a',7)).status,403);
 assert.equal((await change('PARTNER','ad-blocked',cleared.data.revision,'super',7)).status,403);
 let manual=await change('PARTNER','ad-unpaid',cleared.data.revision,'super',7);assert.equal(manual.status,200);
 assert.ok(Date.parse(manual.data.manualUntil)>Date.now()+6*86400000);
 assert.equal(JSON.stringify(unpaid),financialBefore);
 const originalUntil=manual.data.manualUntil,interrupt=await change('ADMIN',null,manual.data.revision);
 manual=await change('PARTNER','ad-unpaid',interrupt.data.revision);assert.equal(manual.status,200);assert.equal(manual.data.manualUntil,originalUntil);assert.equal(manual.data.grants['ad-unpaid'].until,originalUntil);
 assert.deepEqual((await call(publicPath)).data,{text:''});
 assert.equal((await call(partnerPath,'GET','unpaid')).data.canEdit,false);
 unpaid.terms_accepted=true;
 const free=await call(partnerPath,'GET','unpaid');assert.equal(free.data.canEdit,true);
 const creative=await partnerWrite('unpaid','Free offer',photo,null,manual.data.revision);assert.equal(creative.status,200);
 assert.equal((await call(publicPath)).data.validUntil,manual.data.manualUntil);await checkPhoto(photoUrl);
 assert.equal(unpaid.payment_status,'pending');assert.equal(unpaid.is_active,false);
 // Move the protected fixture clock to the free expiration and then grace end.
 const shift=async days=>{const until=new Date(Date.now()-days*86400000-1000).toISOString();
  await pg.query("UPDATE public.server_secrets SET secret_value=jsonb_set(jsonb_set(secret_value,'{externalBannerText,manualUntil}',to_jsonb($1::text)), '{externalBannerText,grants,ad-unpaid,until}',to_jsonb($1::text)) WHERE secret_name='provider_config'",[until]);return until;};
 await shift(0);
 assert.deepEqual((await call(publicPath)).data,{text:''});await checkPhoto(photoUrl,404);
 assert.equal((await call(partnerPath,'GET','unpaid')).data.canEdit,false);
 assert.equal((await call('/auth/me','GET','unpaid')).status,200);
 assert.equal((await partnerWrite('unpaid','expired','',creative.data.revision,manual.data.revision)).status,403);
 await shift(3.99);assert.equal((await call('/auth/me','GET','unpaid')).status,200);
 await shift(4);
 assert.equal((await call('/auth/me','GET','unpaid')).data.code,'AD_PARTNER_ACCESS_EXPIRED');
 assert.equal((await call(partnerPath,'GET','unpaid')).status,403);
 assert.equal((await call('/partner/pay','POST','unpaid')).data.code,'AD_PARTNER_ACCESS_EXPIRED');
 const login=()=>call('/auth/login','POST','',{phone:db.users.get('unpaid').phone,password:'FixturePassword123!'});
 assert.equal((await login()).data.code,'AD_PARTNER_ACCESS_EXPIRED');
 const displace=await change('ADMIN',null,manual.data.revision);assert.equal(displace.status,200);
 assert.equal((await call('/auth/me','GET','unpaid')).status,403);
 assert.equal((await change('PARTNER','ad-unpaid',displace.data.revision,'super',7)).status,403);
 const restore=(role='super')=>call(adminPath+'/restore-access','PUT',role,{partnerId:'ad-unpaid',expectedRevision:displace.data.revision});
 assert.equal((await restore('admin')).status,403);
 db.users.get('unpaid').status='BLOCKED';assert.notEqual((await restore()).status,200);db.users.get('unpaid').status='ACTIVE';
 const restored=await restore();assert.equal(restored.status,200);
 assert.equal((await login()).status,200);
 assert.equal((await call(partnerPath,'GET','unpaid')).data.canEdit,false);
 assert.equal(unpaid.payment_status,'pending');assert.equal(unpaid.is_active,false);
 assert.deepEqual((await call(publicPath)).data,{text:''});
 const finalRevision=restored.data.revision;
 assert.deepEqual((await call(publicPath)).data,{text:''});
 console.log('PASS: manual free period, four-day grace, login/session lock, restore and no fabricated payment');
 console.log('PASS: TV source exclusivity, active paid entitlement, 7-role denial, invalid/oversized photo denial, legacy text preservation, independent partner content, stale revisions and expiry/block fail closed');
 db.users.get('super').status='BLOCKED';assert.notEqual((await write('blocked',finalRevision)).status,200);db.users.get('super').status='ACTIVE';
 storage.pool={query:async()=>{throw Error('Unavailable')}};assert.equal((await call(publicPath)).status,503);assert.equal((await write('failed',finalRevision)).status,503);storage.pool=pg;
 // Real server deployment writer fence; same protected storage path as operation controls.
 await pg.exec(`
 CREATE TABLE masterboy_deploy.writer_control(singleton boolean PRIMARY KEY,writer_token text,enforced boolean,generation integer,claimed_at timestamptz);
 INSERT INTO masterboy_deploy.writer_control VALUES(true,NULL,true,0,NULL);
 GRANT USAGE ON SCHEMA masterboy_deploy TO masterboy_app;
 GRANT SELECT,UPDATE ON masterboy_deploy.writer_control TO masterboy_app;
 GRANT SELECT,INSERT,UPDATE ON public.server_secrets TO masterboy_app;
 CREATE OR REPLACE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $writer_fixture$
 BEGIN
  IF NULLIF(current_setting('masterboy.writer_token',true),'') IS DISTINCT FROM
   (SELECT writer_token FROM masterboy_deploy.writer_control WHERE singleton) THEN RAISE EXCEPTION 'writer token required'; END IF; RETURN NEW;
 END;
 $writer_fixture$;
 CREATE TRIGGER deployment_writer_fence BEFORE INSERT OR UPDATE ON public.server_secrets
 FOR EACH ROW EXECUTE FUNCTION masterboy_deploy.require_current_writer();`);
 // Legacy simulated payment flags are not a production entitlement.
 await pg.query("INSERT INTO masterboy_tv.orders(id,ad_id,owner_id,request_key,amount_minor,duration_days,environment,terms_version,bank_id,state,settled_minor,starts_at,expires_at,paid_at) VALUES($1,'ad-b','b',$2,5000,30,'live','fixture','verified-bank-b','ACTIVE',5000,now()-interval '1 minute',now()+interval '30 days',now())",[randomUUID(),randomUUID()]);
 const sql={query:(...args)=>pg.query(...args)};storage.pool={...sql,connect:async()=>({...sql,release(){}})};
 process.env.NODE_ENV='production';await storage.claimDeploymentWriter();
 await assert.rejects(()=>pg.query("UPDATE public.server_secrets SET updated_at=now() WHERE secret_name='provider_config'"),/writer token required/);
 const final=await write('ახალი ტექსტი',finalRevision);assert.equal(final.status,200);
 assert.deepEqual((await call(publicPath)).data,{text:'ახალი ტექსტი'});
 await assert.rejects(()=>pg.query("UPDATE masterboy_tv.partner_content SET message='unfenced' WHERE ad_id='ad-b'"),/writer token required/);
 await assert.rejects(()=>pg.query("UPDATE masterboy_tv.orders SET updated_at=now() WHERE ad_id='ad-b'"),/writer token required/);
 const prodSwitch=await change('PARTNER','ad-b',final.data.revision);assert.equal(prodSwitch.status,200);
 const prodB=await call(partnerPath,'GET','b');assert.equal(prodB.data.canEdit,true);
 const prodSaved=await partnerWrite('b','Protected partner',photo,prodB.data.revision,prodSwitch.data.revision);assert.equal(prodSaved.status,200);
 assert.equal((await call(publicPath)).data.text,'Protected partner');await checkPhoto(photoUrl);
 const prodAdmin=await change('ADMIN',null,prodSwitch.data.revision);assert.equal(prodAdmin.status,200);
 assert.equal((await write('',prodAdmin.data.revision,'super','')).status,200);
 console.log('PASS: actual HTTP public text only, Super Admin access, bounds, stale/concurrent edits, durable reopen, deletion, private setting isolation, blocked sessions, failure and production writer fence');
}finally{
 process.env.NODE_ENV='test';globalThis.fetch=nativeFetch;server.closeAllConnections();await new Promise(r=>server.close(r));await pg.close();
}
