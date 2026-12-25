// Synthetic loopback-only UI regression: no production login, cookies or API access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry = "import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport '/src/index.css';\nlocalStorage.setItem('mb_browser_session','1');\nlocalStorage.setItem('mb_lang',new URLSearchParams(location.search).get('lang')||'en');\nconst fetchReal=window.fetch.bind(window);\nconst hall={id:'fixture-hall',businessId:'fixture-business',revision:1,status:'DRAFT',kind:'hall',cityIds:['kutaisi'],businessName:'Example Business',title:'Example Hall',description:'Synthetic event listing',phone:'+995555010400',address:'Example Street 2',eventTypes:['Training'],services:['Projector'],capacity:20,rentalDetails:{region:'imereti',settlement:'Kutaisi',latitude:42.26,longitude:42.72,nightlyMinor:12500,oneTimeFeeMinor:1000,depositMinor:5000,openFrom:'2030-01-01',openUntil:'2030-12-31',blockedDates:['2030-05-05']},photos:['https://example.org/photo.webp']};\nlet current={...hall,publiclyVisible:false};\nconst cottage={...hall,id:'fixture-cottage',kind:'organizer',title:'Fixture Cottage',status:'APPROVED',publiclyVisible:false,rentalDetails:{...hall.rentalDetails,openFrom:'2020-01-01',openUntil:'2020-02-01',blockedDates:[]}};\nconst accessState={hall:[],organizer:[]};\nconst settingsState={hall:{kind:'hall',registrationFeeTetri:0,top15FeeTetri:1200,defaultColorFeeTetri:300,smsEnabled:false,revision:1},organizer:{kind:'organizer',registrationFeeTetri:0,top15FeeTetri:1200,defaultColorFeeTetri:300,smsEnabled:false,revision:1}};\nwindow.__settingWrites=[];\nconst role=new URLSearchParams(location.search).get('role')==='regular'?'ADMIN':'SUPER_ADMIN';\nconst created=new Map();\nconst older={...hall,id:'older-hall',title:'Prior page fixture'};\nwindow.__staffPageRequests=[];\nwindow.__changes=[];\nwindow.__staffChange=()=>{current={...current,title:'Latest approved title',revision:current.revision+1};};\nwindow.fetch=(input,init)=>{\n  const path=String(input instanceof Request?input.url:input);\n  if(!path.includes('/api/v1/'))return fetchReal(input,init);\n  const endpoint=path.split('/api/v1')[1].split('?')[0];\n  const method=init?.method??'GET';\n  const reply=(body,status=200)=>Promise.resolve(Response.json(body,{status}));\n  if(endpoint==='/auth/me')return reply({id:'events-test-super',roles:[role],phone:'+995555010000',status:'ACTIVE'});\n  if(endpoint==='/admin/admins')return reply([{id:'fixture-delegate',phone:'+995555010899',roles:['ADMIN'],status:'ACTIVE',createdAt:'2026-01-01T00:00:00Z'}]);\n  if(endpoint==='/admin/providers/ai/status'&&location.search.includes('aiFails=1'))return reply({code:'INDEPENDENT_AI_ERROR'},503);\n  if(endpoint==='/events/availability')return reply({enabled:true});\n  if(endpoint==='/events/owner/availability')return reply({enabled:location.search.includes('ownerMode=1')});\n  if(endpoint==='/events/admin/access')return reply({kinds:['hall']});\n  if(endpoint.startsWith('/events/admin/overview/'))return reply({cities:[{cityId:'kutaisi',profiles:2,top15Active:1,top15Free:0,top15Paid:1,slotsRemaining:13,nonVisibleReserved:1,financial:{grossMinor:1200,refundedMinor:0,netMinor:1200,pending:0,review:0}}]});\n  if(endpoint.startsWith('/events/admin/campaigns/')&&method==='PUT'){const body=JSON.parse(init.body);window.__campaignWrite=body;return reply({campaign:{...body,id:'campaign-test',kind:'hall',cityId:'kutaisi',used:0,revision:1}});}\n  if(endpoint.startsWith('/events/admin/campaigns/'))return reply({campaigns:[]});\n  if(endpoint==='/events/admin/settings/hall/bulk'&&method==='PUT'){const body=JSON.parse(init.body);window.__bulkTariffWrite=body;if(window.__enableConflicts&&!body.confirmPause)return reply({code:'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION',campaigns:[{id:'40000000-0000-0000-0000-000000000001',revision:5,cityId:'kutaisi',startsAt:'2027-01-06T08:00:00Z',endsAt:'2027-01-07T08:00:00Z'}],overrides:[{cityId:'batumi',product:'registration',amountMinor:450}]},409);return reply({settings:{kind:'hall',registrationFeeTetri:body.registrationFeeTetri,top15FeeTetri:body.top15FeeTetri,defaultColorFeeTetri:body.colorFeeTetri,smsEnabled:false,revision:2},cityFees:[],staffUserIds:[]});}\n  if(endpoint.startsWith('/events/admin/settings/')){const [kind,scope,id]=endpoint.split('/').slice(4);const current=settingsState[kind];if(!current)return reply({code:'INVALID_KIND'},400);if(method==='PUT'){const body=JSON.parse(init.body);window.__settingWrites.push({kind,scope,id,body});if(scope==='staff'){accessState[kind]=body.enabled?[id]:[];}else if(scope==='cities'){window.__cityWrite=body;}else{Object.assign(current,body);}current.revision+=1;}return reply({settings:current,cityFees:[],staffUserIds:accessState[kind]});}\n  if(endpoint==='/restaurants/availability')return reply({enabled:location.search.includes('ownerMode=1')});\n  if(endpoint==='/cities')return reply([{id:'kutaisi',name:'Kutaisi',isActive:true},{id:'batumi',name:'Batumi',isActive:true}]);\n  if(endpoint==='/events/admin/listings'&&method==='GET'){\n    const query=new URL(path,location.href).searchParams;\n    window.__staffPageRequests.push(query.toString());\n    if(query.get('kind')==='organizer')return reply({listings:[cottage],hasMore:false,nextCursor:null});\n    if(query.get('after')==='older-card-fix')return reply({listings:[older],hasMore:false,nextCursor:null});\n    if(window.__enableStaffPaging)return reply({listings:[current,...created.values()],hasMore:true,nextCursor:'older-card-fix'});\n    return reply({listings:[current,...created.values()],hasMore:false,nextCursor:null});\n  }\n  if(endpoint==='/events/admin/listings/'+current.id&&method==='GET')return reply({listing:current});\n  if(endpoint==='/events/admin/listings/'+cottage.id&&method==='GET')return reply({listing:cottage});\n  if(endpoint.startsWith('/events/admin/listings')&&['PATCH','POST'].includes(method)){\n    const body=JSON.parse(init.body);\n    window.__changes.push({method,...body});\n    if(method==='POST'&&!body.id){\n      if(!body.idempotencyKey)return reply({code:'EVENT_INVALID_INPUT'},400);\n      if(created.has(body.idempotencyKey))return reply({listing:created.get(body.idempotencyKey)});\n      created.set(body.idempotencyKey,{...body,id:'new-fixture-hall-'+created.size,businessId:current.businessId,revision:1,status:'DRAFT'});\n      return reply({code:'SIMULATED_RESPONSE_LOSS'},503);\n    }\n    if(body.revision!==current.revision)return reply({code:'EVENT_REVISION_CONFLICT'},409);\n    current={...current,...body,revision:current.revision+1};\n    if(method==='POST')current.status='DRAFT';\n    current.publiclyVisible=current.status==='APPROVED';\n    return reply({listing:current});\n  }\n  return endpoint==='/professions'?reply([]):new Promise(()=>{});\n};\nconst {default:App}=await import('/src/App.tsx');\ncreateRoot(document.getElementById('root')).render(<App/>);\n";
const entryId = path.resolve('.event-admin-ui-regression.tsx');
const preview = await createServer({
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'isolated-event-admin-ui',
    resolveId(id){if(id==='/__event-admin-ui.tsx'||id===entryId)return entryId;},
    load(id){if(id===entryId)return entry;},
    configureServer(server){server.middlewares.use('/__event-admin-ui',async(req,res,next)=>{if(!['/',''].includes((req.url||'').split('?')[0]))return next();
      res.setHeader('Content-Type','text/html');
      res.end(await server.transformIndexHtml('/__event-admin-ui','<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/desktop-business.css"></head><body><script type="application/json" id="mb-public-page">{"screen":"superadmin"}</script><div id="root"></div><script type="module" src="/__event-admin-ui.tsx"></script></body></html>'.replace('{"screen":"superadmin"}',JSON.stringify({screen:req.url?.includes('role=regular')?'admin':'superadmin'}))));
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

 await cdp('Network.enable');await cdp('Network.setBlockedURLs',{urls:['https://*/*']});
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:850,deviceScaleFactor:1,mobile:true});
 await cdp('Page.navigate',{url:origin+'/__event-admin-ui'});
 const panel='[data-testid="events-admin"]';
 const el=selector=>'document.querySelector('+JSON.stringify(selector)+')';
 const button=(label,scope=panel)=>'(Array.from('+el(scope)+'?.querySelectorAll("button")??[]).find(b=>b.textContent.trim()==='+JSON.stringify(label)+'))';
 const click=async expression=>{await wait('('+expression+') && !('+expression+').disabled');await evaluate(expression+'.click()');};
 const fill=(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});const proto=input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 const text=label=>el(panel)+'?.innerText.includes('+JSON.stringify(label)+')';
 await click(el('#superadmin-events-toggle'));
 await wait(text('Example Hall'));
 await click(button('Publish'));
 await wait(el('[data-testid="event-publish-review"]'));
 assert.equal(await evaluate(button('Confirm publication')+'.disabled'),true);
 assert.equal(await evaluate('window.__changes.length'),0);
 const review='[data-testid="event-publish-review"]';
 const reviewText=await evaluate(el(review)+'.innerText');
 for(const value of ['Synthetic event listing','Training','Projector','Required one-time fee','10.00','Refundable deposit','50.00','2030-05-05','Approval alone does not guarantee public visibility'])assert.ok(reviewText.includes(value),'review must disclose '+value);
 await click(el('[data-testid="event-publish-review"] input[type=checkbox]'));
 await click(button('Confirm publication'));
 await wait(text('Published'));
 assert.deepEqual(await evaluate('window.__changes[0]'),{method:'PATCH',status:'APPROVED',revision:1,publicationConfirmed:true});
 await click(button('Edit'));
 await wait(el(panel+' form'));
 assert.equal(await evaluate(button('New listing')+'.disabled'),true);
 const title='[data-testid="events-admin"] form input[maxlength="120"]';
 await evaluate(`(()=>{const input=document.querySelectorAll(${JSON.stringify(title)})[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'My unsaved event name');input.dispatchEvent(new Event('input',{bubbles:true}));window.__staffChange();})()`);
 await click(button('Save draft'));
 await wait(text('Another administrator updated this listing'));
 assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(title)+')[1].value'),'My unsaved event name');
 assert.equal(await evaluate(button('Save draft')+'.disabled'),true);
 await click(button('Load the latest version and discard this draft'));
 await wait('document.querySelectorAll('+JSON.stringify(title)+')[1]?.value==="Latest approved title"');
 await click(button('Save draft'));
 await wait(text('Draft'));
 assert.equal(await evaluate('window.__changes.at(-1).revision'),3);
 await click(button('Block'));
 await wait(text('Blocked'));
 await click(button('Unblock and return to draft'));
 await wait(text('Draft'));
 assert.equal(await evaluate(el(panel)+'.scrollWidth<='+el(panel)+'.clientWidth+1'),true);
 console.log('PASS: actual Super Admin event panel; review and consent, concurrent edit recovery, preserved draft, block/unblock, mobile layout.');
 for(const width of [390,1366]){
  await cdp('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<500});
  await cdp('Page.navigate',{url:origin+'/__event-admin-ui?ownerMode=1&aiFails=1'});
  await click(el('#superadmin-events-toggle'));
  await wait(el('#superadmin-events-panel'));
  assert.equal(await evaluate(button('Restaurants','body')+'?.getClientRects().length ?? 0'),0);
  await click(button('Apartments','body'));
  const choosePage=async name=>{
   {
    const selected=await evaluate("document.querySelector('[data-sa-event-pages] > button[aria-expanded=true]')?.textContent.trim()");
    if(selected&&selected!==name){
     assert.equal(await evaluate(button(name,'body')+'.getClientRects().length'),0,'Only the selected Super Admin page button is visible');
     await click(button(selected,'body'));
    }
    await wait(button(name,'body')+'?.getClientRects().length>0');
    assert.equal(await evaluate(button(name,'body')+'.getClientRects().length>0'),true);
   }
   await click(button(name,'body'));
  };
  for(const name of ['Manage listings','TOP 15 statistics and revenue','Registration fee','TOP 15 tariff','Free promotions','Card highlight tariff','SMS verification','Administrator access']) await wait(button(name,'body'));
  await choosePage('Registration fee');
  await wait(el('[data-testid="event-service-settings-hall"] input[inputmode=decimal]'));
  assert.equal(await evaluate(el(panel)+'===null'),true);
  assert.equal(await evaluate(el('[data-testid="event-service-settings-hall"]')+'.querySelectorAll("input").length'),1);
  if(width<500){
   assert.equal(await evaluate('matchMedia("(max-width: 979px) and (hover: none) and (pointer: coarse)").matches'),true);
   await evaluate('history.back()');
   await wait(el('[data-testid="event-service-settings-hall"]')+'===null');
   await wait(button('TOP 15 tariff','body'));
  }
  await choosePage('TOP 15 tariff');
  await wait(el('[data-testid="event-service-settings-hall"] select'));
  assert.equal(await evaluate(el('[data-testid="event-service-settings-hall"] select')+'.options[0].textContent'),'Default tariff (keep exceptions)');
  await choosePage('All prices and tariffs');
  const tariffPanel='[data-testid="event-service-settings-hall"]';
  await wait(el(tariffPanel+' select'));
  assert.equal(await evaluate(el(tariffPanel)+'.querySelectorAll("input[inputmode=decimal]").length'),3);
  await evaluate(el(tariffPanel+' select')+".value='*';"+el(tariffPanel+' select')+".dispatchEvent(new Event('change',{bubbles:true}))");
  await wait(el(tariffPanel+' input[type=checkbox]'));
  assert.equal(await evaluate(button('Save',tariffPanel)+'.disabled'),true);
  await click(el(tariffPanel+' input[type=checkbox]'));
  await evaluate('window.__enableConflicts=true');
  await click(button('Save',tariffPanel));
  await wait(el(tariffPanel)+'?.innerText.includes("Saving will pause these free TOP 15 promotions:")');
  assert.match(await evaluate(el(tariffPanel)+'?.innerText'),/Kutaisi/);
  assert.match(await evaluate(el(tariffPanel)+'?.innerText'),/Batumi.*4\.50/);
  assert.equal(await evaluate(button('Save',tariffPanel)+'.disabled'),true);
  assert.deepEqual(await evaluate('window.__bulkTariffWrite'),{registrationFeeTetri:0,top15FeeTetri:1200,colorFeeTetri:300,revision:1});
  await click(button('Confirm the listed changes and save',tariffPanel));
  await wait(el(tariffPanel)+'?.innerText.includes("Settings saved.")');
  assert.deepEqual((await evaluate('window.__bulkTariffWrite')).confirmPause,[{id:'40000000-0000-0000-0000-000000000001',revision:5}]);
  assert.deepEqual((await evaluate('window.__bulkTariffWrite')).confirmOverrides,[{cityId:'batumi',product:'registration',amountMinor:450}]);
  await choosePage('Free promotions');
  const campaign='[data-testid="event-campaigns"]';
  await wait(el(campaign+' select'));
  if(width===1366){
    await evaluate(el(campaign+' select')+".value='kutaisi';"+el(campaign+' select')+".dispatchEvent(new Event('change',{bubbles:true}))");
    await wait(el(campaign+' input[type=datetime-local]'));
    await fill(campaign+' input[type=datetime-local]:first-of-type','2027-01-06T12:00');
    await evaluate(`(()=>{const input=document.querySelectorAll(${JSON.stringify(campaign+' input[type=datetime-local]')})[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2027-01-07T12:00');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
    await click(el(campaign+' input[type=checkbox]'));
    await click(button('Save',campaign));
    await wait(el(campaign)+'?.innerText.includes("Promotion saved.")');
    assert.deepEqual(await evaluate('window.__campaignWrite'),{revision:0,enabled:true,limit:15,startsAt:'2027-01-06T08:00:00.000Z',endsAt:'2027-01-07T08:00:00.000Z',replace:false});
  }
  await choosePage('TOP 15 statistics and revenue');
  await wait(el('[data-testid="event-oversight"]')+'?.innerText.includes("Gross")');
  {
   assert.equal(await evaluate(button('Holiday homes and cottages','body')+'.getClientRects().length'),0);
   await click(button('Apartments','body'));
   await wait(button('Holiday homes and cottages','body')+'?.getClientRects().length>0');
  }
  await click(button('Holiday homes and cottages','body'));
  await wait(el('[data-testid="event-oversight"]')+'===null');
  await choosePage('SMS verification');
  await wait(el('[data-testid="event-service-settings-organizer"] input[type=checkbox]'));
  const organizerPanel='[data-testid="event-service-settings-organizer"]';
  await click(el(organizerPanel+' input[type=checkbox]'));
  await click(button('Save',organizerPanel));
  await wait(el(organizerPanel)+'?.innerText.includes("Settings saved.")');
  assert.equal(await evaluate('window.__settingWrites.at(-1).kind'),'organizer');
  assert.equal(await evaluate('window.__settingWrites.at(-1).body.smsEnabled'),true);
  await choosePage('Card highlight tariff');
  await wait(el(organizerPanel+' input[inputmode=decimal]'));
  await fill(organizerPanel+' input[inputmode=decimal]','5.50');
  await click(button('Save',organizerPanel));
  await wait(el(organizerPanel)+'?.innerText.includes("Settings saved.")');
  assert.equal(await evaluate('window.__settingWrites.at(-1).body.defaultColorFeeTetri'),550);
  await choosePage('Administrator access');
  await wait(el(organizerPanel+' select option[value="fixture-delegate"]'));
  await evaluate(el(organizerPanel+' select')+".value='fixture-delegate';"+el(organizerPanel+' select')+".dispatchEvent(new Event('change',{bubbles:true}))");
  await wait(el(organizerPanel+' input[type=checkbox]'));
  await click(el(organizerPanel+' input[type=checkbox]'));
  await click(button('Save',organizerPanel));
  await wait(el(organizerPanel)+'?.innerText.includes("Settings saved.")');
  assert.equal(await evaluate('window.__settingWrites.at(-1).body.enabled'),true);
  assert.equal(await evaluate('window.__settingWrites.at(-1).id'),'fixture-delegate');
  assert.equal(await evaluate(el(organizerPanel)+'.innerText.includes("Allow management of holiday rentals in this category")'),true);
  await click(button('Edit',organizerPanel));
  await click(el(organizerPanel+' input[type=checkbox]'));
  await click(button('Save',organizerPanel));
  await wait(el(organizerPanel)+'?.innerText.includes("Settings saved.")');
  assert.equal(await evaluate('window.__settingWrites.at(-1).body.enabled'),false);
  await choosePage('Manage listings');
  await wait(text('Fixture Cottage'));
  await wait(text('Approved, but not visible in public search'));
  await wait(text('No available nights'));
  assert.equal(await evaluate(text('Example Hall')),false,'category isolation');
  await click(button('Edit'));
  await wait(el(panel+' form'));
  await wait(text('Changing only the price and calendar preserves approval.'));
  const cityRadios=panel+' form input[name="rental-admin-anchor-city"]';
  await evaluate("document.querySelectorAll("+JSON.stringify(cityRadios)+")[1].click()");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll("+JSON.stringify(cityRadios)+")).map(x=>x.checked)"),[false,true]);
  await click(button('Cancel'));
 }
 await cdp('Page.navigate',{url:origin+'/__event-admin-ui?role=regular&ownerMode=1'});
 await click(button('Holiday rental management','body'));
 await wait(button('Apartments','body'));
 assert.equal(await evaluate(button('Holiday homes and cottages','body')+'===undefined'),true);
 await click(button('Apartments','body'));
 await click(button('Manage listings','body'));
 await wait(text('Example Hall'));
 await click(button('TOP 15 statistics','body'));
 await wait(el('[data-testid="event-oversight"]')+'?.innerText.includes("Slots remaining")');
 assert.equal(await evaluate(el('[data-testid="event-oversight"]')+'.innerText.includes("Gross")'),false);
 for(const name of ['Registration fee','TOP 15 tariff','Free promotions','Card highlight tariff','SMS verification','Administrator access'])
  assert.equal(await evaluate(button(name,'body')+'===undefined'),true);

 console.log('PASS: isolated Events category panels at mobile and desktop; delegated Admin sees only authorized categories, cards and nonfinancial statistics.');
 await cdp('Page.navigate',{url:origin+'/__event-admin-ui?role=regular'});
 const toggle=button('Holiday rental management','body');
 await click(toggle);
 await wait(text('Example Hall'));
 await click(button('Edit'));
 await wait(el(panel+' form'));
 // Select by displayed form label; other business fields can share the same maximum length.
 const labeled=async(label)=>{await evaluate(`(()=>{const field=[...document.querySelectorAll(${JSON.stringify(panel+' form label')})].find(x=>x.firstChild?.textContent===${JSON.stringify(label)});field.querySelector('input,textarea').dataset.auditField='yes';})()`);return panel+' [data-audit-field="yes"]';};
 const editTitle=await labeled('Listing title');
 await fill(editTitle,'Unsaved Hall');
 await click(button('Back','.mb-topbar'));
 await wait(el('#events-admin-tab')+'?.hidden');
 await click(toggle);
 await wait('!'+el('#events-admin-tab')+'?.hidden');
 assert.equal(await evaluate(el(editTitle)+'.value'),'Unsaved Hall');
 await click(button('Cancel'));
 await click(button('New listing for this business'));
 const enter=async(label,value)=>{
   const field=await labeled(label);await fill(field,value);
   await evaluate(el(field)+'.removeAttribute("data-audit-field")');
 };
 await enter('Listing title','Retried new hall');
 await enter('Address','Example Street 3');
 await enter('Capacity (guests)','17');
 await enter('Description','A valid new hall retry test');
 const fillRental=async()=>{
  await evaluate(`(()=>{const e=document.querySelector('[name="rental-region"]');e.value='imereti';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  for(const [name,v] of Object.entries({settlement:'Kutaisi',mapsUrl:'https://www.google.com/maps?q=42.26,42.72',nightly:'125',openFrom:'2030-01-01',openUntil:'2030-12-31'}))await fill('[name="rental-'+name+'"]',v);
 };
 await fillRental();
 await click(button('Save draft'));
 await wait(text('Could not save.'));
 await click(button('Save draft'));
 await wait(text('Retried new hall'));
 const createdRequests=await evaluate('window.__changes.filter(x=>x.method==="POST"&&!x.id)');
 assert.equal(createdRequests.length,2);
 assert.match(createdRequests[0].idempotencyKey,/^[a-f0-9-]{36}$/);
 assert.equal(createdRequests[0].idempotencyKey,createdRequests[1].idempotencyKey);
 assert.equal(await evaluate('['+el(panel)+'.querySelectorAll("article")].flatMap(x=>Array.from(x)).filter(x=>x.textContent.includes("Retried new hall")).length'),1);
 console.log('PASS: ordinary Administrator retains unsaved draft edits across focus close/reopen and recover a retried creation using the same request ID.');
 // Fetch the first page again after a simulated moderator refresh to obtain its next cursor.
 await evaluate('window.__enableStaffPaging=true');
 await click(button('New listing for this business'));
 await enter('Listing title','Second audited create');
 await enter('Address','Example Street 4');
 await enter('Capacity (guests)','14');
 await enter('Description','Another ordinary draft');
 await fillRental();
 await click(button('Save draft'));
 await wait(text('Could not save.'));
 await click(button('Save draft'));
 await wait(button('Next page'));
 await click(button('Next page'));
 await wait(text('Prior page fixture'));
 assert.equal(await evaluate('window.__staffPageRequests.at(-1)'),'after=older-card-fix');
 await click(button('Previous page'));
 await wait(text('Second audited create'));
 assert.equal(await evaluate('window.__staffPageRequests.at(-1)'),'');
 console.log('PASS: staff paging sends the stable continuation and Previous restores the first page.');

 // Real localized cabinet path: both service names and all translated actions, not legacy event copy.
 for(const [lang,head,apartment,cottage,names,forbidden] of [
   ['ka','დასასვენებელი საცხოვრებლების მართვა','ბინები','დასასვენებელი სახლები და კოტეჯები',['ბარათების მართვა','TOP 15: სტატისტიკა და შემოსავლები','ყველა ფასი და ტარიფი','რეგისტრაციის ფასი','TOP 15-ის ტარიფი','უფასო აქციები','ბარათის ფერის ტარიფი','SMS ვერიფიკაცია','ადმინისტრატორების დაშვება'],/ღონისძიებ/],
   ['ru','Управление жильём для отдыха','Квартиры','Дома и коттеджи для отдыха',['Управление карточками','TOP 15: статистика и доходы','Все цены и тарифы','Стоимость регистрации','Тариф TOP 15','Бесплатные акции','Тариф цветового выделения','SMS-верификация','Права администраторов'],/мероприяти/i]
 ]){
   await cdp('Page.navigate',{url:origin+'/__event-admin-ui?ownerMode=1&lang='+lang});
   await click(el('#superadmin-events-toggle'));
   await wait(button(apartment,'body'));
   await wait(button(cottage,'body'));
   await click(button(apartment,'body'));
   for(const name of names)await wait(button(name,'body'));
   const menu=await evaluate(el('#superadmin-events-panel')+'.innerText');
   assert.equal(forbidden.test(menu),false,head);
 }
 console.log('PASS: Georgian and Russian rental-management menus expose all nine localized controls, no event labels.');


}finally{
 ws?.close();
 if(chrome.exitCode===null){chrome.kill('SIGKILL');await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),delay(1000)]);}
 await preview.close();
 await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
