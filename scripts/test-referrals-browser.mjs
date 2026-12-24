// Synthetic component/registration UI only. All non-loopback network is blocked.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {AndroidFrame} from '/src/components/AndroidFrame.tsx';
import {ReferralPanel,ReferralRegistrationField} from '/src/components/ReferralPanel.tsx';
import {ReferralAdminPanel} from '/src/components/ReferralAdminPanel.tsx';
import {RegistrationWizard} from '/src/screens/RegistrationWizard.tsx';
import {GuidedRegistration} from '/src/components/GuidedRegistration.tsx';
import {referralCopy,referralAdminLabels} from '/src/components/referralCopy.ts';
const qs=new URLSearchParams(location.search),lang=qs.get('lang')||'ka',view=qs.get('view')||'craft';
if(view==='register'||view==='guided')history.replaceState({},'',location.pathname);
window.__copy=referralCopy[lang];window.__labels=referralAdminLabels[lang];window.__posts=[];
localStorage.clear();localStorage.setItem('mb_lang',lang);if(view==='admin'||view==='craft')localStorage.setItem('mb_browser_session','1');
const cities=[{id:'city',name:lang==='ka'?'თბილისი':lang==='ru'?'Тбилиси':'Tbilisi',isActive:true}],professions=[{id:'profession',name:lang==='ka'?'დალაგება სახლის, რემონტის შემდეგ დალაგება':lang==='ru'?'Уборка дома и после ремонта':'Home and post-renovation cleaning'}];
let summary={available:true,canJoin:false,code:'ABCD2345',rewardId:'reward',status:'AVAILABLE',progress:3,pending:0,eligibleCategories:[{cityId:'city',professionId:'profession'}],rewardExpiresAt:'2027-06-01T12:00:00Z'};
const native=fetch.bind(window),reply=x=>Promise.resolve(Response.json(x));
window.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(!url.includes('/api/v1/'))return native(input,init);const p=url.split('/api/v1')[1].split('?')[0];if(init?.method&&init.method!=='GET')window.__posts.push({p,body:JSON.parse(init.body||'{}')});
if(p==='/auth/csrf')return reply({csrfToken:'fixture-csrf'});
if(p==='/public/referral-campaign')return reply(view==='freecode'||view==='free-no-code'?{active:false,freeTariff:true}:{active:true});
if(p.startsWith('/public/referrals/'))return reply({eligibleCategories:[{cityId:'city',professionId:'profession',cityName:cities[0].name,professionName:professions[0].name,amountMinor:1000}],deadline:'2027-01-15T12:00:00Z'});
if(p==='/craftsmen/me/referrals')return reply(summary);
if(p==='/craftsmen/me/referrals/reward/use'){summary={...summary,status:'USED'};return reply({membershipId:'member',expiresAt:'2027-03-01T12:00:00Z'});}
if(p==='/admin/top15/referrals')return reply({migrationReady:true,identityReady:true,smsEnabled:false,campaigns:[{id:'campaign',status:'DRAFT',version:1,startsAt:'2026-12-16T12:00:00Z',endsAt:'2027-01-14T12:00:00Z',budgetMinor:10000,committedMinor:1100,groupLimit:20,groups:1,rewards:1,contributionMinor:2400,refundedMinor:0}],reviews:[{id:'binding',name:'master123a',phone:'+995555123123',payment_id:'receipt-123',net_minor:800}],groups:[{id:'reward',campaign_id:'campaign',code:'ABCD2345',name:'master123a',phone:'+995555123123',status:'AVAILABLE',earned_at:'2026-12-16T12:00:00Z',reserve_minor:1100,current_reserve_minor:1100}]});
if(p==='/cities')return reply(cities);if(p==='/professions')return reply(professions);
if(p==='/craftsmen/registration-price')return reply({amountMinor:0,currency:'GEL'});
if(p==='/top15/providers')return reply([]);if(p==='/craftsmen/nicknames')return reply({names:['master123a','master548h']});
if(p==='/auth/craftsman/guided/prepare')return reply({price:{amountMinor:0,currency:'GEL'},token:'a'.repeat(64),offer:null,termsVersion:'2026-11-23-unipay-v2',disclosureConfigured:true});
if(p==='/auth/me')return Promise.resolve(Response.json({code:'UNAUTHORIZED'},{status:401}));
return reply({enabled:false});};
function Field(){const [value,setValue]=React.useState(view==='free-no-code'?'':'ABCD2345');return <ReferralRegistrationField lang={lang} cityId='city' professionId='profession' value={value} onChange={setValue}/>;}
createRoot(document.getElementById('root')).render(<AndroidFrame><main className="mb-screen-viewport min-h-0 flex-1 overflow-y-auto p-3" data-screen="craftsman"><div className="mx-auto w-full max-w-4xl space-y-3">{view==='admin'?<ReferralAdminPanel lang={lang} cities={cities} professions={professions} locked={false}/>:view==='register'?<RegistrationWizard lang={lang} step={3} onOpenFinancialTerms={()=>{}} onCancel={()=>{}} onComplete={()=>{}}/>:view==='guided'?<GuidedRegistration lang={lang} step={8} onStep={()=>{}} onStandard={()=>{}} onComplete={()=>{}} onLogin={()=>{}}/>:['code','freecode','free-no-code'].includes(view)?<Field/>:<ReferralPanel lang={lang} onUsed={()=>{window.__used=true;}}/>}</div></main></AndroidFrame>);`;
await fs.mkdir('.audit-referrals',{recursive:true});await fs.writeFile('.audit-referrals/ui.tsx',entry);
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false,watch:null},plugins:[{name:'referral-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(!(req.url||'').startsWith('/__referrals-ui'))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__referrals-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/.audit-referrals/ui.tsx"></script></body></html>'));
});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-referrals-ui-'));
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
  const problems=await evaluate(`(()=>{const bad=[];if(document.documentElement.scrollWidth>innerWidth+2)bad.push('page overflow');for(const e of document.querySelectorAll('button,input,select,textarea,summary')){if(!e.getClientRects().length||getComputedStyle(e).visibility==='hidden')continue;const b=e.getBoundingClientRect();if(b.left<-1||b.right>innerWidth+1)bad.push(e.tagName+': outside viewport '+e.textContent);if(e.tagName==='BUTTON'&&(e.scrollWidth>e.clientWidth+2||e.scrollHeight>e.clientHeight+2))bad.push('clipped button '+e.textContent);}return bad;})()`);assert.deepEqual(problems,[]);
 };
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,mobile] of [[320,568,true],[390,844,true],[768,1024,true],[1440,900,false]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  for(const lang of ['ka','ru','en']){
   await cdp('Page.navigate',{url:origin+'/__referrals-ui?view=admin&lang='+lang});await wait('document.querySelector(".mb-referral-admin")');assert.equal(await evaluate('document.querySelector(".mb-referral-admin").open'),false);await tap('.mb-referral-admin > summary');await wait('document.querySelector(".mb-referral-admin article")');
   await evaluate("for(const d of document.querySelectorAll('.mb-referral-admin details'))d.open=true");await layout();
   assert.equal(await evaluate('document.querySelector(".mb-referral-admin form button[type=submit]").disabled'),true,'Cannot create an unconfirmed/unscoped campaign');
   await cdp('Page.navigate',{url:origin+'/__referrals-ui?view=craft&lang='+lang});await wait('document.querySelector(".mb-referral-panel")');assert.equal(await evaluate('document.querySelector(".mb-referral-panel").open'),false);await tap('.mb-referral-panel > summary');await wait('document.body.innerText.includes(window.__copy.use)');await layout();
   await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent===window.__copy.use).click()");await wait('window.__used===true');assert.equal(await evaluate('window.__posts.filter(p=>p.p.endsWith("/use")).length'),1);
   await cdp('Page.navigate',{url:origin+'/__referrals-ui?view=code&lang='+lang});await wait('document.querySelector(".mb-referral-registration button")');await tap('.mb-referral-registration > button');await wait('document.querySelector("dialog[open]")');
   await tap('dialog button');await wait('document.querySelector("dialog [role=status]")');await layout();
   const bounds=await evaluate("(()=>{const r=document.querySelector('dialog').getBoundingClientRect();return {top:r.top,bottom:r.bottom,h:innerHeight};})()");assert.ok(bounds.top>=0&&bounds.bottom<=bounds.h+1,'Dialog stays within the screen');
   if(width===390&&lang==='ka'){const shot=await cdp('Page.captureScreenshot',{format:'png'});await fs.writeFile('.audit-referrals/code-mobile.png',Buffer.from(shot.data,'base64'));}
   await evaluate("document.querySelector('dialog').close()");await wait('!document.querySelector("dialog[open]")');
   if(width===390){
    await cdp('Page.navigate',{url:origin+'/__referrals-ui?view=freecode&lang='+lang});
    await wait('document.querySelector("[data-referral-free-tariff]")');
    assert.equal(await evaluate('!!document.querySelector(".mb-referral-registration button")'),false);
   }

   for(const view of ['register','guided']){await cdp('Page.navigate',{url:origin+'/__referrals-ui?view='+view+'&lang='+lang+'&mb_ref=ABCD2345'});await wait('document.querySelector(".mb-referral-registration > button")');assert.ok(await evaluate('document.querySelector(".mb-referral-registration > button").textContent.includes("ABCD2345")'),'Invitation survives App URL normalization in '+view);await layout();await tap('.mb-referral-registration > button');await wait('document.querySelector("dialog[open]")');await layout();}
  }
  console.log('PASS: referral cabinet nesting, disabled unsafe campaign, reward action, both registration dialogs, bounded text/controls in all languages at '+width+'x'+height);
 }
}finally{
 ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));
 const resolved=path.resolve(profile),root=path.resolve(os.tmpdir())+path.sep;if(!resolved.startsWith(root))throw Error('Unexpected temporary profile path');await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
