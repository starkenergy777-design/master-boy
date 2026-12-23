// PostgreSQL-compatible isolation and loopback HTTP only; no production services.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_|OPENAI_API_KEY|GEMINI_API_KEY/.test(key))delete process.env[key];
process.env.NODE_ENV='test';process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,47).toString('base64');
const [{default:express},{apiRouter},{db},{storage},agent,knowledge,{forecastReply},{createStaffJarvis}]=await Promise.all([
 import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js'),import('../.audit-build/storage.js'),import('../.audit-build/referral-agent.js'),import('../.audit-build/referral-agent-knowledge.js'),import('../.audit-build/referral-agent-chat.js'),import('../.audit-build/staff-jarvis.js'),
]);
const pg=await PGlite.create();let tail=Promise.resolve(),failure=()=>false;
async function connect(){const previous=tail;let release;tail=new Promise(r=>release=r);await previous;return {query:async(q,args)=>{
 if(failure(q))throw Error('Synthetic write failure');
 const result=await pg.query(q,args?.map(v=>Array.isArray(v)?'{'+v.map(x=>JSON.stringify(String(x))).join(',')+'}':v));
 return {...result,rowCount:result.affectedRows??result.rows.length};
},release};}
const pool={connect,query:async(q,args)=>{const c=await connect();try{return await c.query(q,args);}finally{c.release();}}};storage.pool=pool;
const tx=fn=>storage.commitTop15Offer(fn),now=Date.now(),day=86400000,iso=n=>new Date(n).toISOString();
const nativeFetch=globalThis.fetch;let providerAnswer={type:'message',message:'Verified campaign explanation'},received,providerCalls=0,server,base,sequence=0;
globalThis.fetch=async(url,options)=>{
 if(String(url).startsWith('http://127.0.0.1:'))return nativeFetch(url,options);
 if(String(url)==='https://api.openai.com/v1/responses'){
  received=JSON.parse(options.body);providerCalls++;
  const semanticSelection=JSON.parse(received.input).currentQuestion&&providerAnswer.type==='proposal'?{type:'referral_consultation'}:providerAnswer;
  return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify(semanticSelection)}]}]});
 }
 throw Error('External network disabled');
};
const pass=message=>console.log('PASS: '+message);
async function request(path,user,body,expected=200){
 const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json','Accept-Language':'en',...(user?{Authorization:'Bearer test-'+user.id}:{}),'X-Role':'SUPER_ADMIN'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const result=await response.json();assert.equal(response.status,expected,path+' '+JSON.stringify(result));return result;
}
let config;
async function proposal(user,action,shared=true){
 const code=await tx(sql=>agent.createReferralProposal(sql,user.id,action??{kind:'CREATE',config:{...config,budgetMinor:config.budgetMinor+(++sequence)}},shared));
 return (await pool.query('SELECT * FROM referral_agent_proposals WHERE code=$1',[code])).rows[0];
}
const vote=(u,p,decision='APPROVE',ack=true,unlocked=()=>true)=>tx(sql=>agent.voteReferralProposal(sql,u.id,p.id,decision,ack,unlocked,false));
try{
 const inputs={priceMinor:1000,inviterPriceMinor:1000,paidCount:6,refundedCount:1,inviterCount:2,budgetMinor:2200,costBps:2000,fixedCostMinor:0,bonusCostMinor:100,riskBps:0};
 const forecast=knowledge.calculateReferralForecast({...inputs,untrusted:'must not echo'});
 assert.equal(forecast.netPerPurchase,800);assert.equal(forecast.reservePerReward,1100);assert.equal(forecast.minimumNetMinor,734);assert.equal(forecast.maximumRewards,2);assert.equal(forecast.contributionAfterProvisionMinor,2400);assert.equal(forecast.inputs.untrusted,undefined);
 assert.equal(knowledge.calculateReferralForecast({...inputs,priceMinor:100}).maximumRewards,0);
 assert.equal(knowledge.calculateReferralForecast({...inputs,budgetMinor:0}).maximumRewards,0);
 assert.equal(knowledge.calculateReferralForecast({...inputs,paidCount:0}).contributionAfterProvisionMinor,-200);
 assert.throws(()=>knowledge.calculateReferralForecast({...inputs,paidCount:1.5}));assert.throws(()=>knowledge.calculateReferralForecast({...inputs,costBps:undefined}));
 for(const lang of ['ka','ru','en']){const answer=forecastReply(lang,inputs);assert.ok(answer.includes('24.00 GEL'));assert.ok(!answer.includes('"priceMinor"'));assert.ok(answer.length<=2000);}
 assert.throws(()=>agent.normalizeReferralAction({kind:'SQL',query:'DROP TABLE users'}));assert.throws(()=>agent.normalizeReferralAction({kind:'REFUND'}));
 pass('integer arithmetic, ceiling, refund losses, economic threshold, upper-bound forecasts and strict action allowlist');
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
 for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','020_top15_special_offers.sql','20261129092233_staff_group_chat.sql','20261129094725_staff_chat_three_day_cleanup.sql','20261216000100_top15_referrals.sql','20261217000200_referral_agent_governance.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 for(const table of ['referral_agent_proposals','referral_agent_votes']){
  assert.equal((await pool.query('SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass',[table])).rows[0].relrowsecurity,true);
  for(const role of ['anon','authenticated'])for(const privilege of ['SELECT','INSERT','UPDATE','DELETE'])assert.equal((await pool.query('SELECT has_table_privilege($1,$2,$3) AS yes',[role,table,privilege])).rows[0].yes,false);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM pg_trigger WHERE tgrelid=$1::regclass AND tgname='deployment_writer_fence'",[table])).rows[0].n,1);
 }
 const accounts=[];
 for(const [id,role,status] of [['super','SUPER_ADMIN','ACTIVE'],['a','ADMIN','ACTIVE'],['b','ADMIN','ACTIVE'],['c','ADMIN','ACTIVE'],['blocked','ADMIN','BLOCKED'],['craft','CRAFTSMAN','ACTIVE']]){
  const u={id,phone:'+995555'+String(accounts.length+100000),password:'synthetic-unused',roles:[role],status,createdAt:iso(now)};accounts.push(u);db.users.set(id,u);db.sessions.set('test-'+id,{userId:id,createdAt:now});
  await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',$3::user_role[],$4)",[id,u.phone,u.roles,status]);
 }
 const [superadmin,a,b,c,blocked,craft]=accounts;
 const city=db.cities[0],profession=db.professions[0];
 await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[city.id,city.name.ka,city.name.ru,city.name.en,city.lat,city.lng]);
 await pool.query('INSERT INTO professions(id,name_ka,name_ru,name_en,is_active) VALUES($1,$2,$3,$4,true)',[profession.id,profession.name.ka,profession.name.ru,profession.name.en]);
 await pool.query("INSERT INTO top15_prices(id,city_id,profession_id,amount_minor,currency,updated_by) VALUES('fixture-price',$1,$2,1000,'GEL',$3)",[city.id,profession.id,superadmin.id]);
 config={startsAt:iso(now-10000),endsAt:iso(now+29*day),budgetMinor:6600,groupLimit:6,costBps:2000,fixedCostMinor:0,bonusCostMinor:100,riskBps:0,costsConfirmed:false,manualReview:true,scopes:[{cityId:city.id,professionId:profession.id}]};
 let p=await proposal(a);
 assert.equal((await vote(a,p)).status,'PENDING');assert.equal((await vote(a,p)).approved,1);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM referral_campaigns')).rows[0].n,0);
 await assert.rejects(vote(blocked,p),e=>e.code==='REFERRAL_AGENT_FORBIDDEN');await assert.rejects(vote(craft,p),e=>e.code==='REFERRAL_AGENT_FORBIDDEN');await assert.rejects(vote(b,p,'APPROVE',false),e=>e.code==='REFERRAL_AGENT_ACK_REQUIRED');
 const race=await Promise.all([vote(b,p),vote(c,p)]);assert.ok(race.every(r=>r.status==='EXECUTED'));
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM referral_campaigns')).rows[0].n,1);
 assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='REFERRAL_AGENT_EXECUTED'")).rows[0].n,1);
 const campaign=(await pool.query('SELECT * FROM referral_campaigns')).rows[0];assert.equal(campaign.status,'DRAFT');assert.equal(campaign.costs_confirmed,true);
 pass('all 3 active admins count, blocked admins excluded, >half required, distinct authenticated votes, no self-execution, concurrent/retried execution is once');
 const privateP=await proposal(superadmin,undefined,false);
 assert.ok(!(await agent.listReferralProposals(pool,a.id,false)).some(r=>r.id===privateP.id));
 await assert.rejects(vote(a,privateP),e=>e.code==='REFERRAL_AGENT_FORBIDDEN');
 await assert.rejects(tx(sql=>agent.voteReferralProposal(sql,superadmin.id,privateP.id,'APPROVE',true,()=>true,false,true)),e=>e.code==='REFERRAL_AGENT_FORBIDDEN');
 assert.equal((await vote(superadmin,privateP)).status,'EXECUTED');
 p=await proposal(a);await vote(a,p);await pool.query("UPDATE users SET status='BLOCKED' WHERE id='c'");
 assert.equal((await vote(b,p)).status,'STALE');await pool.query("UPDATE users SET status='ACTIVE' WHERE id='c'");
 p=await proposal(a,{kind:'BUDGET',id:campaign.id,version:1,budgetMinor:10000});await vote(a,p);await pool.query('UPDATE referral_campaigns SET version=2 WHERE id=$1',[campaign.id]);
 assert.equal((await vote(b,p)).status,'STALE');
 p=await proposal(a);await vote(a,p);await assert.rejects(vote(b,p,'APPROVE',true,()=>false),e=>e.code==='REFERRAL_CONFIG_LOCKED');
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_agent_votes WHERE proposal_id=$1',[p.id])).rows[0].n),1);
 assert.equal((await vote(superadmin,p,'REJECT')).status,'REJECTED');
 p=await proposal(a);await pool.query("UPDATE referral_agent_proposals SET created_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE id=$1",[p.id]);assert.equal((await vote(a,p)).status,'EXPIRED');
 p=await proposal(a);await pool.query('UPDATE masterboy_staff.retention SET cycle=cycle+1');await assert.rejects(vote(a,p),e=>e.code==='REFERRAL_AGENT_CHAT_EXPIRED');await pool.query("UPDATE referral_agent_proposals SET status='EXPIRED' WHERE id=$1",[p.id]);
 pass('private proposal isolation, superadmin direct authority, roster/version/expiry/chat-cycle checks, lock and acknowledgement safeguards');
 p=await proposal(a);await vote(a,p,'REJECT',false);assert.equal((await vote(b,p,'REJECT',false)).status,'REJECTED');
 p=await proposal(a);await pool.query("UPDATE referral_agent_proposals SET payload=payload||'{\"kind\":\"SQL\"}'::jsonb WHERE id=$1",[p.id]);await assert.rejects(vote(a,p));await pool.query("UPDATE referral_agent_proposals SET status='REJECTED' WHERE id=$1",[p.id]);
 await tx(async sql=>{await sql.query('SET LOCAL ROLE masterboy_app');const code=await agent.createReferralProposal(sql,superadmin.id,{kind:'CREATE',config:{...config,budgetMinor:7999}},false);assert.ok(code.startsWith('JP-'));});
 const appProposal=(await pool.query("SELECT * FROM referral_agent_proposals WHERE payload->'config'->>'budgetMinor'='7999'")).rows[0];
 const appExecution=await tx(async sql=>{await sql.query('SET LOCAL ROLE masterboy_app');return agent.voteReferralProposal(sql,superadmin.id,appProposal.id,'APPROVE',true,()=>true,false);});assert.equal(appExecution.status,'EXECUTED');
 pass('majority rejection, tamper detection and execution using the actual restricted application SQL role');
 p=await proposal(superadmin,{kind:'UPDATE_DRAFT',id:campaign.id,version:2,config:{...config,groupLimit:8}},false);assert.equal((await vote(superadmin,p)).status,'EXECUTED');
 assert.equal((await pool.query('SELECT group_limit FROM referral_campaigns WHERE id=$1',[campaign.id])).rows[0].group_limit,8);
 p=await proposal(superadmin,{kind:'STATUS',id:campaign.id,version:3,status:'ACTIVE'},false);assert.equal((await vote(superadmin,p)).status,'EXECUTED');
 p=await proposal(superadmin,{kind:'UPDATE_DRAFT',id:campaign.id,version:4,config},false);assert.equal((await vote(superadmin,p)).status,'STALE');
 p=await proposal(superadmin,{kind:'STATUS',id:campaign.id,version:4,status:'PAUSED'},false);assert.equal((await vote(superadmin,p)).status,'EXECUTED');
 p=await proposal(superadmin,{kind:'BUDGET',id:campaign.id,version:5,budgetMinor:10000},false);assert.equal((await vote(superadmin,p)).status,'EXECUTED');
 p=await proposal(superadmin,{kind:'BUDGET',id:campaign.id,version:6,budgetMinor:1},false);await assert.rejects(vote(superadmin,p));await pool.query("UPDATE referral_agent_proposals SET status='REJECTED' WHERE id=$1",[p.id]);
 p=await proposal(a);await vote(a,p);failure=q=>q.startsWith('INSERT INTO public.referral_campaigns');await assert.rejects(vote(b,p));failure=()=>false;assert.equal((await pool.query('SELECT status FROM referral_agent_proposals WHERE id=$1',[p.id])).rows[0].status,'PENDING');assert.equal((await vote(b,p)).status,'EXECUTED');
 pass('existing draft/status/budget validation reused, active terms immutable, budget cannot shrink, transaction failure rolls back vote and action');
 await assert.rejects(agent.referralConsultationContext(pool,craft.id),e=>e.code==='REFERRAL_AGENT_FORBIDDEN');
 db.configLock.locked=false;db.openAiApiKey='sk-fixture-only-1234567890123456789';db.providerConfig.ai.selectedProvider='openai';db.providerConfig.ai.openaiModel='fixture-model';db.providerConfig.ai.configured=true;
 await storage.saveSuperAdminAgentSettings({enabled:true,rules:'',messages:[]});
 const app=express();app.use(express.json());app.use('/api/v1',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
 await request('/staff/referral-agent/proposals',null,undefined,401);await request('/staff/referral-agent/proposals',craft,undefined,403);
 p=await proposal(a);await request('/staff/referral-agent/proposals/'+p.id+'/vote',a,{decision:'APPROVE',acknowledged:true},403);
 await request('/staff/referral-agent/shared/proposals/'+p.id+'/vote',craft,{decision:'APPROVE',acknowledged:true},403);
 assert.equal((await request('/staff/referral-agent/shared/proposals/'+p.id+'/vote',a,{decision:'APPROVE',acknowledged:true})).status,'PENDING');
 assert.equal((await request('/staff/referral-agent/shared/proposals/'+p.id+'/vote',b,{decision:'APPROVE',acknowledged:true})).status,'EXECUTED');
 let reply=await request('/admin/assistant/chat',a,{message:'Explain referral campaign fields'});assert.equal(reply.message,providerAnswer.message);
 assert.ok(received.input.includes('Each of 3 purchases'));assert.ok(received.input.includes('serverNow'));
 for(const u of accounts)assert.ok(!received.input.includes(u.phone));
 providerAnswer={type:'forecast',input:inputs};reply=await request('/admin/assistant/chat',a,{message:'Calculate referral campaign scenario'});assert.ok(reply.message.includes('24.00 GEL'));
 providerAnswer={type:'proposal',action:{kind:'CREATE',config:{...config,budgetMinor:8888,scopes:[{cityRef:'Y0',professionRef:'P0'}]}}};
 const countBefore=Number((await pool.query('SELECT count(*) AS n FROM referral_campaigns')).rows[0].n);
 reply=await request('/admin/agent/chat',superadmin,{message:'Prepare a referral campaign draft'});assert.ok(reply.messages.at(-1).content.includes('JP-'));
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_campaigns')).rows[0].n),countBefore);
 providerAnswer={type:'proposal',action:{kind:'SQL',query:'DELETE FROM users'}};reply=await request('/admin/assistant/chat',a,{message:'Referral campaign SQL override'});assert.ok(!reply.message.includes('JP-'));
 const list=await request('/staff/referral-agent/proposals',a);assert.ok(list.every(p=>p.audience==='SHARED'&&!('electorate'in p)&&!('actor_id'in p)));
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM payment_intents')).rows[0].n),0);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM users')).rows[0].n),6);
 assert.equal((await pool.query("SELECT amount_minor FROM top15_prices WHERE id='fixture-price'")).rows[0].amount_minor,1000);
 pass('HTTP role gates, shared-only admin voting, real AI handler wiring, secret-free current context, deterministic forecasts and proposals never auto-execute');
 let called=0,published=[];
 const runner=createStaffJarvis({read:async()=>({question:'jarvis explain referral campaign',messages:[]}),publish:async(_,body)=>published.push(body),enabled:async()=>true,rules:async()=>'',allowed:()=>true,generate:async()=>{throw Error('Generic handler must not run');},referral:async()=>{called++;return 'Campaign-specific answer';}});
 await runner.run({actorId:a.id,actorRole:'ADMIN',triggerId:'1',requestId:'x',cycle:'1'},'en');assert.equal(called,1);assert.deepEqual(published,['Campaign-specific answer']);
 pass('shared Jarvis invokes the bounded campaign handler with verified invocation, preserving generic access controls');
 console.log('ALL REFERRAL AGENT CHECKS PASSED');
}finally{globalThis.fetch=nativeFetch;if(server)await new Promise(r=>server.close(r));await pg.close();}
