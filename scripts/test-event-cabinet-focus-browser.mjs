// Synthetic loopback-only UI regression: no production login, cookies or API access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/index.css';
localStorage.setItem('mb_browser_session','1');
localStorage.setItem('mb_lang','en');
const realFetch=fetch.bind(window);
const regular=location.search.includes('role=regular');
window.fetch=(input,opts)=>{
  const url=new URL(String(input instanceof Request?input.url:input),location.href);
  if(!url.pathname.startsWith('/api/v1/'))return realFetch(input,opts);
  const p=url.pathname.slice(7);
  const reply=(data)=>Promise.resolve(Response.json(data));
  if(p==='/auth/me')return reply({id:'fixture-staff',roles:[regular?'ADMIN':'SUPER_ADMIN'],phone:'+995555010000',status:'ACTIVE'});
  if(p==='/events/availability'||p==='/restaurants/availability')return reply({enabled:true});
  if(p==='/events/owner/availability')return reply({enabled:true});
  if(p==='/events/admin/access')return reply({kinds:['hall']});
  if(p==='/events/admin/listings')return reply({listings:[],hasMore:false,nextCursor:null});
  if(p==='/cities'||p==='/professions'||p==='/admin/top15/prices'||p==='/admin/top15/members')return reply([]);
  if(p==='/admin/craftsmen'||p==='/admin/reports')return reply({content:[],totalPages:1});
  return new Promise(()=>{});
};
const {default:App}=await import('/src/App.tsx');
createRoot(document.getElementById('root')).render(<App/>);
`;
const entryId = path.resolve('.event-focus-ui-regression.tsx');
const preview = await createServer({
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'isolated-event-focus-ui',
    resolveId(id){if(id==='/__event-focus-ui.tsx'||id===entryId)return entryId;},
    load(id){if(id===entryId)return entry;},
    configureServer(server){server.middlewares.use('/__event-focus-ui',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();
      res.setHeader('Content-Type','text/html');
      res.end(await server.transformIndexHtml('/__event-focus-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script type="application/json" id="mb-public-page">{"screen":"superadmin"}</script><div id="root"></div><script type="module" src="/__event-focus-ui.tsx"></script></body></html>'.replace('{"screen":"superadmin"}',JSON.stringify({screen:req.url?.includes('role=regular')?'admin':'superadmin'}))));
    });}
  }]
});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-event-focus-ui-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try {
 let port;
 for(let n=0;n<100;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
 assert.ok(port,'Chrome startup');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const requests=new Map();
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const r=requests.get(m.id);requests.delete(m.id);if(m.error)r?.reject(Error(JSON.stringify(m.error)));else r?.resolve(m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate('Boolean('+expression+')'))return;await delay(100);}throw Error('UI timeout: '+expression+'\n'+await evaluate('document.body.innerText'));};

 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*/*']});
 const visible=selector=>'Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).some(x=>x.getClientRects().length&&!x.closest("[hidden]"))';
 const hidden=selector=>'!('+visible(selector)+')';
 const click=async selector=>{await wait(visible(selector));await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');};
 for(const mode of ['phone','desktop'])for(const role of ['super','regular']){
   const mobile=mode==='phone';
   await cdp('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:850,deviceScaleFactor:1,mobile});
   await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
   await cdp('Page.navigate',{url:origin+'/__event-focus-ui?role='+role});
   const panel=role==='super'?'#superadmin-events-panel':'#events-admin-tab';
   const launch=role==='super'?'#superadmin-events-toggle':'[aria-controls="events-admin-tab"]';
   const adjacent=role==='super'?'#superadmin-restaurants-toggle':'.admin-console-tabs';
   await wait(visible(adjacent));
   await click(launch);
   const eventButton=label=>'Array.from(document.querySelectorAll('+JSON.stringify(panel+' button')+')).find(b=>b.getClientRects().length&&b.textContent.trim()==='+JSON.stringify(label)+')';
   await wait(eventButton('Apartments'));
   if(role==='regular')assert.equal(await evaluate('Boolean('+eventButton('Holiday homes and cottages')+')'),false);
   await evaluate(eventButton('Apartments')+'.click()');
   await wait(eventButton('Manage listings'));
   await evaluate(eventButton('Manage listings')+'.click()');
   await wait(visible(panel+' [data-testid="events-admin"]'));
   await wait(visible('.mb-topbar button'));
   assert.equal(await evaluate(hidden(adjacent)),true,'adjacent cabinet selection is hidden');
   assert.equal(await evaluate(hidden(launch)),true,'original Events menu row is hidden');
   assert.equal(await evaluate('document.querySelectorAll(".mb-topbar button").length'),1,'focused top bar exposes only Back');
   assert.equal(await evaluate('!!document.querySelector(".mb-navbar")'),false,'focused Events hides global bottom navigation');
   assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(panel+' > header button')+').length'),0,'no duplicate Back');
   if(mobile){
     await evaluate('history.back()');
     await wait(hidden(panel+' [data-testid="events-admin"]')+' && '+eventButton('Manage listings'));
     await evaluate('history.back()');
     await wait(eventButton('Apartments')+' && !('+eventButton('Manage listings')+')');
     await evaluate('history.back()');
   }else await click('.mb-topbar button');
   await wait(visible(launch)+' && '+hidden(panel));
   assert.equal(await evaluate(visible(adjacent)),true,'Back restores the previous cabinet');
   await click(launch);
   await wait(visible(panel));
   await evaluate("window.dispatchEvent(new Event('masterboy-open-staff-chat'))");
   await wait(visible('#staff-group-chat-panel')+' && '+hidden(panel));
   console.log('PASS: Events isolation, '+mode+' Back, and staff chat push: '+role);
 }

}finally{
 ws?.close();
 if(chrome.exitCode===null){chrome.kill('SIGKILL');await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),delay(1000)]);}
 await preview.close();
 await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
