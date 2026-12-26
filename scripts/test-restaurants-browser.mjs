import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const origin=process.env.RESTAURANT_PREVIEW_URL;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin??''))throw Error('Synthetic loopback preview required');
const workspace=path.resolve(fileURLToPath(new URL('..',import.meta.url)));
const output=process.env.RESTAURANT_BROWSER_OUTPUT;
if(output)await fs.mkdir(output,{recursive:true});
const temporaryRoot=await fs.realpath(os.tmpdir());
const profile=await fs.mkdtemp(path.join(temporaryRoot,'master-boy-restaurant-'));
const chrome=spawn(process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/google-chrome'),['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let chromeStderr='';chrome.stderr?.on('data',chunk=>{chromeStderr=(chromeStderr+String(chunk)).slice(-4000);});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let ws;
try{
 let port;
 for(let n=0;n<300;n++){if(chrome.exitCode!==null)break;try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
 assert.ok(port,'Chrome startup: '+chromeStderr);
 const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
 let seq=0;const requests=new Map(),errors=[];
 ws.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const r=requests.get(m.id);requests.delete(m.id);if(m.error)r?.reject(Error(JSON.stringify(m.error)));else r?.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text+': '+m.params.exceptionDetails.exception?.description);};
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;requests.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const evaluate=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value;};
 const wait=async expression=>{for(let n=0;n<100;n++){if(await evaluate("Boolean("+expression+")"))return;await delay(100);}throw Error('UI timeout: '+expression+'\n'+await evaluate('document.body.innerText'));};
 const clickText=async(text,scope='button')=>{await evaluate(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(scope)})].find(e=>e.textContent.trim()===${JSON.stringify(text)});if(!b)throw Error('Button missing '+${JSON.stringify(text)});b.scrollIntoView({block:'center'});b.click();})()`);};
 const screenshot=async name=>{if(!output)return;const r=await cdp('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});await fs.writeFile(path.join(output,name+'.png'),Buffer.from(r.data,'base64'));};
 await cdp('Page.enable');await cdp('Runtime.enable');await cdp('Network.enable');
 await cdp('Network.setBlockedURLs',{urls:['*://*.supabase.co/*','*://*.google.com/*','*://*.bog.ge/*']});
 await cdp('Page.navigate',{url:origin});await wait('document.querySelector(".mb-home")');
 const report=[];
 const fill=async values=>evaluate(`(()=>{for(const [key,value]of Object.entries(${JSON.stringify(values)})){const e=document.querySelector('[data-screen=restaurant-registration] form [name='+key+']');if(!e)throw Error('Missing field '+key);const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
 const labels={ka:{nav:'რესტორნები + საცხობები',register:'რეგისტრაცია',owner:'კაბინეტი',title:'რესტორნები და საცხობები',search:'აირჩიე ქალაქი და მოძებნე',menu:'ჩვენი კერძები'},ru:{nav:'Рестораны + пекарни',register:'Регистрация',owner:'Кабинет',title:'Рестораны и пекарни',search:'Выберите город и найдите',menu:'Наши блюда'},en:{nav:'Restaurants + Bakeries',register:'Registration',owner:'Dashboard',title:'Restaurants and bakeries',search:'Choose a city and search',menu:'Our dishes'}};
 for(const [width,height]of [[390,844],[320,568],[1440,900]])for(const lang of ['ka','ru','en']){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:width<980});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<980});await cdp('Emulation.setUserAgentOverride',{userAgent:width<980?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36'});
  await cdp('Network.clearBrowserCookies');
  await evaluate(`localStorage.setItem('mb_lang',${JSON.stringify(lang)});localStorage.removeItem('mb_browser_session');`);
  await fetch(origin+'/__restaurant-flag',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:false})});
  await cdp('Page.navigate',{url:origin});await wait('document.querySelector(".mb-home-search")');await evaluate('document.fonts.ready.then(()=>true)');await delay(200);
  const baseline=await evaluate('(()=>{const e=document.querySelector(".mb-screen-viewport");return {height:e.clientHeight,scrollHeight:e.scrollHeight};})()');
  await fetch(origin+'/__restaurant-flag',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:true})});
  await cdp('Page.navigate',{url:origin});
  await wait('document.querySelector(".mb-restaurant-link")');await evaluate('document.fonts.ready.then(()=>true)');await delay(200);
  const home=await evaluate(`(()=>{const e=document.querySelector('.mb-screen-viewport');return {width:e.clientWidth,scrollWidth:e.scrollWidth,height:e.clientHeight,scrollHeight:e.scrollHeight}})()`);
  assert.ok(home.scrollWidth<=home.width+1,JSON.stringify({width,lang,home}));
  await screenshot('home-'+lang+'-'+width);
  const catalogPath=(lang==='ka'?'':'/'+lang)+'/restaurants';
  const restaurantLink='a.mb-restaurant-link[href="'+catalogPath+'"]';
  // Other homepage layout is not under test; measure but do not impose a historical height.

  await clickText(width<980?labels[lang].title:labels[lang].nav,restaurantLink);
  await wait('document.querySelector("[data-screen=restaurants] select option[value=city1]")');
  assert.equal(await evaluate('location.pathname'),catalogPath);
  assert.equal(await evaluate('new URL(document.querySelector("link[rel=canonical]").href).pathname'),catalogPath);
  const copy=await evaluate(`(()=>{const t=document.querySelector('.mb-topbar[data-restaurant-title] .mb-page-title > span'),root=document.querySelector('.mb-restaurant-search'),r=t.getBoundingClientRect();return {title:t.textContent,owner:root.querySelector('.mb-restaurant-owner-entry').textContent,register:root.querySelector('.mb-restaurant-register-entry').textContent,search:root.querySelector('.mb-restaurant-city-heading').textContent,oldHeading:!!root.querySelector('h1'),cityFont:parseFloat(getComputedStyle(root.querySelector('.mb-restaurant-city-heading')).fontSize),titleFits:t.scrollWidth<=t.clientWidth+1,titleFont:parseFloat(getComputedStyle(t).fontSize),oneLine:r.height<=parseFloat(getComputedStyle(t).lineHeight)+1};})()`);
  assert.deepEqual({title:copy.title,owner:copy.owner,register:copy.register,search:copy.search},{title:labels[lang].title,owner:labels[lang].owner,register:labels[lang].register,search:labels[lang].search});
  assert.ok(copy.titleFits&&copy.oneLine&&copy.titleFont>=11&&!copy.oldHeading&&copy.cityFont>=20,JSON.stringify({width,lang,copy}));

  if(width<980){
    const visual=await evaluate("(()=>{const root=document.querySelector('.mb-restaurant-search'),s=root.querySelector('select'),ss=getComputedStyle(s),reg=getComputedStyle(root.querySelector('.mb-restaurant-register-entry')),owner=getComputedStyle(root.querySelector('.mb-restaurant-owner-entry')),r=s.getBoundingClientRect(),viewport=document.querySelector('[data-screen=restaurants]').getBoundingClientRect();return {height:r.height,left:r.left-viewport.left,right:viewport.right-r.right,appearance:ss.appearance,arrow:ss.backgroundImage,arrowSize:ss.backgroundSize,reg:reg.backgroundColor,owner:owner.backgroundColor,raised:[...root.querySelectorAll('button')].every(b=>getComputedStyle(b).boxShadow.includes('inset'))};})()");
    assert.ok(visual.height>=96&&visual.left>=0&&visual.left<=9&&visual.right>=0&&visual.right<=9&&visual.appearance==='none'&&visual.arrow.includes('data:image/svg+xml')&&visual.arrowSize==='32px 32px'&&visual.reg==='rgb(22, 101, 52)'&&visual.owner==='rgb(125, 211, 252)'&&visual.raised,JSON.stringify({width,lang,visual}));
    await screenshot('city-picker-'+lang+'-'+width);
  }
  await evaluate(`(()=>{const s=document.querySelector('[data-screen=restaurants] select');s.value='city1';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('document.body.innerText.includes("Our Restaurant")');
  assert.ok(await evaluate("!!document.querySelector('[data-business-kind=RESTAURANT]')"));
  assert.match(await evaluate("document.querySelector('[data-screen=restaurants] a[target=_blank]').href"),/^https:\/\/www.google.com\/maps\//);
  const layout=await evaluate("(()=>{const e=document.querySelector('[data-screen=restaurants]');return {width:e.clientWidth,scrollWidth:e.scrollWidth}})()");
  assert.ok(layout.scrollWidth<=layout.width+1,JSON.stringify({width,lang,layout}));
  await screenshot('catalog-'+lang+'-'+width);
  await clickText(labels[lang].menu);
  await wait('document.body.innerText.includes("ხაჭაპური")');
  await cdp('Page.navigate',{url:origin});
  await wait(`[...document.querySelectorAll(${JSON.stringify(restaurantLink)})].some(e=>e.textContent.trim()===${JSON.stringify(width<980?labels[lang].title:labels[lang].nav)})`);
  await clickText(width<980?labels[lang].title:labels[lang].nav,restaurantLink);await wait('document.querySelector("[data-screen=restaurants] select")');
  await clickText(labels[lang].register);
  await wait('document.querySelector("input[name=accountPhone]")');
  const wording=await evaluate("document.querySelector('[data-screen=restaurant-registration]').innerText");
  const expectedIntro={ka:'ბიზნესი კატალოგში',ru:'Бизнес появится',en:'The business will appear'}[lang];
  assert.ok(wording.includes(expectedIntro),JSON.stringify({lang,wording}));
  assert.ok(!wording.includes({ka:'რესტორანი კატალოგში',ru:'Ресторан появится',en:'The restaurant will appear'}[lang]));

  const form=await evaluate("(()=>{const e=document.querySelector('[data-screen=restaurant-registration]');return {width:e.clientWidth,scrollWidth:e.scrollWidth,inputs:[...e.querySelectorAll('input,select,textarea')].length}})()");
  assert.ok(form.scrollWidth<=form.width+1&&form.inputs>=9,JSON.stringify({width,lang,form}));
  await screenshot('registration-'+lang+'-'+width);
  report.push({width,height,lang,home,baseline,form});
  const next={ka:'შემდეგი',ru:'Далее',en:'Next'}[lang];
  assert.equal(await evaluate("document.querySelector('select[name=businessKind]').value"),'');
  await fill({name:'Browser Bakery',cityId:'city1',phone:'+995555010900',address:'Browser fixture street',description:'Line one\nLine two'});
  await clickText(next);
  assert.equal(await evaluate("document.querySelector('[data-restaurant-step=\"0\"]').hidden"),false,'No default business type');
  await fill({businessKind:width===390?'BAKERY':'RESTAURANT'});
  await clickText(next);
  await wait('document.querySelectorAll("[data-restaurant-step]")[1].hidden===false');
  await fill({mapsUrl:'https://www.google.com/maps/@42,41,17z'});
  await clickText(next);
  await wait('document.querySelectorAll("[data-restaurant-step]")[2].hidden===false');
  assert.equal(await evaluate('document.querySelector("input[name=password]").type'),'password');
  const show={ka:'პაროლის ჩვენება',ru:'Показать пароль',en:'Show password'}[lang];
  const hide={ka:'პაროლის დამალვა',ru:'Скрыть пароль',en:'Hide password'}[lang];
  assert.ok(await evaluate(`[...document.querySelectorAll('[data-restaurant-step="2"] button')].find(b=>b.textContent.trim()===${JSON.stringify(show)}).getBoundingClientRect().height>=44`));
  await clickText(show);
  assert.deepEqual(await evaluate(`['password','confirmPassword'].map(name=>document.querySelector('input[name='+name+']').type)`),['text','text']);
  await clickText(hide);
  assert.deepEqual(await evaluate(`['password','confirmPassword'].map(name=>document.querySelector('input[name='+name+']').type)`),['password','password']);
  const stageLayout=await evaluate("(()=>{const e=document.querySelector('[data-screen=restaurant-registration]');return {width:e.clientWidth,scrollWidth:e.scrollWidth}})()");
  assert.ok(stageLayout.scrollWidth<=stageLayout.width+1,JSON.stringify(stageLayout));
  if(width===390&&lang==='ka'){
    await fill({accountPhone:'555010900',password:'browser-fixture-strong',confirmPassword:'not-the-same'});
    await clickText('რეგისტრაცია');
    await wait('document.body.innerText.includes("პაროლები ერთმანეთს არ ემთხვევა")');
    await fill({confirmPassword:'browser-fixture-strong'});
    await clickText('რეგისტრაცია');
    await wait('document.querySelector("#restaurant-owner-heading")');
    await wait('document.querySelector("[data-owner-business-kind=BAKERY]")');
    assert.equal(await evaluate("document.querySelector('select[name=businessKind]').value"),'BAKERY');
    await wait('document.querySelector("[data-testid=member-push-panel]")');
    await wait('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="პროდუქტის დამატება")');
    await clickText('მენიუ / პროდუქტის ფოტო');
    await clickText('პროდუქტის დამატება');
    await wait('document.querySelector("input[name=price]")');
    await evaluate('(()=>{const form=document.querySelector("input[name=price]").form;form.querySelector("[name=name]").value="Browser dish";form.querySelector("[name=price]").value="18.50";form.requestSubmit();})()');
    await wait('[...document.querySelectorAll("article")].some(e=>e.textContent.includes("Browser dish")&&e.textContent.includes("18.50"))');
    await evaluate('window.confirm=()=>true');
    await clickText('წაშლა','article button');
    await wait('![...document.querySelectorAll("article")].some(e=>e.textContent.includes("Browser dish"))');
  }
 }
 // Both staff roles use real fixture routes; no access to production.
 await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
 for(const role of ['admin','super']){
   await cdp('Network.clearBrowserCookies');
   await evaluate(`(async()=>{localStorage.setItem('mb_lang','ka');localStorage.setItem('mb_browser_session','1');const r=await fetch('/__restaurant-test-session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:${JSON.stringify(role)}})});return r.ok;})()`);
   await cdp('Page.navigate',{url:origin});
   await wait('document.querySelector(".mb-home-portal-shortcut")?.textContent.includes("კაბინეტი")');
   await evaluate('document.querySelector(".mb-home-portal-shortcut").click()');
   const restaurantPanelLabel=role==='super'?'რესტორნები და საცხობები':'რესტორნებისა და საცხობების მართვა';
   await wait(`[...document.querySelectorAll("button")].some(b=>b.textContent.trim()===${JSON.stringify(restaurantPanelLabel)})`);
   await clickText(restaurantPanelLabel);
   await wait('document.querySelector("#restaurant-admin-heading")');
   const root='document.querySelector("#restaurant-admin-heading").parentElement';
   if(role==='super'){
     const openSection=async label=>{
       const selected=await evaluate("document.querySelector('[data-sa-restaurant-management] > nav > button[aria-pressed=true]')?.textContent.trim()");
       if(selected&&selected!==label){
         assert.equal(await evaluate("[...document.querySelectorAll('[data-sa-restaurant-management] > nav > button')].filter(b=>b.getClientRects().length).length"),1);
         await clickText(selected,'[data-sa-restaurant-management] > nav > button');
       }
       assert.ok(await evaluate(`[...document.querySelectorAll('[data-sa-restaurant-management] > nav > button')].some(b=>b.textContent.trim()===${JSON.stringify(label)}&&b.getClientRects().length>0)`));
       await clickText(label,'[data-sa-restaurant-management] > nav > button');
     };
     await wait(root+'.innerText.includes("ბიზნესების სია და მართვა")');
     assert.equal(await evaluate(root+'.querySelectorAll("[data-restaurant-admin-section]").length'),0,'initial menu only');
     await openSection('ბიზნესების სია და მართვა');
     await wait(root+'.innerText.includes("Our Restaurant")');
     assert.ok(await evaluate(root+'.innerText.includes("დაბლოკილი:")'));
     await openSection('TOP 15 ტარიფები');
     await wait(root+'.innerText.includes("ფასები ქალაქების მიხედვით")');
     assert.equal(await evaluate(root+'.querySelectorAll("[data-restaurant-admin-section]").length'),1);
     assert.equal(await evaluate(root+'.innerText.includes("Our Restaurant")'),false);
     await openSection('TOP 15 უფასო აქციები');
     await wait(root+'.querySelector("[data-restaurant-admin-section=campaigns]")');
     // Use isolated fixture settings to prove each separate form preserves
     // the other form's configuration, not just that the fields are hidden.
     const readCity=()=>evaluate('(async()=>{const r=await fetch("/api/v1/admin/restaurants/top15",{headers:{"X-Master-Boy-Browser":"session-v1"}});if(!r.ok)throw Error("Admin fixture status "+r.status);const rows=await r.json();return rows.find(r=>r.cityId==="city1")})()');
     const original=await readCity();
     await evaluate('(()=>{const e='+root+'.querySelector("[data-restaurant-admin-section=campaigns] select");e.value="city1";e.dispatchEvent(new Event("change",{bubbles:true}));})()');
     await wait(root+'.querySelector("input[name=limit]")');
     assert.equal(await evaluate(root+'.querySelector("input[name=amount]")===null'),true);
     await evaluate('(()=>{const f='+root+'.querySelector("[data-restaurant-admin-section=campaigns] form");f.elements.limit.value="100000";f.elements.startsAt.value="2035-01-01T09:00";f.elements.endsAt.value="2035-02-01T09:00";f.requestSubmit();})()');
     await wait(root+'.innerText.includes("შენახულია")');
     const campaignSaved=await readCity();assert.equal(campaignSaved.amountMinor,original.amountMinor);assert.equal(campaignSaved.campaign.limit,100000);
     assert.equal(await evaluate(root+'.querySelector("[data-restaurant-admin-section=campaigns] form")===null'),true,'saved campaign editor collapses');
     await clickText('შეცვლა','[data-restaurant-admin-section=campaigns] button');
     await wait(root+'.querySelector("input[name=limit]")?.value==="100000"');
     await evaluate('window.confirm=(msg)=>{window.lastConfirm=msg;return false}');
     await clickText('არსებული აქციის ჩანაცვლება','[data-restaurant-admin-section=campaigns] button');
     assert.match(await evaluate('window.lastConfirm'),/გამოირთვება TOP 15-ის უფასო აქცია: ფოთი/);
     assert.deepEqual((await readCity()).campaign,campaignSaved.campaign);

     await openSection('TOP 15 ტარიფები');
     await wait(root+'.querySelector("input[name=amount]")');
     assert.equal(await evaluate(root+'.querySelector("input[name=limit]")===null'),true);
     await evaluate('(()=>{const f='+root+'.querySelector("[data-restaurant-admin-section=prices] form");f.elements.amount.value="31.25";f.requestSubmit();})()');
     await wait(root+'.innerText.includes("შენახულია")');
     const priceSaved=await readCity();assert.equal(priceSaved.amountMinor,3125);assert.deepEqual(priceSaved.campaign,campaignSaved.campaign);
     await openSection('ფასები და ტარიფები');
     const tariffs=root+'.querySelector("[data-restaurant-admin-section=tariffs]")';
     await wait(tariffs+'.querySelector("select option[value=city1]")');
     await evaluate(`(()=>{const p=${tariffs};for(const c of p.querySelectorAll('input[type=checkbox]'))c.click();})()`);
     await wait(tariffs+'.querySelectorAll("input[inputmode=decimal]").length===3');
     await evaluate(`(()=>{const p=${tariffs};const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
       [...p.querySelectorAll('input[inputmode=decimal]')].forEach((e,i)=>{set.call(e,['4.25','31.25','3.50'][i]);e.dispatchEvent(new Event('input',{bubbles:true}));});})()`);
     await clickText('არჩეული ფასების შენახვა','[data-restaurant-admin-section=tariffs] button');
     await wait(tariffs+'.textContent.includes("ყველა აქტიურ ქალაქში შეიცვლება")');
     assert.match(await evaluate(tariffs+'.innerText'),/ფოთი · რეგისტრაციის ფასი: 0\.00 GEL → 4\.25 GEL/);

     await clickText('დადასტურება: არჩეული ფასები ყველა აქტიურ ქალაქში შეიცვლება','[data-restaurant-admin-section=tariffs] button');
     await wait(tariffs+'.innerText.includes("ფასები შენახულია")');
     const combined=await evaluate(`fetch('/api/v1/admin/restaurants/tariffs',{headers:{'X-Master-Boy-Browser':'session-v1'}}).then(r=>r.json()).then(x=>x.cities.find(c=>c.cityId==='city1'))`);
     assert.deepEqual(combined,{cityId:'city1',registration:425,top15:3125,color:350,registrationOverride:false,colorOverride:false});
     assert.deepEqual((await readCity()).campaign,campaignSaved.campaign);
     await openSection('TOP 15 ტარიფები');
     await wait(root+'.querySelector("[data-restaurant-admin-section=prices] select")');
     await evaluate('(()=>{window.confirm=()=>true;const s='+root+'.querySelector("[data-restaurant-admin-section=prices] select");s.value="*";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
     await wait(root+'.querySelector("input[name=amount]")');
     await evaluate('window.confirm=msg=>{window.lastConfirm=msg;return true}');
     const zeroPrice=()=>evaluate('(()=>{const f='+root+'.querySelector("[data-restaurant-admin-section=prices] form");f.elements.amount.value="0";f.requestSubmit();})()');
     await zeroPrice();
     await wait('document.querySelector("dialog[open]")?.innerText.includes("ფოთი")');
     assert.match(await evaluate('window.lastConfirm'),/ცალკე დადასტურება/);
     assert.match(await evaluate('document.querySelector("dialog[open]").innerText'),/100000/);
     await clickText('გაუქმება','dialog[open] button');
     await wait('!document.querySelector("dialog[open]")');
     assert.deepEqual((await readCity()).campaign,campaignSaved.campaign);
     assert.equal((await readCity()).amountMinor,3125);
     await zeroPrice();
     await wait('document.querySelector("dialog[open]")');
     await clickText('გამორთე ჩამოთვლილი აქციები და შეინახე ფასები','dialog[open] button');
     await wait(root+'.innerText.includes("შენახულია")');
     assert.equal((await readCity()).amountMinor,0);
     assert.equal((await readCity()).campaign,null);
     await openSection('TOP 15 სტატისტიკა და შემოსავლები');
     await wait(root+'.querySelector("[data-restaurant-admin-section=stats]")');
     await openSection('ბარათის ფერის ტარიფი');
     await wait(root+'.querySelector("[data-restaurant-admin-section=color]")');
     await openSection('რესტორნებისა და საცხობების SMS ვერიფიკაცია');
     await wait(root+'.querySelector("[data-restaurant-admin-section=sms] [role=switch]")');
     assert.equal(await evaluate(root+'.querySelectorAll("[data-restaurant-admin-section]").length'),1);
     assert.equal(await evaluate(root+'.querySelector("[data-restaurant-admin-section=sms] input[type=password]")===null'),true,'shared API key has no duplicate input');
     assert.equal(await evaluate(root+'.querySelector("[role=switch]").getAttribute("aria-checked")'),'false');
     await evaluate(root+'.querySelector("[role=switch]").click()');
     await wait(root+'.querySelector("[role=switch]").getAttribute("aria-checked")==="true"');
     const state=await evaluate('(async()=>{let c=await fetch("/api/v1/auth/registration-sms").then(r=>r.json()),v=await fetch("/api/v1/auth/registration-sms?purpose=restaurant").then(r=>r.json());return [c.enabled,v.enabled]})()');
     assert.deepEqual(state,[false,true]);
     await evaluate(root+'.querySelector("[role=switch]").click()');
     await wait(root+'.querySelector("[role=switch]").getAttribute("aria-checked")==="false"');
     await openSection('რესტორნებისა და საცხობების SMS ვერიფიკაცია');
     await wait(root+'.querySelectorAll("[data-restaurant-admin-section]").length===0');
     await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
     await wait(root+'.clientWidth>0');
     const menuLayout=await evaluate('(()=>{const e='+root+';return [e.clientWidth,e.scrollWidth]})()');assert.ok(menuLayout[1]<=menuLayout[0]+1);
     await openSection('რესტორნებისა და საცხობების SMS ვერიფიკაცია');
     await wait(root+'.querySelector("[data-restaurant-admin-section=sms] [role=switch]")');
     const smsLayout=await evaluate('(()=>{const e='+root+';return [e.clientWidth,e.scrollWidth]})()');assert.ok(smsLayout[1]<=smsLayout[0]+1);
   }else{
     await wait(root+'.innerText.includes("Our Restaurant")');
     assert.ok(await evaluate(root+'.innerText.includes("დაბლოკილი:")'));
     assert.equal(await evaluate(root+'.innerText.includes("რესტორნებისა და საცხობების SMS ვერიფიკაცია")'),false);
     assert.equal(await evaluate(root+'.innerText.includes("TOP 15 ტარიფები")'),false);
   }
 }
 assert.deepEqual(errors,[]);
 if(output)await fs.writeFile(path.join(output,'browser-report.json'),JSON.stringify(report,null,2));
 console.log('PASS browser: Georgian/Russian/English at 320×568, 390×844 and 1440×900; no extra home height, catalog/menu navigation, Maps, owner signup, dish create/delete, three-step registration, admin moderation panels and financial separation, no horizontal overflow or JS exceptions');
 // The owned browser is closed and cleaned up in finally.
}finally{
 ws?.close();chrome.kill();await delay(700);
 const resolved=await fs.realpath(profile);
 const allowed=temporaryRoot;
 if(!resolved.startsWith(allowed+path.sep)||!path.basename(resolved).startsWith('master-boy-restaurant-')||(await fs.lstat(resolved)).isSymbolicLink())throw Error('Unexpected browser cleanup target');
 await fs.rm(resolved,{recursive:true,force:true,maxRetries:5,retryDelay:400});
}
