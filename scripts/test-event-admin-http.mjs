import {rentalFixture} from '../server/events/rental-test-fixtures.ts';
// Exercise the actual API mount and database role on loopback; no network providers or live data.
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';

for(const v of ['DATABASE_URL','SUPABASE_DB_URL','SUPABASE_DB_CA_CERT'])delete process.env[v];
Object.assign(process.env,{NODE_ENV:'test',EVENTS_DIRECTORY_ENABLED:'true',EVENTS_OWNER_ENABLED:'true'});
const {apiRouter}=await import('../server/routes.ts');
const {storage}=await import('../server/storage.ts');
const {db}=await import('../server/db.ts');
const pg=await PGlite.create();
let queue=Promise.resolve(),server;
const pool={
 async connect(){
  const before=queue;let release;queue=new Promise(r=>{release=r;});await before;
  return {query:async(sql,params)=>{const r=await pg.query(sql,params);return {...r,rowCount:r.affectedRows??r.rows.length};},release};
 },
 async query(sql,params){const c=await this.connect();try{return await c.query(sql,params);}finally{c.release();}}
};
try{
 await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
 for(const f of (await readdir(new URL('../migrations/',import.meta.url))).filter(n=>n.endsWith('.sql')&&!n.startsWith('002_')).sort()){
  await pg.exec((await readFile(new URL('../migrations/'+f,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
 }
 await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES ('city-poti','ფოთი','Поти','Poti',42,41),('city-batumi','ბათუმი','Батуми','Batumi',42,41);
   INSERT INTO users(id,phone,password_hash,roles) VALUES
     ('fixture-super','+995555010600','fixture',ARRAY['SUPER_ADMIN']::user_role[]),
     ('fixture-staff','+995555010601','fixture',ARRAY['ADMIN']::user_role[]);`);
 await pg.exec('SET ROLE masterboy_app');
 storage.pool=pool;
 db.users.clear();db.sessions.clear();
 for(const [id,role,phone] of [['fixture-super','SUPER_ADMIN','+995555010600'],['fixture-staff','ADMIN','+995555010601']]){
  db.users.set(id,{id,roles:[role],phone,status:'ACTIVE',password:'fixture',createdAt:new Date().toISOString()});
  db.sessions.set(id,{userId:id,createdAt:Date.now()});
 }
 const {eventRegistrationJson,rentalListingJson}=await import('../server/events/owner.ts');
 const app=express();
 app.post('/api/v1/auth/event-owner/register',eventRegistrationJson);
 app.post('/api/v1/events/admin/listings',rentalListingJson);
 app.post('/api/v1/events/me/listings',rentalListingJson);
 app.patch('/api/v1/events/me/listings/:id',rentalListingJson);
 app.use(express.json({limit:'1mb'}));app.use('/api/v1',apiRouter);
 await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
 const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
 async function req(path,{method='GET',token,json,status=200}={}){
  const r=await fetch(origin+path,{method,redirect:'manual',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(json?{'Content-Type':'application/json'}:{})},body:json?JSON.stringify(json):undefined});
  const t=await r.text();assert.equal(r.status,status,path+': '+t);
  return t.startsWith('{')?JSON.parse(t):null;
 }
 const superToken='fixture-super',staffToken='fixture-staff',city='city-poti';
 assert.deepEqual(await req('/events/owner/availability'),{enabled:true});
 await req('/events/admin/overview/hall',{token:staffToken,status:403});
 await req('/events/admin/overview/hall',{status:401});
 await req('/events/admin/campaigns/hall',{token:staffToken,status:403});
 const settings=await req('/events/admin/settings/hall',{token:superToken});
 const {revision}=settings.settings;
 await req('/events/admin/settings/hall/staff/'+staffToken,{method:'PUT',token:superToken,json:{enabled:true,revision}});
 assert.deepEqual(await req('/events/admin/access',{token:staffToken}),{kinds:['hall']});
 await req('/events/admin/overview/organizer',{token:staffToken,status:403});
 const revised=await req('/events/admin/settings/hall',{token:superToken});
 await req('/events/admin/settings/hall',{method:'PUT',token:superToken,json:{revision:revised.settings.revision,registrationFeeTetri:0,top15FeeTetri:900,defaultColorFeeTetri:0,smsEnabled:false}});
 const account=await req('/auth/event-owner/register',{method:'POST',status:201,json:{
  accountPhone:'+995555010612',publicationConsent:true,password:'synthetic-event-password',listings:[{
   kind:'hall',cityIds:[city],businessName:'Synthetic Hall',title:'Synthetic Poti function room',description:'Synthetic rental',address:'Test road',capacity:80,rentalDetails:rentalFixture,phone:'+995555010613'
  }]
 }});
 const id=account.listings[0].id,ownerToken=account.sessionToken,route='/events/owner/commerce/'+id;
 await req(route+'/orders',{method:'POST',token:ownerToken,json:{product:'registration',requestKey:randomUUID(),expectedAmountMinor:0}});
 const saved=await req('/events/admin/listings/'+id+'/status',{method:'PATCH',token:staffToken,json:{status:'APPROVED',publicationConfirmed:true,revision:1}});
 assert.equal(saved.listing.status,'APPROVED');
 const dates={startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+120000).toISOString()};
 const config={...dates,enabled:true,limit:1,revision:0};
 await req('/events/admin/campaigns/hall/'+city,{method:'PUT',token:staffToken,json:config,status:403});
 const {campaign}=await req('/events/admin/campaigns/hall/'+city,{method:'PUT',token:superToken,json:config});
 const quote=(await req(route,{token:ownerToken})).cities[0];
 assert.equal(quote.top15FeeTetri,0);
 assert.equal(quote.top15Campaign.id,campaign.id);
 assert.equal(quote.top15RegularFeeTetri,900);
 const activated=await req(route+'/orders',{method:'POST',token:ownerToken,json:{product:'top15',cityId:city,expectedAmountMinor:0,expectedCampaignId:campaign.id,requestKey:randomUUID()}});
 assert.equal(activated.state,'ACTIVE');
 assert.equal((await req('/events/admin/campaigns/hall',{token:superToken})).campaigns[0].used,1);
 assert.equal((await req('/events/admin/listings/'+id,{token:superToken})).listing.publiclyVisible,true);
 assert.equal((await req('/events/admin/listings?kind=hall',{token:staffToken})).listings.find(x=>x.id===id).publiclyVisible,true);
 assert.equal((await req('/events/me',{token:ownerToken})).listings.find(x=>x.id===id).publiclyVisible,true);
 // An approved, available listing must stop being shown when the registration entitlement expires.
 const {rows:[registrationPeriod]}=await pg.query("SELECT starts_at,expires_at FROM masterboy_events.entitlements WHERE listing_id=$1 AND product='registration'",[id]);
 await pg.query("UPDATE masterboy_events.entitlements SET starts_at=now()-interval '2 days',expires_at=now()-interval '1 day' WHERE listing_id=$1 AND product='registration'",[id]);
 try{
  assert.equal((await req('/events/admin/listings/'+id,{token:superToken})).listing.publiclyVisible,false);
  assert.equal((await req('/events/me',{token:ownerToken})).listings.find(x=>x.id===id).publiclyVisible,false);
  assert.ok(!(await req('/events/listings?kind=hall&cityId='+city)).listings.some(x=>x.id===id));
 }finally{
  await pg.query("UPDATE masterboy_events.entitlements SET starts_at=$2,expires_at=$3 WHERE listing_id=$1 AND product='registration'",[id,registrationPeriod.starts_at,registrationPeriod.expires_at]);
 }
 assert.equal((await req('/events/admin/listings/'+id,{token:superToken})).listing.publiclyVisible,true);
 const publicResults=await req('/events/listings?kind=hall&cityId='+city);
 assert.equal(publicResults.promoted[0].id,id);assert.equal(Object.hasOwn(publicResults.promoted[0],'publiclyVisible'),false);
 const overview=(await req('/events/admin/overview/hall?days=7',{token:staffToken})).cities.find(row=>row.cityId===city);
 assert.equal(overview.top15Active,1);assert.equal(overview.top15Free,1);assert.equal(overview.slotsRemaining,14);
 assert.equal(Object.hasOwn(overview,'financial'),false);
 const full=(await req('/events/admin/overview/hall',{token:superToken})).cities.find(row=>row.cityId===city);
 assert.equal(full.financial.netMinor,0);
 assert.equal((await req('/events/admin/overview/organizer',{token:superToken})).cities.find(row=>row.cityId===city).top15Active,0);
 console.log('PASS actual event routes: owner signup, approval, separate staff access, free TOP15 claim/public listing, scoped counts and Super Admin-only finance.');
 const {eventLogo,otherEventLogo,nonSquareEventLogo}=await import('../server/events/logo-test-fixtures.ts');
 const organizer={publicationConsent:true,description:'Synthetic rental',address:'Test address',capacity:8,rentalDetails:rentalFixture,kind:'organizer',cityIds:[city],businessName:'Synthetic Organization',title:'Synthetic event planners',phone:'+995555010617'};
 const reg={publicationConsent:true,accountPhone:'+995555010616',password:'synthetic-organizer-password'};
 await req('/auth/event-owner/register',{method:'POST',status:400,json:{...reg,listings:[{...organizer,logo:nonSquareEventLogo}]}});
 const registered=await req('/auth/event-owner/register',{method:'POST',status:201,json:{...reg,listings:[{...organizer,logo:eventLogo}]}});
 const orgToken=registered.sessionToken,org=registered.listings[0],orgRoute='/events/me/listings/'+org.id;
 const logoPath='/events/listings/'+org.id+'/logo',logoBytes=(s)=>Buffer.from(s.split(',')[1],'base64');
 const getLogo=()=>fetch(origin+logoPath);
 assert.equal((await getLogo()).status,404,'a draft logo is not public');
 assert.equal((await fetch(origin+'/events/listings/'+id+'/logo')).status,404,'halls have no logo endpoint response');
 const ownerPage=await req('/events/me',{token:orgToken});
 assert.equal(ownerPage.listings[0].logo,eventLogo);assert.deepEqual(ownerPage.listings[0].photos,[]);
 await req('/events/owner/commerce/'+org.id+'/orders',{method:'POST',token:orgToken,json:{product:'registration',requestKey:randomUUID(),expectedAmountMinor:0}});
 const publish=revision=>req('/events/admin/listings/'+org.id+'/status',{method:'PATCH',token:superToken,json:{status:'APPROVED',publicationConfirmed:true,revision}});
 const listed=(await publish(org.revision)).listing;
 const page=await req('/events/listings?kind=organizer&cityId='+city);
 assert.equal(page.listings[0].logo,undefined,'compressed bytes do not inflate directory responses');
 assert.equal(page.listings[0].logoUrl,'/api/v1'+logoPath);
 const publicLogo=await getLogo();
 assert.equal(publicLogo.status,200);
 assert.match(publicLogo.headers.get('Content-Type'),/^image\/webp/);
 assert.equal(publicLogo.headers.get('X-Content-Type-Options'),'nosniff');
 assert.deepEqual(Buffer.from(await publicLogo.arrayBuffer()),logoBytes(eventLogo));
 await req(orgRoute,{method:'PATCH',token:ownerToken,json:{...organizer,businessName:"Synthetic Hall",phone:"+995555010613",revision:listed.revision,logo:otherEventLogo},status:404});
 const edit=(await req(orgRoute,{method:'PATCH',token:orgToken,json:{...organizer,revision:listed.revision,logo:otherEventLogo}})).listing;
 assert.equal(edit.status,'DRAFT');assert.equal((await getLogo()).status,404);
 const republished=(await publish(edit.revision)).listing;
 const replacement=await getLogo();assert.equal(replacement.status,200);
 assert.deepEqual(Buffer.from(await replacement.arrayBuffer()),logoBytes(otherEventLogo));
 await pg.query("UPDATE public.cities SET is_active=false WHERE id=$1",[city]);
 assert.equal((await getLogo()).status,404,'logos for cards with no active city are not public');
 await pg.query("UPDATE public.cities SET is_active=true WHERE id=$1",[city]);
 await pg.query("UPDATE public.users SET status='BLOCKED' WHERE phone=$1",[reg.accountPhone]);
 assert.equal((await getLogo()).status,404,'blocked owners cannot retain public logo access');
 await pg.query("UPDATE public.users SET status='ACTIVE' WHERE phone=$1",[reg.accountPhone]);
 const hidden=(await req('/events/admin/listings/'+org.id+'/status',{method:'PATCH',token:superToken,json:{status:'DRAFT',revision:republished.revision}})).listing;
 assert.equal((await getLogo()).status,404,'moderation hide immediately removes public logo access');
 const visibleAgain=(await publish(hidden.revision)).listing;
 const removed=(await req(orgRoute,{method:'PATCH',token:orgToken,json:{...organizer,revision:visibleAgain.revision,logo:null}})).listing;
 await publish(removed.revision);
 assert.equal((await getLogo()).status,404);
 assert.equal((await req('/events/listings?kind=organizer&cityId='+city)).listings[0].logoUrl,undefined);
 console.log('PASS actual organizer routes: compressed logo upload, owner authorization, draft privacy, public deferred WebP, replacement and removal.');

 // Pad the fixture's VP8 chunk to exercise the maximum wire size.
  const photos=Array.from({length:8},(_,i)=>{
    const image=Buffer.alloc(100_000);
    Buffer.from(eventLogo.split(',')[1],'base64').copy(image);
    image.writeUInt32LE(image.length-8,4);
    image.writeUInt32LE(image.length-20,16);
    image[image.length-1]=i;
    return 'data:image/webp;base64,'+image.toString('base64');
  });
 const single={accountPhone:'+995555010619',password:reg.password,publicationConsent:true,
  listings:[{...organizer,cityIds:[city],businessName:'Organizer full gallery',phone:'+995555010618',description:'Test',photos}]};
 const body=JSON.stringify(single);
 assert.ok(Buffer.byteLength(body)>1024*1024);
 const signup=await fetch(origin+'/auth/event-owner/register',{method:'POST',
  headers:{'Content-Type':'application/json','X-Master-Boy-Browser':'session-v1','Sec-Fetch-Site':'same-origin'},body});
 assert.equal(signup.status,201);
 const created=await signup.json();
 assert.equal(created.sessionEstablished,true);
 assert.equal(created.listings.length,1);
 assert.equal(created.listings[0].photos.length,8);
 assert.equal(created.listings[0].status,'DRAFT');
 console.log('PASS organizer browser session with one location and eight 100 KB gallery photos.');
 const dual={accountPhone:'+995555010625',password:reg.password,publicationConsent:true,listings:[
  {...organizer,kind:'hall',businessName:'Dual gallery host',phone:'+995555010626',photos},
  {...organizer,kind:'organizer',businessName:'Dual gallery host',phone:'+995555010626',photos}
 ]};
 const two=await fetch(origin+'/auth/event-owner/register',{method:'POST',headers:{'Content-Type':'application/json','X-Master-Boy-Browser':'session-v1','Sec-Fetch-Site':'same-origin'},body:JSON.stringify(dual)});
 assert.equal(two.status,201);assert.equal((await two.json()).listings.length,2);
 console.log('PASS simultaneous two rental galleries, no enlargement of the global API body limit.');

 // Exact regressions for the critical audit. Synthetic local data only.
 const probe=async(path,method,token,json)=>{
   const r=await fetch(origin+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json'},body:JSON.stringify(json)});
   const t=await r.text();let b=null;try{b=JSON.parse(t)}catch{}return {status:r.status,body:b};
 };
 const noConsent=await probe('/auth/event-owner/register','POST',null,{accountPhone:'+995555010637',password:'synthetic-probe-password',publicationConsent:false,listings:[{...organizer,businessName:'No consent probe',phone:'+995555010638'}]});
 assert.equal(noConsent.status,400);assert.equal(noConsent.body.code,'RENTAL_PUBLICATION_CONSENT_REQUIRED');
 const absent=await probe('/auth/event-owner/register','POST',null,{accountPhone:'+995555010637',password:'synthetic-probe-password',listings:[{...organizer,businessName:'No consent probe',phone:'+995555010638'}]});
 assert.equal(absent.status,400);
 console.log('PASS repair 1: absent and declined publication consent both rejected on the server.');
 const ownerListing={...organizer,title:'Retried listing',idempotencyKey:randomUUID()};
 const c1=await probe('/events/me/listings','POST',orgToken,ownerListing);
 const c2=await probe('/events/me/listings','POST',orgToken,ownerListing);
 assert.equal(c1.status,201);assert.equal(c2.status,200);assert.equal(c1.body.listing.id,c2.body.listing.id);
 const mismatch=await probe('/events/me/listings','POST',orgToken,{...ownerListing,title:'Different content'});
 assert.equal(mismatch.status,409);assert.equal(mismatch.body.code,'EVENT_CREATE_INTENT_CONFLICT');
 const missingKey=await probe('/events/me/listings','POST',orgToken,{...ownerListing,idempotencyKey:undefined});assert.equal(missingKey.status,400);
 const forged=await probe('/events/me/listings','POST',ownerToken,{...ownerListing,businessName:'Synthetic Hall',phone:'+995555010613'});
 assert.equal(forged.status,409);
 console.log('PASS repair 2: identical owner retry replays the same listing; altered or cross-owner key cannot create or leak records.');
 const expired={...organizer,idempotencyKey:randomUUID(),title:'Expired availability probe',rentalDetails:{...rentalFixture,openFrom:'2020-01-01',openUntil:'2020-12-31',blockedDates:[]}};
 const e=await probe('/events/me/listings','POST',orgToken,expired);assert.equal(e.status,201);
 const eid=e.body.listing.id;
 assert.equal((await req('/events/admin/listings/'+eid,{token:superToken})).listing.publiclyVisible,false);
 await req('/events/admin/listings/'+eid+'/status',{method:'PATCH',token:superToken,json:{status:'APPROVED',publicationConfirmed:true,revision:e.body.listing.revision}});
 const publicList=await req('/events/listings?kind=organizer&cityId='+city);
 assert.ok(!publicList.listings.some(x=>x.id===eid));
 const expiredStaff=(await req('/events/admin/listings/'+eid,{token:superToken})).listing;
 assert.equal(expiredStaff.status,'APPROVED');assert.equal(expiredStaff.publiclyVisible,false);
 assert.equal((await req('/events/admin/listings?kind=organizer',{token:superToken})).listings.find(x=>x.id===eid).publiclyVisible,false);
 assert.equal((await req('/events/owner/commerce/'+eid,{token:orgToken})).placementAvailable,false);
 const ec=await probe('/events/owner/commerce/'+eid+'/orders','POST',orgToken,{product:'top15',cityId:city,expectedAmountMinor:0,requestKey:randomUUID()});
 assert.equal(ec.status,409);assert.equal(ec.body.code,'RENTAL_PLACEMENT_UNAVAILABLE');
 console.log('PASS repair 3: expired public listing is hidden and its TOP15 purchase is rejected, even at zero tariff.');
 const ownerCurrent=(await req('/events/me/listings/'+id,{token:ownerToken})).listing;
 const cal=await probe('/events/me/listings/'+id+'/availability','PATCH',ownerToken,{revision:ownerCurrent.revision,openFrom:rentalFixture.openFrom,openUntil:rentalFixture.openUntil,blockedDates:['2030-03-01'],nightlyMinor:12500,oneTimeFeeMinor:1000,depositMinor:5000});
 assert.equal(cal.status,200);assert.equal(cal.body.listing.status,'APPROVED');
 const featuredAfter=await req('/events/listings?kind=hall&cityId='+city+'&from=2030-02-01&until=2030-02-03');
 assert.equal(featuredAfter.promoted.find(x=>x.id===id)?.rentalDetails.oneTimeFeeMinor,1000);
 assert.equal(featuredAfter.promoted.find(x=>x.id===id)?.rentalDetails.depositMinor,5000);
 const stale=await probe('/events/me/listings/'+id+'/availability','PATCH',ownerToken,{revision:ownerCurrent.revision,openFrom:rentalFixture.openFrom,openUntil:rentalFixture.openUntil,blockedDates:[],nightlyMinor:12500});assert.equal(stale.status,409);
 const deniedCal=await probe('/events/me/listings/'+id+'/availability','PATCH',orgToken,{revision:cal.body.listing.revision,openFrom:rentalFixture.openFrom,openUntil:rentalFixture.openUntil,blockedDates:[],nightlyMinor:12500});assert.equal(deniedCal.status,404);
 const fullEdit=await probe('/events/me/listings/'+id,'PATCH',ownerToken,{...cal.body.listing,publicationConsent:true,rentalDetails:{...cal.body.listing.rentalDetails,blockedDates:['2030-03-02']},revision:cal.body.listing.revision});
 assert.equal(fullEdit.status,200);assert.equal(fullEdit.body.listing.status,'APPROVED');
 console.log('PASS repair 4: independent calendar/price and full calendar-only edits retain approval and live TOP15, stale or foreign requests fail.');
 const move=await probe('/events/me/listings/'+id,'PATCH',ownerToken,{...fullEdit.body.listing,publicationConsent:true,cityIds:['city-batumi'],revision:fullEdit.body.listing.revision});
 assert.equal(move.status,409);assert.equal(move.body.code,'RENTAL_CITY_CHANGE_BLOCKED');
 const staffMove=await probe('/events/admin/listings','POST',superToken,{...fullEdit.body.listing,cityIds:['city-batumi'],revision:fullEdit.body.listing.revision});
 assert.equal(staffMove.status,409);assert.equal(staffMove.body.code,'RENTAL_CITY_CHANGE_BLOCKED');
 assert.ok((await req('/events/listings?kind=hall&cityId='+city)).promoted.some(x=>x.id===id));
 console.log('PASS repair 5: owner and staff cannot move an active placement to another tariff city.');
 const outside=await probe('/events/me/listings','POST',orgToken,{...ownerListing,idempotencyKey:randomUUID(),rentalDetails:{...rentalFixture,latitude:40.7128,longitude:-74.006}});
 assert.equal(outside.status,400);
 const wrongRegion=await probe('/events/me/listings','POST',orgToken,{...ownerListing,idempotencyKey:randomUUID(),rentalDetails:{...rentalFixture,region:'tbilisi'}});
 assert.equal(wrongRegion.status,400);
 console.log('PASS repair 6: foreign coordinates and mismatched Georgian regions are rejected.');
 const blank=await probe('/events/me/listings','POST',orgToken,{...ownerListing,idempotencyKey:randomUUID(),description:''});assert.equal(blank.status,400);
 console.log('PASS repair 7: empty description rejected directly at API.');
 const bpage=await req('/events/me',{token:orgToken});
 const contact=await probe('/events/me/business','PATCH',orgToken,{expectedName:bpage.business.businessName,expectedPhone:bpage.business.phone,businessName:'Updated host',phone:'+995555010699',publicationConsent:true});
 assert.equal(contact.status,200);
 const changed=(await req('/events/me/listings/'+org.id,{token:orgToken})).listing;
 assert.equal(changed.phone,'+995555010699');assert.equal(changed.businessName,'Updated host');assert.equal(changed.status,'APPROVED');
 const staleContact=await probe('/events/me/business','PATCH',orgToken,{expectedName:bpage.business.businessName,expectedPhone:bpage.business.phone,businessName:'Wrong stale host',phone:'+995555010699',publicationConsent:true});assert.equal(staleContact.status,409);
 console.log('PASS refinement contact: host edits shared name/phone atomically with consent and stale-write protection.');
 const hide=await probe('/events/me/listings/'+id+'/visibility','PATCH',ownerToken,{revision:fullEdit.body.listing.revision,hidden:true,confirmed:true});assert.equal(hide.status,200);
 assert.equal(hide.body.listing.status,'APPROVED');assert.equal(hide.body.listing.ownerHidden,true);
 assert.equal((await req('/events/admin/listings/'+id,{token:superToken})).listing.publiclyVisible,false);
 const hiddenList=await req('/events/listings?kind=hall&cityId='+city);
 assert.ok(!hiddenList.listings.some(x=>x.id===id)&&!hiddenList.promoted.some(x=>x.id===id));
 assert.equal((await req('/events/owner/commerce/'+id,{token:ownerToken})).placementAvailable,false);
 const hiddenOverview=(await req('/events/admin/overview/hall',{token:superToken})).cities.find(r=>r.cityId===city);assert.equal(hiddenOverview.top15Active,0);assert.equal(hiddenOverview.slotsRemaining,14);assert.equal(hiddenOverview.nonVisibleReserved,1);
 const restore=await probe('/events/me/listings/'+id+'/visibility','PATCH',ownerToken,{revision:hide.body.listing.revision,hidden:false,confirmed:true});assert.equal(restore.status,200);
 assert.ok((await req('/events/listings?kind=hall&cityId='+city)).promoted.some(x=>x.id===id));
 assert.equal((await req('/events/admin/listings/'+id,{token:superToken})).listing.publiclyVisible,true);
 console.log('PASS staff visibility: true only for public eligible property; draft, expired, owner-hidden false; restored true; no metadata in public response.');
 console.log('PASS refinement withdrawal: hide/show is reversible without resetting moderation or purchased duration.');
 // Stress the exact owner list endpoint with raw galleries and more than 50 legacy/test rows.
 const group=(await pg.query("SELECT id FROM masterboy_events.businesses WHERE owner_user_id=$1",[registered.user.id])).rows[0].id;
 await pg.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,description,address,capacity,event_types,services,price_text,photos,catering,rental_details,publication_consented_at)
 SELECT gen_random_uuid(),$1,'organizer',ARRAY[$2::varchar],'Synthetic gallery '||i,'Fixture','Road',4,'{}','{}','125',$3::text[],false,$4::jsonb,now() FROM generate_series(1,10) i`,[group,city,photos,JSON.stringify(rentalFixture)]);
 const result=await fetch(origin+'/events/me',{headers:{Authorization:'Bearer '+orgToken}});
 const raw=await result.text(),page0=JSON.parse(raw);
 assert.equal(result.status,200);assert.ok(Buffer.byteLength(raw)<500_000);assert.ok(page0.listings.every(x=>x.photos.length===0));
 const hasGallery=page0.listings.find(x=>x.photoCount===8);
 assert.ok(hasGallery);assert.equal((await req('/events/me/listings/'+hasGallery.id,{token:orgToken})).listing.photos.length,8);
 console.log('PASS repair 8: gallery-heavy owner list payload now '+Buffer.byteLength(raw)+' bytes; full photos only per requested listing.');
 await pg.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,description,address,capacity,event_types,services,price_text,photos,catering,rental_details,publication_consented_at)
 SELECT gen_random_uuid(),$1,'organizer',ARRAY[$2::varchar],'Synthetic extra '||i,'Fixture','Road',4,'{}','{}','125','{}',false,$3::jsonb,now() FROM generate_series(1,41) i`,[group,city,JSON.stringify(rentalFixture)]);
 const seen=new Set();let cursor=null,count=0;
 do{
   const page=await req('/events/me'+(cursor?'?after='+encodeURIComponent(cursor):''),{token:orgToken});assert.ok(page.listings.length<=12);
   for(const item of page.listings){assert.ok(!seen.has(item.id));seen.add(item.id);}
   count=page.total;cursor=page.nextCursor;assert.equal(page.hasMore,!!cursor);
 }while(cursor);
 assert.equal(seen.size,count);assert.ok(count>50);
 const cap=await probe('/events/me/listings','POST',orgToken,{...ownerListing,businessName:'Updated host',phone:'+995555010699',idempotencyKey:randomUUID()});
 assert.equal(cap.status,409);assert.equal(cap.body.code,'EVENT_LISTING_LIMIT');
 console.log('PASS repair 9: '+count+' existing listings accessible without duplication through pagination; creation cap enforced.');
}finally{
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 storage.pool=null;await pg.close();
}
