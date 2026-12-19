// Synthetic loopback fixture. No actual login or production API. Exercise the built sandbox.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entryId=path.resolve('.cabinet-preview-test.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {CabinetPreviewGate} from '/src/cabinetPreview/CabinetPreviewGate.tsx';
import {AndroidFrame} from '/src/components/AndroidFrame.tsx';
import {TopAppBar} from '/src/components/TopAppBar.tsx';
import {Navbar} from '/src/components/Navbar.tsx';
const q=new URLSearchParams(location.search),role=q.get('role'),lang=q.get('lang')||'en';
localStorage.setItem('mb_browser_session','1');localStorage.setItem('test-session','real-session-must-stay');
const user={id:'real-fixture',phone:'DO-NOT-EXPOSE',roles:[role]};
if(q.get('real')==='1'){
 document.documentElement.lang=lang;localStorage.setItem('mb_lang',lang);
 const screen={SUPER_ADMIN:'superadmin',ADMIN:'admin',CRAFTSMAN:'dashboard',RESTAURANT_OWNER:'restaurant-cabinet'}[role];
 const boot=document.createElement('script');boot.type='application/json';boot.id='mb-public-page';boot.textContent=JSON.stringify({screen,language:lang});document.head.append(boot);
 const {api:fixture}=await import('/src/cabinetPreview/fixtures.ts');
 const now=new Date().toISOString();
 const extra={'/auth/me':user,'/restaurants/availability':{enabled:true},'/craftsmen/me/financial-terms':{accepted:true,required:false},'/admin/providers/ai/status':{configured:true,selectedProvider:'gemini',geminiConfigured:true,geminiModel:'fixture'},'/admin/payment/recipient-account':{},'/admin/config/lock':{locked:false},'/admin/bootstrap/status':{},'/config/backend':{},'/admin/listing/price':{amountMinor:1500,currency:'GEL'},'/admin/top15/offers':[],'/admin/card-colors/prices':[],'/admin/card-colors/reviews/craftsman':[],'/admin/providers/payment':[],'/admin/advertisements':[],'/admin/persistence/status':{databaseConfigured:true,databaseConnected:true,lastCheck:now},'/admin/agent':{enabled:true,rules:'',messages:[]},'/admin/admins':[],'/admin/site-presence':{total:0,mobile:0,desktop:0},'/admin/staff-chat/push':{unread:false}};
 const nativeFetch=window.fetch.bind(window);
 window.fetch=async(input,opts={})=>{
  const u=new URL(String(input instanceof Request?input.url:input),location.href);
  if(!u.pathname.startsWith('/api/v1/'))return nativeFetch(input,opts);
  const route=u.pathname.slice('/api/v1'.length);
  if(opts.method&&opts.method!=='GET')return Response.json({ok:true});
  if(route.includes('financial')&&route.includes('consent'))return Response.json({accepted:true,required:false});
  if(Object.hasOwn(extra,route))return Response.json(extra[route]);
  try{return Response.json(await fixture.request(route+u.search));}catch{return Response.json({message:'Synthetic route unavailable'},{status:404});}
 };
 const {default:App}=await import('/src/App.tsx');
 createRoot(document.getElementById('root')).render(<App/>);
}else{
 createRoot(document.getElementById('root')).render(<AndroidFrame><div className="mb-app-layout flex-1 flex flex-col justify-between overflow-hidden relative"><TopAppBar currentScreen="superadmin" lang={lang} onBack={()=>{}} onHome={()=>{}} currentUser={user} onOpenCraftsman={()=>{}} onLanguageChange={()=>{}}/><div className="mb-screen-viewport flex-1 flex flex-col overflow-y-auto scrollbar-thin" data-screen="superadmin"><CabinetPreviewGate user={user} lang={lang}><div id="own-cabinet">OWN CABINET</div></CabinetPreviewGate></div><Navbar lang={lang} currentTab="craftsman" onTabChange={()=>{}} currentUser={user}/></div></AndroidFrame>);
}
`;
let outbound=0;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
 name:'cabinet-preview-test',resolveId(id){if(id==='/__cabinet-preview.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},
 configureServer(server){
  server.middlewares.use('/cabinet-preview',async(req,res,next)=>{
    const name=(req.url||'').split('?')[0].replace(/^\//,'');
    if(!['cabinet-preview.js','cabinet-preview.css'].includes(name))return next();
    res.setHeader('Content-Type',name.endsWith('.js')?'application/javascript':'text/css');
    res.end(await fs.readFile(path.resolve('dist/cabinet-preview',name)));
  });
  server.middlewares.use('/api',(_req,res)=>{outbound++;res.statusCode=403;res.end('forbidden');});
  server.middlewares.use('/__cabinet-preview',async(req,res,next)=>{
    if(!['/',''].includes((req.url||'').split('?')[0]))return next();
    res.setHeader('Content-Type','text/html');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' ws:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
    res.end(await server.transformIndexHtml('/__cabinet-preview','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/__cabinet-preview.tsx"></script></body></html>'));
  });
 }
}]});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mb-cabinet-preview-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-site-isolation-trials','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
 let port;for(let i=0;i<300;i++){if(chrome.exitCode!==null)break;try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
 assert.ok(port,'Chrome startup');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j;});
 let seq=0;const pending=new Map(),requests=[];
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url);
 if(m.method==='Runtime.exceptionThrown')console.error('Preview exception:',JSON.stringify(m.params.exceptionDetails));
 if(m.method==='Log.entryAdded'&&m.params.entry.level==='error')console.error('Preview browser log:',m.params.entry.text);
 if(m.method==='Network.loadingFailed')console.error('Preview network failure:',JSON.stringify(m.params));if(m.id){const r=pending.get(m.id);pending.delete(m.id);if(m.error)r?.reject(Error(JSON.stringify(m.error)));else r?.resolve(m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async(expression,contextId)=>{const r=await cdp('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,...(contextId?{contextId}:{})});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async(expression,contextId)=>{for(let i=0;i<100;i++){if(await evaluate('Boolean('+expression+')',contextId))return;await delay(100);}throw Error('UI timeout: '+expression+' '+await evaluate('document.documentElement.outerHTML.slice(0,3000)',contextId)+' Requests: '+JSON.stringify(requests));};
 const click=async(selector,ctx)=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()',ctx);
 const reveal=async(selector,ctx)=>evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing scroll target '+${JSON.stringify(selector)});el.scrollIntoView({block:'end',inline:'nearest',behavior:'instant'});const r=el.getBoundingClientRect();const scroll=document.querySelector('.mb-screen-viewport');const clipped=scroll&&getComputedStyle(scroll).overflowY==='auto'?scroll.getBoundingClientRect():{top:0,bottom:innerHeight};return {top:r.top,bottom:r.bottom,height:r.height,visible:r.height>0&&r.top>=Math.max(0,clipped.top)-2&&r.bottom<=Math.min(innerHeight,clipped.bottom)+2,scrollTop:scroll?.scrollTop??document.scrollingElement.scrollTop};})()`,ctx);
 const assertVisible=async(selector,ctx)=>{const rect=await reveal(selector,ctx);assert.ok(rect.visible,'Cannot fully reveal '+selector+' '+JSON.stringify(rect));return rect;};

 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Log.enable');await cdp('Network.enable');
 await cdp('Network.setBlockedURLs',{urls:['https://*']});
 const childBrown='rgb(133, 69, 31)';
 const color=async(selector,context)=>{
   const button='document.querySelector('+JSON.stringify(selector)+')';
   return evaluate('(async()=>{const el='+button+';void getComputedStyle(el).backgroundColor;await Promise.allSettled(el.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));return getComputedStyle(el).backgroundColor;})()',context);
 };
 // Production uses an opaque origin; inspect it via DevTools, not parent DOM access.
 async function frameContext(){
   for(let i=0;i<100;i++){const tree=await cdp('Page.getFrameTree');const child=tree.frameTree.childFrames?.find(x=>x.frame.url==='about:srcdoc');if(child){
    try{return (await cdp('Page.createIsolatedWorld',{frameId:child.frame.id,worldName:'preview-test'})).executionContextId;}catch{}
   }await delay(100);}
   throw Error('Preview frame did not load');
 }
 for(const [role,lang,width] of [['SUPER_ADMIN','en',390],['ADMIN','ka',320],['SUPER_ADMIN','ru',1440],['CRAFTSMAN','en',390],['RESTAURANT_OWNER','en',390]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height:width===320?568:844,deviceScaleFactor:1,mobile:width<500});
   await cdp('Page.navigate',{url:origin+'/__cabinet-preview?role='+role+'&lang='+lang});
   await wait('document.getElementById("own-cabinet")');
   if(role!=='ADMIN'&&role!=='SUPER_ADMIN'){assert.equal(await evaluate('!!document.querySelector("[data-cabinet-preview-trigger]")'),false);continue;}
   await click('[data-cabinet-preview-trigger]');await wait('document.querySelector("[data-cabinet-preview]")');
   const choices=role==='SUPER_ADMIN'?['admin','craftsman','restaurant']:['craftsman','restaurant'];
   assert.deepEqual(await evaluate('[...document.querySelectorAll("[data-preview-role]")].map(b=>b.dataset.previewRole)'),choices);
   for(const choice of choices){
     await click('[data-preview-role="'+choice+'"]');await wait('document.querySelector("iframe")');
     assert.equal(await evaluate('document.querySelector("iframe").getAttribute("sandbox")'),'allow-scripts');
     let context=await frameContext();
     const body=choice==='admin'?'.admin-console-tabs':choice==='craftsman'?'.craftsman-dashboard':'#restaurant-owner-heading';
     await wait('document.querySelector('+JSON.stringify(body)+')',context);
     assert.equal(await evaluate('document.querySelector("iframe").contentDocument===null'),true,'No DOM sharing with the real account');
     assert.equal(await evaluate('(()=>{try{localStorage.getItem("test-session");return false}catch{return true}})()',context),true,'No parent session storage access');
     assert.equal(await evaluate('document.body.innerText.includes("DO-NOT-EXPOSE")',context),false);
     assert.equal(await evaluate('(()=>{try{void parent.document;return false}catch{return true}})()',context),true);
     assert.equal(await evaluate('fetch('+JSON.stringify(origin+'/api/probe')+').then(()=>false,()=>true)',context),true,'CSP prevents even an attempted direct request');
     assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1',context),true,'Preview stays inside the viewport');
     if(width<980){
       const geometry=await evaluate(`(()=>{const f=document.querySelector('iframe'),v=document.querySelector('.mb-screen-viewport');v.scrollTop=v.scrollHeight;const r=f.getBoundingClientRect(),b=v.getBoundingClientRect();return {frameTop:r.top,frameBottom:r.bottom,viewportTop:b.top,viewportBottom:b.bottom,visible:r.top>=b.top-2&&r.bottom<=b.bottom+2};})()`);
       assert.ok(geometry.visible,'The entire preview frame must fit above navigation: '+JSON.stringify(geometry));
     }
     if(choice==='admin'){
       await wait('document.querySelector("[data-growth-analytics]") && document.querySelector("[data-growth-analytics] details")',context);
       assert.equal(await evaluate('document.querySelector("[data-growth-analytics]").scrollWidth<=document.querySelector("[data-growth-analytics]").clientWidth+1',context),true);
       await click('.admin-console-tabs > button:nth-child(2)',context);
       await wait('document.querySelector(".admin-console-row")',context);
       assert.equal(await color('.admin-console-tabs > button:nth-child(2)',context),childBrown);
       assert.notEqual(await color('.admin-console-tabs > button:first-child',context),childBrown);
       await assertVisible('.admin-console-row button:last-of-type',context);
       assert.equal(await evaluate('!!document.querySelector("#superadmin-adviser-toggle")',context),false);
     }
     if(choice==='craftsman'){
       await wait('document.querySelector(".craftsman-dashboard") && document.body.innerText.includes('+JSON.stringify({en:'Example craftsman',ka:'სადემონსტრაციო ხელოსანი',ru:'Демонстрационный мастер'}[lang])+')',context);
       await evaluate("(()=>{const buttons=[...document.querySelectorAll('.craftsman-dashboard button')].filter(e=>e.getClientRects().length);buttons.sort((a,b)=>a.getBoundingClientRect().bottom-b.getBoundingClientRect().bottom).at(-1).dataset.scrollTestLast='1';})()",context);
       await assertVisible('[data-scroll-test-last="1"]',context);
     }
     if(choice==='restaurant'){
       await wait('document.querySelector("input[name=latitude]")',context);
       await assertVisible('input[name=latitude]',context);
       await assertVisible('input[name=longitude]',context);
       const save=await assertVisible('form:not([hidden]) button[type=submit]',context);
       if(width<980)assert.ok(save.scrollTop>0,'Restaurant form must really scroll to Save');
       assert.equal(await color('nav button:first-child',context),childBrown);
       await click('nav button:nth-child(2)',context);
       await wait('document.querySelector("article h3")',context);
       assert.equal(await color('nav button:nth-child(2)',context),childBrown);
       assert.notEqual(await color('nav button:first-child',context),childBrown);
       await click('article button:first-of-type',context);
       await wait('document.querySelector("form input[name=name]")',context);
       await evaluate('document.querySelectorAll("form")[1].dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))',context);
       await click('nav button:nth-child(3)',context);
       await wait('document.body.innerText.includes("30.00 GEL")',context);
       await wait('document.querySelector("input[name=restaurantBankAccount]")',context);
       await assertVisible('input[name=restaurantBankAccount]',context);
       const purchaseDisabled=`(()=>{const i=document.querySelector('input[name=restaurantBankAccount]'),section=i.closest('section').parentElement;return [...section.querySelectorAll('button')].find(x=>x.className.includes('bg-emerald-600')).disabled;})()`;
       await evaluate("document.querySelector('input[name=restaurantBankAccount]').closest('section').parentElement.querySelector('input[type=checkbox]').click()",context);
       await delay(50);
       assert.equal(await evaluate(purchaseDisabled,context),true,'Paid activation disabled without IBAN even after accepting terms');
       await evaluate("(()=>{const i=document.querySelector('input[name=restaurantBankAccount]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'GE71ZZ0000000000000001');i.dispatchEvent(new Event('input',{bubbles:true}));})()",context);
       await wait('!'+purchaseDisabled,context);
       await evaluate("(()=>{const i=document.querySelector('input[name=restaurantBankAccount]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'');i.dispatchEvent(new Event('input',{bubbles:true}));})()",context);
       await wait(purchaseDisabled,context);

     }
     assert.equal(await evaluate('document.getElementById("own-cabinet")===null'),true);
     await click('[data-cabinet-preview] > button:nth-of-type(2)');
     await wait('document.querySelector("[data-preview-role]")');
     assert.equal(await evaluate('document.querySelector("iframe")===null'),true);
   }
   await click('[data-cabinet-preview] > button:first-of-type');
   await wait('document.getElementById("own-cabinet")');
   assert.equal(await evaluate('localStorage.getItem("test-session")'),'real-session-must-stay');
   console.log('PASS preview choices, actual dashboard views, isolation and return:',role,lang,width);
 }
 // Real cabinet components mounted through the normal App shell with synthetic account records.
 for(const [width,height] of [[320,568],[390,844],[1440,900]])for(const role of ['SUPER_ADMIN','ADMIN','CRAFTSMAN','RESTAURANT_OWNER']){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});
   await cdp('Page.navigate',{url:origin+'/__cabinet-preview?real=1&role='+role+'&lang=en'});
   const root={SUPER_ADMIN:'.superadmin-dashboard',ADMIN:'.admin-console',CRAFTSMAN:'.craftsman-dashboard',RESTAURANT_OWNER:'#restaurant-owner-heading'}[role];
   await wait('document.querySelector('+JSON.stringify(root)+')');
   if(role==='SUPER_ADMIN'){
     await click('#superadmin-restaurants-toggle');
     const restaurantTab='#superadmin-restaurants-panel nav button:first-child';
     await wait('document.querySelector('+JSON.stringify(restaurantTab)+')');
     assert.equal(await color('#superadmin-restaurants-toggle'),'rgb(99, 53, 30)');
     assert.notEqual(await color(restaurantTab),childBrown);
     await click(restaurantTab);
     await wait('document.querySelector('+JSON.stringify(restaurantTab)+').getAttribute("aria-pressed")==="true"');
     assert.equal(await color(restaurantTab),childBrown);
     await click('#superadmin-restaurants-toggle');
   }
   if(role==='SUPER_ADMIN'||role==='ADMIN'){
     if(role==='SUPER_ADMIN')await click('#superadmin-growth-analytics-toggle');
     await wait('document.querySelector("[data-growth-analytics] details")');
     await click('[data-growth-analytics] button:first-of-type');
     await wait('document.querySelector("[data-growth-analytics] button:first-of-type").getAttribute("aria-pressed")==="true" && document.querySelector("[data-growth-analytics] details")');
     assert.equal(await evaluate('document.querySelector("[data-growth-analytics]").scrollWidth<=document.querySelector("[data-growth-analytics]").clientWidth+1'),true);
     if(role==='SUPER_ADMIN')await click('#superadmin-growth-analytics-toggle');
   }
   if(role==='RESTAURANT_OWNER'){
     await wait('document.querySelector("input[name=latitude]")');
     await assertVisible('input[name=latitude]');await assertVisible('input[name=longitude]');
     await assertVisible('form:not([hidden]) button[type=submit]');
     await click('nav[aria-label] button:nth-child(2)');await wait('document.querySelector("article h3")');await click('article button:first-of-type');
     await wait('document.querySelector("form input[name=name]")');await assertVisible('section:not([hidden]) form:not([hidden]) button[type=submit]');
   }else{
     if(role==='ADMIN'){await click('.admin-console-tabs > button:nth-child(2)');await wait('document.querySelector(".admin-console-row")');}
     if(role==='CRAFTSMAN'){
       await wait('document.body.innerText.includes("Example craftsman")');
       const profile='.craftsman-dashboard button[data-cabinet-tab="true"]';
       const closed=await color(profile);
       assert.notEqual(closed,childBrown);
       await click(profile);
       await wait('document.querySelector(".craftsman-dashboard form[role=dialog]")');
       assert.equal(await color(profile),childBrown);
       await click('.craftsman-dashboard form[role=dialog] button[type=button]');
       await wait('!document.querySelector(".craftsman-dashboard form[role=dialog]")');
       assert.equal(await color(profile),closed);
     }
     const result=await evaluate(`(()=>{const root=document.querySelector(${JSON.stringify(root)}),elements=[...root.querySelectorAll('button,input,select,textarea,a[href]')].filter(e=>e.getClientRects().length&&!e.closest('[hidden]'));const el=elements.sort((a,b)=>a.getBoundingClientRect().bottom-b.getBoundingClientRect().bottom).at(-1);if(!el)throw Error('No visible controls');el.dataset.scrollTestLast='1';return el.textContent.trim().slice(0,60);})()`);
     assert.ok(typeof result==='string');
     await assertVisible('[data-scroll-test-last="1"]');
   }
   console.log('PASS normal cabinet bottom controls:',role,width,height);
 }
 assert.equal(outbound,0,'No real API requests in preview');
 assert.equal(requests.some(u=>u.includes('/api/')&&!u.endsWith('/api/probe')),false);
 console.log('PASS no API calls, login, payment or external navigation from preview');
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
