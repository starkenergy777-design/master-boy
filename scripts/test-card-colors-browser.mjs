// Real components in an isolated loopback browser with synthetic credentials.
// Native OS installation/password-manager prompts are simulated, never sent to production.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`
import React from 'react';import {createRoot} from 'react-dom/client';
import '/src/index.css';import {AndroidFrame} from '/src/components/AndroidFrame.tsx';
import {MobileHomeTop15} from '/src/components/MobileHomeTop15.tsx';
import {SearchResultsScreen} from '/src/screens/SearchResultsScreen.tsx';
import {CraftsmanDetailScreen} from '/src/screens/CraftsmanDetailScreen.tsx';
import {RestaurantSearch} from '/src/restaurants/RestaurantSearch.tsx';
import {CardColorAdmin,CardColorOwner,CardColorPrice} from '/src/components/CardColor.tsx';
import {PageRefresh} from '/src/pageRefresh.ts';
const lang=new URLSearchParams(location.search).get('lang')||'ka',view=new URLSearchParams(location.search).get('view')||'home';
const end=new Date(Date.now()+6500).toISOString(),longEnd=new Date(Date.now()+3600000).toISOString();
const card={id:'first',name:'Colored',description:'Fixture',phoneVisible:false,workingHours:null,cityId:'city',cityName:'City',professionId:'prof-plumber',professionName:'Trade',status:'ACTIVE',photos:[],isTop15:true,highlightUntil:end};
const plain={...card,id:'second',name:'Plain',highlightUntil:undefined};
const venue={id:'r1',cityId:'city',name:'Colored restaurant',address:'Address',phone:'+995555123123',latitude:42,longitude:42,description:'Fixture',isTop15:true,highlightUntil:end};
const original=fetch.bind(window);let granted=false;window.__writes=[];window.__homeColor=true;window.__homeReads=0;
window.fetch=(url,init)=>{if(!String(url).includes('/api/v1/'))return original(url,init);
 const p=String(url).split('/api/v1')[1].split('?')[0],method=init?.method||'GET';
 if(method==='PUT'||method==='POST')window.__writes.push({p,body:JSON.parse(init.body||'{}')});
 if(p==='/public/home-top15'){window.__homeReads++;return Promise.resolve(Response.json({cards:[{...card,highlightUntil:window.__homeColor?card.highlightUntil:undefined},plain],serverNow:new Date().toISOString(),refreshAt:new Date(Date.now()+3600000).toISOString()}));}
 if(p==='/cities')return Promise.resolve(Response.json([{id:'city',name:'City',isActive:true,lat:42,lng:42}]));
 if(p==='/professions')return Promise.resolve(Response.json([{id:'prof-plumber',name:'Trade'}]));
 if(p==='/search')return Promise.resolve(Response.json(view==='searchRegular'?{top15:[],items:{content:[{...card,isTop15:false},{...plain,isTop15:false}],totalPages:1}}:{top15:[card,plain],items:{content:[],totalPages:1}}));
 if(p==='/craftsmen/first')return Promise.resolve(Response.json(card));
 if(p==='/restaurants')return Promise.resolve(Response.json({restaurants:[venue,{...venue,id:'r2',name:'Plain restaurant',highlightUntil:undefined}],hasMore:false,rankingWindow:1}));
 if(p==='/admin/card-colors/prices')return Promise.resolve(Response.json([{kind:'craftsman',amountMinor:500},{kind:'restaurant',amountMinor:900}]));
 if(p.includes('/reviews/'))return Promise.resolve(Response.json([]));
 if(p.startsWith('/admin/card-colors/prices/'))return Promise.resolve(Response.json([]));
 if(p.startsWith('/admin/card-colors/')){if(method==='PUT')granted=JSON.parse(init.body).enabled;return Promise.resolve(Response.json({granted,paid:false,highlighted:granted,endsAt:longEnd,amountMinor:500}));}
 if(p.endsWith('/purchase'))return Promise.resolve(Response.json({id:'3cb68b2c-406d-4b9d-b497-d2318c673c19',state:'PENDING',amountMinor:500,redirectUrl:null}));
 if(p.startsWith('/card-colors/'))return Promise.resolve(Response.json({granted:false,paid:false,highlighted:false,endsAt:longEnd,amountMinor:p.includes('restaurant')?900:500,paidCheckoutAvailable:true}));
 return Promise.resolve(Response.json({enabled:false}));
};
function Fixture(){const [version,setVersion]=React.useState(0);window.__refreshHome=()=>setVersion(v=>v+1);return <PageRefresh.Provider value={version}><AndroidFrame><div className="mb-screen-viewport flex-1 overflow-y-auto"><div className="mb-home min-w-0 p-2">{view==='home'?<MobileHomeTop15 lang={lang} onSelect={()=>{}}/>:(view==='search'||view==='searchRegular')?<SearchResultsScreen lang={lang} initialCityId="city" initialProfessionId="prof-plumber" onBack={()=>{}} onSelectCraftsman={()=>{}} onCall={()=>{}}/>:view==='detail'?<CraftsmanDetailScreen lang={lang} craftsman={{...card,highlightUntil:undefined}} onBack={()=>{}} onCall={()=>{}}/>:view==='restaurant'?<RestaurantSearch lang={lang} onBack={()=>{}}/>:<><CardColorAdmin lang={lang} kind="craftsman" id="member"/><CardColorPrice lang={lang} kind="craftsman"/><CardColorPrice lang={lang} kind="restaurant"/><CardColorOwner lang={lang} kind="craftsman" id="member"/><CardColorOwner lang={lang} kind="restaurant" id="venue"/></>}</div></div></AndroidFrame></PageRefresh.Provider>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const id=path.resolve('.mb-card-color-fixture.tsx');
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'card-color-fixture',resolveId(src){if(src==='/__card_color_fixture.tsx'||src===id)return id;},load(src){if(src===id)return entry;},configureServer(server){server.middlewares.use('/__card_color',async(req,res)=>{res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__card_color','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/desktop-business.css"></head><body><div id="root"></div><script src="/app-bootstrap.js"></script><script type="module" src="/__card_color_fixture.tsx"></script></body></html>'));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mb-card-color-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe']});
let stderr='';chrome.stderr.on('data',x=>{stderr=(stderr+String(x)).slice(-3000)});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try {
 let port;for(let i=0;i<300;i++){if(chrome.exitCode!==null)break;try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await delay(100);}assert.ok(port,'Chrome startup '+stderr);
 const tab=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});let seq=0;const pending=new Map();ws.onmessage=({data})=>{const r=JSON.parse(data);if(!r.id)return;const p=pending.get(r.id);pending.delete(r.id);r.error?p?.reject(Error(JSON.stringify(r.error))):p?.resolve(r.result);};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate('Boolean('+expression+')'))return;await delay(100);}throw Error('UI timeout: '+expression);};
 await cdp('Page.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[1440,900,'en']]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});
  for(const view of ['home','search','searchRegular','detail','restaurant','controls']){
   await cdp('Page.navigate',{url:origin+'/__card_color?lang='+lang+'&view='+view});
   if(view==='restaurant'){
    await wait('document.querySelector("select option[value=city]")');
    await evaluate(`(()=>{const s=document.querySelector('select');s.value='city';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   }
   if(view==='searchRegular'){
    const otherButton='Array.from(document.querySelectorAll("button")).find(b=>b.textContent.includes("#16"))';
    await wait(otherButton);
    await evaluate(otherButton+'.click()');
   }
   if(view!=='controls'){
    await wait('document.querySelector("[data-top15-color=on]")');
    assert.equal(await evaluate('document.querySelectorAll("[data-top15-color=on]").length'),1);
    const shadow=await evaluate('getComputedStyle(document.querySelector("[data-top15-color=on]")).boxShadow');
    assert.ok(shadow.includes('34, 197, 94'),shadow);
    const motion=await evaluate(`(()=>{const e=document.querySelector('[data-top15-color=on]'),style=getComputedStyle(e,'::after'),animation=e.getAnimations({subtree:true}).find(a=>a.animationName==='mb-top15-color-pulse'),before=e.getBoundingClientRect();if(!animation)return null;const duration=style.animationDuration;animation.pause();animation.currentTime=0;const start=getComputedStyle(e,'::after').opacity;animation.currentTime=250;const peak=getComputedStyle(e,'::after').opacity;const after=e.getBoundingClientRect();animation.play();return {duration,start,peak,stable:before.width===after.width&&before.height===after.height};})()`);
    assert.ok(motion,'highlight animation missing');assert.equal(motion.duration,'0.5s');assert.notEqual(motion.start,motion.peak);assert.ok(motion.stable,'pulse changed card layout');
    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    assert.equal(await evaluate('getComputedStyle(document.querySelector("[data-top15-color=on]"),"::after").animationName'),'none');
    assert.ok((await evaluate('getComputedStyle(document.querySelector("[data-top15-color=on]")).boxShadow')).includes('34, 197, 94'));
    await cdp('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
    if(view==='home'){
      const order=await evaluate('[...document.querySelectorAll(".mb-home-featured-card strong")].map(x=>x.textContent)');
      const reads=await evaluate('window.__homeReads');
      await evaluate('window.__homeColor=false;window.__refreshHome()');
      await wait('window.__homeReads>'+reads+'&&!document.querySelector("[data-top15-color=on]")');
      await evaluate('window.__homeColor=true;window.__refreshHome()');
      await wait('window.__homeReads>'+ (reads+1) +'&&document.querySelector("[data-top15-color=on]")');
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".mb-home-featured-card strong")].map(x=>x.textContent)'),order);
    }
    await wait('!document.querySelector("[data-top15-color=on]")');
    if(view==='searchRegular'){
      // The server's half-hour rotation changes between pages 1 and 2.
      await evaluate(`(()=>{
        const original=window.fetch;
        window.pages=[];
        window.fetch=(url,init)=>{
          if(!String(url).includes('/api/v1/search?'))return original(url,init);
          const page=Number(new URL(url,location.href).searchParams.get('page'));
          window.pages.push(page);
          const epoch=window.pages.length===1?1:2;
          const id='epoch-'+epoch+'-page-'+page;
          return Promise.resolve(Response.json({currentEpoch:epoch,top15:[],items:{totalPages:2,totalElements:2,content:[{id,name:id,cityName:'City',professionName:'Trade',phoneVisible:false}]}}));
        };
        window.__refreshHome();
      })()`);
      await wait('document.body.textContent.includes("epoch-2-page-2")');
      assert.deepEqual(await evaluate('window.pages'),[1,2,1,2]);
      assert.equal(await evaluate('document.body.textContent.includes("epoch-2-page-1") && !document.body.textContent.includes("epoch-1-page-1")'),true);
    }
    if(view==='restaurant'){
      // A city catalog failure must not end a pending restaurant request.
      await evaluate(`(()=>{
        const original=window.fetch;
        window.fetch=(url,init)=>{
          if(String(url).endsWith('/cities'))return Promise.resolve(Response.json({},{status:400}));
          if(String(url).includes('/restaurants?'))return new Promise(resolve=>{window.finishRows=()=>resolve(Response.json({restaurants:[],hasMore:false}));});
          return original(url,init);
        };
        window.__refreshHome();
      })()`);
      await wait('window.finishRows && document.querySelector(".mb-restaurant-search [role=alert]")');
      assert.ok(await evaluate('!!document.querySelector(".mb-restaurant-search [role=status]")'));
      await evaluate('window.finishRows()');
      await wait('!document.querySelector(".mb-restaurant-search [role=status]")');
    }
   }else{
    await wait('document.querySelector("[data-card-color-admin] button") && document.querySelectorAll("input[type=number]").length===2 && document.querySelectorAll("input[type=checkbox]").length===2');
    assert.deepEqual(await evaluate('[...document.querySelectorAll("input[type=number]")].map(x=>x.value)'),['5.00','9.00']);
    await evaluate('document.querySelector("[data-card-color-admin] button").click()');
    await wait('document.querySelector("[data-card-color-admin] button").getAttribute("aria-pressed")==="true"');
    await evaluate('document.querySelector("[data-card-color-admin] button").click()');
    await wait('document.querySelector("[data-card-color-admin] button").getAttribute("aria-pressed")==="false"');
    assert.equal(await evaluate('window.__writes.filter(x=>x.p==="/admin/card-colors/craftsman/member").length'),2);
    const checked=await evaluate(`(()=>{const x=document.querySelector('input[type=checkbox]');x.click();return x.checked})()`);assert.equal(checked,true);
    await evaluate(`(()=>{const s=document.querySelector('input[type=checkbox]').closest('section');[...s.querySelectorAll('button')].find(x=>x.textContent.includes('5.00')).click()})()`);
    await wait('window.__writes.some(x=>x.p.endsWith("/purchase"))');
    assert.equal(await evaluate('window.__writes.find(x=>x.p.endsWith("/purchase")).body.expectedAmountMinor'),500);
   }
   assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),view+' overflow '+width);
  }
  console.log('PASS: '+width+'px '+lang+' home/search/restaurant color expiry, separate tariffs, grant toggles and consent-gated purchase');
 }
}finally{ws?.close();chrome.kill();await preview.close();await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
