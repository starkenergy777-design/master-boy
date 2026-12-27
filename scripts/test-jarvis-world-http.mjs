import assert from 'node:assert/strict';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|GEMINI_API_KEY|OPENAI_API_KEY|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';
process.env.MB_JARVIS_WORLD_ENABLED='true';
process.env.MB_JARVIS_WORLD_API_KEY='synthetic-not-a-real-key';process.env.MB_JARVIS_WORLD_TEXT_MODEL='fixture-model';
const [{apiRouter},{db,hashPassword},{storage}]=await Promise.all(['routes','db','storage'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();storage.pool=pg;
const app=express();app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port+'/api/v1';
const nativeFetch=globalThis.fetch;globalThis.fetch=(u,o)=>{if(String(u).startsWith(base))return nativeFetch(u,o);throw Error('External network forbidden in tests')};
const call=(path,role,method='GET',body,headers={})=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+role+'-session'}:{}),...headers},...(body?{body:JSON.stringify(body)}:{})});
try{
 await pg.exec(`CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);CREATE ROLE masterboy_app;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA masterboy_deploy;CREATE SCHEMA masterboy_staff;CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;`);
 await pg.exec(await readFile(new URL('../migrations/20261227000100_jarvis_world.sql',import.meta.url),'utf8'));
 await pg.exec(await readFile(new URL('../migrations/20261227000200_jarvis_world_topic.sql',import.meta.url),'utf8'));
 await pg.exec(await readFile(new URL('../migrations/20261227000300_jarvis_world_topic_diagnostics.sql',import.meta.url),'utf8'));
 await pg.exec(await readFile(new URL('../migrations/20261227000400_jarvis_world_agent_roles.sql',import.meta.url),'utf8'));
 await pg.exec(await readFile(new URL('../migrations/20261227000500_jarvis_world_common_rules.sql',import.meta.url),'utf8'));
 for(const [i,[id,roles]] of [['super',['SUPER_ADMIN']],['admin',['ADMIN']],['craft',['CRAFTSMAN']],['accountant',['ACCOUNTANT']],['restaurant',['RESTAURANT_OWNER']],['rental',['EVENT_OWNER']],['partner',['AD_PARTNER']]].entries()){
  db.users.set(id,{id,phone:'+99555510000'+i,status:'ACTIVE',roles,password:hashPassword('FixturePassword123!'),createdAt:new Date().toISOString()});db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
 }
 for(const role of [null,'admin','craft','accountant','restaurant','rental','partner']){
  assert.ok([401,403].includes((await call('/admin/jarvis-world',role)).status),String(role));
  assert.ok([401,403].includes((await call('/admin/jarvis-world',role,'PUT',{enabled:true,dailyLimit:36})).status),String(role));
  assert.ok([401,403].includes((await call('/admin/jarvis-world',role,'PUT',{topic:'სატესტო თემა'})).status),String(role));
  assert.ok([401,403].includes((await call('/admin/jarvis-world',role,'PUT',{commonRules:'ტესტი'})).status),String(role));
  assert.ok([401,403].includes((await call('/admin/jarvis-world',role,'PUT',{role:{agent:0,trait:'სატესტო როლი'}})).status),String(role));
 }
 let r=await call('/public/jarvis-world');assert.deepEqual(await r.json(),{enabled:false,available:true});assert.equal(r.headers.get('cache-control'),'no-store');
 assert.equal((await call('/admin/jarvis-world','super','PUT',{enabled:true,dailyLimit:121})).status,400);
 r=await call('/admin/jarvis-world','super','PUT',{enabled:true,dailyLimit:36});assert.equal(r.status,200);assert.equal((await r.json()).enabled,true);
 r=await call('/public/jarvis-world');assert.equal(r.status,200);assert.equal((await r.json()).enabled,true);assert.ok(r.headers.get('etag'));
 const tag=r.headers.get('etag');assert.equal((await call('/public/jarvis-world',null,'GET',null,{'If-None-Match':tag})).status,304);
 r=await call('/admin/jarvis-world','super','PUT',{dailyLimit:44});assert.equal(r.status,200);assert.equal((await r.json()).enabled,true);
 for(const topic of [null,12,{},'ა'.repeat(501),'bad <script>','https://example.org'])assert.equal((await call('/admin/jarvis-world','super','PUT',{topic})).status,400);
 r=await call('/admin/jarvis-world','super','PUT',{topic:'  მეცნიერება და განათლება  '});assert.equal(r.status,200);const themed=await r.json();assert.equal(themed.topic,'მეცნიერება და განათლება');assert.equal(themed.dailyLimit,44);assert.equal(themed.enabled,true);
 assert.equal((await (await call('/admin/jarvis-world','super')).json()).topic,'მეცნიერება და განათლება');
 assert.equal('topic' in await (await call('/public/jarvis-world')).json(),false);
 for(const role of [null,{}, {agent:7,trait:'ტესტი'},{agent:-1,trait:'ტესტი'},{agent:0,trait:'ა'.repeat(401)},{agent:'0',trait:'ტესტი'},{agent:0,trait:'<script>'}])assert.equal((await call('/admin/jarvis-world','super','PUT',{role})).status,400);
 r=await call('/admin/jarvis-world','super','PUT',{role:{agent:0,trait:'  მეცნიერების კრიტიკოსი  '}});assert.equal(r.status,200);let roles=await r.json();assert.equal(Object.keys(roles.roles).length,7);assert.equal(roles.roles['0'],'მეცნიერების კრიტიკოსი');assert.equal(roles.topic,'მეცნიერება და განათლება');assert.equal(roles.dailyLimit,44);
 r=await call('/admin/jarvis-world','super','PUT',{role:{agent:4,trait:'ანალიტიკოსი'}});assert.equal(r.status,200);roles=await r.json();assert.equal(Object.keys(roles.roles).length,7);assert.equal(roles.roles['0'],'მეცნიერების კრიტიკოსი');assert.equal(roles.roles['4'],'ანალიტიკოსი');
 assert.equal('roles' in await (await call('/public/jarvis-world')).json(),false);
 assert.match((await (await call('/admin/jarvis-world','super')).json()).commonRules,/ხელოვნურ ინტელექტად/);
 for(const commonRules of [null,12,{},'ა'.repeat(2001),'<script>','https://example.org'])assert.equal((await call('/admin/jarvis-world','super','PUT',{commonRules})).status,400);
 r=await call('/admin/jarvis-world','super','PUT',{commonRules:'  ისაუბრეთ ქართულად  '});assert.equal(r.status,200);
 const common=await r.json();assert.equal(common.commonRules,'ისაუბრეთ ქართულად');assert.equal(common.topic,'მეცნიერება და განათლება');assert.equal(common.dailyLimit,44);assert.deepEqual(common.roles,roles.roles);
 assert.equal((await (await call('/admin/jarvis-world','super')).json()).commonRules,'ისაუბრეთ ქართულად');
 assert.equal('commonRules' in await (await call('/public/jarvis-world')).json(),false);
 r=await call('/admin/jarvis-world','super','PUT',{commonRules:''});assert.equal(r.status,200);assert.equal((await r.json()).commonRules,'');
 r=await call('/admin/jarvis-world','super','PUT',{role:{agent:0,trait:''}});let cleared=(await r.json()).roles;assert.equal(cleared['0'],undefined);assert.equal(cleared['4'],'ანალიტიკოსი');assert.equal(Object.keys(cleared).length,6);


 r=await call('/admin/jarvis-world','super','PUT',{enabled:false});assert.equal(r.status,200);const stopped=await r.json();assert.equal(stopped.enabled,false);assert.equal(stopped.dailyLimit,44);assert.equal(stopped.topic,'მეცნიერება და განათლება');
 assert.deepEqual(await (await call('/public/jarvis-world')).json(),{enabled:false,available:true});
 r=await call('/admin/jarvis-world','super','PUT',{topic:''});assert.equal(r.status,200);assert.equal((await r.json()).topic,'');
 assert.equal((await call('/public/jarvis-world/media/not-a-uuid')).status,404);
 console.log('PASS: actual mounted routes, seven unauthorized actor cases, exclusive mode, validation, public no-store and ETag, no external requests');
}finally{globalThis.fetch=nativeFetch;await new Promise(r=>server.close(r));await pg.close();}
