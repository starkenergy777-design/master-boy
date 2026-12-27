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
let generatingTimer=false,overdueTimer=false,failDelete=false,worldOn=true,typing=false,typingStart=0;let expiry=Date.now()+3600000;let settings={enabled:true,available:true,dailyLimit:36,topic:'',commonRules:'საერთო წესების საწყისი ტექსტი',roles:JSON.parse((await fs.readFile(new URL('../migrations/20261227000400_jarvis_world_agent_roles.sql',import.meta.url),'utf8')).split('$roles$')[1]),lastOutcome:"provider_rate_limit",lastStage:"generation",reserved:3,news:false,media:false,newsReserved:0,mediaReserved:0,status:'ready'};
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
  if(p.endsWith('/public/jarvis-world')){const now=Date.now();return json(worldOn?{enabled:true,epoch:'1',expiresAt:expiry,serverNow:now,nextTurnAt:generatingTimer?null:now+180000,plannedTurnAt:overdueTimer?now-1000:now+180000,messages:Array.from({length:7},(_,i)=>({id:'p'+i,agent:i,replyTo:i?'p0':null,body:typing&&i===6?'ძალიან საინტერესო და ხანგრძლივი საუბარი. მოდით გავაგრძელოთ მსჯელობა.':'საინტერესო საუბარი '+i,sources:[],start:typing&&i===6?typingStart:now-60000,end:typing&&i===6?typingStart+20000:now-1000,speed:5,media:null}))}:{enabled:false,available:true});}
  if(p.endsWith('/admin/jarvis-world')){if(req.method==='PUT'){if(failDelete&&body.commonRules==='')return json({code:'WORLD_UNAVAILABLE'},503);const {role,...rest}=body;settings={...settings,...rest};if(role){const next={...settings.roles};if(role.trait)next[String(role.agent)]=role.trait;else delete next[String(role.agent)];settings.roles=next;}worldOn=settings.enabled;}return json(settings);}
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

 const checkTimer=async parent=>{
  const value=await ev("(()=>{const timer=document.querySelector('"+parent+" .jw-timer');return [timer.textContent,timer.scrollWidth<=timer.clientWidth,timer.getBoundingClientRect().bottom<=timer.nextElementSibling.getBoundingClientRect().top+1]})()");
  assert.match(value[0],/≈ [0-9]{2}:[0-9]{2}/);assert.ok(value[1]&&value[2],parent+' timer fits');
 };
 for(const [width,height] of [[320,568],[390,844],[430,932]]){
  worldOn=true;await openWorld('visitor',width,height);
  await wait("document.querySelector('.jw-tv-screen .jw-message')");await stableLayout();
  assert.equal(await ev("document.querySelectorAll('.jw-tv-screen .jw-message').length"),7);
  assert.equal(await ev("!!document.querySelector('.mb-retro-tv-screen').innerText.includes('Existing admin text')"),false);
  const dimensions=await ev("(()=>{const e=document.querySelector('.jw-tv-screen .jw-feed'),p=e.parentElement;return {w:e.clientWidth,h:e.clientHeight,scroll:e.scrollHeight,over:e.getBoundingClientRect().bottom>p.getBoundingClientRect().bottom+1}})()");
  assert.ok(dimensions.w>100&&dimensions.h>20&&dimensions.scroll>dimensions.h&&!dimensions.over,JSON.stringify({width,dimensions}));
  await checkTimer('.jw-tv-screen');
  if(width===390){
   const first=await ev("document.querySelector('.jw-tv-screen .jw-timer').textContent");
   await wait("document.querySelector('.jw-tv-screen .jw-timer').textContent!=="+JSON.stringify(first));
  }
  const chatHeight=await ev("document.querySelector('.mb-mobile-retro-banner').getBoundingClientRect().height");
  await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");
  await checkTimer('.jw-dialog');
  assert.equal(await ev("document.querySelectorAll('.jw-dialog .jw-message').length"),7);
  assert.ok(await ev("document.querySelector('.jw-dialog').getBoundingClientRect().width>=innerWidth-1"));
  await click('.jw-dialog button');await wait("!document.querySelector('.jw-dialog')");
  if(width===390)console.log('AUDIT_FULL_SCREEN');
  if(width===390){await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await wait("!document.querySelector('.jw-dialog')");}
  if(width===390){await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");worldOn=false;await ev("document.dispatchEvent(new Event('visibilitychange'))");await wait("!document.querySelector('.jw-dialog')&&document.querySelector('.mb-retro-tv-screen')?.innerText.includes('Existing admin text')");}
  // Advertisement mode is exclusive and does not mutate saved content.
  worldOn=false;await openWorld('visitor',width,height);
  await wait("document.querySelector('.mb-retro-tv-screen')?.innerText.includes('Existing admin text')");await stableLayout();
  assert.equal(await ev("!!document.querySelector('.jw-tv-screen')"),false);
  if(width===390)console.log('AUDIT_EXCLUSIVE_RESTORE');
  const adHeight=await ev("document.querySelector('.mb-mobile-retro-banner').getBoundingClientRect().height");assert.ok(chatHeight<=adHeight+16,JSON.stringify({width,chatHeight,adHeight}));
  console.log('AUDIT_MOBILE_'+width);
 }
 for(const [width,height] of [[1366,768],[1440,900],[1024,768],[1220,680],[1536,760],[1920,1080]]){
  worldOn=true;await openWorld('visitor',width,height);await wait("document.querySelector('.jw-desktop-panel .jw-message')");await stableLayout();
  const r=await ev("(()=>{const a=document.querySelector('.jw-desktop-panel').getBoundingClientRect(),b=document.querySelector('.mb-home-search').getBoundingClientRect();return {w:a.width,h:a.height,x:a.left,bRight:b.right,scroll:document.documentElement.scrollWidth,win:innerWidth,y:a.top,bBottom:b.bottom}})()");
  assert.ok(r.w>=270&&r.h>=350&&r.scroll<=r.win+2,JSON.stringify(r));if(width>=1220){assert.ok(r.x>=r.bRight-2,JSON.stringify(r));const overlap=await ev("(()=>{const photos=document.querySelector('.mb-service-photos').getBoundingClientRect(),bank=document.querySelector('.mb-bank-banner').getBoundingClientRect(),share=document.querySelector('.mb-home-share').getBoundingClientRect(),chat=document.querySelector('.jw-desktop-panel').getBoundingClientRect(),inter=(a,b)=>a.left<b.right-2&&a.right>b.left+2&&a.top<b.bottom-2&&a.bottom>b.top+2;return {bank:inter(photos,bank),share:inter(photos,share),chat:inter(photos,chat)||inter(bank,chat)||inter(share,chat)}})()");assert.deepEqual(overlap,{bank:false,share:false,chat:false},JSON.stringify({width,overlap}));}
  await checkTimer('.jw-desktop-panel');
  const covered=await ev(`Array.from(document.querySelectorAll('.mb-home-share button,.mb-service-photo,.mb-home-selector,.mb-home-business-entry :is(button,a)')).filter(el=>{
   if(!el.offsetWidth)return false;
   el.scrollIntoView({block:'center',behavior:'instant'});
   const r=el.getBoundingClientRect();
   return ![.2,.5,.85].every(f=>el.contains(document.elementFromPoint(r.left+r.width/2,r.top+f*r.height)));
  }).map(el=>el.className)`);
  assert.deepEqual(covered,[],JSON.stringify({width,covered}));
  console.log('AUDIT_DESKTOP_'+width);
 }
 generatingTimer=true;worldOn=true;await openWorld('visitor',390,844);await wait("document.querySelector('.jw-tv-screen .jw-timer strong')");
 const firstGenerating=await ev("document.querySelector('.jw-tv-screen .jw-timer').textContent");assert.match(firstGenerating,/≈ [0-9]{2}:[0-9]{2}/);assert.doesNotMatch(firstGenerating,/მზადდება|ველოდებით/);
 await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog .jw-timer strong')");await checkTimer('.jw-dialog');await click('.jw-dialog button');
 await openWorld('visitor',1440,900,'en');await wait("document.querySelector('.jw-desktop-panel .jw-timer strong')");assert.match(await ev("document.querySelector('.jw-desktop-panel .jw-timer').textContent"),/(?:Next reply|შემდეგი პასუხი).*?[0-9]{2}:[0-9]{2}/);
 overdueTimer=true;await openWorld('visitor',390,844);await wait("document.querySelector('.jw-tv-screen .jw-timer strong')");assert.match(await ev("document.querySelector('.jw-tv-screen .jw-timer').textContent"),/00:00/);
 generatingTimer=false;overdueTimer=false;console.log('AUDIT_TIMER_CONTINUOUS_DURING_GENERATION');
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-mode button[aria-pressed=true]')");
 assert.match(await ev("document.querySelector('.jw-outcome').textContent"),/AI პროვაიდერის მოთხოვნის ლიმიტი/);
 // Invalid/unsubmitted daily allowance must never prevent switching the screen to ads.
 await ev(`(()=>{const input=document.querySelector('.jw-admin input[type=number]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await wait("document.querySelector('.jw-admin>button').disabled");
 assert.equal(await ev("document.querySelector('.jw-mode button:first-child').disabled"),false);
 await click('.jw-mode button:first-child');await wait("document.querySelector('.jw-mode button:first-child').getAttribute('aria-pressed')==='true'");await delay(300);assert.equal(worldOn,false);assert.equal(settings.dailyLimit,36);console.log('AUDIT_INVALID_BUDGET_MODE');
 await click('.jw-mode button:last-child');await delay(400);assert.equal(worldOn,true);
 const changeTopic=async value=>ev(`(()=>{const el=document.querySelector('.jw-topic textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await changeTopic('მეცნიერება და განათლება');await wait("!document.querySelector('.jw-topic button').disabled");
 await click('.jw-topic button');await wait("document.querySelector('.jw-topic button').disabled");
 assert.equal(settings.topic,'მეცნიერება და განათლება');assert.equal(settings.dailyLimit,36);assert.equal(worldOn,true);
 assert.equal(await ev("document.querySelector('.jw-topic textarea').value"),settings.topic);
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-topic textarea')?.value==='მეცნიერება და განათლება'");
 await changeTopic('ხელოვნება');await wait("!document.querySelector('.jw-topic button').disabled");
 await click('.jw-mode button:first-child');await wait("document.querySelector('.jw-mode button:first-child').getAttribute('aria-pressed')==='true'");
 assert.equal(settings.topic,'მეცნიერება და განათლება');assert.equal(await ev("document.querySelector('.jw-topic textarea').value"),'ხელოვნება');
 await click('.jw-topic button');await wait("document.querySelector('.jw-topic button').disabled");assert.equal(settings.topic,'ხელოვნება');assert.equal(worldOn,false);
 await click('.jw-topic-delete');await wait("document.querySelector('.jw-topic-delete').disabled");assert.equal(settings.topic,'');assert.equal(settings.commonRules,'საერთო წესების საწყისი ტექსტი');
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-topic textarea')?.value===''&&document.querySelector('.jw-topic-delete').disabled");
 await click('.jw-mode button:last-child');await delay(400);assert.equal(worldOn,true);
 console.log('AUDIT_TOPIC_SAVE_EDIT_RELOAD_RESET_INDEPENDENT');
 const rulesSelector='.jw-common-rules textarea',saveRules='.jw-common-rules button';
 await wait("document.querySelector('.jw-common-rules textarea')?.value==='საერთო წესების საწყისი ტექსტი'");
 await fill(rulesSelector,'საერთო წესების ახალი ტექსტი');await wait("!document.querySelector('.jw-common-rules button').disabled");
 await click(saveRules);await wait("document.querySelector('.jw-common-rules button').disabled");
 assert.equal(settings.commonRules,'საერთო წესების ახალი ტექსტი');assert.equal(settings.topic,'');assert.equal(settings.dailyLimit,36);
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-common-rules textarea')?.value==='საერთო წესების ახალი ტექსტი'");
 await fill(rulesSelector,'დაუმთავრებელი ტექსტი');await click('.jw-mode button:first-child');await wait("document.querySelector('.jw-mode button:first-child').getAttribute('aria-pressed')==='true'");
 assert.equal(await ev("document.querySelector('.jw-common-rules textarea').value"),'დაუმთავრებელი ტექსტი');assert.equal(settings.commonRules,'საერთო წესების ახალი ტექსტი');
 failDelete=true;await click('.jw-rules-delete');await wait("document.querySelector('[role=alert]')&&!document.querySelector('.jw-rules-delete').disabled");assert.equal(settings.commonRules,'საერთო წესების ახალი ტექსტი');assert.equal(await ev("document.querySelector('.jw-common-rules textarea').value"),'დაუმთავრებელი ტექსტი');failDelete=false;
 await click('.jw-rules-delete');await wait("document.querySelector('.jw-rules-delete').disabled");assert.equal(settings.commonRules,'');assert.equal(settings.topic,'');
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-common-rules textarea')?.value===''&&document.querySelector('.jw-rules-delete').disabled");
 await click('.jw-mode button:last-child');await delay(400);assert.equal(worldOn,true);
 console.log('AUDIT_COMMON_RULES_SAVE_RELOAD_CLEAR_INDEPENDENT');
 const chooseAgent=async value=>ev(`(()=>{const el=document.querySelector('.jw-agent-roles select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,String(${value}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 const enterRole=async value=>ev(`(()=>{const el=document.querySelector('.jw-agent-roles textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 assert.equal(await ev("document.querySelector('.jw-agent-roles select').options.length"),7);
 await chooseAgent(2);await wait("document.querySelector('.jw-agent-roles textarea').value.includes('რადიკალური კრიტიკოსი')");
 await enterRole('AI-ის ეთიკის კრიტიკოსი');await wait("!document.querySelector('.jw-agent-roles button').disabled");
 await click('.jw-agent-roles button:first-of-type');await wait("document.querySelector('.jw-agent-roles button').disabled");
 assert.equal(settings.roles['2'],'AI-ის ეთიკის კრიტიკოსი');assert.equal(settings.topic,'');assert.equal(settings.dailyLimit,36);
 await chooseAgent(4);await wait("document.querySelector('.jw-agent-roles textarea').value.includes('AI ანალიტიკოსი')");
 await enterRole('ტექნოლოგიების ანალიტიკოსი');await chooseAgent(2);await wait("document.querySelector('.jw-agent-roles textarea').value==='AI-ის ეთიკის კრიტიკოსი'");
 await chooseAgent(4);await wait("document.querySelector('.jw-agent-roles textarea').value==='ტექნოლოგიების ანალიტიკოსი'");
 await click('.jw-agent-roles button:first-of-type');await wait("document.querySelector('.jw-agent-roles button').disabled");assert.equal(settings.roles['4'],'ტექნოლოგიების ანალიტიკოსი');
 await openWorld('world-admin',390,844);await wait("document.querySelector('.jw-agent-roles select')");await chooseAgent(2);await wait("document.querySelector('.jw-agent-roles textarea').value==='AI-ის ეთიკის კრიტიკოსი'");
 await click('.jw-role-delete');await wait("document.querySelector('.jw-role-delete').disabled");
 assert.equal(settings.roles['2'],undefined);assert.equal(settings.roles['4'],'ტექნოლოგიების ანალიტიკოსი');
 await openWorld('world-admin',1440,900,'en');await wait("document.querySelector('.jw-role-delete')");await chooseAgent(2);await wait("document.querySelector('.jw-agent-roles textarea').value===''&&document.querySelector('.jw-role-delete').disabled");
 assert.equal(await ev("document.querySelector('.jw-topic-delete').textContent"),'Delete topic');assert.equal(await ev("document.querySelector('.jw-rules-delete').textContent"),'Delete shared rules');
 await openWorld('world-admin',390,844,'ru');await wait("document.querySelector('.jw-role-delete')");assert.equal(await ev("document.querySelector('.jw-role-delete').textContent"),'Удалить роль');
 console.log('AUDIT_ROLE_SELECT_SAVE_RELOAD_RESET_INDEPENDENT');


 typing=true;typingStart=Date.now()+1100;expiry=Date.now()+3600000;await openWorld('visitor',390,844);
 await wait("document.querySelector('.jw-message[data-agent=\"6\"] .jw-cursor')");
 const letters=()=>ev("document.querySelector('.jw-message[data-agent=\"6\"] .jw-body').innerText.replace('▍','').length");
 const initial=await letters();await delay(2800);const after=await letters();assert.ok(after>initial&&after<60,JSON.stringify({initial,after}));console.log('AUDIT_PROGRESSIVE_TYPING');typing=false;
 expiry=Date.now()+3000;await openWorld('visitor',390,844);await wait("document.querySelector('.jw-tv-screen')");await click('.jw-tv-open');await wait("document.querySelector('.jw-dialog')?.open");await delay(Math.max(100,expiry-Date.now()+500));assert.equal(await ev("document.querySelectorAll('.jw-message').length"),0);assert.equal(await ev("document.querySelector('.jw-dialog')?.open"),true);await click('.jw-dialog button');console.log('AUDIT_BROWSER_EXPIRY');
 console.log('PASS: three mobile sizes, exclusive ad/chat mode, seven profiles, full-screen opening/closing, inner scroll, six desktop sizes and admin switch');
}finally{ws?.close();chrome.kill();await vite.close();await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
