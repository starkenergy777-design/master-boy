import {spawn} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'vite';

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const profile=await mkdtemp(path.join(tmpdir(),'master-boy-events-'));
const cities=['kutaisi','batumi'].map(id=>({id,name:id,isActive:true,lat:0,lng:0}));
const record=(id,kind,cityIds,extra={})=>({
  id,kind,cityIds,businessName:'Test Business',title:'Fixture '+id.replace('-', ' '),description:'Sample listing only.',
  phone:'+995 555 010 500',capacity:5,address:'Test Address',rentalDetails:{region:'imereti',settlement:'Kutaisi',latitude:42.26,longitude:42.72,nightlyMinor:12500,openFrom:'2030-01-01',openUntil:'2030-12-31',blockedDates:[]},eventTypes:['Conference'],services:['Projector'],photos:[],...extra,
});
const photo=(suffix)=>'/api/v1/photos/00000000-0000-0000-0000-00000000000'+suffix;
const logo='/api/v1/events/listings/Organizer/logo';
const logoFixture=Buffer.from('UklGRioAAABXRUJQVlA4TB0AAAAv/8A/EA8wi+MyV/Mf8BAIEP6nXRDR/yRf3E/yBQA=','base64');
const listings=[
  record('Hall','hall',['kutaisi'],{capacity:75,address:'Test Address',catering:true,photos:[photo('1'),photo('2'),photo('3')]}),
  record('Second-Hall','hall',['kutaisi']),
  record('Organizer','organizer',['kutaisi','batumi'],{description:'A long, local organizer description. '.repeat(60),logoUrl:logo}),
  record('Organizer-Next','organizer',['batumi'],{description:'A second public organizer. '.repeat(80)}),

];
let enabled=false, fail=0, listingDelay=0, badCities=false, badListings=false, partialPage=false, firstPageReads=0;
const cursorToken='fixture cursor +/';
let cursorMode=false, unpublishPrevious=false;
const cursorRequests=[];
const growthRecords=[];
const rentalQueries=[];
let localeMode=false, showFeatured=false;
const localized={
  ka:{
    city:'ახალქალაქი — სამცხე-ჯავახეთი',place:'საქართველო',capacity:'1 სტუმარი',
    title:'სამცხე-ჯავახეთის მთიანი მხარის საკონფერენციო დარბაზი «მზიანი ეზო»',
    business:'ახალქალაქის კულტურისა და საზოგადოებრივი ბინები დასასვენებლადს ცენტრი',
    address:'შოთა რუსთაველის ქუჩა № 22 & პირველი შესასვლელი',
    description:'პირველი სართული · სტუმრების შეხვედრა\nმეორე დარბაზი — კულტურული ბინები დასასვენებლად',
    photo:'ფოტო 2, სულ 2',
  },
  ru:{
    city:'Ахалкалаки — Самцхе-Джавахети',place:'Грузия',capacity:'1 чел.',
    title:'Конференц-зал «Солнечный двор» в культурном центре Самцхе-Джавахети',
    business:'Ахалкалакский центр культурных и общественных мероприятий имени Шота Руставели',
    address:'Улица Шота Руставели, № 22 & первый вход',
    description:'Первый этаж · Приём гостей\nВторой зал — культурные мероприятия',
    photo:'Фото 2 из 2',
  },
  en:{
    city:'Akhalkalaki — Samtskhe-Javakheti',place:'Georgia',capacity:'1 guest',
    title:'Samtskhe–Javakheti Conference Hall “Sunny Courtyard” & Cultural Events Centre',
    business:'Shota Rustaveli Cultural and Community Events Centre of Akhalkalaki',
    address:'22 Shota Rustaveli Street & first entrance',
    description:'First floor · Guest reception\nSecond hall — cultural events',
    photo:'Photo 2 of 2',
  },
};
const localeQueries=[];
const rentalChatBodies=[];

const mock={name:'events-browser-fixtures',configureServer(vite){
  vite.middlewares.use((req,res,next)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(!url.pathname.startsWith('/api/v1/'))return next();
    const language=String(req.headers['accept-language']??'ka').split('-')[0];
    const local=localized[language]??localized.ka;
    const json=(body,status=200)=>{
      if(res.destroyed)return;
      res.statusCode=status;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    switch(url.pathname){
      case '/api/v1/public/growth-event': {
        const pieces=[];req.on('data',x=>pieces.push(x));req.on('end',()=>{
          growthRecords.push(JSON.parse(Buffer.concat(pieces).toString()));
          res.statusCode=204;res.end();
        });return;
      }
      case '/api/v1/public/jarvis/session':return json({quota:{limit:4,remaining:4,resetAt:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString()}});
      case '/api/v1/public/jarvis/chat': {
        const pieces=[];req.on('data',x=>pieces.push(x));req.on('end',()=>{
          rentalChatBodies.push(JSON.parse(Buffer.concat(pieces).toString()));
          json({name:'jarvis',avatar:'/images/jarvis-avatar.png',message:'Synthetic matching apartment in Kutaisi',expiresAt:new Date(Date.now()+300000).toISOString(),quota:{limit:4,remaining:3,resetAt:new Date(Date.now()+86400000).toISOString(),serverNow:new Date().toISOString()}});
        });return;
      }
      case '/api/v1/events/availability':return json({enabled});
      case '/api/v1/restaurants/availability':return json({enabled:false});
      case '/api/v1/cities':
        if(localeMode)return setTimeout(()=>json([...cities,{id:'akhalkalaki',name:local.city,isActive:true,lat:0,lng:0}]),1200);
        return json(badCities?{cities}:cities);
      case logo: res.setHeader('Content-Type','image/webp');return res.end(logoFixture);
      case photo('1'):
      case photo('3'):
        res.setHeader('Content-Type','image/svg+xml');
        return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50" fill="teal"/></svg>');
      case photo('4'):
        res.setHeader('Content-Type','image/png');
        return res.end('This fixture is a corrupted image body.');
      case photo('2'):return json({code:'FIXTURE_PHOTO_UNAVAILABLE'},404);
      case '/api/v1/events/listings':{
        if(badListings)return json({listings:{},hasMore:false});
        if(fail>0){fail--;return json({code:'FIXTURE_UNAVAILABLE'},503);}
        const kind=url.searchParams.get('kind'),place=url.searchParams.get('cityId');
        rentalQueries.push(Object.fromEntries(url.searchParams));
        if(localeMode){
          localeQueries.push({language,place});
          return json({listings:kind==='hall'&&(!place||place==='akhalkalaki')?[record('Locale','hall',['akhalkalaki'],{
            businessName:local.business,title:local.title,address:local.address,description:local.description,
            capacity:1,phone:'+995 (32) 201-23-45',photos:[photo('1'),photo('4'),photo('3')],
          })]:[],hasMore:false,nextCursor:null});
        }
        const rows=listings.filter(item=>item.kind===kind&&(!place||item.cityIds.includes(place)));
        const offset=Number(url.searchParams.get('offset'));
        if(showFeatured&&kind==='hall'){
          const page=rows.slice(offset,offset+1);
          return json({listings:page,hasMore:rows.length>offset+1,
            ...(place==='kutaisi'&&offset===0&&rows.length?{promoted:[{...rows[0],colorHighlighted:true}]}:{})});
        }
        if(cursorMode&&kind==='hall'){
          const after=url.searchParams.get('after');
          cursorRequests.push({after,offset:url.searchParams.get('offset')});
          const visible=unpublishPrevious?rows.slice(1):rows;
          // In this fixture the stable position follows the first record even
          // after that record stops appearing in the live results.
          const ordered=after===cursorToken?visible.filter(row=>row.id!=='Hall'):visible.slice(offset);
          const hasMore=ordered.length>1;
          return json({listings:ordered.slice(0,1),hasMore,nextCursor:hasMore?cursorToken:null});
        }
        if(!offset)firstPageReads++;
        if(partialPage&&kind==='hall'){
          if(!offset)return json({listings:[{...rows[0],eventTypes:null},null,rows[0]],hasMore:true});
          if(offset===3)return json({listings:[{...rows[1],services:[false,null,'Projector']}],hasMore:false});
          return json({listings:[],hasMore:false});
        }
        const result=rows.slice(offset,offset+1),hasMore=rows.length>offset+1;
        if(listingDelay&&kind==='hall')return setTimeout(()=>json({listings:result,hasMore}),listingDelay);
        return json({listings:result,hasMore});
      }
      case '/api/v1/professions':return json([]);
      default:return json({});
    }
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
  const focus=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').focus()');
  const enter=async()=>{
    await cdp('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:String.fromCharCode(13),unmodifiedText:String.fromCharCode(13)});
    await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  };
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  const fillCity=cityId=>evaluate("(()=>{const select=document.querySelector('.mb-event-city select');select.value="+JSON.stringify(cityId)+";select.dispatchEvent(new Event('change',{bubbles:true}));})()");
  const root='document.querySelector(".mb-event-directory")';
  const has=text=>root+'?.innerText.includes('+JSON.stringify(text)+')';
  const contrasts=selectors=>evaluate('(()=>{const root='+root+',selectors='+JSON.stringify(selectors)+';'+
    'const light=value=>{const rgb=value.match(/[0-9.]+/g)?.slice(0,3).map(Number);if(!rgb||rgb.length!==3)return NaN;return rgb.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);};'+
    'return selectors.map(selector=>{const e=root.querySelector(selector);if(!e)return {selector,ratio:0};let bg=e;while(bg&&getComputedStyle(bg).backgroundColor==="rgba(0, 0, 0, 0)")bg=bg.parentElement;const foreground=getComputedStyle(e).color,background=bg&&getComputedStyle(bg).backgroundColor,a=light(foreground),b=background?light(background):NaN;return {selector,foreground,background,ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};});})()');
  const goodContrast=async selectors=>{
    const rows=await contrasts(selectors);
    assert.ok(rows.every(row=>row.ratio>=4.5),JSON.stringify(rows));
  };
  const navigate=()=>cdp('Page.navigate',{url:origin});
  const home='[data-testid="home-events"]';
  const homeEl='document.querySelector('+JSON.stringify(home)+')';
  await cdp('Network.enable');await cdp('Runtime.enable');await cdp('Page.enable');
  await cdp('Network.setBlockedURLs',{urls:['https://*/*']});
  await navigate();await wait('document.querySelector(".mb-home")');
  await pause(400);
  assert.equal(await evaluate('Boolean('+homeEl+')'),false,'feature flag off keeps homepage unchanged');
  enabled=true;
  const labels={
    ka:['ბინები დასასვენებლად','დასასვენებელი სახლები და კოტეჯები','ამ არჩევანით ბინა ვერ მოიძებნა.'],
    ru:['Жильё для отдыха','Дома и коттеджи для отдыха','По выбранным условиям квартир нет.'],
    en:['Holiday rentals','Holiday homes and cottages','No apartments match your selection.'],
  };
  for(const [lang,[title,organizerLabel,emptyLabel]] of Object.entries(labels))for(const width of [320,390,430,768,1440]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:width<500?760:900,deviceScaleFactor:1,mobile:width<500});await cdp('Emulation.setTouchEmulationEnabled',{enabled:width<500});await cdp('Emulation.setUserAgentOverride',{userAgent:width<500?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36'});
    await evaluate('localStorage.setItem("mb_lang",'+JSON.stringify(lang)+')');
    await navigate();
    await wait(homeEl+'?.textContent.trim()==='+JSON.stringify(width<500?{ka:'ბინები დასასვენებლად',ru:'Жильё для отдыха',en:'Holiday rentals'}[lang]:title));
    const before=rentalQueries.length;
    await click(home);await wait(root+'?.querySelector("option[value=kutaisi]")');
    assert.equal(rentalQueries.length,before);
    assert.equal(await evaluate(root+'.querySelectorAll("article").length'),0);
    assert.ok(await evaluate(root+'.querySelector(".mb-event-city select option").disabled'));
    await fillCity('kutaisi');await wait(has('Fixture Hall'));
    await wait(root+'?.querySelector("option[value=batumi]")');
    assert.equal(await evaluate(root+'.querySelector("h1").textContent'),title);
    assert.equal(await evaluate('document.activeElement.id'),'mb-event-directory-title');
    assert.equal(await evaluate(root+'.querySelector(".mb-event-kinds button:last-child").textContent'),organizerLabel);
    assert.equal(await evaluate(root+'.querySelector('+JSON.stringify('a[href^="tel:"]')+').getAttribute("href")'),'tel:+995555010500');
    const layout=await evaluate('(()=>{const el='+root+';return [el.clientWidth,el.scrollWidth,Array.from(el.querySelectorAll(".mb-event-kinds button"),b=>b.getBoundingClientRect().height)];})()');
    assert.ok(layout[1]<=layout[0]+1&&layout[2].every(height=>height>=44),JSON.stringify({width,lang,layout}));
    if(width<980)await goodContrast(['h1','.mb-event-header p','.mb-event-city','.mb-event-kinds button[aria-pressed="true"]','.mb-event-city select','.mb-event-primary']);
    await fillCity('batumi');await wait(has(emptyLabel));
    if(width<980)await goodContrast(['.mb-event-status[role="status"]']);
    await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
    assert.equal(await evaluate(root+'.querySelector(".mb-event-kinds button:last-child").getAttribute("aria-pressed")'),'true');
    const logoElement=root+'?.querySelector("[data-testid=organizer-card-logo]")';
    await wait(logoElement+'?.naturalWidth===256');
    assert.deepEqual(await evaluate(`(()=>{const e=${logoElement},b=e.getBoundingClientRect();return [e.naturalHeight,b.width,b.height,e.getAttribute('src')];})()`),[256,64,64,logo]);

    assert.equal(await evaluate(root+'.querySelector(".mb-event-city select").value'),'batumi');
    assert.equal(await evaluate('Boolean('+root+'.querySelector('+JSON.stringify('a[href*="google.com/maps"]')+'))'),true,'holiday homes have directions');
    await evaluate('(()=>{const a=document.querySelector(".mb-event-card a.mb-event-primary");a.addEventListener("click",e=>e.preventDefault(),{once:true});a.click();})()');

    await click('.mb-event-header-nav button:first-child');await wait('!'+root);
  }
  fail=3;
  await click(home);await wait(root+'?.querySelector("option[value=kutaisi]")');await fillCity('kutaisi');await wait(root+'?.querySelector(".mb-event-status[role=alert] button")');
  await click('.mb-event-status[role=alert] button');await wait(has('Fixture Hall'));
  const nextPhoto='.mb-event-photo-navigation button:last-child';
  const photoEl=root+'.querySelector(".mb-event-photos img")';
  await wait(photoEl+'?.naturalWidth > 0');
  await focus(nextPhoto);await enter();
  await wait(photoEl+'?.getAttribute("src")==='+JSON.stringify(photo('3')));
  await wait(photoEl+'?.naturalWidth > 0');
  assert.equal(await evaluate('document.activeElement.getAttribute("aria-label")'),'Next photo','a failed photo should not lose gallery keyboard focus');
  const more='.mb-event-directory > .mb-event-actions button';
  listingDelay=750;
  await focus(more);await enter();
  await wait(root+'?.querySelector(".mb-event-pagination [role=status]")?.textContent==="Loading results…"');
  assert.ok(await evaluate(has('Fixture Hall')),'pagination keeps the currently displayed first page');
  await wait(has('Fixture Second Hall'));
  assert.equal(await evaluate('document.activeElement.id'),'event-listing-Second-Hall','keyboard focus follows newly loaded card');
  assert.equal(await evaluate('Boolean('+root+'.querySelector('+JSON.stringify(':scope > .mb-event-actions button')+'))'),false,'last page hides Load more');
  listingDelay=800;
  await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
  const reads=firstPageReads;
  await click('.mb-event-kinds button:first-child');await wait(root+'?.querySelector(".mb-event-status[role=status]")');
  for(let i=0;i<20&&firstPageReads===reads;i++)await pause(20);
  assert.ok(firstPageReads>reads,'slow hall request reached fixture before tab switch');

  await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
  await pause(1000);assert.equal(await evaluate(has('Fixture Hall')),false,'late responses do not replace newly selected category');
  listingDelay=0;
  await click('.mb-event-header-nav button:first-child');await wait('!'+root);
  badCities=true;badListings=true;
  await click(home);await wait(has('Could not load cities.'));
  assert.equal(await evaluate(root+'.querySelectorAll("article").length'),0);
  assert.ok(await evaluate('Boolean('+root+')'),'unexpected envelopes do not crash the directory');
  badCities=false;
  await click('.mb-event-filters .mb-event-status button');
  await wait(root+'?.querySelector("option[value=kutaisi]")');
  await fillCity('kutaisi');await wait(has('Could not load results.'));
  badListings=false;partialPage=true;
  await click('.mb-event-directory > .mb-event-status button');
  await wait(has('Fixture Hall'));
  assert.equal(await evaluate(root+'.querySelectorAll("article").length'),1,'duplicate and invalid payload rows are not rendered');
  await click(more);await wait(has('Fixture Second Hall'));
  assert.ok(await evaluate(has('Projector')),'malformed optional list items are ignored');
  partialPage=false;
  // History restoration is tested in the phone's independently scrolling viewport.
  await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:760,deviceScaleFactor:1,mobile:true});
  await wait('innerWidth<=430');
  await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
  await fillCity('batumi');await wait(root+'?.querySelector(".mb-event-city select").value==="batumi"&&'+has('Fixture Organizer'));
  await click(more);await wait(has('Fixture Organizer Next'));
  const viewport='document.querySelector(".mb-screen-viewport")';
  const expectedScroll=await evaluate('(()=>{const e='+viewport+';e.scrollTop=e.scrollHeight;return e.scrollTop;})()');
  assert.ok(expectedScroll>150,'history fixture must be tall enough to test scrolling');
  await pause(100);
  await evaluate('history.back()');await wait('!'+root);
  await wait('document.activeElement?.matches('+JSON.stringify(home)+')');
  await evaluate('history.forward()');
  await wait(has('Fixture Organizer Next'));
  assert.equal(await evaluate(root+'.querySelector(".mb-event-city select").value'),'batumi','Forward restores selected city');
  assert.equal(await evaluate(root+'.querySelector(".mb-event-kinds button:last-child").getAttribute("aria-pressed")'),'true','Forward restores organizer category');
  await wait('Math.abs('+viewport+'.scrollTop-'+expectedScroll+')<=2');
  await focus('.mb-event-header-nav button:first-child');await enter();await wait('!'+root);
  await wait('document.activeElement?.matches('+JSON.stringify(home)+')');
  await enter();await wait(root+'?.querySelector("option[value=kutaisi]")');
  assert.equal(await evaluate(root+'.querySelector(".mb-event-city select").value'),'','new homepage navigation starts a fresh Events search');
  cursorMode=true;
  await click('.mb-event-header-nav button:first-child');await wait('!'+root);
  await click(home);await wait(root+'?.querySelector("option[value=kutaisi]")');await fillCity('kutaisi');await wait(has('Fixture Hall'));
  unpublishPrevious=true;
  await click(more);await wait(has('Fixture Second Hall'));
  assert.deepEqual(cursorRequests,[{after:null,offset:null},{after:cursorToken,offset:null}],
    'cursor page still finds the next visible card when previous page changes; never send an offset with a cursor');
  await evaluate('history.back()');await wait('!'+root);
  await evaluate('history.forward()');await wait(has('Fixture Second Hall'));
  assert.equal(await evaluate(has('Fixture Hall')),false,'Forward fetches fresh content rather than showing an unpublished card from history');
  assert.deepEqual(cursorRequests.at(-1),{after:null,offset:null},'history starts fresh, not from a stale cursor');
  await cdp('Emulation.setDeviceMetricsOverride',{width:320,height:760,deviceScaleFactor:1,mobile:true});
  await cdp('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'},{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate('document.documentElement.style.fontSize="200%"');
  assert.equal(await evaluate('matchMedia("(forced-colors: active)").matches'),true);
  const visual=await evaluate('(()=>{const e='+root+',active=e.querySelector(".mb-event-kinds button[aria-pressed=true]"),inactive=e.querySelector(".mb-event-kinds button[aria-pressed=false]");return [e.clientWidth,e.scrollWidth,getComputedStyle(active).textDecorationLine,getComputedStyle(inactive).textDecorationLine];})()');
  assert.ok(visual[1]<=visual[0]+1,JSON.stringify(visual));
  assert.ok(visual[2].includes('underline')&&!visual[3].includes('underline'),'pressed category uses a non-color cue in forced colors');
  await cdp('Emulation.setEmulatedMedia',{features:[]});
  localeMode=true;
  for(const [lang,local] of Object.entries(localized)){
    await evaluate('localStorage.setItem("mb_lang",'+JSON.stringify(lang)+')');
    await navigate();await wait(homeEl);await click(home);
    await wait(root+'?.querySelector("option[value=akhalkalaki]")?.textContent==='+JSON.stringify(local.city));
    await fillCity('akhalkalaki');await wait(has(local.title));
    const mapSelector='a[href*="google.com/maps"]';
    assert.equal(await evaluate('Boolean('+root+'.querySelector('+JSON.stringify(mapSelector)+'))'),true,
      'rental address includes its explicit settlement and region independently of tariff-city lookup');
    assert.ok(localeQueries.some(query=>query.language===lang&&query.place==='akhalkalaki'),'unfamiliar city id remains stable across languages');
    const content=await evaluate('(()=>{const e='+root+',a=e.querySelector('+JSON.stringify(mapSelector)+'),r=e.querySelector(".mb-event-card");return {title:r.querySelector("h2").textContent,description:r.querySelector(".mb-event-description").textContent,phone:r.querySelector("a.mb-event-primary").getAttribute("href"),directionName:a.getAttribute("aria-label"),address:new URL(a.href).searchParams.get("destination"),width:e.clientWidth,scroll:e.scrollWidth};})()');
    assert.equal(content.title,local.title);
    assert.equal(content.description,local.description);
    assert.equal(content.address,'42.26,42.72');
    assert.ok(content.directionName.includes(local.title));
    assert.equal(content.phone,'tel:+995322012345');
    assert.ok(await evaluate('Array.from('+root+'.querySelectorAll("dd")).some(e=>e.textContent==='+JSON.stringify(local.capacity)+')'));
    assert.ok(content.scroll<=content.width+1,'localized proper names and addresses fit 320px: '+JSON.stringify(content));
    await wait(photoEl+'?.naturalWidth > 0');
    await focus(nextPhoto);await enter();
    await wait(photoEl+'?.getAttribute("src")==='+JSON.stringify(photo('3')));
    assert.equal(await evaluate(root+'.querySelector(".mb-event-photo-navigation [role=status]").textContent'),local.photo);
    assert.ok(await evaluate(photoEl+'.alt.endsWith('+JSON.stringify(local.photo)+')'));
  }
  localeMode=false;showFeatured=true;
  await evaluate('localStorage.setItem("mb_lang","en")');
  await navigate();await wait(homeEl);await click(home);await wait(root+'?.querySelector("option[value=kutaisi]")');
  assert.equal(await evaluate('Boolean('+root+'?.querySelector(".mb-event-promoted"))'),false,'unselected city has no pooled featured ranking');
  await wait(root+'?.querySelector("option[value=kutaisi]")');
  await fillCity('kutaisi');await wait(root+'?.querySelector(".mb-event-promoted [data-top15-color=on]")');
  assert.equal(await evaluate(root+'.querySelectorAll("article").length'),1,'featured item is not duplicated in regular results');
  await click(more);await wait(has('Fixture Second Hall'));
  assert.equal(await evaluate(root+'.querySelectorAll("article").length'),2,'featured dedup does not alter normal paging');
  await evaluate('(()=>{const a=document.querySelector(".mb-event-card a.mb-event-primary");a.addEventListener("click",e=>e.preventDefault(),{once:true});a.click();})()');await pause(100);
  // The public rental directory has only the simple city selector, existing property-type buttons, and the existing Jarvis chat.
  assert.equal(await evaluate('document.querySelectorAll(".mb-event-filters form, .mb-event-filters input").length'),0,'no advanced search form or inputs');
  assert.equal(await evaluate('document.querySelectorAll(".mb-event-filters select").length'),1,'one city selector');
  assert.ok(rentalQueries.every(q=>q.cityId&&q.kind&&Object.keys(q).every(k=>['kind','cityId','after','offset'].includes(k))),'ordinary search sends no advanced filters');
  await click('.mb-event-filters .mb-jarvis-launcher');
  const rentalDialog='.mb-public-jarvis-dialog[open]';
  await wait('document.querySelector('+JSON.stringify(rentalDialog+' textarea')+')&&!document.querySelector('+JSON.stringify(rentalDialog+' textarea')+').disabled');
  assert.ok(await evaluate('document.querySelector('+JSON.stringify(rentalDialog)+').innerText.includes("Find with Jarvis")'));
  await evaluate(`(()=>{const field=document.querySelector('${rentalDialog} textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'What is available in Kutaisi?');field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('!document.querySelector('+JSON.stringify(rentalDialog+' button[type=submit]')+').disabled');
  await click(rentalDialog+' button[type=submit]');await wait('document.querySelector('+JSON.stringify(rentalDialog)+').innerText.includes("Synthetic matching apartment in Kutaisi")');
  assert.equal(rentalChatBodies.length,1);assert.equal(rentalChatBodies[0].context,'holiday_rentals');assert.deepEqual(rentalChatBodies[0].rentalSelection,{kind:'apartment',cityId:'kutaisi'});assert.equal(rentalChatBodies[0].message,'What is available in Kutaisi?');
  await click(rentalDialog+' button[aria-label="Close chat"]');await wait('!document.querySelector('+JSON.stringify(rentalDialog)+')');
  assert.equal(await evaluate(root+'.querySelector(".mb-event-city select").value'),'kutaisi','closing Jarvis preserves city and results');
  await click('.mb-event-header-nav button:first-child');await wait('!'+root);
  await click(home);await wait(root+'?.querySelector("option[value=kutaisi]")');
  await click('.mb-event-kinds button:last-child');
  assert.equal(await evaluate(root+'.querySelectorAll("article").length'),0);
  await click('.mb-event-filters .mb-jarvis-launcher');
  await wait('document.querySelector('+JSON.stringify(rentalDialog+' textarea')+')&&!document.querySelector('+JSON.stringify(rentalDialog+' textarea')+').disabled');
  await evaluate(`(()=>{const field=document.querySelector('${rentalDialog} textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'What holiday homes are available?');field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait('!document.querySelector('+JSON.stringify(rentalDialog+' button[type=submit]')+').disabled');
  await click(rentalDialog+' button[type=submit]');await wait('document.querySelector('+JSON.stringify(rentalDialog)+').innerText.includes("Synthetic matching apartment in Kutaisi")');
  assert.deepEqual(rentalChatBodies[1].rentalSelection,{kind:'holiday_home'});
  assert.notEqual(rentalChatBodies[0].conversationId,rentalChatBodies[1].conversationId,'changed city/type must not keep an old selection context');
  await click(rentalDialog+' button[aria-label="Close chat"]');await wait('!document.querySelector('+JSON.stringify(rentalDialog)+')');
  console.log('PASS: city-only rental search and context-scoped existing Jarvis chat');
  for(const event of ['apartment_search','apartment_empty','apartment_search_error','holiday_home_search','holiday_home_call','apartment_call'])assert.ok(growthRecords.some(row=>row.event===event),'missing telemetry '+event);
  assert.ok(growthRecords.every(row=>Object.keys(row).every(k=>['id','event','city','profession','detail'].includes(k))));
  assert.deepEqual(errors,[]);
  console.log('Events browser checked: cursor after unpublish, feature flag, navigation, filtering, contact, retry, request ordering, keyboard/gallery/fallback, payload validation, Back/Forward history and scroll, mobile text contrast, localized names/maps/phones/gallery, 3 languages × 5 viewport widths.');
}finally{
  ws?.close();
  if(chrome&&chrome.exitCode===null){
    chrome.kill('SIGKILL');
    await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),pause(1000)]);
  }
  await vite.close();
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
