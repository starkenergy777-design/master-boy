import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {createServer} from 'vite';

const fixture=resolve('service-policies-fixture.tsx');
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';
import '/src/index.css';
import {api} from '/src/api.ts';
import {PlatformInformationScreen} from '/src/screens/PlatformInformationScreen.tsx';
import {ServicePolicyLinks} from '/src/components/ServicePolicyLinks.tsx';
const lang=new URLSearchParams(location.search).get('lang')||'ka';
localStorage.setItem('mb_lang',lang);
api.setLanguage(lang);
api.getPlatformInformation=async()=>({merchant:{legalName:'Fixture operator',identificationCode:'000000000',address:'Fixture address',phone:'+995555010000',email:'policy@example.invalid'},listing:{amountMinor:0,currency:'GEL'},top15:[]});
const root=createRoot(document.getElementById('root'));
if(location.pathname==='/platform-info'){
  const bootstrap=document.createElement('script');bootstrap.id='mb-public-page';bootstrap.type='application/json';bootstrap.textContent=JSON.stringify({screen:'platform-info'});document.head.append(bootstrap);
  const oldFetch=window.fetch.bind(window);
  window.fetch=(input,opts)=>new URL(String(input),location.href).pathname.startsWith('/api/')?Promise.resolve(Response.json({}, {status:404})):oldFetch(input,opts);
  const {default:App}=await import('/src/App.tsx');
  root.render(<App/>);
}else root.render(<><aside><ServicePolicyLinks lang={lang}/></aside><form onSubmit={event=>{event.preventDefault();document.body.dataset.submitted='true';}}><input aria-label="Draft" defaultValue="Must stay"/><ServicePolicyLinks lang={lang} topics={['holiday-apartments','holiday-homes']}/></form></>);
`;
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{
  name:'service-policies-test',resolveId(id){if(id==='/__service-policies.tsx'||id===fixture)return fixture;},load(id){if(id===fixture)return entry;},
  configureServer(server){server.middlewares.use(async(req,res,next)=>{
    if(!['/platform-info','/__service-policies'].includes(req.url.split('?')[0]))return next();
    res.setHeader('Content-Type','text/html');
    res.end(await server.transformIndexHtml(req.url,'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script type="module" src="/__service-policies.tsx"></script></body></html>'));
  });}
}]});
await preview.listen();
const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await mkdtemp(join(tmpdir(),'mb-service-policies-'));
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
 const ids=['privacy','payments','craftsmen','restaurants','holiday-apartments','holiday-homes'];
 const labels={ka:'დასასვენებელი სახლები და კოტეჯები',ru:'Дома и коттеджи для отдыха',en:'Holiday homes and cottages'};
 for(const [lang,width] of [['ka',320],['ru',390],['en',1440]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:width<500});
   await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<500});
   await cdp('Page.navigate',{url:origin+'/platform-info?lang='+lang+'#holiday-homes'});
   await wait('document.querySelector("#holiday-homes[open]") && location.hash==="#holiday-homes" && location.search===""');
   assert.equal(await evaluate('document.querySelector("#holiday-homes summary").textContent'),labels[lang]);
   for(const id of ids)assert.ok(await evaluate('Boolean(document.querySelector('+JSON.stringify('details#'+id+' > summary')+'))'),id);
   assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'));
   await evaluate('document.querySelector("#privacy summary").click()');
   await wait('document.querySelector("#privacy[open]") && !document.querySelector("#holiday-homes[open]")');
   await wait('Boolean(document.querySelector("#privacy a[href=\'mailto:policy@example.invalid\']"))');
   const publicCopy=await evaluate('document.querySelector("#root").textContent');
   assert.doesNotMatch(publicCopy,/\b(?:Supabase|Render|OpenAI|Gemini|GoSMS|PostgreSQL|GitHub|Node\.js)\b/i,`${lang}: public policy copy must not name internal providers`);
   const privacy=await evaluate('document.querySelector("#privacy").textContent');
   const required={ka:['მონაცემთა შენახვის','AI ჩატში','საქართველოს ფარგლებს გარეთ','კონკრეტული მიმღების','CVV'],ru:['хранения данных','AI-чата','за пределами Грузии','Получателя','CVV'],en:['data storage providers','AI chat text','outside Georgia','recipient','CVV']};
   for(const disclosure of required[lang])assert.ok(privacy.includes(disclosure),`${lang}: preserve ${disclosure}`);
 }
 await cdp('Page.navigate',{url:origin+'/platform-info#information-4'});
 await wait('document.querySelector("#craftsmen[open] #information-4 a[href=\'/financial-terms\']") && location.hash==="#information-4"');
 await cdp('Page.navigate',{url:origin+'/__service-policies'});
 await wait('Boolean(document.querySelector("form nav a"))');
 assert.deepEqual(await evaluate('[...document.querySelectorAll("form nav a")].map(a=>[a.getAttribute("href"),a.target,a.rel])'),['privacy','payments','holiday-apartments','holiday-homes'].map(id=>['/platform-info#'+id,'_blank','noopener noreferrer']));
 assert.deepEqual(await evaluate('[...document.querySelectorAll("aside nav a")].map(a=>a.getAttribute("href"))'),['/platform-info#privacy']);
 await evaluate('document.querySelector("form nav a").click()');
 assert.equal(await evaluate('document.querySelector("form input").value'),'Must stay');
 assert.equal(await evaluate('document.body.dataset.submitted'),undefined);
 console.log('Service policies: 3 languages, 3 widths, section links, legacy route, and untouched form state passed.');
}finally{
 ws?.close();
 chrome.kill();
 await new Promise(resolve=>chrome.exitCode!==null?resolve():chrome.once('exit',resolve));
 await preview.close();
 await rm(profile,{recursive:true,force:true,maxRetries:3});
}
