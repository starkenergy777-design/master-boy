// In-memory browser and clock; no real visitor IDs, network or production writes.
import assert from 'node:assert/strict';
const {measure,setGrowthOptOut}=await import('../src/growthAnalytics.ts');
const originalNow=Date.now,originalTimeout=setTimeout,originalClearTimeout=clearTimeout,originalFetch=fetch;
let now=Date.now(),timer,statuses=[503,429,204],requests=[];
const values=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}});
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{onLine:true,userAgent:'Synthetic Chrome',platform:'Linux',maxTouchPoints:0,doNotTrack:'0'}});
globalThis.window={};window.top=window.self=window;
globalThis.document={visibilityState:'visible',referrer:''};globalThis.location={href:'http://localhost/',hostname:'localhost'};
Date.now=()=>now;
globalThis.setTimeout=(callback,delay)=>{timer={callback,delay};return 1;};
globalThis.clearTimeout=()=>{timer=null;};
globalThis.fetch=async (url,options)=>{requests.push({url,body:JSON.parse(options.body)});return new Response(null,{status:statuses.shift()??204});};
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const retry=async()=>{assert.ok(timer);const scheduled=timer;now+=scheduled.delay;timer=null;scheduled.callback();await settle();};
try{
 values.set('mb_growth_daily',JSON.stringify({day:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tbilisi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),id:'corrupt-legacy-id',source:'direct',device:'mobile'}));
 measure('holiday_home_call',{city:'abc'});measure('holiday_home_call',{city:'abc'});await settle();
 assert.equal(requests.length,1);assert.match(requests[0].body.id,/^[a-f0-9-]{36}$/);await retry();assert.equal(requests.length,2);await retry();
 assert.equal(requests.length,3);assert.deepEqual(requests.map(r=>r.body),Array(3).fill(requests[0].body));
 measure('holiday_home_call',{city:'abc'});await settle();assert.equal(requests.length,3,'accepted event is not sent again');
 statuses=[503];measure('apartment_call',{city:'abc'});await settle();assert.ok(timer);
 assert.equal(setGrowthOptOut(true),true);assert.equal(timer,null);measure('apartment_call',{city:'xyz'});await settle();assert.equal(requests.length,4);
 setGrowthOptOut(false);document.visibilityState='hidden';measure('visit');await settle();assert.equal(requests.length,4);
 document.visibilityState='visible';navigator.doNotTrack='1';measure('visit');await settle();assert.equal(requests.length,4);
 navigator.doNotTrack='0';measure('visit');await settle();assert.equal(requests.length,5);
 assert.ok(requests.every(r=>r.url==='/api/v1/public/growth-event'&&Object.keys(r.body).every(k=>['id','event','city','profession','detail'].includes(k))));
 const telemetryFetch=globalThis.fetch;
 const {api}=await import('../src/api.ts');
 const fakeOrder='12345678-0000-0000-0000-000000000000';
 globalThis.fetch=async (url,options={})=>{
   if(String(url)==='/api/v1/public/growth-event')return telemetryFetch(url,options);
   if(String(url).endsWith('/auth/restaurant/register'))return Response.json({payment:{state:'PENDING',redirectUrl:'https://test.invalid/checkout'}});
   if(String(url).includes('/auth/restaurant/registration-payment/'))return Response.json({state:'ACTIVE'});
   if(String(url).includes('/auth/craftsman/register'))return Response.json({sessionEstablished:true});
   if(String(url).endsWith('/top15/reserve'))return Response.json({status:'SUCCEEDED'});
   if(String(url).includes('/card-colors/')||String(url).endsWith('/restaurants/me/top15')||String(url).endsWith('/top15/pay'))return Response.json({state:'PENDING'});
   throw Error('Unexpected fixture route '+url);
 };
 await api.request('/auth/restaurant/register',{method:'POST',body:JSON.stringify({accountPhone:'SYNTHETIC',password:'SECRET-FIXTURE'})});
 await api.request('/auth/restaurant/registration-payment/'+fakeOrder);
 await api.request('/auth/craftsman/register',{method:'POST',body:'{}'});
 await api.reserveTop15Slot('abc','def',{amountMinor:500});await settle();
 assert.equal(requests.some(r=>r.body.event==='craft_top15_submit'),false);
 await api.reserveTop15Slot('abc','def',{amountMinor:0});await settle();
 assert.equal(requests.filter(r=>r.body.event==='craft_top15_submit').length,1);
 setGrowthOptOut(true);setGrowthOptOut(false);
 await api.request('/top15/pay',{method:'POST',body:'{}'});
 await settle();assert.equal(requests.filter(r=>r.body.event==='craft_top15_submit').length,2);
 await api.request('/restaurants/me/top15',{method:'POST',body:'{}'});
 await api.request('/card-colors/craftsman/mock/purchase',{method:'POST',body:'{}'});
 await api.request('/card-colors/restaurant/mock/purchase',{method:'POST',body:'{}'});
 await settle();
 for(const event of ['restaurant_registration_submit','restaurant_registration_checkout','restaurant_registration_success','craft_registration_submit','craft_registration_success','craft_top15_submit','restaurant_top15_submit','craft_color_submit','restaurant_color_submit'])assert.ok(requests.some(r=>r.body.event===event),'missing telemetry '+event);
 assert.ok(!JSON.stringify(requests).includes('SECRET-FIXTURE'));assert.ok(!JSON.stringify(requests).includes(fakeOrder));

 console.log('PASS: transient 503/429 retry with same daily identity, no duplicate dispatch, no tracking after withdrawal/hidden/DNT');
}finally{Date.now=originalNow;globalThis.setTimeout=originalTimeout;globalThis.clearTimeout=originalClearTimeout;globalThis.fetch=originalFetch;}
