import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {once} from 'node:events';
import {PGlite} from '@electric-sql/pglite';
import {generateVAPIDKeys} from 'web-push';
import {MEMBER_PUSH_VERSION,memberPushRole,enableMemberPush,disableMemberPush,memberPushStatus,memberPushSchedule,pruneMemberPushConsent,saveMemberPushSchedule,runMemberWeeklyPush,removeMemberPushSession} from '../server/member-push.ts';
const pg=await PGlite.create();
let tail=Promise.resolve();
async function connect(){const prior=tail;let release;tail=new Promise(r=>release=r);await prior;return {query:(sql,args)=>pg.query(sql,args),release};}
const pool={connect,query:async(sql,args)=>{const c=await connect();try{return await c.query(sql,args);}finally{c.release();}}};
const roles=['CRAFTSMAN','RESTAURANT_OWNER','EVENT_OWNER','EVENT_OWNER','ADMIN','SUPER_ADMIN','ACCOUNTANT'];
const endpoint=i=>'https://fcm.googleapis.com/fcm/send/test-'+i;
const sub=i=>({endpoint:endpoint(i),keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}});
const now=new Date('2026-12-28T06:00:00Z');
try{
 await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
 CREATE TYPE public.user_role AS ENUM ('CRAFTSMAN','RESTAURANT_OWNER','EVENT_OWNER','ADMIN','SUPER_ADMIN','ACCOUNTANT','AD_PARTNER');
 CREATE TABLE public.users(id varchar(64) PRIMARY KEY,roles public.user_role[],status text);
 CREATE TABLE public.craftsmen(id varchar(64) PRIMARY KEY,user_id varchar(64));
 CREATE SCHEMA masterboy_staff; CREATE SCHEMA masterboy_deploy;
 CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NULL; END$$;
 CREATE TABLE masterboy_staff.push_subscriptions(endpoint text PRIMARY KEY);
 CREATE TABLE masterboy_staff.push_key(singleton boolean PRIMARY KEY,public_key text,private_key text);
 GRANT USAGE ON SCHEMA masterboy_staff TO masterboy_app;
 GRANT SELECT,UPDATE,DELETE ON public.users TO masterboy_app; GRANT SELECT ON public.craftsmen TO masterboy_app;
 GRANT SELECT,INSERT,UPDATE,DELETE ON masterboy_staff.push_subscriptions,masterboy_staff.push_key TO masterboy_app;`);
 for(let i=0;i<roles.length;i++)await pg.query('INSERT INTO public.users VALUES($1,ARRAY[$2]::public.user_role[],\'ACTIVE\')',['u'+i,roles[i]]);
 await pg.exec(await readFile(new URL('../migrations/20261223000100_member_weekly_push.sql',import.meta.url),'utf8'));
 const keys=generateVAPIDKeys();await pg.query('INSERT INTO masterboy_staff.push_key VALUES(true,$1,$2)',[keys.publicKey,keys.privateKey]);
 await pg.exec('SET ROLE masterboy_app');
 assert.equal((await memberPushSchedule(pool)).enabled,false);
 assert.equal(await saveMemberPushSchedule(pool,'u4',{enabled:true,weekday:1,hour:10}),null);
 assert.equal(await saveMemberPushSchedule(pool,'u5',{enabled:true,weekday:8,hour:10}),null);
 assert.equal(await runMemberWeeklyPush(pool,()=>Promise.resolve('1'),()=>true,async()=>{throw Error('disabled send');},now),0);
 for(let i=0;i<4;i++){
   assert.deepEqual(await memberPushStatus(pool,'u'+i,endpoint(i)),{enabled:false,device:false});
   assert.equal(await enableMemberPush(pool,'u'+i,'session-'+i,sub(i),'ka','invalid'),false);
   assert.equal(await enableMemberPush(pool,'u'+i,'session-'+i,sub(i),['ka','ru','en','ka'][i],MEMBER_PUSH_VERSION),true);
   assert.deepEqual(await memberPushStatus(pool,'u'+i,endpoint(i)),{enabled:true,device:true});
 }
 for(let i=4;i<7;i++){
   assert.equal(memberPushRole([roles[i]]),false);
   assert.equal(await enableMemberPush(pool,'u'+i,'session-'+i,sub(i),'ka',MEMBER_PUSH_VERSION),false);
 }
 assert.equal(memberPushRole(['CRAFTSMAN','SUPER_ADMIN']),false);
 assert.equal(await enableMemberPush(pool,'u1','steal',sub(0),'ka',MEMBER_PUSH_VERSION),false);
 assert.deepEqual(await memberPushStatus(pool,'u0',endpoint(0)),{enabled:true,device:true});
 assert.deepEqual(await memberPushStatus(pool,'u1',endpoint(0)),{enabled:true,device:false});
 await pg.query('INSERT INTO masterboy_staff.push_subscriptions(endpoint) VALUES($1)',[endpoint(99)]);
 assert.equal(await enableMemberPush(pool,'u0','staff-conflict',sub(99),'ka',MEMBER_PUSH_VERSION),false);

 assert.equal(await disableMemberPush(pool,'u1','ru'),true);
 assert.deepEqual(await memberPushStatus(pool,'u1',endpoint(1)),{enabled:false,device:false});
 await pg.exec('RESET ROLE; UPDATE public.users SET status=\'BLOCKED\' WHERE id=\'u2\'; SET ROLE masterboy_app');
 assert.equal((await saveMemberPushSchedule(pool,'u5',{enabled:true,weekday:1,hour:10})).enabled,true);
 let selected=0;const messages=[];
 const choose=async()=>{selected++;return '1';};
 const send=async(s,payload)=>{messages.push([s.endpoint,JSON.parse(payload)]);return {};};
 assert.equal(await runMemberWeeklyPush(pool,choose,()=>true,send,new Date('2026-12-28T05:59:00Z')),0);
 assert.equal(await runMemberWeeklyPush(pool,choose,()=>true,send,now),2);
 assert.equal(await runMemberWeeklyPush(pool,choose,()=>true,send,now),0);
 assert.equal(selected,1);
 assert.deepEqual(messages.map(x=>x[0]),[endpoint(0),endpoint(3)]);
 assert.ok(messages.every(x=>x[1].type==='masterboy-member-updates'&&!JSON.stringify(x).includes('session-')));
 await removeMemberPushSession(pool,'u0','wrong');assert.equal((await memberPushStatus(pool,'u0',endpoint(0))).device,true);
 await removeMemberPushSession(pool,'u0','session-0');assert.equal((await memberPushStatus(pool,'u0',endpoint(0))).device,false);
 assert.equal(await runMemberWeeklyPush(pool,async()=>{throw Error('AI unavailable');},()=>true,send,new Date('2027-01-04T06:00:00Z')),1);
 assert.equal(messages.at(-1)[0],endpoint(3));
 // Active referral membership is verified, never inferred from an AI message.
 await pg.exec(`RESET ROLE;
 CREATE TABLE public.referral_campaigns(id text,program text,status text,starts_at timestamptz,ends_at timestamptz);
 CREATE TABLE public.referral_groups(id text,campaign_id text,craftsman_id text,code text,city_id text,profession_id text,invitation_membership_id text,invitation_active boolean,status text);
 ALTER TABLE public.craftsmen ADD COLUMN status text,ADD COLUMN city_id text,ADD COLUMN profession_id text;
 CREATE TABLE public.craftsman_listings(craftsman_id text,status text,expires_at timestamptz);
 CREATE TABLE public.top15_prices(city_id text,profession_id text,currency text,amount_minor integer);
 INSERT INTO public.top15_prices VALUES('city','profession','GEL',500);
 CREATE TABLE public.top15_memberships(id text,craftsman_id text,city_id text,profession_id text,status text,expires_at timestamptz);
 INSERT INTO public.referral_campaigns VALUES('campaign','SIMPLE_V1','ACTIVE',now()-interval '1 day',now()+interval '30 days');
 INSERT INTO public.craftsmen VALUES('craft0','u0','ACTIVE','city','profession');
 INSERT INTO public.craftsman_listings VALUES('craft0','ACTIVE',now()+interval '30 days');
 INSERT INTO public.top15_memberships VALUES('membership','craft0','city','profession','ACTIVE',now()+interval '30 days');
 INSERT INTO public.referral_groups VALUES('group','campaign','craft0','PRIVATE_CODE','city','profession','membership',true,'AVAILABLE');
 GRANT SELECT ON public.referral_campaigns,public.referral_groups,public.craftsman_listings,public.top15_memberships,public.top15_prices TO masterboy_app;
 SET ROLE masterboy_app`);
 assert.equal(await enableMemberPush(pool,'u0','session-relogin',sub(0),'ka',MEMBER_PUSH_VERSION),true);
 assert.equal(await runMemberWeeklyPush(pool,()=>Promise.resolve('0'),()=>true,send,new Date('2027-01-11T06:00:00Z')),2);
 assert.ok(messages.at(-2)[1].body.includes('მოიწვიე'));
 assert.doesNotMatch(JSON.stringify(messages),/PRIVATE_CODE/);
 await pg.exec("RESET ROLE; UPDATE public.top15_prices SET amount_minor=0; SET ROLE masterboy_app");
 assert.equal(await runMemberWeeklyPush(pool,()=>Promise.resolve('0'),()=>true,send,new Date('2027-01-18T06:00:00Z')),2);
 assert.doesNotMatch(messages.at(-2)[1].body,/მოიწვიე/);
 await pg.exec("RESET ROLE; UPDATE public.top15_prices SET amount_minor=500; UPDATE public.referral_campaigns SET status='PAUSED'; SET ROLE masterboy_app");
 const raceDate=new Date('2027-01-25T06:00:00Z');
 const race=await Promise.all([runMemberWeeklyPush(pool,()=>Promise.resolve('0'),()=>true,send,raceDate),runMemberWeeklyPush(pool,()=>Promise.resolve('1'),()=>true,send,raceDate)]);
 assert.deepEqual(race.sort(),[0,2]);
 assert.equal((await memberPushSchedule(pool)).lastAccepted,2);
 assert.equal((await memberPushSchedule(pool)).lastCandidates,2);
 const withdrawnDate=new Date('2027-02-01T06:00:00Z');
 assert.equal(await runMemberWeeklyPush(pool,async()=>{await disableMemberPush(pool,'u3','ka');return '0';},()=>true,send,withdrawnDate),1);
 assert.equal((await memberPushSchedule(pool)).lastAccepted,1);
 assert.equal((await memberPushSchedule(pool)).lastCandidates,2);
 assert.equal(await enableMemberPush(pool,'u3','session-new',sub(3),'ka',MEMBER_PUSH_VERSION),true);

 await pg.query("DELETE FROM public.users WHERE id='u3'");
 assert.equal((await pg.query("SELECT enabled FROM masterboy_staff.member_push_consent_log WHERE user_id='u3' ORDER BY at DESC LIMIT 1")).rows[0].enabled,false);
 await pg.query("UPDATE masterboy_staff.member_push_consent_log SET at=now()-interval '2 years' WHERE user_id='u1'");
 await pruneMemberPushConsent(pool);
 assert.equal((await pg.query("SELECT 1 FROM masterboy_staff.member_push_consent_log WHERE user_id='u1'")).rows.length,0);
 assert.ok((await pg.query("SELECT 1 FROM masterboy_staff.member_push_consent_log WHERE user_id='u3'")).rows.length);

 await pg.exec('RESET ROLE; SET ROLE anon');
 await assert.rejects(()=>pg.query('SELECT * FROM masterboy_staff.member_push_subscriptions'));
 await pg.exec('RESET ROLE; SET ROLE authenticated');
 await assert.rejects(()=>pg.query('SELECT * FROM masterboy_staff.member_push_consent_log'));
 // Actual HTTP paths: unauthenticated, forged role, consent spoof, cookie CSRF,
 // ownership isolation, right to withdraw, and superadmin authorization.
 await pg.exec('RESET ROLE; SET ROLE masterboy_app');
 process.env.NODE_ENV='test';
 for(const name of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(name))delete process.env[name];
 const [{default:express},{apiRouter},{db},{storage},{durableApiResponses}]=await Promise.all([
   import('express'),import('../server/routes.ts'),import('../server/db.ts'),import('../server/storage.ts'),import('../server/deployment-lifecycle.ts')
 ]);
 storage.pool=pool;db.users.clear();db.sessions.clear();
 for(const i of [0,1,2,4,5,6]){
   db.users.set('u'+i,{id:'u'+i,phone:'+99555500000'+i,roles:[roles[i]],status:i===2?'BLOCKED':'ACTIVE',createdAt:new Date().toISOString()});
   db.sessions.set('http-'+i,{userId:'u'+i,createdAt:Date.now()});
 }
 let snapshots=0;
 const app=express();app.use(express.json());
 app.use(durableApiResponses({assertWriter:async()=>{},persist:async()=>{snapshots++;},isDraining:()=>false,onPersistenceFailure:e=>{throw e;}}));
 app.use('/api/v1',apiRouter);
 const http=app.listen(0,'127.0.0.1');await once(http,'listening');
 try{
   const base='http://127.0.0.1:'+http.address().port+'/api/v1';
   const request=(path,user,body,method='POST',extra={})=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(user===null?{}:{Authorization:'Bearer http-'+user}),...extra},...(method==='GET'?{}:{body:JSON.stringify(body)})});
   assert.equal((await request('/member-push/status',null,{})).status,401);
   assert.equal((await request('/member-push/status',2,{})).status,403);
   assert.equal((await request('/member-push/status',4,{})).status,403);
   assert.equal((await request('/member-push/enable',1,{subscription:sub(98),consentVersion:'bogus',userId:'u0'})).status,403);
   assert.equal((await request('/member-push/enable',1,{subscription:{...sub(98),endpoint:'https://127.0.0.1/evil'},consentVersion:MEMBER_PUSH_VERSION})).status,400);
   const before=await (await request('/member-push/status',1,{endpoint:endpoint(0),userId:'u0'})).json();
   assert.deepEqual(before,{enabled:false,device:false});
   assert.equal((await request('/member-push/enable',1,{subscription:sub(98),consentVersion:MEMBER_PUSH_VERSION,userId:'u0'})).status,200);
   assert.deepEqual(await (await request('/member-push/status',1,{endpoint:endpoint(98)})).json(),{enabled:true,device:true});
   assert.deepEqual(await (await request('/member-push/status',0,{endpoint:endpoint(98)})).json(),{enabled:true,device:false});
   assert.equal((await request('/member-push/disable',1,{},'POST',{'X-Master-Boy-Browser':'session-v1',Origin:'https://evil.example','Sec-Fetch-Site':'cross-site'})).status,403);
   assert.equal((await request('/admin/member-push',4,{},'GET',{'X-Role':'SUPER_ADMIN'})).status,403);
   assert.equal((await request('/admin/member-push',0,{enabled:false,weekday:1,hour:10},'PUT')).status,403);
   assert.equal((await request('/admin/member-push',5,{enabled:false,weekday:9,hour:10},'PUT')).status,400);
   assert.equal((await request('/admin/member-push',5,{enabled:false,weekday:1,hour:10},'PUT')).status,200);
   assert.equal((await request('/member-push/disable',1,{})).status,200);
   assert.deepEqual(await (await request('/member-push/status',1,{endpoint:endpoint(98)})).json(),{enabled:false,device:false});
   assert.deepEqual(await (await request('/member-push/status',0,{endpoint:endpoint(0)})).json(),{enabled:true,device:true});
   assert.equal(snapshots,0,'push state never rewrites general runtime data');
 }finally{await new Promise(resolve=>http.close(resolve));}
 console.log('PASS: actual authenticated HTTP endpoints, CSRF, ownership, SSRF rejection, role controls and no runtime snapshots.');
 // Isolated service worker: marketing push has no staff badge and only opens the cabinet.
 const handlers={},notifications=[],opened=[];
 const self={addEventListener:(name,fn)=>handlers[name]=fn,registration:{showNotification:async(title,opts)=>notifications.push([title,opts])},
   clients:{matchAll:async()=>[],openWindow:async(url)=>opened.push(url)},navigator:{setAppBadge:()=>{throw Error('marketing may not set staff badge');}}};
 vm.runInNewContext(await readFile(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL,Promise});
 let task;
 handlers.push({data:{json:()=>({type:'masterboy-member-updates',body:'Fixture news'})},waitUntil:p=>task=p});await task;
 assert.equal(notifications[0][1].tag,'masterboy-member-updates');
 handlers.notificationclick({notification:{data:{type:'masterboy-member-updates'},close(){}},waitUntil:p=>task=p});await task;
 assert.deepEqual(opened,['/?open=member-updates']);
 console.log('PASS: four registrations; opt-in, withdrawal, staff exclusion, block, manual activation, timezone, weekly de-duplication, logout, AI fallback, private RLS.');
}finally{await pg.close();}
