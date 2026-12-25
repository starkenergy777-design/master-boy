// Actual App/React flow in an isolated headless browser. All API data is synthetic.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const artwork=await fs.readFile(new URL('../public/images/mobile-blue-gold.svg',import.meta.url),'utf8');
assert.ok(!/<(?:image|text|script|foreignObject)\b/i.test(artwork),'Background must be decorative SVG artwork without a captured phone interface');
const optimizedAssets=['icons/icon-192.jpg','payment-logos/Bog-logo.webp','payment-logos/Visa.webp','payment-logos/MC.webp','payment-logos/Amex.webp'];
const assetSizes=await Promise.all(optimizedAssets.map(asset=>fs.stat(new URL('../public/'+asset,import.meta.url))));
assert.ok(assetSizes.reduce((total,asset)=>total+asset.size,0)<35_000,'Visible home logos must fit the 35 kB total asset budget');
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';import {guidedCopy} from '/src/guidedRegistration.ts';window.__copy=guidedCopy;
const qs=new URLSearchParams(location.search);history.replaceState({screen:qs.get('screen')||'main'},'');localStorage.clear();localStorage.setItem('mb_lang',qs.get('lang')||'ka');
window.__featuredCalls=0;window.__requests=[];window.__registered=qs.has('view');window.__paid=qs.has('paid');window.__sms=qs.has('sms');window.__fail=qs.has('lost');
const native=fetch.bind(window),reply=x=>Promise.resolve(Response.json(x));
const user={id:'synthetic-craftsman',roles:['CRAFTSMAN'],phone:'+995555123123',status:'ACTIVE'};
const craft={id:'synthetic-profile',userId:user.id,name:'Test Craftsman',phone:user.phone,status:'ACTIVE',photos:[],cityId:'fixture-city',professionId:'fixture-prof',workingHours:{}};
window.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(!url.includes('/api/v1/'))return native(input,init);
const p=url.split('/api/v1')[1].split('?')[0],body=init?.body?JSON.parse(init.body):null;window.__requests.push({p,body});
if(p==='/craftsmen/nicknames')return reply({names:['master123a','master548h','master777c']});
if(p==='/public/home-top15'){const offset=(window.__featuredCalls++)*6;return reply({cards:qs.has('featured')?Array.from({length:6},(_,i)=>({...craft,id:'featured-'+(offset+i),name:'Master '+(offset+i),cityName:'თბილისი',professionName:'ელექტრიკოსი',isTop15:true})):[],serverNow:new Date().toISOString(),refreshAt:new Date(Date.now()+(qs.has('rotate')?1100:3600000)).toISOString()});}
if(p==='/public/registration-status')return reply({paused:false});
if(p==='/public/external-banner')return reply({text:qs.get('banner')||''});
if(p==='/cities')return reply([{id:'fixture-city',name:'თბილისი',isActive:true},...(qs.has('emptysearch')?[{id:'other-city',name:'ბათუმი',isActive:true}]:[])]);
if(p==='/professions')return reply([{id:'fixture-prof',name:'ელექტრიკოსი',icon:'Zap'},{id:'fixture-long-prof',name:'დალაგება სახლის, რემონტის შემდეგ დალაგება',icon:'Brush'},...(qs.has('presentation')?Array.from({length:30},(_,i)=>({id:'fixture-extra-'+i,name:'პროფესია '+(i+3),icon:'Briefcase'})):[])]);
if(p==='/search'){if(qs.has('emptysearch')){const city=new URL(url,location.origin).searchParams.get('cityId');return reply({currentEpoch:1,top15:[],items:{content:city==='fixture-city'?[]:[{...craft,cityId:'other-city',cityName:'ბათუმი',professionName:'ელექტრიკოსი'}],totalPages:1,totalElements:city==='fixture-city'?0:1}});}return reply({content:[craft],totalPages:1,totalElements:1});}
if(p==='/platform-information')return reply({merchant:{legalName:'Synthetic merchant',identificationCode:'000000000',address:'Synthetic address',phone:'+995555123123',email:'fixture@example.invalid'},listing:{amountMinor:0,currency:'GEL'},top15:[{city:'თბილისი',profession:'ელექტრიკოსი',amountMinor:1000,currency:'GEL'}]});
if(p==='/merchant-disclosure')return reply({legalName:'Synthetic merchant',identificationCode:'000000000',address:'Synthetic address',phone:'+995555123123',email:'fixture@example.invalid',configured:true});
if(p==='/restaurants/availability')return reply({enabled:true});
if(p==='/events/availability')return reply({enabled:qs.has('eventbuttons')});
if(p==='/events/listings')return reply({listings:[],hasMore:false,nextCursor:null});
if(p==='/restaurants')return reply({restaurants:[],hasMore:false});
if(p==='/craftsmen/registration-price')return reply({amountMinor:window.__paid?3000:0,currency:'GEL'});
if(p==='/auth/registration-sms')return reply({enabled:window.__sms});
if(p==='/auth/registration-sms/send')return reply({challengeId:'fixture-challenge'});
if(p==='/auth/registration-sms/verify')return reply({proof:'fixture-proof'});
if(p==='/auth/craftsman/guided/prepare')return reply({price:{amountMinor:window.__paid?3000:0,currency:'GEL'},token:window.__paid?null:'a'.repeat(64),offer:{amountMinor:0},termsVersion:'2026-11-23-unipay-v2',disclosureConfigured:true});
if(p==='/auth/craftsman/register'){window.__registered=true;if(window.__fail)return Promise.reject(TypeError('Synthetic lost response'));return reply({sessionEstablished:true});}
if(p==='/auth/craftsman/guided/result')return reply({registered:window.__registered,outcome:{status:'ACTIVATED'}});
if(p==='/auth/me')return window.__registered?reply(user):Promise.resolve(Response.json({code:'UNAUTHORIZED'},{status:401}));
if(p==='/craftsmen/me')return reply({registered:window.__registered,craftsman:window.__registered?craft:null,top15FocusRequired:true,additionalProfessions:qs.has('secondary')?[{id:'extra-fixture',craftsmanId:craft.id,professionId:'fixture-long-prof',status:'ACTIVE',expiresAt:new Date(Date.now()+180*86400000).toISOString()}]:[]});
if(p==='/craftsmen/me/guided-result')return reply({status:'ACTIVATED',expiresAt:'2027-01-15T00:00:00.000Z'});
if(p==='/craftsmen/me/financial-terms')return reply({accepted:true});
if(p==='/craftsmen/me/listing')return reply({status:'ACTIVE',secondsRemaining:15552000,price:{amountMinor:0,currency:'GEL'}});
if(p==='/top15/me/memberships')return reply([{id:'fixture-membership',craftsmanId:craft.id,status:'ACTIVE',expiresAt:'2027-01-15T00:00:00.000Z',startsAt:'2026-12-14T00:00:00.000Z'}]);
if(p==='/craftsmen/me/professions/pay')return new Promise(resolve=>setTimeout(()=>resolve(Response.json({id:'11111111-1111-4111-8111-111111111111',status:'PENDING'})),250));
if(p==='/top15/availability')return reply({freeSlots:15,amountMinor:1000,currency:'GEL',specialOffer:null});
if(p==='/top15/price')return reply({amountMinor:0,currency:'GEL',specialOffer:null});
if(p==='/payments/bog/pending')return reply([]);
if(p==='/top15/providers')return reply(window.__paid?[{id:'prov-bog',name:'BOG',code:'BOG'}]:[]);

if(p==='/admin/analytics')return reply({totalCraftsmen:1,unblockedCraftsmen:1,blockedCraftsmen:0,activeCraftsmen:1,activeTop15Slots:0,totalRevenueGEL:0,totalDisputes:0,activeSessions:1,configLocked:false,configLockedUntil:null});
if(p==='/admin/craftsmen'||p==='/admin/reports')return reply({content:[],totalPages:1,strictAccessBlocks:false});
if(['/admin/top15/prices','/admin/top15/members','/admin/admins','/admin/advertisements','/admin/providers/payment'].includes(p))return reply([]);
if(p==='/admin/agent')return reply({enabled:true,rules:'Synthetic rules',messages:[{role:'assistant',content:'Synthetic assistant reply',createdAt:'2026-12-15T00:00:00Z'}]});
if(p==='/admin/staff-chat')return reply({cycle:'1',resetAt:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString(),selfName:'Master boy',messages:[{id:'msg1',senderName:'jarvis',body:'Synthetic staff reply',createdAt:new Date().toISOString()}],hasMore:false,administrators:[]});
if(p.includes('/support'))return reply({messages:[{id:'msg1',craftsmanId:craft.id,sender:'AI_ADMIN',body:'Synthetic support reply',flaggedForHuman:false,createdAt:new Date().toISOString()}]});
if(p==='/restaurants/me')return reply({id:'venue1',cityId:'fixture-city',name:'Synthetic Restaurant',address:'Synthetic address',phone:'+995555123123',latitude:41.7,longitude:44.8,description:'Synthetic restaurant',status:'ACTIVE'});
if(p==='/restaurants/me/dishes')return reply([{id:'dish1',name:'Synthetic dish',description:'Synthetic dish description',priceTetri:1000,isAvailable:true,displayOrder:0,photoObjectKey:null}]);
if(p==='/public/jarvis/session'||p==='/public/jarvis/chat')return reply({name:'jarvis',avatar:'/images/jarvis-avatar.png',message:'Synthetic public reply',expiresAt:new Date(Date.now()+300000).toISOString(),quota:{limit:4,remaining:p.endsWith('/chat')?3:4,resetAt:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString()}});
if(p==='/public/tools/cities')return reply([{id:'city-tbilisi',name:{ka:'თბილისი',ru:'Тбилиси',en:'Tbilisi'}}]);
if(p.startsWith('/public/tools/weather'))return reply({cityId:'city-tbilisi',updatedAt:'2026-12-15T00:00:00Z',checkedAt:'2026-12-15T00:00:00Z',stale:false,days:Array.from({length:7},(_,i)=>({date:'2026-12-'+(15+i),min:2,max:8,wind:10,precipitation:0,symbol:'clearsky_day'}))});
if(p.startsWith('/public/tools/'))return reply({buy:2.7,sell:2.8,checkedAt:'2026-12-15T00:00:00Z',stale:false});
if(p.startsWith('/admin/')&&!/status|config|recipient|bootstrap|analytics|agent|rules/.test(p))return reply([]);
return reply({enabled:false});};

const view=qs.get('view'),lang=qs.get('lang')||'ka',noop=()=>{};
if(view){
 const {AndroidFrame}=await import('/src/components/AndroidFrame.tsx');
 const common={lang,currentUser:{...user,roles:[view==='superadmin'?'SUPER_ADMIN':view==='admin'?'ADMIN':'CRAFTSMAN']},onBack:noop,onLogout:noop,onOpenSuperAdmin:noop,onOpenTop15Purchase:noop,onOpenSupportChat:noop,onOpenFinancialTerms:noop,cities:[{id:'fixture-city',name:'თბილისი'}]};
 const views={detail:['/src/screens/CraftsmanDetailScreen.tsx','CraftsmanDetailScreen'],top15:['/src/screens/Top15Screen.tsx','Top15Screen'],craftsman:['/src/screens/CraftsmanDashboard.tsx','CraftsmanDashboard'],admin:['/src/screens/AdminDashboard.tsx','AdminDashboard'],superadmin:['/src/screens/SuperAdminScreen.tsx','SuperAdminScreen'],support:['/src/screens/SupportChatScreen.tsx','SupportChatScreen'],restaurant:['/src/restaurants/RestaurantOwnerCabinet.tsx','RestaurantOwnerCabinet'],staff:['/src/components/StaffGroupChat.tsx','StaffGroupChat']};
 const [modulePath,name]=views[view];const Component=(await import(/* @vite-ignore */ modulePath))[name];
 createRoot(document.getElementById('root')).render(<AndroidFrame><div className="mb-app-layout flex min-h-0 flex-1 flex-col"><Component {...common} {...(view==='detail'?{craftsman:{...craft,phoneVisible:true,cityName:'თბილისი',professionName:'ელექტრიკოსი',isTop15:true,primaryPhotoUrl:'/icons/icon-192.jpg',photos:[]},onCall:noop}:{})} initialProfessionId={qs.has('secondary')?'fixture-long-prof':undefined}/></div></AndroidFrame>);
}else{const {default:App}=await import('/src/App.tsx');createRoot(document.getElementById('root')).render(<App/>);}`;
await fs.mkdir('.audit-guided',{recursive:true});await fs.writeFile('.audit-guided/mobile-theme-ui.tsx',entry);
const presentationHead=(await fs.readFile(new URL('../index.html',import.meta.url),'utf8')).match(/<meta name="viewport"[^>]+>\s*<link id="mb-desktop-styles"[^>]+>\s*<script src="\/desktop-mode\.js[^"]*"><\/script>/)?.[0];
assert.ok(presentationHead,'Production presentation entry point');
const preview=await createServer({cacheDir:'.audit-guided/vite-mobile-cache',logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'guided-registration-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{if(!['','/','/__theme-ui'].includes((req.url||'').split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__theme-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script id="mb-public-page" type="application/json">{"screen":"wizard"}</script><div id="root"></div><script type="module" src="/.audit-guided/mobile-theme-ui.tsx"></script></body></html>'.replace('<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css">',new URL(req.url,'http://localhost').searchParams.has('presentation')?presentationHead:'<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css">').replace('{"screen":"wizard"}',JSON.stringify({screen:new URL(req.url,'http://localhost').searchParams.get('screen')||'main'}))));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-guided-ui-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
let startupError='';chrome.stderr.on('data',chunk=>{startupError=(startupError+chunk.toString()).slice(-3000);});chrome.on('error',error=>{startupError=error.message;});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
  let port;for(let n=0;n<300;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{if(chrome.exitCode!==null)break;await delay(100);}}assert.ok(port,'Chrome startup: '+startupError);
  const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let seq=0;const pending=new Map();ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const task=pending.get(m.id);pending.delete(m.id);m.error?task.reject(Error(JSON.stringify(m.error))):task.resolve(m.result);}};
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate('Boolean('+expression+')'))return;await delay(70);}throw Error('UI timeout '+expression+'\n'+await evaluate('document.body.innerText'));};
  const tap=async selector=>{await delay(130);const rect=await evaluate(`(async()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)throw Error('Missing element');b.scrollIntoView({block:'center',behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...rect});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...rect});await delay(45);};
  const tapText=async text=>{await evaluate(`(()=>{document.getElementById('fixture-action')?.removeAttribute('id');const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&b.getClientRects().length);if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.id='fixture-action';})()`);await tap('#fixture-action');};
  const fill=async(selector,value)=>{await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const set=Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await delay(30);};
  const assertRegistrationHeader=async()=>{
    assert.equal(await evaluate("!document.querySelector('.mb-home-portal-shortcut') && !document.querySelector('.mb-home-account-trigger')"),true,'Registration must hide both login shortcuts and the registration trigger');
    assert.equal(await evaluate("document.querySelectorAll('.mb-home-account-actions > button').length"),1,'The existing close control remains available');
  };
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setCacheDisabled',{cacheDisabled:true});await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});

  const phase=process.env.MB_THEME_PHASE||'after',out='.audit-guided/mobile-theme';await fs.mkdir(out,{recursive:true});
  const screenshot=async(name)=>{await evaluate('document.fonts.ready');await delay(200);await fs.writeFile(out+'/'+phase+'-'+name+'.png',Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));};
  const probe=()=>evaluate("(()=>{const sels=['.mb-application','.mb-topbar','.mb-home-hero','.mb-home-selector','.mb-home-account-trigger','.mb-registration-fields input'];return sels.map(s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect(),c=getComputedStyle(e);return {s,x:r.x,y:r.y,w:r.width,h:r.height,color:c.color,bg:c.backgroundColor,border:c.borderColor,font:c.fontSize,display:c.display};});})()");
  const results=[];
  // Reproduce the user's Chrome desktop-site -> installed Android PWA sequence
  // with the production HTML helper, actual React homepage and isolated API data.
  const desktopUA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36';
  const mobileUA='Mozilla/5.0 (Linux; Android 12; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36';
  const checkPresentation=async({width,physicalWidth=width,ua=desktopUA,touch,installed,mode})=>{
    const height=Math.round(844*width/physicalWidth);
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,screenWidth:physicalWidth,screenHeight:844,deviceScaleFactor:1,mobile:touch});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:touch});
    await cdp('Emulation.setUserAgentOverride',{userAgent:ua});
    const {identifier}=await cdp('Page.addScriptToEvaluateOnNewDocument',{source:
      `(()=>{const native=window.matchMedia.bind(window);window.matchMedia=(q)=>q==='(display-mode: standalone)'&&${installed}?{matches:true,addEventListener(){},removeEventListener(){}}:native(q);})()`});
    try {
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&lang=ka&eventbuttons&presentation'});
      await wait("document.querySelector('.mb-home-selector')&&document.documentElement.dataset.mbPresentation");
      await delay(250);
      const layout=await evaluate(`(()=>{const root=document.documentElement,app=document.querySelector('.mb-application'),frame=document.querySelector('.mb-site-frame'),css=getComputedStyle(frame),r=frame.getBoundingClientRect();return {mode:root.dataset.mbPresentation,innerWidth,screenWidth:screen.width,viewport:document.querySelector('meta[name=viewport]').content,media:document.getElementById('mb-desktop-styles').media,bg:css.backgroundColor,art:css.backgroundImage,frameWidth:r.width,rootZoom:Number(getComputedStyle(root).zoom),frameScrollWidth:frame.scrollWidth,frameClientWidth:frame.clientWidth,appBg:getComputedStyle(app).backgroundColor};})()`);
      assert.equal(layout.mode,mode,JSON.stringify(layout));
      if(mode==='desktop'){
        assert.equal(layout.media,'(min-width: 980px)');assert.ok(['rgb(244, 247, 245)','rgb(255, 255, 255)'].includes(layout.bg),JSON.stringify(layout));assert.equal(layout.appBg,'rgb(244, 247, 245)');assert.ok(layout.frameWidth>=980);
      }else{
        assert.equal(layout.media,'not all');assert.equal(layout.appBg,'rgb(28, 62, 96)');assert.match(layout.art,/mobile-blue-gold\.svg/);
        if(physicalWidth<980){
          assert.ok(Math.abs(layout.innerWidth/layout.rootZoom-physicalWidth)<=2,'effective mobile viewport equals physical device: '+JSON.stringify(layout));
          assert.ok(Math.abs(layout.frameWidth-layout.innerWidth)<=2,JSON.stringify(layout));
          assert.ok(layout.frameScrollWidth<=layout.frameClientWidth+2,'no horizontal overflow: '+JSON.stringify(layout));
        }
      }
      console.log('Presentation isolation:',JSON.stringify({installed,touch,layout}));
      await screenshot('presentation-'+mode+'-'+width+'-'+physicalWidth+'-'+installed);
      if(mode==='mobile'){
        // The city picker was already correct on the reported physical phone.
        // Professions must use the same full-width modal, even at raw 980px.
        await tap('.mb-home-controls button[aria-haspopup=dialog]');
        await wait("document.querySelector('.mb-city-dialog')");
        const city=await evaluate("(()=>{const r=document.querySelector('.mb-city-dialog').getBoundingClientRect();return {x:r.x,width:r.width,height:r.height};})()");
        await tap('.mb-city-dialog button[aria-label]');
        await wait("!document.querySelector('.mb-city-dialog')");
        await tap('.mb-home-controls button[aria-haspopup=listbox]');
        await wait("document.querySelector('.mb-profession-dialog [role=option]')");
        const profession=await evaluate(`(()=>{const el=document.querySelector('.mb-profession-dialog'),r=el.getBoundingClientRect(),header=el.firstElementChild,list=el.querySelector('[role=listbox]'),row=[...list.querySelectorAll('[role=option]')].find(b=>b.textContent.includes('ელექტრიკოსი')),label=row.querySelector('span:not([aria-hidden])'),range=document.createRange();range.selectNodeContents(label);return {x:r.x,width:r.width,height:r.height,modal:el.getAttribute('aria-modal'),header:getComputedStyle(header).display,position:getComputedStyle(el).position,listWidth:list.clientWidth,labelWidth:label.clientWidth,lines:range.getClientRects().length,overflow:el.scrollWidth-el.clientWidth};})()`);
        assert.equal(profession.modal,'true','Profession picker must expose an actual mobile modal: '+JSON.stringify(profession));
        assert.equal(profession.position,'fixed');assert.notEqual(profession.header,'none');
        assert.ok(Math.abs(profession.width-city.width)<=2&&Math.abs(profession.x-city.x)<=2&&profession.height>=city.height*0.95&&profession.height<=city.height*1.05,JSON.stringify({city,profession}));
        assert.ok(profession.labelWidth>=100&&profession.lines===1&&profession.overflow<=1,'ordinary profession stays legible: '+JSON.stringify(profession));
        await screenshot('presentation-profession-'+width+'-'+physicalWidth+'-'+installed);
        const scroll=await evaluate(`(()=>{const list=document.querySelector('.mb-profession-dialog [role=listbox]'),last=list.lastElementChild;list.scrollTop=list.scrollHeight;const a=list.getBoundingClientRect(),b=last.getBoundingClientRect();return {count:list.querySelectorAll('[role=option]').length,scroll:list.scrollTop,visible:b.top>=a.top-1&&b.bottom<=a.bottom+2};})()`);
        assert.equal(scroll.count,32);assert.ok(scroll.scroll>0&&scroll.visible,'32 specific professions scroll correctly: '+JSON.stringify(scroll));
        await fill('.mb-profession-dialog input[type=search]','ელექტრიკოსი');
        await wait("document.querySelectorAll('.mb-profession-dialog [role=option]').length===1");
        await tap('.mb-profession-dialog button[aria-label]');
        await wait("!document.querySelector('.mb-profession-dialog')");
        console.log('PASS: city and profession mobile modal parity, full-width, search and close',physicalWidth,width);
      }else{
        await tap('.mb-home-controls button[aria-haspopup=listbox]');
        await wait("document.querySelector('.mb-profession-dialog [role=option]')");
        const desktopPicker=await evaluate("(()=>{const p=document.querySelector('.mb-profession-dialog');return {modal:p.getAttribute('aria-modal'),cols:getComputedStyle(p.querySelector('[role=listbox]')).gridTemplateColumns.split(' ').length};})()");
        assert.equal(desktopPicker.modal,null);assert.equal(desktopPicker.cols,3);
        await tap('.mb-profession-dialog button[aria-label]');
        await wait("!document.querySelector('.mb-profession-dialog')");
      }
      if(installed&&mode==='mobile'){
        await tap('.mb-mobile-menu-button');
        assert.equal(await evaluate("document.querySelector('.mb-home').dataset.mobileHomeView"),'menu');
        await tap('.mb-mobile-menu-button');
        await tap('[data-category=craftsmen]');await wait("document.querySelector('[data-mobile-home-view=craftsmen]')");await tap('.mb-home-register-trigger');
        await wait("document.querySelector('.mb-registration-fields input')");
        assert.equal(await evaluate("document.documentElement.dataset.mbPresentation"),'mobile');
        assert.ok(await evaluate("(()=>{const frame=document.querySelector('.mb-site-frame');return frame.scrollWidth<=frame.clientWidth+2;})()"),'registration fits installed canvas');
        await screenshot('presentation-registration-'+width+'-'+physicalWidth);
        if(width===980&&physicalWidth===390){
          await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&lang=ka&eventbuttons&presentation'});
          await wait("document.querySelector('.mb-home-controls button[aria-haspopup=listbox]')");
          await tap('.mb-home-controls button[aria-haspopup=dialog]');
          await wait("document.querySelectorAll('.mb-city-options button').length===1");
          await tap('.mb-city-options button:first-child');
          await tap('.mb-home-controls button[aria-haspopup=listbox]');
          await wait("document.querySelectorAll('.mb-profession-dialog [role=option]').length===32");
          await tap('.mb-profession-dialog [role=option]:first-child');
          await wait("document.querySelector('[data-screen=results]')");
          await wait("window.__requests.some(r=>r.p==='/search')");
          await tap('[data-screen=results] button[aria-haspopup=listbox]');
          await wait("document.querySelector('.mb-profession-dialog[aria-modal=true]')");
          assert.ok(await evaluate("Math.abs(document.querySelector('.mb-profession-dialog').getBoundingClientRect().width-innerWidth)<=2"),'results filtering keeps a fullscreen picker');
          await tap('.mb-profession-dialog button[aria-label]');
          await wait("!document.querySelector('.mb-profession-dialog')");
          console.log('PASS: actual city/profession selection opens search results; results filter also fullscreen');
        }
      }
    } finally{await cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier});}
  };
  await checkPresentation({width:390,ua:mobileUA,touch:true,installed:false,mode:'mobile'});
  await checkPresentation({width:390,ua:desktopUA,touch:true,installed:false,mode:'desktop'});
  await checkPresentation({width:390,ua:desktopUA,touch:true,installed:true,mode:'mobile'});
  for(const physicalWidth of [320,390,430])await checkPresentation({width:980,physicalWidth,ua:desktopUA,touch:true,installed:true,mode:'mobile'});
  await checkPresentation({width:980,touch:false,installed:false,mode:'desktop'});
  await checkPresentation({width:1440,touch:false,installed:false,mode:'desktop'});
  await cdp('Emulation.setUserAgentOverride',{userAgent:desktopUA});

  if(!process.env.MB_THEME_PRESENTATION_ONLY){
  const paint=async(selector,bg,fg)=>{await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});await wait('document.querySelector('+JSON.stringify(selector)+')');const c=await evaluate('(()=>{const s=getComputedStyle(document.querySelector('+JSON.stringify(selector)+'));return {bg:s.backgroundColor,fg:s.color,shadow:s.boxShadow};})()');assert.equal(c.bg,bg,selector+' background');assert.equal(c.fg,fg,selector+' text');return c;};
  if(!process.env.MB_THEME_VIEWS_ONLY)for(const [width,height] of [[390,844],[1366,768]]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
    for(const screen of ['main','wizard']){
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen='+screen+'&lang=ka'});await wait(screen==='main'?"document.querySelector('.mb-home-selector')":"document.querySelector('.mb-registration-fields input')");await delay(400);
      if(phase==='after'&&screen==='main'){
        await wait(`(()=>{const logo=document.querySelector('.mb-brand-logo'),banks=[...document.querySelectorAll('.mb-bank-banner img')];return logo?.complete&&logo.naturalWidth===192&&banks.length===4&&banks.every(i=>i.complete&&i.naturalWidth>0&&i.currentSrc.endsWith('.webp'));})()`);
        assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('.mb-bank-banner img'), i=>i.naturalWidth)`),[576,168,120,96]);
        if(width<980){await tap('[data-category=craftsmen]');await wait("document.querySelector('[data-mobile-home-view=craftsmen]')");}
        const register=await paint('.mb-home-register-trigger','rgb(22, 101, 52)','rgb(255, 255, 255)');assert.match(register.shadow,/inset.*inset/,'Registration is visibly raised');
        await paint('.mb-home-login-trigger','rgb(125, 211, 252)','rgb(12, 54, 86)');
        if(width<980){await tap('.mb-category-back');await wait("document.querySelector('[data-category-home=true]')");}
        if(width>=980)await paint('.mb-home-login-color','rgb(125, 211, 252)','rgb(12, 54, 86)');
      }
      await screenshot(screen+'-'+width);const metrics=await probe();results.push({width,height,screen,metrics});
      if(phase==='after'&&width<980){
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.mb-application')).backgroundColor"),'rgb(28, 62, 96)');
        if(screen==='wizard')assert.equal(await evaluate("getComputedStyle(document.querySelector('.mb-registration-fields .relative > button')).backgroundColor"),'rgb(229, 240, 248)','Password visibility control uses the mobile button palette');
        if(screen==='main'){
          assert.match(await evaluate("getComputedStyle(document.querySelector('.mb-site-frame')).backgroundImage"),/mobile-blue-gold\.svg/,'Decorative mobile artwork is loaded');
          const layout=await evaluate("(()=>{const b=[...document.querySelectorAll('.mb-home-selector')].map(e=>{const r=e.getBoundingClientRect();return {y:r.y,x:r.x,w:r.width,h:r.height};}),cta=document.querySelector('.mb-home-register-trigger');return {b,cta:!!cta?.getClientRects().length,scroll:document.querySelector('.mb-screen-viewport').scrollHeight,client:document.querySelector('.mb-screen-viewport').clientHeight};})()");
          assert.equal(layout.b[0].y,layout.b[1].y,'Selectors share a row');assert.ok(Math.abs(layout.b[0].w-layout.b[1].w)<=1);assert.equal(layout.cta,false,'Old registration button is hidden on category landing');assert.ok(layout.scroll<=layout.client+1,JSON.stringify(layout));
          await tap('.mb-mobile-menu-button');assert.equal(await evaluate("!!document.querySelector('.mb-home-register-trigger')?.getClientRects().length"),false,'No duplicate register entry in menu');await screenshot('menu-'+width);await tap('.mb-mobile-menu-button');await tap('[data-category=craftsmen]');await wait("document.querySelector('[data-mobile-home-view=craftsmen]')");await tap('.mb-home-register-trigger');await wait("document.querySelector('.mb-registration-fields input')");
        }
      }
    }
  }
  if(phase==='after'){
    let before;try{before=JSON.parse(await fs.readFile(out+'/before-metrics.json','utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
    if(before&&results.length){
      const geometry=rows=>rows.filter(r=>r.screen==='main'&&r.width>=980).map(r=>({width:r.width,height:r.height,screen:r.screen,metrics:r.metrics.map(m=>m&&({s:m.s,x:m.x,y:m.y,w:m.w,h:m.h,font:m.font,display:m.display}))}));
      assert.deepEqual(geometry(results),geometry(before),'Desktop preserves existing control bounds and text sizes');

      // Desktop action colors intentionally change, while tested dimensions stay identical.
    }else if(results.length)assert.equal(results.find(r=>r.width===1366&&r.screen==='main').metrics[0].bg,'rgb(244, 247, 245)','Desktop retains its existing palette');
    for(const [width,height] of [[980,600],[1036,606],[1366,768],[1920,1080]])for(const lang of ['ka','ru','en']){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&lang='+lang});await wait("document.querySelector('.mb-home-details-container')");await evaluate('document.fonts.ready');await delay(150);
      const boxes=await evaluate("(()=>{const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right};};return {search:rect('.mb-home-search'),details:rect('.mb-home-details-container'),footer:rect('.mb-home > .mb-home-information'),last:rect('.mb-home-search > details'),horizontal:document.querySelector('.mb-screen-viewport').scrollWidth-document.querySelector('.mb-screen-viewport').clientWidth};})()");
      assert.ok(boxes.search.bottom<=boxes.details.top+1,JSON.stringify({width,height,lang,boxes}));assert.ok(boxes.last.bottom<=boxes.details.top+1,'Search content must not cover lower-left text');assert.ok(boxes.details.bottom<=boxes.footer.top+1,'About and footer text do not overlap');assert.ok(boxes.horizontal<=1,'No horizontal overflow');
    }
    console.log('PASS: desktop search, about and footer do not overlap at four sizes in three languages');
    for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[430,932,'en']]){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&eventbuttons=1&featured=1&rotate=1&lang='+lang});
      await wait("document.querySelectorAll('.mb-category-card').length===3");
      assert.equal(await evaluate("document.querySelectorAll('.mb-home-featured-card').length"),0,'Featured profiles are moved into the craftsmen section');
      await tap('[data-category=craftsmen]');await wait("document.querySelectorAll('.mb-home-featured-card').length===6");
      assert.equal(await evaluate("document.querySelector('.mb-mobile-home-top15 h2')"),null,'No extra TOP15 heading');
      const layout=await evaluate(`(()=>{const p=document.querySelector('.mb-screen-viewport'),cards=[...document.querySelectorAll('.mb-home-featured-card')],login=document.querySelector('.mb-home-login-trigger'),reg=document.querySelector('.mb-home-register-trigger');return {overflow:p.scrollWidth-p.clientWidth,cards:cards.map(c=>c.getBoundingClientRect().toJSON()),login:login.getBoundingClientRect().height,reg:reg.getBoundingClientRect().height};})()`);
      assert.ok(layout.overflow<=1&&layout.login>=44&&layout.reg>=44,JSON.stringify(layout));
      assert.ok(layout.cards.every(c=>c.width>0&&c.height>=36));
      await screenshot('featured-'+width+'-'+lang);
      await wait("Number(document.querySelector('.mb-home-featured-card')?.textContent.match(/Master (\\d+)/)?.[1])>=6");
      await tap('.mb-home-login-trigger');await wait("document.querySelector('.mb-home-account-login input[type=password]')");
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&eventbuttons=1&featured=1&lang='+lang});
      await wait("document.querySelectorAll('.mb-category-card').length===3");await tap('[data-category=craftsmen]');
      await wait("document.querySelector('[data-mobile-home-view=craftsmen]')");await tap('.mb-category-back');await wait("document.querySelector('[data-category-home=true]')");
    }
    console.log('PASS: Craftsman photo opens search, registration, login and six rotating featured profiles; back restores three categories');
    const steelUtensils=await evaluate(`fetch('/images/home-restaurant-place-setting.svg?v=2').then(r=>r.text()).then(svg=>[...new DOMParser().parseFromString(svg,'image/svg+xml').querySelectorAll('[data-utensil]')].map(e=>[e.getAttribute('data-utensil'),e.getAttribute('fill'),e.getAttribute('transform').includes('scale(1.16)')]))`);
    assert.deepEqual(steelUtensils,[['fork','url(#steel)',true],['knife','url(#steel)',true]]);
    for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[430,932,'en'],[980,600,'ru'],[1036,606,'en'],[1366,768,'ka'],[1920,1080,'en']]){
      const mobile=width<980;
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
      await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&lang='+lang+'&size='+width});
      await wait("document.querySelector('[data-testid=home-events]')&&document.querySelector('.mb-restaurant-link')");
      await evaluate('document.fonts.ready');await delay(100);
      const art=await evaluate(`(()=>{const inspect=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),css=getComputedStyle(e);
        return {width:r.width,height:r.height,left:r.left,art:css.backgroundImage,color:css.color,shadow:css.textShadow,font:parseFloat(css.fontSize),overflows:e.scrollWidth>e.clientWidth+1};};
        return {events:inspect('[data-testid=home-events]'),restaurant:inspect('.mb-restaurant-link')};})()`);
      if(mobile){
        await wait("document.querySelectorAll('.mb-category-card').length===3 && [...document.querySelectorAll('.mb-category-card img')].every(i=>i.complete&&i.naturalWidth>0)");
        const photos=await evaluate(`(()=>{const cards=[...document.querySelectorAll('.mb-category-card')];return cards.map(c=>{const r=c.getBoundingClientRect(),img=c.querySelector('img');return {kind:c.dataset.category,rect:r.toJSON(),src:img.currentSrc,overflow:c.scrollWidth-c.clientWidth};});})()`);
        assert.deepEqual(photos.map(x=>x.kind),['craftsmen','restaurants','events']);
        assert.ok(photos.every(x=>Math.abs(x.rect.width-photos[0].rect.width)<=1&&Math.abs(x.rect.height-photos[0].rect.height)<=1&&Math.abs(x.rect.top-photos[0].rect.top)<=1&&x.overflow<=1&&x.src.endsWith(x.kind==='events'?'/home-holiday-rentals.svg':'/'+x.kind+'.webp')),JSON.stringify(photos));
        assert.ok(photos[0].rect.right<=photos[1].rect.left&&photos[1].rect.right<=photos[2].rect.left);
        await evaluate("document.querySelector('[data-testid=home-events]').scrollIntoView({block:'center',behavior:'instant'})");
        await screenshot('home-buttons-'+width+'-'+lang);
        await tap('[data-testid=home-events]');await wait("document.querySelector('[data-screen=events]')");
        await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&lang='+lang+'&size='+width+'&return=1'});
        await wait("document.querySelector('.mb-restaurant-link')");await tap('.mb-restaurant-link');await wait("document.querySelector('[data-screen=restaurants]')");
      }else{
        assert.ok(Math.abs(art.events.width-art.restaurant.width)<1&&Math.abs(art.events.height-art.restaurant.height)<1,JSON.stringify({width,lang,art}));
        assert.ok(art.events.height>=52&&!art.events.overflows&&!art.restaurant.overflows,JSON.stringify({width,lang,art}));
        assert.match(art.events.art,/home-holiday-rentals/);assert.match(art.restaurant.art,/home-restaurant-place-setting\.svg\?v=2/);
        assert.match(art.restaurant.art,/home-restaurant-wood/);
        assert.equal(art.events.color,'rgb(255, 220, 133)');assert.equal(art.events.font,17);assert.notEqual(art.events.shadow,'none');
        assert.equal(await evaluate("document.querySelector('.mb-home-business-entry').getBoundingClientRect().bottom<=document.querySelector('.mb-desktop-promotion').getBoundingClientRect().top"),true,'Business entry precedes promotion on desktop');
        const boxes=await evaluate(`(()=>{const r=s=>document.querySelector(s).getBoundingClientRect().toJSON();return {hero:r('.mb-home-hero'),header:r('.mb-home-intro h1'),controls:r('.mb-home-controls'),entry:r('.mb-home-business-entry'),promotion:r('.mb-desktop-promotion')};})()`);
        assert.ok(boxes.header.top>=boxes.hero.top-1&&boxes.controls.bottom<=boxes.hero.bottom+1&&boxes.hero.bottom<=boxes.entry.top+1,JSON.stringify({width,lang,boxes}));
        await evaluate("document.querySelector('[data-testid=home-events]').scrollIntoView({block:'center',behavior:'instant'})");
        await screenshot('desktop-home-buttons-'+width+'-'+lang);
        await tap('[data-testid=home-events]');await wait("document.querySelector('[data-screen=events]')");
        await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&lang='+lang+'&size='+width+'&return=1'});
        await wait("document.querySelector('.mb-restaurant-link')");await tap('.mb-restaurant-link');await wait("document.querySelector('[data-screen=restaurants]')");
      }
    }
    console.log('PASS: matching home buttons, localized artwork and navigation on mobile and desktop');
    // The banner is a literal, live homepage text view only on mobile; no HTML or links are created.
    for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[430,932,'en'],[1366,768,'ka']]){
      const text='Master Boy — განცხადება <img src=x onerror=alert(1)>\n'+'გამარჯობა '.repeat(8);
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});
      await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&lang='+lang+'&banner='+encodeURIComponent(text)});
      await wait("document.querySelector('[data-testid=home-events]')");
      if(width<980){
        await wait("document.querySelector('[data-testid=mobile-retro-banner] .mb-retro-tv-screen p')?.textContent.includes('Master Boy')");
        const state=await evaluate(`(()=>{const b=document.querySelector('[data-testid=mobile-retro-banner]'),p=b.querySelector('p'),event=document.querySelector('[data-testid=home-events]'),r=b.getBoundingClientRect(),e=event.getBoundingClientRect();return {text:p.textContent,children:p.children.length,top:r.top,eventBottom:e.bottom,width:r.width,overflow:b.scrollWidth>b.clientWidth,screen:p.scrollHeight>p.clientHeight};})()`);
        assert.equal(state.text,text);assert.equal(state.children,0);assert.ok(state.top>=state.eventBottom-1&&state.width<=width&&!state.overflow&&!state.screen,JSON.stringify(state));
        await screenshot('retro-banner-'+width+'-'+lang);
        await tap('.mb-mobile-menu-button');assert.equal(await evaluate("!!document.querySelector('[data-testid=mobile-retro-banner]')"),false);
      }else{assert.equal(await evaluate("!!document.querySelector('[data-testid=mobile-retro-banner]')"),false);assert.equal(await evaluate("window.__requests.some(r=>r.p==='/public/external-banner')"),false);}
    }
    console.log('PASS: mobile retro banner below Events, exact plain text, line wrap, desktop and menu isolation');
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:864,deviceScaleFactor:1,mobile:true});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
    await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&featured=1&lang=ka&banner='+encodeURIComponent('Master Boy-ის სიახლეები')});
    await wait("document.querySelector('[data-testid=mobile-retro-banner] .mb-retro-tv-screen p')?.textContent==='Master Boy-ის სიახლეები' && document.querySelectorAll('.mb-category-card').length===3");
    const tvPlacement=await evaluate(`(()=>{const b=document.querySelector('[data-testid=mobile-retro-banner]').getBoundingClientRect(),e=document.querySelector('[data-testid=home-events]').getBoundingClientRect();return {top:b.top,bottom:b.bottom,eventBottom:e.bottom,height:innerHeight};})()`);
    assert.ok(tvPlacement.top>=tvPlacement.eventBottom-1&&tvPlacement.bottom<=tvPlacement.height+1,JSON.stringify(tvPlacement));
    await screenshot('retro-banner-featured-390-ka');
    console.log('PASS: screenshot-like phone layout with three category photographs and full TV frame in viewport');
    // Compact only the resting mobile homepage; preserve the TV and all three category cards.
    for(const [width,height,lang] of [[320,568,'ka'],[320,568,'ru'],[320,568,'en'],[360,640,'ka'],[360,740,'ka'],[390,720,'ka'],[390,780,'ka'],[390,844,'ru'],[430,932,'en']]){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
      await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
      const banner='დარეგისტრირდით, უფასოა!';
      await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&featured=1&lang='+lang+'&banner='+encodeURIComponent(banner)});
      await wait("document.querySelectorAll('.mb-category-card').length===3 && document.querySelector('[data-testid=mobile-retro-banner] p')?.textContent.includes('უფასოა')");
      await evaluate('document.fonts.ready');
      const fit=await evaluate(`(()=>{const v=document.querySelector('.mb-screen-viewport'),sels=['.mb-home-hero','.mb-jarvis-mobile-launcher','.mb-category-directory','.mb-mobile-retro-banner'],boxes=sels.map(s=>document.querySelector(s).getBoundingClientRect().toJSON()),b=document.querySelector('[data-testid=mobile-retro-banner]'),p=b.querySelector('p');return {viewport:v.getBoundingClientRect().toJSON(),scroll:v.scrollHeight,client:v.clientHeight,horizontal:v.scrollWidth>v.clientWidth+1,boxes,buttonHeights:[...document.querySelectorAll('.mb-home-selector,.mb-jarvis-mobile-launcher,.mb-category-card')].map(e=>e.getBoundingClientRect().height),text:p.textContent,textClipped:p.scrollHeight>p.clientHeight+1};})()`);
      assert.ok(fit.scroll<=fit.client+1&&!fit.horizontal&&!fit.textClipped&&fit.text===banner,JSON.stringify({width,height,lang,fit}));
      assert.ok(fit.boxes.every((b,i)=>b.bottom<=fit.viewport.bottom+1&&(i===0||b.top>=fit.boxes[i-1].bottom-1))&&fit.buttonHeights.every(h=>h>=44),JSON.stringify({width,height,lang,fit}));
      await screenshot('compact-home-'+width+'-'+height+'-'+lang);
    }
    console.log('PASS: 320x568 through 430x932, complete mobile homepage including three category cards and TV with no scroll; 44px touch targets');
    // Tiny screens or long messages must still remain naturally scrollable rather than be clipped.
    await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
    const longBanner='გამარჯობა '.repeat(23).trim();
    await cdp('Page.navigate',{url:origin+'/__theme-ui?eventbuttons=1&featured=1&lang=ka&banner='+encodeURIComponent(longBanner)});
    await wait("document.querySelectorAll('.mb-category-card').length===3 && document.querySelector('[data-testid=mobile-retro-banner] p')?.textContent.length>200");
    await evaluate("document.querySelector('[data-testid=mobile-retro-banner]').scrollIntoView({block:'end',behavior:'instant'})");
    const small=await evaluate(`(()=>{const v=document.querySelector('.mb-screen-viewport'),b=document.querySelector('[data-testid=mobile-retro-banner]'),p=b.querySelector('p');return {bottom:b.getBoundingClientRect().bottom,viewport:v.getBoundingClientRect().bottom,scroll:v.scrollTop,text:p.textContent,clipped:p.scrollHeight>p.clientHeight+1};})()`);
    assert.ok(small.bottom<=small.viewport+1&&!small.clipped&&small.text===longBanner,JSON.stringify(small));
    console.log('PASS: extremely short phone or long message remains reachable without clipping');



    // Empty results are distinct from request failure; only a deliberate user action changes the city.
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
    await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&lang=ka&emptysearch=1'});
    await wait("document.querySelector('.mb-home-controls button[aria-haspopup=dialog]')");
    await tap('.mb-home-controls button[aria-haspopup=dialog]');await wait("document.querySelectorAll('.mb-city-options button').length===2");
    await tap('.mb-city-options button:first-child');
    await tap('.mb-home-controls button[aria-haspopup=listbox]');await wait("document.querySelectorAll('.mb-profession-dialog [role=option]').length===2");
    await tap('.mb-profession-dialog [role=option]:first-child');
    await wait("document.querySelector('[data-empty-craftsman-search]')");
    assert.equal(await evaluate("document.querySelectorAll('.mb-craftsman-card').length"),0);
    assert.equal(await evaluate("document.querySelector('[data-empty-craftsman-search] button')"),null);
    await evaluate("(()=>{const s=document.querySelector('[data-empty-craftsman-search] select');s.value='other-city';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
    const otherButton='Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("#16"))';
    await wait(otherButton);
    await evaluate(otherButton+'.click()');
    await wait("document.querySelectorAll('.mb-craftsman-card').length===1");
    assert.equal(await evaluate("document.querySelector('.mb-results-filters select').value"),'other-city');
    console.log('PASS: honest empty-search notice and user-selected specific alternative city preserve profession and show actual fixture results only');


    for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[1366,768,'en']]){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?view=detail&lang='+lang});await wait("document.querySelector('.mb-craftsman-photo img')?.complete");
      const photo=await evaluate("(()=>{const box=document.querySelector('.mb-craftsman-photo'),img=box.querySelector('img'),r=box.getBoundingClientRect();return {h:r.height,w:r.width,fit:getComputedStyle(img).objectFit,loaded:img.naturalWidth>0,overflow:box.scrollWidth-box.clientWidth};})()");
      assert.equal(photo.h,width>=640?160:128);assert.equal(photo.fit,'contain');assert.ok(photo.loaded&&photo.overflow<=1,JSON.stringify(photo));await screenshot('compact-profile-'+width);
    }
    console.log('PASS: compact profile photos fit without cropping on phone and desktop');
    const contrastAudit=async(label)=>{
      const report=await evaluate(`(()=>{
        const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
        const rgba=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);};
        const over=(f,b)=>f.slice(0,3).map((v,i)=>v*f[3]+b[i]*(1-f[3]));
        const lum=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
        const failures=[];let checked=0;
        for(const el of document.querySelectorAll('.mb-application *, .mb-public-jarvis-dialog *')){
          if(el.closest('svg,button:disabled,[hidden]')||![...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||!el.getClientRects().length)continue;
          const style=getComputedStyle(el);if(style.visibility==='hidden')continue;
          const parents=[];for(let p=el;p;p=p.parentElement)parents.unshift(p);let bg=[255,255,255];for(const p of parents)bg=over(rgba(getComputedStyle(p).backgroundColor),bg);
          const fg=over(rgba(style.color),bg),a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);checked++;
          if(ratio<4.5)failures.push({text:el.textContent.trim().slice(0,60),color:style.color,bg,ratio:+ratio.toFixed(2),class:el.className});
        }return {checked,failures};})()`);
      assert.ok(report.checked>0,label+' has text');assert.deepEqual(report.failures,[],label+' contrast: '+JSON.stringify(report.failures));
    };
    if(!process.env.MB_THEME_VIEWS_ONLY)for(const [width,height] of [[320,568],[360,640],[390,844],[430,932]])for(const lang of ['ka','ru','en']){
      await cdp('Network.setUserAgentOverride',{userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',platform:'Linux armv8l'});
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen=main&lang='+lang});await wait("document.querySelector('[data-category=craftsmen]')");await delay(150);
      const geometry=await evaluate("(()=>{const els=[...document.querySelectorAll('.mb-home-selector')].map(e=>e.getBoundingClientRect());const p=document.querySelector('.mb-screen-viewport');return {same:Math.abs(els[0].y-els[1].y)<1,equal:Math.abs(els[0].width-els[1].width)<1,scroll:p.scrollHeight-p.clientHeight,horizontal:p.scrollWidth-p.clientWidth};})()");
      assert.ok(geometry.same&&geometry.equal&&geometry.scroll<=1&&geometry.horizontal<=1,JSON.stringify({width,height,lang,geometry}));await contrastAudit('home '+width+' '+lang);
      await tap('.mb-mobile-menu-button');await contrastAudit('menu '+width+' '+lang);await tap('.mb-mobile-menu-button');
      await tap('[data-category=craftsmen]');await wait("document.querySelector('[data-mobile-home-view=craftsmen]')");
      await contrastAudit('craftsmen category '+width+' '+lang);
      assert.ok(await evaluate("[...document.querySelectorAll('.mb-home-account-actions > button')].every(b=>b.getClientRects().length&&b.getBoundingClientRect().height>=44)"),'Both craftsman actions remain accessible');
      await tap('.mb-category-back');await wait("document.querySelector('[data-category-home=true]')");
      await tap('.mb-home-controls button[aria-haspopup=dialog]');await wait("document.querySelector('.mb-city-dialog')");await contrastAudit('city picker');await tap('.mb-city-dialog button[aria-label]');
      await tap('.mb-home-controls button[aria-haspopup=listbox]');await wait("document.querySelector('.mb-profession-dialog')");await contrastAudit('profession picker');await tap('.mb-profession-dialog [role=option]:last-child');
      assert.equal(await evaluate("(()=>{const e=document.querySelector('.mb-home-controls button[aria-haspopup=listbox]');return e.getAttribute('aria-label').includes(e.querySelector('span:not([aria-hidden])').textContent);})()"),true,'Full selected profession remains in the accessible name');
      if(width===390&&lang==='ka'){
        await tap('.mb-jarvis-mobile-launcher');await wait("document.querySelector('.mb-public-jarvis-dialog[open]')");await fill('.mb-public-jarvis-dialog textarea','Synthetic public question');await wait("!document.querySelector('.mb-public-jarvis-dialog button[type=submit]').disabled");await tap('.mb-public-jarvis-dialog button[type=submit]');await wait("document.body.innerText.includes('Synthetic public reply')");await contrastAudit('public Jarvis portal');await screenshot('public-chat-390');
      }
    }
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    for(const screen of ['login','wizard','tools','platform-info','financial-terms']){
      await cdp('Page.navigate',{url:origin+'/__theme-ui?screen='+screen+'&lang=ka'});await wait("document.querySelector('.mb-application button')");await delay(350);await contrastAudit(screen);
      if(screen==='wizard'){await tap('.mb-standard-registration-switch');await wait("document.querySelector('.mb-guided-registration')");await contrastAudit('guided registration');}
      if(screen==='tools')for(const tab of ['currency','calculator']){await tap('#tool-tab-'+tab);await delay(100);await contrastAudit('tools '+tab);}
    }
    for(const view of ['detail','craftsman','admin','superadmin','support','restaurant','staff']){
      await cdp('Page.navigate',{url:origin+'/__theme-ui?view='+view+'&lang=ka'});await wait("document.querySelector('.mb-application button')");await delay(500);
      if(view==='staff'){await tap('[aria-controls=staff-group-chat-panel]');await wait("document.body.innerText.includes('Synthetic staff reply')");}
      await contrastAudit(view);await screenshot(view+'-390');
      if(view==='detail')await paint('.mb-call-action','rgb(21, 128, 61)','rgb(255, 255, 255)');
      if(view==='craftsman'||view==='restaurant')await paint('.mb-logout-action','rgb(185, 28, 28)','rgb(255, 255, 255)');
      const buttons=await evaluate("[...document.querySelectorAll('.mb-application button')].filter(b=>b.getClientRects().length&&!b.classList.contains('bg-green-600!')&&!b.classList.contains('bg-black!')).map(b=>({label:b.textContent.slice(0,40),destructive:b.dataset.destructive==='true',emergency:['registration','purchase'].includes(b.dataset.emergencySwitch),call:b.classList.contains('mb-call-action'),logout:b.classList.contains('mb-logout-action'),section:b.dataset.cabinetSection,bg:getComputedStyle(b).backgroundColor,shadow:getComputedStyle(b).boxShadow}))");
      for(const b of buttons){assert.ok(b.emergency?b.bg==='rgb(185, 28, 28)':b.destructive?b.bg==='rgb(254, 226, 226)':b.call?b.bg==='rgb(21, 128, 61)':b.logout?b.bg==='rgb(185, 28, 28)':b.section?b.bg===(b.section==='parent'?'rgb(99, 53, 30)':'rgb(133, 69, 31)'):['rgb(229, 240, 248)','rgb(213, 232, 245)'].includes(b.bg),JSON.stringify({view,b}));assert.match(b.shadow,/inset/,'Raised highlight stays inside button bounds');}

      console.log('PASS: readable '+view+' preview');
      if(view==='superadmin'){
        const ids=await evaluate("[...document.querySelectorAll('button[id^=superadmin-][id$=-toggle]')].map(e=>e.id)");
        for(const id of ids){await evaluate('document.getElementById('+JSON.stringify(id)+')?.click()');await delay(150);await contrastAudit('superadmin '+id);}
      }
    }
    for(const [width,height] of [[390,844],[1366,768]])for(const lang of ['ka','ru','en']){
      await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
      await cdp('Page.navigate',{url:origin+'/__theme-ui?view=craftsman&lang='+lang});await wait("document.querySelector('[data-additional-professions] > button')");
      await tap('[data-additional-professions] > button');await wait("document.querySelector('[data-additional-professions] select option[value=fixture-long-prof]')");
      await evaluate("(()=>{const s=document.querySelector('[data-additional-professions] select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'fixture-long-prof');s.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await fill('[data-additional-professions] input[name=bankAccount]','GE29NB0000000101904917');
      assert.equal(await evaluate("document.querySelector('[data-additional-professions] select option[value=fixture-prof]')===null"),true,'Primary profession cannot be purchased again');
      assert.equal(await evaluate("document.querySelector('[data-additional-professions] button[type=submit]').disabled"),true,'Explicit payment terms required');
      await tap('[data-additional-professions] input[type=checkbox]');await wait("!document.querySelector('[data-additional-professions] button[type=submit]').disabled");
      await evaluate("document.querySelector('[data-additional-professions] button[type=submit]').click();document.querySelector('[data-additional-professions] button[type=submit]').click()");
      await wait("document.querySelector('[data-additional-professions] a[href*=bog_order]')");
      const writes=await evaluate("window.__requests.filter(r=>r.p==='/craftsmen/me/professions/pay')");assert.equal(writes.length,1);assert.equal(writes[0].body.professionId,'fixture-long-prof');assert.equal(writes[0].body.bankAccount,'GE29NB0000000101904917');
      assert.equal(await evaluate("document.querySelector('[data-additional-professions]').scrollWidth<=document.querySelector('[data-additional-professions]').clientWidth+1"),true,'No horizontal overflow');
      if(width<980)await contrastAudit('additional profession '+lang);
      if(width===390&&lang==='ka')await screenshot('additional-profession-390');
      await cdp('Page.navigate',{url:origin+'/__theme-ui?view=top15&secondary=1&lang='+lang});await wait("document.querySelector('select option[value=fixture-long-prof]')");
      assert.equal(await evaluate("document.querySelector('select').value"),'fixture-long-prof','Additional profession opens selected TOP 15 category');
      await wait("document.body.innerText.includes('10.00 GEL')");
    }
    console.log('PASS: additional-profession form, explicit terms, single-submit and selected paid TOP 15 category on mobile/desktop in three languages');
    console.log('PASS: three-language mobile search/menu/pickers, public Jarvis portal and every role cabinet retain readable contrast');
  }
  await fs.writeFile(out+'/'+phase+'-metrics.json',JSON.stringify(results,null,2));console.log('PASS: '+phase+' mobile previews and desktop reference captured'+(phase==='after'?'; same-row selectors, main registration entry, menu behavior and desktop control geometry verified':''));
  }
}finally{
  ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));
  const resolved=path.resolve(profile),root=path.resolve(os.tmpdir())+path.sep;if(!resolved.startsWith(root))throw Error('Unexpected profile cleanup path');
  await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
