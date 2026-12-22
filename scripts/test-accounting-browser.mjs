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
createRoot(document.getElementById('root')).render(<div className="mb-application bg-slate-950"><AccountingScreen lang={p.get('lang')||'ka'} currentUser={{id:'fixture',roles:[p.get('role')||'ACCOUNTANT'],phone:'synthetic'}} onLogout={()=>{}}/></div>);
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
 ['ka',1440,'SUPER_ADMIN','უკან','საშემოსავლო სამსახური','ფინანსური მიმოხილვა','ბუღალტრის კაბინეტი']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
  await cdp('Page.navigate',{url:origin+'/__accounting?lang='+lang+'&role='+role});await wait('document.querySelector("h1")?.textContent==='+JSON.stringify(header));
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  assert.equal(await js('Array.from(document.querySelectorAll("main div.grid button")).length'),role==='SUPER_ADMIN'?14:13);
  await btn(overview);await wait('document.querySelector("h2")?.textContent==='+JSON.stringify(overview));await wait('document.body.textContent.includes("1000.00")');
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  await btn(back);await wait('Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==='+JSON.stringify(rs)+')');
  await btn(rs);await wait('document.querySelector("a[href*=eservices]")');
  assert.equal(await js('document.querySelector("a[href*=eservices]").getAttribute("href")'),'https://eservices.rs.ge/Login.aspx?redirect_url=http://eservices.rs.ge/Login.aspx');
  assert.ok(await js('document.querySelector("input[name=rsPassword]").type==="password"'));
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'));
  assert.ok(await js('!Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==='+JSON.stringify(overview)+')'));
 }
 assert.equal(writes,0);console.log('PASS accounting browser: 320/390/430/1440, Georgian/Russian/English navigation, isolated panels, RS link, masked password inputs, no external requests or writes.');
}finally{ws?.close();browser.kill();await server.close();await rm(profile,{recursive:true,force:true});}
