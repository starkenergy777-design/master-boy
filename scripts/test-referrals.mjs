// Isolated PostgreSQL-compatible database and loopback HTTP. No real bank, SMS, AI or production database.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';delete process.env.PAYMENTS_SIMULATION;
process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,47).toString('base64');
const [{default:express},{apiRouter},{db},{storage},ref,terms]=await Promise.all([
 import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js'),import('../.audit-build/storage.js'),import('../.audit-build/referrals.js'),import('../.audit-build/financial.js')
]);
const pg=await PGlite.create();let tail=Promise.resolve(),failSql=()=>false;
async function connect(){const previous=tail;let release;tail=new Promise(r=>release=r);await previous;return {query:async(sql,args)=>{
 if(failSql(sql,args))throw Error('Synthetic referral transaction failure');
 const values=args?.map(v=>Array.isArray(v)?'{'+v.map(x=>JSON.stringify(String(x))).join(',')+'}':v);
 const result=await pg.query(sql,values);return {...result,rowCount:result.affectedRows??result.rows.length};
},release};}
const pool={connect,query:async(q,args)=>{const c=await connect();try{return await c.query(q,args);}finally{c.release();}}};
storage.pool=pool;
const nativeFetch=globalThis.fetch;let externalCalls=0;
globalThis.fetch=(url,options)=>{if(String(url).startsWith('http://127.0.0.1:'))return nativeFetch(url,options);externalCalls++;throw Error('External calls disabled');};
let server,base,counter=0,serial=0;
const now=Date.now(),day=86400000,iso=t=>new Date(t).toISOString();
const pass=message=>console.log('PASS: '+message);
async function request(path,body,{user,expected=200,method=body===undefined?'GET':'POST'}={}){
 const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json','X-Forwarded-For':`127.${++counter%240}.2.${counter%240+1}`,...(user?{Authorization:'Bearer token-'+user.id}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const value=await r.json();assert.equal(r.status,expected,path+' '+JSON.stringify(value));return value;
}
const transaction=fn=>storage.commitTop15Offer(fn);
function memoryUser(id,role='CRAFTSMAN',phone){const user={id,phone:phone||'+995555'+String(++serial).padStart(6,'0'),password:'synthetic-unused-hash',roles:[role],status:'ACTIVE',createdAt:iso(now-10*day)};db.users.set(id,user);db.sessions.set('token-'+id,{userId:id,createdAt:Date.now()});return user;}
async function person(label,{member=false,phone}={}){
 const user=memoryUser('user-'+label,'CRAFTSMAN',phone),c={id:'craft-'+label,userId:user.id,name:'Fixture '+label,phone:user.phone,status:'ACTIVE',cityId:city,professionId:profession,description:'',phoneVisible:true,photos:[],workingHours:{},bankAccount:null,createdAt:iso(now-10*day),updatedAt:iso(now)};
 const listing={id:'list-'+label,craftsmanId:c.id,cityId:city,professionId:profession,status:'ACTIVE',startsAt:iso(now-10*day),expiresAt:iso(now+200*day),createdAt:iso(now-10*day),updatedAt:iso(now)};
 await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',ARRAY['CRAFTSMAN']::user_role[],'ACTIVE')",[user.id,user.phone]);
 await pool.query("INSERT INTO craftsmen(id,user_id,name,phone,city_id,profession_id,status) VALUES($1,$2,$3,$4,$5,$6,'ACTIVE')",[c.id,user.id,c.name,user.phone,city,profession]);
 await pool.query("INSERT INTO craftsman_listings(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6)",[listing.id,c.id,city,profession,listing.startsAt,listing.expiresAt]);
 db.craftsmen.set(c.id,c);db.craftsmanListings.set(c.id,listing);
 if(member){const m={id:'member-'+label,craftsmanId:c.id,cityId:city,professionId:profession,status:'ACTIVE',startsAt:iso(now-10*day),expiresAt:iso(now+20*day)};await pool.query("INSERT INTO top15_memberships(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6)",[m.id,c.id,city,profession,m.startsAt,m.expiresAt]);db.top15Memberships.set(m.id,m);}
 return {user,c,listing};
}
let city,profession,otherProfession,admin,ordinaryAdmin;
async function paid(p,{amount=1000,environment='live',needsReview=false,offer=null,age=8,member=true}={}){
 const id='receipt-'+(++serial),start=iso(now-age*day),end=iso(now+(30-age)*day);
 const intent={id,craftsmanId:p.c.id,reservationId:'',providerId:'prov-bog',amountMinor:amount,currency:'GEL',idempotencyKey:id,status:'PENDING',createdAt:start,productType:'TOP15',providerCheckout:{kind:'TOP15',environment,needsReview,specialOffer:offer}};
 await storage.saveBogPayment(intent,{},()=>db.paymentIntents.set(id,intent));
 const success={...intent,status:'SUCCEEDED',bankPaymentId:'bank-'+id,serviceStartsAt:start,serviceEndsAt:end};
 const m={id:'member-'+id,craftsmanId:p.c.id,cityId:city,professionId:profession,status:'ACTIVE',startsAt:start,expiresAt:end,specialOffer:offer};
 await storage.saveBogPayment(success,member?{membership:m}:{},()=>{db.paymentIntents.set(id,success);if(member)db.top15Memberships.set(m.id,m);});
 return {intent:success,m};
}
async function bindFixture(code,label){
 const p=await person(label);p.c.createdAt=iso(Date.now());await transaction(sql=>ref.bindRegistrationReferral(sql,p.user,p.c,{code,phoneVerified:true}));await pool.query("UPDATE referral_bindings SET accepted_at=now()-interval '10 days' WHERE craftsman_id=$1",[p.c.id]);return p;
}
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
 for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','020_top15_special_offers.sql','20261216000100_top15_referrals.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const tables=(await pool.query("SELECT relname,relrowsecurity FROM pg_class WHERE relname IN ('referral_campaigns','referral_groups','referral_bindings','referral_events','referral_conversions')")).rows;assert.equal(tables.length,5);assert.ok(tables.every(t=>t.relrowsecurity));
 for(const table of tables){assert.equal((await pool.query("SELECT has_table_privilege('anon',$1,'SELECT') AS allowed",[table.relname])).rows[0].allowed,false);assert.equal((await pool.query("SELECT has_table_privilege('authenticated',$1,'UPDATE') AS allowed",[table.relname])).rows[0].allowed,false);}
 assert.equal(Number((await pool.query("SELECT count(*) AS n FROM pg_trigger WHERE tgname='deployment_writer_fence' AND tgrelid IN (SELECT oid FROM pg_class WHERE relname LIKE 'referral_%')")).rows[0].n),5);
 assert.equal((await pool.query("SELECT prosecdef FROM pg_proc WHERE proname='capture_referral_receipt'")).rows[0].prosecdef,false);
 pass('additive migration, RLS and denied public/client grants');
 city=db.cities[0].id;profession=db.professions[0].id;otherProfession=db.professions[1].id;
 const ci=db.cities[0];await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[ci.id,ci.name.ka,ci.name.ru,ci.name.en,ci.lat,ci.lng]);
 for(const p of db.professions.slice(0,2))await pool.query('INSERT INTO professions(id,name_ka,name_ru,name_en,is_active) VALUES($1,$2,$3,$4,true)',[p.id,p.name.ka,p.name.ru,p.name.en]);
 admin=memoryUser('super','SUPER_ADMIN');ordinaryAdmin=memoryUser('ordinary-admin','ADMIN');
 for(const u of [admin,ordinaryAdmin])await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',$3::user_role[],'ACTIVE')",[u.id,u.phone,u.roles]);
 for(const [id,amount] of [[profession,1000],[otherProfession,100]]){await pool.query("INSERT INTO top15_prices(id,city_id,profession_id,amount_minor,currency,updated_by) VALUES($1,$2,$3,$4,'GEL',$5)",[city+':'+id,city,id,amount,admin.id]);db.top15Prices.set(city+':'+id,{cityId:city,professionId:id,amountMinor:amount,currency:'GEL'});}
 await pool.query("INSERT INTO system_config(id,standard_listing_price_minor) VALUES('global_config',0)");
 db.listingPrice.amountMinor=0;db.listingPrice.currency='GEL';db.configLock.locked=false;
 const app=express();app.use(express.json());app.use('/api/v1',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
 await request('/admin/top15/referrals',undefined,{expected:401});await request('/admin/top15/referrals',undefined,{user:ordinaryAdmin,expected:403});
 assert.equal((await request('/public/referral-campaign')).active,false);
 const config={startsAt:iso(now-day/1440),endsAt:iso(now+29*day),budgetMinor:6600,groupLimit:6,costBps:2000,fixedCostMinor:0,bonusCostMinor:100,riskBps:0,costsConfirmed:true,manualReview:true,scopes:[{cityId:city,professionId:profession},{cityId:city,professionId:otherProfession}]};
 assert.throws(()=>ref.validateReferralCampaign({...config,costBps:-1}));assert.equal(ref.rewardReserve(1000,config),1100);assert.equal(ref.contribution(1000,config),800);
 const created=await request('/admin/top15/referrals',config,{user:admin,expected:201});
 const status=async(id,state)=>{const c=(await request('/admin/top15/referrals',undefined,{user:admin})).campaigns.find(c=>c.id===id);return request('/admin/top15/referrals/'+id+'/status',{version:c.version,status:state},{user:admin,method:'PATCH'});};
 await status(created.id,'ACTIVE');
 const inviter=await person('inviter',{member:true}),owner2=await person('owner2',{member:true}),owner3=await person('owner3',{member:true});
 await request('/craftsmen/me/referrals/join',{accepted:true,termsVersion:'wrong'},{user:inviter.user,expected:422});
 const join=await request('/craftsmen/me/referrals/join',{accepted:true,termsVersion:'master-boy-referrals-v2'},{user:inviter.user});
 assert.equal(join.code.length,8);assert.equal(join.minimumNetMinor,734);assert.equal(join.eligibleCategories.length,1);
 await request('/craftsmen/me/referrals/join',{accepted:true,termsVersion:'master-boy-referrals-v2'},{user:inviter.user});
 assert.equal((await pool.query('SELECT committed_minor FROM referral_campaigns WHERE id=$1',[created.id])).rows[0].committed_minor,1100);
 const preview=await request('/public/referrals/'+join.code+'?lang=ru');assert.ok(preview.eligibleCategories[0].cityName);assert.ok(!JSON.stringify(preview).includes(inviter.user.phone));
 pass('roles, draft-by-default, exact economic threshold, funded join, idempotency, price-band exclusion and private public preview');
 const fields=label=>({phone:'+995555'+String(++serial).padStart(6,'0'),password:'Synthetic password 123',name:'Nickname '+label,cityId:city,professionId:profession,photos:[],phoneVisible:true,workingHours:{},referralCode:join.code,paid:false,registrationTermsAccepted:true,top15TermsAccepted:false,financialTermsVersion:terms.FINANCIAL_TERMS_VERSION});
 const first=fields('standard');await request('/auth/craftsman/register',first,{expected:201});
 const prepared=await request('/auth/craftsman/guided/prepare',{cityId:city,professionId:profession});
 const second=fields('guided');
 const gr=await fetch(base+'/auth/craftsman/register',{method:'POST',headers:{'Content-Type':'application/json','X-Master-Boy-Registration':prepared.token,'X-Forwarded-For':'127.7.7.7'},body:JSON.stringify(second)});assert.equal(gr.status,201,JSON.stringify(await gr.json()));
 const third=fields('standard2');await request('/auth/craftsman/register',third,{expected:201});
 const people=[first,second,third].map(data=>{const user=[...db.users.values()].find(u=>u.phone===data.phone),c=[...db.craftsmen.values()].find(c=>c.userId===user.id);db.sessions.set('token-'+user.id,{userId:user.id,createdAt:Date.now()});return {user,c};});
 assert.equal(Number((await pool.query("SELECT count(*) AS n FROM referral_bindings WHERE status='REGISTERED'")).rows[0].n),3);
 assert.ok((await pool.query('SELECT phone_verified FROM referral_bindings')).rows.every(b=>!b.phone_verified));
 await pool.query("UPDATE referral_bindings SET accepted_at=now()-interval '10 days',deadline=now()+interval '170 days'");
 const self=await person('self');await assert.rejects(transaction(sql=>ref.bindRegistrationReferral(sql,inviter.user,{...inviter.c,createdAt:iso(Date.now())},{code:join.code,phoneVerified:true})),e=>e.code==='REFERRAL_SELF_INVITE');
 pass('standard and Jarvis registrations share atomic immutable attribution; disabled SMS never fabricates verification; self-referral rejected');
 await paid(people[0],{amount:0,age:9});
 const receipts=[];for(const p of people)receipts.push(await paid(p));
 await transaction(ref.processReferralEvents);await transaction(ref.processReferralEvents);
 let summary=await request('/craftsmen/me/referrals',undefined,{user:inviter.user});assert.equal(summary.progress,0);assert.equal(summary.pending,3);
 let reviews=(await request('/admin/top15/referrals',undefined,{user:admin})).reviews;assert.equal(reviews.length,3);
 await request('/admin/top15/referrals/identity/'+reviews[0].id,{confirmed:true,note:'Spoofed ordinary administrator claim'},{user:ordinaryAdmin,expected:403});
 for(const review of reviews.slice(0,2))await request('/admin/top15/referrals/identity/'+review.id,{confirmed:true,note:'Synthetic personally verified fixture phone'},{user:admin});
 failSql=(q,args)=>q.includes('INSERT INTO public.audit_logs')&&args?.[2]==='REFERRAL_REWARD_EARNED';
 await request('/admin/top15/referrals/identity/'+reviews[2].id,{confirmed:true,note:'Synthetic personally verified fixture phone'},{user:admin,expected:503});failSql=()=>false;
 assert.equal((await request('/craftsmen/me/referrals',undefined,{user:inviter.user})).status,'RESERVED');
 await request('/admin/top15/referrals/identity/'+reviews[2].id,{confirmed:true,note:'Synthetic personally verified fixture phone'},{user:admin});
 summary=await request('/craftsmen/me/referrals',undefined,{user:inviter.user});assert.equal(summary.status,'AVAILABLE');assert.equal(summary.progress,3);
 await transaction(ref.processReferralEvents);assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_conversions')).rows[0].n),3);
 pass('free then first paid activation qualifies; 7-day maturity, manual identity review, durable events, duplicate receipt replay and reward-issuance rollback');
 const before=await pool.query('SELECT expires_at FROM top15_memberships WHERE id=$1',['member-inviter']),listingBefore=await pool.query('SELECT expires_at FROM craftsman_listings WHERE craftsman_id=$1',[inviter.c.id]);
 await request('/craftsmen/me/referrals/'+summary.rewardId+'/use',{}, {user:owner2.user,expected:404});
 await pool.query('UPDATE craftsman_listings SET expires_at=$2 WHERE craftsman_id=$1',[inviter.c.id,iso(Date.parse(stamp(before.rows[0].expires_at))+29*day)]);
 const short=await request('/craftsmen/me/referrals/'+summary.rewardId+'/use',{}, {user:inviter.user,expected:409});assert.equal(short.code,'REFERRAL_LISTING_TOO_SHORT');
 await pool.query('UPDATE craftsman_listings SET expires_at=$2 WHERE craftsman_id=$1',[inviter.c.id,listingBefore.rows[0].expires_at]);
 failSql=q=>q.includes("UPDATE public.referral_groups SET status='USED'");
 await request('/craftsmen/me/referrals/'+summary.rewardId+'/use',{}, {user:inviter.user,expected:503});failSql=()=>false;
 assert.equal(stamp((await pool.query('SELECT expires_at FROM top15_memberships WHERE id=$1',['member-inviter'])).rows[0].expires_at),stamp(before.rows[0].expires_at));
 const uses=await Promise.all([1,2].map(()=>request('/craftsmen/me/referrals/'+summary.rewardId+'/use',{}, {user:inviter.user})));
 assert.equal(uses[0].expiresAt,uses[1].expiresAt);assert.equal(Date.parse(uses[0].expiresAt)-Date.parse(stamp(before.rows[0].expires_at)),30*day);
 assert.equal(Number((await pool.query("SELECT count(*) AS n FROM audit_logs WHERE action='REFERRAL_REWARD_USED'")).rows[0].n),1);
 assert.equal(stamp((await pool.query('SELECT expires_at FROM craftsman_listings WHERE craftsman_id=$1',[inviter.c.id])).rows[0].expires_at),stamp(listingBefore.rows[0].expires_at));
 const receipt=receipts[0].intent;assert.equal(terms.unusedTimeRefundMinor(1000,Date.parse(receipt.serviceStartsAt),Date.parse(receipt.serviceEndsAt),Date.parse(receipt.serviceStartsAt)+20*day),333);
 pass('double-click applies bonus exactly once, SQL failure rolls back both sides, primary 180-day timer unchanged and paid refund denominator unchanged');
 const g2=await request('/craftsmen/me/referrals/join',{accepted:true,termsVersion:'master-boy-referrals-v2'},{user:owner2.user});
 const negative=await bindFixture(g2.code,'sandbox');await paid(negative,{environment:'sandbox'});await transaction(ref.processReferralEvents);assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[negative.c.id])).rows[0].n),0);
 const noService=await bindFixture(g2.code,'no-service');await paid(noService,{member:false});await transaction(ref.processReferralEvents);assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_events e JOIN payment_intents p ON p.id=e.payment_id WHERE p.craftsman_id=$1',[noService.c.id])).rows[0].n),0);
 const small=await bindFixture(g2.code,'too-cheap');await paid(small,{amount:100});await transaction(ref.processReferralEvents);assert.equal((await pool.query('SELECT v.status FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[small.c.id])).rows[0].status,'INVALID');
 pass('sandbox, money without service and insufficient economic contribution do not earn rewards');
 const held=await bindFixture(g2.code,'hold');await paid(held,{age:0});await transaction(ref.processReferralEvents);
 assert.equal((await pool.query('SELECT v.status FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[held.c.id])).rows[0].status,'PENDING');
 const disputed=await bindFixture(g2.code,'disputed'),disputedReceipt=await paid(disputed);
 await pool.query("INSERT INTO financial_cases(id,craftsman_id,payment_intent_id,reason,description,status) VALUES('dispute-before-reward',$1,$2,'OTHER','Synthetic pending dispute fixture','OPEN')",[disputed.c.id,disputedReceipt.intent.id]);
 await transaction(ref.processReferralEvents);assert.equal((await pool.query('SELECT v.status FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[disputed.c.id])).rows[0].status,'REVIEW');
 await pool.query("UPDATE financial_cases SET status='APPROVED',approved_refund_minor=500 WHERE id='dispute-before-reward'");await transaction(ref.processReferralEvents);
 assert.equal((await pool.query('SELECT v.status FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[disputed.c.id])).rows[0].status,'INVALID');
 const late=await bindFixture(g2.code,'late');await pool.query("UPDATE referral_bindings SET deadline=now()-interval '1 day' WHERE craftsman_id=$1",[late.c.id]);await paid(late,{age:0});await transaction(ref.processReferralEvents);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_conversions v JOIN referral_bindings b ON b.id=v.binding_id WHERE b.craftsman_id=$1',[late.c.id])).rows[0].n),0);
 const fullRefund=receipts[0].intent;
 await storage.saveBogVerifiedRefund(fullRefund,300);await transaction(ref.processReferralEvents);
 const partial=(await pool.query('SELECT status,net_minor,refunded_minor FROM referral_conversions WHERE payment_id=$1',[fullRefund.id])).rows[0];
 assert.equal(partial.status,'SPENT');assert.equal(partial.net_minor,500);assert.equal(partial.refunded_minor,300);
 await pool.query("INSERT INTO financial_cases(id,craftsman_id,payment_intent_id,reason,description,status,approved_refund_minor) VALUES('duplicate-evidence',$1,$2,'OTHER','Synthetic manually confirmed same bank refund','APPROVED',300)",[people[0].c.id,fullRefund.id]);
 await transaction(ref.processReferralEvents);
 assert.equal((await pool.query('SELECT refunded_minor FROM referral_conversions WHERE payment_id=$1',[fullRefund.id])).rows[0].refunded_minor,300,'bank and manual records of same refund do not double-count');
 await storage.saveBogVerifiedRefund(fullRefund,1000);await transaction(ref.processReferralEvents);
 assert.equal((await pool.query('SELECT refunded_minor FROM referral_conversions WHERE payment_id=$1',[fullRefund.id])).rows[0].refunded_minor,1000);
 await pool.query("DELETE FROM financial_cases WHERE id='duplicate-evidence'");
 await pool.query("INSERT INTO financial_cases(id,craftsman_id,payment_intent_id,reason,description,status,approved_refund_minor) VALUES('late-refund',$1,$2,'OTHER','Synthetic late refund fixture','APPROVED',1000)",[people[0].c.id,fullRefund.id]);await transaction(ref.processReferralEvents);
 assert.equal((await request('/craftsmen/me/referrals',undefined,{user:inviter.user})).status,'USED');
 const spent=(await pool.query('SELECT status,net_minor,refunded_minor FROM referral_conversions WHERE payment_id=$1',[fullRefund.id])).rows[0];assert.equal(spent.status,'SPENT');assert.equal(spent.net_minor,-200);assert.equal(spent.refunded_minor,1000);
 pass('full bonus coverage required, maturity hold cannot be skipped, disputes/partial refunds block unearned rewards, attribution deadline and late-refund loss reporting preserve earned rights');
 await transaction(sql=>ref.controlReferralGroup(sql,admin.id,g2.rewardId,true,'Synthetic fraud review freeze'));
 assert.equal((await request('/craftsmen/me/referrals',undefined,{user:owner2.user})).status,'FROZEN');
 await transaction(sql=>ref.controlReferralGroup(sql,admin.id,g2.rewardId,false,'Synthetic completed review restore'));
 await pool.query("UPDATE referral_groups SET status='AVAILABLE',earned_at=now()-interval '1 day',earned_membership_id='member-owner2',reward_expires_at=now()+interval '180 days' WHERE id=$1",[g2.rewardId]);
 const creditBefore=stamp((await pool.query('SELECT reward_expires_at FROM referral_groups WHERE id=$1',[g2.rewardId])).rows[0].reward_expires_at),compensation={days:2,reason:'Verified synthetic service outage of two days',requestKey:crypto.randomUUID()};
 await request('/admin/top15/referrals/groups/'+g2.rewardId+'/compensate',compensation,{user:ordinaryAdmin,expected:403});
 await request('/admin/top15/referrals/groups/'+g2.rewardId+'/compensate',compensation,{user:admin});await request('/admin/top15/referrals/groups/'+g2.rewardId+'/compensate',compensation,{user:admin});
 const creditAfter=stamp((await pool.query('SELECT reward_expires_at FROM referral_groups WHERE id=$1',[g2.rewardId])).rows[0].reward_expires_at);assert.equal(Date.parse(creditAfter)-Date.parse(creditBefore),2*day);
 await pool.query("UPDATE top15_memberships SET status='EXPIRED',expires_at=now()-interval '1 hour' WHERE id='member-owner2'");
 await pool.query("INSERT INTO top15_memberships(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) VALUES('replacement-free',$1,$2,$3,'ACTIVE',now(),now()+interval '30 days')",[owner2.c.id,city,profession]);
 const replacement=await request('/craftsmen/me/referrals/'+g2.rewardId+'/use',{}, {user:owner2.user,expected:409});assert.equal(replacement.code,'REFERRAL_PAID_ACTIVATION_REQUIRED');
 await pool.query("UPDATE top15_memberships SET status='EXPIRED',expires_at=now()-interval '1 hour' WHERE id='replacement-free'");
 await paid(owner2,{age:0});await request('/craftsmen/me/referrals/'+g2.rewardId+'/use',{}, {user:owner2.user});
 pass('audited freeze/restore and expired membership require the next ordinary paid activation, never another free membership');
 // A separate unfinished group is needed because completed pilot groups accept no further invitations.
 const g3=await request('/craftsmen/me/referrals/join',{accepted:true,termsVersion:'master-boy-referrals-v2'},{user:owner3.user});
 const erased=await bindFixture(g3.code,'erased');await pool.query('DELETE FROM craftsmen WHERE id=$1',[erased.c.id]);await pool.query('DELETE FROM users WHERE id=$1',[erased.user.id]);db.craftsmen.delete(erased.c.id);db.users.delete(erased.user.id);
 const again=fields('again');again.phone=erased.user.phone;again.referralCode=g3.code;
 await request('/auth/craftsman/register',again,{expected:422});delete again.referralCode;await request('/auth/craftsman/register',again,{expected:201});
 pass('deleted-account identity cannot recycle referral rewards; ordinary same-phone re-registration still succeeds');
 await status(created.id,'PAUSED');await assert.rejects(transaction(sql=>ref.previewReferral(sql,g3.code)),e=>e.code==='REFERRAL_CODE_UNAVAILABLE');
 const pending=await person('pending-registration');
 // Use the fixture's actual configured price for the synthetic paid orders.
 await pool.query("UPDATE system_config SET standard_listing_price_minor=1000 WHERE id='global_config'");
 db.listingPrice.amountMinor=1000;
 // Emulate a paid-registration receipt accepted before pause by temporarily resuming the campaign.
 await status(created.id,'ACTIVE');
 const paidRegistration=await person('paid-registration');
 await pool.query('DELETE FROM craftsmen WHERE id=$1',[paidRegistration.c.id]);await pool.query('DELETE FROM users WHERE id=$1',[paidRegistration.user.id]);db.craftsmen.delete(paidRegistration.c.id);db.users.delete(paidRegistration.user.id);
 paidRegistration.c.createdAt=iso(Date.now());
 const registrationOrder={id:'registration-success',craftsmanId:null,reservationId:'',providerId:'prov-bog',amountMinor:1000,currency:'GEL',idempotencyKey:'registration-success',status:'PENDING',createdAt:iso(Date.now()),productType:'LISTING',providerCheckout:{kind:'REGISTRATION',environment:'live',registration:{user:paidRegistration.user,craftsman:paidRegistration.c,referral:{code:g3.code,phoneVerified:true}}}};
 await storage.saveBogPayment(registrationOrder,{},()=>{});await status(created.id,'PAUSED');
 await storage.saveBogPayment({...registrationOrder,craftsmanId:paidRegistration.c.id,status:'SUCCEEDED',providerCheckout:{kind:'REGISTRATION',environment:'live'},bankPaymentId:'synthetic-registration-success'},
   {registration:{user:paidRegistration.user,craftsman:paidRegistration.c},listing:paidRegistration.listing},()=>{});
 assert.equal((await pool.query('SELECT status FROM referral_bindings WHERE craftsman_id=$1',[paidRegistration.c.id])).rows[0].status,'REGISTERED');
 await status(created.id,'ACTIVE');
 const pendingIntent={id:'registration-pending',craftsmanId:null,reservationId:'',providerId:'prov-bog',amountMinor:1000,currency:'GEL',idempotencyKey:'registration-pending',status:'PENDING',createdAt:iso(now),productType:'LISTING',providerCheckout:{kind:'REGISTRATION',environment:'live',registration:{user:pending.user,craftsman:{...pending.c,createdAt:iso(Date.now())},referral:{code:g3.code,phoneVerified:true}}}};
 await storage.saveBogPayment(pendingIntent,{},()=>{});await status(created.id,'PAUSED');
 assert.equal((await pool.query('SELECT status FROM referral_bindings WHERE craftsman_id=$1',[pending.c.id])).rows[0].status,'PENDING');
 await storage.saveBogPayment({...pendingIntent,status:'FAILED',providerCheckout:{kind:'REGISTRATION',environment:'live'}},{},()=>{});
 assert.equal((await pool.query('SELECT status FROM referral_bindings WHERE craftsman_id=$1',[pending.c.id])).rows[0].status,'CANCELLED');
 await pool.query('DELETE FROM craftsmen WHERE id=$1',[pending.c.id]);await pool.query('DELETE FROM users WHERE id=$1',[pending.user.id]);db.craftsmen.delete(pending.c.id);db.users.delete(pending.user.id);
 await status(created.id,'ACTIVE');
 await pool.query("UPDATE system_config SET standard_listing_price_minor=0 WHERE id='global_config'");
 db.listingPrice.amountMinor=0;
 const retryUser={...pending.user,id:'retry-pending-user'},retryCraft={...pending.c,id:'retry-pending-craft',userId:retryUser.id,createdAt:iso(Date.now())};
 await transaction(sql=>ref.bindRegistrationReferral(sql,retryUser,retryCraft,{code:g3.code,phoneVerified:true},true,'retry-payment'));
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_bindings WHERE identity_tag IN (SELECT identity_tag FROM referral_bindings WHERE craftsman_id=$1)',[retryCraft.id])).rows[0].n),1);
 await status(created.id,'PAUSED');
 const next=await request('/admin/top15/referrals',{...config,budgetMinor:1100,groupLimit:20},{user:admin,expected:201});await status(next.id,'ACTIVE');
 const winners=await Promise.allSettled([owner3,await person('budget-racer',{member:true})].map(p=>transaction(sql=>ref.joinReferralCampaign(sql,p.user.id,p.c.id))));assert.equal(winners.filter(r=>r.status==='fulfilled').length,1);assert.equal(winners.filter(r=>r.status==='rejected'&&r.reason.code==='REFERRAL_BUDGET_FULL').length,1);
 assert.equal((await pool.query('SELECT committed_minor FROM referral_campaigns WHERE id=$1',[next.id])).rows[0].committed_minor,1100);
 await pool.query("UPDATE referral_campaigns SET starts_at=now()-interval '31 days',ends_at=now()-interval '1 day' WHERE id=$1",[next.id]);
 await transaction(ref.processReferralEvents);
 assert.equal((await pool.query('SELECT committed_minor FROM referral_campaigns WHERE id=$1',[next.id])).rows[0].committed_minor,0);
 assert.equal((await pool.query('SELECT status FROM referral_groups WHERE campaign_id=$1',[next.id])).rows[0].status,'EXPIRED');
 assert.equal((await pool.query('SELECT status FROM referral_groups WHERE id=$1',[summary.rewardId])).rows[0].status,'USED');
 const priceCampaign=await request('/admin/top15/referrals',{...config,budgetMinor:1100,groupLimit:20},{user:admin,expected:201});await status(priceCampaign.id,'ACTIVE');
 await transaction(sql=>ref.joinReferralCampaign(sql,owner3.user.id,owner3.c.id));
 await pool.query('UPDATE top15_prices SET amount_minor=2000 WHERE city_id=$1 AND profession_id=$2',[city,profession]);await transaction(ref.processReferralEvents);
 let funding=(await request('/admin/top15/referrals',undefined,{user:admin})).campaigns.find(c=>c.id===priceCampaign.id);assert.equal(funding.status,'PAUSED');
 await request('/admin/top15/referrals/'+funding.id+'/status',{version:funding.version,status:'ACTIVE'},{user:admin,method:'PATCH',expected:409});
 await request('/admin/top15/referrals/'+funding.id+'/budget',{version:funding.version,budgetMinor:2100},{user:admin,method:'PATCH'});await status(funding.id,'ACTIVE');
 assert.equal((await pool.query('SELECT minimum_net_minor FROM referral_groups WHERE campaign_id=$1',[funding.id])).rows[0].minimum_net_minor,734,'Accepted financial condition is never increased retroactively');
 pass('expired unused budgets release safely; tariff-increase exposure pauses enrollment until funded; audited budget top-up and idempotent outage compensation preserve service terms');
 pass('paid registration accepted before pause completes with attribution; failed paid registration can retry without duplicate identity; concurrent final budget reservation cannot overspend');
 assert.equal(externalCalls,0);pass('no external bank/SMS/AI or production network calls');
}finally{globalThis.fetch=nativeFetch;if(server)await new Promise(r=>server.close(r));await pg.close();}
function stamp(v){return new Date(v).toISOString();}
