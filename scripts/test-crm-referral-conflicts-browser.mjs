// Loopback-only fixtures for CRM report/filter consistency and referral code lookup races.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entryId=path.resolve('.crm-referral-conflicts-test.tsx');
const entry=`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
const qs=new URLSearchParams(location.search),lang=qs.get('lang')||'ka',roles=[qs.get('role')==='admin'?'ADMIN':'SUPER_ADMIN'];
const future=new Date(Date.now()+10*86400000).toISOString();
const profiles=[{id:'cm-one',name:'One',phone:'+995555000001',status:'ACTIVE',cityId:'city-tbilisi',top15ExpiresAt:future},{id:'cm-two',name:'Two',phone:'+995555000002',status:'ACTIVE',cityId:'city-tbilisi'},{id:'cm-three',name:'Three',phone:'+995555000003',status:'BLOCKED',cityId:'city-tbilisi'}];
const label={ka:'თბილისი',ru:'Тбилиси',en:'Tbilisi'},status=profiles.map((c,i)=>({id:c.id,online:i===0,lastSeenAt:'2026-12-17T08:15:00.000Z'}));
const analytics={totalCraftsmen:3,registeredCraftsmen:3,unblockedCraftsmen:2,blockedCraftsmen:1,activeCraftsmen:2,activeTop15Slots:1,totalRevenueGEL:0,totalDisputes:0,activeSessions:1,configLocked:false,configLockedUntil:null};
const nativeFetch=window.fetch.bind(window);window.__checks=[];
window.fetch=(input,options)=>{const url=new URL(String(input instanceof Request?input.url:input),location.href);
 const p=url.pathname;if(!p.startsWith('/api/'))return nativeFetch(input,options);let body=null;
 const reply=x=>Promise.resolve(Response.json(x));
 if(p.endsWith('/admin/craftsmen'))body={content:profiles,totalPages:1,strictAccessBlocks:true};
 if(p.endsWith('/admin/craftsmen/presence'))body=status;
 if(p.endsWith('/admin/craftsmen/access-block-warnings'))body={profileIds:[]};
 if(p.endsWith('/admin/top15/prices'))body=[];
 if(p.endsWith('/admin/analytics'))body=analytics;
 if(p.endsWith('/admin/top15/members'))body=[{id:'member-one',craftsmanId:'cm-one',craftsmanName:'One',cityName:label,professionName:label,startsAt:'2026-12-17T00:00:00Z',expiresAt:future}];
 if(p.endsWith('/admin/reports'))body={content:[]};
 if(p.endsWith('/public/referral-campaign'))body={active:true};
 if(p.includes('/public/referrals/'))window.__checks.push(p);
 if(p.endsWith('/public/referrals/ABCD2345'))return new Promise(resolve=>{window.__resolvePreview=()=>resolve(Response.json({discountPercent:30,eligibleCategories:[{cityId:'city-a',professionId:'prof-a',cityName:'FIRST-CODE-CITY',professionName:'FIRST-CODE-TRADE'}],deadline:future}));});
 if(p.endsWith('/public/referrals/ZZZZ2345'))return Promise.resolve(Response.json({code:'REFERRAL_CODE_UNAVAILABLE'},{status:409}));
 if(p.endsWith('/public/referrals/CCCC2345'))return reply({discountPercent:30,eligibleCategories:[{cityId:'city-c',professionId:'prof-c',cityName:'CURRENT-CODE-CITY',professionName:'CURRENT-CODE-TRADE'}],deadline:future});
 return reply(body);};
const root=createRoot(document.getElementById('root'));
if(qs.get('view')==='referral'){const {ReferralRegistrationField}=await import('/src/components/ReferralPanel.tsx');function Fixture(){const [value,setValue]=useState('ABCD2345');return <ReferralRegistrationField lang="en" value={value} onChange={setValue}/>;}root.render(<Fixture/>);}
else{const {AdminDashboard}=await import('/src/screens/AdminDashboard.tsx');root.render(<AdminDashboard lang={lang} currentUser={{id:'staff',roles,phone:'+995555000000',status:'ACTIVE'}} onOpenSuperAdmin={()=>{}}/>);}
`;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'crm-referral-conflicts',resolveId(id){if(id==='/__crm_referral_conflicts.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},configureServer(server){server.middlewares.use('/__crm_referral_conflicts',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__crm_referral_conflicts','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__crm_referral_conflicts.tsx"></script></body></html>'));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-crm-referral-conflicts-'));
const chrome=spawn(process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'/usr/bin/google-chrome'),['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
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
 const labels={
  ka:['ხელოსნები სულ (დაბლოკილების გარეშე)','დაბლოკილი ხელოსნები','აქტიური Top 15 წევრობები','გადასახდელი'],
  ru:['Всего мастеров (без заблокированных)','Заблокированные мастера','Активные членства Top 15','К оплате'],
  en:['Total craftsmen (excluding blocked)','Blocked craftsmen','Active Top 15 memberships','Payment due']
 };
 for(const role of ['admin','super'])for(const lang of ['ka','ru','en']){
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await cdp('Page.navigate',{url:origin+'/__crm_referral_conflicts?role='+role+'&lang='+lang});
  await wait('document.querySelector(".admin-console-tabs")');
  if(role==='super'){
    assert.equal(await evaluate('document.querySelectorAll(".admin-console-tabs [aria-expanded=true]").length'),0);
    await evaluate('document.getElementById("craftsmen-tools-analytics").click()');
  }
  await wait('document.querySelector(".admin-console-tabs") && document.body.innerText.toLowerCase().includes('+JSON.stringify(labels[lang][1].toLowerCase())+')');
  await evaluate('document.querySelectorAll(".admin-console-tabs > button")[1].click()');
  await wait('document.querySelectorAll(".admin-console-row").length===3');
  const filter='[...document.querySelector(".admin-console-panel [data-cabinet-tab=true]").parentElement.querySelectorAll("[data-cabinet-tab=true]")]';
  assert.equal(await evaluate(filter+'[3].textContent.trim()'),labels[lang][3]);
  const counts=[];
  for(let i=0;i<5;i++){
    await evaluate(filter+'['+i+'].click()');await delay(50);
    counts.push(await evaluate('document.querySelectorAll(".admin-console-row").length'));
    assert.equal(await evaluate(filter+'.filter(b=>b.getAttribute("aria-pressed")==="true").length'),1);
  }
  assert.deepEqual(counts,[3,2,2,0,1]);
  await evaluate('document.querySelectorAll(".admin-console-tabs > button")[4].click()');
  await wait('document.querySelectorAll(".admin-console-note .grid p").length===6');
  const reports=await evaluate('[...document.querySelectorAll(".admin-console-note .grid p")].map(e=>e.textContent.trim())');
  assert.deepEqual(reports,[labels[lang][0],'2',labels[lang][1],'1',labels[lang][2],'1']);
  console.log(JSON.stringify({role,lang,filterCounts:counts,reportSummary:reports}));
 }
 await cdp('Page.navigate',{url:origin+'/__crm_referral_conflicts?view=referral'});
 await wait('document.querySelector(".mb-referral-registration button")');
 await evaluate('document.querySelector(".mb-referral-registration > button").click()');
 await wait('document.querySelector("dialog[open]")');
 const check='document.querySelector("dialog[open] button")';
 const status='document.querySelector("dialog[open] [role=status]")';
 const alert='document.querySelector("dialog[open] [role=alert]")';
 const setCode=async value=>{await evaluate('(()=>{let e=document.querySelector("dialog[open] input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));})()');await wait('document.querySelector("dialog[open] input").value==='+JSON.stringify(value));};
 await evaluate(check+'.click()');
 await wait('typeof window.__resolvePreview==="function"');
 await setCode('ZZZZ2345');
 await wait('!'+check+'.disabled');
 await evaluate(check+'.click()');
 await wait(alert);
 await evaluate('window.__resolvePreview()');await delay(150);
 assert.equal(await evaluate('!!'+status),false,'Delayed success cannot verify a different code');
 assert.equal(await evaluate('!!'+alert),true,'Delayed success cannot clear the current code error');
 await setCode('INVALID0');
 assert.equal(await evaluate(check+'.disabled'),true,'Malformed eight-character code cannot be checked');
 assert.equal(await evaluate('!!'+status+' || !!'+alert),false);
 assert.equal(await evaluate('window.__checks.length'),2,'Malformed code did not trigger a request');
 await setCode('CCCC2345');
 await evaluate(check+'.click()');
 await wait(status);
 assert.ok(await evaluate(status+'.textContent.includes("CURRENT-CODE-CITY")'));
 await setCode('CCCC234');
 assert.equal(await evaluate('!!'+status),false,'Editing a verified code clears the result');
 console.log('Referral race, invalid code, valid current code, and editing verified code: passed');
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
