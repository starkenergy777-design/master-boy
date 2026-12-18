// Loopback-only fixture; exercises real shared admin dashboard in both roles.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entryId=path.resolve('.audit-top15-buttons.tsx');
const entry=`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
const qs=new URLSearchParams(location.search),mode=qs.get('mode'),active=mode==='active',full=mode==='full',open=mode==='open',future=new Date(Date.now()+180*86400000).toISOString();
const user={id:'synthetic-user',roles:['CRAFTSMAN'],phone:'+995555000000',status:'ACTIVE'};
let craft={id:'synthetic-profile',userId:user.id,name:'Synthetic',phone:user.phone,phoneVisible:true,bankAccount:'GE29NB0000000101904917',status:'ACTIVE',cityId:'city-fixture',professionId:'prof-fixture',workingHours:{},photos:[]};
const native=fetch.bind(window);window.__writes=[];window.__colorActive=true;
window.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(!url.includes('/api/v1/'))return native(input,init);
const p=url.split('/api/v1')[1].split('?')[0],body=init?.body?JSON.parse(init.body):null,reply=x=>Promise.resolve(Response.json(x));
if(p==='/cities')return reply([{id:'city-fixture',name:'Fixture City',isActive:true}]);
if(p==='/professions')return reply([{id:'prof-fixture',name:'Fixture Trade',icon:'Zap'}]);
if(p==='/craftsmen/me'&&init?.method==='PUT'){window.__writes.push({p,body});craft={...craft,...body};return reply(craft);}
if(p==='/craftsmen/me')return reply({registered:true,craftsman:craft,top15FocusRequired:full||open,additionalProfessions:[]});
if(p==='/craftsmen/me/listing')return reply({status:'ACTIVE',expiresAt:future,secondsRemaining:15552000,price:{amountMinor:1000,currency:'GEL'}});
if(p==='/top15/me/memberships')return reply(active?[{id:'membership',craftsmanId:craft.id,cityId:craft.cityId,professionId:craft.professionId,status:'ACTIVE',startsAt:new Date(Date.now()-86400000).toISOString(),expiresAt:new Date(Date.now()+29*86400000).toISOString(),highlightUntil:window.__colorActive?new Date(Date.now()+29*86400000).toISOString():undefined}]:[]);
if(p==='/top15/price')return reply({amountMinor:1000,currency:'GEL',specialOffer:null});
if(p==='/top15/availability')return reply({freeSlots:full?0:14,alreadyActive:active,amountMinor:1000,currency:'GEL',specialOffer:null});
if(p==='/top15/providers')return reply([{id:'prov-bog',name:'BOG'}]);
if(p==='/payments/bog/pending')return reply([]);
if(p==='/craftsmen/me/guided-result')return reply({status:'NONE'});
if(p==='/top15/reserve'){window.__writes.push({p,body});return Promise.resolve(Response.json({code:'ALREADY_ACTIVE',message:'Already active in this category'},{status:409}));}
if(p==='/craftsmen/me/referrals')return reply({enabled:false});
if(p==='/craftsmen/registration-price')return reply({amountMinor:1000,currency:'GEL'});
return reply({enabled:false});};
const {CraftsmanDashboard}=await import('/src/screens/CraftsmanDashboard.tsx');const {Top15Screen}=await import('/src/screens/Top15Screen.tsx');
function Fixture(){const [screen,setScreen]=useState(qs.get('screen')==='top'?'top':'dash');return <div>{screen==='top'?<><button id="fixture-back" onClick={()=>setScreen('dash')}>Back</button><Top15Screen lang="en" onBack={()=>setScreen('dash')} onSuccess={()=>setScreen('dash')} onOpenFinancialTerms={()=>{}}/></>:<CraftsmanDashboard lang="en" currentUser={user} onOpenTop15Purchase={()=>setScreen('top')} onOpenSupportChat={()=>{}} onOpenFinancialTerms={()=>{}} onLogout={()=>{}} onBack={()=>{}}/>}</div>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},plugins:[{name:'isolated-presence',resolveId(id){if(id==='/__presence.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},configureServer(server){server.middlewares.use('/__presence',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__presence','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__presence.tsx"></script></body></html>'));});}}]});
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
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cdp('Page.navigate',{url:origin+'/__presence?mode=active'});
 await wait('document.body?.innerText.includes("You are on the featured craftspeople list")');
 await wait('document.querySelector("[data-top15-color=on]")');
 assert.ok(await evaluate('document.querySelector("[data-top15-color=on]").textContent.includes("Synthetic")'));
 await evaluate('window.__colorActive=false;window.dispatchEvent(new Event("mb-card-color-changed"))');
 await wait('!document.querySelector("[data-top15-color=on]")');
 await evaluate('window.__colorActive=true;window.dispatchEvent(new Event("mb-card-color-changed"))');
 await wait('document.querySelector("[data-top15-color=on]")');
 assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent.includes("Purchase Top 15 Slot"))'),false);
 await cdp('Page.navigate',{url:origin+'/__presence?mode=active&screen=top'});
 await wait('document.body?.innerText.includes("You already have active TOP 15")');
 assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent.includes("Reserve Slot"))'),false);
 assert.equal(await evaluate('window.__writes.length'),0);
 await cdp('Page.navigate',{url:origin+'/__presence?mode=full'});
 await wait('document.body?.innerText.includes("The rest of your cabinet is available")');
 assert.equal(await evaluate('document.querySelector(".craftsman-dashboard").inert'),false);
 assert.equal(await evaluate('!!document.querySelector("[role=dialog][aria-modal=true]")'),false);
 await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent.includes("Check availability")).click()');
 await wait('document.body?.innerText.includes("15/15")');
 assert.equal(await evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent.includes("Reserve Slot"))'),false);
 await evaluate('document.querySelector("#fixture-back").click()');
 await wait('document.body?.innerText.includes("The rest of your cabinet is available")');
 assert.equal(await evaluate('document.querySelector(".craftsman-dashboard").inert'),false);
 await cdp('Page.navigate',{url:origin+'/__presence?mode=open'});
 await wait('document.querySelector("[role=dialog][aria-modal=true]")');
 assert.equal(await evaluate('document.querySelector(".craftsman-dashboard").inert'),true);
 assert.equal(await evaluate('!![...document.querySelectorAll("[role=dialog] button")].find(b=>b.textContent.includes("Purchase Top 15 Slot"))'),true);
 assert.equal(await evaluate('window.__writes.length'),0);
 console.log('PASS: active category cannot purchase again, full category leaves cabinet usable, first-activation focus preserved for available slots; no checkout requests');
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
