// Full route wiring against isolated PostgreSQL and a simulated private Storage API.
// No external requests, real bank orders or production credentials.
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import express from 'express';
import path from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
for(const key of ['DATABASE_URL','SUPABASE_DB_URL','SUPABASE_DB_CA_CERT'])delete process.env[key];
process.env.NODE_ENV='test';
delete process.env.RESTAURANTS_ENABLED;delete process.env.MANAGED_PHOTOS_ENABLED;
const {apiRouter}=await import('../server/routes.ts');
const {storage}=await import('../server/storage.ts');
const {db}=await import('../server/db.ts');
const pg=await PGlite.create();
let queue=Promise.resolve();
const pool={
 async connect(){
   const previous=queue;
   let release;queue=new Promise(resolve=>{release=resolve;});
   await previous;
   return {query:async(sql,params)=>{
     // node-postgres serializes custom enum arrays as Postgres literals; PGlite
     // needs the same representation supplied explicitly for this custom type.
     const bind=params?.slice();
     if(bind&&sql.includes('::user_role[]'))for(let i=0;i<bind.length;i++){if(Array.isArray(bind[i]))bind[i]='{'+bind[i].join(',')+'}';}
     const r=await pg.query(sql,bind);
     return {...r,rowCount:r.affectedRows??r.rows.length};
   },release};
 },
 async query(sql,params){const c=await this.connect();try{return await c.query(sql,params);}finally{c.release();}}
};
const bankAttempts=[];
const bankOrders=new Map();let fixtureBank=false,receiptState='completed',receiptRefund='0.00',receiptMismatch=false;
let receiptReads=0;
const objects=new Map();
const image=Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoBAAEAAQAcJaACdLoAA5gA/uwmX6FPtRTsP/1On/6nT/9Tp/9SgAAA','base64');
const bucket='masterboy-managed-photos';
const originalFetch=fetch;
let assistantInput;
let fixtureAI=false;
const otpFixtureKey='fixture-registration-key-not-for-production';
let smsRequests=0, smsBalance=25;
const sentNumbers=[];
globalThis.fetch=async(url,options={})=>{
  const target=new URL(url);
  if(target.origin==='https://api.gosms.ge'){
    smsRequests++;
    assert.equal(target.search,'');
    const body=JSON.parse(String(options.body));
    assert.equal(body.api_key,otpFixtureKey);
    if(target.pathname.endsWith('/sms-balance'))return Response.json({success:true,balance:smsBalance});
    if(target.pathname.endsWith('/otp/send')){sentNumbers.push(body.phone);return Response.json({success:true,to:body.phone,hash:'test-hash-'+body.phone});}
    assert.equal(body.hash,'test-hash-'+body.phone);
    return Response.json({success:true,verify:body.code==='123456'});
  }
  if(fixtureAI&&target.hostname==='api.openai.com'){
    assistantInput=JSON.parse(String(options.body));
    return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({type:'message',message:'jarvis restaurant reply'})}]}]});
  }
  if(target.hostname==='test-storage.supabase.co'){
    const route=target.pathname.replace('/storage/v1','');
    const key=route.split('/').at(-1);
    if(options.method==='PUT'&&route.startsWith('/object/upload/sign/')){
      assert.equal(options.headers.Authorization,undefined);
      if(objects.has(key))return new Response(null,{status:409});
      objects.set(key,options.body);
      return Response.json({Key:key});
    }
    assert.equal(options.headers.apikey,'sb_secret_fixture');
    if(route.startsWith('/bucket/'))return Response.json({id:bucket,public:false,file_size_limit:100000,allowed_mime_types:['image/webp']});
    if(route.startsWith('/object/upload/sign/'))return Response.json({url:route+'?token=a.b.c'});
    if(route.startsWith('/object/sign/'))return Response.json({signedURL:route+'?token=a.b.c'});
    if(route.startsWith('/object/authenticated/')){
      const bytes=objects.get(key);
      return bytes?new Response(bytes,{headers:{'Content-Type':'image/webp'}}):new Response(null,{status:404});
    }
    throw new Error('Unknown fixture Storage API route: '+route);
  }
  if(fixtureBank&&target.hostname.endsWith('.bog.ge')&&target.hostname.includes('sandbox')){
    if(target.pathname.endsWith('/token'))return Response.json({access_token:'fixture-bank-token'});
    if(target.pathname.endsWith('/orders')){
      const body=JSON.parse(String(options.body));
      const key=options.headers['Idempotency-Key'];assert.equal(key,body.external_order_id);
      if(!bankOrders.has(key))bankOrders.set(key,{id:randomUUID(),external:key,amount:body.purchase_units.total_amount.toFixed(2)});
      const order=bankOrders.get(key);
      return Response.json({id:order.id,_links:{redirect:{href:'https://payment-sandbox.bog.ge/checkout/'+order.id}}});
    }
    const order=[...bankOrders.values()].find(order=>target.pathname.endsWith('/'+order.id));assert.ok(order);
    receiptReads++;
    return Response.json({order_id:order.id,external_order_id:receiptMismatch?randomUUID():order.external,order_status:{key:receiptState},
      purchase_units:{currency_code:'GEL',request_amount:order.amount,transfer_amount:order.amount,refund_amount:receiptRefund}});
  }
  if(target.hostname!=='127.0.0.1'){bankAttempts.push(target.origin);throw new Error('External requests prevented');}
  return originalFetch(url,options);
};
const catalog='city1';const trade='trade1';
let server;
try{
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for(const file of (await readdir(new URL('../migrations/',import.meta.url))).filter(file=>file.endsWith('.sql')&&!file.startsWith('002_')).sort()){
    await pg.exec((await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  }
  await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES('${catalog}','ფოთი','Поти','Poti',42,41);
     INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES('${trade}','ხელოსანი','Мастер','Craft');
     INSERT INTO system_config(id,standard_listing_price_minor) VALUES('global_config',0);
     INSERT INTO users(id,phone,password_hash,roles) VALUES('super','+995555399999','fixture',ARRAY['SUPER_ADMIN']::user_role[]),
       ('admin','+995555399998','fixture',ARRAY['ADMIN']::user_role[]),('existing-craft','+995555399997','fixture',ARRAY['CRAFTSMAN']::user_role[]);`);
  await pg.exec('SET ROLE masterboy_app');
  storage.pool=pool;
  db.users.clear();db.sessions.clear();db.craftsmen.clear();db.craftsmanListings.clear();db.craftsmanDrafts.clear();
  db.paymentIntents.clear();db.top15Memberships.clear();db.top15Reservations.clear();db.top15Prices.clear();db.advertisements.clear();
  db.auditLog=[];db.aiReports=[];db.supportMessages=[];db.listingPurgeLog=[];
  db.cities=[{id:catalog,name:{ka:'ფოთი',ru:'Поти',en:'Poti'},isActive:true,lat:42,lng:41}];
  db.professions=[{id:trade,name:{ka:'ხელოსანი',ru:'Мастер',en:'Craft'},isActive:true}];db.listingPrice.amountMinor=0;
  for(const [id,role,phone] of [['super','SUPER_ADMIN','+995555399999'],['admin','ADMIN','+995555399998'],['existing-craft','CRAFTSMAN','+995555399997']]){
    db.users.set(id,{id,roles:[role],phone,status:'ACTIVE',password:'fixture',createdAt:new Date().toISOString()});
    db.sessions.set(id,{userId:id,createdAt:Date.now()});
  }
  const app=express();app.use('/api/v1/payments/bog/callback',express.raw({type:'application/json'}));app.use(express.json());app.use('/api/v1',apiRouter);
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  const req=async(path,{method='GET',token,json,status=200,ip}={})=>{
    const r=await fetch(origin+path,{method,redirect:'manual',headers:{...(ip?{'X-Forwarded-For':ip}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(json?{'Content-Type':'application/json'}:{})},body:json?JSON.stringify(json):undefined});
    const text=await r.text();
    assert.equal(r.status,status,path+': '+text);
    try{return JSON.parse(text);}catch{return {text,location:r.headers.get('location')};}
  };
  assert.equal((await req('/restaurants/availability')).enabled,false);
  await req('/restaurants?cityId='+catalog,{status:404});
  await req('/restaurants/me/dishes',{status:404});
  assert.equal((await req('/photos/availability')).enabled,false);
  assert.equal((await req('/cities'))[0].name,'ფოთი');

  process.env.RESTAURANTS_ENABLED='true';process.env.MANAGED_PHOTOS_ENABLED='true';
  process.env.PHOTO_STORAGE_SUPABASE_URL='https://test-storage.supabase.co';
  process.env.PHOTO_STORAGE_SERVICE_KEY='sb_secret_fixture';
  const venue={businessKind:'RESTAURANT',cityId:catalog,name:'Our Restaurant',address:'Fixture Bank Street',phone:'+995555010123',mapsUrl:'https://www.google.com/maps?q=42,41',description:'Menu'};
  const register=(phone,businessKind='RESTAURANT')=>req('/auth/restaurant/register',{method:'POST',json:{...venue,businessKind,accountPhone:phone,password:'restaurant-fixture-strong',status:'ACTIVE'},status:201});
  assert.equal((await req('/auth/restaurant/register',{method:'POST',json:{...venue,businessKind:undefined,accountPhone:'555018001',password:'restaurant-fixture-strong'},ip:'198.51.100.51',status:400})).code,'INVALID_RESTAURANT_BUSINESS_KIND');
  assert.equal((await req('/auth/restaurant/register',{method:'POST',json:{...venue,businessKind:'NOT_A_TYPE',accountPhone:'555018002',password:'restaurant-fixture-strong'},ip:'198.51.100.52',status:400})).code,'INVALID_RESTAURANT_BUSINESS_KIND');
  const one=await register('555010321'),two=await register('+995555010322','BAKERY');
  assert.equal(one.restaurant.businessKind,'RESTAURANT');assert.equal(two.restaurant.businessKind,'BAKERY');
  assert.equal((await req('/restaurants/me',{token:two.sessionToken})).businessKind,'BAKERY');
  assert.deepEqual(one.user.roles,['RESTAURANT_OWNER']);assert.equal(one.user.password,undefined);
  assert.equal(one.restaurant.status,'DRAFT');
  await req('/auth/restaurant/register',{method:'POST',json:{...venue,accountPhone:'555010321',password:'another-fixture-strong'},status:409});
  const logged=await req('/auth/login',{method:'POST',json:{phone:'555010321',password:'restaurant-fixture-strong'}});
  assert.equal(logged.isNewUser,false);
  assert.equal((await req('/auth/me',{token:logged.sessionToken})).id,one.user.id);
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants.length,0);
  assert.equal((await req('/restaurants/me',{token:one.sessionToken})).id,one.restaurant.id);
  await req('/admin/restaurants',{token:one.sessionToken,status:403});
  assert.equal((await req('/admin/restaurants',{token:'admin'})).total,2);
  await req('/admin/restaurants/top15',{token:'admin',status:403});
  await req('/admin/restaurants/top15/'+catalog,{method:'PUT',token:'admin',json:{amountMinor:100,campaign:null},status:403});
  await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'existing-craft',json:{status:'ACTIVE'},status:403});
  await req('/restaurants/me/dishes',{token:'existing-craft',status:403});
  // New restaurant assistant uses real HTTP authentication and real scoped SQL.
  await req('/restaurants/me/assistant/chat',{method:'POST',json:{message:'my restaurant'},status:401});
  await req('/restaurants/me/assistant/chat',{method:'POST',token:'admin',json:{message:'my restaurant'},status:403});
  await req('/restaurants/me/assistant/chat',{method:'POST',token:'existing-craft',json:{message:'my restaurant'},status:403});
  const originalAgentSettings=storage.loadSuperAdminAgentSettings;
  const originalAI={...db.providerConfig.ai};const originalAIKey=db.openAiApiKey;
  try{
    storage.loadSuperAdminAgentSettings=async()=>({enabled:true,rules:'',messages:[]});
    db.openAiApiKey='sk-FIXTURESECRET-12345678901234567890';db.providerConfig.ai={...db.providerConfig.ai,selectedProvider:'openai',openaiModel:'fixture-model',configured:true};
    fixtureAI=true;
    const reply=await req('/restaurants/me/assistant/chat',{method:'POST',token:one.sessionToken,json:{message:'my restaurant',role:'SUPER_ADMIN',ownerId:two.user.id}});
    assert.equal(reply.role,'RESTAURANT_OWNER');assert.equal(reply.message,'jarvis restaurant reply');
    const received=JSON.parse(assistantInput.input);
    assert.equal(received.snapshot.verifiedActor.role,'RESTAURANT_OWNER');
    assert.equal(received.snapshot.craftsmen.total,0);
    assert.equal(received.registrationGuidance.restaurants.scope,'RESTAURANT_OWNER');
    assert.equal(received.registrationGuidance.restaurants.restaurants.items.length,1);
    assert.equal(received.registrationGuidance.restaurants.restaurants.items[0].id,one.restaurant.id);
    assert.ok(!JSON.stringify(received).includes(two.user.id));
    assert.match(assistantInput.instructions,/Restaurant and craftsman products are separate/);
    await req('/restaurants/me/assistant/chat',{method:'POST',token:one.sessionToken,json:{message:' '},status:400});
    storage.loadSuperAdminAgentSettings=async()=>({enabled:false,rules:'',messages:[]});
    await req('/restaurants/me/assistant/chat',{method:'POST',token:one.sessionToken,json:{message:'my restaurant'},status:409});
    process.env.RESTAURANTS_ENABLED='false';
    await req('/restaurants/me/assistant/chat',{method:'POST',token:one.sessionToken,json:{message:'my restaurant'},status:404});
    process.env.RESTAURANTS_ENABLED='true';
  }finally{
    storage.loadSuperAdminAgentSettings=originalAgentSettings;db.providerConfig.ai=originalAI;db.openAiApiKey=originalAIKey;fixtureAI=false;
  }
  const dish=await req('/restaurants/me/dishes',{method:'POST',token:one.sessionToken,json:{name:'ხაჭაპური',description:'Fresh',priceTetri:1350,isAvailable:true,displayOrder:1,photoObjectKey:'fake.webp'},status:201});
  assert.equal(dish.photoObjectKey,null);assert.equal(dish.priceTetri,1350);
  const dishPath='/restaurants/me/dishes/'+dish.id;
  await req(dishPath,{method:'DELETE',token:two.sessionToken,status:404});
  const grant=await req(dishPath+'/photo-upload',{method:'POST',token:one.sessionToken,status:201});
  await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:grant.uploadId},status:409});
  await fetch(grant.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:image});
  const saved=await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:grant.uploadId}});
  assert.equal(saved.photoObjectKey,'/api/v1/photos/'+grant.uploadId);
  await req('/photos/'+grant.uploadId,{status:404});
  assert.match((await req(dishPath+'/photo-view',{token:one.sessionToken})).url,/test-storage\.supabase\.co/);
  await req(dishPath+'/photo-view',{token:two.sessionToken,status:404});
  await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants[0].id,one.restaurant.id);
  assert.equal((await req('/restaurants/'+one.restaurant.id+'/dishes'))[0].photoObjectKey,saved.photoObjectKey);
  assert.match((await req('/photos/'+grant.uploadId,{status:302})).location,/test-storage\.supabase\.co/);
  const invalid=await req(dishPath+'/photo-upload',{method:'POST',token:one.sessionToken,status:201});
  await fetch(invalid.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:Buffer.from('not a webp')});
  await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:invalid.uploadId},status:422});
  assert.equal((await req('/restaurants/me/dishes',{token:one.sessionToken}))[0].photoObjectKey,saved.photoObjectKey);
  assert.equal((await req('/admin/restaurants',{token:'super'})).total,2);
  await req('/admin/restaurants/top15/'+catalog,{method:'PUT',token:'super',json:{amountMinor:500,campaign:null}});
  assert.equal((await req('/restaurants/me/top15',{token:one.sessionToken})).paidCheckoutAvailable,false);
  await req('/restaurants/me/top15',{method:'POST',token:one.sessionToken,json:{requestKey:randomUUID(),expectedAmountMinor:500},status:409});
  assert.equal((await req('/admin/restaurants/top15',{token:'super'}))[0].occupied,0);
  await req('/admin/restaurants/top15/'+catalog,{method:'PUT',token:'super',json:{amountMinor:500,campaign:{id:randomUUID(),limit:2,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+60000).toISOString()}}});
  const start=await req('/restaurants/me/top15',{method:'POST',token:one.sessionToken,json:{requestKey:randomUUID(),expectedAmountMinor:0},status:201});
  assert.equal(start.state,'ACTIVE');assert.equal(start.amountMinor,0);
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants[0].isTop15,true);
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants[0].businessKind,'RESTAURANT');
  assert.equal((await req('/admin/restaurants/top15',{token:'super'}))[0].occupied,1);
  const crmPath='/admin/restaurants?cityId='+catalog;
  const crmIn=await req(crmPath+'&top15=IN&status=ACTIVE',{token:'super'});
  assert.equal(crmIn.total,1);
  assert.equal(crmIn.restaurants[0].id,one.restaurant.id);
  assert.ok(crmIn.restaurants[0].createdAt);
  assert.equal(crmIn.restaurants[0].top15.endsAt,start.endsAt);
  assert.equal((await req(crmPath+'&q='+encodeURIComponent(one.restaurant.name)+'&status=ACTIVE',{token:'super'})).total,1);
  assert.equal((await req(crmPath+'&q=unmatched-restaurant-name',{token:'super'})).total,0);
  assert.equal((await req(crmPath+'&q=%25',{token:'super'})).total,0);
  assert.equal((await req(crmPath+'&offset=50',{token:'super'})).restaurants.length,0);
  assert.equal((await req(crmPath+'&offset=50',{token:'super'})).total,2);
  assert.deepEqual((await req(crmPath+'&top15=OUT&status=DRAFT',{token:'super'})).restaurants.map(r=>r.id),[two.restaurant.id]);
  await req(crmPath+'&top15=NOT_A_FILTER',{token:'super',status:400});
  await req(crmPath+'&status[]=ACTIVE',{token:'super',status:400});
  await req(crmPath+'&top15=IN',{status:401});
  assert.equal((await req(crmPath+'&top15=IN',{token:'admin'})).total,1);
  await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'admin',json:{status:'BLOCKED'}});
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants.length,0);
  assert.equal((await req(crmPath+'&top15=IN',{token:'super'})).total,0);
  const blocked=await req(crmPath+'&status=BLOCKED&top15=OUT',{token:'super'});
  assert.equal(blocked.restaurants[0].id,one.restaurant.id);
  assert.equal(blocked.restaurants[0].top15,null);
  await req('/photos/'+grant.uploadId,{status:404});

  // Restaurant work does not introduce any new craftsman upload routes.
  await req('/photos/registration',{method:'POST',status:404});
  await req('/craftsmen/me/photo-upload',{method:'POST',token:'existing-craft',status:404});
  await db.persistRuntimeState();
  assert.equal((await req('/auth/me',{token:one.sessionToken})).roles[0],'RESTAURANT_OWNER');
  assert.ok((await storage.loadRuntimeCollection('users'))[one.user.id]);
  assert.deepEqual(bankAttempts,[]);
  // Exercise the real restaurant BOG adapter through authenticated HTTP routes.
  fixtureBank=true;
  Object.assign(process.env,{BOG_PAYMENT_ENV:'sandbox',APP_ORIGIN:'https://restaurant-fixture.example',BOG_SANDBOX_CLIENT_ID:'fixture-id',BOG_SANDBOX_CLIENT_SECRET:'fixture-secret'});
  db.providerConfig.payment=[{id:'prov-bog',isActive:true,clientId:'unused-live-fixture',secretKey:'unused-live-fixture'}];
  await req('/admin/restaurants/'+two.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants.find(r=>r.id===two.restaurant.id).businessKind,'BAKERY');
  const previousCampaign=(await req('/admin/restaurants/top15',{token:'super'})).find(row=>row.cityId===catalog).campaign;
  const renewal={id:randomUUID(),limit:4,startsAt:new Date(Date.now()-30000).toISOString(),endsAt:new Date(Date.now()+300000).toISOString()};
  const campaignPath='/admin/restaurants/top15/'+catalog;
  await req(campaignPath,{method:'PUT',token:'super',json:{amountMinor:500,campaign:renewal,expectedCampaign:previousCampaign},status:409});
  const updatedCampaign=await req(campaignPath,{method:'PUT',token:'super',json:{amountMinor:800,campaign:renewal,expectedCampaign:previousCampaign,confirmReplacement:true}});
  assert.equal(updatedCampaign.amountMinor,500,'campaign edits never replace regular tariff');
  assert.equal(updatedCampaign.campaign.id,renewal.id);
  await req(campaignPath,{method:'PUT',token:'super',json:{amountMinor:500,campaign:null,expectedCampaign:previousCampaign,confirmReplacement:true},status:409});
  assert.equal((await req('/admin/restaurants/top15',{token:'super'})).find(row=>row.cityId===catalog).campaign.id,renewal.id);
  assert.equal((await pg.query('SELECT state,campaign_id FROM masterboy_restaurant_top15.orders WHERE id=$1',[start.id])).rows[0].campaign_id,previousCampaign.id);
  assert.equal((await req('/restaurants/me/top15',{method:'POST',token:two.sessionToken,status:409,
    json:{requestKey:randomUUID(),expectedAmountMinor:0,expectedCampaignId:previousCampaign.id}})).code,'RESTAURANT_TOP15_PRICE_CHANGED');
  await req(campaignPath,{method:'PUT',token:'super',json:{amountMinor:500,campaign:null,expectedCampaign:renewal,confirmReplacement:true}});
  const tariffEdit=(json,status=200)=>req('/admin/restaurants/top15-tariffs',{method:'PUT',token:'super',json,status});
  const zero={cityId:'*',amountMinor:0,expected:[{cityId:catalog,amountMinor:500}]};
  await tariffEdit({...zero,amountMinor:-1},400);
  await tariffEdit(zero);
  const restore={amountMinor:0,campaign:renewal,expectedCampaign:null,expectedPrice:0};
  await req(campaignPath,{method:'PUT',token:'super',json:restore,status:409});
  await req(campaignPath,{method:'PUT',token:'super',json:{...restore,replacementPrice:500}});
  const warning=await tariffEdit(zero,409);
  assert.equal(warning.code,'RESTAURANT_TOP15_CONFIRM_PAUSE');
  assert.deepEqual(warning.conflicts,[{cityId:catalog,amountMinor:500,...renewal}]);
  await tariffEdit({...zero,confirmPause:[{...warning.conflicts[0],limit:44}]},409);
  assert.equal((await req('/admin/restaurants/top15',{token:'super'})).find(row=>row.cityId===catalog).campaign.id,renewal.id);
  await tariffEdit({...zero,confirmPause:warning.conflicts});
  assert.equal((await req('/restaurants/me/top15',{token:two.sessionToken})).amountMinor,0);
  await tariffEdit({cityId:catalog,amountMinor:500,expected:[{cityId:catalog,amountMinor:0}]});
  const quote=await req('/restaurants/me/top15',{token:two.sessionToken});assert.equal(quote.paidCheckoutAvailable,true);
  const missing={requestKey:randomUUID(),expectedAmountMinor:500,acceptedTermsVersion:quote.termsVersion};
  assert.equal(quote.bankAccount,null);
  await req('/restaurants/me/top15',{method:'POST',token:two.sessionToken,json:missing,status:422});
  await req('/restaurants/me/top15',{method:'POST',token:two.sessionToken,json:{...missing,bankAccount:'GE00ZZ0000000000000001'},status:422});
  assert.equal(bankOrders.size,0);
  const input={...missing,bankAccount:'GE71ZZ0000000000000001'};
  const paid=await req('/restaurants/me/top15',{method:'POST',token:two.sessionToken,json:input,status:201});
  assert.equal(paid.state,'PENDING');assert.equal(new URL(paid.redirectUrl).origin,'https://payment-sandbox.bog.ge');
  const again=await req('/restaurants/me/top15',{method:'POST',token:two.sessionToken,json:input,status:201});
  assert.equal(again.id,paid.id);assert.equal(bankOrders.size,1);
  const bankQuote=await req('/restaurants/me/top15',{token:two.sessionToken});
  assert.equal(bankQuote.currentOrder.id,paid.id);assert.equal(bankQuote.bankAccount,input.bankAccount);assert.equal(paid.bankAccount,undefined);
  const editBank='/restaurants/me/top15/bank-account',changed='GE44ZZ0000000000000002';
  await req(editBank,{method:'PUT',token:'admin',json:{bankAccount:changed},status:403});
  await req(editBank,{method:'PUT',json:{bankAccount:changed},status:401});
  await req(editBank,{method:'PUT',token:two.sessionToken,json:{bankAccount:'bad'},status:422});
  assert.equal((await req(editBank,{method:'PUT',token:two.sessionToken,json:{bankAccount:changed}})).bankAccount,changed);
  assert.equal((await req('/restaurants/me/top15',{token:two.sessionToken})).bankAccount,changed);
  assert.ok(!JSON.stringify(await req('/admin/restaurants',{token:'admin'})).includes(changed));
  const reconcile='/restaurants/me/top15/'+paid.id+'/reconcile';
  await req(reconcile,{method:'POST',token:one.sessionToken,json:{},status:404});assert.equal(receiptReads,0);
  await req('/payments/bog/callback/sandbox',{method:'POST',json:{external_order_id:paid.id},status:401});assert.equal(receiptReads,0);
  receiptMismatch=true;await req(reconcile,{method:'POST',token:two.sessionToken,json:{},status:503});
  assert.equal((await req('/restaurants/me/top15/'+paid.id,{token:two.sessionToken})).state,'PENDING');
  receiptMismatch=false;
  const activated=await req(reconcile,{method:'POST',token:two.sessionToken,json:{}});
  assert.equal(activated.state,'ACTIVE');assert.equal(Date.parse(activated.endsAt)-Date.parse(activated.startsAt),720*3600000);
  assert.equal((await req(reconcile,{method:'POST',token:two.sessionToken,json:{}})).endsAt,activated.endsAt);
  db.providerConfig.payment[0].isActive=false;
  receiptState='refunded_partially';receiptRefund='1.00';
  assert.equal((await req(reconcile,{method:'POST',token:two.sessionToken,json:{}})).state,'ACTIVE');
  receiptState='refunded';receiptRefund='5.00';
  assert.equal((await req(reconcile,{method:'POST',token:two.sessionToken,json:{}})).state,'REFUNDED');
  process.env.RESTAURANTS_ENABLED='false';
  const {restaurantBogCallback}=await import('../server/restaurants/bog.ts');
  assert.equal(await restaurantBogCallback(paid.id,bankOrders.get(paid.id).id,'sandbox'),true,'existing payments survive feature-off');
  process.env.RESTAURANTS_ENABLED='true';
  // Check all additive tables inherit the existing production writer fence.
  const fences=await pg.query("SELECT count(*)::int AS n FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace ns ON ns.oid=c.relnamespace WHERE t.tgname='deployment_writer_fence' AND ((ns.nspname='public' AND c.relname IN ('restaurants','restaurant_dishes')) OR ns.nspname IN ('masterboy_photos','masterboy_restaurant_top15'))");
  assert.equal(fences.rows[0].n,8);
  console.log('PASS: full current schema, existing auth/persistence, restaurant ACL/menu/private photos, 15-slot free/paid checkout, idempotency, owner-only status, signature/mismatch rejection, fixed term, partial/full refunds, disabled-provider/feature-off reconciliation and eight deployment fences; synthetic bank only');
  const smsPath='/auth/registration-sms', adminSms='/admin/registration-sms';
  const restaurantSms='/admin/restaurants/registration-sms',restaurantSmsStatus=smsPath+'?purpose=restaurant';
  assert.deepEqual(await req(restaurantSmsStatus),{enabled:false});
  await req(restaurantSms,{token:'admin',status:403});
  await req(restaurantSms,{token:one.sessionToken,status:403});
  await req(restaurantSms,{method:'PUT',token:'admin',json:{enabled:true},status:403});
  assert.deepEqual(await req(smsPath),{enabled:false});
  await req(adminSms,{token:'admin',status:403});
  await req(adminSms,{method:'PUT',token:one.sessionToken,json:{enabled:true},status:403});
  await req(adminSms,{status:401});
  await req(adminSms,{method:'PUT',token:'super',json:{enabled:true},status:422});
  process.env.REGISTRATION_SMS_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
  assert.deepEqual(await req(adminSms,{method:'PUT',token:'super',json:{enabled:false,apiKey:otpFixtureKey}}),
    {enabled:false,keyConfigured:true});
  assert.equal(smsRequests,1);
  const secret=(await pg.query("SELECT secret_value->'registrationSms' AS sms FROM server_secrets WHERE secret_name='provider_config'")).rows[0].sms;
  assert.match(secret.ciphertext,/^v1\./);assert.ok(!JSON.stringify(secret).includes(otpFixtureKey));
  assert.deepEqual(await req(adminSms,{token:'super'}),{enabled:false,keyConfigured:true});
  await req(adminSms,{method:'PUT',token:'super',json:{enabled:true}});
  assert.deepEqual(await req(smsPath),{enabled:true});
  assert.deepEqual(await req(restaurantSmsStatus),{enabled:false});
  assert.deepEqual(await req(restaurantSms,{method:'PUT',token:'super',json:{enabled:true}}),{enabled:true,keyConfigured:true});
  assert.deepEqual(await req(restaurantSmsStatus),{enabled:true});
  assert.deepEqual(await req(smsPath),{enabled:true});
  const completeSms=async(phone,purpose)=>{
    const {challengeId}=await req(smsPath+'/send',{method:'POST',json:{phone,purpose}});
    await req(smsPath+'/verify',{method:'POST',json:{challengeId,code:'111111'},status:422});
    return (await req(smsPath+'/verify',{method:'POST',json:{challengeId,code:'123456'}})).proof;
  };
  const newRestaurant={...venue,accountPhone:'555010324',password:'restaurant-fixture-strong'};
  assert.equal((await req('/auth/restaurant/register',{method:'POST',json:newRestaurant,status:428})).code,'REGISTRATION_SMS_REQUIRED');
  const venueProof=await completeSms(newRestaurant.accountPhone,'restaurant');
  const approvedRestaurant=await req('/auth/restaurant/register',{method:'POST',json:{...newRestaurant,registrationSmsProof:venueProof},status:201});
  assert.equal(approvedRestaurant.user.phone,'+995555010324');
  assert.ok(!JSON.stringify(approvedRestaurant).includes(venueProof));
  // This fixture uses masterboy_app with real column grants, not the SQL owner.
  const tariffPath='/admin/listing/registration-tariffs';
  const scoped={cityId:catalog,professionId:trade};
  await req(tariffPath,{method:'PUT',token:'admin',json:{...scoped,amountMinor:750},status:403});
  await req(tariffPath,{method:'PUT',token:'super',json:{...scoped,amountMinor:750}});
  assert.equal((await req('/craftsmen/registration-price?'+new URLSearchParams(scoped))).amountMinor,750);
  await req(tariffPath,{method:'PUT',token:'super',json:{...scoped,amountMinor:null}});
  assert.equal((await req('/craftsmen/registration-price?'+new URLSearchParams(scoped))).amountMinor,0);
  console.log('PASS: production SQL role can read and save only the permitted registration tariff columns');
  const newCraft={name:'Fixture',cityId:catalog,professionId:trade,phone:'+995555010327',password:'very-long-craft-password'};
  assert.equal((await req('/auth/register',{method:'POST',json:newCraft,status:428})).code,'REGISTRATION_SMS_REQUIRED');
  const craftProof=await completeSms(newCraft.phone,'craftsman');
  const registeredCraft=await req('/auth/craftsman/register',{method:'POST',json:{...newCraft,registrationSmsProof:craftProof},status:201});
  assert.ok(registeredCraft.sessionToken);
  assert.equal((await req('/auth/me',{token:registeredCraft.sessionToken})).phone,newCraft.phone);
  await req('/craftsmen/register',{method:'POST',token:'existing-craft',json:newCraft,status:428});
  const before=sentNumbers.length;
  assert.equal((await req(smsPath+'/send',{method:'POST',json:{phone:newCraft.phone,purpose:'restaurant'},status:429})).retryAfterSeconds,600);
  assert.equal(sentNumbers.length,before);
  smsBalance=5;
  assert.equal((await req(smsPath+'/send',{method:'POST',json:{phone:'555010779',purpose:'craftsman'},status:503})).code,'REGISTRATION_SMS_LOW_BALANCE');
  assert.equal(sentNumbers.length,before);
  smsBalance=25;

  const recovery='/auth/password/recovery', recoverySettings=adminSms+'/recovery';
  // Craftsman and restaurant registration do not enable account recovery.
  assert.deepEqual(await req(recovery),{enabled:false});
  await req(recoverySettings,{method:'PUT',token:'super',json:{enabled:true}});
  assert.deepEqual(await req(recovery),{enabled:true});
  const blockedRecovery=await req(recovery+'/send',{method:'POST',json:{phone:'+995555399999'}});
  const unknown=await req(recovery+'/send',{method:'POST',json:{phone:'+995555398111'}});
  assert.deepEqual(Object.keys(blockedRecovery),Object.keys(unknown));
  assert.equal((await req(recovery+'/verify',{method:'POST',json:{...blockedRecovery,code:'123456'},status:422})).code,'REGISTRATION_SMS_INVALID_CODE');
  assert.equal((await req(recovery+'/finish',{method:'POST',json:{phone:'+995555399999',proof:blockedRecovery.challengeId,password:'new-super-fixture'},status:428})).code,'REGISTRATION_SMS_REQUIRED');
  assert.equal(sentNumbers.includes('995555399999'),false);
  assert.equal(sentNumbers.includes('995555398111'),false);
  const pass='new-admin-fixture-long';
  const adminPhone='+995555399998';
  const adminChallenge=await req(recovery+'/send',{method:'POST',json:{phone:adminPhone}});
  for(let i=0;i<30&&!sentNumbers.includes('995555399998');i++)await new Promise(r=>setTimeout(r,30));
  assert.equal(sentNumbers.includes('995555399998'),true);
  await req(smsPath+'/verify',{method:'POST',json:{...adminChallenge,code:'123456'},status:422});
  const reset=await req(recovery+'/verify',{method:'POST',json:{...adminChallenge,code:'123456'}});
  await req('/auth/restaurant/register',{method:'POST',json:{...newRestaurant,accountPhone:'555399998',registrationSmsProof:reset.proof},status:428});
  assert.deepEqual(await req(recovery+'/finish',{method:'POST',json:{phone:adminPhone,password:pass,proof:reset.proof}}),{success:true});
  await req(recovery+'/finish',{method:'POST',json:{phone:adminPhone,password:'second-admin-fixture',proof:reset.proof},status:428});
  await req('/auth/me',{token:'admin',status:401});
  const adminLogin=await req('/auth/login',{method:'POST',json:{phone:adminPhone,password:pass}});
  assert.deepEqual(adminLogin.user.roles,['ADMIN']);
  const savedAdmin=(await pg.query("SELECT password_hash FROM users WHERE id='admin'")).rows[0].password_hash;
  assert.ok(savedAdmin.startsWith('scrypt$'));
  assert.notEqual(savedAdmin,pass);
  assert.equal((await pg.query("SELECT password_hash FROM users WHERE id='super'")).rows[0].password_hash,'fixture');

  db.configLock.locked=true;db.configLock.lockedUntil=new Date(Date.now()+60_000).toISOString();
  await req(adminSms,{method:'PUT',token:'super',json:{enabled:false}});
  assert.deepEqual(await req(restaurantSmsStatus),{enabled:true});
  assert.deepEqual(await req(smsPath),{enabled:false});
  await req(restaurantSms,{method:'PUT',token:'super',json:{enabled:false}});
  assert.deepEqual(await req(restaurantSmsStatus),{enabled:false});
  await req(adminSms,{method:'PUT',token:'super',json:{enabled:true},status:423});
  db.configLock.locked=false;db.configLock.lockedUntil=null;
  assert.deepEqual(await req(smsPath),{enabled:false});
  const trial=await req('/auth/restaurant/register',{method:'POST',json:{...newRestaurant,accountPhone:'555010329'},status:201});
  await req('/admin/restaurants/'+trial.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
  await pg.exec('RESET ROLE');
  await pg.query("UPDATE restaurants SET registration_started_at=now()-interval '8 days' WHERE id=$1",[trial.restaurant.id]);
  await pg.exec('SET ROLE masterboy_app');
  const {expireRestaurantRegistrations}=await import('../server/restaurants/registration-grace.ts');
  await expireRestaurantRegistrations();
  assert.equal(db.users.has(trial.user.id),false,'expired account removed from live memory');
  assert.equal(db.sessions.has(trial.sessionToken),false,'sessions revoked');
  await req('/auth/me',{token:trial.sessionToken,status:401});
  assert.equal((await pg.query("SELECT count(*)::int n FROM users WHERE phone='+995555010329'")).rows[0].n,0);
  // Paid history must keep an anonymized anchor in both SQL and snapshot memory.
  await req('/admin/restaurants/'+approvedRestaurant.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
  await pg.exec('RESET ROLE');
  await pg.query("UPDATE restaurants SET registration_started_at=now()-interval '50 days' WHERE id=$1",[approvedRestaurant.restaurant.id]);
  const paidHistoryId=randomUUID();
  await pg.query("INSERT INTO masterboy_restaurant_top15.orders(id,client_request_id,restaurant_id,city_id,slot,amount_minor,environment,terms_version,state,starts_at,ends_at,bank_id,gross_minor) VALUES($1,$2,$3,$4,1,3000,'live','fixture','EXPIRED',now()-interval '40 days',now()-interval '10 days',$5,3000)",[paidHistoryId,randomUUID(),approvedRestaurant.restaurant.id,catalog,'bank-'+paidHistoryId]);
  await pg.exec('SET ROLE masterboy_app');
  await expireRestaurantRegistrations();
  const tombstone=db.users.get(approvedRestaurant.user.id);
  assert.equal(tombstone.status,'DELETED');assert.deepEqual(tombstone.roles,[]);assert.equal(tombstone.password,'');
  assert.ok(!tombstone.phone.startsWith('+995'));
  await req('/auth/me',{token:approvedRestaurant.sessionToken,status:401});
  assert.equal((await pg.query('SELECT gross_minor FROM masterboy_restaurant_top15.orders WHERE id=$1',[paidHistoryId])).rows[0].gross_minor,3000);
  console.log('PASS: expired restaurant account removed from live auth; paid-history anchor anonymized in memory and SQL, ledger preserved');
  assert.equal(smsRequests,13);
  // Disabling both registration switches does not disable recovery.
  assert.deepEqual(await req(recovery),{enabled:true});
  await req(recoverySettings,{method:'PUT',token:'super',json:{enabled:false}});
  assert.deepEqual(await req(recovery),{enabled:false});
  await req(recovery+'/send',{method:'POST',json:{phone:'+995555399998'},status:409});
  console.log('PASS: durable combined budget, GoSMS low balance, protected recovery, role preservation, session revocation and new password');
  console.log('PASS: GoSMS mocked HTTP, encrypted persistence, Super Admin authorization, disabled compatibility, real registration gates and emergency off');
  // Start and settle a restaurant registration through the actual scoped route and the mocked bank adapter.
  const registrationPrice='/auth/restaurant/registration-price?cityId=';
  const registrationAdmin='/admin/restaurants/registration-tariffs';
  const paymentStatus='/auth/restaurant/registration-payment/';
  const paymentIp='192.0.2.18';
  const cityTwo='city2';
  await pg.exec('RESET ROLE');
  await pg.query("INSERT INTO public.cities(id,name_ka,name_ru,name_en,lat,lng) VALUES($1,'ბათუმი','Батуми','Batumi',42,41)",[cityTwo]);
  await pg.exec('SET ROLE masterboy_app');
  db.cities.push({id:cityTwo,name:{ka:'ბათუმი',ru:'Батуми',en:'Batumi'},isActive:true,lat:42,lng:41});
  const activeCityRate=(city)=>req(registrationPrice+city);
  assert.equal((await activeCityRate(catalog)).amountMinor,0);
  await req(registrationAdmin,{token:adminLogin.sessionToken,status:403});
  await req(registrationAdmin,{method:'PUT',token:adminLogin.sessionToken,json:{scope:catalog,amountMinor:250,replaceAll:false},status:403});
  const setPrice=async(scope,amountMinor,replaceAll=false)=>req(registrationAdmin,{method:'PUT',token:'super',json:{scope,amountMinor,replaceAll,
    expected:replaceAll?(await req(registrationAdmin,{token:'super'})).filter(row=>row.cityId!=='*'):undefined}});
  await setPrice('*',999);
  await setPrice(catalog,777);
  assert.equal((await req(registrationAdmin,{method:'PUT',token:'super',json:{scope:'*',amountMinor:555,replaceAll:true,expected:[]},status:409})).code,'RESTAURANT_TARIFFS_CHANGED');
  assert.equal((await activeCityRate(cityTwo)).amountMinor,999);
  assert.equal((await activeCityRate(catalog)).amountMinor,777);
  fixtureBank=true;db.providerConfig.payment[0].isActive=true;
  const price=await activeCityRate(catalog);
  assert.equal(price.paymentAvailable,true);
  const startRegistration=(json,status=201)=>req('/auth/restaurant/register',{method:'POST',json,status,ip:paymentIp});
  const draft={...venue,businessKind:'BAKERY',accountPhone:'555010971',password:'paid-restaurant-fixture-strong',expectedAmountMinor:777,acceptedTermsVersion:price.termsVersion};
  assert.equal((await startRegistration({...draft,expectedAmountMinor:0},409)).code,'RESTAURANT_REGISTRATION_PRICE_CHANGED');
  assert.equal((await startRegistration({...draft,acceptedTermsVersion:undefined},409)).code,'RESTAURANT_REGISTRATION_PAYMENT_UNAVAILABLE_OR_TERMS_REQUIRED');
  const started=await startRegistration(draft),registration=started.payment;
  assert.equal(started.user,undefined);assert.equal(registration.amountMinor,777);assert.equal(registration.state,'PENDING');
  assert.equal((await startRegistration(draft)).payment.id,registration.id);
  const {prepareRestaurantRegistration}=await import('../server/restaurants/registration-commerce.ts');
  const {parseRestaurantInput}=await import('../server/restaurants/owner.ts');
  await assert.rejects(prepareRestaurantRegistration(pool,{venue:parseRestaurantInput({...draft,businessKind:'RESTAURANT'}),phone:'+995'+draft.accountPhone,password:draft.password,passwordHash:'unused-fixture',requireSms:async()=>{throw Error('Must not consume SMS for pending mismatch')}}),{code:'RESTAURANT_REGISTRATION_PENDING'});
  assert.equal((await pg.query("SELECT count(*)::int n FROM users WHERE phone='+995555010971'")).rows[0].n,0);
  assert.deepEqual(await req(paymentStatus+registration.id),{id:registration.id,state:'PENDING'});
  await setPrice('*',450,true);
  assert.equal((await activeCityRate(catalog)).amountMinor,450);
  assert.equal((await activeCityRate(cityTwo)).amountMinor,450);
  receiptState='completed';receiptRefund='0.00';receiptMismatch=false;
  await restaurantBogCallback(registration.id,bankOrders.get(registration.id).id,'sandbox');
  assert.deepEqual(await req(paymentStatus+registration.id),{id:registration.id,state:'ACTIVE'});
  await restaurantBogCallback(registration.id,bankOrders.get(registration.id).id,'sandbox');
  const activatedOwner=await req('/auth/login',{method:'POST',json:{phone:draft.accountPhone,password:draft.password}});
  assert.deepEqual(activatedOwner.user.roles,['RESTAURANT_OWNER']);
  assert.equal((await req('/restaurants/me',{token:activatedOwner.sessionToken})).businessKind,'BAKERY');
  const ledger=(await pg.query('SELECT amount_minor,settled_minor,venue,password_hash,account_phone FROM masterboy_restaurant_top15.registration_orders WHERE id=$1',[registration.id])).rows[0];
  assert.deepEqual(ledger,{amount_minor:777,settled_minor:777,venue:null,password_hash:null,account_phone:null});
  const obsolete={...draft,accountPhone:'555010972',expectedAmountMinor:450};
  const obsoleteOrder=(await startRegistration(obsolete)).payment;
  receiptState='rejected';
  await restaurantBogCallback(obsoleteOrder.id,bankOrders.get(obsoleteOrder.id).id,'sandbox');
  assert.deepEqual(await req(paymentStatus+obsoleteOrder.id),{id:obsoleteOrder.id,state:'FAILED'});
  receiptState='completed';
  await restaurantBogCallback(obsoleteOrder.id,bankOrders.get(obsoleteOrder.id).id,'sandbox');
  assert.deepEqual(await req(paymentStatus+obsoleteOrder.id),{id:obsoleteOrder.id,state:'REVIEW'});
  assert.equal((await pg.query("SELECT count(*)::int n FROM users WHERE phone='+995555010972'")).rows[0].n,0);
  await setPrice('*',0,true);
  db.providerConfig.payment[0].isActive=false;
  console.log('PASS: city-specific restaurant registration pricing, scoped bulk override, stable verified payment, duplicate and late settlement protection');
  if(process.env.RESTAURANT_PREVIEW==='true'){
    await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
    // A loopback-only browser test session, never imported by production.
    app.post('/__restaurant-test-session',(req,res)=>{
      const role=req.body?.role;
      if(!['admin','super'].includes(role))return res.sendStatus(400);
      const token='mb_sess_'+randomUUID().replaceAll('-','')+randomUUID().replaceAll('-','').slice(0,16);
      db.sessions.set(token,{userId:role,createdAt:Date.now()});
      res.cookie('mb_dev_session',token,{httpOnly:true,sameSite:'lax',path:'/'});
      res.json({ok:true});
    });
    app.post('/__restaurant-flag',(req,res)=>{process.env.RESTAURANTS_ENABLED=req.body.enabled===true?'true':'false';res.json({enabled:process.env.RESTAURANTS_ENABLED==='true'});});
    app.use(express.static(path.resolve('dist')));
    app.get('/',(_req,res)=>res.sendFile(path.resolve('dist/index.html')));
    console.log('RESTAURANT_PREVIEW='+origin.replace('/api/v1',''));
    await new Promise(resolve=>{process.once('SIGTERM',resolve);process.once('SIGINT',resolve);process.stdin.once('data',resolve);});
  }
}finally{
  globalThis.fetch=originalFetch;
  server?.close();storage.pool=null;await pg.close();
}
