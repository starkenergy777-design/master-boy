import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import type {AddressInfo} from 'node:net';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {createEventOwnerRouter,eventRegistrationJson} from './owner.js';
import {storage} from '../storage.js';
import {db} from '../db.js';
import {RegistrationSmsError} from '../registration-sms.js';
import {eventLogo,nonSquareEventLogo,otherEventLogo} from './logo-test-fixtures.js';

test('event owner: one account for both kinds, isolated draft access and changes, paid draft only',async()=>{
  const pg=await PGlite.create();
  await pg.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
    CREATE TYPE public.user_role AS ENUM ('CRAFTSMAN','SUPER_ADMIN');
    CREATE TABLE public.users(id varchar(64) PRIMARY KEY,phone text UNIQUE NOT NULL,password_hash text,roles public.user_role[],status text);
    CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean);
    INSERT INTO public.cities VALUES('city-test',true);`);
  for(const file of ['20261220000200_event_directory.sql','20261220000300_event_listing_revision.sql','20261220000700_event_owner_accounts.sql','20261220001300_event_organizer_logo.sql','20261220001400_event_organizer_gallery.sql']){
    await pg.exec(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));
  }
  const access=storage as unknown as {pool:unknown};
  const old=access.pool;
  access.pool={query:pg.query.bind(pg),connect:async()=>({query:pg.query.bind(pg),release(){}})};
  const app=express();
  app.post('/auth/event-owner/register',eventRegistrationJson);
  app.use(express.json({limit:'1mb'}));
  app.use(createEventOwnerRouter({enabled:()=>true,registrationFee:async()=>1900,clientIp:()=> 'fixture',rateLimit:()=>true,
    sms:{async requireProof(_p,purpose,proof){if(proof!==purpose)throw new RegistrationSmsError(428,'REGISTRATION_SMS_REQUIRED');}},
    requireAuth(req,res,next){
      const token=req.get('authorization')?.slice(7);
      const session=token&&db.sessions.get(token);
      const user=session&&db.users.get(session.userId);
      if(!user){res.sendStatus(401);return;}
      Object.assign(req,{user});next();
    },
  }));
  const server=app.listen(0,'127.0.0.1');
  await new Promise<void>(resolve=>server.once('listening',resolve));
  const url='http://127.0.0.1:'+(server.address() as AddressInfo).port;
  const request=(path:string,method='GET',body?:unknown,token?:string)=>fetch(url+path,{method,
    headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});
  const common={businessName:'Fixture business',title:'Party',cityIds:['city-test'],phone:'+995555777999'};
  const payload={accountPhone:'+995555777999',password:'synthetic-test-pass',registrationSmsProof:'event-both',
    listings:[{...common,kind:'hall',address:'Example 10',capacity:30},{...common,kind:'organizer',logo:eventLogo,photos:[otherEventLogo]}]};
  try{
    assert.equal((await request('/auth/event-owner/register','POST',{...payload,registrationSmsProof:'event-hall'})).status,428);
    assert.equal((await pg.query('SELECT id FROM public.users')).rows.length,0);
    const hallWithLogo={...payload,listings:[{...payload.listings[0],logo:eventLogo},payload.listings[1]]};
    assert.equal((await request('/auth/event-owner/register','POST',hallWithLogo)).status,400);
    const organizerBadLogo={...payload,listings:[payload.listings[0],{...payload.listings[1],logo:nonSquareEventLogo}]};
    assert.equal((await request('/auth/event-owner/register','POST',organizerBadLogo)).status,400);
    for(const invalidLogo of ['https://example.org/logo.webp','data:image/png;base64,AAAA','data:image/webp;base64,AAAA',
      'data:image/webp;base64,'+Buffer.alloc(24*1024+1).toString('base64')]){
      assert.equal((await request('/auth/event-owner/register','POST',{
        ...payload,listings:[payload.listings[0],{...payload.listings[1],logo:invalidLogo}],
      })).status,400);
    }
    assert.equal((await pg.query('SELECT id FROM public.users')).rows.length,0);
    const registered=await request('/auth/event-owner/register','POST',payload);
    assert.equal(registered.status,201);
    const result=await registered.json();
    assert.deepEqual(result.user.roles,['EVENT_OWNER']);
    assert.equal(result.listings.length,2);
    assert.ok(result.listings.every((row:{status:string})=>row.status==='DRAFT'));
    assert.equal(new Set(result.listings.map((row:{businessId:string})=>row.businessId)).size,1);
    assert.equal((await request('/events/me')).status,401);
    assert.equal((await request('/events/me','GET',undefined,result.sessionToken)).status,200);
    const hall=result.listings.find((row:{kind:string})=>row.kind==='hall');
    const edited=await request('/events/me/listings/'+hall.id,'PATCH',{...payload.listings[0],revision:hall.revision,title:'Edited',status:'APPROVED'},result.sessionToken);
    assert.equal(edited.status,200);
    assert.equal((await edited.json()).listing.status,'DRAFT');
    const organizer=result.listings.find((row:{kind:string})=>row.kind==='organizer');
    assert.equal(organizer.logo,eventLogo);
    assert.deepEqual(organizer.photos,[otherEventLogo]);
    assert.equal(hall.logo,undefined);
    const saveLogo=async(logo:string|null|undefined,revision:number)=>request('/events/me/listings/'+organizer.id,'PATCH',
      {...payload.listings[1],revision,logo},result.sessionToken);
    const ambiguous=await saveLogo(eventLogo+' ',organizer.revision);
    assert.equal(ambiguous.status,400);
    const replaced=await saveLogo(otherEventLogo,organizer.revision);
    assert.equal(replaced.status,200);
    const changed=(await replaced.json()).listing;
    assert.equal(changed.logo,otherEventLogo);
    assert.equal(changed.status,'DRAFT');
    const omitted=await saveLogo(undefined,changed.revision);
    assert.equal(omitted.status,200);
    const stored=(await omitted.json()).listing;
    assert.equal(stored.logo,otherEventLogo);
    const removed=await saveLogo(null,stored.revision);
    assert.equal(removed.status,200);
    assert.equal((await removed.json()).listing.logo,undefined);
    assert.equal((await request('/auth/event-owner/register','POST',{...payload,accountPhone:'+995555777998'})).status,409);
    assert.equal((await pg.query('SELECT id FROM public.users')).rows.length,1);
    // Pad the fixture's VP8 chunk to exercise the maximum wire size.
    const photos=Array.from({length:8},(_,i)=>{
      const image=Buffer.alloc(100_000);
      Buffer.from(eventLogo.split(',')[1],'base64').copy(image);
      image.writeUInt32LE(image.length-8,4);
      image.writeUInt32LE(image.length-20,16);
      image[image.length-1]=i;
      return 'data:image/webp;base64,'+image.toString('base64');
    });
    const single={accountPhone:'+995555777997',password:payload.password,registrationSmsProof:'event-organizer',
      publicationConsent:true,listings:[{...common,businessName:'Organizer alone',kind:'organizer',photos}]};
    assert.ok(Buffer.byteLength(JSON.stringify(single))>1024*1024);
    const signup=await fetch(url+'/auth/event-owner/register',{method:'POST',
      headers:{'Content-Type':'application/json','X-Master-Boy-Browser':'session-v1'},body:JSON.stringify(single)});
    assert.equal(signup.status,201);
    const created=await signup.json();
    assert.equal(created.sessionEstablished,true);
    assert.equal(created.listings.length,1);
    assert.equal(created.listings[0].photos.length,8);
    assert.equal(created.listings[0].status,'DRAFT');
  }finally{
    await new Promise<void>(resolve=>server.close(()=>resolve()));
    access.pool=old;
    await pg.close();
  }
});
