// Real HTTP handlers + real hosted-checkout adapter + isolated PostgreSQL.
// Network is stubbed: no live bank, card or customer data is touched.
import assert from 'node:assert/strict';
import express from 'express';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
Object.assign(process.env,{NODE_ENV:'test',BOG_PAYMENT_ENV:'sandbox',BOG_SANDBOX_CLIENT_ID:'fixture-client',BOG_SANDBOX_CLIENT_SECRET:'fixture-secret',APP_ORIGIN:'https://example.test'});
const [{apiRouter},{db,hashPassword},{storage},{televisionBogCallback},{TV_PAYMENT_TERMS}]=await Promise.all(['routes','db','storage','television-bog','television-commerce'].map(s=>import('../server/'+s+'.ts')));
const pg=await PGlite.create();
let tail=Promise.resolve();async function acquire(){const before=tail;let release;tail=new Promise(r=>release=r);await before;return release;}
storage.pool={query:async(q,p)=>{const release=await acquire();try{return await pg.query(q,p);}finally{release();}},connect:async()=>({query:pg.query.bind(pg),release:await acquire()})};
let paused=false;storage.operationSwitches.read=async()=>({registration:{paused:false,revision:null},purchase:{paused,revision:null}});
Object.assign(db.merchantDisclosure,{legalName:'Test company',identificationCode:'000000000',address:'Test address',phone:'+995555000000',email:'fixture@example.test'});
const bog=db.providerConfig.payment.find(p=>p.id==='prov-bog');bog.isActive=true;
const app=express();app.use('/api/v1/payments/bog/callback',express.raw({type:'application/json'}));app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
const nativeFetch=globalThis.fetch,bank=new Map();
let createCalls=0;
globalThis.fetch=async(url,options={})=>{
 if(String(url).startsWith(origin))return nativeFetch(url,options);
 const u=new URL(url);
 if(u.hostname==='oauth2-sandbox.bog.ge'&&u.pathname.endsWith('/token'))return Response.json({access_token:'fixture-token'});
 if(u.hostname==='api-sandbox.bog.ge'&&u.pathname.endsWith('/ecommerce/orders')){
  createCalls++;const body=JSON.parse(options.body),id=body.external_order_id,bankId='fake-'+id;
  assert.equal(options.headers['Idempotency-Key'],id);assert.equal(body.purchase_units.currency,'GEL');assert.equal(body.capture,'automatic');
  assert.equal(body.callback_url,'https://example.test/api/v1/payments/bog/callback/sandbox');assert.equal(body.redirect_urls.success,'https://example.test/?tv_order='+id);
  if(!bank.has(bankId))bank.set(bankId,{id,amount:body.purchase_units.total_amount,status:'created',settled:0,refund:0});
  return Response.json({id:bankId,_links:{redirect:{href:'https://payment-sandbox.bog.ge/?id='+id}}});
 }
 if(u.hostname==='api-sandbox.bog.ge'&&u.pathname.includes('/receipt/')){
  const bankId=u.pathname.split('/').at(-1),b=bank.get(bankId);assert.ok(b,'unexpected bank id');
  return Response.json({order_id:bankId,external_order_id:b.suppliedId??b.id,order_status:{key:b.status},purchase_units:{currency_code:'GEL',request_amount:String(b.amount),transfer_amount:String(b.settled),refund_amount:String(b.refund)}});
 }
 throw Error('Real network is forbidden in the test');
};
const call=async(path,method='GET',role='',body)=>{const r=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+role+'-session'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const text=await r.text();let data;try{data=JSON.parse(text)}catch{data=text;}return {status:r.status,data};};
const buy=(role='a',key=randomUUID(),amount=5000,days=30,terms=TV_PAYMENT_TERMS)=>call('/partner/pay','POST',role,{requestKey:key,expectedAmountMinor:amount,expectedDurationDays:days,termsVersion:terms});
const status=(id,role='a')=>call('/partner/pay/'+id+'/status','POST',role,{});
const sandboxOrder=id=>bank.get('fake-'+id);
try{
 await pg.exec(`CREATE TABLE public.server_secrets(secret_name text PRIMARY KEY,secret_value jsonb NOT NULL,updated_at timestamptz);
 INSERT INTO public.server_secrets VALUES('provider_config','{}',now());
 CREATE ROLE masterboy_app;CREATE ROLE anon;CREATE ROLE authenticated;CREATE SCHEMA masterboy_deploy;
 CREATE FUNCTION masterboy_deploy.require_current_writer() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;`);
 await pg.exec(await readFile(new URL('../migrations/20261224000200_television_partner_content.sql',import.meta.url),'utf8'));
 for(const [i,[id,role]] of [['super','SUPER_ADMIN'],['a','AD_PARTNER'],['b','AD_PARTNER'],['c','AD_PARTNER'],['d','AD_PARTNER'],['craft','CRAFTSMAN']].entries()){
  const phone='+99555510010'+i;
  db.users.set(id,{id,phone,status:'ACTIVE',roles:[role],password:hashPassword('Fixture123456!'),createdAt:new Date().toISOString()});
  db.sessions.set(id+'-session',{userId:id,createdAt:Date.now()});
  if(role==='AD_PARTNER')db.advertisements.set('ad-'+id,{id:'ad-'+id,company_name:'Company '+id,phone_number:phone,is_active:false,payment_status:'pending',terms_accepted:true,price_gel:50,days_duration:30,expires_at:new Date(Date.now()-10000).toISOString(),target_url:'',image_url:''});
 }
 const before=JSON.stringify(db.advertisements.get('ad-a'));
 const admin=(await call('/admin/external-banner','GET','super')).data;
 const grant=(await call('/admin/external-banner/source','PUT','super',{mode:'PARTNER',partnerId:'ad-a',manualDays:7,expectedRevision:admin.revision})).data;
 assert.equal((await call('/partner/external-banner','PUT','a',{text:'Ad creative',photo:'',expectedRevision:null,sourceRevision:grant.revision})).status,200);
 const past=new Date(Date.now()-86400000).toISOString();
 await pg.query("UPDATE public.server_secrets SET secret_value=jsonb_set(jsonb_set(secret_value,'{externalBannerText,manualUntil}',to_jsonb($1::text)), '{externalBannerText,grants,ad-a,until}',to_jsonb($1::text)) WHERE secret_name='provider_config'",[past]);
 assert.deepEqual((await call('/public/external-banner')).data,{text:''});assert.equal((await call('/auth/me','GET','a')).status,200);
 assert.equal((await call('/partner/ad','GET','a')).data.paymentAvailable,true);
 paused=true;assert.equal((await buy()).data.code,'GLOBAL_PURCHASE_PAUSED');paused=false;
 assert.equal((await buy('craft')).status,403);
 assert.equal((await buy('a',randomUUID(),1)).data.code,'TV_PRICE_CHANGED');
 assert.equal((await buy('a',randomUUID(),5000,1)).data.code,'TV_PRICE_CHANGED');
 assert.equal((await buy('a',randomUUID(),5000,30,'fake')).data.code,'TV_PAYMENT_TERMS_REQUIRED');
 assert.equal(createCalls,0);
 const key=randomUUID(),simultaneous=await Promise.all([buy('a',key),buy('a',key),buy('a')]);
 assert.ok(simultaneous.every(r=>r.status===200&&r.data.state==='PENDING'),JSON.stringify(simultaneous));
 const id=simultaneous[0].data.id;
 assert.ok(simultaneous.every(r=>r.data.id===id));assert.equal(createCalls,1);
 assert.equal((await call('/partner/ad','GET','a')).data.ad.payment_status,'pending');
 assert.equal((await status(id,'b')).status,404);
 assert.equal((await status(id)).data.state,'PENDING');
 assert.equal((await call('/payments/bog/callback/sandbox','POST','',{event:'order_payment',body:{external_order_id:id,order_id:'fake-'+id}})).status,401);
 const b=sandboxOrder(id);b.status='completed';b.settled=50;b.suppliedId=randomUUID();
 assert.notEqual((await status(id)).status,200);b.suppliedId=undefined;
 assert.equal((await call('/public/external-banner')).data.text,'');
 paused=true;const paid=await status(id);paused=false;assert.equal(paid.data.state,'ACTIVE');
 assert.ok(Date.parse(paid.data.expiresAt)>Date.now()+29*86400000);
 assert.equal((await call('/partner/ad','GET','a')).data.ad.payment_status,'paid');
 assert.equal((await call('/public/external-banner')).data.text,'Ad creative');
 assert.equal((await call('/partner/external-banner','GET','a')).data.canEdit,true);
 assert.equal((await call('/partner/external-banner','PUT','a',{text:'Paid creative',photo:'',expectedRevision:(await call('/partner/external-banner','GET','a')).data.revision,sourceRevision:grant.revision})).status,200);
 assert.equal((await status(id)).data.expiresAt,paid.data.expiresAt);
 assert.ok(await televisionBogCallback(id,'fake-'+id,'sandbox'));
 assert.equal((await status(id)).data.expiresAt,paid.data.expiresAt);
 assert.equal(JSON.stringify(db.advertisements.get('ad-a')),before);assert.equal(db.paymentIntents.size,0);
 // An independent renewal extends the prior paid duration exactly once.
 const renewal=await buy();const rb=sandboxOrder(renewal.data.id);rb.status='completed';rb.settled=50;
 const renewed=await status(renewal.data.id);assert.equal(Date.parse(renewed.data.expiresAt)-Date.parse(paid.data.expiresAt),30*86400000);
 b.status='refunded';b.refund=50;b.settled=0;assert.equal((await status(id)).data.state,'REFUNDED');
 assert.equal((await status(renewal.data.id)).data.state,'ACTIVE'); // later purchase not destroyed
 assert.equal((await call('/public/external-banner')).data.text,''); // future renewal has not started
 const bad=await buy('b');const bb=sandboxOrder(bad.data.id);bb.status='completed';bb.settled=49;
 assert.equal((await status(bad.data.id,'b')).data.state,'REVIEW');assert.equal((await buy('b')).data.code,'TV_ORDER_PENDING');
 const failed=await buy('c');const cb=sandboxOrder(failed.data.id);cb.status='rejected';
 assert.equal((await status(failed.data.id,'c')).data.state,'FAILED');assert.ok((await buy('c')).data.id!==failed.data.id);
 // An order started within grace but only confirmed after the access deadline
 // stays paid in the ledger; only Super Admin can restore cabinet access.
 const current=(await call('/admin/external-banner','GET','super')).data;
 const grantC=(await call('/admin/external-banner/source','PUT','super',{mode:'PARTNER',partnerId:'ad-c',manualDays:2,expectedRevision:current.revision})).data;
 const pendingC=(await pg.query("SELECT id FROM masterboy_tv.orders WHERE ad_id='ad-c' AND state='PENDING'")).rows[0].id;
 const overdue=new Date(Date.now()-5*86400000).toISOString();
 await pg.query("UPDATE public.server_secrets SET secret_value=jsonb_set(jsonb_set(secret_value,'{externalBannerText,manualUntil}',to_jsonb($1::text)), '{externalBannerText,grants,ad-c,until}',to_jsonb($1::text)) WHERE secret_name='provider_config'",[overdue]);
 assert.equal((await call('/auth/me','GET','c')).status,403);
 const last=sandboxOrder(pendingC);last.status='completed';last.settled=50;assert.equal(await televisionBogCallback(pendingC,'fake-'+pendingC,'sandbox'),true);
 assert.equal((await pg.query('SELECT state FROM masterboy_tv.orders WHERE id=$1',[pendingC])).rows[0].state,'ACTIVE');
 assert.equal((await call('/auth/me','GET','c')).status,403);
 const restore=await call('/admin/external-banner/restore-access','PUT','super',{partnerId:'ad-c',expectedRevision:grantC.revision});assert.equal(restore.status,200);
 assert.equal((await call('/auth/me','GET','c')).status,200);
 assert.equal((await call('/partner/ad','GET','c')).data.ad.payment_status,'paid');
 // Early payment starts after the free period, not at payment time.
 const currentD=(await call('/admin/external-banner','GET','super')).data;
 const grantD=await call('/admin/external-banner/source','PUT','super',{mode:'PARTNER',partnerId:'ad-d',manualDays:3,expectedRevision:currentD.revision});assert.equal(grantD.status,200);
 const early=await buy('d');const eb=sandboxOrder(early.data.id);eb.status='completed';eb.settled=50;
 const earlyPaid=await status(early.data.id,'d');assert.equal(earlyPaid.data.state,'ACTIVE');
 const period=(await pg.query('SELECT starts_at,expires_at FROM masterboy_tv.orders WHERE id=$1',[early.data.id])).rows[0];
 assert.equal(new Date(period.starts_at).toISOString(),grantD.data.manualUntil);
 assert.equal(Date.parse(period.expires_at)-Date.parse(period.starts_at),30*86400000);
 assert.equal((await call('/partner/ad','GET','d')).data.ad.is_active,false);
 assert.equal((await call('/admin/external-banner/source','PUT','super',{mode:'PARTNER',partnerId:'ad-d',manualDays:1,expectedRevision:grantD.data.revision})).data.code,'TV_PAID_PACKAGE_EXISTS');
 const breakD=await call('/admin/external-banner/source','PUT','super',{mode:'ADMIN',expectedRevision:grantD.data.revision});assert.equal(breakD.status,200);
 const resumeD=await call('/admin/external-banner/source','PUT','super',{mode:'PARTNER',partnerId:'ad-d',expectedRevision:breakD.data.revision});assert.equal(resumeD.status,200);assert.equal(resumeD.data.manualUntil,grantD.data.manualUntil);
 // Restore a redirect lost after a verified bank ID was already saved.
 const repair=await buy('d');assert.equal(repair.data.state,'PENDING');
 const oldCount=createCalls;
 await pg.query('UPDATE masterboy_tv.orders SET redirect_url=NULL WHERE id=$1',[repair.data.id]);
 const recovered=await status(repair.data.id,'d');
 assert.equal(recovered.data.id,repair.data.id);assert.ok(recovered.data.redirectUrl);assert.equal(createCalls,oldCount+1);
 assert.equal((await pg.query('SELECT count(*)::int n FROM masterboy_tv.orders WHERE id=$1',[repair.data.id])).rows[0].n,1);
 // Never expose a stale sandbox checkout URL after moving to live settings.
 process.env.BOG_PAYMENT_ENV='live';
 const cross=(await call('/partner/ad','GET','d')).data.orders.find(o=>o.id===repair.data.id);
 assert.equal(cross.resumable,false);assert.equal(cross.redirectUrl,undefined);
 const crossStatus=await status(repair.data.id,'d');assert.equal(crossStatus.data.resumable,false);assert.equal(crossStatus.data.redirectUrl,undefined);
 process.env.BOG_PAYMENT_ENV='sandbox';
 // A completed receipt that already contains a refund is not full settlement.
 const inconsistent=sandboxOrder(repair.data.id);inconsistent.status='completed';inconsistent.settled=50;inconsistent.refund=1;
 assert.equal((await status(repair.data.id,'d')).data.state,'REVIEW');
 console.log('PASS: lost redirect recovery, environment isolation, and inconsistent refunded receipt review');
 await pg.exec('SET ROLE anon');await assert.rejects(pg.query('SELECT * FROM masterboy_tv.orders'),{code:'42501'});await pg.exec('RESET ROLE');
 console.log('PASS: actual hosted bank checkout with synthetic sandbox, global purchase gate, consent and quote, concurrent idempotency, unsigned callback/receipt mismatch rejection, full settlement, free-to-paid display, renewal, refund isolation, underpayment review, retry and RLS');
}finally{globalThis.fetch=nativeFetch;server.closeAllConnections();await new Promise(r=>server.close(r));await pg.close();}
