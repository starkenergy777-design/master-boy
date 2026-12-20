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
 const {eventRegistrationJson}=await import('../server/events/owner.ts');
 const app=express();
 app.post('/api/v1/auth/event-owner/register',eventRegistrationJson);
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
  accountPhone:'+995555010612',password:'synthetic-event-password',listings:[{
   kind:'hall',cityIds:[city],businessName:'Synthetic Hall',title:'Synthetic Poti function room',address:'Test road',capacity:80,phone:'+995555010613'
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
 const publicResults=await req('/events/listings?kind=hall&cityId='+city);
 assert.equal(publicResults.promoted[0].id,id);
 const overview=(await req('/events/admin/overview/hall?days=7',{token:staffToken})).cities.find(row=>row.cityId===city);
 assert.equal(overview.top15Active,1);assert.equal(overview.top15Free,1);assert.equal(overview.slotsRemaining,14);
 assert.equal(Object.hasOwn(overview,'financial'),false);
 const full=(await req('/events/admin/overview/hall',{token:superToken})).cities.find(row=>row.cityId===city);
 assert.equal(full.financial.netMinor,0);
 assert.equal((await req('/events/admin/overview/organizer',{token:superToken})).cities.find(row=>row.cityId===city).top15Active,0);
 console.log('PASS actual event routes: owner signup, approval, separate staff access, free TOP15 claim/public listing, scoped counts and Super Admin-only finance.');
 const {eventLogo,otherEventLogo,nonSquareEventLogo}=await import('../server/events/logo-test-fixtures.ts');
 const organizer={kind:'organizer',cityIds:[city],businessName:'Synthetic Organization',title:'Synthetic event planners',phone:'+995555010617'};
 const reg={accountPhone:'+995555010616',password:'synthetic-organizer-password'};
 await req('/auth/event-owner/register',{method:'POST',status:400,json:{...reg,listings:[{...organizer,logo:nonSquareEventLogo}]}});
 const registered=await req('/auth/event-owner/register',{method:'POST',status:201,json:{...reg,listings:[{...organizer,logo:eventLogo}]}});
 const orgToken=registered.sessionToken,org=registered.listings[0],orgRoute='/events/me/listings/'+org.id;
 const logoPath='/events/listings/'+org.id+'/logo',logoBytes=(s)=>Buffer.from(s.split(',')[1],'base64');
 const getLogo=()=>fetch(origin+logoPath);
 assert.equal((await getLogo()).status,404,'a draft logo is not public');
 assert.equal((await fetch(origin+'/events/listings/'+id+'/logo')).status,404,'halls have no logo endpoint response');
 const ownerPage=await req('/events/me',{token:orgToken});
 assert.equal(ownerPage.listings[0].logo,eventLogo);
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
  listings:[{...organizer,cityIds:[city,'city-batumi'],businessName:'Organizer full gallery',phone:'+995555010618',description:'Test',photos}]};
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
 console.log('PASS organizer browser session with two cities and eight 100 KB gallery photos.');
}finally{
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 storage.pool=null;await pg.close();
}
