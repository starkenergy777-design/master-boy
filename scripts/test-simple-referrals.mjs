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
async function paid(p,{discount=null,amount=discount?.amountMinor??1000,environment='live',needsReview=false,offer=null,age=8,member=true}={}){
 const id='receipt-'+(++serial),start=iso(now-age*day),end=iso(now+(30-age)*day);
 const intent={id,craftsmanId:p.c.id,reservationId:'',providerId:'prov-bog',amountMinor:amount,currency:'GEL',idempotencyKey:id,status:'PENDING',createdAt:start,productType:'TOP15',providerCheckout:{kind:'TOP15',environment,needsReview,specialOffer:offer,referralDiscount:discount}};
 await storage.saveBogPayment(intent,{},()=>db.paymentIntents.set(id,intent));
 const success={...intent,status:'SUCCEEDED',bankPaymentId:'bank-'+id,serviceStartsAt:start,serviceEndsAt:end};
 const m={id:'member-'+id,craftsmanId:p.c.id,cityId:city,professionId:profession,status:'ACTIVE',startsAt:start,expiresAt:end,specialOffer:offer};
 await storage.saveBogPayment(success,member?{membership:m}:{},()=>{db.paymentIntents.set(id,success);if(member)db.top15Memberships.set(m.id,m);});
 return {intent:success,m};
}
async function bindFixture(code,label){
 const p=await person(label);p.c.createdAt=iso(Date.now());await transaction(sql=>ref.bindRegistrationReferral(sql,p.user,p.c,{code,phoneVerified:true}));await pool.query("UPDATE referral_bindings SET accepted_at=now()-interval '10 days' WHERE craftsman_id=$1",[p.c.id]);return p;
}
const simple=await import('../.audit-build/simple-referrals.js');
const offers=await import('../.audit-build/top15-offers.js');
const pricing=await import('../.audit-build/top15-pricing.js');
const {openBogCheckout}=await import('../.audit-build/bog-checkout-flow.js');
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
 for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','020_top15_special_offers.sql','20261129092233_staff_group_chat.sql','20261129094725_staff_chat_three_day_cleanup.sql','20261216000100_top15_referrals.sql','20261217000200_referral_agent_governance.sql','20261217000300_simple_referral_discount.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 city=db.cities[0].id;profession=db.professions[0].id;otherProfession=db.professions[1].id;
 const ci=db.cities[0];await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[ci.id,ci.name.ka,ci.name.ru,ci.name.en,ci.lat,ci.lng]);
 for(const p of db.professions.slice(0,2))await pool.query('INSERT INTO professions(id,name_ka,name_ru,name_en,is_active) VALUES($1,$2,$3,$4,true)',[p.id,p.name.ka,p.name.ru,p.name.en]);
 admin=memoryUser('simple-super','SUPER_ADMIN');ordinaryAdmin=memoryUser('simple-admin','ADMIN');
 for(const u of [admin,ordinaryAdmin])await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',$3::user_role[],'ACTIVE')",[u.id,u.phone,u.roles]);
 for(const id of [profession,otherProfession]){await pool.query("INSERT INTO top15_prices(id,city_id,profession_id,amount_minor,currency,updated_by) VALUES($1,$2,$3,500,'GEL',$4)",[city+':'+id,city,id,admin.id]);db.top15Prices.set(city+':'+id,{cityId:city,professionId:id,amountMinor:500,currency:'GEL'});}
 await pool.query("INSERT INTO system_config(id,standard_listing_price_minor) VALUES('global_config',0)");db.listingPrice.amountMinor=0;db.configLock.locked=false;
 const app=express();app.use(express.json());app.use('/api/v1',apiRouter);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:1000},{user:admin,method:'PUT'});
 assert.equal(db.top15Prices.get(city+':'+profession).amountMinor,1000);assert.equal((await pool.query('SELECT amount_minor FROM top15_prices WHERE city_id=$1 AND profession_id=$2',[city,profession])).rows[0].amount_minor,1000);
 assert.equal((await storage.loadRuntimeCollection('top15Prices'))[city+':'+profession].amountMinor,1000);
 assert.equal((await pricing.quoteTop15(city,otherProfession)).amountMinor,500,'Other categories retain their own tariff');
 failSql=q=>q.startsWith('INSERT INTO public.top15_prices');await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:2000},{user:admin,method:'PUT',expected:503});failSql=()=>false;
 assert.equal(db.top15Prices.get(city+':'+profession).amountMinor,1000);assert.equal((await pricing.quoteTop15(city,profession)).amountMinor,1000);
 pass('category price commits to SQL before memory, survives hydration, rolls back failure and does not rewrite other tariffs');
 const city2=db.cities.find(c=>c.id!==city&&c.isActive);
 await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[city2.id,city2.name.ka,city2.name.ru,city2.name.en,city2.lat,city2.lng]);
 const bulkPath='/admin/top15/prices/bulk';
 const bulk=(cityId,professionId,amountMinor,expectedCategories,opts={})=>request(bulkPath,{cityId,professionId,amountMinor,expectedCategories,confirmed:true},{user:admin,method:'PUT',...opts});
 await bulk(null,null,1750,4,{user:ordinaryAdmin,expected:403});
 await bulk(null,null,-1,4,{expected:422});
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:0},{user:ordinaryAdmin,method:'PUT',expected:403});
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:0},{user:admin,method:'PUT'});
 assert.equal((await pricing.quoteTop15(city,profession)).amountMinor,0);
 assert.equal((await pricing.quoteTop15(city,otherProfession)).amountMinor,500);
 await bulk(city,null,0,2);
 assert.equal((await pricing.quoteTop15(city,otherProfession)).amountMinor,0);
 await bulk(null,null,0,4);
 assert.equal((await pool.query('SELECT count(*)::integer AS n FROM top15_prices WHERE amount_minor=0')).rows[0].n,4);
 pass('zero price is accepted for single and bulk super-admin scopes and stays exactly zero');
 await request(bulkPath,{cityId:null,professionId:null,amountMinor:1750,expectedCategories:4},{user:admin,method:'PUT',expected:422});
 await pool.query("UPDATE system_config SET config_locked=true,lock_expires_at=now()+interval '1 hour' WHERE id='global_config'");
 await bulk(null,null,1750,4,{expected:423});
 await pool.query("UPDATE system_config SET config_locked=false,lock_expires_at=NULL WHERE id='global_config'");
 await bulk(city,null,1200,2);
 assert.equal((await pricing.quoteTop15(city,otherProfession)).amountMinor,1200);
 const originalOtherCity = db.top15Prices.get(city2.id+':'+profession)?.amountMinor;
 await bulk(city,null,1300,1,{expected:409});
 assert.equal((await pricing.quoteTop15(city,otherProfession)).amountMinor,1200);
 assert.equal((await pool.query('SELECT amount_minor FROM top15_prices WHERE city_id=$1 AND profession_id=$2',[city,otherProfession])).rows[0].amount_minor,1200,'Atomic rollback on scope drift');
 assert.equal(db.top15Prices.get(city2.id+':'+profession)?.amountMinor,originalOtherCity);
 const all=await bulk(null,null,1500,4);
 assert.equal(all.prices.length,4);
 for(const c of [city,city2.id])for(const p of [profession,otherProfession])assert.equal((await pricing.quoteTop15(c,p)).amountMinor,1500);
 await bulk(null,otherProfession,800,2);
 assert.equal((await pricing.quoteTop15(city2.id,otherProfession)).amountMinor,800);
 assert.equal((await pricing.quoteTop15(city2.id,profession)).amountMinor,1500);
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:1000},{user:admin,method:'PUT'});
 await request('/admin/prices',{cityId:city,professionId:otherProfession,amountMinor:500},{user:admin,method:'PUT'});
 pass('atomic TOP 15 bulk price, current quotes across city and profession, confirmation, configuration lock and super-admin authorization');
 const owner=await person('simple-owner',{member:true});const original=(await pool.query('SELECT expires_at FROM top15_memberships WHERE craftsman_id=$1',[owner.c.id])).rows[0].expires_at;
 const freeId=await transaction(sql=>offers.saveTop15Offer(sql,admin.id,{cityId:null,professionId:null,amountMinor:0,limit:50,durationMonths:1}));
 await transaction(sql=>offers.changeTop15OfferStatus(sql,admin.id,freeId,1,'ACTIVE'));
 // The previous production schema requires exactly 10. Seed the existing
 // campaign and its original code holders before applying the new migration.
 await pool.query(`INSERT INTO referral_campaigns(id,status,terms_version,starts_at,ends_at,budget_minor,group_limit,cost_bps,fixed_cost_minor,bonus_cost_minor,risk_bps,costs_confirmed,manual_review,scopes,created_by,program,discount_bps)
 VALUES('existing-simple','PAUSED','master-boy-referrals-simple-v1',now(),now()+interval '100 years',2147483647,10,0,0,0,0,false,true,$1::jsonb,$2,'SIMPLE_V1',3000)`,[JSON.stringify([profession,otherProfession].map(professionId=>({cityId:city,professionId}))),admin.id]);
 await pool.query(`INSERT INTO referral_campaigns(id,status,terms_version,starts_at,ends_at,budget_minor,group_limit,cost_bps,fixed_cost_minor,bonus_cost_minor,risk_bps,costs_confirmed,manual_review,scopes,created_by,program)
 SELECT 'prior-invitation','ACTIVE','prior',now(),now()+interval '5 days',10000,3,0,0,0,0,true,true,scopes,created_by,'LEGACY' FROM referral_campaigns WHERE id='existing-simple'`);
 const inviterIds=[owner];
 await request('/admin/top15/referrals/simple',{enabled:true},{user:ordinaryAdmin,expected:403});
 const warning=await request('/admin/top15/referrals/simple',{enabled:true},{user:admin,expected:409});
 assert.equal(warning.code,'PROMOTION_SWITCH_REQUIRED');
 assert.equal(warning.conflicts[0].id,freeId);
 assert.equal(warning.conflicts[1].type,'legacy');
 await request('/admin/top15/referrals/simple',{enabled:true,confirmPause:[]},{user:admin,expected:409});
 assert.equal((await pool.query('SELECT status FROM top15_offers WHERE id=$1',[freeId])).rows[0].status,'ACTIVE');
 await request('/admin/top15/referrals/simple',{enabled:true,confirmPause:warning.conflicts},{user:admin});
 assert.equal((await pool.query("SELECT status FROM referral_campaigns WHERE id='prior-invitation'")).rows[0].status,'PAUSED');
 for(let n=1;n<15;n++)inviterIds.push(await person('simple-inviter-'+n,{member:true}));
 await transaction(ref.maintainSimpleReferralInviters);
 const originalCodes=(await pool.query("SELECT id,code,craftsman_id FROM referral_groups WHERE invitation_active ORDER BY id")).rows;
 assert.equal(originalCodes.length,10);
 const originalCampaign=(await pool.query("SELECT * FROM referral_campaigns WHERE id='existing-simple'")).rows[0];
 const migration=await readFile(new URL('../migrations/20261218000200_referral_inviter_limit_14.sql',import.meta.url),'utf8');
 await pg.exec(migration);
 await pg.exec(migration); // retry does not increment version twice
 const changedCampaign=(await pool.query("SELECT * FROM referral_campaigns WHERE id='existing-simple'")).rows[0];
 assert.deepEqual(changedCampaign,{...originalCampaign,group_limit:14,version:originalCampaign.version+1});
 await assert.rejects(pool.query("UPDATE referral_campaigns SET group_limit=15 WHERE id='existing-simple'"),e=>e.code==='23514');
 await Promise.all(Array.from({length:5},()=>transaction(ref.maintainSimpleReferralInviters)));
 const upgradedCodes=(await pool.query("SELECT id,code,craftsman_id FROM referral_groups WHERE invitation_active ORDER BY id")).rows;
 assert.equal(upgradedCodes.length,14);
 assert.deepEqual(upgradedCodes.filter(g=>originalCodes.some(old=>old.id===g.id)),originalCodes,'All ten prior codes and identities survive the upgrade');
 pass('live-schema migration raises limit to 14, keeps existing ten codes and all other campaign fields and remains safe on retry');
 assert.equal((await pool.query('SELECT status FROM top15_offers WHERE id=$1',[freeId])).rows[0].status,'PAUSED');
 assert.equal(new Date((await pool.query('SELECT expires_at FROM top15_memberships WHERE craftsman_id=$1',[owner.c.id])).rows[0].expires_at).toISOString(),new Date(original).toISOString());
 const campaign=(await pool.query("SELECT * FROM referral_campaigns WHERE program='SIMPLE_V1'")).rows[0];assert.equal(campaign.group_limit,14);assert.equal(campaign.discount_bps,3000);
 const outsiders=await person('simple-outsider');await assert.rejects(transaction(sql=>ref.joinReferralCampaign(sql,outsiders.user.id,outsiders.c.id)),e=>e.code==='REFERRAL_TOP15_REQUIRED');
 await Promise.all(Array.from({length:5},()=>transaction(ref.maintainSimpleReferralInviters)));
 const joins=await Promise.allSettled(inviterIds.map(p=>transaction(sql=>ref.joinReferralCampaign(sql,p.user.id,p.c.id))));assert.equal(joins.filter(x=>x.status==='fulfilled').length,14);
 const group=(await pool.query('SELECT * FROM referral_groups WHERE user_id=$1',[owner.user.id])).rows[0];
 assert.equal(Date.parse((await transaction(sql=>ref.previewReferral(sql,group.code))).deadline),new Date(original).getTime(),'Code deadline follows inviter TOP15 timer');
 assert.equal((await simple.simpleReferralState(pool)).participants,14);assert.equal((await simple.simpleReferralState(pool)).limit,14);
 assert.ok(!upgradedCodes.some(g=>g.craftsman_id===outsiders.c.id));
 const visible=await request('/admin/top15/members',undefined,{user:admin});
 assert.equal(visible.filter(m=>m.referralInvitationActive).length,14);
 const ordinary=await request('/admin/top15/members',undefined,{user:ordinaryAdmin});assert.ok(ordinary.every(m=>!Object.hasOwn(m,'referralInvitationActive')));
 await request('/admin/top15/members',undefined,{expected:401});
 pass('superadmin-only invitation badges, automatic eligible selection, free-offer mutual exclusion and exactly 14 concurrent invitation holders');
 // All current campaign tariffs can become zero while its configured
 // switch remains on. No new code, false 0.01-GEL quote or bonus is offered.
 const tariff=(professionId,amountMinor)=>request('/admin/prices',{cityId:city,professionId,amountMinor},{user:admin,method:'PUT'});
 await tariff(profession,0);
 assert.equal((await request('/public/referral-campaign?cityId='+city+'&professionId='+profession)).active,false);
 assert.equal((await request('/public/referral-campaign?cityId='+city+'&professionId='+otherProfession)).active,true);
 let suspended=await request('/craftsmen/me/referrals',undefined,{user:owner.user});assert.equal(suspended.available,false);assert.equal(suspended.canShare,false);
 assert.equal((await request('/public/referrals/'+group.code,undefined,{expected:409})).code,'REFERRAL_FREE_TARIFF');
 await tariff(otherProfession,0);
 assert.equal((await request('/public/referral-campaign')).active,false);
 assert.equal((await simple.simpleReferralState(pool)).participants,0);
 assert.equal((await simple.simpleReferralState(pool)).enabled,true);
 assert.equal((await simple.simpleReferralState(pool)).pausedByFreeTariff,true);
 assert.deepEqual(await simple.simpleReferralInviters(pool),[]);
 const stale=await person('stale-free-link');stale.c.createdAt=iso(Date.now());
 await transaction(sql=>ref.bindRegistrationReferral(sql,stale.user,stale.c,{code:group.code,phoneVerified:true}));
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM referral_bindings WHERE craftsman_id=$1',[stale.c.id])).rows[0].n,0);
 const freeQuote=await pricing.quoteTop15(city,profession,stale.user.id);
 assert.equal(freeQuote.amountMinor,0);assert.equal(freeQuote.referralDiscount,undefined);
 await transaction(ref.maintainSimpleReferralInviters);
 assert.equal((await pool.query('SELECT count(*)::int AS n FROM referral_groups WHERE invitation_active')).rows[0].n,14);
 await tariff(profession,1000);await tariff(otherProfession,500);
 assert.equal((await simple.simpleReferralState(pool)).participants,14);
 assert.equal((await simple.simpleReferralState(pool)).pausedByFreeTariff,false);
 const resumed=await request('/craftsmen/me/referrals',undefined,{user:owner.user});assert.equal(resumed.code,group.code);assert.equal(resumed.canShare,true);
 const restoredPreview=await request('/public/referrals/'+group.code);assert.equal(restoredPreview.eligibleCategories.find(x=>x.professionId===profession).amountMinor,700);
 pass('zero tariff hides new invites, disables copied codes and push recipients, accepts free registration without attribution, restores same 14 codes at paid tariffs');
 const invited=[];for(let n=0;n<3;n++){
  const p=await bindFixture(group.code,'simple-invite-'+n);invited.push(p);
  const q=await pricing.quoteTop15(city,profession,p.user.id);assert.equal(q.amountMinor,700);assert.equal(q.referralDiscount.percent,30);
 }
 await tariff(profession,0);await tariff(otherProfession,0);
 const priorBinding=await request('/craftsmen/me/referrals',undefined,{user:owner.user});
 assert.equal(priorBinding.available,true);assert.equal(priorBinding.pausedByFreeTariff,true);assert.equal(priorBinding.canShare,false);
 assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).amountMinor,0);
 assert.equal((await pool.query('SELECT count(*)::int n FROM referral_bindings WHERE group_id=$1',[group.id])).rows[0].n,3);
 await tariff(profession,1000);await tariff(otherProfession,500);
 assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).amountMinor,700);
 pass('existing accepted bindings survive a zero tariff and regain only their original paid discount');
 await pool.query("UPDATE top15_memberships SET expires_at=now()-interval '1 second' WHERE craftsman_id=$1",[owner.c.id]);
 assert.equal((await transaction(sql=>ref.ownReferralSummary(sql,owner.user.id,owner.c.id))).canShare,false);
 await assert.rejects(transaction(sql=>ref.previewReferral(sql,group.code)),e=>e.code==='REFERRAL_CODE_UNAVAILABLE');
 const late=await person('expired-invitation');late.c.createdAt=iso(Date.now());
 await assert.rejects(transaction(sql=>ref.bindRegistrationReferral(sql,late.user,late.c,{code:group.code,phoneVerified:true})),e=>e.code==='REFERRAL_CODE_UNAVAILABLE');
 await Promise.all(Array.from({length:4},()=>transaction(ref.maintainSimpleReferralInviters)));
 assert.equal((await simple.simpleReferralState(pool)).participants,14,'A randomly selected eligible member fills the vacated slot');
 assert.equal((await pool.query('SELECT invitation_active FROM referral_groups WHERE id=$1',[group.id])).rows[0].invitation_active,false);
 assert.equal(Number((await pool.query('SELECT count(*) AS n FROM referral_bindings WHERE group_id=$1',[group.id])).rows[0].n),3,'Rotation preserves accepted bindings');
 const replacement=(await pool.query('SELECT * FROM referral_groups WHERE invitation_active AND craftsman_id<>$1 ORDER BY created_at DESC LIMIT 1',[owner.c.id])).rows[0];
 assert.ok(replacement);await transaction(sql=>ref.previewReferral(sql,replacement.code));
 await pool.query('UPDATE top15_memberships SET expires_at=$2 WHERE craftsman_id=$1',[owner.c.id,original]);
 await transaction(ref.maintainSimpleReferralInviters);
 assert.equal((await transaction(sql=>ref.ownReferralSummary(sql,owner.user.id,owner.c.id))).canShare,false,'Renewal cannot steal a reassigned slot');
 assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).amountMinor,700,'Accepted discount survives replacement');
 const afterRotation=await request('/admin/top15/members',undefined,{user:admin});
 assert.equal(afterRotation.find(m=>m.craftsmanId===owner.c.id).referralInvitationActive,false);
 assert.equal(afterRotation.filter(m=>m.referralInvitationActive).length,14);
 pass('expiry blocks copied codes and registration; random replacement maintains 14, preserves accepted discounts and updates superadmin badges');
 let q=await pricing.quoteTop15(city,profession,invited[0].user.id);
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:2000},{user:admin,method:'PUT'});assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).amountMinor,1400);
 await request('/admin/prices',{cityId:city,professionId:profession,amountMinor:1000},{user:admin,method:'PUT'});
 const reservation={id:'discount-reservation',craftsmanId:invited[0].c.id,cityId:city,professionId:profession,amountMinor:700,currency:'GEL',expiresAt:Date.now()+180000,status:'CANDIDATE',referralDiscount:q.referralDiscount};
 await storage.saveTop15Candidate(reservation,()=>{});assert.equal((await storage.loadRuntimeCollection('top15Reservations'))[reservation.id].referralDiscount.amountMinor,700);
 await request('/admin/top15/referrals/simple',{enabled:false},{user:admin});assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).amountMinor,700,'Accepted promise survives pause');
 await assert.rejects(transaction(sql=>ref.previewReferral(sql,group.code)),e=>e.code==='REFERRAL_CODE_UNAVAILABLE');
 await request('/admin/top15/referrals/simple',{enabled:true},{user:admin});assert.equal((await simple.simpleReferralState(pool)).participants,14,'Re-enabling maintains fourteen active slots without duplicating holders');
 for(const p of invited){q=await pricing.quoteTop15(city,profession,p.user.id);await paid(p,{discount:q.referralDiscount});}
 await transaction(sql=>ref.processReferralEvents(sql));
 assert.equal((await pool.query('SELECT status FROM referral_groups WHERE id=$1',[group.id])).rows[0].status,'AVAILABLE');
 const changes=await transaction(ref.autoUseSimpleReferralRewards);assert.equal(changes.length,1);assert.equal(Date.parse(changes[0].expiresAt),new Date(original).getTime()+30*day);
 assert.equal((await transaction(ref.autoUseSimpleReferralRewards)).length,0);assert.equal((await pricing.quoteTop15(city,profession,invited[0].user.id)).referralDiscount,undefined,'Discount is first-purchase-only');
 assert.equal((await pool.query('SELECT expires_at FROM craftsman_listings WHERE craftsman_id=$1',[owner.c.id])).rows[0].expires_at.toISOString(),owner.listing.expiresAt);
 assert.equal(Number((await pool.query("SELECT count(*) AS n FROM payment_intents WHERE amount_minor=700 AND service_ends_at-service_starts_at=interval '30 days'")).rows[0].n),3);
 pass('current tariff drives 30% discount, restart retains receipt quote, pause preserves promises, three confirmed payments extend exactly 30 days once, listing/refund dates untouched');
 const activeGroup=(await pool.query('SELECT * FROM referral_groups WHERE invitation_active ORDER BY id LIMIT 1')).rows[0];
 const activeBefore=(await pool.query('SELECT expires_at FROM top15_memberships WHERE id=$1',[activeGroup.invitation_membership_id])).rows[0].expires_at;
 for(let n=0;n<3;n++){const p=await bindFixture(activeGroup.code,'active-success-'+n);await paid(p,{discount:(await pricing.quoteTop15(city,profession,p.user.id)).referralDiscount});}
 await transaction(ref.processReferralEvents);await transaction(ref.autoUseSimpleReferralRewards);await transaction(ref.maintainSimpleReferralInviters);
 assert.equal(new Date((await pool.query('SELECT expires_at FROM top15_memberships WHERE id=$1',[activeGroup.invitation_membership_id])).rows[0].expires_at).getTime(),new Date(activeBefore).getTime()+30*day);
 assert.equal((await transaction(sql=>ref.ownReferralSummary(sql,activeGroup.user_id,activeGroup.craftsman_id))).canShare,true,'Successful active holder keeps invitation rights');
 await transaction(sql=>ref.previewReferral(sql,activeGroup.code));
 const further=await bindFixture(activeGroup.code,'after-reward');await paid(further,{discount:(await pricing.quoteTop15(city,profession,further.user.id)).referralDiscount});
 await transaction(ref.processReferralEvents);assert.equal((await transaction(ref.autoUseSimpleReferralRewards)).length,0,'Continued invitations do not duplicate an already issued reward');
 assert.equal((await simple.simpleReferralState(pool)).participants,14);
 pass('successful inviter retains rights through extended timer; ongoing invitations preserve discount without duplicating the one earned reward');
 const currentFree=(await pool.query('SELECT version FROM top15_offers WHERE id=$1',[freeId])).rows[0];
 const activate=async(confirmPause,expected)=>request('/admin/top15/offers/'+freeId+'/status',{version:currentFree.version,status:'ACTIVE',confirmPause},{user:admin,method:'PATCH',expected});
 const preview=await activate(undefined,409);
 assert.equal(preview.conflicts[0].type,'referral');
 assert.equal((await simple.simpleReferralState(pool)).enabled,true);
 await activate(preview.conflicts,200);assert.equal((await simple.simpleReferralState(pool)).enabled,false);

 const governance=await import('../.audit-build/referral-agent.js');
 let state=await simple.simpleReferralState(pool);
 const plan=await transaction(sql=>governance.createReferralProposal(sql,ordinaryAdmin.id,{kind:'SIMPLE_STATUS',enabled:true,version:state.version},true));
 const proposal=(await pool.query('SELECT id FROM referral_agent_proposals WHERE code=$1',[plan])).rows[0];
 await transaction(sql=>governance.voteReferralProposal(sql,ordinaryAdmin.id,proposal.id,'APPROVE',true,()=>true,false));
 assert.equal((await simple.simpleReferralState(pool)).enabled,true,'Verified majority can execute only the fixed toggle');
 process.env.BOG_PAYMENT_ENV='sandbox';process.env.APP_ORIGIN='https://master-boy-fixture.test';process.env.BOG_SANDBOX_CLIENT_ID='fixture-client';process.env.BOG_SANDBOX_CLIENT_SECRET='fixture-secret';db.providerConfig.payment=[{id:'prov-bog',name:'Bank fixture',isActive:true}];outsiders.c.financialTermsVersion=terms.FINANCIAL_TERMS_VERSION;outsiders.c.financialTermsAcceptedAt=iso(now);
 const forged=await request('/top15/reserve',{cityId:city,professionId:profession,expectedAmountMinor:1,specialOffer:null},{user:outsiders.user,expected:409});assert.equal(forged.code,'TOP15_PRICE_CHANGED');
 pass('shared majority uses immutable fixed toggles and client-forged prices cannot reach a bank');
 db.listingPrice.amountMinor=1000;
 await pool.query("UPDATE system_config SET standard_listing_price_minor=1000 WHERE id='global_config'");
 const registration={phone:'+995599778899',password:'Fixture-password-123',name:'bankfixture',cityId:city,professionId:profession,paid:true,providerId:'prov-bog'};
 await request('/auth/register',registration,{expected:422});
 await assert.rejects(openBogCheckout({kind:'REGISTRATION',amountMinor:1000,currency:'GEL',registration:{user:{phone:registration.phone},craftsman:{bankAccount:null}}}),e=>e.code==='BANK_ACCOUNT_REQUIRED');
 assert.equal(externalCalls,0);pass('opposite free/referral activation is atomic; paid registration and bank entry reject missing IBAN before any external bank call');
 console.log('ALL SIMPLE REFERRAL AND PAYMENT/PPRICE FIX CHECKS PASSED');
}finally{globalThis.fetch=nativeFetch;if(server)await new Promise(r=>server.close(r));await pg.close();}
