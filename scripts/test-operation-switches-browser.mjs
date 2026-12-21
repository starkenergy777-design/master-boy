import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createServer} from 'vite';

const entryId=resolve('operation-switches-fixture.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {OperationSwitchPanel} from '/src/components/OperationSwitchPanel.tsx';
createRoot(document.getElementById('root')).render(<div className="mb-application"><div className="mb-site-frame p-3 text-white bg-slate-950"><OperationSwitchPanel lang={new URLSearchParams(location.search).get('lang')||'ka'}/></div></div>);
`;
const state={registration:{paused:false,revision:null},purchase:{paused:false,revision:null}};
const requests=[];
let lost=false,readUnavailable=false;
const server=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
 name:'operation-switches-fixture',resolveId(id){if(id==='/__switch-fixture.tsx'||id===entryId)return entryId;},load(id){if(id===entryId)return entry;},
 configureServer(vite){
  vite.middlewares.use(async(req,res,next)=>{
   const route=req.url.split('?')[0];
   if(route==='/__switches'){
    res.setHeader('Content-Type','text/html');
    res.end(await vite.transformIndexHtml(req.url,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/__switch-fixture.tsx"></script></body></html>'));
    return;
   }
   if(!route.startsWith('/api/v1/admin/operation-switches'))return next();
   res.setHeader('Content-Type','application/json');
   if(req.method==='GET'){if(readUnavailable){res.statusCode=503;res.end('{"code":"OPERATION_STATUS_UNAVAILABLE"}');return;}res.end(JSON.stringify(state));return;}
   assert.equal(req.method,'PUT');
   const chunks=[];for await(const b of req)chunks.push(b);
   const patch=JSON.parse(Buffer.concat(chunks).toString());
   const kind=route.split('/').at(-1);
   requests.push({kind,...patch});
   if(lost){res.statusCode=503;res.end('{"code":"OPERATION_STATUS_UNAVAILABLE"}');return;}
   assert.equal(patch.expectedRevision,state[kind].revision);
   state[kind]={paused:patch.paused,revision:'fixture-'+requests.length};
   res.end(JSON.stringify(state[kind]));
  });
 }
}]});
await server.listen();
const origin='http://127.0.0.1:'+server.httpServer.address().port;
const profile=await mkdtemp(join(tmpdir(),'mb-operation-switches-'));
const browser=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let ws;
try{
 let port;
 for(let i=0;i<200;i++){if(browser.exitCode!==null)break;try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(50);}}
 assert.ok(port,'Chrome starts');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 const waiting=new Map();let seq=0;
 ws.onmessage=({data})=>{const result=JSON.parse(data);const deferred=waiting.get(result.id);if(deferred){waiting.delete(result.id);result.error?deferred.reject(Error(result.error.message)):deferred.resolve(result.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;waiting.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evalJs=async expression=>{const v=await cdp('Runtime.evaluate',{expression,returnByValue:true});if(v.exceptionDetails)throw Error(v.exceptionDetails.exception?.description||v.exceptionDetails.text);return v.result.value;};
 const wait=async expression=>{for(let attempt=0;attempt<150;attempt++){try{if(await evalJs('Boolean('+expression+')'))return;}catch{}await delay(60);}throw Error('UI timeout: '+expression);};
 const click=selector=>evalJs('document.querySelector('+JSON.stringify(selector)+').click()');
 const panel='[data-operation-switches]', trigger=panel+' .grid button', group=panel+' [role=group] button';
 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*']});
 for(const [lang,width] of [['ka',320],['ru',390],['en',1440]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<500});
  await cdp('Page.navigate',{url:origin+'/__switches?lang='+lang});await wait('location.search==='+JSON.stringify('?lang='+lang)+' && document.querySelectorAll('+JSON.stringify(trigger)+').length===2 && !document.querySelector('+JSON.stringify(trigger)+').disabled');
  assert.ok(await evalJs('document.documentElement.scrollWidth<=innerWidth'));
  assert.ok(await evalJs('[...document.querySelectorAll('+JSON.stringify(trigger)+')].every(b=>b.getBoundingClientRect().height>=44 && getComputedStyle(b).backgroundColor==="rgb(185, 28, 28)")'));
  if(lang==='ka')assert.deepEqual(await evalJs('[...document.querySelectorAll('+JSON.stringify(trigger)+')].map(b=>b.textContent)'),['რეგისტრაციების გათიშვა','შესყიდვების გათიშვა']);
  if(lang==='ka')assert.deepEqual(await evalJs('[...document.querySelectorAll("[data-operation-status]")].map(e=>[e.textContent,e.nextElementSibling.dataset.emergencySwitch])'),[['პოზიცია 1: ჩართულია','registration'],['პოზიცია 1: ჩართულია','purchase']]);
  const start=requests.length;
  await click(trigger);await wait('document.querySelector('+JSON.stringify(group)+')');
  assert.equal(requests.length,start);
  await click(group+':last-child');assert.equal(requests.length,start);
  await click(trigger);await click(group+':first-of-type');await wait('document.querySelectorAll('+JSON.stringify(panel+' p[role=status]')+')[0]?.textContent!==document.querySelectorAll('+JSON.stringify(panel+' p[role=status]')+')[1]?.textContent');
  assert.equal(state.registration.paused,true);assert.equal(state.purchase.paused,false);
  if(lang==='ka')assert.equal(await evalJs('document.querySelector("[data-operation-status=registration]").textContent'),'პოზიცია 0: რეგისტრაციები გამორთულია');
  const label={ka:'რეგისტრაციები გამორთულია',ru:'Регистрации отключены',en:'Registrations disabled'}[lang];
  assert.deepEqual(await evalJs('[...document.querySelectorAll("[data-operation-paused]")].map(e=>[e.textContent,getComputedStyle(e).color])'),[[label,'rgb(185, 28, 28)']]);
  await click(trigger);await click(group+':first-of-type');await wait('document.querySelectorAll('+JSON.stringify(panel+' p[role=status]')+')[0]?.textContent===document.querySelectorAll('+JSON.stringify(panel+' p[role=status]')+')[1]?.textContent');
  assert.equal(state.registration.paused,false);
 }
 const purchase=panel+' [data-emergency-switch=purchase]';
 const slide=async (selector,dx)=>{
  const v=await evalJs('(()=>{const b=document.querySelector('+JSON.stringify(selector)+');b.scrollIntoView({block:"center"});const s=b.querySelector("[data-emergency-track]").getBoundingClientRect();return {x:s.left+s.width/2,y:s.top+s.height/2};})()');
  await cdp('Input.dispatchMouseEvent',{type:'mousePressed',x:v.x,y:v.y,button:'left',buttons:1,clickCount:1});
  await cdp('Input.dispatchMouseEvent',{type:'mouseMoved',x:v.x+dx,y:v.y,button:'left',buttons:1});
  await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',x:v.x+dx,y:v.y,button:'left',buttons:0,clickCount:1});
  await wait('document.querySelector('+JSON.stringify(group)+')');
  await click(group+':first-of-type');
 };
 assert.equal(await evalJs('document.querySelector('+JSON.stringify(purchase)+').getAttribute("aria-checked")'),'true');
 await slide(purchase,-28);
 await wait('document.querySelector('+JSON.stringify(purchase)+')?.textContent.includes("Resume purchases")');
 assert.ok(await evalJs('!document.querySelector('+JSON.stringify(trigger)+').disabled'));
 assert.equal(await evalJs('document.querySelector('+JSON.stringify(purchase)+').getAttribute("aria-checked")'),'false');
 lost=true;
 await click(trigger);await click(group+':first-of-type');
 await wait('document.querySelector('+JSON.stringify(panel+' [role=alert]')+') && !document.querySelector('+JSON.stringify(trigger)+').disabled');
 assert.equal(await evalJs('document.querySelectorAll('+JSON.stringify(trigger)+').length'),2);
 assert.equal(state.registration.paused,false);assert.equal(state.purchase.paused,true);
 readUnavailable=true;
 await click(trigger);await click(group+':first-of-type');
 await wait('document.querySelectorAll('+JSON.stringify(panel+' [role=alert]')+').length===2');
 assert.ok(await evalJs('[...document.querySelectorAll('+JSON.stringify(trigger)+')].every(b=>b.disabled && getComputedStyle(b).backgroundColor==="rgb(185, 28, 28)")'));
 lost=false;readUnavailable=false;
 await click(panel+' button:not([data-emergency-switch])');await wait('!document.querySelector('+JSON.stringify(trigger)+').disabled');
 assert.ok(await evalJs('document.querySelector('+JSON.stringify(purchase)+').textContent.includes("Resume purchases")'));
 await click(trigger);await click(group+':first-of-type');
 await wait('document.querySelector('+JSON.stringify(trigger)+')?.textContent.includes("Resume registrations")');
 assert.equal(state.registration.paused,true);assert.equal(state.purchase.paused,true);
 assert.deepEqual(await evalJs('[...document.querySelectorAll("[data-operation-paused]")].map(e=>[e.textContent,getComputedStyle(e).color])'),[['Registrations disabled','rgb(185, 28, 28)'],['Payments disabled','rgb(185, 28, 28)']]);
 await slide(purchase,28);
 await wait('document.querySelector('+JSON.stringify(purchase)+')?.getAttribute("aria-checked")==="true"');
 assert.equal(state.registration.paused,true);assert.equal(state.purchase.paused,false);
 console.log('AUDIT 3 PASS: mobile/desktop controls in all three languages; cancel sends nothing, durable status, independent pause/resume, failure never shows a false success.');
}finally{
 ws?.close();browser.kill();await new Promise(resolve=>browser.exitCode!==null||browser.signalCode!==null?resolve():browser.once('exit',resolve));await server.close();await rm(profile,{recursive:true,force:true,maxRetries:3});
}
