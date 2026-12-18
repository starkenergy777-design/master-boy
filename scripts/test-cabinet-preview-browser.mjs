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
const q=new URLSearchParams(location.search),role=q.get('role'),lang=q.get('lang')||'en';
localStorage.setItem('mb_browser_session','1');localStorage.setItem('test-session','real-session-must-stay');
createRoot(document.getElementById('root')).render(<CabinetPreviewGate user={{id:'real-fixture',phone:'DO-NOT-EXPOSE',roles:[role]}} lang={lang}><div id="own-cabinet">OWN CABINET</div></CabinetPreviewGate>);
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
    res.end(await server.transformIndexHtml('/__cabinet-preview','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__cabinet-preview.tsx"></script></body></html>'));
  });
 }
}]});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mb-cabinet-preview-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--disable-site-isolation-trials','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
 let port;for(let i=0;i<100;i++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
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
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Log.enable');await cdp('Network.enable');
 await cdp('Network.setBlockedURLs',{urls:['https://*']});
 // Production uses an opaque origin; inspect it via DevTools, not parent DOM access.
 async function frameContext(){
   for(let i=0;i<100;i++){const tree=await cdp('Page.getFrameTree');const child=tree.frameTree.childFrames?.find(x=>x.frame.url==='about:srcdoc');if(child){
    try{return (await cdp('Page.createIsolatedWorld',{frameId:child.frame.id,worldName:'preview-test'})).executionContextId;}catch{}
   }await delay(100);}
   throw Error('Preview frame did not load');
 }
 for(const [role,lang,width] of [['SUPER_ADMIN','en',390],['ADMIN','ka',320],['SUPER_ADMIN','ru',1440],['CRAFTSMAN','en',390],['RESTAURANT_OWNER','en',390]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<500});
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
     if(choice==='admin'){
       await click('.admin-console-tabs > button:nth-child(2)',context);
       await wait('document.querySelector(".admin-console-row")',context);
       assert.equal(await evaluate('!!document.querySelector("#superadmin-adviser-toggle")',context),false);
     }
     if(choice==='craftsman'){
       await wait('document.querySelector(".craftsman-dashboard") && document.body.innerText.includes('+JSON.stringify({en:'Example craftsman',ka:'სადემონსტრაციო ხელოსანი',ru:'Демонстрационный мастер'}[lang])+')',context);
     }
     if(choice==='restaurant'){
       await click('nav button:nth-child(2)',context);
       await wait('document.querySelector("article h3")',context);
       await click('article button:first-of-type',context);
       await wait('document.querySelector("form input[name=name]")',context);
       await evaluate('document.querySelectorAll("form")[1].dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))',context);
       await click('nav button:nth-child(3)',context);
       await wait('document.body.innerText.includes("30.00 GEL")',context);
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
 assert.equal(outbound,0,'No real API requests in preview');
 assert.equal(requests.some(u=>u.includes('/api/')&&!u.endsWith('/api/probe')),false);
 console.log('PASS no API calls, login, payment or external navigation from preview');
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
