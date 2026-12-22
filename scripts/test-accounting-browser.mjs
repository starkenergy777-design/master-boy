import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'vite';
const entryId=resolve('accounting-browser-fixture.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {AccountingScreen} from '/src/screens/AccountingScreen.tsx';
const p=new URLSearchParams(location.search);
createRoot(document.getElementById('root')).render(<div className="mb-application bg-slate-950"><AccountingScreen lang={p.get('lang')||'ka'} currentUser={{id:'fixture',roles:[p.get('role')||'ACCOUNTANT'],phone:'synthetic'}} onLogout={()=>{window.__logout=(window.__logout||0)+1;}} onExit={()=>{window.__exit=(window.__exit||0)+1;}}/></div>);
`;
let writes=0;
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
 name:'accounting-fixture',resolveId(id){if(id==='/__accounting.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},
 configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  const path=req.url.split('?')[0];if(path==='/__accounting'){
   res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml(req.url,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__accounting.tsx"></script></body></html>'));return;}
  if(!path.startsWith('/api/v1/accounting'))return next();
  res.setHeader('Content-Type','application/json');
  if(req.method!=='GET'){writes++;res.statusCode=403;res.end('{"code":"TEST_ONLY"}');return;}
  const data=path.endsWith('/report')?{periodState:'OPEN',recognizedRevenueMinor:100000,recognizedExpenseMinor:20000,provisionalProfitMinor:80000,suggestedAccountantShareMinor:16000,accountantShareMinor:null,observedReceipts:[],balances:[],payroll:[]}:path.endsWith('/settings')?{paused:true,max_minor:0,tax_regime:'UNVERIFIED'}:path.endsWith('/own-account')?{last4:'0001',verified:false,vaultReady:true}:[];res.end(JSON.stringify(data));
 });}
}]});
await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port;
const profile=await mkdtemp(join(tmpdir(),'mb-accounting-test-'));
const browser=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
 let port;for(let i=0;i<200;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(50);}}assert.ok(port,'Chrome starts');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 const waiting=new Map();let seq=0;ws.onmessage=({data})=>{const r=JSON.parse(data);const p=waiting.get(r.id);if(p){waiting.delete(r.id);r.error?p.reject(Error(r.error.message)):p.resolve(r.result)}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;waiting.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const js=async e=>{const r=await cdp('Runtime.evaluate',{expression:e,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
 const wait=async e=>{for(let i=0;i<150;i++){try{if(await js('Boolean('+e+')'))return;}catch{}await delay(60);}throw Error('timeout '+e)};
 const btn=label=>js('Array.from(document.querySelectorAll("button")).find(b=>b.textContent.trim()==='+JSON.stringify(label)+').click()');
 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*']});
 for(const [lang,width,role,back,rs,overview,header] of [
 ['ka',320,'ACCOUNTANT','უკან','საშემოსავლო სამსახური','ფინანსური მიმოხილვა','ბუღალტრის კაბინეტი'],
 ['ru',390,'ACCOUNTANT','Назад','Служба доходов','Финансовый обзор','Кабинет бухгалтера'],
 ['en',430,'ACCOUNTANT','Back','Revenue Service','Financial overview','Accounting cabinet'],
 ['ka',390,'SUPER_ADMIN','უკან','საშემოსავლო სამსახური','ფინანსური მიმოხილვა','ბუღალტრის კაბინეტი'],
 ['ka',1440,'ACCOUNTANT','უკან','საშემოსავლო სამსახური','ფინანსური მიმოხილვა','ბუღალტრის კაბინეტი'],
 ['ka',1440,'SUPER_ADMIN','უკან','საშემოსავლო სამსახური','ფინანსური მიმოხილვა','ბუღალტრის კაბინეტი']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
  await cdp('Page.navigate',{url:origin+'/__accounting?lang='+lang+'&role='+role});await wait('document.querySelector("h1")?.textContent==='+JSON.stringify(header));
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  assert.equal(await js('document.querySelectorAll("[data-accounting-group]").length'),role==='SUPER_ADMIN'?8:7);
  assert.equal(await js('document.querySelectorAll("[data-accounting-back=exit]").length'),1);
  assert.equal(await js('document.querySelector("[data-accounting-back=exit]").textContent.trim()'),back);
  assert.ok(await js('document.querySelector("[data-accounting-back=exit]").getBoundingClientRect().height>=44'));
  assert.ok(await js('document.querySelector("[data-accounting-back=exit]").getBoundingClientRect().left<document.querySelector(".acct-brandmark").getBoundingClientRect().left'));

  await wait('document.body.textContent.includes("1000.00")');assert.equal(await js('document.querySelectorAll("main .acct-metric").length'),4);
  const controls=await js('[...document.querySelectorAll(".acct-nav-button")].map(x=>{let c=getComputedStyle(x),r=x.getBoundingClientRect();return {bg:c.backgroundColor,fg:c.color,height:r.height}})');
  const rgb=value=>[...value.matchAll(/\d+/g)].slice(0,3).map(x=>Number(x[0])/255);
  const lum=value=>rgb(value).map(n=>n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4).reduce((a,b,i)=>a+b*[.2126,.7152,.0722][i],0);
  const backColors=await js('(()=>{const b=document.querySelector("[data-accounting-back=exit]"),c=getComputedStyle(b),arrow=getComputedStyle(b.querySelector("svg"));return {bg:c.backgroundColor,fg:c.color,arrow:arrow.color,stroke:arrow.stroke,visible:b.getClientRects().length>0}})()');
  const contrast=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
  assert.ok(backColors.visible&&contrast(backColors.bg,backColors.fg)>=4.5&&contrast(backColors.bg,backColors.arrow)>=4.5,'Back text and arrow contrast '+JSON.stringify(backColors));

  for(const c of controls){assert.ok(c.height>=44);assert.ok((Math.max(lum(c.bg),lum(c.fg))+.05)/(Math.min(lum(c.bg),lum(c.fg))+.05)>=4.5,'Readable navigation control');}

  await btn(overview);await wait('document.querySelector("h2")?.textContent==='+JSON.stringify(overview));await wait('document.body.textContent.includes("1000.00")');
  if(role==='SUPER_ADMIN'&&width>=1024){
    assert.equal(await js('getComputedStyle(document.querySelector(".acct-nav")).display'),'none','Only the selected accounting section is shown');
    assert.equal(await js('document.querySelector(".acct-content").getBoundingClientRect().width>1000'),true);
  }

  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  await btn(back);await wait('document.querySelector("main h2")===null');
  await js('document.querySelector("[data-accounting-group=taxes]").click()');await wait('document.querySelector("[data-accounting-tab=rs]")');
  await js('document.querySelector("[data-accounting-tab=rs]").click()');await wait('document.querySelector("a[href*=eservices]")');
  assert.equal(await js('document.querySelector("a[href*=eservices]").getAttribute("href")'),'https://eservices.rs.ge/Login.aspx?redirect_url=http://eservices.rs.ge/Login.aspx');
  assert.ok(await js('document.querySelector("input[name=rsPassword]").type==="password"'));
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  assert.ok(await js('!Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==='+JSON.stringify(overview)+')'));
  assert.equal(await js('document.querySelectorAll("main .acct-back").length'),1);
  if(role==='ACCOUNTANT')assert.ok(await js('!document.querySelector("[data-accounting-group=settings]")'));
  await btn(back);await js('document.querySelector("[data-accounting-group=operations]").click()');await wait('document.querySelector("main input[name=sourceKey]")');assert.ok(await js('document.querySelector("main select[name=type]").value==="REVENUE_PAID"'));
  assert.ok(await js('Boolean(document.querySelector(".acct-empty"))'));
  if(width<500)assert.equal(await js('getComputedStyle(document.querySelector(".acct-nav")).display'),'none');
  assert.equal(await js('!!document.querySelector("[data-accounting-back=exit]")'),false,'Section Back remains a single step');

  if(role==='SUPER_ADMIN'&&width>=1024){
    await btn(back);await wait('document.querySelector("main").dataset.section==="home"');
    for(const group of ['workbench','operations','bank','staff','taxes','records','assistant','settings']){
      await js('document.querySelector("[data-accounting-group='+group+']").click()');
      if(group==='workbench'){assert.equal(await js('document.querySelector("main").dataset.section'),'home');await btn(overview);}
      await wait('document.querySelector("main").dataset.section!=="home"');
      assert.equal(await js('getComputedStyle(document.querySelector(".acct-nav")).display'),'none');
      const tabs=await js('[...document.querySelectorAll("[data-accounting-tab]")].map(e=>e.dataset.accountingTab)');
      for(const id of tabs){
        await js('document.querySelector("[data-accounting-tab='+id+']").click()');
        await wait('document.querySelector("main").dataset.section==='+JSON.stringify(id));
        assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'),id);
      }
      assert.ok(await js('document.documentElement.scrollWidth<=innerWidth+1'),group);
      await btn(back);await wait('document.querySelector("main").dataset.section==="home"');
    }
    console.log('PASS every accounting group and subsection remains reachable in compact desktop layout');
  }
  if(await js('document.querySelector("main").dataset.section!=="home"')){await btn(back);await wait('document.querySelector("main").dataset.section==="home"');}
  await js('document.querySelector("[data-accounting-back=exit]").click()');
  assert.equal(await js('window.__exit'),1,'Home Back invokes the provided destination');
  assert.equal(await js('window.__logout||0'),0,'Back is not logout');


 }
 assert.equal(writes,0);console.log('PASS accounting browser: 320/390/430/1440, Georgian/Russian/English navigation, isolated panels, RS link, masked password inputs, no external requests or writes.');
}finally{ws?.close();if(browser.exitCode===null&&browser.signalCode===null){const exited=new Promise(r=>browser.once('exit',r));browser.kill();await Promise.race([exited,delay(3000)]);}await server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
