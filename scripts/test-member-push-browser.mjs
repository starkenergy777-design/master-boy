import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createServer} from 'vite';

const fixture=resolve('member-push-fixture.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';
import {api} from '/src/api.ts';
import {MemberPushPanel} from '/src/components/MemberPushPanel.tsx';
import {MemberPushAdminPanel} from '/src/components/MemberPushAdminPanel.tsx';
const query=new URLSearchParams(location.search),lang=query.get('lang')||'ka';
let sub=null,enabled=false,permission='default',calls=[],schedule={enabled:false,weekday:1,hour:10,lastRunAt:null};
window.calls=calls;window.allow=true;window.fail=false;
const manager={getSubscription:async()=>sub,subscribe:async()=>{sub={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',toJSON:()=>({endpoint:sub.endpoint,keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}}),unsubscribe:async()=>{sub=null;return true;}};return sub;}};
const reg={pushManager:manager,getNotifications:async()=>[]};
Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{getRegistration:async()=>reg,ready:Promise.resolve(reg)}});
Object.defineProperty(window,'PushManager',{configurable:true,value:function(){}});
Object.defineProperty(window,'Notification',{configurable:true,value:{get permission(){return permission},requestPermission:async()=>{calls.push('permission');permission=window.allow?'granted':'denied';return permission;}}});
api.request=async(path,options={})=>{
 calls.push({path,body:JSON.parse(options.body||'{}')});
 if(path==='/member-push/status')return {enabled,device:!!sub&&enabled};
 if(path==='/member-push/key')return {key:'B'+'A'.repeat(86)};
 if(path==='/member-push/enable'){if(window.fail)throw Error('synthetic');enabled=true;return {ok:true};}
 if(path==='/member-push/disable'){enabled=false;return {ok:true};}
 if(path==='/admin/member-push'){if(options.method==='PUT')schedule=JSON.parse(options.body);return schedule;}
 throw Error('Unexpected route '+path);
};
createRoot(document.getElementById('root')).render(query.has('admin')?<MemberPushAdminPanel lang={lang}/>:<MemberPushPanel lang={lang}/>);
`;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'member-push-test',resolveId(id){if(id==='/__member-push.tsx'||id===fixture)return fixture;},load(id){if(id===fixture)return entry;},
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!['/__member-push'].includes(req.url.split('?')[0]))return next();
    res.setHeader('Content-Type','text/html');
    res.end(await server.transformIndexHtml(req.url,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/__member-push.tsx"></script></body></html>'));
  });}
}]});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await mkdtemp(join(tmpdir(),'mb-member-push-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));let ws;
try {
 let port;
 for(let retry=0;retry<200;retry++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await pause(50);}}
 assert.ok(port,'Chrome starts');
 const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;
 const pending=new Map();
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.method==='Runtime.exceptionThrown')console.error(m.params.exceptionDetails.exception?.description);const request=pending.get(m.id);if(request){pending.delete(m.id);m.error?request[1](Error(m.error.message)):request[0](m.result);}};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,[resolve,reject]);ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const result=await cdp('Runtime.evaluate',{expression,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
 const wait=async expression=>{for(let retry=0;retry<200;retry++){try{if(await evaluate(expression))return;}catch{}await pause(50);}throw Error('UI timeout: '+expression);};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*']});
 const locales=[['ka',320,'ჩართე აქციები და სიახლეები','გამორთე შეტყობინებები'],['ru',390,'Включить акции и новости','Отключить уведомления'],['en',1440,'Enable offers and news','Turn off notifications']];
 const click=async text=>evaluate(`[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}).click()`);
 for(const [lang,width,on,off] of locales){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<500});
   await cdp('Page.navigate',{url:origin+'/__member-push?lang='+lang});
   await wait(`[...document.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(on)})`);
   assert.equal(await evaluate("calls.includes('permission')"),false);
   assert.equal(await evaluate("calls.some(x=>x.path==='/member-push/enable')"),false);
   assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
   await evaluate('window.fail=true');
   await click(on);await wait('!!document.querySelector("[role=alert]")');
   assert.equal(await evaluate(`[...document.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(off)})`),false);
   await evaluate('window.fail=false');await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(on)});b.click();b.click();})()`);
   await wait(`[...document.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(off)})`);
   assert.equal(await evaluate("calls.filter(x=>x.path==='/member-push/enable').at(-1).body.consentVersion"),'member-marketing-push-v1');
   assert.equal(await evaluate("calls.filter(x=>x.path==='/member-push/enable').length"),2,'one failed and one valid consent only');
   await click(off);await wait(`[...document.querySelectorAll('button')].some(b=>b.textContent===${JSON.stringify(on)})`);
   assert.ok(await evaluate("calls.some(x=>x.path==='/member-push/disable')"));
 }
 await cdp('Page.navigate',{url:origin+'/__member-push?lang=en'});
 await wait("document.querySelector('button')?.textContent==='Enable offers and news'");
 await evaluate('window.allow=false');await click('Enable offers and news');await wait('!!document.querySelector("[role=alert]")');
 assert.equal(await evaluate("calls.some(x=>x.path==='/member-push/enable')"),false);
 await cdp('Page.navigate',{url:origin+'/__member-push?lang=en&admin=1'});
 await wait("document.querySelector('button')?.textContent==='Weekly push notifications'");
 await click('Weekly push notifications');await wait("!!document.querySelector('input[type=checkbox]')");
 assert.equal(await evaluate("document.querySelector('input[type=checkbox]').checked"),false);
 await evaluate("document.querySelector('input[type=checkbox]').click()");await click('Save');
 await wait("document.body.innerText.includes('Saved')");
 assert.equal(await evaluate("calls.filter(x=>x.path==='/admin/member-push').at(-1).body.enabled"),true);
 console.log('PASS: localized mobile/desktop consent; no automatic permission; denial; save error; explicit opt-in; withdrawal; admin independent schedule.');
}finally{
 ws?.close();
 chrome.kill();
 await new Promise(resolve=>chrome.exitCode!==null?resolve():chrome.once('exit',resolve));
 await preview.close();
 await rm(profile,{recursive:true,force:true,maxRetries:3});
}
