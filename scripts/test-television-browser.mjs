// Actual published React components, browser compression, and synthetic TV/API state.
// All requests stay on loopback; HTTP entitlement and persistence are separately tested.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
import {inspectWebP} from '../server/photos/webp.ts';
const state={text:'Existing admin text',photo:'',revision:'r1',mode:'ADMIN',partnerId:null,manualUntil:null,partners:[{id:'ad1',name:'Fixture sponsor',expiresAt:'2099-01-01T00:00:00Z',paidEligible:true,termsAccepted:true,locked:false}]};
let partner={text:'',photo:'',revision:null},counter=1,paymentEnabled=false,paymentOrder=null,paidPayload=null;
const payId='12345678-aaaa-4444-bbbb-123456789abc';
const ad={id:'ad1',company_name:'Fixture sponsor',phone_number:'+995555000001',expires_at:'2099-01-01T00:00:00Z',image_url:'',target_url:'https://example.org/',is_active:true,payment_status:'paid',terms_accepted:true,price_gel:50};
const getPublic=()=>state.mode==='ADMIN'?{text:state.text,...(state.photo?{photo:'/api/v1/public/external-banner/photo?v='+'a'.repeat(64)}:{})}:{text:partner.text,...(partner.photo?{photo:'/api/v1/public/external-banner/photo?v='+'b'.repeat(64)}:{}),sponsor:ad.company_name};
const admin=()=>({...state,...(state.mode==='PARTNER'?{activePreview:{text:partner.text,photo:partner.photo,sponsor:ad.company_name}}:{})});
const partnerView=()=>({...partner,sourceRevision:state.revision,manualUntil:state.manualUntil,freeUntil:state.partners[0].freeUntil,graceEndsAt:state.partners[0].graceEndsAt,restored:state.partners[0].restored,canEdit:state.mode==='PARTNER'&&state.partnerId==='ad1'&&!state.partners[0].locked});
const checkPhoto=photo=>{if(photo){assert.ok(photo.startsWith('data:image/webp;base64,'));const data=Buffer.from(photo.split(',')[1],'base64');assert.ok(data.length<=100000);inspectWebP(data);}};
const virtual='/__tv-fixture.tsx';
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {ExternalBannerAdminPanel} from '/src/components/ExternalBanner.tsx';
import {AdPartnerScreen} from '/src/screens/AdPartnerScreen.tsx';
import {default as App} from '/src/App.tsx';
const q=new URLSearchParams(location.search),r=q.get('role'),lang=q.get('lang')||'ka';
localStorage.clear();localStorage.setItem('mb_lang',lang);
const user={id:'fixture-ad1',phone:'+995555000001',roles:['AD_PARTNER'],status:'ACTIVE'};
const root=createRoot(document.getElementById('root'));
if(r==='admin')root.render(<div className="mb-application mb-site-frame"><div className="superadmin-dashboard p-3" data-sa-view="external-banner"><div className="rounded-xl p-3"><ExternalBannerAdminPanel lang={lang}/></div></div></div>);
else if(r==='partner')root.render(<div className="mb-application mb-site-frame"><AdPartnerScreen lang={lang} currentUser={user} onBack={()=>{}} onLogout={()=>{}}/></div>);
else root.render(<App/>);
`;
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'tv-fixture',
 resolveId:id=>id===virtual?virtual+'?fixture':undefined,load:id=>id===virtual+'?fixture'?entry:undefined,
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname;
  if(p==='/__tv-fixture'){res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(p,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="'+virtual+'"></script></body></html>'));return;}
  if(!p.startsWith('/api/v1/'))return next();
  const json=(data,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
  let body={};if(req.method==='PUT'||req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);body=JSON.parse(Buffer.concat(chunks).toString()||'{}');}
  if(p.endsWith('/admin/external-banner/source')&&req.method==='PUT'){
    if(body.expectedRevision!==state.revision)return json({code:'BANNER_CHANGED'},409);
    state.mode=body.mode;state.partnerId=body.partnerId??state.partnerId;state.manualUntil=body.manualDays?new Date(Date.now()+body.manualDays*86400000).toISOString():null;
    if(state.manualUntil)Object.assign(state.partners[0],{freeUntil:state.manualUntil,graceEndsAt:new Date(Date.parse(state.manualUntil)+4*86400000).toISOString(),restored:false});
    state.revision='r'+(++counter);return json(admin());
  }
  if(p.endsWith('/admin/external-banner/restore-access')){if(!state.partners[0].locked||body.expectedRevision!==state.revision)return json({code:'BANNER_CHANGED'},409);state.partners[0].locked=false;state.partners[0].restored=true;state.revision='r'+(++counter);return json(admin());}
  if(p.endsWith('/admin/external-banner')){
    if(req.method==='PUT'){if(state.mode!=='ADMIN'||body.expectedRevision!==state.revision)return json({code:'BANNER_CHANGED'},409);checkPhoto(body.photo);state.text=body.text;state.photo=body.photo;state.revision='r'+(++counter);}
    return json(admin());
  }
  if(p.endsWith('/partner/external-banner')){
    if(req.method==='PUT'){if(!partnerView().canEdit||body.sourceRevision!==state.revision||body.expectedRevision!==partner.revision)return json({code:'BANNER_CHANGED'},409);checkPhoto(body.photo);partner={text:body.text,photo:body.photo,revision:'p'+(++counter)};}
    return json(partnerView());
  }
  if(p.endsWith('/public/external-banner/photo')){const photo=state.mode==='ADMIN'?state.photo:partner.photo;res.setHeader('Content-Type','image/webp');return res.end(Buffer.from(photo.split(',')[1]??'','base64'));}
  if(p.endsWith('/public/external-banner'))return json(getPublic());
  if(p.endsWith('/partner/ad'))return json({ad,paymentAvailable:paymentEnabled,termsVersion:'fixture-terms',orders:paymentOrder?.state==='PENDING'?[paymentOrder]:[]});
  if(p.endsWith('/merchant-disclosure'))return json({configured:true,legalName:'Fixture Company',identificationCode:'000000000',address:'Fixture address',phone:'+995555000000',email:'test@example.test'});
  if(p.endsWith('/partner/pay')&&req.method==='POST'){paidPayload=body;paymentOrder={id:payId,amountMinor:5000,durationDays:30,currency:'GEL',state:'PENDING',redirectUrl:'https://payment-sandbox.bog.ge/?id='+payId,expiresAt:null};return json(paymentOrder);}
  if(p.endsWith('/partner/pay/'+payId+'/status')){paymentOrder={...paymentOrder,state:'ACTIVE',expiresAt:'2099-01-01T00:00:00Z',redirectUrl:undefined};ad.payment_status='paid';ad.is_active=true;return json(paymentOrder);}

  if(p.endsWith('/auth/me'))return json({},401);
  if(p.endsWith('/cities'))return json([{id:'city',name:'თბილისი',isActive:true}]);
  if(p.endsWith('/professions'))return json([{id:'trade',name:'ელექტრიკოსი',isActive:true}]);
  if(p.endsWith('/availability'))return json({enabled:true});
  if(p.endsWith('/top15/providers'))return json([]);
  return json({enabled:false});
 });}
}]});
await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'masterboy-tv-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let ws,error='';chrome.stderr.on('data',c=>error=(error+c).slice(-3000));const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let i=0;i<300;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break}catch{await delay(100);}}assert.ok(port,error);
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const pending=new Map();ws.onmessage=({data})=>{const m=JSON.parse(data);const job=pending.get(m.id);if(job){pending.delete(m.id);m.error?job.reject(Error(JSON.stringify(m.error))):job.resolve(m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const ev=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async condition=>{for(let i=0;i<150;i++){if(await ev('Boolean('+condition+')'))return;await delay(60);}throw Error('Timeout '+condition+' '+await ev('document.body.innerText'));};
 const click=async s=>{await wait('document.querySelector('+JSON.stringify(s)+')?.getClientRects().length&&!document.querySelector('+JSON.stringify(s)+').disabled');await ev('document.querySelector('+JSON.stringify(s)+').click()');};
 const fill=async(s,v)=>ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)}),p=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLTextAreaElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const upload=async file=>{const {root}=await cdp('DOM.getDocument');const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector:'[data-tv-photo]'});assert.ok(nodeId);await cdp('DOM.setFileInputFiles',{nodeId,files:[file]});await wait("document.querySelector('.mb-retro-tv-screen img')?.naturalWidth>0&&!document.querySelector('[data-banner-save]').disabled");};
 const open=async(role,width=390,height=844,query='')=>{
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
  await cdp('Page.navigate',{url:origin+'/__tv-fixture?role='+role+query});await wait('document.querySelector(".mb-retro-tv")');
 };
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setCacheDisabled',{cacheDisabled:true});await cdp('Network.setBlockedURLs',{urls:['https://*']});
 // Reproduce the screenshot in the actual narrow Super Admin styles. The
 // former flex header collapsed to 60 px wide / 216 px tall at 480 px.
 const layout=()=>ev(`(()=>{const panel=document.querySelector('[data-external-banner-admin]'),status=panel.querySelector('[data-tv-current-source]'),header=status.parentElement,r=status.getBoundingClientRect(),h=header.getBoundingClientRect();const bounds=[...panel.querySelectorAll('button,select,label,input,[data-tv-current-source]')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());const p=panel.getBoundingClientRect();return {width:r.width,height:r.height,parentWidth:h.width,overflow:bounds.some(b=>b.left<p.left-1||b.right>p.right+1),scroll:panel.scrollWidth-panel.clientWidth,sourceTop:r.top,refreshTop:panel.querySelector('[data-tv-refresh]').getBoundingClientRect().top};})()`);
 const originalPartners=state.partners;
 for(const [width,lang,empty] of [[320,'ka',true],[360,'ka',true],[390,'ka',true],[430,'ka',false],[480,'ka',false],[360,'ru',false],[360,'en',false],[1366,'ka',false]]){
  state.partners=empty?[]:originalPartners;
  await open('admin',width,844,'&lang='+lang);
  const initial=await layout();
  assert.ok(initial.width>=initial.parentWidth*(width<980?.9:.55)&&initial.height<=120&&!initial.overflow&&initial.scroll<=1,'Source status/controls must stay readable and inside cabinet: '+JSON.stringify({width,lang,empty,initial}));
  if(width<980)assert.ok(initial.refreshTop>=initial.sourceTop+initial.height-1,'Refresh must not squeeze the status on mobile');
  if(empty)assert.equal(await ev("document.querySelector('[data-tv-source=PARTNER]').disabled&&document.querySelector('[data-external-banner-admin] select').disabled"),true);
 }
 state.partners=originalPartners;
 await open('admin',390,844,'&lang=ka');
 const editHeight=await ev("document.querySelector('[data-banner-edit]').getBoundingClientRect().height");
 assert.ok(editHeight<=60,'Edit label must fit without a split word');
 await ev("document.documentElement.style.fontSize='20px'");
 const largeText=await layout();
 assert.ok(largeText.width>=largeText.parentWidth*.9&&largeText.height<=150&&!largeText.overflow&&largeText.scroll<=1,'Enlarged mobile font must stay readable: '+JSON.stringify(largeText));
 console.log('PASS: enlarged mobile font and action text fit');
 console.log('PASS: screenshot regression at 320–480 px and desktop, 3 languages, empty/available partner, status and controls fit');
 // Full inner-screen coverage on the actual public TV, regardless of input
 // aspect ratio or phone dimensions. Keep captions legible above the image.
 const fullPicture=()=>ev(`(()=>{const tv=document.querySelector('.mb-retro-tv-screen'),img=tv.querySelector('img'),a=tv.getBoundingClientRect(),b=img.getBoundingClientRect(),style=getComputedStyle(tv),p=getComputedStyle(img),sponsor=tv.querySelector('.mb-tv-sponsor'),caption=tv.querySelector('p'),bounds=el=>{if(!el||getComputedStyle(el).display==='none')return true;const r=el.getBoundingClientRect();return r.left>=a.left+tv.clientLeft-1&&r.right<=a.right-tv.clientLeft+1&&r.top>=a.top+tv.clientTop-1&&r.bottom<=a.bottom-tv.clientTop+1;};return {fit:p.objectFit,position:p.objectPosition,overflow:document.querySelector('.mb-screen-viewport')?.scrollWidth-document.querySelector('.mb-screen-viewport')?.clientWidth,coverage:Math.abs(b.left-a.left-tv.clientLeft)<=1&&Math.abs(b.top-a.top-tv.clientTop)<=1&&Math.abs(b.width-tv.clientWidth)<=1&&Math.abs(b.height-tv.clientHeight)<=1,labels:bounds(sponsor)&&bounds(caption),picture:[b.width,b.height],screen:[a.width,a.height],sponsor:!!sponsor,caption:caption.textContent};})()`);
 assert.ok(await ev("document.body.innerText.includes('800 × 800')&&document.body.innerText.includes('(1:1)')"));
 await open('admin');await click('[data-banner-edit]');await fill('#external-banner-message','Admin photo');
 await upload(path.resolve('public/images/mobile-categories/craftsmen.webp'));await click('[data-banner-save]');await wait("document.querySelector('[data-banner-edit]')");assert.equal(state.text,'Admin photo');assert.ok(state.photo);
 for(const [w,h]of [[320,568],[390,844],[430,932]]){
  await open('public',w,h);await wait("document.querySelectorAll('.mb-category-card').length===3&&document.querySelector('.mb-tv-image')?.naturalWidth>0");
  const fit=await ev(`(()=>{const p=document.querySelector('.mb-screen-viewport'),tv=document.querySelector('.mb-mobile-retro-banner');return {scroll:p.scrollHeight-p.clientHeight,horizontal:p.scrollWidth-p.clientWidth,bottom:tv.getBoundingClientRect().bottom,view:p.getBoundingClientRect().bottom,text:tv.querySelector('p').textContent};})()`);
  assert.ok(fit.horizontal<=1&&fit.scroll<=1&&fit.bottom<=fit.view+1&&fit.text==='Admin photo',JSON.stringify({w,h,fit}));
  const picture=await fullPicture();assert.ok(picture.fit==='cover'&&picture.coverage&&picture.labels,JSON.stringify({w,h,picture}));
 }
 await open('admin');await fill('select','ad1');await click('[data-tv-source=PARTNER]');await wait("document.querySelector('[data-tv-source=PARTNER]')?.getAttribute('aria-pressed')==='true'");assert.equal(state.mode,'PARTNER');assert.equal(await ev("!!document.querySelector('[data-banner-edit]')"),false);
 await open('partner');await wait("document.querySelector('.adpartner-dashboard [data-tv-partner]')");await click('[data-banner-edit]');await fill('#tv-partner-message','Partner creative');await upload(path.resolve('public/images/mobile-categories/restaurants.webp'));
 await click('[data-banner-save]');await wait("document.querySelector('[data-banner-edit]')");assert.equal(partner.text,'Partner creative');assert.ok(partner.photo);
 await open('public',390,844);await wait("document.querySelector('.mb-tv-image')?.naturalWidth>0&&document.querySelector('.mb-tv-sponsor')?.textContent==='Fixture sponsor'");assert.equal(await ev("document.querySelector('.mb-retro-tv-screen p').textContent"),'Partner creative');
 const savedPartner={...partner};
 // Use generated test rectangles, not user data, for square and landscape.
 for(const [width,height] of [[800,800],[800,450],[450,800]]){
  partner.photo=await ev(`(()=>{const canvas=document.createElement('canvas');canvas.width=${width};canvas.height=${height};const ctx=canvas.getContext('2d');ctx.fillStyle='#255c91';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#e3a127';ctx.fillRect(canvas.width/4,canvas.height/4,canvas.width/2,canvas.height/2);return canvas.toDataURL('image/webp',0.8)})()`);
  partner.text='';await open('public',390,844,'&fixtureAspect='+width+'x'+height);
  await wait("document.querySelector('.mb-tv-image')?.naturalWidth==="+width+"&&document.querySelector('.mb-tv-image')?.naturalHeight==="+height+"&&document.querySelector('.mb-tv-sponsor')?.textContent==='Fixture sponsor'");
  for(const [w,h] of [[320,568],[360,640],[390,844],[412,915],[430,932]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:true});
   await delay(160);
   const picture=await fullPicture();assert.ok(picture.fit==='cover'&&picture.coverage&&picture.labels&&picture.sponsor&&picture.caption==='',JSON.stringify({w,h,width,height,picture}));
   assert.ok(await ev("getComputedStyle(document.querySelector('.mb-retro-tv-screen p')).display==='none'"));
   assert.ok(picture.overflow<=1);
  }
 }
 partner=savedPartner;await open('public',390,844,'&fixtureAspect=restored');await wait("document.querySelector('.mb-tv-image')?.naturalWidth>0");
 const beforeResize=await fullPicture();
 await cdp('Emulation.setDeviceMetricsOverride',{width:430,height:932,deviceScaleFactor:1,mobile:true});
 await delay(200);const resized=await fullPicture();
 assert.ok(resized.coverage&&resized.labels&&resized.picture[0]>beforeResize.picture[0]&&resized.picture[1]>beforeResize.picture[1],JSON.stringify({beforeResize,resized}));
 await open('partner');await wait("document.querySelector('[data-tv-partner]')?.innerText.includes('800 × 800')");assert.ok(await ev("document.querySelector('[data-tv-partner]').innerText.includes('(1:1)')"));
 console.log('PASS: whole TV screen coverage across fifteen aspect/viewport combinations, live resize, both cabinet size hints and legible sponsor labels');

 await open('admin');await click('[data-tv-source=ADMIN]');await wait("document.querySelector('[data-tv-source=ADMIN]')?.getAttribute('aria-pressed')==='true'");assert.equal(state.text,'Admin photo');
 await open('partner');await wait("document.querySelector('[data-tv-partner] .mb-retro-tv-screen p')?.textContent==='Partner creative'");assert.equal(await ev("!!document.querySelector('[data-banner-edit]')"),false);
 await open('public');await wait("document.querySelector('.mb-tv-image')?.naturalWidth>0");assert.equal(await ev("document.querySelector('.mb-retro-tv-screen p').textContent"),'Admin photo');assert.equal(await ev("!!document.querySelector('.mb-tv-sponsor')"),false);
 // An unpaid partner must be explicitly granted a free period; restore only
 // access, never the expired ad or the original paid package.
 state.partners[0].paidEligible=false;ad.payment_status='pending';ad.is_active=false;
 await open('admin');await fill('select','ad1');assert.equal(await ev("document.querySelector('[data-tv-source=PARTNER]').disabled"),true);
 await click('[data-tv-manual]');await wait("document.querySelector('[data-tv-source=PARTNER]')?.getAttribute('aria-pressed')==='true'");
 assert.ok(Date.parse(state.manualUntil)>Date.now()+29*86400000);
 await open('partner');await wait("document.querySelector('[data-tv-partner]')?.innerText.includes('გადახდის ბოლო ვადა')");assert.equal(await ev("!!document.querySelector('[data-banner-edit]')"),true);
 await open('admin');await click('[data-tv-source=ADMIN]');await wait("document.querySelector('[data-tv-source=ADMIN]')?.getAttribute('aria-pressed')==='true'");
 state.partners[0].locked=true;state.partners[0].freeUntil='2026-01-01T00:00:00.000Z';state.partners[0].graceEndsAt='2026-01-05T00:00:00.000Z';
 await open('admin',320,720);await fill('select','ad1');assert.equal((await layout()).overflow,false);await click('[data-tv-restore-access]');await wait("!document.querySelector('[data-tv-restore-access]')");assert.equal(state.partners[0].restored,true);assert.equal(state.mode,'ADMIN');
 await open('admin');await click('[data-banner-delete]');await click('[data-banner-confirm-delete]');await wait("document.querySelector('[data-banner-edit]')");assert.equal(state.text,'');assert.equal(state.photo,'');assert.equal(partner.text,'Partner creative');
 // Browser never marks a package paid from the redirect itself. Terms
 // and exact quote are required before the bank URL is opened.
 paymentEnabled=true;ad.payment_status='pending';ad.is_active=false;
 await open('partner');await wait("document.querySelector('[data-tv-payment-terms]')");
 assert.equal(await ev("document.querySelector('[data-tv-pay]').disabled"),true);
 await click('[data-tv-payment-terms]');await click('[data-tv-pay]');
 for(let i=0;i<100&&!paidPayload;i++)await delay(40);
 assert.ok(paidPayload);assert.equal(paidPayload.expectedAmountMinor,5000);assert.equal(paidPayload.expectedDurationDays,30);assert.equal(paidPayload.termsVersion,'fixture-terms');assert.equal(ad.payment_status,'pending');
 await open('partner',390,844,'&tv_order='+payId);
 await wait("document.body.innerText.includes('ბანკმა დაადასტურა გადახდა')");
 assert.equal(ad.payment_status,'paid');
 console.log('PASS: browser explicit quote and consent, hosted payment redirect, return reconciled by authenticated server');
 console.log('PASS: actual admin and advertising partner cabinets, browser photo compression, exclusive transfer, mobile screen fit 320/390/430, preserved separate content and delete');
}finally{ws?.close();chrome.kill();await vite.close();await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
