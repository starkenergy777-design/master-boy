// Synthetic loopback-only UI regression: no production login, cookies or API access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer,normalizePath} from 'vite';
const entry = "import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport '/src/index.css';\nlocalStorage.setItem('mb_browser_session','1');localStorage.setItem('mb_lang',new URLSearchParams(location.search).get('lang')||'ka');\nconst nativeFetch=window.fetch.bind(window);\nconst pricing=location.search.includes('pricing=1'),fullMode=location.search.includes('full=1');window.__bulk=null;window.__growthVisits=38;window.__growthCraftErrors=2;window.__growthRestaurantErrors=3;window.__growthDuplicateKeys=0;const oldError=console.error;console.error=(...args)=>{const msg=args.map(String).join(' ');if(msg.includes('same key')&&msg.includes('ძიების შეცდომა'))window.__growthDuplicateKeys++;oldError.apply(console,args);};const cities=[{id:'city1',name:'ქალაქი 1'},{id:'city2',name:'ქალაქი 2'}],professions=[{id:'trade1',name:'ხელობა 1'},{id:'trade2',name:'ხელობა 2'}];let rates=cities.flatMap(c=>professions.map((p,i)=>({cityId:c.id,professionId:p.id,amountMinor:i?900:500,currency:'GEL'})));\nwindow.__banner={text:'',revision:null};window.__bannerWrites=0;window.__adPartners=[];window.__adCreateCalls=0;window.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(url.endsWith('/admin/advertisements')&&init?.method==='POST'){const body=JSON.parse(init.body);window.__adCreateCalls++;const ad={id:'ad-fixture',company_name:body.company_name,phone_number:body.phone_number,price_gel:body.price_gel,days_duration:body.days,expires_at:new Date().toISOString(),is_active:false,payment_status:'pending',terms_accepted:false};window.__adPartners=[{id:ad.id,name:ad.company_name,expiresAt:ad.expires_at,availability:'ACTIVE',paidEligible:false,freeEligible:false,termsAccepted:false}];return Promise.resolve(Response.json({success:true,advertisement:ad},{status:201}));}if(url.endsWith('/admin/external-banner')){if(init?.method==='PUT'){const body=JSON.parse(init.body);window.__bannerWrites++;if(body.expectedRevision!==window.__banner.revision)return Promise.resolve(Response.json({code:'BANNER_CHANGED'},{status:409}));window.__banner={text:body.text.trim(),revision:'fixture-'+window.__bannerWrites};}return Promise.resolve(Response.json({...window.__banner,mode:'ADMIN',partners:window.__adPartners}));}if(url.endsWith('/public/external-banner'))return Promise.resolve(Response.json({text:window.__banner.text}));if(fullMode){const p=new URL(url,location.origin).pathname.replace('/api/v1','');const full={'/admin/card-colors/prices/restaurant/cities':{defaultAmountMinor:500,cities:[]},'/admin/card-colors/reviews/restaurant':[],'/admin/card-colors/prices':[],'/admin/card-colors/reviews/craftsman':[],'/admin/restaurants/top15':[],'/events/availability':{enabled:true},'/events/owner/availability':{enabled:true},'/restaurants/availability':{enabled:true},'/admin/providers/ai/status':{configured:true,selectedProvider:'gemini',geminiConfigured:true,geminiModel:'fixture'},'/admin/payment/recipient-account':{iban:'',bankName:'Test Bank',beneficiary:'Example Merchant'},'/admin/config/lock':{locked:false},'/admin/bootstrap/status':{bootstrapEnabled:true},'/config/backend':{baseUrl:'https://example.invalid',signature:'fixture'},'/admin/member-push':{enabled:false,weekday:1,hour:10,lastRunAt:null,lastAccepted:null,lastCandidates:null},'/admin/growth-analytics':{startedAt:'2026-12-01T00:00:00Z',resetAt:'2026-12-31T00:00:00Z',days:7,counts:[{event:'visit',detail:'',n:window.__growthVisits},{event:'craft_search',detail:'',n:8},{event:'restaurant_search',detail:'',n:2},{event:'restaurant_menu',detail:'',n:1},{event:'craft_search_error',detail:'',n:window.__growthCraftErrors},{event:'restaurant_search_error',detail:'',n:window.__growthRestaurantErrors}],breakdown:[],trend:[],sourceBreakdown:[],supply:{craftsmen:13,craftNew:1,craftTop15:13,filled:11,total:500},craftOrders:[],restaurant:null,cities:[],professions:[]},'/admin/providers/payment':[],'/admin/advertisements':[],'/admin/persistence/status':{databaseConnected:true,lastCheck:'2026-12-22T00:00:00Z'},'/admin/agent':{enabled:true,rules:'',messages:[]},'/admin/admins':[],'/admin/site-presence':{total:8,mobile:5,desktop:3},'/admin/operation-switches':{registration:{paused:false,revision:'fixture-registration'},purchase:{paused:false,revision:'fixture-purchase'}},'/accounting/own-account':{last4:'1234',owner:'Example Staff',bank:'Example Bank',version:'fixture-account',verified:false,vaultReady:true},'/cities':[]};if(Object.hasOwn(full,p))return Promise.resolve(Response.json(full[p]));}if(pricing&&url.endsWith('/admin/top15/prices/bulk')){window.__bulk=JSON.parse(init.body);return new Promise(resolve=>setTimeout(()=>{rates=rates.map(row=>({...row,amountMinor:window.__bulk.amountMinor}));resolve(Response.json({prices:rates}));},180));}if(url.endsWith('/auth/me'))return Promise.resolve(new Response(JSON.stringify({id:'synthetic-superadmin',roles:['SUPER_ADMIN'],phone:'+995555000000',status:'ACTIVE'}),{headers:{'Content-Type':'application/json'}}));const craftsmen=Array.from({length:51},(_,i)=>({id:'craft-'+i,name:'Synthetic craft '+i,status:i===0?'BLOCKED':i===1?'UNPAID_DRAFT':'ACTIVE'}));const topMember=(id,craftsmanId,duration)=>({id,craftsmanId,craftsmanName:craftsmanId,cityName:{ka:'ქალაქი'},professionName:{ka:'ხელობა'},startsAt:new Date(Date.now()-86400000).toISOString(),expiresAt:new Date(Date.now()+duration).toISOString()});const members=[topMember('m1','craft-2',86400000),topMember('m2','craft-2',86400000),topMember('m3','craft-50',86400000),topMember('expired','craft-3',-1000)];const page=Number(new URL(url,location.origin).searchParams.get('page')??1);const fixture=url.endsWith('/admin/registration-sms')?{enabled:false,keyConfigured:true}:url.endsWith('/admin/registration-sms/recovery')?{enabled:true,keyConfigured:true}:url.includes('/admin/craftsmen?')?{content:craftsmen.slice((page-1)*50,page*50),totalPages:2}:url.endsWith('/admin/top15/members')?members:url.endsWith('/admin/analytics')?{unblockedCraftsmen:50,blockedCraftsmen:1,activeTop15Slots:3,totalRevenueGEL:0,totalDisputes:0}:url.includes('/admin/reports')?{content:[]}:url.endsWith('/admin/config/lock')?{locked:!pricing}:url.endsWith('/admin/listing/price')?{amountMinor:1250,currency:'GEL'}:url.endsWith('/admin/listing/registration-tariffs')?{amountMinor:1250,currency:'GEL',overrides:[]}:url.endsWith('/admin/top15/prices')?(pricing?rates:[]):url.endsWith('/cities')?(pricing?cities:[]):url.endsWith('/professions')?(pricing?professions:[]):undefined;if(fixture!==undefined)return Promise.resolve(new Response(JSON.stringify(fixture),{headers:{'Content-Type':'application/json'}}));return url.includes('/api/')?new Promise(()=>{}):nativeFetch(input,init);};\nconst {default:App}=await import('/src/App.tsx');\ncreateRoot(document.getElementById('root')).render(<App/>);";
const entryId = normalizePath(path.resolve('.superadmin-ui-regression.tsx'));
const preview = await createServer({
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'isolated-superadmin-ui',
    resolveId(id){if(id==='/__superadmin-ui.tsx'||id===entryId)return entryId;},
    load(id){if(id===entryId)return entry;},
    configureServer(server){server.middlewares.use('/__superadmin-ui',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();
      res.setHeader('Content-Type','text/html');
      res.end(await server.transformIndexHtml('/__superadmin-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script type="application/json" id="mb-public-page">{"screen":"superadmin"}</script><div id="root"></div><script type="module" src="/__superadmin-ui.tsx"></script></body></html>'.replace('{"screen":"superadmin"}',JSON.stringify({screen:req.url?.includes('start=main')?'main':'superadmin'}))));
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
 const color=async selector=>{
   const read=evaluate;
   const button='document.querySelector('+JSON.stringify(selector)+')';
   return read('(async()=>{const el='+button+';void getComputedStyle(el).backgroundColor;await Promise.allSettled(el.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished));return getComputedStyle(el).backgroundColor;})()');
 };
 const parentBrown='rgb(99, 53, 30)', childBrown='rgb(133, 69, 31)';
 const visibleButtons=()=>evaluate("(()=>{const p=document.getElementById('superadmin-administrators-panel');return [...p.querySelectorAll('button')].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden').map(b=>b.textContent.trim());})()");
 const tap=async(selector,mobile)=>{
  const rect=await evaluate("(()=>{const b=document.querySelector("+JSON.stringify(selector)+");if(!b)throw Error('Button missing');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  if(mobile){await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else{await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...rect});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...rect});}
  await evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
 };
 const assertJarvisLayout=async()=>{
  const layout=await evaluate(`(()=>{const p=document.getElementById('superadmin-adviser-panel'),history=p.querySelector('[aria-live="polite"]'),input=p.querySelector('textarea[placeholder]'),send=input.form.querySelector('button[type="submit"]'),title=document.getElementById('superadmin-agent-title'),rect=e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height}};return {history:rect(history),input:rect(input),form:rect(input.form),send:rect(send),title:rect(title),rows:input.rows,settings:['superadmin-agent-rules-toggle','superadmin-ai-toggle'].map(id=>{const e=document.getElementById(id);return {text:e.textContent.trim(),visible:e.getClientRects().length>0,...rect(e)}}),otherVisible:[...document.querySelectorAll('.superadmin-dashboard button[data-cabinet-tab=true]')].filter(e=>e.getClientRects().length>0).map(e=>e.id),width:innerWidth};})()`);
  assert.ok(layout.history.height>0&&layout.history.bottom<=layout.input.top&&layout.input.bottom<=layout.send.top&&layout.send.bottom<=layout.title.top,'History, input and send precede management: '+JSON.stringify(layout));
  assert.ok(layout.rows>=4&&Math.abs(layout.input.width-layout.form.width)<2&&Math.abs(layout.send.width-layout.input.width)<2&&Math.abs(layout.send.left-layout.input.left)<2&&layout.input.left>=0&&layout.input.right<=layout.width,'Input and send span the same available width: '+JSON.stringify(layout));
  assert.deepEqual(layout.settings.map(b=>b.text),['აგენტის წესები და დაშვების დონეები','აგენტის API და AI მოდელი']);
  assert.ok(layout.settings.every(b=>b.visible&&b.top>=layout.send.bottom),'Management panels follow the chat composer');
  assert.deepEqual(layout.otherVisible,['superadmin-adviser-toggle','superadmin-agent-rules-toggle','superadmin-ai-toggle']);
  console.log('PASS: Jarvis chat-first layout, full-width vertical composer and settings below');
 };
 const openCraftsmenTools=async mobile=>{
  assert.equal(await evaluate('!!document.getElementById("superadmin-registration-sms-toggle")'),false,'SMS is not a top-level cabinet button');
  await evaluate("(()=>{const b=[...document.querySelectorAll('.superadmin-dashboard button')].find(b=>b.textContent.trim()==='ხელოსნები');b.id='test-craftsmen-tools';})()");
  await tap('#test-craftsmen-tools',mobile);
  await wait("document.querySelector('#craftsmen-tools-content')");
  const state=()=>evaluate(`(()=>{
    const panel=document.getElementById('craftsmen-tools-content');
    const active=[...document.querySelectorAll('.admin-console [aria-expanded=true][data-cabinet-tab=true]')]
      .map(b=>b.id||b.getAttribute('aria-controls'));
    return { active, main:panel.childElementCount,
      chat:!!document.querySelector('#staff-group-chat-panel, button[aria-controls="staff-group-chat-panel"]'),
      finance:!document.getElementById('craftsmen-tools-finance-panel').hidden };
  })()`);
  assert.equal(await evaluate("[...document.querySelectorAll('.admin-console-tabs > button')].filter(b=>b.getBoundingClientRect().height>="+(mobile?44:40)+" && parseFloat(getComputedStyle(b).fontSize)>=14).length"),7);
  if(!mobile){const dimensions=await evaluate("[...document.querySelectorAll('.admin-console-tabs > button')].map(b=>({text:b.textContent,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height}))");assert.ok(dimensions.every(b=>b.width<=240&&b.height<=58),'Desktop menu buttons must be compact '+JSON.stringify(dimensions));}
  assert.deepEqual(await state(),{active:[],main:0,chat:false,finance:false});
  await wait("document.querySelector('#craftsmen-tools-craftsmen')?.textContent.includes('(50)') && document.querySelector('#craftsmen-tools-top15')?.textContent.includes('(2)')");
  for(const section of ['analytics','craftsmen','top15','reports','finance','registration-sms','tariffs']){
    const finance=section==='finance';
    {const selected=(await state()).active[0];if(selected)await tap('#'+selected,mobile);}
    await tap('#craftsmen-tools-'+section,mobile);
    const visible=await state();
    assert.deepEqual(visible.active,['craftsmen-tools-'+section]);
    assert.equal(await evaluate("[...document.querySelectorAll('.admin-console-tabs > button')].filter(b=>b.getClientRects().length).length"),1,'Only the chosen category is visible on every device');
    assert.equal(await color('#craftsmen-tools-'+section),childBrown);
    assert.equal(visible.main>0,!finance);
    assert.equal(visible.chat,false);
    assert.equal(visible.finance,finance);
    if(section==='craftsmen'){
      assert.match(await evaluate("document.querySelector('#craftsmen-tools-content h3').textContent"),/ხელოსნები სულ \(დაბლოკილების გარეშე\): 50/);
      await evaluate("[...document.querySelectorAll('#craftsmen-tools-content button')].find(b=>b.textContent.trim()==='დაბლოკილი').click()");
      assert.match(await evaluate("document.querySelector('#craftsmen-tools-content h3').textContent"),/: 50/,'a status filter must not change the CRM total');
    }
    if(section==='registration-sms'){
      await wait("document.querySelectorAll('#craftsmen-tools-content [role=switch]').length===2");
      assert.deepEqual(await evaluate("[...document.querySelectorAll('#craftsmen-tools-content [role=switch]')].map(b=>b.getAttribute('aria-checked'))"),['false','true']);
      assert.equal(await evaluate("document.querySelector('#craftsmen-tools-content h3').textContent"),'პაროლის აღდგენა SMS-ით');
    }
    if(section==='top15'){
      assert.match(await evaluate("document.querySelector('#craftsmen-tools-content h3').textContent"),/აქტიური Top 15 წევრები \(2\)/,'count unique active craftsmen, not slots');
    }

  }
  assert.equal(await evaluate('!!document.querySelector("#craftsmen-tools-prices,#craftsmen-tools-listing,#craftsmen-tools-top15-settings")'),false);
  assert.equal(await evaluate('document.querySelector("#craftsmen-tools-tariffs").textContent.trim()'),'ფასების რეგულირება');
  await wait('document.querySelector("#craftsman-subscription-rate input")?.value==="12.50"');
  assert.equal(await evaluate('document.querySelectorAll("#craftsmen-rate-card").length'),1);
  assert.equal(await evaluate('document.querySelectorAll("#craftsmen-rate-card form").length'),2);
  assert.equal(await evaluate('document.querySelectorAll("#craftsmen-rate-card select").length'),4);
  assert.equal(await evaluate('[...document.querySelectorAll("#craftsmen-rate-card button[type=submit]")].every(b=>b.disabled)'),true);
  assert.deepEqual(await evaluate('[...document.querySelectorAll("#craftsman-subscription-rate select")].map(s=>s.selectedOptions[0].textContent)'),['ყველა ქალაქი','ყველა პროფესია']);
  assert.deepEqual((await state()).active,['craftsmen-tools-tariffs']);
  assert.equal(await evaluate('document.querySelectorAll("button[aria-controls=craftsmen-pricing-panel]").length'),3);
  for (const tab of ['craft-color-price','craft-top15-offers','craft-referral']){
    {const selected=(await state()).active[1];if(selected)await tap('#'+selected,mobile);}
    await tap('#craftsmen-tools-'+tab,mobile);
    assert.deepEqual((await state()).active,['craftsmen-tools-tariffs','craftsmen-tools-'+tab]);
    assert.equal(await evaluate('!!document.querySelector("#craftsmen-rate-card")'),false);
  }
  await evaluate("window.dispatchEvent(new Event('masterboy-open-staff-chat'))");
  assert.equal((await state()).chat,false);
  await tap('#craftsmen-tools-craft-referral',mobile);
  await wait('document.querySelectorAll("#craftsmen-rate-card form").length===2');
  assert.deepEqual((await state()).active,['craftsmen-tools-tariffs']);
  await tap('#craftsmen-tools-tariffs',mobile);
  await wait("!document.querySelector('.admin-console-tabs [aria-expanded=true]')");
  assert.deepEqual(await state(),{active:[],main:0,chat:false,finance:false});
  console.log('PASS: seven Craftsmen subsections, including SMS verification, and one consolidated rates menu, without duplicate editing or shared staff chat');
 };
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
 await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
 for(const [width,height,mobile] of [[390,844,true],[320,568,true],[1366,768,false],[1440,900,false]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await cdp('Page.navigate',{url:origin+'/__superadmin-ui'});
  await wait("document.getElementById('superadmin-administrators-toggle')");
  assert.equal(await evaluate("!!document.querySelector('[data-member-push-admin]')"),false,'Push settings must not take up the root menu grid');
  const shell=await evaluate(`(()=>{const top=document.querySelector('.mb-topbar'),nav=document.querySelector('.mb-navbar'),preview=document.querySelector('[data-cabinet-preview-trigger]'),root=document.querySelector('.superadmin-dashboard'),r=top.getBoundingClientRect();return {singleNav:document.querySelectorAll('.mb-navbar').length,inside:top.contains(nav),inRoot:root.contains(preview),heading:!!root.querySelector('[data-sa-header]'),navButtons:nav.querySelectorAll('button').length,aligned:[...nav.querySelectorAll('button')].every(b=>{const q=b.getBoundingClientRect();return q.top>=r.top&&q.bottom<=r.bottom})}})()`);
  assert.equal(shell.singleNav,1);
  assert.equal(shell.navButtons,2);
  assert.equal(shell.inside,!mobile);
  assert.equal(shell.inRoot,!mobile);
  assert.equal(shell.heading,mobile);
  if(!mobile)assert.equal(shell.aligned,true,'Both nav controls are in the same top-bar row as Back');
  if(!mobile){
    assert.equal(await evaluate('matchMedia("(min-width:1024px) and (pointer:fine), (min-width:1024px) and (pointer:none)").matches'),true);
    const menu=await evaluate(`(()=>{const els=[...document.querySelectorAll('.superadmin-dashboard [data-sa-home-action], .superadmin-dashboard [data-sa-panel]>button')].filter(e=>e.getClientRects().length);const rects=els.map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height,e.textContent.trim()]});return {rects,maximum:Math.max(...rects.map(r=>r[1]+r[3])),screen:innerHeight,scroll:document.documentElement.scrollWidth}})()`);
    assert.ok(menu.rects.length>=9 && menu.rects.every(r=>r[3]>=40&&r[3]<=64&&r[2]<=270),'Compact home buttons '+JSON.stringify(menu));
    assert.ok(menu.maximum<=menu.screen,'Home menu fits the screen '+JSON.stringify(menu));
    assert.ok(menu.scroll<=width+1,'No horizontal overflow');
    for(let i=0;i<menu.rects.length;i++)for(let j=i+1;j<menu.rects.length;j++){
      const a=menu.rects[i],b=menu.rects[j];
      assert.ok(a[0]+a[2]<=b[0]+1||b[0]+b[2]<=a[0]+1||a[1]+a[3]<=b[1]+1||b[1]+b[3]<=a[1]+1,'Menu cards cannot overlap');
    }
    await tap('#superadmin-lock-toggle',mobile);
    assert.equal(await evaluate("[...document.querySelectorAll('.superadmin-dashboard [data-sa-panel]>button,.superadmin-dashboard [data-sa-home-action]')].filter(b=>b.getClientRects().length).length"),1,'Only opened root section visible');
    await tap('#superadmin-lock-toggle',mobile);
  }else{
    await tap('#superadmin-lock-toggle',mobile);
    assert.equal(await evaluate("[...document.querySelectorAll('.superadmin-dashboard [data-sa-panel]>button,.superadmin-dashboard [data-sa-home-action]')].filter(b=>b.getClientRects().length).length"),1,'Only opened root section visible on mobile');
    await tap('#superadmin-lock-toggle',mobile);
  }
  assert.deepEqual(await visibleButtons(),[]);
  assert.equal(await evaluate('!!document.querySelector("#superadmin-listing-toggle,#superadmin-top15-toggle")'),false);
  const closedParentColor=await color('#superadmin-administrators-toggle');
  assert.notEqual(closedParentColor,parentBrown);
  await tap('#superadmin-administrators-toggle',mobile);
  await wait("document.getElementById('superadmin-administrators-toggle').getAttribute('aria-expanded')==='true'");
  assert.equal(await color('#superadmin-administrators-toggle'),parentBrown);
  const closedChildColor=await color('#superadmin-admins-toggle');
  assert.notEqual(closedChildColor,childBrown);
  assert.deepEqual(await visibleButtons(),['ადმინისტრატორების საერთო ჩატი','ადმინისტრატორების მართვა']);
  assert.equal(await evaluate("[...document.querySelectorAll('.superadmin-dashboard button')].filter(b=>b.getClientRects().length && getComputedStyle(b).visibility!=='hidden').length"),3,'Only the group toggle and two administrator buttons may be visible');
  await tap('#superadmin-admins-toggle',mobile);
  await wait("document.getElementById('superadmin-admins-toggle').getAttribute('aria-expanded')==='true'");
  assert.equal(await color('#superadmin-administrators-toggle'),parentBrown);
  assert.equal(await color('#superadmin-admins-toggle'),childBrown);
  assert.ok((await visibleButtons()).includes('ადმინისტრატორის შექმნა'));
  await tap('#superadmin-admins-toggle',mobile);
  await wait("document.getElementById('superadmin-admins-toggle').getAttribute('aria-expanded')==='false'");
  assert.notEqual(await color('#superadmin-admins-toggle'),childBrown);
  assert.equal(await evaluate("document.getElementById('superadmin-admins-toggle').hasAttribute('data-cabinet-section')"),false);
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
  if(!mobile){
    await tap('#superadmin-administrators-toggle',mobile);
    await tap('#superadmin-adviser-toggle',mobile);
    await assertJarvisLayout();
  }
   if(!mobile){
    await tap('#superadmin-adviser-toggle',mobile);
    await openCraftsmenTools(mobile);
  }
 // Every nested cabinet view must consume exactly one native Back step.
  if(mobile){
    await tap('#superadmin-administrators-toggle',mobile);
    await wait("document.getElementById('superadmin-administrators-toggle').getAttribute('aria-expanded')==='false'");
    const back=async condition=>{await evaluate('history.back()');await wait(condition);assert.equal((await evaluate('location.origin')),origin);};
    await tap('#superadmin-administrators-toggle',mobile);
    await tap('#superadmin-admins-toggle',mobile);
    await wait("document.getElementById('superadmin-admins-toggle').getAttribute('aria-expanded')==='true'");
    await back("document.getElementById('superadmin-administrators-toggle')?.getAttribute('aria-expanded')==='true' && document.getElementById('superadmin-admins-toggle')?.getAttribute('aria-expanded')==='false'");
    assert.equal((await visibleButtons()).length,2);
    await back("document.getElementById('superadmin-administrators-toggle')?.getAttribute('aria-expanded')==='false'");
    await tap('#superadmin-administrators-toggle',mobile);
    await tap('button[aria-controls="staff-group-chat-panel"]',mobile);
    await back("document.getElementById('superadmin-administrators-toggle')?.getAttribute('aria-expanded')==='true' && document.querySelector('button[aria-controls=\"staff-group-chat-panel\"]')?.getAttribute('aria-expanded')==='false'");
    await back("document.getElementById('superadmin-administrators-toggle')?.getAttribute('aria-expanded')==='false'");
    await tap('#superadmin-adviser-toggle',mobile);
    assert.equal(await evaluate("document.getElementById('superadmin-adviser-panel').contains(document.getElementById('superadmin-agent-rules-toggle')) && document.getElementById('superadmin-adviser-panel').contains(document.getElementById('superadmin-ai-toggle'))"),true);
    await assertJarvisLayout();

    await tap('#superadmin-agent-rules-toggle',mobile);
    assert.ok(await evaluate("!document.querySelector('[data-sa-adviser-chat]').getClientRects().length && document.querySelector('#superadmin-agent-rules-panel').getClientRects().length>0"));
    await back("document.getElementById('superadmin-adviser-toggle')?.getAttribute('aria-expanded')==='true' && document.getElementById('superadmin-agent-rules-toggle')?.getAttribute('aria-expanded')==='false'");
    await tap('#superadmin-ai-toggle',mobile);
    assert.ok(await evaluate("!document.querySelector('[data-sa-adviser-chat]').getClientRects().length && document.querySelector('#superadmin-ai-panel').getClientRects().length>0"));
    await back("document.getElementById('superadmin-adviser-toggle')?.getAttribute('aria-expanded')==='true' && document.getElementById('superadmin-ai-toggle')?.getAttribute('aria-expanded')==='false'");
    await back("document.getElementById('superadmin-adviser-toggle')?.getAttribute('aria-expanded')==='false'");
    await openCraftsmenTools(mobile);
    await tap('#craftsmen-tools-analytics',mobile);
    await back("!document.querySelector('.admin-console-tabs [aria-expanded=true]')");
    await tap('#craftsmen-tools-craftsmen',mobile);
    await back("document.querySelector('.admin-console-tabs') && !document.querySelector('.admin-console-tabs [aria-expanded=true]')");
    await back("document.getElementById('superadmin-administrators-toggle')");
    await cdp('Page.navigate',{url:origin+'/__superadmin-ui?start=main'});
    await wait("document.querySelector('.mb-home-logout')");
    await tap('.mb-mobile-menu-button',mobile);
    await tap('.mb-home-account-trigger',mobile);
    await wait("document.getElementById('superadmin-administrators-toggle')");
    await tap('#superadmin-administrators-toggle',mobile);
    await back("document.getElementById('superadmin-administrators-toggle')?.getAttribute('aria-expanded')==='false'");
    await back("document.querySelector('.mb-home-logout')");
    assert.equal(await evaluate("localStorage.getItem('mb_browser_session')"),'1','Back never signs out the staff account');
    console.log('PASS: native Back restores group, cabinet and homepage one step at a time; Jarvis nesting and enlarged Craftsmen tabs at '+width+'x'+height);
  }

 }
 // A populated home exercises actual menu slots, both emergency switches,
 // active sessions and a previously saved personal account at laptop height.
 await cdp('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
 await cdp('Page.navigate',{url:origin+'/__superadmin-ui?full=1'});
 await wait("document.querySelector('#superadmin-storage-toggle') && document.querySelector('#superadmin-events-toggle') && document.querySelector('#superadmin-restaurants-toggle') && document.querySelector('[data-sa-personal-account]').innerText.includes('1234')");
 const fullLayout=await evaluate(`(()=>{const root=document.querySelector('.superadmin-dashboard');const items=[...root.querySelectorAll('[data-sa-home-action],[data-sa-panel]>button,[data-operation-switches],[data-sa-personal-account]>section,[data-sa-sessions]>section')].filter(e=>e.getClientRects().length);return {items:items.map(e=>{const r=e.getBoundingClientRect();return {text:e.innerText,top:r.top,bottom:r.bottom,left:r.left,right:r.right,height:r.height}}),height:innerHeight,width:document.documentElement.scrollWidth}})()`);
 if(process.env.MB_COMPACT_SCREENSHOT){const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(process.env.MB_COMPACT_SCREENSHOT,Buffer.from(r.data,'base64'));}
 assert.ok(fullLayout.items.length>=15&&fullLayout.items.every(r=>r.top>=0&&r.bottom<=fullLayout.height),'Fully populated desktop fits laptop: '+JSON.stringify(fullLayout));
 assert.ok(fullLayout.width<=1367);
 const ordering=await evaluate(`(()=>{const root=document.querySelector('.superadmin-dashboard'),buttons=[...root.querySelectorAll('[data-sa-home-action],[data-sa-panel]>button')].filter(b=>b.getClientRects().length),storage=document.querySelector('#superadmin-storage-toggle'),demo=document.querySelector('[data-cabinet-preview-trigger]'),a=storage.getBoundingClientRect(),b=demo.getBoundingClientRect();return {last:buttons.at(-1)===demo,after:!!(storage.compareDocumentPosition(demo)&Node.DOCUMENT_POSITION_FOLLOWING),visual:b.top>a.top||Math.abs(b.top-a.top)<1&&b.left>a.left}})()`);
 assert.deepEqual(ordering,{last:true,after:true,visual:true},'Demo card follows persistent storage as the final menu card');
 await tap('[data-cabinet-preview-trigger]',false);
 await wait("document.querySelector('[data-cabinet-preview=menu]')");
 await tap('[data-cabinet-preview=menu] > button',false);
 await wait("document.querySelector('#superadmin-storage-toggle') && document.querySelector('[data-cabinet-preview-trigger]')");
 await tap('[data-sa-personal-account] > section > button',false);
 assert.equal(await evaluate("[...document.querySelectorAll('[data-sa-home-action],[data-sa-panel]>button')].filter(b=>b.getClientRects().length).length"),0,'Separate personal bank editor');
 assert.ok(await evaluate("document.querySelector('[data-sa-personal-account] form').getBoundingClientRect().bottom<=innerHeight"));
 await tap('[data-sa-personal-account] > section > button',false);
 assert.ok(await evaluate("document.querySelector('#superadmin-events-toggle').getClientRects().length>0"));
 console.log('PASS: populated desktop home fits 1366x768, personal account isolated without losing the menu');
 // Walk each independent root section, including previously untested settings.
 for(const key of ['restaurants','growth-analytics','administrators','adviser','lock','recipient','credentials','payments','advertisements','backend','storage']){
  const selector='#superadmin-'+key+'-toggle';
  if(!await evaluate("Boolean(document.querySelector("+JSON.stringify(selector)+"))"))continue;
  await tap(selector,false);
  await wait("document.querySelector('.superadmin-dashboard').dataset.saView==="+JSON.stringify(key));
  const layout=await evaluate(`(()=>{const root=document.querySelector('.superadmin-dashboard');const b=root.querySelector(${JSON.stringify(selector)});const r=b.getBoundingClientRect();return {height:r.height,width:r.width,others:[...root.querySelectorAll('[data-sa-home-action],[data-sa-panel]>button')].filter(e=>e.getClientRects().length&&e!==b&&!b.parentElement.contains(e)).length,overflow:document.documentElement.scrollWidth>innerWidth+1}})()`);
  assert.ok(layout.height<=64&&layout.width<=600&&!layout.overflow&&layout.others===0,key+': '+JSON.stringify(layout));
  if(key==='growth-analytics'){
    await wait("document.querySelectorAll('[data-growth-analytics] details').length===5");
    assert.ok(await evaluate("document.querySelector('[data-growth-analytics]').innerText.includes('შემდეგი სრული განულება:') && document.querySelector('[data-growth-analytics]').innerText.includes('ბოლო განახლება:')"));
    // Notification management belongs inside Growth, not a new root grid tile.
    await wait("document.querySelector('[data-member-push-admin] > button')");
    await tap('[data-member-push-admin] > button',false);
    await wait("document.querySelector('[data-member-push-admin] select')");
    assert.equal(await evaluate("document.querySelector('[data-member-push-admin] input[type=checkbox]').checked"),false);
    assert.ok(await evaluate("document.querySelector('[data-member-push-admin]').getBoundingClientRect().width<=900"));
    await tap('[data-member-push-admin] > button',false);
    await wait("!document.querySelector('[data-member-push-admin] select')");

    assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-sa-sessions]')).display"),'none','Unrelated sessions stats cannot occupy full desktop width in an open cabinet');
    assert.equal(await evaluate("document.querySelector('[data-sa-header]')===null"),true);

    const measured=await evaluate(`(()=>{const r=document.querySelector('[data-growth-analytics]');const cards=[...r.querySelectorAll(':scope > .grid > [data-sa-metric]')];return cards.map(x=>{let y=x.getBoundingClientRect();return {width:y.width,height:y.height,top:y.top,text:x.innerText,overflow:x.scrollWidth>x.clientWidth+1}})})()`);
    assert.equal(measured.length,12);
    assert.match(measured[0].text,/38/);
    assert.ok(measured.every(x=>x.width<=155&&x.height<=90&&!x.overflow),'compact actual metric cards '+JSON.stringify(measured));
    assert.ok(measured.filter(x=>Math.abs(x.top-measured[0].top)<1).length>=6,'at least six metrics fit on laptop row');
    // A visible dashboard refreshes its aggregate without destroying open details.
    const errorValues=()=>evaluate("Array.from(document.querySelectorAll('[data-growth-analytics] [data-sa-metric]')).filter(e=>e.firstElementChild?.textContent==='ძიების შეცდომა').map(e=>e.lastElementChild?.textContent)");
    assert.deepEqual(await errorValues(),['2','3']);assert.equal(await evaluate('window.__growthDuplicateKeys'),0);
    const expandedBefore=await evaluate("[...document.querySelectorAll('[data-growth-analytics] details')].map(e=>e.open)");
    await evaluate("(()=>{window.__growthVisits=39;window.__growthCraftErrors=5;window.__growthRestaurantErrors=7;const real=Date.now;Date.now=()=>real()+60000;document.dispatchEvent(new Event('visibilitychange'));Date.now=real;})()");
    await wait("document.querySelector('[data-growth-analytics] > .grid > [data-sa-metric]').innerText.includes('39')");
    assert.deepEqual(await evaluate("[...document.querySelectorAll('[data-growth-analytics] details')].map(e=>e.open)"),expandedBefore);
    assert.deepEqual(await errorValues(),['5','7']);assert.equal(await evaluate('window.__growthDuplicateKeys'),0);
    console.log('PASS: independently keyed search-error metrics refresh without duplicate keys or missing cards');

    if(process.env.MB_GROWTH_SCREENSHOT){const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(process.env.MB_GROWTH_SCREENSHOT,Buffer.from(r.data,'base64'));}

    for(const n of [0,2,3,4,1]){
      await evaluate("document.querySelectorAll('[data-growth-analytics] details > summary')["+n+"].click()");
      await wait("document.querySelectorAll('[data-growth-analytics] details[open]').length===1");
      assert.equal(await evaluate("document.querySelectorAll('[data-growth-analytics] details')["+n+"].open"),true);
      assert.ok(await evaluate("[...document.querySelectorAll('[data-growth-analytics] details[open] [data-sa-metric]')].every(e=>e.getBoundingClientRect().width<=155&&e.scrollWidth<=e.clientWidth+1)"),'All inner numeric cards compact');
      assert.ok(await evaluate("document.querySelector('[data-growth-analytics] details[open] > summary').getBoundingClientRect().width<=460"),'Open subsection label must not stretch across the monitor');


    }
  }

  await tap(selector,false);
  await wait("document.querySelector('.superadmin-dashboard').dataset.saView==='home'");
 }
 console.log('PASS: every available desktop root section opens separately, compact toggle, no horizontal overflow');
 await tap('.mb-topbar .mb-navbar > button:first-child',false);
 await wait("document.querySelector('.mb-screen-viewport[data-screen=main]')");
 assert.equal(await evaluate("localStorage.getItem('mb_browser_session')"),'1','Moved search action preserves session');
 await evaluate("history.back()");
 await wait("document.querySelector('.mb-topbar .mb-navbar') && document.querySelector('#superadmin-storage-toggle')");
 assert.equal(await evaluate("document.querySelectorAll('.mb-navbar').length"),1);
 console.log('PASS: desktop inline search action navigates normally; Back restores one compact cabinet navigation');
 await tap('[data-sa-home-action=accounting]',false);
 await wait("document.querySelector('[data-screen=accounting] [data-accounting-back=exit]')");
 await tap('[data-accounting-back=exit]',false);
 await wait("document.querySelector('.superadmin-dashboard[data-sa-view=home]') && document.querySelector('#superadmin-storage-toggle')");
 assert.equal(await evaluate("localStorage.getItem('mb_browser_session')"),'1','Accounting Back returns to signed-in Super Admin');
 console.log('PASS: actual accounting entry and top-left Back return to the Super Admin cabinet');



 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cdp('Emulation.setTouchEmulationEnabled',{enabled:true});
 await cdp('Page.navigate',{url:origin+'/__superadmin-ui?pricing=1'});
 await wait("document.getElementById('superadmin-administrators-toggle')");
 await evaluate("(()=>{const b=[...document.querySelectorAll('.superadmin-dashboard button')].find(b=>b.textContent.trim()==='ხელოსნები');b.id='test-craftsmen-prices';})()");
 await evaluate("document.getElementById('test-craftsmen-prices').click()");
 await wait("document.getElementById('craftsmen-tools-tariffs')");
 await evaluate("document.getElementById('craftsmen-tools-tariffs').click()");
 await wait('document.querySelector("#top15-current-price")?.textContent.includes("5.00–9.00 GEL")');
 assert.deepEqual(await evaluate('[...document.querySelectorAll("#top15-standard-rate select")].map(s=>s.selectedOptions[0].textContent)'),['ყველა ქალაქი','ყველა პროფესია']);
 await tap('#top15-standard-rate summary',true);
 assert.equal(await evaluate('document.querySelectorAll("#top15-standard-rate dt").length'),2);
 await evaluate("(()=>{const input=document.querySelector('#top15-standard-rate input[type=number]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'12.35');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
 assert.equal(await evaluate('document.querySelector("#top15-rate-save").disabled'),true,'Bulk price needs explicit confirmation');
 await tap('#top15-standard-rate input[type=checkbox]',true);
 await tap('#top15-rate-save',true);
 await wait("document.querySelector('#top15-rate-saved')?.textContent==='ფასი შენახულია'");
 await wait("getComputedStyle(document.querySelector('#top15-rate-save')).backgroundColor==='rgb(134, 239, 172)'");
 assert.deepEqual(await evaluate('window.__bulk'),{cityId:null,professionId:null,amountMinor:1235,expectedCategories:4,confirmed:true});
 assert.match(await evaluate('document.querySelector("#top15-current-price").textContent'),/12.35 GEL/);
 await wait("!document.querySelector('#top15-rate-saved')&&!document.querySelector('#top15-rate-save')");
 await evaluate("[...document.querySelectorAll('#top15-standard-rate button')].find(b=>b.textContent.trim()==='ფასის შეცვლა').click()");
 await wait("document.querySelector('#top15-standard-rate input[type=number]')?.value==='12.35'");
 await evaluate("(()=>{const input=document.querySelector('#top15-standard-rate input[type=number]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'0');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
 assert.equal(await evaluate('document.querySelector("#top15-standard-rate input[type=number]").checkValidity()'),true);
 await tap('#top15-standard-rate input[type=checkbox]',true);
 await tap('#top15-rate-save',true);
 await wait('document.querySelector("#top15-current-price")?.textContent.includes("0.00 GEL")');
 assert.equal(await evaluate('window.__bulk.amountMinor'),0);
 console.log('PASS: super-admin zero price accepts native form validation and persists exact 0.00 GEL');
 console.log('PASS: active TOP 15 prices, all scopes, atomic request, green confirmation and automatic dismissal');


 for(const mobile of [true,false]){
  await cdp('Emulation.setDeviceMetricsOverride',{width:mobile?390:1366,height:mobile?844:768,deviceScaleFactor:1,mobile});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await cdp('Page.navigate',{url:origin+'/__superadmin-ui?full=1'});
  await wait("document.querySelector('#superadmin-external-banner-toggle')");
  await tap('#superadmin-external-banner-toggle',mobile);
  await wait("document.querySelector('[data-banner-edit]')");
  const bannerLayout=await evaluate(`(()=>{const panel=document.querySelector('[data-external-banner-admin]'),status=panel.querySelector('[data-tv-current-source]'),r=status.getBoundingClientRect(),h=status.parentElement.getBoundingClientRect(),box=panel.getBoundingClientRect();return {width:r.width,height:r.height,header:h.width,scroll:panel.scrollWidth-panel.clientWidth,controls:[...panel.querySelectorAll('button,select')].every(el=>{const b=el.getBoundingClientRect();return b.left>=box.left-1&&b.right<=box.right+1})};})()`);
  assert.ok(bannerLayout.width>=bannerLayout.header*(mobile?.9:.55)&&bannerLayout.height<=120&&bannerLayout.scroll<=1&&bannerLayout.controls,JSON.stringify({mobile,bannerLayout}));
  await tap('[data-banner-edit]',mobile);
  const fill=async value=>evaluate("(()=>{const n=document.querySelector('#external-banner-message');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(n,"+JSON.stringify(value)+");n.dispatchEvent(new Event('input',{bubbles:true}));})()");
  const msg='ახალი ამბავი <img>!';
  await fill(msg);
  await wait("!document.querySelector('[data-banner-save]').disabled");
  await tap('[data-banner-save]',mobile);
  await wait("document.querySelector('[data-external-banner-admin] .mb-retro-tv-screen p')?.textContent.includes('ახალი ამბავი')");
  assert.equal(await evaluate("document.querySelector('[data-external-banner-admin] .mb-retro-tv-screen p').children.length"),0);
  assert.equal(await evaluate("window.__bannerWrites"),1);
  assert.equal(await evaluate("!!document.querySelector('#external-banner-message')"),false);
  await tap('[data-banner-edit]',mobile);
  await fill('განახლებული ტექსტი');
  await tap('[data-banner-save]',mobile);
  await wait("document.querySelector('[data-external-banner-admin] .mb-retro-tv-screen p')?.textContent==='განახლებული ტექსტი'");
  await tap('[data-banner-delete]',mobile);
  await tap('[data-banner-confirm-delete]',mobile);
  await wait("document.querySelector('[data-external-banner-admin] .mb-retro-tv-screen p')?.textContent==='' && !document.querySelector('[data-banner-confirm-delete]')");
  assert.equal(await evaluate("window.__bannerWrites"),3);
  assert.equal(await evaluate("window.__banner.text"),'');
  console.log('PASS: banner add/edit/delete in '+(mobile?'mobile':'desktop')+' Super Admin; escaped text and confirmed persistence');
  assert.ok(await evaluate("document.querySelector('#mb-tv-source-reason').textContent.includes('ჯერ შექმენით')"));
  assert.ok(await evaluate("document.querySelector('[data-tv-source=PARTNER]').disabled"));
  await tap('[data-tv-create-partner]',mobile);
  await wait("document.querySelector('[data-tv-create-dialog] #tv-ad-price')");
  assert.equal(await evaluate("document.querySelector('#tv-ad-password').type"),'password');
  assert.equal(await evaluate("document.querySelector('#tv-ad-price').min"),'0');
  for(const [id,value] of [['tv-ad-company','Fixture company'],['tv-ad-phone','+995555333001'],['tv-ad-password','FixturePassword123!'],['tv-ad-price','0']]){
   await evaluate(`(()=>{const n=document.getElementById(${JSON.stringify(id)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(n,${JSON.stringify(value)});n.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  }
  await tap('[data-tv-create-dialog] button[type=submit]',mobile);
  await wait("!document.querySelector('[data-tv-create-dialog]') && document.querySelector('[data-external-banner-admin] select')?.value==='ad-fixture'");
  assert.equal(await evaluate("window.__adCreateCalls"),1);
  assert.ok(await evaluate("document.querySelector('#mb-tv-source-reason').textContent.includes('ჯერ არ მიიღო წესები')"));
  assert.ok(await evaluate("!document.querySelector('[data-tv-manual]').disabled"));
  console.log('PASS: real Super Admin modal creation, no render exception, zero fee, hidden password, automatic selection and precise reason in '+(mobile?'mobile':'desktop'));

 }



 // First-open audit: all root destinations and independent nested menu states.
 // The same fixtures run on both touch and desktop; only navigation is clicked.
 let firstOpenChecks=0;
 const checked=(v,msg)=>{assert.ok(v,msg);firstOpenChecks++;};
 const populatedHome=async()=>{await cdp('Page.navigate',{url:origin+'/__superadmin-ui?full=1'});await wait("document.querySelector('#superadmin-storage-toggle') && document.querySelector('#superadmin-restaurants-toggle') && document.querySelector('#superadmin-events-toggle') && document.querySelector('[data-sa-personal-account]').innerText.includes('1234')");};
 const visible=sel=>evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)})?.getClientRects().length)`);
 const visibleCount=sel=>evaluate(`[...document.querySelectorAll(${JSON.stringify(sel)})].filter(e=>e.getClientRects().length).length`);
 for(const [width,height,mobile] of [[390,844,true],[1366,768,false]]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
  await populatedHome();
  const roots=await evaluate(`[...document.querySelectorAll('.superadmin-dashboard [data-sa-home-action],.superadmin-dashboard [data-sa-panel]>button')].filter(e=>e.getClientRects().length).map(e=>({selector:e.id?'#'+e.id:'[data-sa-home-action="'+e.dataset.saHomeAction+'"]',region:e.getAttribute('aria-controls'),action:e.dataset.saHomeAction}))`);
  if(mobile)roots.push({selector:'[data-cabinet-preview-trigger]',action:'preview'});
  const world=roots.filter(entry=>entry.selector==='#superadmin-jarvis-world-toggle');
  assert.equal(roots.length-world.length,16,'preserve all pre-existing root destinations');
  assert.equal(world.length,1,'one JARVIS WORLD control');
  assert.equal(world[0].region,'superadmin-jarvis-world-panel');
  for(const entry of roots){
   await populatedHome();await tap(entry.selector,mobile);
   const target=entry.region?'#'+entry.region:({accounting:'.acct-workspace',craftsmen:'.admin-console[data-sa-tools=menu]',preview:'[data-cabinet-preview=menu]'}[entry.action]);
   await wait(`document.querySelector(${JSON.stringify(target)})?.getClientRects().length>0`);
   checked(await visible(target),width+' opens '+entry.selector);
   if(entry.selector==='#superadmin-jarvis-world-toggle')checked(await visible(target+' .jw-admin'),width+' JARVIS WORLD settings opened');
   if(entry.region&&entry.action!=='events'){
    const others=await evaluate(`(()=>{const selected=document.querySelector(${JSON.stringify(entry.selector)});return [...document.querySelectorAll('.superadmin-dashboard [data-sa-panel]>button,.superadmin-dashboard [data-sa-home-action]')].filter(e=>e.getClientRects().length&&e!==selected&&!selected.parentElement.contains(e)).length})()`);
    checked(others===0,width+' unrelated root controls hidden: '+entry.selector);
    if(mobile)checked(await evaluate(`(()=>{const v=document.querySelector('.mb-screen-viewport').getBoundingClientRect();const r=document.querySelector(${JSON.stringify(entry.selector)}).getBoundingClientRect();return r.top>=v.top-2&&r.top<v.bottom})()`),width+' first selected root heading visible: '+entry.selector);
   }
  }
  await populatedHome();await tap('#superadmin-events-toggle',mobile);await wait('document.querySelectorAll("[data-sa-event-kinds]>button").length===2');
  for(let k=0;k<2;k++){
   await evaluate(`document.querySelectorAll('[data-sa-event-kinds]>button')[${k}].id='audit-kind'`);await tap('#audit-kind',mobile);
   await wait('document.querySelectorAll("[data-sa-event-pages]>button").length===9');
   checked(await visibleCount('[data-sa-event-kinds]>button')===1,width+' rental kind '+k);
   for(let j=0;j<9;j++){
    await evaluate(`document.querySelectorAll('[data-sa-event-pages]>button')[${j}].id='audit-page'`);await tap('#audit-page',mobile);
    await wait('document.querySelector("#audit-page")?.getAttribute("aria-expanded")==="true"');
    checked(await visibleCount('[data-sa-event-pages]>button')===1,width+' rental selected page '+k+':'+j);
    await tap('#audit-page',mobile);await wait('document.querySelector("#audit-page")?.getAttribute("aria-expanded")==="false"');
    checked(await visibleCount('[data-sa-event-pages]>button')===9,width+' rental submenu restored '+k+':'+j);
    await evaluate("document.querySelector('#audit-page')?.removeAttribute('id')");
   }
   await tap('#audit-kind',mobile);await wait('!document.querySelector("[data-sa-event-pages]")');await evaluate("document.querySelector('#audit-kind')?.removeAttribute('id')");
  }
  await populatedHome();await tap('#superadmin-restaurants-toggle',mobile);await wait('document.querySelectorAll("[data-sa-restaurant-management] nav>button").length===8');
  for(let j=0;j<8;j++){
   await evaluate(`document.querySelectorAll('[data-sa-restaurant-management] nav>button')[${j}].id='audit-restaurant'`);await tap('#audit-restaurant',mobile);
   await wait('document.querySelector("#audit-restaurant")?.getAttribute("aria-pressed")==="true"');
   checked(await visibleCount('[data-sa-restaurant-management] nav>button')===1,width+' selected restaurant '+j);
   await tap('#audit-restaurant',mobile);await wait('document.querySelector("#audit-restaurant")?.getAttribute("aria-pressed")==="false"');
   checked(await visibleCount('[data-sa-restaurant-management] nav>button')===8,width+' restaurant submenu restored '+j);
   await evaluate("document.querySelector('#audit-restaurant')?.removeAttribute('id')");
  }
  await populatedHome();await tap('#superadmin-growth-analytics-toggle',mobile);await wait('document.querySelectorAll("[data-growth-analytics] details").length===5');
  checked(await evaluate("document.querySelector('#superadmin-growth-analytics-panel').firstElementChild.matches('[data-growth-analytics]')"),'Analytics first');
  checked(await visibleCount('[data-growth-analytics] details[open]')===0,'All details closed initially');
  for(let j=0;j<5;j++){
   await evaluate(`document.querySelectorAll('[data-growth-analytics] details>summary')[${j}].id='audit-growth'`);await tap('#audit-growth',mobile);
   await wait('document.querySelector("#audit-growth")?.parentElement.open');
   checked(await visibleCount('[data-growth-analytics] details[open]')===1,width+' only selected growth detail '+j);
   await evaluate("document.querySelector('#audit-growth')?.removeAttribute('id')");
  }
  await evaluate("(()=>{window.__growthVisits=39;const real=Date.now;Date.now=()=>real()+60000;document.dispatchEvent(new Event('visibilitychange'));Date.now=real;})()");
  await wait("document.querySelector('[data-growth-analytics] > .grid > [data-sa-metric]').innerText.includes('39')");
  checked(await evaluate("document.querySelectorAll('[data-growth-analytics] details[open]').length===1 && document.querySelectorAll('[data-growth-analytics] details')[4].open"),width+' refresh preserves the selected detail');
  await populatedHome();await tap('[data-sa-personal-account]>section>button',mobile);
  await wait('document.querySelector("[data-sa-personal-account] form")');
  checked(await visibleCount('.superadmin-dashboard [data-sa-home-action],.superadmin-dashboard [data-sa-panel]>button')===0,width+' bank form isolated');
  checked(await visible('[data-sa-personal-account] form'),width+' bank form preserved');
  await tap('[data-sa-personal-account]>section>button',mobile);await wait('!document.querySelector("[data-sa-personal-account] form")');
  checked(await visible('#superadmin-storage-toggle'),width+' bank close restores root');
  for(const kind of ['registration','purchase']){
   await populatedHome();await tap('[data-emergency-switch='+kind+']',mobile);await wait('document.querySelector("[data-operation-switches] [role=group]")');
   checked(await visible('[data-operation-switches] [role=group]'),width+' emergency confirmation '+kind);
   checked(await visibleCount('[data-emergency-switch]')===2,width+' both emergency switches retained');
  }
 }
 assert.ok(firstOpenChecks>=70);
 console.log('PASS: '+firstOpenChecks+' first-open, isolation, close and preservation checks on mobile and desktop');

 // Audit the actual populated cabinet at five viewport widths and three languages.
 // Check card/label bounds, button targets, natural wrapping, no overlapping tiles,
 // and the existing operation-switch panel and navigation at each width.
 for(const lang of ['ka','ru','en']){
  for(const [width,height,mobile] of [[320,568,true],[360,640,true],[390,844,true],[1024,768,false],[1440,900,false]]){
   await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
   await cdp('Emulation.setTouchEmulationEnabled',{enabled:mobile});
   await cdp('Page.navigate',{url:origin+'/__superadmin-ui?full=1&lang='+lang});
   await wait("document.querySelector('#superadmin-storage-toggle') && document.querySelector('#superadmin-restaurants-toggle') && document.querySelector('[data-sa-personal-account]').innerText.includes('1234')");
   const m=await evaluate(`(()=>{
     const root=document.querySelector('.superadmin-dashboard'), els=[...root.querySelectorAll('[data-sa-home-action],[data-sa-panel]>button')].filter(e=>e.getClientRects().length);
     const cards=els.map(e=>{const r=e.getBoundingClientRect(),text=e.querySelector('span:not([aria-hidden])')||e, label=text.getBoundingClientRect();return {name:e.textContent.trim(),x:r.x,y:r.y, right:r.right,bottom:r.bottom,w:r.width,h:r.height,overflow:e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1||label.left<r.left-1||label.right>r.right+1||label.bottom>r.bottom+1}});
     const switches=[...root.querySelectorAll('[data-emergency-switch]')].map(e=>({h:e.getBoundingClientRect().height,checked:e.getAttribute('aria-checked'),visible:e.getClientRects().length>0}));
     return {cards,switches,doc:document.documentElement.scrollWidth,screen:innerWidth,root:root.getBoundingClientRect().width};
   })()`);
   assert.ok(m.cards.length>=12,'All available home cards '+lang+' '+width);
   assert.ok(m.doc<=width+1&&m.cards.every(c=>c.x>=-1&&c.right<=width+1),'No horizontal escape '+JSON.stringify({lang,width,m}));
   assert.ok(m.cards.every(c=>c.h>=(mobile?44:40)-1&&!c.overflow),'Readable contained labels and target sizes '+JSON.stringify({lang,width,m}));
   for(let a=0;a<m.cards.length;a++)for(let b=a+1;b<m.cards.length;b++){const x=m.cards[a],y=m.cards[b];assert.ok(x.right<=y.x+1||y.right<=x.x+1||x.bottom<=y.y+1||y.bottom<=x.y+1,'Overlapping navigation: '+JSON.stringify({lang,width,x,y}));}
   assert.equal(m.switches.length,2);assert.ok(m.switches.every(s=>s.visible&&s.h>=44&&s.checked==='true'),'Emergency toggle integrity');
   if(mobile&&width>=360)assert.ok(m.cards.filter(c=>c.w<m.root*.75).length>=10,'Two-column compact menu '+JSON.stringify({lang,width,m}));
   if(!mobile)assert.ok(m.cards.every(c=>c.w<=270&&c.h<=72),'Bounded desktop navigation');
   if(process.env.MB_COMPACT_MOBILE_SCREENSHOT&&lang==='ka'&&width===390){const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(process.env.MB_COMPACT_MOBILE_SCREENSHOT,Buffer.from(r.data,'base64'));}
   console.log('PASS: cabinet layout, menu labels, targets, no overlap, switches and responsive columns: '+lang+' '+width+'x'+height);
  }
 }

} finally {
 ws?.close();chrome.kill();await preview.close();
 await new Promise(resolve=>chrome.exitCode!==null||chrome.signalCode!==null?resolve():chrome.once('exit',resolve));
 await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
