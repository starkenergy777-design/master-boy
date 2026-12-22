// Synthetic loopback-only UI regression: no production login, cookies or API access.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';
const entry = "import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport '/src/index.css';\nlocalStorage.setItem('mb_browser_session','1');\nlocalStorage.setItem('mb_lang','en');\nconst fetchReal=window.fetch.bind(window);\nconst hall={id:'fixture-hall',businessId:'fixture-business',revision:1,status:'DRAFT',kind:'hall',cityIds:['kutaisi'],businessName:'Example Business',title:'Example Hall',description:'Synthetic event listing',phone:'+995555010400',address:'Example Street 2',eventTypes:['Training'],services:['Projector'],capacity:20,photos:['https://example.org/photo.webp']};\nlet current={...hall};\nconst role=new URLSearchParams(location.search).get('role')==='regular'?'ADMIN':'SUPER_ADMIN';\nconst created=new Map();\nconst older={...hall,id:'older-hall',title:'Prior page fixture'};\nwindow.__staffPageRequests=[];\nwindow.__changes=[];\nwindow.__staffChange=()=>{current={...current,title:'Latest approved title',revision:current.revision+1};};\nwindow.fetch=(input,init)=>{\n  const path=String(input instanceof Request?input.url:input);\n  if(!path.includes('/api/v1/'))return fetchReal(input,init);\n  const endpoint=path.split('/api/v1')[1].split('?')[0];\n  const method=init?.method??'GET';\n  const reply=(body,status=200)=>Promise.resolve(Response.json(body,{status}));\n  if(endpoint==='/auth/me')return reply({id:'events-test-super',roles:[role],phone:'+995555010000',status:'ACTIVE'});\n  if(endpoint==='/events/availability')return reply({enabled:true});\n  if(endpoint==='/events/owner/availability')return reply({enabled:location.search.includes('ownerMode=1')});\n  if(endpoint==='/events/admin/access')return reply({kinds:['hall']});\n  if(endpoint.startsWith('/events/admin/overview/'))return reply({cities:[{cityId:'kutaisi',profiles:2,top15Active:1,top15Free:0,top15Paid:1,slotsRemaining:14,financial:{grossMinor:1200,refundedMinor:0,netMinor:1200,pending:0,review:0}}]});\n  if(endpoint.startsWith('/events/admin/campaigns/')&&method==='PUT'){const body=JSON.parse(init.body);window.__campaignWrite=body;return reply({campaign:{...body,id:'campaign-test',kind:'hall',cityId:'kutaisi',used:0,revision:1}});}\n  if(endpoint.startsWith('/events/admin/campaigns/'))return reply({campaigns:[]});\n  if(endpoint==='/events/admin/settings/hall/bulk'&&method==='PUT'){const body=JSON.parse(init.body);window.__bulkTariffWrite=body;if(window.__enableConflicts&&!body.confirmPause)return reply({code:'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION',campaigns:[{id:'40000000-0000-0000-0000-000000000001',revision:5,cityId:'kutaisi',startsAt:'2027-01-06T08:00:00Z',endsAt:'2027-01-07T08:00:00Z'}],overrides:[{cityId:'batumi',product:'registration',amountMinor:450}]},409);return reply({settings:{kind:'hall',registrationFeeTetri:body.registrationFeeTetri,top15FeeTetri:body.top15FeeTetri,defaultColorFeeTetri:body.colorFeeTetri,smsEnabled:false,revision:2},cityFees:[],staffUserIds:[]});}\n  if(endpoint==='/events/admin/settings/hall'||endpoint==='/events/admin/settings/organizer')return reply({settings:{kind:endpoint.split('/').pop(),registrationFeeTetri:0,top15FeeTetri:1200,defaultColorFeeTetri:300,smsEnabled:false,revision:1},cityFees:[],staffUserIds:[]});\n  if(endpoint==='/restaurants/availability')return reply({enabled:location.search.includes('ownerMode=1')});\n  if(endpoint==='/cities')return reply([{id:'kutaisi',name:'Kutaisi',isActive:true},{id:'batumi',name:'Batumi',isActive:true}]);\n  if(endpoint==='/events/admin/listings'&&method==='GET'){\n    const query=new URL(path,location.href).searchParams;\n    window.__staffPageRequests.push(query.toString());\n    if(query.get('after')==='older-card-fix')return reply({listings:[older],hasMore:false,nextCursor:null});\n    if(window.__enableStaffPaging)return reply({listings:[current,...created.values()],hasMore:true,nextCursor:'older-card-fix'});\n    return reply({listings:[current,...created.values()],hasMore:false,nextCursor:null});\n  }\n  if(endpoint==='/events/admin/listings/'+current.id&&method==='GET')return reply({listing:current});\n  if(endpoint.startsWith('/events/admin/listings')&&['PATCH','POST'].includes(method)){\n    const body=JSON.parse(init.body);\n    window.__changes.push({method,...body});\n    if(method==='POST'&&!body.id){\n      if(!body.idempotencyKey)return reply({code:'EVENT_INVALID_INPUT'},400);\n      if(created.has(body.idempotencyKey))return reply({listing:created.get(body.idempotencyKey)});\n      created.set(body.idempotencyKey,{...body,id:'new-fixture-hall-'+created.size,businessId:current.businessId,revision:1,status:'DRAFT'});\n      return reply({code:'SIMULATED_RESPONSE_LOSS'},503);\n    }\n    if(body.revision!==current.revision)return reply({code:'EVENT_REVISION_CONFLICT'},409);\n    current={...current,...body,revision:current.revision+1};\n    if(method==='POST')current.status='DRAFT';\n    return reply({listing:current});\n  }\n  return endpoint==='/professions'?reply([]):new Promise(()=>{});\n};\nconst {default:App}=await import('/src/App.tsx');\ncreateRoot(document.getElementById('root')).render(<App/>);\n";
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
 const click=async expression=>{await wait(expression);await evaluate(expression+'.click()');};
 const fill=(selector,value)=>evaluate(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});const proto=input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
 const text=label=>el(panel)+'?.innerText.includes('+JSON.stringify(label)+')';
 await click(el('#superadmin-events-toggle'));
 await wait(text('Example Hall'));
 await click(button('Publish'));
 await wait(el('[data-testid="event-publish-review"]'));
 assert.equal(await evaluate(button('Confirm publication')+'.disabled'),true);
 assert.equal(await evaluate('window.__changes.length'),0);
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
  await cdp('Page.navigate',{url:origin+'/__event-admin-ui?ownerMode=1'});
  await click(el('#superadmin-events-toggle'));
  await wait(el('#superadmin-events-panel'));
  assert.equal(await evaluate(button('Restaurants','body')+'?.getClientRects().length ?? 0'),0);
  await click(button('Venues','body'));
  const choosePage=async name=>{
   if(width>=1024){
    const selected=await evaluate("document.querySelector('[data-sa-event-pages] > button[aria-expanded=true]')?.textContent.trim()");
    if(selected&&selected!==name){
     assert.equal(await evaluate(button(name,'body')+'.getClientRects().length'),0,'Only the selected desktop page button is visible');
     await click(button(selected,'body'));
    }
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
  if(width>=1024){
   assert.equal(await evaluate(button('Event organizers','body')+'.getClientRects().length'),0);
   await click(button('Venues','body'));
  }
  await click(button('Event organizers','body'));
  await wait(el('[data-testid="event-oversight"]')+'===null');
  await choosePage('SMS verification');
  await wait(el('[data-testid="event-service-settings-organizer"] input[type=checkbox]'));
 }
 await cdp('Page.navigate',{url:origin+'/__event-admin-ui?role=regular&ownerMode=1'});
 await click(button('Event directory management','body'));
 await wait(button('Venues','body'));
 assert.equal(await evaluate(button('Event organizers','body')+'===undefined'),true);
 await click(button('Venues','body'));
 await click(button('Manage listings','body'));
 await wait(text('Example Hall'));
 await click(button('TOP 15 statistics','body'));
 await wait(el('[data-testid="event-oversight"]')+'?.innerText.includes("Slots remaining")');
 assert.equal(await evaluate(el('[data-testid="event-oversight"]')+'.innerText.includes("Gross")'),false);
 for(const name of ['Registration fee','TOP 15 tariff','Free promotions','Card highlight tariff','SMS verification','Administrator access'])
  assert.equal(await evaluate(button(name,'body')+'===undefined'),true);

 console.log('PASS: isolated Events category panels at mobile and desktop; delegated Admin sees only authorized categories, cards and nonfinancial statistics.');
 await cdp('Page.navigate',{url:origin+'/__event-admin-ui?role=regular'});
 const toggle=button('Event directory management','body');
 await click(toggle);
 await wait(text('Example Hall'));
 await click(button('Edit'));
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


}finally{
 ws?.close();
 if(chrome.exitCode===null){chrome.kill('SIGKILL');await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),delay(1000)]);}
 await preview.close();
 await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
