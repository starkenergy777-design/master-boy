// Synthetic loopback-only UI regression: no production login, cookies or API access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry = "import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport '/src/index.css';\nlocalStorage.setItem('mb_browser_session','1');localStorage.setItem('mb_lang','ka');\nconst nativeFetch=window.fetch.bind(window);\nwindow.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(url.endsWith('/auth/me'))return Promise.resolve(new Response(JSON.stringify({id:'synthetic-superadmin',roles:['SUPER_ADMIN'],phone:'+995555000000',status:'ACTIVE'}),{headers:{'Content-Type':'application/json'}}));return url.includes('/api/')?new Promise(()=>{}):nativeFetch(input,init);};\nconst {default:App}=await import('/src/App.tsx');\ncreateRoot(document.getElementById('root')).render(<App/>);";
const entryId = path.resolve('.superadmin-ui-regression.tsx');
const preview = await createServer({
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'isolated-superadmin-ui',
    resolveId(id){if(id==='/__superadmin-ui.tsx'||id===entryId)return entryId;},
    load(id){if(id===entryId)return entry;},
    configureServer(server){server.middlewares.use('/__superadmin-ui',async(req,res,next)=>{if(req.url!=='/' && req.url!=='')return next();
      res.setHeader('Content-Type','text/html');
      res.end(await server.transformIndexHtml('/__superadmin-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script type="application/json" id="mb-public-page">{"screen":"superadmin"}</script><div id="root"></div><script type="module" src="/__superadmin-ui.tsx"></script></body></html>'));
    });}
  }]
});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-admin-ui-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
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
 const visibleButtons=()=>evaluate("(()=>{const p=document.getElementById('superadmin-administrators-panel');return [...p.querySelectorAll('button')].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden').map(b=>b.textContent.trim());})()");
 const tap=async(selector,mobile)=>{
  const rect=await evaluate("(()=>{const b=document.querySelector("+JSON.stringify(selector)+");if(!b)throw Error('Button missing');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  if(mobile){await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else{await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...rect});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...rect});}
 };
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
 await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,mobile] of [[390,844,true],[320,568,true],[1440,900,false]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await cdp('Page.navigate',{url:origin+'/__superadmin-ui'});
  await wait("document.getElementById('superadmin-administrators-toggle')");
  assert.deepEqual(await visibleButtons(),[]);
  await tap('#superadmin-administrators-toggle',mobile);
  await wait("document.getElementById('superadmin-administrators-toggle').getAttribute('aria-expanded')==='true'");
  assert.deepEqual(await visibleButtons(),['ადმინისტრატორების საერთო ჩატი','ადმინისტრატორების მართვა']);
  assert.equal(await evaluate("[...document.querySelectorAll('.superadmin-dashboard button')].filter(b=>b.getClientRects().length && getComputedStyle(b).visibility!=='hidden').length"),3,'Only the group toggle and two administrator buttons may be visible');
  await tap('#superadmin-admins-toggle',mobile);
  await wait("document.getElementById('superadmin-admins-toggle').getAttribute('aria-expanded')==='true'");
  assert.ok((await visibleButtons()).includes('ადმინისტრატორის შექმნა'));
  await tap('#superadmin-admins-toggle',mobile);
  await wait("document.getElementById('superadmin-admins-toggle').getAttribute('aria-expanded')==='false'");
  assert.equal((await visibleButtons()).length,2);
  await tap('button[aria-controls="staff-group-chat-panel"]',mobile);
  await wait("document.querySelector('button[aria-controls=\"staff-group-chat-panel\"]').getAttribute('aria-expanded')==='true'");
  await tap('button[aria-controls="staff-group-chat-panel"]',mobile);
  await tap('#superadmin-administrators-toggle',mobile);
  await wait("document.getElementById('superadmin-administrators-toggle').getAttribute('aria-expanded')==='false'");
  assert.deepEqual(await visibleButtons(),[]);
  assert.equal(await evaluate("document.getElementById('superadmin-adviser-toggle').getClientRects().length>0"),true,'Other cabinet sections return after leaving Administrators');
  await evaluate("window.dispatchEvent(new Event('masterboy-open-staff-chat'))");
  await wait("document.getElementById('superadmin-administrators-toggle').getAttribute('aria-expanded')==='true' && document.querySelector('button[aria-controls=\"staff-group-chat-panel\"]').getAttribute('aria-expanded')==='true'");
  console.log('PASS: administrator group touch/click, exactly two initial buttons, management, chat, collapse and push opening at '+width+'x'+height);
 }
} finally {
 ws?.close();chrome.kill();await preview.close();
 await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));
 await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
