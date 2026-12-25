import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
// Isolated PostgreSQL and synthetic bank receipts only. No production access or real money.
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';process.env.BOG_PAYMENT_ENV='sandbox';process.env.APP_ORIGIN='https://fixture.invalid';
process.env.BOG_SANDBOX_CLIENT_ID='synthetic-client';process.env.BOG_SANDBOX_CLIENT_SECRET='synthetic-secret';
const [{default:express},{apiRouter},{db},{storage},{durableApiResponses},{FINANCIAL_TERMS_VERSION},bog,{publicProfiles},offerModule]=await Promise.all([
  import('express'),...['routes','db','storage','deployment-lifecycle','financial','bog-checkout-flow','seo','top15-offers'].map(file=>import(
    process.env.MB_ADDITIONAL_COMPILED?'../.audit-build/server/'+file+'.js':'../server/'+file+'.ts'))]);
const pg=await PGlite.create();let queue=Promise.resolve(),failActivation=false;
async function connect(){const prior=queue;let release;queue=new Promise(r=>release=r);await prior;return {query:async(sql,args)=>{
  if(failActivation&&sql.startsWith('INSERT INTO public.craftsman_additional_professions'))throw Error('Synthetic write failure');
  const result=await pg.query(sql,args?.map(value=>Array.isArray(value)?'{'+value.map(x=>JSON.stringify(String(x))).join(',')+'}':value));
  return {...result,rowCount:result.affectedRows??result.rows.length};
},release};}
const pool={connect,query:async(sql,args)=>{const client=await connect();try{return await client.query(sql,args);}finally{client.release();}}};
storage.pool=pool;const status=storage.getStatus.bind(storage);storage.getStatus=()=>({...status(),databaseConfigured:true});
const actualFetch=globalThis.fetch,orders=new Map();let bankOrders=0,externalCalls=0;
globalThis.fetch=async(url,options)=>{
  const target=String(url);
  if(target.startsWith('http://127.0.0.1:'))return actualFetch(url,options);
  if(target.startsWith('https://oauth2-sandbox.bog.ge/'))return Response.json({access_token:'synthetic-token'});
  if(target==='https://api-sandbox.bog.ge/payments/v1/ecommerce/orders'){
    const payload=JSON.parse(options.body);const id='synthetic-bank-'+(++bankOrders);
    orders.set(id,{order_id:id,external_order_id:payload.external_order_id,order_status:{key:'created'},
      purchase_units:{currency_code:'GEL',request_amount:payload.purchase_units.total_amount.toFixed(2),transfer_amount:'0.00'}});
    return Response.json({id,_links:{redirect:{href:'https://payment-sandbox.bog.ge/'+id}}});
  }
  if(target.startsWith('https://api-sandbox.bog.ge/payments/v1/receipt/'))return Response.json(orders.get(decodeURIComponent(target.split('/').pop())));
  externalCalls++;throw Error('External network disabled');
};
let server,base;
const app=express();app.use(express.json());app.use(durableApiResponses({assertWriter:async()=>{},persist:async()=>{},isDraining:()=>false,onPersistenceFailure:()=>{}}));app.use('/api/v1',apiRouter);
const pass=name=>console.log('PASS: '+name),DAY=86400000,stamp=new Date().toISOString();
let serial=0,primary,secondary,third,city;
async function person(){const i=++serial,id='secondary-user-'+i,cid='secondary-craftsman-'+i;
  const user={id,phone:'+995555'+String(i).padStart(6,'0'),password:'synthetic',roles:['CRAFTSMAN'],status:'ACTIVE',createdAt:stamp};
  const c={id:cid,userId:id,name:'Synthetic craftsman '+i,description:'',phone:user.phone,phoneVisible:true,workingHours:null,status:'ACTIVE',cityId:city,professionId:primary,photos:[],bankAccount:'GE29NB0000000101904917',financialTermsVersion:FINANCIAL_TERMS_VERSION,financialTermsAcceptedAt:stamp,createdAt:stamp,updatedAt:stamp};
  const listing={id:'secondary-primary-'+i,craftsmanId:cid,cityId:city,professionId:primary,status:'ACTIVE',startsAt:stamp,expiresAt:new Date(Date.now()+180*DAY).toISOString(),createdAt:stamp,updatedAt:stamp};
  db.users.set(id,user);db.craftsmen.set(cid,c);db.craftsmanListings.set(cid,listing);db.sessions.set('session-'+id,{userId:id,createdAt:Date.now()});
  await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES($1,$2,'synthetic',ARRAY['CRAFTSMAN']::user_role[],'ACTIVE')",[id,user.phone]);
  await pool.query("INSERT INTO craftsmen(id,user_id,name,phone,city_id,profession_id,status,bank_account,financial_terms_version,financial_terms_accepted_at) VALUES($1,$2,$3,$4,$5,$6,'ACTIVE',$7,$8,$9)",[cid,id,c.name,c.phone,city,primary,c.bankAccount,FINANCIAL_TERMS_VERSION,stamp]);
  await pool.query("INSERT INTO craftsman_listings(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6)",[listing.id,cid,city,primary,stamp,listing.expiresAt]);
  return {user,c,listing};
}
async function request(path,{person:p,method='GET',body,expected=200,key,lang='ka'}={}){
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json','Accept-Language':lang,...(p?{Authorization:'Bearer session-'+p.user.id}:{}),...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const data=await response.json();assert.equal(response.status,expected,path+' '+JSON.stringify(data));return data;
}
const pay=(p,professionId=secondary,key=crypto.randomUUID(),patch={},expected=202)=>request('/craftsmen/me/professions/pay',{person:p,method:'POST',key,expected,body:{professionId,bankAccount:p.c.bankAccount,financialTermsAccepted:true,financialTermsVersion:FINANCIAL_TERMS_VERSION,...patch}});
const receipt=(order,state='completed',amount)=>{const pi=db.paymentIntents.get(order.id),r=orders.get(pi.bankPaymentId);r.order_status.key=state;r.purchase_units.transfer_amount=(amount??pi.amountMinor/100).toFixed(2);return r;};
const quote=(p,professionId=secondary)=>request(`/top15/availability?cityId=${city}&professionId=${professionId}`,{person:p});
const reserve=(p,q,professionId=secondary,expected=200)=>request('/top15/reserve',{person:p,method:'POST',body:{cityId:city,professionId,specialOffer:q.specialOffer,expectedAmountMinor:q.amountMinor},expected});
const buyTop=(p,r,expected=202)=>request('/top15/pay',{person:p,method:'POST',key:'additional-top15-'+r.reservationId,body:{reservationId:r.reservationId,providerId:'prov-bog',financialTermsAccepted:true,financialTermsVersion:FINANCIAL_TERMS_VERSION},expected});
async function extraFixture(p){const listing={id:crypto.randomUUID(),craftsmanId:p.c.id,cityId:city,professionId:secondary,status:'ACTIVE',startsAt:stamp,expiresAt:new Date(Date.now()+180*DAY).toISOString(),lastPaymentId:'synthetic-fixture',createdAt:stamp,updatedAt:stamp};
  await pool.query("INSERT INTO craftsman_additional_professions(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at,last_payment_id) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6,$7)",[listing.id,p.c.id,city,secondary,stamp,listing.expiresAt,listing.lastPaymentId]);db.additionalProfessionListings.set(p.c.id+':'+secondary,listing);return listing;
}
async function membershipFixture(p,professionId){const member={id:crypto.randomUUID(),craftsmanId:p.c.id,cityId:city,professionId,status:'ACTIVE',startsAt:stamp,expiresAt:new Date(Date.now()+30*DAY).toISOString()};
  await pool.query("INSERT INTO top15_memberships(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6)",[member.id,p.c.id,city,professionId,stamp,member.expiresAt]);db.top15Memberships.set(member.id,member);return member;
}
try{
  await pg.exec('CREATE ROLE anon;CREATE ROLE authenticated;');
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','020_top15_special_offers.sql','20261215080120_paid_additional_professions.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const map of [db.users,db.sessions,db.craftsmen,db.craftsmanListings,db.additionalProfessionListings,db.top15Memberships,db.top15Reservations,db.paymentIntents,db.craftsmanDrafts])map.clear();
  for(const c of db.cities)await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[c.id,c.name.ka,c.name.ru,c.name.en,c.lat,c.lng]);
  for(const p of db.professions)await pool.query('INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES($1,$2,$3,$4)',[p.id,p.name.ka,p.name.ru,p.name.en]);
  city=db.cities[0].id;[primary,secondary,third]=db.professions.slice(0,3).map(p=>p.id);
  for(const professionId of [primary,secondary,third])await pool.query('INSERT INTO top15_prices(id,city_id,profession_id,amount_minor,currency) VALUES($1,$2,$3,$4,$5)',[city+':'+professionId,city,professionId,db.top15Prices.get(city+':'+professionId).amountMinor,'GEL']);
  db.providerConfig.payment.forEach(p=>p.isActive=p.id==='prov-bog');db.listingPrice.amountMinor=0;
  db.merchantDisclosure={legalName:'Synthetic merchant',identificationCode:'fixture',address:'fixture',phone:'+995555999999',email:'fixture@example.invalid'};
  const p=await person(),other=await person();const original=JSON.stringify(p.listing);
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base='http://127.0.0.1:'+server.address().port+'/api/v1';
  await request('/craftsmen/me/professions/pay',{method:'POST',body:{},expected:401});
  await pay(p,primary,undefined,{},422);await pay(p,'missing',undefined,{},422);await pay(p,secondary,undefined,{bankAccount:'invalid'},422);
  await pay(p,secondary,undefined,{financialTermsAccepted:false},428);assert.equal(bankOrders,0);
  const key=crypto.randomUUID(),[first,retry]=await Promise.all([pay(p,secondary,key,{amountMinor:0,specialOffer:{amountMinor:0}}),pay(p,secondary,key)]);
  assert.equal(first.id,retry.id);assert.equal(bankOrders,1);assert.equal(db.paymentIntents.get(first.id).amountMinor,1000);assert.equal(db.additionalProfessionListings.size,0);
  await pay(p,third,undefined,{},409);
  await request('/payments/bog/'+first.id+'/status',{person:other,method:'POST',body:{},expected:404});
  assert.equal((await bog.reconcileBogPayment(first.id)).status,'PENDING');assert.equal(db.additionalProfessionListings.size,0);
  pass('ownership, current terms, IBAN, fixed server price and concurrent idempotency before activation');
  receipt(first);failActivation=true;await assert.rejects(()=>bog.reconcileBogPayment(first.id));failActivation=false;
  assert.equal(db.paymentIntents.get(first.id).status,'PENDING');assert.equal((await pool.query('SELECT count(*)::int n FROM craftsman_additional_professions')).rows[0].n,0);
  const settled=await bog.reconcileBogPayment(first.id);assert.equal(settled.status,'SUCCEEDED');
  const additional=db.additionalProfessionListings.get(p.c.id+':'+secondary);assert.ok(additional);
  assert.equal(Date.parse(additional.expiresAt)-Date.parse(additional.startsAt),180*DAY);assert.equal(JSON.stringify(p.listing),original);assert.equal(p.c.professionId,primary);
  const expiry=additional.expiresAt;await bog.reconcileBogPayment(first.id);await pay(p,secondary,key);assert.equal(additional.expiresAt,expiry);assert.equal(bankOrders,1);
  const restored=await storage.loadRuntimeCollection('additionalProfessionListings');assert.equal(restored[p.c.id+':'+secondary].expiresAt,expiry);
  await db.persistRuntimeState();assert.equal((await pool.query('SELECT count(*)::int n FROM craftsman_additional_professions')).rows[0].n,1);
  pass('bank-confirmed 10 GEL activates exactly 180 days; atomic rollback/retry, restart and snapshots preserve primary profession');
  const failed=await pay(other);receipt(failed,'rejected');assert.equal((await bog.reconcileBogPayment(failed.id)).status,'FAILED');assert.equal(db.additionalProfessionListings.has(other.c.id+':'+secondary),false);
  const mismatched=await pay(other);receipt(mismatched,'completed',5);assert.equal((await bog.reconcileBogPayment(mismatched.id)).status,'REVIEW');assert.equal(db.additionalProfessionListings.has(other.c.id+':'+secondary),false);
  assert.equal((await pool.query('SELECT requested_refund_minor FROM financial_cases WHERE payment_intent_id=$1',[mismatched.id])).rows[0].requested_refund_minor,500);
  pass('failed and partially paid orders activate nothing and use existing financial review/refund path');
  await pool.query("INSERT INTO top15_offers(id,amount_minor,activation_limit,duration_months,status,created_by,updated_by) VALUES('secondary-free-offer',0,100,1,'ACTIVE',$1,$1)",[other.user.id]);
  const primaryQuote=await quote(other,primary);assert.equal(primaryQuote.amountMinor,0);
  const q=await quote(p);assert.ok(q.amountMinor>0);assert.equal(q.specialOffer,null);
  await reserve(p,{amountMinor:0,specialOffer:primaryQuote.specialOffer},secondary,409);
  const normal=db.top15Prices.get(city+':'+secondary),oldPrice=normal.amountMinor;normal.amountMinor=0;
  const zeroBase=await quote(p);assert.equal(zeroBase.amountMinor,0);assert.equal(zeroBase.specialOffer,null);normal.amountMinor=oldPrice;
  await membershipFixture(p,primary);const candidate=await reserve(p,q);const topOrder=await buyTop(p,candidate);receipt(topOrder);assert.equal((await bog.reconcileBogPayment(topOrder.id)).status,'SUCCEEDED');
  assert.equal(db.getActiveTop15Memberships(city,primary).filter(m=>m.craftsmanId===p.c.id).length,1);assert.equal(db.getActiveTop15Memberships(city,secondary).filter(m=>m.craftsmanId===p.c.id).length,1);
  for(const lang of ['ka','ru','en'])for(const professionId of [primary,secondary]){
    const result=await request(`/search?cityId=${city}&professionId=${professionId}`,{lang});const card=result.top15.find(c=>c.id===p.c.id);assert.ok(card);assert.equal(card.professionId,professionId);assert.equal(card.bankAccount,undefined);
    assert.equal(Boolean(card.isAdditionalProfession),professionId===secondary);
    const profile=await request('/craftsmen/'+card.id+'?professionId='+professionId,{lang});
    assert.equal(profile.professionId,professionId);
    assert.ok(publicProfiles(lang).some(c=>c.id===p.c.id&&c.professionId===professionId));
  }
  await request('/craftsmen/'+p.c.id+'?professionId='+third,{expected:404});
  assert.equal(await offerModule.assertTop15Capacity(pool,city,secondary),1);
  pass('additional TOP 15 excludes promotions, supports explicit zero base rates, uses existing paid arbitration, and shows the same card in both professions in three languages');
  const renewed=await pay(p);receipt(renewed);await bog.reconcileBogPayment(renewed.id);const renewedListing=db.additionalProfessionListings.get(p.c.id+':'+secondary);
  assert.equal(Date.parse(renewedListing.expiresAt)-Date.parse(expiry),180*DAY);assert.equal(JSON.stringify(p.listing),original);
  p.listing.status='EXPIRED';p.listing.expiresAt=new Date(Date.now()-40*DAY).toISOString();p.listing.graceEndsAt=new Date(Date.now()-10*DAY).toISOString();p.c.status='EXPIRED';
  await db.runListingWorkers();assert.ok(db.craftsmen.has(p.c.id));assert.ok((await request(`/search?cityId=${city}&professionId=${secondary}`)).top15.some(c=>c.id===p.c.id));
  p.c.status='BLOCKED';assert.equal(db.getActiveTop15Memberships(city,secondary).some(m=>m.craftsmanId===p.c.id),false);p.c.status='ACTIVE';
  renewedListing.expiresAt=new Date(Date.now()-1).toISOString();assert.equal(db.getActiveTop15Memberships(city,secondary).some(m=>m.craftsmanId===p.c.id),false);renewedListing.expiresAt=expiry;
  pass('independent paid renewal, secondary expiry/blocking, and primary purge protection');
  // Fill 14 secondary slots and race 20 craftsmen for the last slot. One bank order only.
  for(const member of [...db.top15Memberships.values()]){member.status='EXPIRED';await pool.query("UPDATE top15_memberships SET status='EXPIRED' WHERE id=$1",[member.id]);}
  for(let i=0;i<14;i++){const owner=await person();await extraFixture(owner);await membershipFixture(owner,secondary);}
  const now=Date.now;
  try{
    const epoch=Math.floor(now()/1800000);
    const ids=db.getActiveTop15Memberships(city,secondary).map(m=>m.craftsmanId);
    assert.equal(ids.length,14);
    for(let i=0;i<4;i++){
      Date.now=()=>(epoch+i)*1800000+1000;
      const rank=id=>[...id+':'+(epoch+i)].reduce((hash,char)=>Math.imul(hash^char.charCodeAt(0),16777619),2166136261)>>>0;
      const result=await request('/search?cityId='+city+'&professionId='+secondary);
      assert.deepEqual(result.top15.map(card=>card.id),[...ids].sort((a,b)=>rank(a)-rank(b)));
    }
  }finally{Date.now=now;}
  const competitors=[];for(let i=0;i<20;i++){const owner=await person();await extraFixture(owner);competitors.push(owner);}
  const candidates=await Promise.all(competitors.map(async owner=>reserve(owner,await quote(owner))));const ordersBefore=bankOrders;
  const races=await Promise.all(competitors.map(async(owner,i)=>{
    const response=await fetch(base+'/top15/pay',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer session-'+owner.user.id,'Idempotency-Key':'secondary-race-'+candidates[i].reservationId},body:JSON.stringify({reservationId:candidates[i].reservationId,providerId:'prov-bog',financialTermsAccepted:true,financialTermsVersion:FINANCIAL_TERMS_VERSION})});
    return {status:response.status,data:await response.json()};
  }));
  assert.equal(races.filter(r=>r.status===202).length,1);assert.equal(races.filter(r=>r.status===409).length,19);assert.equal(bankOrders-ordersBefore,1);assert.equal(await offerModule.assertTop15Capacity(pool,city,secondary),15);
  const winner=races.find(r=>r.status===202).data;receipt(winner);await bog.reconcileBogPayment(winner.id);assert.equal(db.getActiveTop15Count(city,secondary),15);
  pass('20 simultaneous additional-profession purchases compete for one remaining slot: exactly one bank order and capacity never exceeds 15');
  await pool.query('SET ROLE anon');await assert.rejects(()=>pool.query('SELECT * FROM craftsman_additional_professions'));await pool.query('RESET ROLE');
  await pool.query('SET ROLE masterboy_app');assert.ok((await pool.query('SELECT id FROM craftsman_additional_professions LIMIT 1')).rows.length);await pool.query('RESET ROLE');
  await pool.query("UPDATE masterboy_deploy.writer_control SET enforced=true,writer_token='11111111-1111-4111-8111-111111111111'");
  await pool.query('SET ROLE masterboy_app');await assert.rejects(()=>pool.query("UPDATE craftsman_additional_professions SET status='EXPIRED'"));
  await pool.query("SELECT set_config('masterboy.writer_token','11111111-1111-4111-8111-111111111111',false)");
  await pool.query("UPDATE craftsman_additional_professions SET updated_at=updated_at WHERE id=$1",[additional.id]);await pool.query('RESET ROLE');
  assert.equal(externalCalls,0);pass('backend-only RLS and existing deployment writer fence; no external traffic or real payments');
}finally{
  globalThis.fetch=actualFetch;if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}await pg.close();
}
