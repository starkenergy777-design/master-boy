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
  id,kind,cityIds,businessName:'Test Business',title:'Fixture '+id,description:'Sample listing only.',
  phone:'+995 555 010 500',eventTypes:['Conference'],services:['Projector'],photos:[],...extra,
});
const listings=[
  record('Hall','hall',['kutaisi'],{capacity:75,address:'Test Address',catering:true}),
  record('Second Hall','hall',['kutaisi']),
  record('Organizer','organizer',['kutaisi','batumi']),
];
let enabled=false, fail=0, listingDelay=0;
const mock={name:'events-browser-fixtures',configureServer(vite){
  vite.middlewares.use((req,res,next)=>{
    const url=new URL(req.url,'http://127.0.0.1');
    if(!url.pathname.startsWith('/api/v1/'))return next();
    const json=(body,status=200)=>{
      if(res.destroyed)return;
      res.statusCode=status;
      res.setHeader('Content-Type','application/json; charset=utf-8');
      res.end(JSON.stringify(body));
    };
    switch(url.pathname){
      case '/api/v1/events/availability':return json({enabled});
      case '/api/v1/restaurants/availability':return json({enabled:false});
      case '/api/v1/cities':return json(cities);
      case '/api/v1/events/listings':{
        if(fail>0){fail--;return json({code:'FIXTURE_UNAVAILABLE'},503);}
        const kind=url.searchParams.get('kind'),place=url.searchParams.get('cityId');
        const rows=listings.filter(item=>item.kind===kind&&(!place||item.cityIds.includes(place)));
        const offset=Number(url.searchParams.get('offset'));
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
  const click=selector=>evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
  const fillCity=cityId=>evaluate("(()=>{const select=document.querySelector('.mb-event-city select');select.value="+JSON.stringify(cityId)+";select.dispatchEvent(new Event('change',{bubbles:true}));})()");
  const root='document.querySelector(".mb-event-directory")';
  const has=text=>root+'?.innerText.includes('+JSON.stringify(text)+')';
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
    ka:['ღონისძიებები','ღონისძიების ორგანიზატორები','ამ არჩევანით დარბაზი ვერ მოიძებნა.'],
    ru:['Мероприятия','Организаторы мероприятий','По выбранным условиям залов нет.'],
    en:['Events','Event organizers','No venues match your selection.'],
  };
  for(const [lang,[title,organizerLabel,emptyLabel]] of Object.entries(labels))for(const width of [320,390,1440]){
    await cdp('Emulation.setDeviceMetricsOverride',{width,height:width<500?760:900,deviceScaleFactor:1,mobile:width<500});
    await evaluate('localStorage.setItem("mb_lang",'+JSON.stringify(lang)+')');
    await navigate();
    await wait(homeEl+'?.textContent.trim()==='+JSON.stringify(title));
    await click(home);await wait(has('Fixture Hall'));
    await wait(root+'?.querySelector("option[value=batumi]")');
    assert.equal(await evaluate(root+'.querySelector("h1").textContent'),title);
    assert.equal(await evaluate(root+'.querySelector(".mb-event-kinds button:last-child").textContent'),organizerLabel);
    assert.equal(await evaluate(root+'.querySelector('+JSON.stringify('a[href^="tel:"]')+').getAttribute("href")'),'tel:+995555010500');
    const layout=await evaluate('(()=>{const el='+root+';return [el.clientWidth,el.scrollWidth,Array.from(el.querySelectorAll(".mb-event-kinds button"),b=>b.getBoundingClientRect().height)];})()');
    assert.ok(layout[1]<=layout[0]+1&&layout[2].every(height=>height>=44),JSON.stringify({width,lang,layout}));
    await fillCity('batumi');await wait(has(emptyLabel));
    await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
    assert.equal(await evaluate(root+'.querySelector(".mb-event-kinds button:last-child").getAttribute("aria-pressed")'),'true');
    assert.equal(await evaluate(root+'.querySelector(".mb-event-city select").value'),'batumi');
    assert.equal(await evaluate('Boolean('+root+'.querySelector('+JSON.stringify('a[href*="google.com/maps"]')+'))'),false,'organizer has no venue directions');
    await click('.mb-event-header-nav button:first-child');await wait('!'+root);
  }
  fail=3;
  await click(home);await wait(root+'?.querySelector(".mb-event-status[role=alert] button")');
  await click('.mb-event-status[role=alert] button');await wait(has('Fixture Hall'));
  await click('.mb-event-directory > .mb-event-actions button');await wait(has('Fixture Second Hall'));
  assert.equal(await evaluate('Boolean('+root+'.querySelector('+JSON.stringify(':scope > .mb-event-actions button')+'))'),false,'last page hides Load more');
  listingDelay=800;
  await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
  await click('.mb-event-kinds button:first-child');await wait(root+'?.querySelector(".mb-event-status[role=status]")');
  await click('.mb-event-kinds button:last-child');await wait(has('Fixture Organizer'));
  await pause(1000);assert.equal(await evaluate(has('Fixture Hall')),false,'late responses do not replace newly selected category');
  assert.deepEqual(errors,[]);
  console.log('Events browser checked: feature flag, navigation, filtering, contact, retry, request ordering, 3 languages × 3 viewport widths.');
}finally{
  ws?.close();
  if(chrome&&chrome.exitCode===null){
    chrome.kill('SIGKILL');
    await Promise.race([new Promise(resolve=>chrome.once('exit',resolve)),pause(1000)]);
  }
  await vite.close();
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:150});
}
