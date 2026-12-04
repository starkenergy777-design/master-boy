import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
process.env.NODE_ENV='test';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|GEMINI_API_KEY|OPENAI_API_KEY/.test(key))delete process.env[key];
const [{default:express},{apiRouter},{db},{storage},{invokesJarvis,jarvisHistory,createStaffJarvis},{StaffChatAccessError}]=await Promise.all([
  import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js'),import('../.audit-build/storage.js'),import('../.audit-build/staff-jarvis.js'),import('../.audit-build/staff-chat.js'),
]);
for(const name of ['ჯარვის','jarvis','ჯარვი','ჯარ','jar','JARVIS','@jarvis, პასუხი'])assert.equal(invokesJarvis(name),true);
for(const name of ['ajar','jarvis2','jarring','ჯარის','გამარჯობა'])assert.equal(invokesJarvis(name),false);
const pg=await PGlite.create();let tail=Promise.resolve();
async function connect(){const previous=tail;let release;tail=new Promise(resolve=>release=resolve);await previous;return {query:async(sql,args)=>{const result=await pg.query(sql,args);return {...result,rowCount:result.affectedRows??result.rows.length};},release};}
const pool={connect,query:async(sql,args)=>{const client=await connect();try{return await client.query(sql,args);}finally{client.release();}}};storage.pool=pool;
const originalFetch=globalThis.fetch;let received=[],failAI=false,hold,entered;
globalThis.fetch=async(url,options)=>{
  if(String(url)==='https://api.openai.com/v1/responses'){
    received.push(JSON.parse(options.body));if(hold){entered();await hold;}
    if(failAI)return new Response(JSON.stringify({error:{message:'Fixture temporary outage'}}),{status:503});
    return new Response(JSON.stringify({output:[{content:[{type:'output_text',text:JSON.stringify({type:'message',message:'ჯგუფის განხილვის პასუხი. '+people[1].phone+' GE00BG0000000000000002'})}]}]}),{status:200});
  }return originalFetch(url,options);
};
const people=[{id:'jarvis-super',phone:'+995555110011',roles:['SUPER_ADMIN']},{id:'jarvis-admin',phone:'+995555220022',roles:['ADMIN']},{id:'jarvis-other',phone:'+995555330033',roles:['ADMIN']},{id:'jarvis-craft',phone:'+995555440044',roles:['CRAFTSMAN']}];
let server,origin;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function post(user,body,requestId=randomUUID(),extras={}){const response=await originalFetch(origin+'/admin/staff-chat',{method:'POST',headers:{Authorization:'Bearer jarvis-token-'+user,'Content-Type':'application/json','X-Role':'SUPER_ADMIN'},body:JSON.stringify({body,requestId,...extras})});return {status:response.status,data:await response.json(),requestId};}
async function bot(requestId){for(let attempt=0;attempt<300;attempt++){const result=await pool.query("SELECT * FROM masterboy_staff.messages WHERE sender_name='jarvis' AND request_id=$1",[requestId]);if(result.rows[0])return result.rows[0];await pause(10);}throw Error('Jarvis reply not received');}
async function source(body){const window=await storage.cleanupStaffChat();const requestId=randomUUID();const saved=await storage.writeStaffChat(people[0].id,body,requestId);return {actorId:people[0].id,triggerId:saved.id,requestId,cycle:window.cycle};}
try{
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  db.users.clear();db.sessions.clear();db.craftsmen.clear();
  for(const person of people){await pg.query("INSERT INTO users(id,phone,password_hash,roles) VALUES($1,$2,'fixture-hash',$3::user_role[])",[person.id,person.phone,'{'+person.roles.join(',')+'}']);db.users.set(person.id,{...person,status:'ACTIVE',createdAt:new Date().toISOString()});db.sessions.set('jarvis-token-'+person.id,{userId:person.id,createdAt:Date.now()});}
  for(const file of ['20261129092233_staff_group_chat.sql','20261129094725_staff_chat_three_day_cleanup.sql','20261203095920_jarvis_staff_chat_author.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  const originalUsers=JSON.stringify((await pg.query('SELECT * FROM users ORDER BY id')).rows);
  db.openAiApiKey='sk-FIXTURE-JARVIS-12345678901234567890';db.providerConfig.ai.selectedProvider='openai';db.providerConfig.ai.openaiModel='fixture-model';db.providerConfig.ai.configured=true;
  await storage.saveSuperAdminAgentSettings({enabled:true,rules:'',messages:[]});
  const app=express();app.use(express.json());app.use('/api/v1',apiRouter);server=app.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  for(const word of ['ჯარვის','jarvis','ჯარვი','ჯარ','jar']){const saved=await post(people[1].id,word,randomUUID(),{senderName:'Master boy',roles:['SUPER_ADMIN']});assert.equal(saved.status,201);assert.notEqual(saved.data.senderName,'Master boy');}
  await pause(30);assert.equal(received.length,0);
  assert.equal((await post(people[3].id,'jarvis')).status,403);
  console.log('PASS: all five triggers are whole words; forged roles/names and ordinary administrators cannot invoke jarvis');
  const code=(await pool.query('SELECT code FROM masterboy_staff.aliases WHERE user_id=$1',[people[1].id])).rows[0].code;
  for(let index=0;index<60;index++)await pool.query('INSERT INTO masterboy_staff.messages(sender_name,request_id,body) VALUES($1,$2,$3)',[code,randomUUID(),'history-marker-'+index]);
  let release;hold=new Promise(resolve=>release=resolve);const reached=new Promise(resolve=>entered=resolve);
  const key=randomUUID();const posted=await post(people[0].id,'jarvis, შეაჯამე მიმდინარე განხილვა',key);assert.equal(posted.status,201);await reached;
  const duplicate=await post(people[0].id,'jarvis, შეაჯამე მიმდინარე განხილვა',key);assert.equal(duplicate.data.id,posted.data.id);assert.equal(received.length,1);
  release();hold=null;const reply=await bot(key);assert.equal(reply.sender_name,'jarvis');assert.ok(!reply.body.includes(people[1].phone));assert.ok(!reply.body.includes('GE00BG0000000000000002'));
  const input=JSON.parse(received[0].input);assert.equal(input.registrationGuidance.registration.listingDurationDays,180);assert.equal(input.verifiedCaller.role,'SUPER_ADMIN');assert.ok(input.currentDiscussion.messages.length>50);assert.ok(input.currentDiscussion.messages.some(message=>message.body==='history-marker-0'));assert.equal(input.sharedApplicationRecords.sessions,undefined);assert.equal(input.sharedApplicationRecords.audit,undefined);
  await post(people[0].id,'jarvis, შეაჯამე მიმდინარე განხილვა',key);await pause(50);assert.equal(received.length,1);assert.equal((await pool.query("SELECT count(*)::int AS total FROM masterboy_staff.messages WHERE sender_name='jarvis' AND request_id=$1",[key])).rows[0].total,1);
  console.log('PASS: superadmin invocation reads more than the visible 50 messages; human sending is confirmed before AI finishes and retries produce one response');
  for(const word of ['ჯარვის','ჯარვი','ჯარ','jar']){const saved=await post(people[0].id,word+', უპასუხე');await bot(saved.requestId);}
  failAI=true;const failed=await post(people[0].id,'jarvis, fixture failure');assert.equal(failed.status,201);assert.ok((await bot(failed.requestId)).body.includes('ამჯერად პასუხი ვერ მოვამზადე'));failAI=false;
  assert.equal((await post(people[1].id,'Normal discussion still works')).status,201);
  assert.equal((await storage.loadSuperAdminAgentSettings()).messages.length,0,'group history must never be copied to the private seven-day agent chat');
  console.log('PASS: every alias invokes the selected AI; provider failure does not fail ordinary chat and no group transcript is stored in private AI history');
  const revoked=await source('jarvis, revocation test');assert.ok(await storage.readJarvisConversation(revoked));await pool.query("UPDATE users SET status='BLOCKED' WHERE id=$1",[people[0].id]);await assert.rejects(storage.writeJarvisReply(revoked,'must not be saved'),StaffChatAccessError);await pool.query("UPDATE users SET status='ACTIVE' WHERE id=$1",[people[0].id]);
  const large={question:'jarvis, summarize everything',messages:Array.from({length:100},(_,index)=>({id:String(index+1),senderName:code,body:'large-marker-'+index+' '+ 'x'.repeat(1900),createdAt:new Date().toISOString()}))};const chunks=[];
  const compressed=await jarvisHistory(large,async(input)=>{chunks.push(input);return JSON.stringify({type:'message',message:'Safe summary'});},'en');assert.equal(compressed.allMessagesRead,100);for(let index=0;index<100;index++)assert.ok(chunks.some(input=>input.includes('large-marker-'+index+' ')));
  const expired=await source('jarvis, expired cycle');const service=createStaffJarvis({read:input=>storage.readJarvisConversation(input),publish:(input,body)=>storage.writeJarvisReply(input,body),enabled:async()=>true,rules:async()=>'',allowed:()=>true,generate:async()=>{await pool.query("UPDATE masterboy_staff.retention SET reset_at=clock_timestamp()-interval '1 second'");await storage.cleanupStaffChat();return JSON.stringify({type:'message',message:'Expired response'});}});await service.run(expired,'en');
  assert.equal((await pool.query('SELECT count(*)::int AS total FROM masterboy_staff.messages')).rows[0].total,0);
  assert.equal(JSON.stringify((await pg.query('SELECT * FROM users ORDER BY id')).rows),originalUsers);
  console.log('PASS: full large-room chunking, current persisted role checks and 72-hour cleanup prevent expired replies from resurrecting cleared discussion');
  for(const role of ['anon','authenticated'])assert.equal((await pg.query("SELECT has_table_privilege($1,'masterboy_staff.messages','INSERT') AS allowed",[role])).rows[0].allowed,false);
  console.log('ALL STAFF JARVIS CHECKS PASSED');
}finally{globalThis.fetch=originalFetch;if(server){server.close();server.closeAllConnections?.();}storage.pool=null;await pg.close();}
