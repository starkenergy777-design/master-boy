// Synthetic proposal UI only. All non-loopback network is blocked.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {ReferralAdminPanel} from '/src/components/ReferralAdminPanel.tsx';import {Top15OfferPanel} from '/src/components/Top15OfferPanel.tsx';import {RegistrationWizard} from '/src/screens/RegistrationWizard.tsx';
import {AdminDashboard} from '/src/screens/AdminDashboard.tsx';
const qs=new URLSearchParams(location.search),lang=qs.get('lang')||'ka',view=qs.get('view')||'admin';localStorage.clear();localStorage.setItem('mb_lang',lang);window.__posts=[];window.__tariffQueries=[];
const cities=[{id:'city',name:'Tbilisi',isActive:true}],professions=[{id:'profession',name:'Profession'}];let enabled=false,free='ACTIVE',version=1;
globalThis.fetch=async(url,options={})=>{const request=new URL(url,location.origin),p=request.pathname.replace('/api/v1','');const reply=v=>Promise.resolve(Response.json(v));
 if(options.method&&options.method!=='GET'){const body=JSON.parse(options.body||'{}');window.__posts.push({p,body});await new Promise(r=>setTimeout(r,200));if(p.endsWith('/simple')){enabled=body.enabled;if(enabled)free='PAUSED';return reply({enabled});}if(p.endsWith('/status')){free=body.status;if(free==='ACTIVE')enabled=false;version++;return reply({success:true});}return reply({sessionEstablished:true});}
 if(p==='/admin/top15/referrals')return reply({simple:{ready:true,enabled,participants:0,limit:14},migrationReady:true,identityReady:true,smsEnabled:false,campaigns:[],reviews:[],groups:[]});
 if(p==='/admin/analytics')return reply(null);if(p==='/admin/craftsmen'||p==='/admin/reports')return reply({content:[],totalPages:1});if(p==='/admin/top15/prices')return reply([]);
 if(p==='/admin/top15/members')return reply([true,false].map((active,i)=>({id:'membership-'+i,craftsmanId:'craft-'+i,craftsmanName:'master123a — გრძელი სახელი',phone:'+995555000001',bankAccount:'GE29NB0000000101904917',cityName:{ka:'თბილისი',ru:'Тбилиси',en:'Tbilisi'},professionName:{ka:'სანტექნიკოსი',ru:'Сантехник',en:'Plumber'},startsAt:'2026-12-17T00:00:00Z',expiresAt:'2027-01-17T00:00:00Z',referralInvitationActive:active})));
 if(p==='/admin/top15/offers')return reply([{id:'free',version,status:free,amountMinor:0,currency:'GEL',limit:50,used:0,pending:0,remaining:50,durationMonths:1,cityId:null,professionId:null,createdAt:'2026-12-17T00:00:00Z',updatedAt:'2026-12-17T00:00:00Z'}]);
 if(p==='/cities')return reply(cities);if(p==='/professions')return reply(professions);if(p==='/craftsmen/me')return reply({draft:{step:3,data:{cityId:'city',professionId:'profession'}}});if(p==='/craftsmen/registration-price'){window.__tariffQueries.push([request.searchParams.get('cityId'),request.searchParams.get('professionId')]);return reply({amountMinor:1000,currency:'GEL'});}if(p==='/top15/providers')return reply([{id:'prov-bog',name:'Bank of Georgia',code:'bog'}]);if(p==='/auth/registration-sms'||p==='/public/referral-campaign')return reply({enabled:false,active:false});if(p==='/craftsmen/nicknames')return reply({names:['master123a','master548h']});return reply({});};
createRoot(document.getElementById('root')).render(<main className="mx-auto w-full max-w-3xl p-3">{view==='members'?<AdminDashboard lang={lang} currentUser={{id:'super',roles:['SUPER_ADMIN'],phone:'+995555000000',status:'ACTIVE'}} onOpenSuperAdmin={()=>{}}/>:view==='admin'?<><div data-campaign><ReferralAdminPanel lang={lang} cities={cities} professions={professions} locked={false}/></div><div data-free><Top15OfferPanel lang={lang} cities={cities} professions={professions} locked={false}/></div></>:<RegistrationWizard lang={lang} step={3} onCancel={()=>{}} onComplete={()=>{}}/>}</main>);`;
await fs.mkdir('.audit-referrals',{recursive:true});await fs.writeFile('.audit-referrals/simple-ui.tsx',entry);
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'referral-agent-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(!(req.url||'').startsWith('/__simple-referral-ui'))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__simple-referral-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/.audit-referrals/simple-ui.tsx"></script></body></html>'));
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
  for(const lang of ['ka','ru','en']){
   await cdp('Page.navigate',{url:origin+'/__simple-referral-ui?lang='+lang});await wait('document.querySelector("[data-campaign] summary")');await tap('[data-campaign] summary');await wait('document.querySelector("[data-campaign] button[aria-pressed]")');
   assert.equal(await evaluate('document.querySelectorAll("[data-campaign] input,[data-campaign] select").length'),0,'No campaign parameter fields');
   assert.ok(await evaluate('document.querySelector("[data-campaign] [role=status]").textContent.includes("0/14")'),'UI shows the new invitation limit');
   await tap('[data-campaign] button');await wait('document.querySelector("[data-campaign] button").disabled');await tap('[data-campaign] button');await wait('!document.querySelector("[data-campaign] button").disabled');
   assert.equal(await evaluate('window.__posts.filter(p=>p.p.endsWith("/simple")).length'),1,'Busy blocks double tap');assert.equal(await evaluate('document.querySelector("[data-campaign] button").getAttribute("aria-pressed")'),'true');
   await wait('document.querySelectorAll("[data-free] button[aria-pressed]")[1]?.getAttribute("aria-pressed")==="true"');await layout();
   await tap('[data-free] button[aria-pressed=false]');await wait('document.querySelector("[data-campaign] button").getAttribute("aria-pressed")==="false"');await layout();
   await cdp('Page.navigate',{url:origin+'/__simple-referral-ui?view=register&lang='+lang});// Step 3 appears before the selected-category quote returns. Wait to tick consent
   // until the shown quote is active, since loading the quote resets stale consent.
   await wait('document.querySelector("input[name=bankAccount]") && document.querySelector("button[aria-busy=false]")?.textContent.includes("10.00 GEL")');
   await evaluate('for(const c of document.querySelectorAll("input[type=checkbox]"))if(!c.checked)c.click()');assert.equal(await evaluate('document.querySelector("button[aria-busy]").disabled'),true,'IBAN required before bank');
   await evaluate('(()=>{const e=document.querySelector("input[name=bankAccount]");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"GE29NB0000000101904917");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
   await wait('!document.querySelector("button[aria-busy]").disabled');
   assert.deepEqual(await evaluate('window.__tariffQueries.at(-1)'),['city','profession']);await layout();
   if(width===390&&lang==='ka'){const shot=await cdp('Page.captureScreenshot',{format:'png'});await fs.writeFile('.audit-referrals/paid-registration.png',Buffer.from(shot.data,'base64'));}
   await cdp('Page.navigate',{url:origin+'/__simple-referral-ui?view=members&lang='+lang});
   await wait('document.querySelectorAll("button[data-cabinet-tab]").length>=4');await tap('button[data-cabinet-tab]:nth-of-type(4)');
   await wait('document.querySelector("[data-referral-invitation=active]")');assert.equal(await evaluate('document.querySelectorAll("[data-referral-invitation]").length'),2);
   const badges=await evaluate(`Array.from(document.querySelectorAll('[data-referral-invitation]')).map(e=>{const r=e.getBoundingClientRect(),p=e.closest('article').getBoundingClientRect();return r.left>=p.left&&r.right<=p.right&&e.scrollWidth<=e.clientWidth+1&&e.scrollHeight<=e.clientHeight+1;})`);assert.ok(badges.every(Boolean),'Invitation labels fit inside craftsman cards');
  }
  console.log('PASS: no referral configuration fields, exclusive toggle state, double-tap guard and paid-registration IBAN gate in all languages at '+width+'x'+height);
 }
}finally{
 ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));
 const resolved=path.resolve(profile),root=path.resolve(os.tmpdir())+path.sep;if(!resolved.startsWith(root))throw Error('Unexpected temporary profile path');await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
