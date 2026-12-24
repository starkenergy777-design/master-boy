import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=await mkdtemp(path.join(tmpdir(),'master-boy-events-'));

const owner={id:'10000000-0000-0000-0000-000000000001',roles:['EVENT_OWNER'],status:'ACTIVE',phone:'+995555010500'};
const hallId='20000000-0000-0000-0000-000000000001';
const organizerId='20000000-0000-0000-0000-000000000002';
const registrationId='30000000-0000-0000-0000-000000000001';
const topId='30000000-0000-0000-0000-000000000002';
const paidRegistrationId='30000000-0000-0000-0000-000000000003';
const campaignId='40000000-0000-0000-0000-000000000001';
const cities=[{id:'kutaisi',name:'Kutaisi',isActive:true,lat:0,lng:0}];
let signedIn=false,saved=[],registerBody,editBody,organizerEditBody,verified=false;
let registered=false, organizerRegistered=false, topActive=false, promoActive=true;
const smsRequests=[],orders=[],growthRecords=[],createdListings=[],hostChats=[];
const commerceOrder=(id,product,state,amountMinor=0)=>({
  id,listingId:hallId,kind:'hall',cityId:product==='registration'?null:'kutaisi',product,state,amountMinor,currency:'GEL'
});
const mock={name:'event-owner-fixtures',configureServer(vite){
  vite.middlewares.use(async(req,res,next)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(!url.pathname.startsWith('/api/v1/'))return next();
    const json=(value,status=200)=>{if(res.destroyed)return;res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};
    const body=async()=>{const parts=[];for await(const chunk of req)parts.push(chunk);return JSON.parse(Buffer.concat(parts).toString('utf8'));};
    const e='/api/v1', target=url.pathname;
    try{
      if(target===e+'/public/growth-event'){growthRecords.push(await body());res.statusCode=204;res.end();return;}
      if(target===e+'/events/availability'||target===e+'/events/owner/availability')return json({enabled:true});
      if(target===e+'/restaurants/availability')return json({enabled:false});
      if(target===e+'/events/listings')return json({listings:[],hasMore:false,nextCursor:null});
      if(target===e+'/cities')return json(cities);
      if(target===e+'/professions')return json([]);
      if(target===e+'/public/registration-status')return json({paused:false});
      if(target===e+'/member-push/status')return json({enabled:false,device:false});
      if(target===e+'/auth/me')return signedIn?json(owner):json({code:'AUTH_REQUIRED'},401);
      if(target===e+'/events/settings'){
        const kind=url.searchParams.get('kind');
        assert.equal(url.searchParams.get('cityId'),'kutaisi');
        return json({settings:{kind,registrationFeeTetri:kind==='hall'?0:3000,top15FeeTetri:500,colorFeeTetri:0,smsEnabled:true}});
      }
      if(target===e+'/auth/registration-sms')return json({enabled:['event-both','event-hall'].includes(url.searchParams.get('purpose'))});
      if(target===e+'/auth/registration-sms/send'){
        smsRequests.push(await body());
        return json({challengeId:'fixture-sms-id'});
      }
      if(target===e+'/auth/registration-sms/verify'){
        const data=await body();assert.equal(data.challengeId,'fixture-sms-id');assert.equal(data.code,'123456');verified=true;
        return json({proof:'fixture-post-verification-proof'});
      }
      if(target===e+'/auth/event-owner/register'){
        registerBody=await body();
        if(registerBody.listings.some(row=>row.kind==='hall')&&(!verified||registerBody.registrationSmsProof!=='fixture-post-verification-proof'))return json({code:'REGISTRATION_SMS_REQUIRED'},400);
        saved=registerBody.listings.map(item=>({...item,id:item.kind==='hall'?hallId:organizerId,status:'DRAFT',revision:1}));
        signedIn=true;
        return json({sessionEstablished:true,user:owner,listings:saved},201);
      }
      if(target===e+'/events/me'){
        if(!signedIn)return json({code:'AUTH_REQUIRED'},401);
        const offset=url.searchParams.get('after')==='fixture-next'?12:0;
        const items=saved.slice(offset,offset+12),hasMore=saved.length>offset+12;
        return json({listings:items.map(item=>({...item,photos:[],publiclyVisible:registered&&item.status==='APPROVED'&&!item.ownerHidden})),business:saved[0]?{businessName:saved[0].businessName,phone:saved[0].phone}:{businessName:'Fixture',phone:'+995555010500'},total:saved.length,kinds:[...new Set(saved.map(item=>item.kind))],blockedKinds:[],hasMore,nextCursor:hasMore?'fixture-next':null});
      }
      if(target===e+'/events/me/listings/'+hallId+'/availability'&&req.method==='PATCH'&&signedIn){
        const value=await body();saved=saved.map(item=>item.id===hallId?{...item,rentalDetails:{...item.rentalDetails,openFrom:value.openFrom,openUntil:value.openUntil,blockedDates:value.blockedDates,nightlyMinor:value.nightlyMinor,oneTimeFeeMinor:value.oneTimeFeeMinor,depositMinor:value.depositMinor},revision:item.revision+1}:item);
        return json({listing:saved.find(item=>item.id===hallId)});
      }
      if(target===e+'/events/me/listings/'+hallId+'/visibility'&&req.method==='PATCH'&&signedIn){
        const value=await body();assert.equal(value.confirmed,true);saved=saved.map(item=>item.id===hallId?{...item,ownerHidden:value.hidden,revision:item.revision+1}:item);return json({listing:saved.find(item=>item.id===hallId)});
      }
      if(target===e+'/events/me/business'&&req.method==='PATCH'&&signedIn){
        const value=await body();assert.equal(value.publicationConsent,true);saved=saved.map(item=>({...item,businessName:value.businessName,phone:value.phone,revision:item.revision+1}));return json({business:{businessName:value.businessName,phone:value.phone}});
      }
      if(target.startsWith(e+'/events/me/listings/')&&req.method==='GET'&&signedIn)return json({listing:saved.find(row=>row.id===target.split('/').at(-1))});
      if(target===e+'/events/me/listings'&&req.method==='POST'&&signedIn){
        const value=await body();assert.equal(value.publicationConsent,true);assert.match(value.idempotencyKey,/^[a-f0-9-]{36}$/);
        const isFirstKind=!saved.some(row=>row.kind===value.kind);
        if(isFirstKind&&value.kind==='hall'&&value.registrationSmsProof!=='fixture-post-verification-proof')return json({code:'REGISTRATION_SMS_REQUIRED'},400);
        const listing={...value,id:'60000000-0000-4000-8000-'+String(createdListings.length+1).padStart(12,'0'),status:'DRAFT',revision:1};
        saved.push(listing);createdListings.push(value);return json({listing},201);
      }
      if(target===e+'/events/me/listings/'+hallId&&req.method==='PATCH'&&signedIn){
        editBody=await body();
        saved=saved.map(item=>item.id===hallId?{...item,...editBody,status:'DRAFT',revision:item.revision+1}:item);
        return json({listing:saved.find(item=>item.id===hallId)});
      }
      if(target===e+'/events/me/listings/'+organizerId&&req.method==='PATCH'&&signedIn){
        organizerEditBody=await body();
        saved=saved.map(item=>item.id===organizerId?{...item,...organizerEditBody,status:'DRAFT',revision:item.revision+1}:item);
        return json({listing:saved.find(item=>item.id===organizerId)});
      }
      if(target===e+'/events/me/assistant/chat'&&req.method==='POST'&&signedIn){
        const value=await body();hostChats.push(value);
        return json({message:hostChats.length===1?'Your cottage registration is active.':'The verified registration remains active; contact support for further details.',role:'EVENT_OWNER'});
      }
      const paidOrder=()=>({id:paidRegistrationId,listingId:organizerId,kind:'organizer',cityId:null,product:'registration',state:organizerRegistered?'ACTIVE':'PENDING',amountMinor:3000,currency:'GEL'});
      if(target===e+'/events/owner/commerce/'+organizerId&&signedIn)return json({listingId:organizerId,kind:'organizer',registered:organizerRegistered,placementAvailable:false,
        registrationFeeTetri:3000,registrationExpiresAt:null,paidCheckoutAvailable:true,termsVersion:'test-terms-v1',cities:[{cityId:'kutaisi',kind:'organizer',top15FeeTetri:500,colorFeeTetri:0,smsEnabled:false,occupied:0,top15ExpiresAt:null,colorExpiresAt:null}]});
      if(target===e+'/events/owner/commerce/'+organizerId+'/orders'&&req.method==='POST'&&signedIn){const value=await body();orders.push(value);return json(paidOrder());}
      if(target===e+'/events/owner/commerce/'+organizerId+'/orders/'+paidRegistrationId+'/reconcile'&&req.method==='POST'&&signedIn){organizerRegistered=true;return json(paidOrder());}
      if(target===e+'/events/owner/commerce/'+hallId&&signedIn)return json({listingId:hallId,kind:'hall',registered,placementAvailable:saved.find(row=>row.id===hallId)?.status==='APPROVED'&&!saved.find(row=>row.id===hallId)?.ownerHidden&&registered,
        registrationFeeTetri:0,registrationExpiresAt:null,paidCheckoutAvailable:true,termsVersion:'test-terms-v1',
        cities:[{cityId:'kutaisi',kind:'hall',registrationFeeTetri:0,top15FeeTetri:promoActive?0:500,top15RegularFeeTetri:500,
          top15Campaign:promoActive?{id:campaignId,endsAt:'2039-11-20T00:00:00Z',remaining:1}:null,colorFeeTetri:0,smsEnabled:true,
          occupied:0,top15ExpiresAt:topActive?'2039-11-20T00:00:00Z':null,colorExpiresAt:null}]});
      if(target===e+'/events/owner/commerce/'+hallId+'/orders'&&req.method==='POST'&&signedIn){
        const order=await body();orders.push(order);
        if(order.product==='registration'){
          registered=true;
          return json(commerceOrder(registrationId,'registration','ACTIVE'));
        }
        if(order.product==='top15'&&order.expectedAmountMinor===0){
          promoActive=false;
          return json({code:'EVENT_PRICE_CHANGED'},409);
        }
        if(order.product==='top15')return json(commerceOrder(topId,'top15','PENDING',500));
      }
      if(target===e+'/events/owner/commerce/'+hallId+'/orders/'+topId&&req.method==='GET'&&signedIn)
        return json(commerceOrder(topId,'top15',topActive?'ACTIVE':'PENDING',500));
      if(target===e+'/events/owner/commerce/'+hallId+'/orders/'+topId+'/reconcile'&&req.method==='POST'&&signedIn){
        topActive=true;return json(commerceOrder(topId,'top15','ACTIVE',500));
      }
      return json({});
    }catch(error){console.error(error);return json({code:'FIXTURE_ERROR'},500);}
  });
}};
const vite=await createServer({server:{host:'127.0.0.1',port:0,hmr:false,watch:null},plugins:[mock]});
let chrome,ws;
try{
  await vite.listen();
  const address=vite.httpServer.address();
  assert.equal(address.address,'127.0.0.1');
  const origin='http://127.0.0.1:'+address.port;
  const chromePath=process.env.CHROME_BIN||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'/usr/bin/google-chrome');
  chrome=spawn(chromePath,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-extensions','--disable-background-networking','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
  let log='', launchError;
  chrome.stderr.on('data',chunk=>{log=(log+String(chunk)).slice(-3000);});
  chrome.once('error',err=>{launchError=err;});
  let port;
  for(let i=0;i<120;i++){
    if(launchError||chrome.exitCode!==null)break;
    try{port=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}
    await pause(100);
  }
  assert.ok(port,String(launchError??log));
  const target=await (await fetch('http://127.0.0.1:'+port+'/json/new?about:blank',{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  const pending=new Map(),errors=[];
  let seq=0;
  ws.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id){
      const call=pending.get(message.id);pending.delete(message.id);
      if(message.error)call?.reject(Error(message.error.message));else call?.resolve(message.result);
    }else if(message.method==='Runtime.exceptionThrown'){
      errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);
    }
  };
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));
  });
  const evaluate=async expression=>{
    const response=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(response.exceptionDetails)throw Error(response.exceptionDetails.exception?.description??response.exceptionDetails.text);
    return response.result.value;
  };
  const wait=async expression=>{
    for(let i=0;i<120;i++){if(await evaluate('Boolean('+expression+')'))return;await pause(100);}
    throw Error('Did not appear: '+expression+'\n'+await evaluate('document.body?.innerText'));
  };

  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  const reg='[data-testid="event-owner-registration"]';
  const dashboard='[data-testid="event-owner-cabinet"]';
  const panel='[data-testid="event-owner-commerce"]';
  const textButton=async(scope,label)=>{
    const find='Array.from(document.querySelectorAll('+JSON.stringify(scope+' button')+')).find(x=>x.textContent.trim()==='+JSON.stringify(label)+'&&!x.disabled)';
    await wait('(()=>{const button='+find+';if(!button)return false;button.click();return true;})()');
  };
  const set=(selector,value)=>evaluate('(()=>{const e=document.querySelector('+JSON.stringify(selector)+'),p=e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:e instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  const home='[data-testid="home-events"]';
  const scopeText=(scope,value)=>'document.querySelector('+JSON.stringify(scope)+')?.innerText.includes('+JSON.stringify(value)+')';
  const field=name=>reg+' [name="'+name+'"]';
  const assertUploadButton=async label=>{
    const observed=await evaluate(`(()=>{
      const button=document.querySelector('[data-testid="event-gallery-upload-button"]');
      const input=document.querySelector('[data-testid="event-gallery-input"]');
      let opened=false;
      input.addEventListener('click',event=>{event.preventDefault();opened=true;},{once:true});
      button.click();
      const css=getComputedStyle(button);
      return {label:button.textContent.trim(),type:button.type,background:css.backgroundColor,shadow:css.boxShadow,opened,hidden:input.hidden};
    })()`);
    assert.equal(observed.label,label);
    assert.equal(observed.type,'button');
    assert.equal(observed.background,'rgb(17, 115, 67)');
    assert.notEqual(observed.shadow,'none');
    assert.equal(observed.opened,true);
    assert.equal(observed.hidden,true);
  };
  await cdp('Network.enable');await cdp('Runtime.enable');await cdp('Page.enable');
  await cdp('Network.setBlockedURLs',{urls:['https://*/*']});
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await cdp('Page.navigate',{url:origin});await wait('document.querySelector(".mb-home")');
  await evaluate('localStorage.setItem("mb_lang","ka")');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cdp('Page.navigate',{url:origin});await wait('document.querySelector('+JSON.stringify(home)+')');
  await click(home);await wait('document.querySelector(".mb-event-register")');
  await click('.mb-event-register');await wait('document.querySelector('+JSON.stringify(reg)+')');
  await click(reg+' [value="organizer"]');
  await set(field('businessName'),'Synthetic Georgian profile');
  await set(field('contactPhone'),'555010599');
  await textButton(reg,'გაგრძელება');await wait('document.querySelector('+JSON.stringify(field('organizer-title'))+')');
  await assertUploadButton('ფოტოების ატვირთვა');
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await evaluate('localStorage.setItem("mb_lang","en")');await cdp('Page.navigate',{url:origin});await wait('document.querySelector('+JSON.stringify(home)+')');
  await click(home);await wait(scopeText('.mb-event-directory','List your property'));
  const registrationPaint=()=>evaluate(`[...document.querySelectorAll('.mb-event-header-nav > button')].map(button=>{
    const style=getComputedStyle(button);
    return {register:button.classList.contains('mb-event-register'),background:style.backgroundImage,color:style.color};
  })`);
  const assertGreenRegister=async (green)=>{
    const buttons=await registrationPaint();
    assert.equal(buttons.length,3);
    assert.equal(buttons.filter(button=>button.register).length,1);
    const register=buttons.find(button=>button.register);
    assert.ok(register.background.includes(green),JSON.stringify(buttons));
    const luminance=rgb=>rgb.split(',').reduce((sum,component,index)=>{
      const x=Number(component)/255;
      return sum+[.2126,.7152,.0722][index]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    },0);
    const foreground=luminance(register.color.match(/rgb\(([^)]+)\)/)[1]);
    for (const [,rgb] of register.background.matchAll(/rgb\(([^)]+)\)/g)){
      const background=luminance(rgb);
      assert.ok((Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05)>=4.5,JSON.stringify(register));
    }
    assert.ok(buttons.filter(button=>!button.register).every(button=>!button.background.includes(green)),JSON.stringify(buttons));
  };
  await assertGreenRegister('134, 213, 163');
  await cdp('Emulation.setDeviceMetricsOverride',{width:1366,height:768,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
  await assertGreenRegister('22, 101, 52');
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await textButton('.mb-event-directory','List your property');await wait('document.querySelector('+JSON.stringify(reg)+')');
  await click(reg+' [value="both"]');
  await set(field('businessName'),'Synthetic Events Business');
  await set(field('contactPhone'),'+995 (32) 201-23-45');
  await textButton(reg,'Continue');await wait('document.querySelector('+JSON.stringify(field('hall-title'))+')');
  await set(field('hall-title'),'Fixture Owner Hall');
  await set(field('hall-city'),'kutaisi');
  await set(field('hall-address'),'Fixture street');
  await set(field('hall-capacity'),'75');
  await set(field('hall-description'),'Venue details');
  const fillRental=async()=>{for(const [name,value] of Object.entries({region:'imereti',settlement:'Kutaisi',mapsUrl:'https://www.google.com/maps?q=42.26,42.72',nightly:'125',openFrom:'2030-01-01',openUntil:'2030-12-31'}))await set(field('rental-'+name),value);};
  await fillRental();
  await textButton(reg,'Continue');await wait('document.querySelector('+JSON.stringify(field('organizer-title'))+')');
  assert.equal(await evaluate('matchMedia("(max-width:979px) and (hover:none) and (pointer:coarse)").matches'),true,'touch history fixture uses the app phone path');
  await evaluate('history.back()');await wait('document.querySelector('+JSON.stringify(field('hall-title'))+')');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(field('hall-title'))+').value'),'Fixture Owner Hall');
  await textButton(reg,'Continue');await wait('document.querySelector('+JSON.stringify(field('organizer-title'))+')');
  await set(field('organizer-title'),'Fixture Owner Organizer');
  await set(field('organizer-description'),'Organizer details');
  await set(field('organizer-city'),'kutaisi');
  await set(field('organizer-address'),'Fixture village road');
  await set(field('organizer-capacity'),'5');
  await fillRental();
  await assertUploadButton('Upload photos');
  const gallery='[data-testid="event-gallery-input"]';
  const loadGallery=(count,color='#bc3219')=>evaluate(`(async()=>{
    const input=document.querySelector(${JSON.stringify(gallery)});
    const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=700;
    const ctx=canvas.getContext('2d');ctx.fillStyle=${JSON.stringify(color)};ctx.fillRect(0,0,1000,700);
    const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));
    const transfer=new DataTransfer();
    for(let i=0;i<${count};i++)transfer.items.add(new File([blob],'photo-'+i+'.png',{type:'image/png'}));
    input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  assert.equal(await evaluate('document.querySelector("[data-event-kind=organizer] textarea[aria-describedby]")'),null);
  await loadGallery(9);await wait(scopeText(reg,'The gallery can hold up to 8 photos.'));
  await loadGallery(1);
  const galleryPreview='[data-event-kind=organizer] ul img';
  await wait('document.querySelector('+JSON.stringify(galleryPreview)+')');
  // The preview is lazy-loaded and long rental forms extend below the viewport.
  // Scroll just as the host would; then require a fully decoded 800×560 WebP.
  await evaluate('document.querySelector('+JSON.stringify(galleryPreview)+').scrollIntoView({block:"center"})');
  await wait('document.querySelector('+JSON.stringify(galleryPreview)+')?.naturalWidth===800&&document.querySelector('+JSON.stringify(galleryPreview)+')?.naturalHeight===560');
  await textButton(reg,'Continue');
  await wait('document.querySelector('+JSON.stringify(field('accountPhone'))+')');
  await wait(scopeText(reg,'Free registration'));
  await wait(scopeText(reg,'At least 12 characters.'));
  await wait(scopeText(reg,'confirm activation. This step is required even on a free plan.'));
  await wait(scopeText(reg,'photos in the business profile public after approval'));
  await wait(scopeText(reg,'The business profile will appear in the directory only after review'));

  await set(field('accountPhone'),'555010500');
  await set(field('password'),'fixture-password-strong');
  await set(field('confirmation'),'fixture-password-strong');
  for(const [id,other] of [['event-account-password','event-confirm-password'],['event-confirm-password','event-account-password']]){
    const target='button[aria-controls="'+id+'"]';
    assert.equal(await evaluate('document.getElementById('+JSON.stringify(id)+').type'),'password');
    assert.ok(await evaluate('document.querySelector('+JSON.stringify(target)+').getBoundingClientRect().height>=48'));
    await click(target);
    assert.deepEqual(await evaluate(`[document.getElementById('${id}').type,document.getElementById('${other}').type,document.getElementById('${id}').value]`),
      ['text','password','fixture-password-strong']);
    assert.equal(registerBody,undefined,'visibility toggle must never submit');
    await click(target);
    assert.equal(await evaluate('document.getElementById('+JSON.stringify(id)+').type'),'password');
  }

  await wait(scopeText(reg,'Send SMS code'));
  await textButton(reg,'Send SMS code');
  await wait('document.querySelector('+JSON.stringify(reg+' input[autocomplete="one-time-code"]')+')');
  await set(reg+' input[autocomplete="one-time-code"]','123456');
  await textButton(reg,'Verify code');
  await wait(scopeText(reg,'Phone number verified'));
  await click(reg+' input[type="checkbox"]');
  await set(field('accountPhone'),'555010501');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(reg+' button[type="submit"]')+').disabled'),true,'changing account phone discards applicable proof');
  await set(field('accountPhone'),'555010500');
  await textButton(reg,'Register');
  await wait(scopeText(dashboard,'Fixture Owner Organizer'));
  await wait('document.querySelector("[data-testid=member-push-panel]")');
  assert.equal(registerBody.listings.length,2);
  assert.match(registerBody.listings[1].photos[0],/^data:image\/webp;base64,/);
  assert.equal(registerBody.listings[0].photos.length,0);
  assert.ok(registerBody.listings.every(row=>row.businessName==='Synthetic Events Business'&&row.phone==='+995322012345'));
  assert.equal(registerBody.accountPhone,'+995555010500');
  assert.equal(smsRequests.at(0).purpose,'event-both');
  assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(dashboard+' article[data-event-status=DRAFT]')+').length'),2);
  await textButton(dashboard+' article:first-of-type','Edit');
  await wait('document.querySelector('+JSON.stringify(dashboard+' [name="hall-title"]')+')');
  assert.ok(await evaluate('!!document.querySelector("[data-testid=organizer-logo-input]")'),'both rental types support the host logo');
  await set(dashboard+' [name="hall-title"]','Fixture Owner Hall Updated');
  await click(dashboard+' [name="publicationConsent"]');await textButton(dashboard,'Save');await wait(scopeText(dashboard,'Fixture Owner Hall Updated'));
  assert.equal(editBody.revision,1);
  assert.equal(editBody.kind,'hall');
  await textButton(dashboard+' article:last-of-type','Edit');
  const logoInput='[data-testid="organizer-logo-input"]', preview='form [data-testid="organizer-logo-preview"]';
  await wait('document.querySelector('+JSON.stringify(logoInput)+')');
  const loadLogo=(invalid=false)=>evaluate(`(async()=>{
    const element=document.querySelector(${JSON.stringify(logoInput)});
    const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=500;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#0a7f63';ctx.fillRect(0,0,1200,500);
    const blob=${invalid?'new Blob(["not a PNG"],{type:"image/png"})':"await new Promise(r=>canvas.toBlob(r,'image/png'))"};
    const transfer=new DataTransfer();transfer.items.add(new File([blob],'synthetic.png',{type:'image/png'}));
    element.files=transfer.files;element.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await loadLogo(true);await wait(scopeText(dashboard,'Could not prepare this logo'));
  await loadLogo();await wait('document.querySelector('+JSON.stringify(preview)+')?.naturalWidth===256');
  const picture=await evaluate(`(()=>{
    const image=document.querySelector(${JSON.stringify(preview)}), canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
    const pixel=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
    const box=image.getBoundingClientRect();
    return {path:image.getAttribute('src').slice(0,23),naturalHeight:image.naturalHeight,top:pixel(128,10)[3],center:pixel(128,128)[3],left:pixel(1,128)[3],bottom:pixel(128,245)[3],width:box.width,height:box.height};
  })()`);
  assert.deepEqual(picture,{path:'data:image/webp;base64,',naturalHeight:256,top:0,center:255,left:255,bottom:0,width:64,height:64},'wide logo is contained, centered and not stretched');
  await set(dashboard+' [name="organizer-description"]','Editing after the logo upload');
  await click(dashboard+' [name="publicationConsent"]');await textButton(dashboard,'Save');
  await wait('!document.querySelector('+JSON.stringify(logoInput)+')');
  assert.ok(organizerEditBody.logo.startsWith('data:image/webp;base64,'));
  assert.ok(Buffer.from(organizerEditBody.logo.split(',')[1],'base64').length<=24*1024);
  assert.equal(organizerEditBody.description,'Editing after the logo upload');
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false,maxTouchPoints:1});
  await cdp('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await textButton(dashboard+' article:last-of-type','Edit');
  await wait('document.querySelector('+JSON.stringify(preview)+')?.naturalWidth===256');
  await loadGallery(1,'#073bcd');await wait('document.querySelectorAll("[data-event-kind=organizer] ul img").length===2');
  await click('[aria-label="Remove photo 1"]');
  await textButton(dashboard,'Remove logo');await click(dashboard+' [name="publicationConsent"]');await textButton(dashboard,'Save');
  await wait('!document.querySelector('+JSON.stringify(logoInput)+')');
  assert.equal(organizerEditBody.logo,null,'remove is explicit');
  assert.equal(organizerEditBody.photos.length,1);
  assert.notEqual(organizerEditBody.photos[0],registerBody.listings[1].photos[0]);
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:800,deviceScaleFactor:1,mobile:false});
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  await textButton(dashboard+' article:first-of-type','Registration and paid placement');
  await wait(scopeText(panel,'Activate registration'));
  await textButton(panel,'Activate registration · GEL 0');
  await textButton(panel,'Confirm');
  await wait(scopeText(panel,'Registration active'));
  assert.equal(orders.at(0).product,'registration');
  assert.equal(orders.at(0).expectedAmountMinor,0);
  assert.equal(await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(panel+' button')+')).find(x=>x.textContent.startsWith("TOP 15")).disabled'),true,'draft cannot buy TOP 15');
  saved=saved.map(row=>row.id===hallId?{...row,status:'APPROVED'}:row);
  await cdp('Page.navigate',{url:origin});
  await wait('document.querySelector('+JSON.stringify(home)+')');
  await click(home);await wait(scopeText('.mb-event-directory','Host dashboard'));
  await textButton('.mb-event-directory','Host dashboard');await wait(scopeText(dashboard,'Published'));
  await textButton(dashboard+' article:first-of-type','Registration and paid placement');
  await wait(scopeText(panel,'Free TOP 15 promotion'));
  await textButton(panel,'TOP 15 · GEL 0');
  await textButton(panel,'Confirm');
  await wait('document.querySelector('+JSON.stringify(panel+' [role=alert]')+')');
  assert.equal(orders[1].expectedCampaignId,campaignId);
  assert.equal(orders[1].expectedAmountMinor,0);
  assert.equal(orders[1].acceptedTermsVersion,undefined);
  assert.equal(orders.length,2,'changed campaign never creates a paid order automatically');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(panel+' form')+')===null'),true);
  await wait(scopeText(panel,'Registration active'));
  await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(panel+' button')+')).find(x=>x.textContent.startsWith("TOP 15")).click()');
  await wait('document.querySelector('+JSON.stringify(panel+' form input[type=checkbox]')+')');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(panel+' form button[type=submit]')+').disabled'),true,'paid placement needs explicit consent');
  await click(panel+' form input[type=checkbox]');await textButton(panel,'Continue to payment');
  await wait('document.querySelector('+JSON.stringify(panel+' [data-event-order-state=PENDING]')+')');
  assert.equal(orders.at(2).product,'top15');assert.equal(orders.at(2).expectedAmountMinor,500);
  assert.equal(orders.at(2).acceptedTermsVersion,'test-terms-v1');
  assert.equal(await evaluate(scopeText(panel,'TOP 15 · Active until')),false,'pending bank order never activates the listing');
  await evaluate('sessionStorage.setItem("mb_event_order",'+JSON.stringify(JSON.stringify({orderId:topId,listingId:hallId}))+')');
  await cdp('Page.navigate',{url:origin+'/?event_order='+topId});
  await wait('document.querySelector('+JSON.stringify(panel+' [data-event-order-state=PENDING]')+')');
  await textButton(panel,'Check payment');
  await wait(scopeText(panel,'TOP 15 · Active until'));
  assert.equal(await evaluate('new URLSearchParams(location.search).has("event_order")'),false,'completed receipt clears return marker');
  const stored=await evaluate('JSON.stringify([...Object.keys(localStorage),...Object.keys(sessionStorage)].map(k=>[k,localStorage.getItem(k),sessionStorage.getItem(k)]))');
  assert.ok(!/fixture-password-strong|fixture-post-verification-proof|Synthetic Events Business/.test(stored),'registration secrets never persisted');
  await pause(100);
  for(const kind of ['hall','organizer']){
    for(const detail of ['1','2','3'])assert.ok(growthRecords.some(row=>row.event===(kind==='hall'?'apartment':'holiday_home')+'_registration_step'&&row.detail===detail),'missing category step '+kind+detail);
    for(const event of ['registration_submit','registration_success'])assert.ok(growthRecords.some(row=>row.event===(kind==='hall'?'apartment':'holiday_home')+'_'+event),'missing category registration '+kind+'_'+event);
  }
  for(const event of ['apartment_registration_purchase','apartment_top15_submit'])assert.ok(growthRecords.some(row=>row.event===event),'missing commerce telemetry '+event);
  assert.ok(growthRecords.every(row=>Object.keys(row).every(k=>['id','event','city','profession','detail'].includes(k))));
  // Explicit quick actions preserve approved status and paid entitlement.
  await textButton(dashboard+' article:first-of-type','Calendar and price');
  await wait('document.querySelector("[name=rental-nightly]")');
  await set('[name=rental-nightly]','135');await set('[name=rental-oneTimeFee]','12');await set('[name=rental-deposit]','50');
  await textButton(dashboard,'Save');
  await wait('!document.querySelector("[name=rental-nightly]")&&'+scopeText(dashboard,'Published'));
  assert.equal(saved[0].status,'APPROVED');assert.equal(saved[0].rentalDetails.nightlyMinor,13500);assert.equal(saved[0].rentalDetails.oneTimeFeeMinor,1200);
  await textButton(dashboard+' article:first-of-type','Hide listing');await wait(scopeText(dashboard,'Existing TOP 15 time continues to run.'));
  await click(dashboard+' input[name=confirmed]');await textButton(dashboard,'Save');
  await wait(scopeText(dashboard,'Hidden from public search'));assert.equal(saved[0].ownerHidden,true);
  await textButton(dashboard+' article:first-of-type','Show listing');await click(dashboard+' input[name=confirmed]');await textButton(dashboard,'Save');
  await wait(scopeText(dashboard,'Hide listing'));assert.equal(saved[0].ownerHidden,false);
  registered=false;await cdp('Page.navigate',{url:origin});await wait('document.querySelector('+JSON.stringify(home)+')');await click(home);await wait(scopeText('.mb-event-directory','Host dashboard'));await textButton('.mb-event-directory','Host dashboard');
  await wait(scopeText(dashboard,'Approved, not publicly visible'));assert.equal(await evaluate(scopeText(dashboard+' article:first-of-type','Published')),false);
  registered=true;await cdp('Page.navigate',{url:origin});await wait('document.querySelector('+JSON.stringify(home)+')');await click(home);await wait(scopeText('.mb-event-directory','Host dashboard'));await textButton('.mb-event-directory','Host dashboard');await wait(scopeText(dashboard,'Published'));
  console.log('PASS owner distinguishes approved but inactive listing from actual publication.');
  await textButton(dashboard,'Edit contact details');await wait('document.querySelector("[name=businessName]")');await set('[name=businessName]','Updated test host');await set('[name=phone]','+995555010599');await click(dashboard+' input[name=consent]');await textButton(dashboard,'Save');
  await wait(scopeText(dashboard,'Updated test host'));assert.ok(saved.every(row=>row.businessName==='Updated test host'&&row.phone==='+995555010599'));
  saved=[...saved,...Array.from({length:12},(_,i)=>({...saved[1],id:'50000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),title:'Extra rental '+(i+1),status:'DRAFT'}))];
  await cdp('Page.reload');await wait('document.querySelector('+JSON.stringify(home)+')');await click(home);await wait(scopeText('.mb-event-directory','Host dashboard'));await textButton('.mb-event-directory','Host dashboard');await wait(scopeText(dashboard,'Properties: 14'));
  assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(dashboard+' article')+').length'),12);
  await textButton(dashboard,'Next page');await wait(scopeText(dashboard,'Extra rental 12'));assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(dashboard+' article')+').length'),2);
  await textButton(dashboard,'Previous page');await wait(scopeText(dashboard,'Fixture Owner Hall Updated'));
  console.log('PASS owner calendar, fee/deposit, reversible visibility, contact consent, and pagination browser flow.');
  // Independent signup paths: apartment alone (SMS on) and cottage alone
  // (SMS off). Do not infer correctness from the combined signup path.
  const registerButton=reg+' button[type=submit]';
  for(const kind of ['hall','organizer']){
    signedIn=false;verified=false;registerBody=undefined;saved=[];registered=false;topActive=false;
    await cdp('Page.navigate',{url:origin});await wait('document.querySelector('+JSON.stringify(home)+')');
    await click(home);await wait(scopeText('.mb-event-directory','List your property'));
    await textButton('.mb-event-directory','List your property');await wait('document.querySelector('+JSON.stringify(reg)+')');
    assert.equal(await evaluate('document.querySelector('+JSON.stringify(registerButton)+').disabled'),true,'type must be selected explicitly');
    const growthStart=growthRecords.length;
    await pause(100);
    assert.ok(!growthRecords.slice(growthStart).some(row=>row.event==='apartment_registration_step'||row.event==='holiday_home_registration_step'),'viewing the type chooser alone never starts an unrelated category funnel');
    await click(reg+' [value="'+kind+'"]');
    await set(field('businessName'),'Single test host');await set(field('contactPhone'),'555010599');
    await textButton(reg,'Continue');await wait('document.querySelector('+JSON.stringify(field(kind+'-title'))+')');
    await set(field(kind+'-title'),'Single '+kind+' listing');await set(field(kind+'-city'),'kutaisi');
    await set(field(kind+'-address'),'Fixture address');await set(field(kind+'-capacity'),'4');await set(field(kind+'-description'),'A rental for holidays');
    await fillRental();await assertUploadButton('Upload photos');
    if(kind==='hall'){
      // Region and location mismatch is blocked before the account step.
      await set(field('rental-mapsUrl'),'https://www.google.com/maps?q=51.50,-0.12');
      await textButton(reg,'Continue');await wait(scopeText(reg,'Check that region and coordinates match'));
      assert.equal(await evaluate('document.querySelector('+JSON.stringify(field('accountPhone'))+')'),null);
      // Emulate a GPS fix in Kutaisi; no real device location is involved.
      await cdp('Browser.grantPermissions',{origin,permissions:['geolocation']});
      await cdp('Emulation.setGeolocationOverride',{latitude:42.26,longitude:42.72,accuracy:20});
      await textButton(reg,'Use my current location');
      await wait('document.querySelector('+JSON.stringify(field('rental-latitude'))+')?.value==="42.26"');
      assert.equal(await evaluate('document.querySelector('+JSON.stringify(field('rental-longitude'))+').value'),'42.72');
    }
    await textButton(reg,'Continue');await wait('document.querySelector('+JSON.stringify(field('accountPhone'))+')');
    await wait(scopeText(reg,'confirm activation. This step is required even on a free plan.'));
    await wait(scopeText(reg,'At least 12 characters.'));
    await set(field('accountPhone'),'555010500');await set(field('password'),'fixture-password-strong');await set(field('confirmation'),'fixture-password-wrong');
    if(kind==='hall'){
      await wait(scopeText(reg,'Send SMS code'));await textButton(reg,'Send SMS code');await wait('document.querySelector('+JSON.stringify(reg+' input[autocomplete="one-time-code"]')+')');
      await set(reg+' input[autocomplete="one-time-code"]','123456');await textButton(reg,'Verify code');await wait(scopeText(reg,'Phone number verified'));assert.equal(smsRequests.at(-1).purpose,'event-hall');
    }else{
      await wait(scopeText(reg,'30,00'));assert.equal(await evaluate(scopeText(reg,'Send SMS code')),false);
    }
    assert.equal(await evaluate('document.querySelector('+JSON.stringify(registerButton)+').disabled'),true,'explicit publication consent is required in both individual paths');
    await click(reg+' input[type="checkbox"]');await textButton(reg,'Register');await wait(scopeText(reg,'Passwords do not match.'));
    assert.equal(registerBody,undefined,'mismatched password never reaches API');
    await set(field('confirmation'),'fixture-password-strong');await textButton(reg,'Register');
    await wait(scopeText(dashboard,'Single '+kind+' listing'));await wait(scopeText(dashboard,'only after registration activation and administrator approval'));
    assert.equal(registerBody.listings.length,1);assert.equal(registerBody.listings[0].kind,kind);assert.equal(registerBody.publicationConsent,true);
    assert.equal(registerBody.listings[0].rentalDetails.latitude,42.26);
    assert.equal(registerBody.registrationSmsProof,kind==='hall'?'fixture-post-verification-proof':undefined);
    await pause(100);
    const events=growthRecords.slice(growthStart);
    assert.ok(!events.some(row=>row.event===(kind==='hall'?'holiday_home_registration_step':'apartment_registration_step')),'single category must not count registration steps in the other category');
    assert.equal(await evaluate('document.querySelectorAll('+JSON.stringify(dashboard+' article[data-event-status=DRAFT]')+').length'),1);
    console.log('PASS individual '+kind+' signup, '+(kind==='hall'?'correct scoped SMS + simulated GPS':'SMS disabled')+', invalid input/consent gates and activation guidance.');
  }
  // Cottage signup quoted a positive registration fee. It is never active
  // until a separate paid order is confirmed; cancel and consent gates are explicit.
  await textButton(dashboard+' article:first-of-type','Registration and paid placement');
  await wait(scopeText(panel,'Activate registration'));
  assert.equal(await evaluate(scopeText(panel,'Registration active')),false);
  await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(panel+' button')+')).find(x=>x.textContent.startsWith("Activate registration")).click()');
  await wait('document.querySelector('+JSON.stringify(panel+' form input[type=checkbox]')+')');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(panel+' form button[type=submit]')+').disabled'),true);
  const orderCount=orders.length;await textButton(panel,'Cancel');assert.equal(orders.length,orderCount);
  await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(panel+' button')+')).find(x=>x.textContent.startsWith("Activate registration")).click()');
  await click(panel+' form input[type=checkbox]');await textButton(panel,'Continue to payment');
  await wait('document.querySelector('+JSON.stringify(panel+' [data-event-order-state=PENDING]')+')');
  assert.equal(orders.at(-1).product,'registration');assert.equal(orders.at(-1).expectedAmountMinor,3000);assert.equal(orders.at(-1).acceptedTermsVersion,'test-terms-v1');
  assert.equal(await evaluate(scopeText(panel,'Registration active')),false,'pending bank receipt never activates registration');
  await textButton(panel,'Check payment');await wait(scopeText(panel,'Registration active'));assert.equal(organizerRegistered,true);
  assert.equal(saved[0].status,'DRAFT','verified payment is not administrator approval');
  console.log('PASS paid cottage registration: quote, cancel, consent, pending and verified receipt; publication still requires approval.');
  // Host-only assistant is visible and sends questions to the owner endpoint,
  // retaining a bounded conversational history on follow-up.
  const hostAssistant=dashboard+' [data-rental-assistant=true]';
  await wait('document.querySelector('+JSON.stringify(hostAssistant)+')');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(hostAssistant+' button[aria-expanded]')+').getAttribute("aria-expanded")'),'false');
  await textButton(hostAssistant,'Chat with Jarvis');await set(hostAssistant+' textarea','Is my cottage registration active?');await textButton(hostAssistant,'Send');
  await wait(scopeText(hostAssistant,'Your cottage registration is active.'));
  assert.equal(hostChats[0].message,'Is my cottage registration active?');
  await set(hostAssistant+' textarea','Does that change my listing approval?');await textButton(hostAssistant,'Send');
  await wait(scopeText(hostAssistant,'The verified registration remains active'));
  assert.equal(hostChats[1].message,'Does that change my listing approval?');
  assert.deepEqual(hostChats[1].history,[{role:'user',content:'Is my cottage registration active?'},{role:'assistant',content:'Your cottage registration is active.'}]);
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(hostAssistant+' textarea')+').value'),'');
  await textButton(hostAssistant,'Chat with Jarvis');
  console.log('PASS rental owner Jarvis mount, authorized route, prompt + follow-up history, response and close.');
  // A host initially registered as a cottage owner adds their first apartment
  // and then another apartment. Only the new category needs fresh scoped SMS.
  for(const firstKind of [true,false]){
    await textButton(dashboard,'Add an apartment');await wait('document.querySelector("[name=hall-title]")');
    const title='Added apartment '+(firstKind?'1':'2');
    for(const [name,value] of Object.entries({'hall-title':title,'hall-city':'kutaisi','hall-address':'Fixture street','hall-capacity':'4','hall-description':'Family vacation apartment','rental-region':'imereti','rental-settlement':'Kutaisi','rental-mapsUrl':'https://www.google.com/maps?q=42.26,42.72','rental-nightly':'85','rental-openFrom':'2030-01-01','rental-openUntil':'2030-12-31'}))await set(dashboard+' [name="'+name+'"]',value);
    await click(dashboard+' [name=publicationConsent]');
    if(firstKind){
      await wait(scopeText(dashboard,'Send SMS code'));assert.equal(await evaluate('document.querySelector('+JSON.stringify(dashboard+' button[type=submit]')+').disabled'),true);
      await textButton(dashboard,'Send SMS code');await wait('document.querySelector('+JSON.stringify(dashboard+' input[autocomplete="one-time-code"]')+')');
      await set(dashboard+' input[autocomplete="one-time-code"]','123456');await textButton(dashboard,'Verify code');await wait(scopeText(dashboard,'Phone number verified'));
      assert.equal(smsRequests.at(-1).purpose,'event-hall');
    }else assert.equal(await evaluate(scopeText(dashboard,'Send SMS code')),false);
    await textButton(dashboard,'Save');await wait(scopeText(dashboard,title));
    assert.equal(createdListings.at(-1).kind,'hall');assert.equal(createdListings.at(-1).registrationSmsProof,firstKind?'fixture-post-verification-proof':undefined);
    assert.equal(createdListings.at(-1).phone,'+995555010599');
  }
  assert.notEqual(createdListings[0].idempotencyKey,createdListings[1].idempotencyKey,'separate intentional listings receive different request IDs');
  console.log('PASS owner adds first and repeat property in another kind, correct per-kind SMS requirement, own contact and separate creation IDs.');
  assert.deepEqual(errors,[]);
  console.log('Event owner browser checked: dual service registration, scoped SMS, distinct public/account phones, edits return to DRAFT, campaign expiry requires a fresh price and explicit consent, pending→verified payment, shared host square logo pick/validation/preview/removal, no credential persistence.');
}finally{
  ws?.close();
  if(chrome&&chrome.exitCode===null){
    chrome.kill('SIGKILL');
    await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),pause(1000)]);
  }
  await vite.close();
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
