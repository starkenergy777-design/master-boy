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
let worldOn=true,typing=false,typingStart=0,worldDelay=0,worldFailure=false,feedCount=7;let expiry=Date.now()+3600000;let settings={enabled:true,available:true,dailyLimit:36,reserved:3,news:false,media:false,newsReserved:0,mediaReserved:0,status:'ready'};
const payId='12345678-aaaa-4444-bbbb-123456789abc';
const ad={id:'ad1',company_name:'Fixture sponsor',phone_number:'+995555000001',expires_at:'2099-01-01T00:00:00Z',image_url:'',target_url:'https://example.org/',is_active:true,payment_status:'paid',terms_accepted:true,price_gel:50};
const getPublic=()=>state.mode==='ADMIN'?{text:state.text,...(state.photo?{photo:'/api/v1/public/external-banner/photo?v='+'a'.repeat(64)}:{})}:{text:partner.text,...(partner.photo?{photo:'/api/v1/public/external-banner/photo?v='+'b'.repeat(64)}:{}),sponsor:ad.company_name};
const admin=()=>({...state,...(state.mode==='PARTNER'?{activePreview:{text:partner.text,photo:partner.photo,sponsor:ad.company_name}}:{})});
const partnerView=()=>({...partner,sourceRevision:state.revision,manualUntil:state.manualUntil,freeUntil:state.partners[0].freeUntil,graceEndsAt:state.partners[0].graceEndsAt,restored:state.partners[0].restored,canEdit:state.mode==='PARTNER'&&state.partnerId==='ad1'&&!state.partners[0].locked});
const checkPhoto=photo=>{if(photo){assert.ok(photo.startsWith('data:image/webp;base64,'));const data=Buffer.from(photo.split(',')[1],'base64');assert.ok(data.length<=100000);inspectWebP(data);}};
const virtual='/__tv-fixture.tsx';
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {ExternalBannerAdminPanel} from '/src/components/ExternalBanner.tsx';import {WorldAdmin} from '/src/jarvis-world/World.tsx';
import {AdPartnerScreen} from '/src/screens/AdPartnerScreen.tsx';
import {default as App} from '/src/App.tsx';
const q=new URLSearchParams(location.search),r=q.get('role'),lang=q.get('lang')||'ka';window.__jwFixtureRun=q.get('run');
localStorage.clear();localStorage.setItem('mb_lang',lang);
const user={id:'fixture-ad1',phone:'+995555000001',roles:['AD_PARTNER'],status:'ACTIVE'};
const root=createRoot(document.getElementById('root'));
if(r==='world-admin')root.render(<WorldAdmin lang={lang}/>);else if(r==='admin')root.render(<div className="mb-application mb-site-frame"><div className="superadmin-dashboard p-3" data-sa-view="external-banner"><div className="rounded-xl p-3"><ExternalBannerAdminPanel lang={lang}/></div></div></div>);
else if(r==='partner')root.render(<div className="mb-application mb-site-frame"><AdPartnerScreen lang={lang} currentUser={user} onBack={()=>{}} onLogout={()=>{}}/></div>);
else root.render(<App/>);
`;
const vite=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'tv-fixture',
 resolveId:id=>id===virtual?virtual+'?fixture':undefined,load:id=>id===virtual+'?fixture'?entry:undefined,
 configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname;
  if(p==='/__tv-fixture'){res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml(p,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="'+virtual+'"></script></body></html>'));return;}
  if(!p.startsWith('/api/v1/'))return next();
  const json=(data,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
  let body={};if(req.method==='PUT'||req.method==='POST'){const chunks=[];for await(const c of req)chunks.push(c);body=JSON.parse(Buffer.concat(chunks).toString()||'{}');}
  if(p.endsWith('/public/jarvis-world')){if(worldDelay)await new Promise(r=>setTimeout(r,worldDelay));if(worldFailure)return json({enabled:false},503);const now=Date.now();return json(worldOn?{enabled:true,epoch:'1',expiresAt:expiry,serverNow:now,messages:Array.from({length:feedCount},(_,i)=>({id:'p'+i,agent:i%7,replyTo:i?'p0':null,body:typing&&i===6?'ძალიან საინტერესო და ხანგრძლივი საუბარი. მოდით გავაგრძელოთ მსჯელობა.':'საინტერესო საუბარი '+i,sources:[],start:typing&&i===6?typingStart:now-60000,end:typing&&i===6?typingStart+20000:now-1000,speed:5,media:null}))}:{enabled:false,available:true});}
  if(p.endsWith('/admin/jarvis-world')){if(req.method==='PUT'){settings={...settings,...body};worldOn=settings.enabled;}return json(settings);}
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

 let navigation=0;
 const openWorld=async(role,width,height,lang='ka')=>{const run=++navigation;await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});await cdp('Page.navigate',{url:origin+'/__tv-fixture?role='+role+'&lang='+lang+'&run='+run});await wait("window.__jwFixtureRun==='"+run+"' && document.readyState==='complete'");};
 const stableLayout=async()=>{await ev("Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,900))]).then(()=>true)");await delay(250);};


 // 91: on a slow mode response, existing advertising text must never flash.
 worldOn=true;worldDelay=1100;await openWorld('visitor',390,844);
 await wait("document.querySelector('.mb-retro-tv-screen')");
 assert.equal(await ev("document.querySelector('.mb-retro-tv-screen').innerText.includes('Existing admin text')"),false);
 await wait("document.querySelector('.jw-tv-screen .jw-message')");worldDelay=0;
 console.log('SIM_91 PASS');
 // 92: a mobile visitor can open the transcript, scroll and return.
 await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");
 assert.equal(await ev("document.querySelectorAll('.jw-dialog .jw-message').length"),7);
 await click('.jw-dialog button');await wait("!document.querySelector('.jw-dialog')");
 assert.equal(await ev("document.querySelectorAll('.jw-tv-screen .jw-message').length"),7);
 console.log('SIM_92 PASS');
 // 93: reading old messages must not jump to the latest new reply.
 feedCount=40;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("document.querySelectorAll('.jw-tv-screen .jw-message').length===40");
 await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");
 const scroll=await ev("(()=>{const e=document.querySelector('.jw-dialog .jw-feed');return {height:e.clientHeight,scrollHeight:e.scrollHeight}})()");assert.ok(scroll.scrollHeight>scroll.height);
 await ev("(()=>{const e=document.querySelector('.jw-dialog .jw-feed');e.scrollTop=0;e.dispatchEvent(new Event('scroll'));return true})()");
 feedCount=41;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("document.querySelectorAll('.jw-dialog .jw-message').length===41");
 assert.ok(await ev("document.querySelector('.jw-dialog .jw-feed').scrollTop<50"));
 await click('.jw-dialog button');feedCount=7;console.log('SIM_93 PASS');
 // 94: desktop mode toggles without navigation and original layout becomes usable.
 worldOn=true;await openWorld('visitor',1366,768);await wait("document.querySelector('.jw-desktop-panel .jw-message')");await stableLayout();
 const before=await ev("document.querySelector('.mb-home-search').getBoundingClientRect().width");
 worldOn=false;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("!document.querySelector('.jw-desktop-panel')");await stableLayout();
 const expanded=await ev("document.querySelector('.mb-home-search').getBoundingClientRect().width");assert.ok(expanded>before+100,JSON.stringify({before,expanded}));
 worldOn=true;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("document.querySelector('.jw-desktop-panel .jw-message')");
 console.log('SIM_94 PASS');
 // 95: changing UI language does not rewrite the Georgian persona dialogue.
 await openWorld('visitor',390,844,'ka');await wait("document.querySelector('.jw-tv-open')");
 for(const [lang,opening] of [['ka','ჩატის გახსნა'],['ru','Открыть чат'],['en','Open chat']]){
  await click('.mb-language-menu>button');await wait("document.querySelector('#home-language-options')");
  await ev("Array.from(document.querySelectorAll('#home-language-options button')).find(e=>e.querySelector('span').textContent==="+JSON.stringify(lang)+").click()");
  await wait("document.querySelector('.jw-tv-open')?.getAttribute('aria-label')==="+JSON.stringify(opening));
  assert.ok(await ev("document.querySelector('.jw-tv-screen .jw-body').textContent.includes('საინტერესო საუბარი')"));
 }
 console.log('SIM_95 PASS');
 // 96: all names and accessible avatars, not human masquerade.
 await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");
 const profiles=await ev("Array.from(document.querySelectorAll('.jw-dialog .jw-avatar')).map(e=>e.getAttribute('aria-label'))");
 assert.equal(new Set(profiles).size,7);assert.deepEqual([...new Set(profiles)].sort(),['ბექა','თიკო','ნოდარი','ლიკა','ზურა','მაკა','სანდრო'].sort());assert.ok(await ev("Array.from(document.querySelectorAll('.jw-dialog .jw-message')).every(e=>e.querySelector('strong').textContent===e.querySelector('.jw-avatar').getAttribute('aria-label'))"));assert.ok(await ev("document.querySelector('.jw-dialog').innerText.includes('7 AI characters')"));
 await click('.jw-dialog button');console.log('SIM_96 PASS');
 // 97: reduced motion, keyboard close and readable text.
 await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 typing=true;typingStart=Date.now()+1300;await openWorld('visitor',390,844);await wait("document.querySelector('.jw-message[data-agent=\"6\"]')");
 await delay(Math.max(200,typingStart-Date.now()+400));assert.ok(await ev("document.querySelector('.jw-message[data-agent=\"6\"] .jw-body').textContent.includes('მოდით გავაგრძელოთ')"));
 await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");
 await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait("!document.querySelector('.jw-dialog')");
 typing=false;await cdp('Emulation.setEmulatedMedia',{features:[]});console.log('SIM_97 PASS');
 // 98: temporary feed failure must not resurrect the ad or show stale transcript.
 worldFailure=true;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("document.querySelectorAll('.jw-message').length===0");
 assert.equal(await ev("document.querySelector('.mb-retro-tv-screen').innerText.includes('Existing admin text')"),false);
 worldFailure=false;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("document.querySelector('.jw-tv-screen .jw-message')");
 console.log('SIM_98 PASS');
 // 99: two independent browser page targets receive identical message identities and bodies.
 const snapshotExpression="Array.from(document.querySelectorAll('.jw-message')).map(e=>[e.getAttribute('data-agent'),e.querySelector('.jw-body').textContent])";
 const first=await ev(snapshotExpression);const target2=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 const secondWs=new WebSocket(target2.webSocketDebuggerUrl);
 await new Promise((r,j)=>{secondWs.onopen=r;secondWs.onerror=j});let serial=0;const jobs=new Map();
 secondWs.onmessage=({data})=>{const m=JSON.parse(data);const j=jobs.get(m.id);if(j){jobs.delete(m.id);m.error?j.reject(Error(JSON.stringify(m.error))):j.resolve(m.result)}};
 const c2=(method,params={})=>new Promise((resolve,reject)=>{const id=++serial;jobs.set(id,{resolve,reject});secondWs.send(JSON.stringify({id,method,params}))});
 const e2=async expression=>{const r=await c2('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
 try{await c2('Page.enable');await c2('Runtime.enable');await c2('Network.enable');await c2('Network.setBlockedURLs',{urls:['https://*']});await c2('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await c2('Emulation.setTouchEmulationEnabled',{enabled:true});await c2('Page.navigate',{url:origin+'/__tv-fixture?role=visitor&lang=ka&run=second'});
 let second=[];for(let i=0;i<150;i++){second=await e2(snapshotExpression);if(second.length===7)break;await delay(60)}
 assert.deepEqual(second,first);
 }finally{secondWs.close();await fetch('http://127.0.0.1:'+port+'/json/close/'+target2.id).catch(()=>{})}
 await cdp('Page.bringToFront');console.log('SIM_99 PASS');
 // 100: expiry clears both the full dialog and compact display without closing reader.
 expiry=Date.now()+4000;await openWorld('visitor',390,844);await wait("document.querySelector('.jw-tv-screen .jw-message')");await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");await delay(Math.max(100,expiry-Date.now()+500));
 assert.equal(await ev("document.querySelectorAll('.jw-message').length"),0);assert.equal(await ev("document.querySelector('.jw-dialog')?.open"),true);
 await click('.jw-dialog button');console.log('SIM_100 PASS');
 console.log('ALL_BROWSER_SIMULATIONS_PASSED');
}finally{ws?.close();chrome.kill();await vite.close();await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
