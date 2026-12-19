// Real components in an isolated loopback browser with synthetic credentials.
// Native OS installation/password-manager prompts are simulated, never sent to production.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/index.css';
import {AndroidFrame} from '/src/components/AndroidFrame.tsx';
import {AppSharePanel} from '/src/components/AppSharePanel.tsx';
import {LoginScreen} from '/src/screens/LoginScreen.tsx';
const params=new URLSearchParams(location.search);
const lang=params.get('lang')||'ka',auto=params.has('auto');
const syntheticPhone='+995555123123',syntheticPassword='Fixture password 123';
const user={id:'fixture',roles:['CRAFTSMAN'],status:'ACTIVE',phone:syntheticPhone};
window.__uiErrors=[];window.addEventListener('error',e=>window.__uiErrors.push(e.message));
window.__login=null;window.__installCalls=0;window.__autoCalls=0;window.__nativeStores=0;window.__nativeGets=0;window.__nativePrevent=0;
if(params.has('native')||auto){
 Object.defineProperty(window,'PasswordCredential',{configurable:true,value:class {constructor({id,password}){this.id=id;this.password=password;this.type='password';}}});
 Object.defineProperty(navigator,'credentials',{configurable:true,value:{
  async store(credential){if(credential.id!==syntheticPhone||credential.password!==syntheticPassword)throw Error('fixture credential mismatch');window.__nativeStores++;return credential;},
  async get(options){window.__nativeGets++;if(options.mediation!=='silent'||options.password!==true)throw Error('non-silent auto prompt');return {type:'password',id:syntheticPhone,password:syntheticPassword};},
  async preventSilentAccess(){window.__nativePrevent++;}
 }});
}

const original=fetch.bind(window);
window.fetch=(url,init)=>{if(!String(url).includes('/api/v1/'))return original(url,init);
 if(String(url).includes('/auth/password/login')){
   const data=JSON.parse(init.body);window.__login={phone:data.phone,match:data.password===syntheticPassword};
   if(data.craftsmanAutoSignIn===true){if(data.expectedUserId!==user.id)throw Error('Missing expected account');window.__autoCalls++;}
   return Promise.resolve(Response.json({sessionEstablished:true,user,isNewUser:false,hasCraftsmanProfile:true}));
 }
 const p=String(url).split('/api/v1')[1].split('?')[0];
 if(p==='/auth/me'&&window.__autoCalls===1)return Promise.resolve(Response.json(user));
 if(p==='/auth/me')return Promise.resolve(Response.json({code:'INVALID_TOKEN'},{status:401}));
 if(p==='/auth/logout')return Promise.resolve(Response.json({success:true}));
 if(p==='/top15/price')return Promise.resolve(Response.json({amountMinor:1000,currency:'GEL'}));
 if(p==='/top15/providers'||p==='/public/tools/cities'||p==='/cities'||p==='/professions'||p==='/top15/me/memberships'||p==='/payments/bog/pending')return Promise.resolve(Response.json([]));
 if(p==='/craftsmen/me')return Promise.resolve(Response.json({registered:true,craftsman:{id:'fixture-craft',userId:user.id,name:'Synthetic Master',phone:user.phone,status:'ACTIVE',photos:[],cityId:'fixture-city',professionId:'fixture-prof',workingHours:{}},top15FocusRequired:false,additionalProfessions:[]}));
 if(p==='/craftsmen/me/financial-terms')return Promise.resolve(Response.json({accepted:true}));
 if(p==='/craftsmen/me/listing')return Promise.resolve(Response.json({status:'ACTIVE',secondsRemaining:12345,price:{amountMinor:0,currency:'GEL'}}));
 if(p==='/public/home-top15')return Promise.resolve(Response.json({cards:[],serverNow:new Date().toISOString(),refreshAt:new Date(Date.now()+3600000).toISOString()}));
 return Promise.resolve(Response.json({enabled:false}));
};

const root=createRoot(document.getElementById('root'));
function Fixture(){const [login,setLogin]=React.useState(false);return <AndroidFrame><div className="mb-screen-viewport flex-1 overflow-y-auto"><div className="mb-home min-w-0 p-2"><AppSharePanel lang={lang} compact className="mb-home-share"/></div>{login?<p id="fixture-login-done">Signed in</p>:<LoginScreen lang={lang} onBack={()=>{}} onLoginSuccess={()=>setLogin(true)}/>}</div></AndroidFrame>;}
if(auto){localStorage.setItem('mb_lang',lang);const {default:App}=await import('/src/App.tsx');root.render(<App/>);}else root.render(<Fixture/>);
`;
const id=path.resolve('.mb-pwa-login-fixture.tsx');
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'pwa-login-fixture',resolveId(src){if(src==='/__pwa_login_fixture.tsx'||src===id)return id;},load(src){if(src===id)return entry;},configureServer(server){server.middlewares.use('/__pwa_login',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__pwa_login','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script src="/app-bootstrap.js"></script><script type="module" src="/__pwa_login_fixture.tsx"></script></body></html>'));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mb-pwa-login-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='';chrome.stderr.on('data',x=>{stderr=(stderr+String(x)).slice(-3000)});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try {
 let port;for(let i=0;i<300;i++){if(chrome.exitCode!==null)break;try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await delay(100);}assert.ok(port,'Chrome startup '+stderr);
 const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let seq=0;const pending=new Map();ws.onmessage=({data})=>{const r=JSON.parse(data);if(!r.id)return;const p=pending.get(r.id);pending.delete(r.id);r.error?p?.reject(Error(JSON.stringify(r.error))):p?.resolve(r.result);};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate('Boolean('+expression+')'))return;await delay(100);}throw Error('UI timeout: '+expression+' '+JSON.stringify(await evaluate(`({screen:document.querySelector('[data-screen]')?.dataset.screen,gets:window.__nativeGets,calls:window.__autoCalls,errors:window.__uiErrors})`)));};
 await cdp('Page.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[430,932,'en'],[1440,900,'en']]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
   await cdp('Network.clearBrowserCookies');await cdp('Page.navigate',{url:origin+'/__pwa_login?lang='+lang});await wait('document.querySelector(".mb-login form input[type=password]")');
   const fields=await evaluate(`(()=>{const f=document.querySelector('.mb-login form');return [...f.querySelectorAll('input')].map(e=>({type:e.type,id:e.id,name:e.name,autocomplete:e.autocomplete}));})()`);
   assert.ok(fields.some(f=>f.type==='tel'&&f.id&&f.name&&f.autocomplete==='username'),JSON.stringify(fields));
   assert.ok(fields.some(f=>f.type==='password'&&f.id&&f.name&&f.autocomplete==='current-password'),JSON.stringify(fields));
   await evaluate(`(()=>{const event=new Event('beforeinstallprompt',{cancelable:true});Object.defineProperty(event,'prompt',{value:async()=>{if(++window.__installCalls>1)throw Error('stale duplicate prompt');}});Object.defineProperty(event,'userChoice',{value:Promise.resolve({outcome:'dismissed'})});window.dispatchEvent(event);})()`);
   const clickInstall='document.querySelector(".mb-home-share > button").click()';
   await evaluate(clickInstall);await wait('window.__installCalls===1&&!document.querySelector(".mb-home-share > button").disabled');
   await evaluate(clickInstall);await wait('document.querySelector("[data-share-instructions]")');
   assert.equal(await evaluate('window.__installCalls'),1,'One native prompt per event');
   const layout=await evaluate(`(()=>{const p=document.querySelector('[data-share-instructions]'),c=p.querySelector('.mb-share-close'),r=p.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,w:innerWidth,h:innerHeight,text:parseFloat(getComputedStyle(p.querySelector('p')).fontSize),close:c?.getBoundingClientRect().height??0}})()`);
   assert.ok(layout.left>=0&&layout.right<=layout.w+1&&layout.top>=0&&layout.bottom<=layout.h+1,JSON.stringify(layout));
   if(width<980)assert.ok(layout.text>=14&&layout.close>=44,JSON.stringify(layout));
   await evaluate('document.querySelector(".mb-share-close").click()');
   // Native autofill can fill DOM values before React runs any change handler.
   await evaluate(`(()=>{const f=document.querySelector('.mb-login form'),setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(f.querySelector('input[type=tel]'),'+995555123123');setter.call(f.querySelector('input[type=password]'),'Fixture password 123');f.requestSubmit();})()`);
   await wait('document.querySelector("#fixture-login-done")');
   assert.deepEqual(await evaluate('window.__login'),{phone:'+995555123123',match:true});
   assert.equal(await evaluate('JSON.stringify({...localStorage}).includes("Fixture password 123")'),false);
   console.log('PASS: install fallback, one prompt, password-manager metadata and synthetic native autofill at '+width+'×'+height+' '+lang);
 }
 // Explicit opt-in is required before any simulated native store.
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cdp('Page.navigate',{url:origin+'/__pwa_login?lang=ka&native=1'});
 await wait("document.querySelector('.mb-login input[name=remember-craftsman]')");
 await evaluate(`(()=>{const f=document.querySelector('.mb-login form'),setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;f.querySelector('input[name="remember-craftsman"]').checked=true;setter.call(f.querySelector('input[type=tel]'),'+995555123123');setter.call(f.querySelector('input[type=password]'),'Fixture password 123');f.requestSubmit();})()`);
 await wait('window.__nativeStores===1&&localStorage.getItem("mb_craftsman_auto_signin_v1")');
 await cdp('Page.navigate',{url:origin+'/__pwa_login?lang=ka&auto=1'});
 await wait("window.__autoCalls===1&&document.querySelector('[data-screen=dashboard]')");
 assert.equal(await evaluate('window.__nativeGets'),1,'One silent native retrieval after simulated cookie expiry');
 assert.ok(!await evaluate('JSON.stringify({...localStorage}).includes("Fixture password 123")'));
 await wait('document.querySelector(".mb-logout-action")');
 await evaluate('document.querySelector(".mb-logout-action").click()');
 await wait('!localStorage.getItem("mb_craftsman_auto_signin_v1")&&window.__nativePrevent===1');
 await cdp('Page.navigate',{url:origin+'/__pwa_login?lang=ka&auto=1'});
 await wait('document.querySelector(".mb-home")');
 await delay(500);
 assert.equal(await evaluate('window.__nativeGets'),0,'Explicit logout prevents startup native retrieval');
 console.log('PASS: opted-in native password manager automatically enters craftsman cabinet on simulated expiry; explicit logout prevents repeat.');
 await cdp('Browser.close');
}finally{ws?.close();chrome.kill();await preview.close();await delay(500);await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
