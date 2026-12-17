// Synthetic proposal UI only. All non-loopback network is blocked.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {ReferralAgentProposals} from '/src/components/ReferralAgentProposals.tsx';
const qs=new URLSearchParams(location.search),lang=qs.get('lang')||'ka',shared=qs.get('shared')==='true',direct=qs.get('direct')==='true';
window.__posts=[];window.__gets=0;localStorage.clear();localStorage.setItem('mb_lang',lang);localStorage.setItem('mb_browser_session','1');
const names={ka:'დალაგება სახლის, რემონტის შემდეგ დალაგება',ru:'Уборка дома и после ремонта',en:'Home and post-renovation cleaning'};
const config={startsAt:'2026-12-17T12:00:00Z',endsAt:'2027-01-15T12:00:00Z',budgetMinor:6600,groupLimit:6,costBps:2000,fixedCostMinor:0,bonusCostMinor:100,riskBps:0,manualReview:true,scopes:[{cityId:'city',professionId:'profession'}]};
let status='PENDING';
globalThis.fetch=async(url,options={})=>{const p=new URL(url,location.origin).pathname.replace('/api/v1','');const reply=v=>Promise.resolve(Response.json(v));
 if(options.method==='POST'){window.__posts.push({p,body:JSON.parse(options.body)});status='EXECUTED';return reply({status});}
 if(p==='/cities')return reply([{id:'city',name:lang==='ka'?'თბილისი':lang==='ru'?'Тбилиси':'Tbilisi',isActive:true}]);
 if(p==='/professions')return reply([{id:'profession',name:names[lang]}]);
 if(p==='/staff/referral-agent/proposals'){window.__gets++;return reply([{id:'proposal',code:'JP-12345ABCDE',audience:shared||!direct?'SHARED':'PRIVATE',status,expires_at:'2099-01-01T00:00:00Z',payload:{kind:'CREATE',config},approved:1,required:2,totalAdministrators:3,canDirect:direct,rosterChanged:false,versionChanged:false}]);}
 throw Error('Unexpected fixture request '+p);};
createRoot(document.getElementById('root')).render(<main className="mx-auto w-full max-w-3xl p-3"><ReferralAgentProposals lang={lang} shared={shared}/></main>);`;
await fs.mkdir('.audit-referrals',{recursive:true});await fs.writeFile('.audit-referrals/agent-ui.tsx',entry);
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'referral-agent-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(!(req.url||'').startsWith('/__referral-agent-ui'))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__referral-agent-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/.audit-referrals/agent-ui.tsx"></script></body></html>'));
});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-referral-agent-ui-'));
const chrome=spawn(process.env.CHROME_BIN||(process.platform==='win32'?'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe':'/usr/bin/google-chrome'),['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-first-run','--disable-extensions','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore',windowsHide:true});
let ws;const delay=ms=>new Promise(r=>setTimeout(r,ms));
try{
 let port;for(let n=0;n<150;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}assert.ok(port,'Headless Chrome startup');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const requests=new Map();ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const r=requests.get(m.id);requests.delete(m.id);if(m.error)r?.reject(Error(JSON.stringify(m.error)));else r?.resolve(m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate('Boolean('+expression+')'))return;await delay(100);}throw Error('UI timeout: '+expression+'\n'+await evaluate('document.body.innerText'));};
 const tap=async selector=>{await wait('document.querySelector('+JSON.stringify(selector)+')');await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');};
 const layout=async()=>{
  const problems=await evaluate(`(()=>{const bad=[];if(document.documentElement.scrollWidth>innerWidth+2)bad.push('page overflow');for(const e of document.querySelectorAll('button,input,summary')){if(!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')continue;const b=e.getBoundingClientRect();if(b.left<-1||b.right>innerWidth+1)bad.push(e.tagName+': outside viewport '+e.textContent);if(e.tagName==='BUTTON'&&(e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2))bad.push('clipped button '+e.textContent);}return bad;})()`);assert.deepEqual(problems,[]);
 };
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,mobile] of [[320,568,true],[390,844,true],[768,1024,true],[1440,900,false]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  for(const lang of ['ka','ru','en'])for(const [shared,direct] of [[false,false],[true,false],[false,true]]){
   await cdp('Page.navigate',{url:origin+'/__referral-agent-ui?lang='+lang+'&shared='+shared+'&direct='+direct});
   await wait('document.querySelector("[data-referral-agent-proposals]")');
   assert.equal(await evaluate('window.__gets'),0,'Closed proposal panel does not poll');
   await tap('[data-referral-agent-proposals] > summary');await wait('document.querySelector("article")');await layout();
   assert.equal(await evaluate('document.querySelectorAll("input[type=checkbox]").length'),shared||direct?1:0,'Only shared room or superadmin can vote');
   if(shared||direct){
    assert.equal(await evaluate('document.querySelector("article button").disabled'),true);
    await tap('article input[type=checkbox]');assert.equal(await evaluate('document.querySelector("article button").disabled'),false);
    await tap('article button');await wait('window.__posts.length===1');await wait('!document.querySelector("article input[type=checkbox]")');
    const posted=await evaluate('window.__posts[0]');assert.equal(posted.body.acknowledged,true);assert.equal(posted.body.decision,'APPROVE');assert.ok(posted.p.includes(shared?'/shared/':'/referral-agent/proposals/'));await layout();
   }
   if(width===390&&lang==='ka'&&direct){const shot=await cdp('Page.captureScreenshot',{format:'png'});await fs.writeFile('.audit-referrals/agent-mobile.png',Buffer.from(shot.data,'base64'));}
  }
  console.log('PASS: proposal fields, no closed polling, shared-only votes, attestation and bounded text/controls in all languages at '+width+'x'+height);
 }
}finally{
 ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));
 const resolved=path.resolve(profile),root=path.resolve(os.tmpdir())+path.sep;if(!resolved.startsWith(root))throw Error('Unexpected temporary profile path');await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
