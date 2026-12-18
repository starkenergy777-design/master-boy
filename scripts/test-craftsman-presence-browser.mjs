// Loopback-only fixture; exercises real shared admin dashboard in both roles.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entryId=path.resolve('.craftsman-presence-test.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
const roles=[new URLSearchParams(location.search).get('role')==='admin'?'ADMIN':'SUPER_ADMIN'];
const profiles=[{id:'cm-one',name:'One',phone:'+995555000001',status:'ACTIVE',cityId:'city-tbilisi'},{id:'cm-two',name:'Two',phone:'+995555000002',status:'ACTIVE',cityId:'city-tbilisi'}];
const highlightUntil=new Date(Date.now()+86400000).toISOString();window.__staffHighlight=true;
const label={ka:'თბილისი',ru:'Тбилиси',en:'Tbilisi'};
const status=[{id:'cm-one',online:true,lastSeenAt:'2026-12-17T08:15:00.000Z'},{id:'cm-two',online:false,lastSeenAt:'2026-12-17T08:15:00.000Z'}];
const nativeFetch=window.fetch.bind(window);window.fetch=(input,options)=>{const url=new URL(String(input instanceof Request?input.url:input),location.href);
 const p=url.pathname;if(!p.startsWith('/api/'))return nativeFetch(input,options);let body=null;
 if(p.endsWith('/admin/craftsmen'))body={content:profiles,totalPages:1,strictAccessBlocks:true};
 if(p.endsWith('/admin/craftsmen/access-block-warnings'))body={profileIds:['cm-one']};
 if(p.endsWith('/admin/craftsmen/presence'))body=status;
 if(p.endsWith('/admin/top15/prices'))body=[];
 if(p.endsWith('/admin/top15/members'))body=profiles.map(c=>({id:'member-'+c.id,craftsmanId:c.id,craftsmanName:c.name,cityName:label,professionName:label,startsAt:'2026-12-17T00:00:00Z',expiresAt:'2027-01-17T00:00:00Z',highlightUntil:c.id==='cm-one'&&window.__staffHighlight?highlightUntil:undefined}));
 if(p.endsWith('/admin/reports'))body={content:[]};
 return Promise.resolve(new Response(JSON.stringify(body),{headers:{'Content-Type':'application/json'}}));};
const {AdminDashboard}=await import('/src/screens/AdminDashboard.tsx');
createRoot(document.getElementById('root')).render(<AdminDashboard lang="ka" currentUser={{id:'staff',roles,phone:'+995555000000',status:'ACTIVE'}} onOpenSuperAdmin={()=>{}}/>);
`;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'isolated-presence',resolveId(id){if(id==='/__presence.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},configureServer(server){server.middlewares.use('/__presence',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__presence','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__presence.tsx"></script></body></html>'));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-presence-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
 let port;for(let n=0;n<100;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
 assert.ok(port,'Chromium startup');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0; const requests=new Map();ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')console.error('Browser error:',m.params.exceptionDetails.exception?.description??m.params.exceptionDetails.text);if(m.id){const r=requests.get(m.id);requests.delete(m.id);if(m.error)r?.reject(Error(JSON.stringify(m.error)));else r?.resolve(m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate('Boolean('+expression+')'))return;await delay(100);}throw Error('UI timeout: '+expression+' '+await evaluate('document.body.innerText'));};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const role of ['admin','super'])for(const [width,height,mobile] of [[320,568,true],[1440,900,false]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
   await cdp('Page.navigate',{url:origin+'/__presence?role='+role});
   await wait('document.querySelector(".admin-console-tabs")');
   for(const tab of [1,3]){
     await evaluate('document.querySelectorAll(".admin-console-tabs > button")['+tab+'].click()');
     await wait('document.querySelector("[data-craftsman-presence=online]") && document.querySelector("[data-craftsman-presence=offline] time")');
     assert.equal(await evaluate('document.querySelector("[data-craftsman-presence=offline] time").textContent.includes("12:15")'),true);
     assert.equal(await evaluate('[...document.querySelectorAll("[data-craftsman-presence]")].every(el=>el.getBoundingClientRect().right<=innerWidth && el.getBoundingClientRect().left>=0)'),true);
     await wait('document.querySelector("[data-top15-color=on]")');
     assert.equal(await evaluate('document.querySelectorAll("[data-top15-color=on]").length'),1);
     assert.ok(await evaluate('document.querySelector("[data-top15-color=on]").textContent.includes("One")'));
     if(tab===1){
       await wait('document.querySelector("[data-top15-color=on].ring-rose-400")');
       // The existing CRM transition animates the warning ring into place.
       // Wait for the real settled green/red paint, not an intermediate blend.
       await wait('(()=>{const e=document.querySelector("[data-top15-color=on].ring-rose-400");if(!e)return false;const s=getComputedStyle(e).boxShadow;return s.includes("34, 197, 94")&&s.includes("251, 113, 133");})()');
     }
     await evaluate('window.__staffHighlight=false;window.dispatchEvent(new Event("mb-card-color-changed"))');
     await wait('!document.querySelector("[data-top15-color=on]")');
     await evaluate('window.__staffHighlight=true;window.dispatchEvent(new Event("mb-card-color-changed"))');
     await wait('document.querySelector("[data-top15-color=on]")');
   }
   console.log('PASS: '+role+' '+width+'px CRM and TOP15 online/offline cards');
 }
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
