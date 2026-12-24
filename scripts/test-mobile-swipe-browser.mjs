// Drive the actual App with Chromium touch events and local, synthetic API replies.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createServer} from 'vite';

const fixture = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/index.css';
const query = new URLSearchParams(location.search);
const role = query.get('role'), lang = query.get('lang') || 'en', rolesAudit=query.has('rolesAudit');
window.__roleAuditUnauthorized=[];
localStorage.clear();
if(role)localStorage.setItem('mb_browser_session','1');
localStorage.setItem('mb_lang',lang);
const reply = data => Promise.resolve(Response.json(data));
const user = {id:'fixture-'+role,phone:'+995555000000',roles:[role],status:'ACTIVE'};
const city = {id:'fixture-city',name:'Tbilisi',isActive:true};
const venue = {id:'fixture-venue',cityId:city.id,name:'Fixture venue',address:'Fixture address',description:'Fixture description',phone:'+995555000000',status:'ACTIVE',latitude:41.7,longitude:44.8};
let auth = !!role;
const network = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.includes('/api/v1/')) return network(input, init);
  const p = url.split('/api/v1')[1].split('?')[0];
  if (p==='/auth/me') return auth ? reply(user) : Promise.resolve(Response.json({}, {status:401}));
  if (p==='/auth/logout') {auth=false;return reply({ok:true});}
  if(rolesAudit){
    const scope=p==='/accounting/own-account'?['ADMIN','ACCOUNTANT','SUPER_ADMIN']:p.startsWith('/accounting/')?['ACCOUNTANT','SUPER_ADMIN']:p.startsWith('/partner/')?['AD_PARTNER']:p.startsWith('/events/me')?['EVENT_OWNER']:p.startsWith('/restaurants/me')?['RESTAURANT_OWNER']:p.startsWith('/craftsmen/me')?['CRAFTSMAN']:p.startsWith('/admin/')?['ADMIN','SUPER_ADMIN']:null;
    if(scope&&!scope.includes(role)){window.__roleAuditUnauthorized.push(p);return Promise.resolve(Response.json({code:'FORBIDDEN'},{status:403}));}
    if(p==='/events/availability'||p==='/events/owner/availability') return reply({enabled:true});
    if(p==='/events/listings')return reply({listings:[],hasMore:false,nextCursor:null});
    if(p==='/events/me')return reply({listings:[],business:{businessName:'Fixture host',phone:'+995555010500'},total:0,kinds:[],blockedKinds:[],hasMore:false,nextCursor:null});
    if(p==='/partner/ad')return reply({ad:null,paymentAvailable:false});
    if(p==='/partner/external-banner')return reply({text:'',photo:'',revision:null,sourceRevision:null,canEdit:false});
    if(p==='/accounting/report')return reply({periodState:'OPEN',recognizedRevenueMinor:0,recognizedExpenseMinor:0,provisionalProfitMinor:0,suggestedAccountantShareMinor:0,accountantShareMinor:null,observedReceipts:[],balances:[],payroll:[]});
    if(p==='/accounting/reconciliation')return reply(null);
    if(p==='/accounting/own-account')return reply({last4:null,owner:null,bank:null,version:null,verified:false,vaultReady:true});
    if(p.startsWith('/accounting/'))return reply([]);
    if(p==='/professions')return reply([{id:'fixture-profession',name:'Plumber',isActive:true}]);
    if(p==='/search')return reply({top15:[],items:{content:[],totalPages:1,totalElements:0},currentEpoch:'fixture'});
  }
  if (p==='/cities') return reply([city]);
  if (p==='/public/tools/cities') return reply([]);
  if (p.startsWith('/public/tools/')) return Promise.resolve(Response.json({}, {status:503}));
  if (p==='/professions'||p==='/restaurants/me/dishes') return reply([]);
  if (p==='/restaurants/me') return reply(venue);
  if (p==='/restaurants/availability') return reply({enabled:true});
  if (p==='/restaurants') return reply({restaurants:[venue],hasMore:false});
  if (p==='/restaurants/'+venue.id+'/dishes') return reply([{id:'dish',name:'Fixture dish',priceTetri:1000,isAvailable:true}]);
  if (p==='/public/home-top15') return reply({cards:[],serverNow:new Date().toISOString(),refreshAt:new Date(Date.now()+3600000).toISOString()});
  if (p==='/craftsmen/registration-price') return reply({amountMinor:0,currency:'GEL'});
  if (p==='/admin/agent') return reply({enabled:false,messages:[]});
  if (p==='/admin/staff-chat') return reply({messages:[],administrators:[],hasMore:false});
  if (p==='/craftsmen/me/financial-terms') return reply({accepted:true});
  if (p==='/craftsmen/me') return reply({registered:true,craftsman:{id:'fixture-craftsman',userId:user.id,name:'Fixture craftsman',phone:user.phone,status:'ACTIVE',photos:[],cityId:city.id,professionId:'fixture-profession',workingHours:{}}});
  if (p==='/craftsmen/me/listing') return reply({status:'ACTIVE',secondsRemaining:360000,price:{amountMinor:0,currency:'GEL'}});
  if (p==='/top15/me/memberships'||p==='/top15/providers'||p==='/payments/bog/pending') return reply([]);
  if (p==='/top15/price') return reply({amountMinor:1000,currency:'GEL'});
  if (p==='/admin/config/lock') return reply({locked:false});
  if (p==='/admin/analytics') return reply({totalCraftsmen:0,totalRevenueGEL:0});
  if (p==='/admin/craftsmen') return reply({content:[],totalPages:1,strictAccessBlocks:false});
  if (p==='/admin/listing/price') return reply({amountMinor:0,currency:'GEL'});
  if (p.startsWith('/admin/')) return reply([]);
  return reply({enabled:false});
};
const {default:App} = await import('/src/App.tsx');
createRoot(document.querySelector('#root')).render(<App/>);
`;
const virtual = '/__mobile_swipe_fixture.tsx';
const vite = await createServer({
  logLevel:'error', server:{host:'127.0.0.1',port:0},
  plugins:[{name:'mobile-swipe-fixture',
    resolveId: id=>id === virtual ? virtual+'?fixture' : undefined,
    load: id=>id === virtual+'?fixture' ? fixture : undefined,
    configureServer(server){
      server.middlewares.use(async (req,res,next)=>{
        if (!req.url?.startsWith('/__mobile-swipe?')) return next();
        const qs = new URL(req.url,'http://localhost').searchParams;
        const payload = JSON.stringify({screen:qs.get('start') || 'main'});
        const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><script id="mb-public-page" type="application/json">'+payload+'</script><div id="root"></div><script type="module" src="'+virtual+'"></script></body></html>';
        res.setHeader('Content-Type','text/html');
        res.end(await server.transformIndexHtml('/__mobile-swipe',html));
      });
    },
  }],
});
await vite.listen();
const origin = 'http://127.0.0.1:'+vite.httpServer.address().port;
const profile = await fs.mkdtemp(path.join(os.tmpdir(),'masterboy-swipe-test-'));
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
  '--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank',
], {stdio:['ignore','ignore','pipe']});
let errorOutput = '', ws;
chrome.on('error',error=>{errorOutput+=error.message;});
chrome.stderr.on('data',chunk=>{errorOutput=(errorOutput+chunk).slice(-3000);});
const delay = ms=>new Promise(resolve=>setTimeout(resolve,ms));
try {
  let port;
  for(let i=0;i<150&&!port;i++) {
    try {port=+(await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0];}
    catch {if(chrome.exitCode!==null)break; await delay(50);}
  }
  assert.ok(port,errorOutput);
  const target = await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let seq=0;
  const pending=new Map();
  ws.onmessage=({data})=>{const msg=JSON.parse(data), job=pending.get(msg.id);if(!job)return;pending.delete(msg.id);msg.error?job.reject(Error(JSON.stringify(msg.error))):job.resolve(msg.result);};
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{
    const result=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
  };
  const wait=async expression=>{
    for(let i=0;i<100;i++){if(await evaluate('Boolean('+expression+')'))return;await delay(50);}
    throw Error('Timed out: '+expression+'\n'+await evaluate('document.body.innerText'));
  };
  const click=async selector=>{
    await wait('document.querySelector('+JSON.stringify(selector)+')?.getClientRects().length');
    await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  };
  const clickText=async text=>{
    const find='[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==='+JSON.stringify(text)+'&&b.getClientRects().length)';
    await wait(find);await evaluate(find+'.click()');
  };
  const screen=(name)=>'document.querySelector(".mb-screen-viewport")?.dataset.screen==='+JSON.stringify(name);
  const home=(view)=>'document.querySelector("#mb-home-content")?.dataset.mobileHomeView==='+JSON.stringify(view);
  const expanded=id=>'document.getElementById('+JSON.stringify(id)+')?.getAttribute("aria-expanded")==="true"';
  const id=()=>evaluate('history.state?.mbNavigationId ?? null');
  const unchanged=async (action,message)=>{
    const before=await id(), href=await evaluate('location.href');
    await action();await delay(140);
    assert.equal(await id(),before,message);assert.equal(await evaluate('location.href'),href,message);
  };
  const open=async(width,options='',touch=width<980)=>{
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:780,deviceScaleFactor:1,mobile:width<980});
    await cdp('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:2});
    await cdp('Page.navigate',{url:origin+'/__mobile-swipe?'+options});
    await wait('document.querySelector(".mb-screen-viewport")');
    assert.equal(await evaluate('matchMedia("(max-width: 979px) and (hover: none) and (pointer: coarse)").matches'),width<980&&touch);
  };
  // A neutral touch target placed over the current viewport. Event delivery is
  // through Chromium, not direct calls to the handler.
  const pad=async(extra='',markup='')=>{
    await evaluate(`(()=>{const v=document.querySelector('.mb-screen-viewport');document.getElementById('gesture-pad')?.remove();const p=document.createElement('div');p.id='gesture-pad';p.style.cssText='position:fixed;z-index:79;left:0;right:0;top:260px;height:210px;'+${JSON.stringify(extra)};p.innerHTML=${JSON.stringify(markup)};v.append(p);})()`);
  };
  const point=(x,y,id=0)=>({x,y,id});
  const send=(type,touchPoints)=>cdp('Input.dispatchTouchEvent',{type,touchPoints});
  const touch=async(points,{cancel=false,multi=false}={})=>{
    await send('touchStart',[point(...points[0])]);
    for(const p of points.slice(1))await send('touchMove',[point(...p)]);
    if(multi)await send('touchStart',[point(...points.at(-1)),point(210,420,1)]);
    await send(cancel?'touchCancel':'touchEnd',[]);
  };
  const swipe=(dir,options)=>touch(dir==='left'?[[258,330],[215,331],[150,332],[96,333]]:[[90,330],[125,331],[193,332],[253,333]],options);
  const native=async direction=>evaluate('void history.'+direction+'()');
  await cdp('Page.enable');await cdp('Network.enable');
  await cdp('Network.setBlockedURLs',{urls:['https://*']});


  if(!process.env.MB_ONLY_ROLE_AUDIT){
  // Use real, visible homepage targets, not the neutral overlay used below.
  // A tap on the same button must keep working after swiping is supported.
  const homePoint=async selector=>{
    const key=JSON.stringify(selector);
    await wait('document.querySelector('+key+')?.getClientRects().length');
    return await evaluate(`(async()=>{
      const control=document.querySelector(${key});
      control.scrollIntoView({block:'center',behavior:'instant'});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const box=control.getBoundingClientRect(),x=box.x+box.width*.75,y=box.y+box.height*.5;
      if(!control.contains(document.elementFromPoint(x,y)))throw Error('Actual homepage target is covered: '+${key});
      return {x,y};
    })()`);
  };
  const dragFrom=async ({x,y})=>touch([[x,y],[x-33,y+1],[x-69,y+2],[x-115,y+4]]);
  for(const [width,lang] of [[320,'ka'],[390,'en'],[430,'ru']]){
    await open(width,'lang='+lang);
    const target=await homePoint('.mb-restaurant-link');
    await dragFrom(target);
    await wait(home('menu'));
    assert.equal(await evaluate(screen('restaurants')),false,'A drag starting on the Restaurants button must not activate it');
    await native('back');await wait(home('search'));
    const sameButton=await homePoint('.mb-restaurant-link');
    await touch([[sameButton.x,sameButton.y]]);
    await wait(screen('restaurants'));
  }
  await open(390);
  const cityControl=await homePoint('.mb-home-selector');
  await unchanged(()=>touch([[cityControl.x,cityControl.y],[cityControl.x-1,cityControl.y+32],[cityControl.x-2,cityControl.y+110]]),'Vertical drag over a homepage control must not navigate');
  await wait('document.querySelector("[role=status]")?.textContent?.includes("Refreshing")');
  await dragFrom(await homePoint('.mb-home-selector'));
  await wait(home('menu'));
  console.log('PASS: actual homepage controls accept horizontal swipes and ordinary taps; vertical drag still refreshes');

  for(const [width,lang] of [[320,'ka'],[390,'en'],[430,'ru']]){
    await open(width,'lang='+lang);await wait('document.querySelector(".mb-restaurant-link")');
    await pad();
    await unchanged(()=>swipe('right'),'Right on the homepage');
    await unchanged(()=>touch([[18,330],[62,331],[165,333]]),'System edge');
    await unchanged(()=>touch([[246,330],[233,331],[208,332]]),'Short gesture');
    await unchanged(()=>touch([[246,330],[224,351],[108,352]]),'Initially diagonal');
    await unchanged(()=>swipe('left',{cancel:true}),'Cancelled gesture');
    await unchanged(()=>swipe('left',{multi:true}),'Multitouch');
    await swipe('left');await wait(home('menu'));const menuId=await id();
    await pad();await unchanged(()=>swipe('left'),'No unvisited forward');
    // Open Restaurants via the existing normal button after backing out of Menu.
    await swipe('right');await wait(home('search'));
    await pad();await swipe('left');await wait(home('menu'));assert.equal(await id(),menuId,'Reuse the existing Menu entry');
    // Existing Menu can open public tools. Navigate one step in each direction.
    await click('.mb-tools-link');await wait(screen('tools'));
    const toolId=await id();await pad();await swipe('right');await wait(home('menu'));assert.equal(await id(),menuId);
    await pad();await swipe('left');await wait(screen('tools'));assert.equal(await id(),toolId);
    await native('back');await wait(home('menu'));await native('back');await wait(home('search'));
    // Reopening a different screen after Back discards the old Forward path.
    await click('.mb-restaurant-link');await wait(screen('restaurants'));const restaurantsId=await id();
    await pad();await unchanged(()=>swipe('left'),'Old Forward entry discarded');
    await click('.mb-restaurant-register-entry');await wait(screen('restaurant-registration'));
    await pad();await unchanged(()=>swipe('right'),'Registration blocks swipe even over blank background');
    await native('back');await wait(screen('restaurants'));assert.equal(await id(),restaurantsId);
    await pad();await unchanged(()=>swipe('left'),'Registration cannot be a forward swipe target');
    await click('.mb-restaurant-owner-entry');await wait(screen('restaurant-login'));
    await pad();await unchanged(()=>swipe('right'),'Restaurant login blocks swipe on the whole view');
    await native('back');await wait(screen('restaurants'));
    await pad();await unchanged(()=>swipe('left'),'Login is not a forward destination');
  }
  console.log('PASS: mobile navigation at 320/390/430 px; native Back; protected restaurant registration/login; edge, short, diagonal, cancelled and multi-touch gestures');

  await open(390);
  await click('.mb-restaurant-link');await wait(screen('restaurants'));
  await wait('document.querySelector(".mb-restaurant-city-picker select option[value=fixture-city]")');
  await evaluate(`(()=>{const select=document.querySelector('.mb-restaurant-city-picker select');select.value='fixture-city';select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await click('.mb-restaurant-search article button');await wait('document.body.innerText.includes("Fixture dish")');
  const dishesId=await id();await pad();await swipe('right');
  await wait('document.querySelector(".mb-restaurant-city-picker")');
  await pad();await swipe('left');await wait('history.state?.mbNavigationId==='+JSON.stringify(dishesId));
  await wait('document.body.innerText.includes("Fixture dish")');
  console.log('PASS: restaurant dish list restores one step Back and Forward');
  await open(390);
  await click('[data-category=craftsmen]');await wait(home('craftsmen'));await click('.mb-home-register-trigger');await wait('document.querySelector("[data-home-account=register]")');
  await pad();await unchanged(()=>swipe('right'),'Craftsman/Jarvis registration blocks both directions');
  await unchanged(()=>swipe('left'),'Craftsman/Jarvis registration cannot open menu');
  await native('back');await wait(home('craftsmen'));
  await click('.mb-home-login-trigger');await wait('document.querySelector("[data-home-account=login]")');
  await pad();await unchanged(()=>swipe('right'),'Craftsman login blocks swipe');
  console.log('PASS: standard/guided registration surface and craftsman login are protected');

  await open(390,'role=SUPER_ADMIN');
  await wait('document.querySelector(".mb-home-logout")');
  await click('.mb-mobile-menu-button');
  await click('.mb-home-account-trigger');await wait(screen('superadmin'));
  const staffId=await id();
  await click('#superadmin-administrators-toggle');
  await click('#superadmin-admins-toggle');await wait(expanded('superadmin-admins-toggle'));
  await pad();await swipe('right');await wait(expanded('superadmin-administrators-toggle')+'&&!('+expanded('superadmin-admins-toggle')+')');
  const parentId=await id();await pad();
  await swipe('left');await wait(expanded('superadmin-admins-toggle'));
  await pad();await swipe('right');await wait('history.state?.mbNavigationId==='+JSON.stringify(parentId));
  await pad();await swipe('right');await wait('history.state?.mbNavigationId==='+JSON.stringify(staffId));
  await click('[data-cabinet-preview-trigger]');
  await click('[data-preview-role=restaurant]');
  await pad();await unchanged(()=>swipe('right'),'No swipe while demo iframe is open');
  await native('back');await wait('document.querySelector("[data-cabinet-preview=menu]")');
  await clickText('Return to my cabinet');await wait(screen('superadmin')+'&&!document.querySelector("[data-cabinet-preview]")');
  console.log('PASS: nested Super Admin history goes one step, preview is isolated and native Back still works');

  await open(390,'role=ADMIN');
  await wait('document.querySelector(".mb-home-logout")');
  await click('.mb-mobile-menu-button');await click('.mb-home-account-trigger');await wait(screen('admin'));
  const adminId=await id();
  await clickText('Craftsmen');await wait('history.state?.mbNavigationId!=='+JSON.stringify(adminId));
  const crmId=await id();
  await pad();await swipe('right');await wait('history.state?.mbNavigationId==='+JSON.stringify(adminId));
  await pad();await swipe('left');await wait('history.state?.mbNavigationId==='+JSON.stringify(crmId));
  console.log('PASS: ordinary Administrator navigates to and from the CRM one step at a time');

  await open(390,'role=CRAFTSMAN');
  await wait('document.querySelector(".mb-home-logout")');
  await click('.mb-mobile-menu-button');await click('.mb-home-account-trigger');await wait(screen('dashboard'));
  await wait('document.body.innerText.includes("Fixture craftsman")');
  const cabinetId=await id();
  await clickText('My Profile');
  await wait('document.querySelector("form[role=dialog]")');
  await pad();await unchanged(()=>swipe('right'),'Profile editor blocks navigation');
  await click('form[role=dialog] button[type=button]');
  await wait('!document.querySelector("form[role=dialog]")');
  const purchase='[...document.querySelectorAll(".mb-screen-viewport button")].find(b=>b.textContent.includes("Purchase Top 15 Slot"))';
  await wait(purchase);await evaluate(purchase+'.click()');
  await wait(screen('top15'));await pad();await unchanged(()=>swipe('right'),'Checkout never navigates via swipe');
  await native('back');await wait('history.state?.mbNavigationId==='+JSON.stringify(cabinetId));
  await pad();await unchanged(()=>swipe('left'),'Checkout is not a forward swipe destination');
  await click('.mb-screen-viewport .mb-logout-action');await wait(home('search'));
  await pad();await swipe('left');await wait(home('menu'));await pad();
  await unchanged(()=>swipe('left'),'Logged-out role history is not restored');
  console.log('PASS: craftsman profile edit, TOP 15 checkout, and signed-out history are guarded');

  await open(390,'role=RESTAURANT_OWNER');
  await wait('document.querySelector(".mb-home-logout")');
  await click('.mb-restaurant-link');await wait(screen('restaurants'));
  await click('.mb-restaurant-owner-entry');await wait('document.querySelector("#restaurant-owner-heading")');
  await wait('document.querySelector("#restaurant-owner-heading ~ form")?.getClientRects().length');
  await pad();await unchanged(()=>swipe('right'),'Venue form blocks swipe');
  await click('#restaurant-owner-heading ~ nav > button:nth-child(2)');await wait('document.querySelector("#restaurant-owner-heading ~ form")?.hidden');
  await pad();await unchanged(()=>swipe('right'),'A closed form does not block, but the adjacent venue form is protected');
  await clickText('Add item');
  await wait('[...document.querySelectorAll(".mb-screen-viewport form")].filter(f=>f.getClientRects().length).length===1');
  await pad();await unchanged(()=>swipe('right'),'Dish editor preserves data by blocking swipe');
  await clickText('Cancel');
  await native('back');await wait('!document.querySelector("#restaurant-owner-heading ~ form")?.hidden');
  await native('back');await wait(screen('restaurants'));
  await pad();await unchanged(()=>swipe('left'),'Owner profile form is not a forward destination');
  await click('.mb-restaurant-owner-entry');await wait('document.querySelector("#restaurant-owner-heading ~ nav")');
  await click('#restaurant-owner-heading ~ nav > button:nth-child(2)');
  await click('.mb-navbar > button:first-child');await wait(home('search'));
  const newHomeId=await id();
  await native('back');await wait('document.querySelector("#restaurant-owner-heading ~ form")?.hidden');
  await pad();await swipe('left');await wait('history.state?.mbNavigationId==='+JSON.stringify(newHomeId));
  console.log('PASS: restaurant profile and dish form are protected; hidden form does not prevent an eligible forward swipe');

  await open(390);
  await pad('overflow-x:auto;', '<div style="width:1000px;height:150px">Carousel</div>');
  await unchanged(()=>swipe('left'),'Horizontal scrolling surface owns the drag');
  await pad();const beforeRefresh=await id();
  await touch([[195,300],[195,320],[196,354],[196,416]]);
  await wait('/Refreshing/.test(document.querySelector("[role=status]")?.textContent ?? "")');
  assert.equal(await id(),beforeRefresh);await wait(home('search'));
  await open(1200,'',true);
  await pad();await unchanged(()=>swipe('left'),'Touch-enabled desktop stays unchanged');
  console.log('PASS: carousel, vertical pull-to-refresh in place, and desktop touch are unaffected');
  }
  // Audit every current application role on the new mobile landing and unchanged desktop.
  // Role switching is simulated locally; the fixture actively rejects private API reads from the wrong role.
  const roleScreens={
    CRAFTSMAN:['dashboard','.craftsman-dashboard'],
    RESTAURANT_OWNER:['restaurant-cabinet','#restaurant-owner-heading'],
    EVENT_OWNER:['event-owner-cabinet','[data-testid=event-owner-cabinet]'],
    ADMIN:['admin','.admin-console-tabs'],SUPER_ADMIN:['superadmin','#superadmin-administrators-toggle'],
    ACCOUNTANT:['accounting','.acct-header'],AD_PARTNER:['adpartner','.adpartner-dashboard']
  };
  for(const role of [null,...Object.keys(roleScreens)]){
    const query='rolesAudit=1'+(role?'&role='+role:'');
    await open(390,query);
    await wait("document.querySelectorAll('.mb-category-card').length===3");
    if(role)await wait("document.querySelector('.mb-home-logout')");
    assert.equal(await evaluate("!!document.querySelector('.mb-home-account-trigger')?.getClientRects().length"),false,'No duplicate legacy cabinet/registration on mobile landing');
    await click('[data-category=craftsmen]');await wait(home('craftsmen'));
    if(role){
      const [expected,marker]=roleScreens[role];
      await click('.mb-home-account-trigger');await wait(screen(expected));await wait('document.querySelector('+JSON.stringify(marker)+')?.getClientRects().length');
      assert.equal(await evaluate("document.querySelector('.mb-screen-viewport').scrollWidth<=document.querySelector('.mb-screen-viewport').clientWidth+1"),true,role+' cabinet horizontal fit');
      await native('back');await wait(home('craftsmen'));
      assert.equal(await evaluate("localStorage.getItem('mb_browser_session')"),'1',role+' session remains signed in on Back');
    }else{
      await click('.mb-home-login-trigger');await wait("document.querySelector('[data-home-account=login]')");await native('back');await wait(home('craftsmen'));
      await click('.mb-home-register-trigger');await wait("document.querySelector('[data-home-account=register]')");await native('back');await wait(home('craftsmen'));
    }
    // Public craftsmen search remains available to all roles.
    await click('.mb-home-controls button[aria-haspopup=dialog]');await wait("document.querySelector('.mb-city-options button:last-child')");await click('.mb-city-options button:last-child');
    await click('.mb-home-controls button[aria-haspopup=listbox]');await wait("document.querySelector('.mb-profession-dialog [role=option]:last-child')");await click('.mb-profession-dialog [role=option]:last-child');
    await wait(screen('results'));await wait("document.querySelector('[data-empty-craftsman-search]')");await native('back');await wait(home('craftsmen'));
    await click('.mb-category-back');await wait(home('search'));
    await click('[data-category=restaurants]');await wait(screen('restaurants'));await wait("document.querySelector('.mb-restaurant-city-picker select option[value=fixture-city]')");
    if(role==='RESTAURANT_OWNER'){await click('.mb-restaurant-owner-entry');await wait(screen('restaurant-cabinet'));await wait("document.querySelector('#restaurant-owner-heading')");await native('back');await wait(screen('restaurants'));}
    await native('back');await wait(home('search'));
    await click('[data-category=events]');await wait(screen('events'));await wait("document.querySelector('.mb-event-directory')");
    if(role==='EVENT_OWNER'){await clickText('Host dashboard');await wait(screen('event-owner-cabinet'));await wait("document.querySelector('[data-testid=event-owner-cabinet]')");await native('back');await wait(screen('events'));}
    await native('back');await wait(home('search'));
    if(role){
      const [expected,marker]=roleScreens[role];
      await click('.mb-mobile-menu-button');await wait(home('menu'));await click('.mb-home-account-trigger');await wait(screen(expected));await wait('document.querySelector('+JSON.stringify(marker)+')');
      await native('back');await wait(home('menu'));await native('back');await wait(home('search'));
    }
    assert.deepEqual(await evaluate("window.__roleAuditUnauthorized"),[],(role||'PUBLIC')+' must not access another role’s private APIs');
    console.log('ROLE AUDIT PASS mobile '+(role||'PUBLIC')+' — public category routing, cabinet authorization and native Back');
    await open(1440,query,false);
    assert.equal(await evaluate("document.querySelectorAll('.mb-category-card').length"),0,'Desktop unchanged');
    if(role){
      await wait("document.querySelector('.mb-home-logout')");const [expected,marker]=roleScreens[role];
      await click('.mb-home-account-trigger');await wait(screen(expected));await wait('document.querySelector('+JSON.stringify(marker)+')');
      await native('back');await wait(home('search'));
    }else{
      await click('.mb-home-login-trigger');await wait("document.querySelector('[data-home-account=login]')");await native('back');await wait(home('search'));
    }
    assert.deepEqual(await evaluate("window.__roleAuditUnauthorized"),[]);
    console.log('ROLE AUDIT PASS desktop '+(role||'PUBLIC'));
  }

} finally {
  ws?.close();chrome.kill();await vite.close();
  if(chrome.exitCode===null && chrome.signalCode===null && chrome.pid)await new Promise(resolve=>chrome.once('exit',resolve));
  await fs.rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
