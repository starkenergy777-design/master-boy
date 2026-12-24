// Actual App/React flow in an isolated headless browser. All API data is synthetic.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry=`import React from 'react';import {createRoot} from 'react-dom/client';import '/src/index.css';import {guidedCopy} from '/src/guidedRegistration.ts';window.__copy=guidedCopy;
const qs=new URLSearchParams(location.search);
if(qs.get('entry')==='events'||qs.get('entry')==='restaurants')document.getElementById('mb-public-page').textContent=JSON.stringify({screen:qs.get('entry')});
if(location.pathname==='/__guided-ui')history.replaceState({screen:'wizard'},'');localStorage.clear();localStorage.setItem('mb_lang',qs.get('lang')||'ka');
window.__requests=[];window.__registered=false;window.__paid=qs.has('paid');window.__sms=qs.has('sms');window.__fail=qs.has('lost');
const native=fetch.bind(window),reply=x=>Promise.resolve(Response.json(x));
const user={id:'synthetic-craftsman',roles:['CRAFTSMAN'],phone:'+995555123123',status:'ACTIVE'};
const craft={id:'synthetic-profile',userId:user.id,name:'Test Craftsman',phone:user.phone,status:'ACTIVE',photos:[],cityId:'fixture-city',professionId:'fixture-prof',workingHours:{}};
window.fetch=(input,init)=>{const url=String(input instanceof Request?input.url:input);if(!url.includes('/api/v1/'))return native(input,init);
const p=url.split('/api/v1')[1].split('?')[0],body=init?.body?JSON.parse(init.body):null;window.__requests.push({p,body});
if(p==='/public/jarvis/session'||p==='/public/jarvis/chat')return reply({name:'jarvis',avatar:'/images/jarvis-avatar.png',message:'Synthetic real Jarvis answer',expiresAt:new Date(Date.now()+300000).toISOString(),quota:{limit:4,remaining:p.endsWith('/chat')?3:4,resetAt:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString()}});
if(p==='/craftsmen/nicknames')return reply({names:['master123a','master548h','master777c']});
if(p==='/public/home-top15')return reply({cards:qs.has('featured')?Array.from({length:4},(_,i)=>({...craft,id:'featured-'+i,name:'Master '+i,cityName:'თბილისი',professionName:'ელექტრიკოსი',isTop15:true})):[],serverNow:new Date().toISOString(),refreshAt:new Date(Date.now()+3600000).toISOString()});
if(p==='/public/registration-status')return qs.has('unavailable')?Promise.resolve(Response.json({code:'OPERATION_STATUS_UNAVAILABLE'},{status:503})):reply({paused:qs.has('paused')});
if(p==='/cities')return reply([{id:'fixture-city',name:'თბილისი',isActive:true}]);
if(p==='/professions')return reply([{id:'fixture-prof',name:'ელექტრიკოსი',icon:'Zap'},{id:'fixture-long-prof',name:'დალაგება სახლის, რემონტის შემდეგ დალაგება',icon:'Brush'}]);
if(p==='/restaurants/availability')return reply({enabled:true});
if(p==='/events/availability'||p==='/events/owner/availability')return reply({enabled:true});
if(p==='/events/listings')return reply({listings:[],hasMore:false,nextCursor:null});
if(p==='/restaurants')return reply({restaurants:[],hasMore:false});
if(p==='/craftsmen/registration-price')return reply({amountMinor:window.__paid?3000:0,currency:'GEL'});
if(p==='/auth/registration-sms')return reply({enabled:window.__sms});
if(p==='/auth/registration-sms/send')return reply({challengeId:'fixture-challenge'});
if(p==='/auth/registration-sms/verify')return reply({proof:'fixture-proof'});
if(p==='/auth/craftsman/guided/prepare')return reply({price:{amountMinor:window.__paid?3000:0,currency:'GEL'},token:'a'.repeat(64),offer:window.__paid?null:{amountMinor:0},paymentAvailable:window.__paid,termsVersion:'2026-11-23-unipay-v2',disclosureConfigured:true});
if(p==='/auth/craftsman/register'){if(window.__paid)return reply({id:'11111111-1111-4111-8111-111111111111',status:'PENDING'});window.__registered=true;if(window.__fail)return Promise.reject(TypeError('Synthetic lost response'));return reply({sessionEstablished:true});}
if(p==='/auth/craftsman/guided/result')return reply({registered:window.__registered,outcome:{status:'ACTIVATED'}});
if(p==='/member-push/status')return reply({enabled:false,device:false});
if(p==='/auth/me')return window.__registered?reply(user):Promise.resolve(Response.json({code:'UNAUTHORIZED'},{status:401}));
if(p==='/craftsmen/me')return reply({registered:window.__registered,craftsman:window.__registered?craft:null,top15FocusRequired:true});
if(p==='/craftsmen/me/guided-result')return reply({status:'ACTIVATED',expiresAt:'2027-01-15T00:00:00.000Z'});
if(p==='/craftsmen/me/financial-terms')return reply({accepted:true});
if(p==='/craftsmen/me/listing')return reply({status:'ACTIVE',secondsRemaining:15552000,price:{amountMinor:0,currency:'GEL'}});
if(p==='/top15/me/memberships')return reply([{id:'fixture-membership',craftsmanId:craft.id,status:'ACTIVE',expiresAt:'2027-01-15T00:00:00.000Z',startsAt:'2026-12-14T00:00:00.000Z'}]);
if(p==='/top15/price')return reply({amountMinor:0,currency:'GEL',specialOffer:null});
if(p==='/payments/bog/pending')return reply([]);
if(p==='/top15/providers')return reply(window.__paid?[{id:'prov-bog',name:'BOG',code:'BOG'}]:[]);
return reply({enabled:false});};
const {default:App}=await import('/src/App.tsx');createRoot(document.getElementById('root')).render(<App/>);`;
await fs.mkdir('.audit-guided',{recursive:true});await fs.writeFile('.audit-guided/ui.tsx',entry);
const preview=await createServer({logLevel:'error',server:{host:'127.0.0.1',port:0},plugins:[{name:'guided-registration-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{if(!['','/','/__guided-ui'].includes((req.url||'').split('?')[0]))return next();res.setHeader('Content-Type','text/html');res.end(await server.transformIndexHtml('/__guided-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script id="mb-public-page" type="application/json">{"screen":"wizard"}</script><div id="root"></div><script type="module" src="/.audit-guided/ui.tsx"></script></body></html>'.replace('{"screen":"wizard"}',JSON.stringify({screen:req.url?.startsWith('/__guided-ui')?'wizard':'main'}))));});}}]});
await preview.listen();const origin='http://127.0.0.1:'+preview.httpServer.address().port;
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'master-boy-guided-ui-'));
const chrome=spawn(process.env.CHROME_BIN||'/usr/bin/google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
let startupError='';chrome.stderr.on('data',chunk=>{startupError=(startupError+chunk.toString()).slice(-3000);});chrome.on('error',error=>{startupError=error.message;});
const delay=ms=>new Promise(r=>setTimeout(r,ms));let ws;
try{
  let port;for(let n=0;n<300;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{if(chrome.exitCode!==null)break;await delay(100);}}assert.ok(port,'Chrome startup: '+startupError);
  const target=await(await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let seq=0;const pending=new Map();ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const task=pending.get(m.id);pending.delete(m.id);m.error?task.reject(Error(JSON.stringify(m.error))):task.resolve(m.result);}};
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const wait=async expression=>{for(let i=0;i<100;i++){if(await evaluate('Boolean('+expression+')'))return;await delay(70);}throw Error('UI timeout '+expression+'\n'+await evaluate('document.body.innerText'));};
  const tap=async selector=>{await delay(130);const rect=await evaluate(`(async()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b)throw Error('Missing element');b.scrollIntoView({block:'center',behavior:'instant'});await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);await cdp('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...rect});await cdp('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...rect});await delay(45);};
  const tapText=async text=>{await evaluate(`(()=>{document.getElementById('fixture-action')?.removeAttribute('id');const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}&&b.getClientRects().length);if(!b)throw Error('Missing button '+${JSON.stringify(text)});b.id='fixture-action';})()`);await tap('#fixture-action');};
  const fill=async(selector,value)=>{await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const set=Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set;set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await delay(30);};
  const selectPhoto=async(selector)=>{
    const {root}=await cdp('DOM.getDocument');
    const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector});
    assert.ok(nodeId);
    await cdp('DOM.setFileInputFiles',{nodeId,files:[path.resolve('public/icons/icon-512.jpg')]});
    await wait(`!!document.querySelector(${JSON.stringify(selector.replace(' input[type=file]','')+' img')})?.src.startsWith('data:image/webp;base64,')`);
  };
  const assertRegistrationHeader=async()=>{
    assert.equal(await evaluate("!document.querySelector('.mb-home-portal-shortcut') && !document.querySelector('.mb-home-account-trigger')"),true,'Registration must hide both login shortcuts and the registration trigger');
    assert.equal(await evaluate("document.querySelectorAll('.mb-home-account-actions > button').length"),1,'The existing close control remains available');
  };
  await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*','http://master-boy.onrender.com/*']});
  for(const mode of ['paused','unavailable']){
    await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await cdp('Page.navigate',{url:origin+'/__guided-ui?lang=ka&'+mode+'=1'});
    await wait('document.querySelector("[data-registration-availability='+mode+']")');
    if(mode==='paused')assert.deepEqual(await evaluate('(()=>{const n=document.querySelector(\'[data-registration-availability="paused"] [role="alert"]\');return [n.textContent,getComputedStyle(n).color];})()'),['რეგისტრაცია დროებით შეჩერებულია','rgb(185, 28, 28)']);
    assert.equal(await evaluate('Boolean(document.querySelector(".mb-standard-registration input"))'),false);
    assert.equal(await evaluate('window.__requests.some(x=>x.p.startsWith("/auth/craftsman/")||x.p.startsWith("/auth/registration-sms"))'),false);
  }
  for(const [entry,selector] of [['restaurants','.mb-restaurant-register-entry'],['events','.mb-event-register']]){
    await cdp('Page.navigate',{url:origin+'/__guided-ui?lang=ka&paused=1&entry='+entry});
    await wait('document.querySelector('+JSON.stringify(selector)+')');
    await tap(selector);
    await wait('document.querySelector("[data-registration-availability=paused]")');
    const notice=await evaluate(`(()=>{const n=document.querySelector('[data-registration-availability="paused"] [role="alert"]');return [n.textContent,getComputedStyle(n).color];})()`);
    assert.deepEqual(notice,['რეგისტრაცია დროებით შეჩერებულია','rgb(185, 28, 28)'],entry);
    assert.equal(await evaluate('Boolean(document.querySelector(".mb-screen-viewport form"))'),false,entry);
    assert.equal(await evaluate('window.__requests.some(x=>x.body&&(x.p==="/auth/restaurant/register"||x.p==="/auth/event-owner/register"||x.p==="/auth/registration-sms/send"))'),false,entry);
  }
  console.log('PASS: paused craft, restaurant/bakery, and shared event hall/organizer entry display the same red notice without opening signup forms');
  // The ordinary form fits without hiding overflow or dropping any fields.
  const assertStandardFits=async(label)=>{
    await evaluate('document.fonts.ready');await delay(300);
    const layout=await evaluate(`(()=>{const body=document.querySelector('.mb-home-account-body'),r=body.getBoundingClientRect();return {scroll:body.scrollHeight,client:body.clientHeight,horizontal:body.scrollWidth>body.clientWidth,documentOverflow:document.documentElement.scrollHeight>innerHeight+1,clipped:[...document.querySelectorAll('.mb-standard-registration input,.mb-standard-registration select,.mb-standard-registration textarea,.mb-standard-registration button,.mb-standard-registration-switch,.mb-home-account-actions button')].filter(e=>e.getClientRects().length).filter(e=>{const b=e.getBoundingClientRect();return b.top<r.top-1||b.bottom>r.bottom+1||b.left<r.left-1||b.right>r.right+1;}).map(e=>e.tagName+': '+e.textContent.slice(0,60))};})()`);
    assert.ok(layout.scroll<=layout.client+1,label+' scroll: '+JSON.stringify(layout));
    assert.equal(layout.horizontal,false,label+' horizontal overflow');assert.equal(layout.documentOverflow,false,label+' document overflow');assert.deepEqual(layout.clipped,[],label+' clipped controls');
  };
  const assertMobileReadability=async(width,height)=>{
    if(width>=980)return;
    const sizes=await evaluate(`(()=>{const panel=document.querySelector('.mb-home-account-body').getBoundingClientRect(),form=document.querySelector('.mb-standard-registration'),end=form.querySelector('.mb-registration-actions').getBoundingClientRect(),input=form.querySelector('input'),label=form.querySelector('.mb-registration-fields label');return {bottomGap:panel.bottom-end.bottom,label:parseFloat(getComputedStyle(label).fontSize),input:parseFloat(getComputedStyle(input).fontSize),control:input.getBoundingClientRect().height,button:form.querySelector('.mb-registration-actions > button').getBoundingClientRect().height};})()`);
    assert.ok(Math.abs(sizes.bottomGap)<=2,'Use available phone panel height: '+JSON.stringify(sizes));
    if(height>=800){assert.ok(sizes.label>=14&&sizes.input>=16&&sizes.control>=50&&sizes.button>=50,'Readable phone-sized text and controls: '+JSON.stringify(sizes));}
  };
  for(const [width,height,lang,paid,sms] of [[320,568,'ka',false,false],[320,568,'ru',false,false],[320,568,'en',false,false],[360,640,'ka',true,false],[390,844,'ka',false,false],[390,844,'ru',true,true],[390,844,'en',false,true],[412,915,'ka',false,false],[430,932,'ru',false,false],[1366,768,'ka',true,true],[1440,900,'en',false,false]]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
    await cdp('Page.navigate',{url:origin+'/__guided-ui?lang='+lang+(paid?'&paid=1':'')+(sms?'&sms=1':'')});await wait('document.querySelector(".mb-standard-registration input")');
    await assertRegistrationHeader();await assertStandardFits(width+' '+lang+' empty step 1');await assertMobileReadability(width,height);
    assert.equal(await evaluate('document.querySelector(".mb-standard-registration h2")===null'),true,'Remove the duplicate personal/profession heading');
    assert.equal(await evaluate(`document.querySelector('.mb-standard-registration').innerText.includes('შეავსეთ ველები ხელოსნის პროფილის გასააქტიურებლად')||document.querySelector('.mb-standard-registration').innerText.includes('Fill in the details to activate your craftsman profile.')`),false,'Remove the redundant activation instructions');
    assert.equal(await evaluate('document.querySelectorAll(".mb-registration-fields input,.mb-registration-fields select,.mb-registration-fields textarea").length'),6,'Keep every existing field');
    assert.equal(await evaluate("document.querySelector('.mb-standard-registration input[type=text]').placeholder.includes('გიორგი ბერიძე')"),false);
    await tap('.mb-standard-registration .mb-name-choice-trigger');await wait("document.querySelector('.mb-name-choices[open] button')?.textContent==='master123a'");await tap('.mb-name-choices[open] button');await wait("!document.querySelector('.mb-name-choices[open]')");assert.equal(await evaluate("document.querySelector('.mb-standard-registration input[type=text]').value"),'master123a');
    await fill('.mb-standard-registration input[type=text]','Test Craftsman');await fill('.mb-standard-registration input[type=tel]','+995555123123');await fill('.mb-standard-registration input[minlength]','Synthetic password 123');await fill('.mb-standard-registration textarea','Synthetic experience');await selectPhoto('.mb-standard-registration .mb-registration-upload input[type=file]');
    const eye='button[aria-controls="craftsman-register-password"]';
    assert.equal(await evaluate('document.querySelector('+JSON.stringify(eye)+').getBoundingClientRect().width>=48'),true);
    await tap(eye);assert.equal(await evaluate('document.getElementById("craftsman-register-password").type'),'password');
    await tap(eye);assert.equal(await evaluate('document.getElementById("craftsman-register-password").value'),'Synthetic password 123');
    await tap('.mb-registration-profession button[aria-haspopup=listbox]');await wait('document.querySelector(".mb-profession-dialog [role=option]")');await tap('.mb-profession-dialog [role=option]:last-child');await wait('!document.querySelector(".mb-profession-dialog")');
    await wait(`document.querySelector('[data-registration-quote]').textContent.includes('${paid?'30.00':'0.00'}')`);
    assert.equal(await evaluate("document.querySelector('[data-registration-quote]').textContent.includes('180')"),true);
    assert.equal(await evaluate("!!document.querySelector('.mb-standard-registration input[type=url]')"),false);
    const uploadStyle=await evaluate("(()=>{const s=getComputedStyle(document.querySelector('.mb-registration-upload-button'));return [s.color,s.backgroundColor,s.backgroundImage];})()");
    assert.equal(uploadStyle[0],'rgb(255, 255, 255)');assert.equal(uploadStyle[1],'rgb(22, 101, 52)');assert.match(uploadStyle[2],/rgb\(21, 128, 61\)/);
    await assertStandardFits(width+' '+lang+' completed step 1 with long profession and photo');
    await assertMobileReadability(width,height);
    if(width===320&&lang==='ka')await fs.writeFile('.audit-guided/standard-compact-320.png',Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
    if(width===390&&lang==='ka')await fs.writeFile('.audit-guided/standard-readable-390.png',Buffer.from((await cdp('Page.captureScreenshot',{format:'png'})).data,'base64'));
    await tap('.mb-registration-actions > button');await wait("document.querySelector('.mb-standard-registration[data-step=\"2\"]')");
    await assertStandardFits(width+' '+lang+' step 2');
    await tap('.mb-registration-actions > button');await wait("document.querySelector('.mb-standard-registration[data-step=\"3\"]')");await wait('!document.querySelector(".mb-standard-registration .animate-spin")');
    await assertStandardFits(width+' '+lang+' step 3'+(paid?' paid':' free')+(sms?' SMS':''));
    assert.equal(await evaluate('window.__requests.filter(r=>r.p==="/auth/craftsman/register").length'),0,'Layout checks never submit registration');
    console.log('PASS: ordinary registration, all fields, long profession/photo and all three steps fit at '+width+'x'+height+' '+lang);
  }
  for(const [width,height,lang,lost] of [[320,568,'ka',false],[390,844,'ru',true],[1440,900,'en',false]]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});
    await cdp('Page.navigate',{url:origin+'/__guided-ui?lang='+lang+(lost?'&lost=1':'')});
    await wait('window.__copy');const c=await evaluate('window.__copy['+JSON.stringify(lang)+']');
    await wait(`document.body?.innerText.includes(${JSON.stringify(c.start)})`);await assertRegistrationHeader();assert.equal(await evaluate("document.querySelector('.mb-home-information')===null"),true,'Standard registration excludes unrelated footer links');await tapText(c.start);await wait('document.querySelector(".mb-guided-registration")');await assertRegistrationHeader();
    assert.equal(await evaluate("document.querySelector('.mb-home-information')===null"),true,'Guided registration excludes unrelated footer links');
    const title=step=>`document.querySelector('.mb-guided-registration header').textContent.includes('· ${step+1} / 9')`;
    await tap('.mb-guided-registration .mb-name-choice-trigger');await wait("document.querySelector('.mb-name-choices[open] button')?.textContent==='master123a'");await tap('.mb-name-choices[open] button');await wait("!document.querySelector('.mb-name-choices[open]')");assert.equal(await evaluate("document.querySelector('.mb-guided-registration input').value"),'master123a');
    await fill('.mb-guided-registration input','Test Craftsman');await tapText(c.next);await wait(title(1));await fill('.mb-guided-registration input','+995555123123');
    await tapText(c.help);await wait("document.querySelector('.mb-public-jarvis-dialog[open] textarea:not(:disabled)')");
    await fill('.mb-public-jarvis-dialog[open] textarea','What is your name?');await wait("!document.querySelector('.mb-public-jarvis-dialog[open] button[type=submit]').disabled");await tap('.mb-public-jarvis-dialog[open] button[type=submit]');await wait("document.body?.innerText.includes('Synthetic real Jarvis answer')");
    const chat=await evaluate("window.__requests.filter(r=>r.p==='/public/jarvis/chat')");assert.equal(chat.length,1);assert.equal(chat[0].body.message,'What is your name?');
    assert.ok(!JSON.stringify(chat).includes('+995555123123'),'Registration phone is never attached to chat');assert.deepEqual(Object.keys(chat[0].body).sort(),['conversationId','history','message']);
    if(width<980)await evaluate('history.back()');else await tap('.mb-public-jarvis-dialog[open] .mb-jarvis-header button:last-child');await wait('document.querySelector(".mb-guided-registration input[type=tel]")');assert.equal(await evaluate('document.querySelector(".mb-guided-registration input").value'),'+995555123123');
    await tapText(c.next);await wait(title(2));await evaluate(`(()=>{for(const id of ['guided-password','guided-password-confirmation']){const el=document.getElementById(id);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'Synthetic password 123');}})()`); // No input event: native password-manager autofill simulation.
    assert.deepEqual(await evaluate("['guided-password','guided-password-confirmation'].map(id=>document.getElementById(id).type)"),['password','password']);
    for(const id of ['guided-password','guided-password-confirmation']){
      await tap(`button[aria-controls="${id}"]`);
      assert.equal(await evaluate(`document.getElementById('${id}').type`),'text');
      assert.equal(await evaluate(`document.getElementById('${id}').value`),'Synthetic password 123');
      assert.equal(await evaluate(`document.querySelector('button[aria-controls="${id}"]').getAttribute('aria-pressed')`),'true');
      await tap(`button[aria-controls="${id}"]`);assert.equal(await evaluate(`document.getElementById('${id}').type`),'password');
    }
    assert.equal(await evaluate("window.__requests.filter(r=>r.p==='/auth/craftsman/register').length"),0,'Visibility controls do not submit the form');
    await tapText(c.next);await wait(title(3));
    await tap('.mb-guided-registration [aria-pressed]');await tapText(c.next);await wait(title(4));await tap('.mb-guided-registration [aria-pressed]');await tapText(c.next);await wait(title(5));
    if(!lost){await selectPhoto('.mb-guided-registration .mb-registration-upload input[type=file]');await tapText(c.next);}
    else await tapText(c.skip);
    await wait(title(6));
    assert.equal(await evaluate("document.querySelectorAll('.mb-guided-registration input[type=time]').length"),0);
    // Explicitly opt into and out of the optional schedule.
    await evaluate("document.querySelectorAll('.mb-guided-registration fieldset input[type=checkbox]')[1].click()");
    await wait("document.querySelectorAll('.mb-guided-registration input[type=time]').length===12");
    await evaluate("document.querySelectorAll('.mb-guided-registration fieldset input[type=checkbox]')[1].click()");
    await wait("document.querySelectorAll('.mb-guided-registration input[type=time]').length===0");
    await tapText(c.next);await wait(title(7));await tapText(c.next);await wait(title(8));
    await wait("document.querySelector('.mb-guided-registration input[type=checkbox]')");
    await assertRegistrationHeader();
    assert.equal(await evaluate('document.querySelector(".mb-guided-registration").scrollWidth<=document.querySelector(".mb-guided-registration").clientWidth'),true,'No horizontal clipping');
    // Edit and return to summary; no field, SMS proof or password is put in browser history.
    await tapText(c.edit);await wait(title(0));assert.equal(await evaluate('document.querySelector(".mb-guided-registration input").value'),'Test Craftsman');
    await tapText(c.next);await wait(title(1));if(width<980)await evaluate('history.back()');else await tapText(c.back);await wait(title(0));await tapText(c.next);await wait(title(1));
    for(let s=1;s<8;s++){await tapText(c.next);await wait(title(s+1));}
    await wait("document.querySelector('.mb-guided-registration input[type=checkbox]')");await tap('.mb-guided-registration input[type=checkbox]');
    await evaluate(`(()=>{const b=[...document.querySelectorAll('.mb-guided-registration button')].find(b=>b.textContent.trim()===${JSON.stringify(c.finish)});b.click();b.click();})()`);
    await wait("document.querySelector('.craftsman-dashboard')");
    await wait("document.querySelector('[data-testid=member-push-panel]')");
    assert.equal(await evaluate("window.__requests.filter(r=>r.p==='/member-push/enable').length"),0);
    assert.equal(await evaluate("window.__requests.filter(r=>r.p==='/auth/craftsman/register').length"),1);
    assert.equal(await evaluate("window.__requests.find(r=>r.p==='/auth/craftsman/register').body.password"),'Synthetic password 123','Silent autofill survives step navigation');
    assert.deepEqual(await evaluate("window.__requests.find(r=>r.p==='/auth/craftsman/register').body.workingHours"),{});
    const photos=await evaluate("window.__requests.find(r=>r.p==='/auth/craftsman/register').body.photos");
    if(lost)assert.equal(photos.length,0);else{assert.equal(photos.length,1);assert.ok(photos[0].url.startsWith('data:image/webp;base64,')&&photos[0].url.length<=32791);}

    assert.equal(await evaluate("window.__requests.filter(r=>r.p==='/public/jarvis/chat').length"),1,'Only the explicitly typed question invokes AI; registration never does');
    assert.equal(await evaluate("JSON.stringify(history.state).includes('Synthetic')"),false);
    console.log('PASS: complete App registration, help/native Back, editing, real Jarvis help with private form isolation, double-click protection and '+(lost?'lost-response recovery':'cabinet entry')+' at '+width+'x'+height+' '+lang);
  }
  // Paid guided registration never falls back to the ordinary form or creates an account before bank settlement.
  for(const [width,height,lang] of [[320,568,'ka'],[390,844,'ru'],[1440,900,'en']]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});
    await cdp('Page.navigate',{url:origin+'/__guided-ui?lang='+lang+'&paid=1'});
    await wait('window.__copy');const c=await evaluate('window.__copy['+JSON.stringify(lang)+']');
    await wait(`document.body?.innerText.includes(${JSON.stringify(c.start)})`);await tapText(c.start);
    const title=step=>`document.querySelector('.mb-guided-registration header').textContent.includes('· ${step+1} / 9')`;
    await fill('.mb-guided-registration input','Paid Test Craftsman');await tapText(c.next);await wait(title(1));
    await fill('.mb-guided-registration input','+995555123123');await tapText(c.next);await wait(title(2));
    await fill('#guided-password','Synthetic password 123');await fill('#guided-password-confirmation','Synthetic password 123');
    await tapText(c.next);await wait(title(3));await tap('.mb-guided-registration [aria-pressed]');await tapText(c.next);await wait(title(4));
    await tap('.mb-guided-registration [aria-pressed]');await tapText(c.next);await wait(title(5));await tapText(c.skip);await wait(title(6));
    await tapText(c.next);await wait(title(7));await tapText(c.next);await wait(title(8));
    await wait("document.querySelector('#guided-bank-account')");
    assert.equal(await evaluate("document.querySelector('.mb-guided-registration').innerText.includes('30.00 GEL')"),true);
    const payLabel={ka:'გადახდა და რეგისტრაცია',ru:'Оплатить и зарегистрироваться',en:'Pay and register'}[lang];
    const payDisabled=()=>evaluate(`[...document.querySelectorAll('.mb-guided-registration button')].find(b=>b.textContent.trim()===${JSON.stringify(payLabel)}).disabled`);
    assert.equal(await payDisabled(),true);await tap('.mb-guided-registration input[type=checkbox]');assert.equal(await payDisabled(),true);
    await fill('#guided-bank-account','GE29NB0000000101904917');assert.equal(await payDisabled(),false);
    assert.equal(await evaluate("document.querySelector('.mb-guided-registration').scrollWidth<=document.querySelector('.mb-guided-registration').clientWidth"),true);
    await evaluate(`(()=>{const b=[...document.querySelectorAll('.mb-guided-registration button')].find(b=>b.textContent.trim()===${JSON.stringify(payLabel)});b.click();b.click();})()`);
    await wait("window.__requests.filter(r=>r.p==='/auth/craftsman/register').length===1");await delay(250);
    const req=await evaluate("window.__requests.find(r=>r.p==='/auth/craftsman/register').body");
    assert.equal(req.paid,true);assert.equal(req.providerId,'prov-bog');assert.equal(req.bankAccount,'GE29NB0000000101904917');assert.equal(req.financialTermsAccepted,true);assert.ok(req.checkoutProof);
    assert.equal(await evaluate("window.__registered"),false);assert.equal(await evaluate("!!document.querySelector('.mb-guided-registration')"),true);assert.equal(await evaluate("!!document.querySelector('.craftsman-dashboard')"),false);
    assert.equal(await evaluate("JSON.stringify(history.state).includes('GE29NB')||JSON.stringify(localStorage).includes('GE29NB')||JSON.stringify(localStorage).includes('Synthetic password')"),false);
    console.log('PASS: paid guided registration price, required IBAN and consent, one BOG checkout request and no activation before settlement at '+width+'x'+height+' '+lang);
  }
  // Switching to the standard form transfers ordinary fields, never credentials/proofs.
  const c=await evaluate('window.__copy.ka');await cdp('Page.navigate',{url:origin+'/__guided-ui?lang=ka'});await wait(`document.body?.innerText.includes(${JSON.stringify(c.start)})`);await tapText(c.start);await fill('.mb-guided-registration input','Transfer Name');await tapText(c.next);await fill('.mb-guided-registration input','+995555123123');await tapText(c.next);await fill('.mb-guided-registration input','Synthetic password 123');await tapText(c.normal);await wait('document.querySelector(".mb-registration")');
  const values=await evaluate("[...document.querySelectorAll('.mb-registration input')].map(i=>i.value)");assert.ok(values.includes('Transfer Name'));assert.ok(values.includes('+995555123123'));assert.ok(!values.includes('Synthetic password 123'));
  await tapText(c.start);await evaluate('window.__reloadPending=true');await cdp('Page.reload');await wait('!window.__reloadPending && document.querySelector(".mb-guided-registration input")');assert.equal(await evaluate('document.querySelector(".mb-guided-registration input").value'),'');
  console.log('PASS: standard-form transfer excludes secrets; reload restores guided registration surface with no persisted personal data');
  await tap('.mb-home-account-actions > button:last-child');await wait("document.querySelector('.mb-home-information .mb-restaurant-link')");
  assert.equal(await evaluate("!!document.querySelector('.mb-home-portal-shortcut') && document.querySelectorAll('.mb-home-account-trigger').length===2"),true,'Home account entry controls return after closing registration');
  assert.equal(await evaluate("!!document.querySelector('.mb-home-information .mb-tools-link') && !!document.querySelector('.mb-home-information a[href=\"/platform-info\"]') && !!document.querySelector('.mb-home-information .mb-home-terms')"),true,'Unrelated footer links remain on the home page');
  await tap('.mb-home-account-trigger:first-child');await wait("document.querySelector('.mb-login')");assert.equal(await evaluate("!!document.querySelector('.mb-home-information')"),true,'Login footer behavior is unchanged');
  assert.equal(await evaluate("!!document.querySelector('.mb-home-portal-shortcut') && document.querySelectorAll('.mb-home-account-trigger').length===2"),true,'Login account entry controls are unchanged');
  console.log('PASS: both registration paths hide all three upper account entry controls; close, home and login behavior remain intact');
  console.log('PASS: password visibility controls preserve values without submission; both registration paths hide unrelated footer links while home/login keep them');
}finally{
  ws?.close();chrome.kill();await preview.close();await new Promise(r=>chrome.exitCode!==null||chrome.signalCode!==null?r():chrome.once('exit',r));
  const resolved=path.resolve(profile),root=path.resolve(os.tmpdir())+path.sep;if(!resolved.startsWith(root))throw Error('Unexpected profile cleanup path');
  await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
