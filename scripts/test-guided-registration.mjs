// Isolated PostgreSQL-compatible engine and loopback HTTP only. Never production.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
process.env.NODE_ENV='test';delete process.env.PAYMENTS_SIMULATION;
process.env.REGISTRATION_SMS_ENCRYPTION_KEY=Buffer.alloc(32,41).toString('base64');
const source=process.env.GUIDED_COMPILED?'../.audit-guided/':'../',ext=process.env.GUIDED_COMPILED?'.js':'.ts';
const [{default:express},{apiRouter},{db},{storage},{durableApiResponses},{FINANCIAL_TERMS_VERSION},guided,copy]=await Promise.all([
  import('express'),...['server/routes','server/db','server/storage','server/deployment-lifecycle','server/financial','server/guided-registration','src/guidedRegistration'].map(file=>import(source+file+ext))]);
const {eventLogo,nonSquareEventLogo}=await import('../server/events/logo-test-fixtures.ts');
const pg=await PGlite.create();let tail=Promise.resolve(),failActivation=false,failReceipt=false,lastSqlError='';
async function connect(){const previous=tail;let release;tail=new Promise(r=>release=r);await previous;return {query:async(sql,args)=>{
  if(failActivation&&sql.startsWith('INSERT INTO public.top15_memberships'))throw Error('Synthetic activation failure');
  if(failReceipt&&sql.includes("'GUIDED_REGISTRATION_COMPLETED'"))throw Error('Synthetic receipt failure');
  try{const result=await pg.query(sql,args?.map(v=>Array.isArray(v)?'{'+v.map(x=>JSON.stringify(String(x))).join(',')+'}':v));return {...result,rowCount:result.affectedRows??result.rows.length};}catch(error){lastSqlError=error.message+' | '+sql;throw error;}
},release};}
const pool={connect,query:async(sql,args)=>{const client=await connect();try{return await client.query(sql,args);}finally{client.release();}}};
storage.pool=pool;
const nativeFetch=globalThis.fetch;let externalCalls=0,smsCalls=0;
globalThis.fetch=async(url,options)=>{
  if(String(url).startsWith('http://127.0.0.1:'))return nativeFetch(url,options);
  if(String(url).startsWith('https://api.gosms.ge/')){smsCalls++;const p=new URL(url).pathname;return Response.json(p.endsWith('/sms-balance')?{success:true,balance:100}:p.endsWith('/otp/send')?{success:true,to:JSON.parse(options.body).phone,hash:'synthetic-otp'}:{success:true,verify:JSON.parse(options.body).code==='123456'});}
  externalCalls++;throw Error('External bank/AI/network disabled');
};
let server,base,counter=0;
const app=express();app.use(express.json());app.use(durableApiResponses({assertWriter:async()=>{},persist:async()=>{throw Error('Guided workflow must use targeted persistence');},isDraining:()=>false,onPersistenceFailure:()=>{}}));app.use('/api/v1',apiRouter);
async function request(path,body,{expected=200,token,session,ip,method}={}){
  const response=await fetch(base+path,{method:method||(body===undefined?'GET':'POST'),headers:{'Content-Type':'application/json','X-Forwarded-For':ip||`127.1.0.${++counter%250+1}`,...(token?{'X-Master-Boy-Registration':token}:{}),...(session?{Authorization:'Bearer '+session}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const value=await response.json();assert.equal(response.status,expected,path+' '+JSON.stringify(value));return value;
}
const pass=message=>console.log('PASS: '+message);
const price=async amount=>{db.listingPrice.amountMinor=amount;await pool.query("UPDATE system_config SET standard_listing_price_minor=$1 WHERE id='global_config'",[amount]);};
let cat,offerId,serial=0;
const prepare=()=>request('/auth/craftsman/guided/prepare',cat);
const fields=()=>({...cat,name:'Isolated craftsman',phone:'+995555'+String(++serial).padStart(6,'0'),password:'Synthetic password 123',description:'',phoneVisible:true,workingHours:{},photos:[],paid:false,registrationTermsAccepted:true,top15TermsAccepted:true,financialTermsVersion:FINANCIAL_TERMS_VERSION});
const register=(prepared,data,options={})=>request('/auth/craftsman/register',data,{expected:201,token:prepared.token,...options});
const result=token=>request('/auth/craftsman/guided/result',{token});
const setOffer=async(patch={})=>{const {amount=0,limit=100,months=1,city=null,profession=null}=patch;await pool.query("UPDATE top15_offers SET status='PAUSED'");offerId='offer-'+(++serial);await pool.query("INSERT INTO top15_offers(id,amount_minor,activation_limit,duration_months,status,city_id,profession_id,created_by,updated_by) VALUES($1,$2,$3,$4,'ACTIVE',$5,$6,'fixture-admin','fixture-admin')",[offerId,amount,limit,months,city,profession]);};
try{
  await pg.exec('CREATE ROLE anon;CREATE ROLE authenticated;');
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','008_ai_provider_secrets.sql','009_superadmin_provider_config_secrets.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql','019_deployment_writer_fence.sql','020_top15_special_offers.sql','20261220000100_craftsman_registration_tariffs.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const map of [db.users,db.sessions,db.craftsmen,db.craftsmanListings,db.top15Memberships,db.top15Reservations,db.paymentIntents,db.craftsmanDrafts])map.clear();db.auditLog=[];
  for(const city of db.cities)await pool.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng,is_active) VALUES($1,$2,$3,$4,$5,$6,true)',[city.id,city.name.ka,city.name.ru,city.name.en,city.lat,city.lng]);
  for(const p of db.professions)await pool.query('INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES($1,$2,$3,$4)',[p.id,p.name.ka,p.name.ru,p.name.en]);
  const stamp=new Date().toISOString();db.users.set('fixture-admin',{id:'fixture-admin',phone:'+995555999999',password:'test',roles:['SUPER_ADMIN'],status:'ACTIVE',createdAt:stamp});db.sessions.set('fixture-admin-session',{userId:'fixture-admin',createdAt:Date.now()});
  await pool.query("INSERT INTO users(id,phone,password_hash,roles,status) VALUES('fixture-admin','+995555999999','test',ARRAY['SUPER_ADMIN']::user_role[],'ACTIVE')");
  await pool.query("INSERT INTO system_config(id,standard_listing_price_minor) VALUES('global_config',0)");
  cat={cityId:db.cities[0].id,professionId:db.professions[0].id};
  await pool.query("INSERT INTO top15_prices(id,city_id,profession_id,amount_minor,currency,updated_by) VALUES('price-fixture',$1,$2,1000,'GEL','fixture-admin')",[cat.cityId,cat.professionId]);
  db.merchantDisclosure={legalName:'Isolated merchant',identificationCode:'fixture',address:'fixture',phone:'+995555999999',email:'fixture@example.invalid'};db.configLock.locked=false;db.providerConfig.payment.forEach(p=>p.isActive=false);
  await price(0);await setOffer();server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port+'/api/v1';
  // Scoped tariff controls do not touch the default, TOP 15 or existing orders.
  const tariffs='/admin/listing/registration-tariffs';
  const auth={session:'fixture-admin-session',method:'PUT'};
  const change=(cityId,professionId,amountMinor,opts={})=>request(tariffs,{cityId,professionId,amountMinor},{...auth,...opts});
  const quote=({cityId,professionId})=>request('/craftsmen/registration-price?'+new URLSearchParams({cityId,professionId}));
  const otherCity=db.cities[1].id,otherProfession=db.professions[1].id;
  await change(cat.cityId,cat.professionId,789,{session:undefined,expected:401});
  await change('bad-city',cat.professionId,789,{expected:422});
  await change(cat.cityId,cat.professionId,-1,{expected:422});
  await change(null,cat.professionId,825);
  await change(cat.cityId,null,950);
  assert.equal((await quote(cat)).amountMinor,950);
  assert.equal((await quote({...cat,cityId:otherCity})).amountMinor,825);
  assert.equal((await quote({...cat,professionId:otherProfession})).amountMinor,950);
  assert.equal((await quote({cityId:otherCity,professionId:otherProfession})).amountMinor,0);
  assert.equal((await prepare()).price.amountMinor,950);
  await change(cat.cityId,cat.professionId,0);
  assert.equal((await prepare()).price.amountMinor,0);
  assert.equal((await quote(cat)).amountMinor,0);
  const stale=await prepare();
  await change(cat.cityId,cat.professionId,null);
  assert.equal((await prepare()).price.amountMinor,950);
  assert.equal((await request('/auth/craftsman/register',{...fields(),expectedAmountMinor:0},{expected:409})).code,'REGISTRATION_PRICE_CHANGED');
  assert.equal((await register(stale,fields(),{expected:409})).code,'GUIDED_REGISTRATION_PRICE_CHANGED');
  await pool.query("UPDATE system_config SET config_locked=true,lock_expires_at=now()+interval '1 hour' WHERE id='global_config'");
  await change(cat.cityId,cat.professionId,1,{expected:423});
  await pool.query("UPDATE system_config SET config_locked=false,lock_expires_at=NULL WHERE id='global_config'");
  const globalUpdate={cityId:null,professionId:null,amountMinor:1550};
  await request(tariffs,globalUpdate,{...auth,expected:409});
  assert.equal((await quote(cat)).amountMinor,950,'Unconfirmed universal update preserves special prices');
  await request(tariffs,{...globalUpdate,replaceAll:true},auth);
  assert.equal((await quote(cat)).amountMinor,1550);
  assert.equal((await quote({cityId:otherCity,professionId:otherProfession})).amountMinor,1550);
  await request(tariffs,{cityId:null,professionId:null,amountMinor:0},auth);

  assert.deepEqual((await request(tariffs,undefined,{session:auth.session})).overrides,[]);
  assert.equal((await quote(cat)).amountMinor,0);
  assert.equal((await pool.query('SELECT amount_minor FROM top15_prices WHERE id=$1',['price-fixture'])).rows[0].amount_minor,1000);
  assert.ok((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE action='UPDATE_REGISTRATION_TARIFF'")).rows[0].n>=6);
  pass('registration tariff precedence, explicit free, default fallback, stale amounts, role and config lock, audit, unchanged TOP 15');
  const p=await prepare(),data=fields();assert.ok(p.token);assert.equal(p.offer.amountMinor,0);
  const [first,second]=await Promise.all([register(p,data),request('/auth/craftsman/register',data,{token:p.token,expected:409})]);
  assert.ok(['GUIDED_IN_PROGRESS','GUIDED_COMPLETED'].includes(second.code));
  const outcome=await result(p.token);assert.equal(outcome.outcome.status,'ACTIVATED');assert.equal(outcome.registered,true);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,1);
  assert.equal((await pool.query('SELECT used_count FROM top15_offers WHERE id=$1',[offerId])).rows[0].used_count,1);
  await request('/auth/craftsman/register',data,{token:p.token,expected:409});assert.deepEqual(await result(p.token),outcome);
  assert.equal((await request('/craftsmen/me/guided-result',undefined,{session:first.sessionToken})).status,'ACTIVATED');
  await request('/craftsmen/me/guided-result',undefined,{expected:401});
  const receipt=(await pool.query("SELECT metadata FROM audit_logs WHERE target_type='GUIDED_REGISTRATION'")).rows[0].metadata;
  assert.ok(!JSON.stringify(receipt).includes(data.phone));assert.ok(!JSON.stringify(receipt).includes(data.password));
  pass('free guided registration, existing session, exact-once automatic membership, concurrent duplicate, lost-response lookup and own-account authorization');
  const normal=fields();await request('/auth/craftsman/register',{...normal,guided:true},{expected:201});
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM audit_logs WHERE target_type='GUIDED_REGISTRATION'")).rows[0].n,1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,1);
  pass('standard registration and spoofed browser boolean cannot cause automatic TOP 15');
  const declined=await prepare();await register(declined,{...fields(),top15TermsAccepted:false});assert.equal((await result(declined.token)).outcome.reason,'TERMS_NOT_ACCEPTED');
  const changing=await prepare();await price(3000);const paid=await prepare();assert.ok(paid.token);assert.equal(paid.paymentAvailable,false);assert.equal(paid.price.amountMinor,3000);await register(changing,fields(),{expected:409});
  // Race after cached free price: authoritative SQL price prevents even creating an account.
  db.listingPrice.amountMinor=0;const before=db.users.size;await register(changing,fields(),{expected:409});assert.equal(db.users.size,before);await price(0);
  pass('TOP 15 consent is optional; stale free quote and last-moment SQL price changes never open bank, create account or consume quota');
  await setOffer({months:12});const long=await prepare();await register(long,fields());assert.equal((await result(long.token)).outcome.reason,'OFFER_LISTING_TERM_TOO_SHORT');
  await setOffer({city:db.cities[1].id});const scope=await prepare();assert.equal(scope.offer,null);await register(scope,fields());assert.equal((await result(scope.token)).outcome.reason,'NO_FREE_OFFER');
  await setOffer();const changed=await prepare();await pool.query('UPDATE top15_offers SET amount_minor=1,version=version+1 WHERE id=$1',[offerId]);await register(changed,fields());assert.equal((await result(changed.token)).outcome.reason,'TOP15_PRICE_CHANGED');
  await setOffer({limit:1});const qa=await prepare(),qb=await prepare();await register(qa,fields());await register(qb,fields());assert.equal((await result(qb.token)).outcome.reason,'TOP15_PRICE_CHANGED');
  pass('listing term, category scope, changed offer and exhausted promotion preserve accounts and cannot create paid orders');
  await setOffer();failActivation=true;const failure=await prepare();await register(failure,fields());failActivation=false;assert.equal((await result(failure.token)).outcome.reason,'ACTIVATION_UNAVAILABLE');
  failReceipt=true;const rollback=await prepare(),rollbackFields=fields();const usersBefore=db.users.size;await register(rollback,rollbackFields,{expected:503});failReceipt=false;assert.equal(db.users.size,usersBefore);assert.equal((await result(rollback.token)).registered,false);
  pass('activation SQL fault rolls back only optional activation; receipt write fault rolls back account transaction and publishes no partial state');
  // Fill the last remaining place, then issue two simultaneous requests.
  await setOffer();const count=Number((await pool.query('SELECT count(*) AS n FROM top15_memberships')).rows[0].n);
  await pool.query("INSERT INTO top15_memberships(id,craftsman_id,city_id,profession_id,status,starts_at,expires_at) SELECT 'full-'||g,$1,$2,$3,'ACTIVE',now(),now()+interval '20 days' FROM generate_series(1,$4::int) g",[first.craftsman.id,cat.cityId,cat.professionId,14-count]);
  const lastA=await prepare(),lastB=await prepare();await Promise.all([register(lastA,fields()),register(lastB,fields())]);
  const lastResults=await Promise.all([result(lastA.token),result(lastB.token)]);assert.equal(lastResults.filter(x=>x.outcome.status==='ACTIVATED').length,1);assert.ok(lastResults.some(x=>x.outcome.reason==='TOP15_FULL'));
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,15);
  pass('last-place concurrent HTTP requests share existing category capacity check: exactly one wins, both accounts survive');
  // Existing SMS service, fake provider only. No real delivery.
  const adminHeaders={Authorization:'Bearer fixture-admin-session','Content-Type':'application/json','X-Forwarded-For':'127.3.0.1'};
  const smsSettings=await fetch(base+'/admin/registration-sms',{method:'PUT',headers:adminHeaders,body:JSON.stringify({enabled:true,apiKey:'fake_gosms_fixture_key_012345678901234'})});assert.equal(smsSettings.status,200);
  const smsPrep=await prepare(),smsData=fields();await register(smsPrep,smsData,{expected:428});
  const challenge=await request('/auth/registration-sms/send',{phone:smsData.phone,purpose:'craftsman'});
  await request('/auth/registration-sms/verify',{challengeId:challenge.challengeId,code:'000000'},{expected:422});
  const proof=await request('/auth/registration-sms/verify',{challengeId:challenge.challengeId,code:'123456'});
  await register(smsPrep,{...smsData,registrationSmsProof:proof.proof});
  const wrongPhone=await prepare();await register(wrongPhone,{...fields(),registrationSmsProof:proof.proof},{expected:428});
  pass('SMS on/off, wrong code, correct protected proof and cross-phone/replayed proof denial use the unchanged SMS gate');
  assert.equal(externalCalls,0);assert.ok(smsCalls>0);assert.equal(db.paymentIntents.size,0);
  const sanitized=copy.transferableRegistrationFields({...fields(),password:'private',registrationSmsProof:'private',bankAccount:'private',financialTermsAccepted:true});assert.equal(sanitized.password,undefined);assert.equal(sanitized.registrationSmsProof,undefined);assert.equal(sanitized.bankAccount,undefined);
  for(const lang of ['ka','ru','en']){assert.equal(copy.localRegistrationHelp(lang,'password: SyntheticSecret123'),copy.guidedCopy[lang].secret);assert.equal(copy.localRegistrationHelp(lang,'administrator data'),copy.guidedCopy[lang].denied);assert.equal(copy.localRegistrationHelp(lang,'TOP 15'),copy.guidedCopy[lang].answers[0]);}
  const tickets=guided.createGuidedTickets(()=>0),token=tickets.issue(cat.cityId,cat.professionId,null);tickets.acquire(token);assert.throws(()=>tickets.acquire(token),{code:'GUIDED_IN_PROGRESS'});assert.throws(()=>tickets.acquire('spoofed'),{code:'GUIDED_EXPIRED'});
  pass('three-language local help, no secret transfer, opaque workflow tickets; no bank, AI or real SMS used');
  // The existing snapshot reconciler must preserve the durable registration receipt.
  await storage.saveRows(pool,'audit_logs',[],()=>[],'unused for empty array');
  assert.deepEqual(await result(p.token),outcome);
  let clock=0;const expiring=guided.createGuidedTickets(()=>clock),expired=expiring.issue(cat.cityId,cat.professionId,null);clock=31*60*1000;assert.throws(()=>expiring.acquire(expired),{code:'GUIDED_EXPIRED'});
  pass('snapshot reconciliation preserves durable outcome and workflow tickets expire');
  // Mandatory distinction: paid registration + a free TOP 15 campaign with capacity.
  await fetch(base+'/admin/registration-sms',{method:'PUT',headers:adminHeaders,body:JSON.stringify({enabled:false})});
  await pool.query('DELETE FROM top15_offer_uses');await pool.query('DELETE FROM top15_memberships');db.top15Memberships.clear();
  await setOffer();await price(3000);
  process.env.APP_ORIGIN='https://guided-test.example.invalid';process.env.BOG_PAYMENT_ENV='sandbox';process.env.BOG_SANDBOX_CLIENT_ID='synthetic-guided-client';process.env.BOG_SANDBOX_CLIENT_SECRET='synthetic-guided-secret';
  db.providerConfig.payment.find(p=>p.id==='prov-bog').isActive=true;
  const orders=new Map(),states=new Map();
  globalThis.fetch=async(url,options={})=>{
    const parsed=new URL(url);
    if(parsed.hostname==='127.0.0.1')return nativeFetch(url,options);
    if(parsed.hostname==='api.gosms.ge')return Response.json(parsed.pathname.endsWith('/sms-balance')?{success:true,balance:100}:parsed.pathname.endsWith('/otp/send')?{success:true,to:JSON.parse(options.body).phone,hash:'synthetic-paid-otp'}:{success:true,verify:JSON.parse(options.body).code==='123456'});
    if(parsed.hostname==='oauth2-sandbox.bog.ge')return Response.json({access_token:'synthetic-bank-token'});
    if(parsed.hostname==='api-sandbox.bog.ge'){
      if(options.method==='POST'){const id='synthetic-guided-bank-'+orders.size;orders.set(id,JSON.parse(options.body));return Response.json({id,_links:{redirect:{href:'https://payment-sandbox.bog.ge/?order_id='+id}}});}
      const id=parsed.pathname.split('/').at(-1),order=orders.get(id);assert.ok(order);
      const state=states.get(id)||'created';return Response.json({order_id:id,external_order_id:order.external_order_id,order_status:{key:state},purchase_units:{currency_code:'GEL',request_amount:String(order.purchase_units.total_amount),transfer_amount:state==='completed'?String(order.purchase_units.total_amount):'0'}});
    }
    throw Error('External network disabled in paid-registration test');
  };
  const positive=await prepare();assert.equal(positive.price.amountMinor,3000);assert.ok(positive.token);assert.equal(positive.paymentAvailable,true);
  for(const state of ['rejected','completed']){
    const checkoutProof=(state==='completed'?'b':'c').repeat(64);
    const order=await request('/auth/craftsman/register',{...fields(),photos:[{url:eventLogo}],paid:true,bankAccount:'GE29NB0000000101904917',providerId:'prov-bog',checkoutProof,financialTermsAccepted:true},{expected:202});
    assert.equal(order.status,'PENDING');assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,0);
    const intent=db.paymentIntents.get(order.paymentIntentId);states.set(intent.bankPaymentId,state);
    const settled=await request('/payments/bog/'+intent.id+'/status',{checkoutProof});assert.equal(settled.status,state==='completed'?'SUCCEEDED':'FAILED');
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,0);
    assert.equal((await pool.query('SELECT used_count FROM top15_offers WHERE id=$1',[offerId])).rows[0].used_count,0);
    const savedPhoto=await pool.query('SELECT url FROM craftsman_photos WHERE craftsman_id=$1',[intent.providerCheckout.registration.craftsman.id]);
    assert.equal(savedPhoto.rows.length,state==='completed'?1:0);
    if(state==='completed')assert.equal(savedPhoto.rows[0].url,eventLogo);

  }
  pass('paid ordinary registration with free offer/capacity: pending, rejected and successful sandbox settlement never activate automatic TOP 15 or consume quota');
  const guidedPaidFields=()=>({...fields(),paid:true,bankAccount:'GE29NB0000000101904917',providerId:'prov-bog',checkoutProof:'z'.repeat(64),financialTermsAccepted:true});
  const guidedPaid=await prepare(),paidFields=guidedPaidFields();
  assert.equal(guidedPaid.offer,null);
  const beforePaid=db.users.size,bankCount=orders.size;
  await register(guidedPaid,{...paidFields,bankAccount:''},{expected:422});
  await register(guidedPaid,{...paidFields,financialTermsAccepted:false},{expected:428});
  await register(guidedPaid,{...paidFields,paid:false},{expected:402});
  assert.equal(orders.size,bankCount);assert.equal(db.users.size,beforePaid);
  // Quote drift in either direction and authoritative SQL-only drift reject before any bank order.
  await price(2000);await register(guidedPaid,{...paidFields,phone:fields().phone},{expected:409});await price(0);await register(guidedPaid,{...paidFields,phone:fields().phone},{expected:409});await price(3000);
  await pool.query("UPDATE system_config SET standard_listing_price_minor=2500 WHERE id='global_config'");
  await register(guidedPaid,{...paidFields,phone:fields().phone},{expected:409});await price(3000);
  assert.equal(orders.size,bankCount);assert.equal(db.users.size,beforePaid);
  // The normal registration SMS gate applies to guided paid orders too.
  await fetch(base+'/admin/registration-sms',{method:'PUT',headers:adminHeaders,body:JSON.stringify({enabled:true})});
  await register(guidedPaid,{...paidFields,phone:fields().phone},{expected:428});
  // Use fresh ticket/phone below because the registration endpoint rate limits repeated attempts.
  const reviewed=await prepare(),reviewedData=guidedPaidFields();
  const paidChallenge=await request('/auth/registration-sms/send',{phone:reviewedData.phone,purpose:'craftsman'});
  const paidProof=await request('/auth/registration-sms/verify',{challengeId:paidChallenge.challengeId,code:'123456'});
  await register(reviewed,{...reviewedData,phone:fields().phone,registrationSmsProof:paidProof.proof},{expected:428});
  reviewedData.registrationSmsProof=paidProof.proof;
  const pending=await register(reviewed,reviewedData,{expected:202});
  assert.equal(pending.status,'PENDING');assert.match(pending.redirectUrl,/^https:\/\/payment-sandbox\.bog\.ge/);assert.equal(db.users.size,beforePaid);
  const intent=db.paymentIntents.get(pending.id);assert.equal(intent.amountMinor,3000);assert.equal(intent.providerCheckout.guidedRegistrationId,guided.guidedReceiptId(reviewed.token));
  await register(reviewed,reviewedData,{expected:409});
  const withoutProof=await request('/auth/craftsman/guided/result',{token:reviewed.token});assert.equal(withoutProof.payment,undefined);
  const recovered=await request('/auth/craftsman/guided/result',{token:reviewed.token,checkoutProof:reviewedData.checkoutProof});assert.equal(recovered.payment.id,pending.id);assert.equal(recovered.registered,false);
  assert.ok(!JSON.stringify(recovered).includes(reviewedData.phone));assert.ok(!JSON.stringify(recovered).includes(reviewedData.bankAccount));assert.ok(!JSON.stringify(recovered).includes(reviewedData.password));
  const switches='/admin/operation-switches';
  const switchState=await request(switches,undefined,{session:'fixture-admin-session'});
  const toggle=(kind,paused,expectedRevision)=>request(switches+'/'+kind,{paused,expectedRevision},{session:'fixture-admin-session',method:'PUT'});
  const purchasesPause=await toggle('purchase',true,switchState.purchase.revision);
  // Valid paid requests are rejected without consuming a bank payment.
  const deniedWhilePaused=await request('/auth/craftsman/register',{...guidedPaidFields(),phone:fields().phone},{expected:503});
  assert.equal(deniedWhilePaused.code,'GLOBAL_PURCHASE_PAUSED');
  const registrationsPause=await toggle('registration',true,switchState.registration.revision);
  assert.equal((await request('/auth/craftsman/guided/prepare',cat,{expected:503})).code,'GLOBAL_REGISTRATION_PAUSED');
  assert.equal(orders.size,bankCount+1);
  states.set(intent.bankPaymentId,'completed');
  const confirmed=await request('/payments/bog/'+intent.id+'/status',{checkoutProof:reviewedData.checkoutProof});assert.equal(confirmed.status,'SUCCEEDED');
  assert.equal(db.users.size,beforePaid+1);assert.equal((await pool.query("SELECT count(*)::int n FROM craftsmen WHERE id=$1",[intent.providerCheckout.registration.craftsman.id])).rows[0].n,1);
  const recoveredSuccess=await request('/auth/craftsman/guided/result',{token:reviewed.token,checkoutProof:reviewedData.checkoutProof});assert.equal(recoveredSuccess.registered,true);
  assert.equal((await request('/payments/bog/'+intent.id+'/status',{checkoutProof:reviewedData.checkoutProof})).status,'SUCCEEDED');assert.equal(db.users.size,beforePaid+1);
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM top15_memberships')).rows[0].n,0);
  await fetch(base+'/admin/registration-sms',{method:'PUT',headers:adminHeaders,body:JSON.stringify({enabled:false})});
  await toggle('registration',false,registrationsPause.revision);
  await toggle('purchase',false,purchasesPause.revision);
  pass('pre-pause bank payment, settlement and duplicate status recover while both emergency switches are paused; new requests do not reach bank');
  const rejectedTicket=await prepare(),rejectedData={...guidedPaidFields(),checkoutProof:'q'.repeat(64)};
  const rejectedOrder=await register(rejectedTicket,rejectedData,{expected:202});states.set(db.paymentIntents.get(rejectedOrder.id).bankPaymentId,'rejected');
  assert.equal((await request('/payments/bog/'+rejectedOrder.id+'/status',{checkoutProof:rejectedData.checkoutProof})).status,'FAILED');assert.equal(db.users.size,beforePaid+1);
  pass('paid guided registration: reviewed amount and IBAN, consent, SMS, no account before payment, independent promotion, durable recovery with both proofs, duplicate confirmation and failed payment');

  // Set a category price different from the global default and charge precisely that
  // amount in both registration routes. Removing the override does not reprice an open order.
  await change(cat.cityId,cat.professionId,1234);
  const scoped=await prepare();
  assert.equal(scoped.price.amountMinor,1234);
  assert.equal((await quote(cat)).amountMinor,1234);
  const standard={...guidedPaidFields(),checkoutProof:'f'.repeat(64),expectedAmountMinor:1234};
  const noQuote=await request('/auth/craftsman/register',{...standard,expectedAmountMinor:undefined},{expected:409});
  assert.equal(noQuote.code,'REGISTRATION_PRICE_CHANGED');
  const standardOrder=await request('/auth/craftsman/register',standard,{expected:202});
  const guidedScopedData={...guidedPaidFields(),checkoutProof:'x'.repeat(64)};
  const guidedOrder=await register(scoped,guidedScopedData,{expected:202});
  await change(cat.cityId,cat.professionId,null);
  for(const [order,buyer] of [[standardOrder,standard],[guidedOrder,guidedScopedData]]){
    const scopedIntent=db.paymentIntents.get(order.paymentIntentId||order.id);
    assert.equal(scopedIntent.amountMinor,1234);
    assert.equal(orders.get(scopedIntent.bankPaymentId).purchase_units.total_amount,12.34);
    states.set(scopedIntent.bankPaymentId,'completed');
    assert.equal((await request('/payments/bog/'+scopedIntent.id+'/status',{checkoutProof:buyer.checkoutProof})).status,'SUCCEEDED');
  }
  assert.equal((await quote(cat)).amountMinor,3000);
  pass('standard and Jarvis checkouts both charge the confirmed category amount; a later tariff edit leaves pending orders intact');

  const nicknameOrderData={...fields(),name:'master558payment',paid:true,bankAccount:'GE29NB0000000101904917',providerId:'prov-bog',checkoutProof:'d'.repeat(64),financialTermsAccepted:true};
  const nicknameOrder=await request('/auth/craftsman/register',nicknameOrderData,{expected:202});
  const retryOrder=await request('/auth/craftsman/register',nicknameOrderData,{expected:202});assert.equal(retryOrder.paymentIntentId,nicknameOrder.paymentIntentId);
  const orderCount=orders.size;const taken=await request('/auth/craftsman/register',{...nicknameOrderData,...fields(),name:'MASTER558PAYMENT',paid:true,bankAccount:'GE29NB0000000101904917',providerId:'prov-bog',checkoutProof:'e'.repeat(64),financialTermsAccepted:true},{expected:409});assert.equal(taken.code,'NICKNAME_TAKEN');assert.equal(orders.size,orderCount,'A nickname conflict cannot create a bank order');
  const nicknameIntent=db.paymentIntents.get(nicknameOrder.paymentIntentId);states.set(nicknameIntent.bankPaymentId,'completed');assert.equal((await request('/payments/bog/'+nicknameIntent.id+'/status',{checkoutProof:nicknameOrderData.checkoutProof})).status,'SUCCEEDED');
  await price(0);const nicknameTickets=[await prepare(),await prepare()],nicknameData=[{...fields(),name:'master559race',top15TermsAccepted:false},{...fields(),name:'MASTER559RACE',top15TermsAccepted:false}];
  const competing=await Promise.all(nicknameData.map(async(data,i)=>{const response=await fetch(base+'/auth/craftsman/register',{method:'POST',headers:{'Content-Type':'application/json','X-Forwarded-For':'127.5.1.'+(i+1),'X-Master-Boy-Registration':nicknameTickets[i].token},body:JSON.stringify(data)});return {status:response.status,body:await response.json()};}));
  assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);assert.equal((await pool.query("SELECT count(*)::int n FROM craftsmen WHERE lower(name)='master559race'")).rows[0].n,1);
  const loser=competing.findIndex(r=>r.status===409);assert.equal(competing[loser].body.code,'NICKNAME_TAKEN');await register(nicknameTickets[loser],{...nicknameData[loser],name:'master560retry'});
  pass('nickname reservation covers bank checkout retries/settlement without a second charge; simultaneous free registrations create one nickname, roll back the losing account, and allow correction/retry');
  const photoData={...fields(),top15TermsAccepted:false,photos:[{url:eventLogo}]};
  for(const invalid of ['data:image/webp;base64,AAAA',nonSquareEventLogo,'data:image/svg+xml;base64,AAAA','data:image/webp;base64,'+'A'.repeat(33000)]){
    await request('/auth/craftsman/register',{...fields(),photos:[{url:invalid}]},{expected:422});
  }
  const photoRegistration=await request('/auth/craftsman/register',photoData,{expected:201});
  const c=db.craftsmen.get(photoRegistration.craftsman.id),path='/craftsmen/'+c.id+'/profile-photo/'+c.photos[0].id;
  assert.deepEqual(c.workingHours,{});
  assert.equal((await pool.query('SELECT url FROM craftsman_photos WHERE craftsman_id=$1',[c.id])).rows[0].url,eventLogo);
  const publicProfile=db.toPublicCraftsman(c,'ka');
  assert.equal(publicProfile.primaryPhotoUrl,'/api/v1'+path);
  assert.equal(publicProfile.photos[0].url,'/api/v1'+path);
  assert.ok(!JSON.stringify(publicProfile).includes('data:image'));
  const imageRes=await nativeFetch(base+path);
  assert.equal(imageRes.status,200);assert.match(imageRes.headers.get('content-type'),/^image\/webp/);
  assert.deepEqual(Buffer.from(await imageRes.arrayBuffer()),Buffer.from(eventLogo.split(',')[1],'base64'));
  const user=db.users.get(c.userId);user.status='BLOCKED';assert.equal((await nativeFetch(base+path)).status,404);user.status='ACTIVE';
  assert.equal((await nativeFetch(base+path+'-missing')).status,404);
  assert.equal(copy.transferableRegistrationFields({photoUrl:eventLogo}).photoUrl,eventLogo);
  pass('optional direct photo stored in free and settled paid registration, bounded WebP validation, public image bytes, blocked and missing profiles, no raw image in directory JSON');
  console.log('ALL GUIDED REGISTRATION DATABASE AND HTTP CHECKS PASSED');
}catch(error){console.error(error.message,lastSqlError);process.exitCode=1;}finally{globalThis.fetch=nativeFetch;if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}await pg.close();}
