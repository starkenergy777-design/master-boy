import {rentalFixture,rentalFixtureSchema} from './rental-test-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import type {PoolClient} from 'pg';
import {createEventDirectoryRouter} from './http.js';
import type {EventPool} from './repository.js';
import {eventLogo,otherEventLogo} from './logo-test-fixtures.js';

test('event directory: private writes, shared business, revision checks, approval, city filtering and blocking', async () => {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
    CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL);
    INSERT INTO public.cities VALUES('city-kutaisi',true),('city-poti',true),('city-inactive',false);
    GRANT SELECT, UPDATE ON public.cities TO masterboy_app;`);
  const migration=await readFile(new URL('../../migrations/20261220000200_event_directory.sql',import.meta.url),'utf8');
  await db.exec(migration);
  // Preview databases saved before this upgrade keep their existing cards.
  await db.exec(`
    INSERT INTO masterboy_events.businesses(id,name,name_key,phone)
    VALUES('00000000-0000-0000-0000-000000000001','Upgrade test','upgrade test','+995555123451');
    INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,photos)
    VALUES('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','organizer',ARRAY['city-poti'],'Upgrade card',ARRAY['https://photo.example.com/legacy.webp']);
  `);
  await db.exec(await readFile(new URL('../../migrations/20261220000300_event_listing_revision.sql',import.meta.url),'utf8'));
  assert.deepEqual((await db.query('SELECT title,revision FROM masterboy_events.listings')).rows,[{title:'Upgrade card',revision:1}]);
  await db.exec(await readFile(new URL('../../migrations/20261220001300_event_organizer_logo.sql',import.meta.url),'utf8'));
  assert.deepEqual((await db.query('SELECT title,revision,organizer_logo FROM masterboy_events.listings')).rows,
    [{title:'Upgrade card',revision:1,organizer_logo:null}]);
  await db.exec(await readFile(new URL('../../migrations/20261220001400_event_organizer_gallery.sql',import.meta.url),'utf8'));
  assert.deepEqual((await db.query('SELECT photos FROM masterboy_events.listings')).rows,
    [{photos:['https://photo.example.com/legacy.webp']}]);
  await db.exec('DELETE FROM masterboy_events.listings; DELETE FROM masterboy_events.businesses;');
  await db.exec(rentalFixtureSchema);
  await db.exec('SET ROLE anon;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.listings'),{code:'42501'});
  await db.exec('RESET ROLE; SET ROLE authenticated;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.businesses'),{code:'42501'});
  await db.exec('RESET ROLE; SET ROLE masterboy_app;');
  await assert.rejects(db.query('DELETE FROM masterboy_events.listings'),{code:'42501'});
  // PGlite models one session; serialize leases so simultaneous HTTP requests
  // do not accidentally share another request's in-progress transaction.
  let tail=Promise.resolve();
  async function acquire() {
    const previous=tail;
    let release!:()=>void;
    tail=new Promise<void>(resolve => {release=resolve;});
    await previous;
    return release;
  }
  const pool = {
    async query(query:string,values?:unknown[]) {
      const release=await acquire();
      try {return await db.query(query,values);}
      finally {release();}
    },
    async connect() {
      return {query:db.query.bind(db),release:await acquire()} as unknown as PoolClient;
    },
  } as unknown as EventPool;
  let enabled=false, hallOnly=false, publicationHeld='';
  const app=express();
  app.use(express.json());
  app.use('/api/v1/events',createEventDirectoryRouter({pool:()=>pool,enabled:()=>enabled,
    staffKinds:async()=>hallOnly?['hall']:['hall','organizer'],
    mayPublish:async id=>id!==publicationHeld,
    requireAdmin:(req,res,next)=>{
      if (!req.get('authorization')) {res.sendStatus(401);return;}
      if (req.get('authorization')!=='Bearer signed-test-admin') {res.sendStatus(403);return;}
      next();
    },
  }));
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const bound=server.address();
    if (!bound || typeof bound==='string') throw new Error('missing server port');
    const base='http://127.0.0.1:'+bound.port+'/api/v1/events';
    const call=async (url:string,method='GET',body?:object,token?:string)=>{
      const response=await fetch(base+url,{method,headers:{...(body && {'content-type':'application/json'}),
        ...(token && {authorization:'Bearer '+token})},...(body && {body:JSON.stringify(body)})});
      return {response, body:response.headers.get('content-type')?.includes('json') ? await response.json() : await response.text()};
    };
    const staff='signed-test-admin';
    assert.deepEqual((await call('/availability')).body,{enabled:false});
    assert.equal((await call('/listings')).response.status,404);
    enabled=true;
    assert.deepEqual((await call('/availability')).body,{enabled:false},'revision alone does not complete readiness');
    assert.equal((await call('/listings')).response.status,503);
    assert.equal((await call('/admin/listings','GET',undefined,'signed-test-admin')).response.status,503);
    await db.exec('RESET ROLE;');
    await db.exec(await readFile(new URL('../../migrations/20261220000400_event_create_intents.sql',import.meta.url),'utf8'));
    await db.exec('SET ROLE masterboy_app;');
    assert.deepEqual((await call('/availability')).body,{enabled:false},'missing staff paging migration keeps gate shut');
    await db.exec('RESET ROLE;');
    await db.exec(await readFile(new URL('../../migrations/20261220000500_event_staff_paging.sql',import.meta.url),'utf8'));

    await db.exec('SET ROLE authenticated;');
    await assert.rejects(db.query('SELECT * FROM masterboy_events.create_intents'),{code:'42501'});
    await db.exec('RESET ROLE; REVOKE INSERT ON masterboy_events.create_intents FROM masterboy_app; SET ROLE masterboy_app;');
    assert.deepEqual((await call('/availability')).body,{enabled:false},'incomplete application grants keep gate shut');
    await db.exec('RESET ROLE; GRANT INSERT ON masterboy_events.create_intents TO masterboy_app; SET ROLE masterboy_app;');
    await assert.rejects(db.query('DELETE FROM masterboy_events.create_intents'),{code:'42501'});
    assert.deepEqual((await call('/availability')).body,{enabled:true});
    assert.equal((await call('/admin/listings')).response.status,401);
    assert.equal((await call('/admin/listings','GET',undefined,'nonadmin')).response.status,403);
    const hall={kind:'hall',cityIds:['city-kutaisi'],businessName:'Example Events',title:'Hall A',
      description:'Trilingual-ready catalog record',phone:'+995 555 123 456',address:'Example Street 1',
      capacity:39,rentalDetails:rentalFixture,eventTypes:['Training'],services:['Projector'],photos:['https://photo.example.com/hall.webp'],catering:true};
    const intent=(n:number)=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
    assert.equal((await call('/admin/listings','POST',hall)).response.status,401);
    assert.equal((await call('/admin/listings','POST',hall,staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,idempotencyKey:intent(1),photos:['http://photo.example.com/hall.webp']},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,idempotencyKey:intent(1),photos:['https://127.0.0.1/hall.webp']},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,idempotencyKey:intent(1),cityIds:['city-inactive']},staff)).body.code,'EVENT_CITY_UNAVAILABLE');
    const responses=await Promise.all([
      call('/admin/listings','POST',{...hall,idempotencyKey:intent(1),status:'APPROVED'},staff),
      call('/admin/listings','POST',{...hall,idempotencyKey:intent(1),phone:'555123456'},staff),
    ]);
    assert.deepEqual(responses.map(item=>item.response.status).sort((a,b)=>a-b),[200,201]);
    const created=responses.find(item=>item.response.status===201)!;
    assert.deepEqual(responses[0].body,responses[1].body);
    const saved=created.body.listing;
    assert.equal(saved.status,'DRAFT');
    assert.equal(saved.revision,1);
    const replay=await call('/admin/listings','POST',{...hall,phone:'555123456',idempotencyKey:intent(1)},staff);
    assert.equal(replay.response.status,200);
    assert.deepEqual(replay.body.listing,saved);
    assert.equal((await call('/admin/listings','POST',{...hall,title:'Different',idempotencyKey:intent(1)},staff)).body.code,
      'EVENT_CREATE_INTENT_CONFLICT');
    assert.equal((await db.query<{count:number}>('SELECT COUNT(*)::int AS count FROM masterboy_events.create_intents')).rows[0].count,1);
    assert.equal(saved.phone,'+995555123456');
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-kutaisi')).body.listings,[]);
    const second=await call('/admin/listings','POST',{...hall,title:'Hall B',idempotencyKey:intent(2),cityIds:['city-poti']},staff);
    assert.equal(second.body.listing.businessId,saved.businessId);
    const organizer={...hall,businessName:'example  events',title:'Events Organizer',kind:'organizer',idempotencyKey:intent(3),
      cityIds:['city-poti'],logo:eventLogo,photos:[hall.photos[0],otherEventLogo]};
    const o=await call('/admin/listings','POST',organizer,staff);
    assert.equal(o.response.status,201);
    assert.equal(o.body.listing.businessId,saved.businessId);
    assert.equal(o.body.listing.logo,eventLogo);
    assert.deepEqual(o.body.listing.photos,organizer.photos);
    const galleryPath=(revision:number)=>'/listings/'+o.body.listing.id+'/gallery/'+revision+'/2';
    assert.equal((await call(galleryPath(o.body.listing.revision))).response.status,404);
    assert.equal((await call('/admin/listings','POST',{...organizer,idempotencyKey:intent(8),photos:['data:image/webp;base64,AAAA']},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...organizer,idempotencyKey:intent(8),photos:Array(9).fill(eventLogo)},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',organizer,staff)).response.status,200);
    assert.equal((await call('/admin/listings','POST',{...organizer,logo:otherEventLogo},staff)).body.code,'EVENT_CREATE_INTENT_CONFLICT');
    assert.equal((await call('/admin/listings','POST',{...hall,idempotencyKey:intent(100),logo:'data:image/png;base64,AAAA'},staff)).response.status,400);
    assert.deepEqual((await call('/listings?kind=organizer&cityId=city-poti')).body.listings,[]);
    assert.equal((await call('/admin/listings','POST',{...organizer,idempotencyKey:intent(4),cityIds:['city-poti','city-kutaisi']},staff)).response.status,400);
    assert.equal((await call('/admin/listings/'+saved.id+'/status','PATCH',{status:'APPROVED'},staff)).response.status,400);
    assert.equal((await call('/admin/listings/'+saved.id+'/status','PATCH',
      {status:'APPROVED',revision:saved.revision},staff)).body.code,'EVENT_PUBLICATION_CONFIRMATION_REQUIRED');
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-kutaisi')).body.listings,[]);
    const moderate=(id:string,status:string,revision:number)=>call('/admin/listings/'+id+'/status','PATCH',
      {status,revision,...(status==='APPROVED' ? {publicationConfirmed:true} : {})},staff);
    hallOnly=true;
    assert.deepEqual((await call('/admin/access','GET',undefined,staff)).body,{kinds:['hall']});
    assert.equal((await call('/admin/listings?kind=organizer','GET',undefined,staff)).response.status,403);
    assert.equal((await call('/admin/listings/'+o.body.listing.id,'GET',undefined,staff)).response.status,404);
    assert.equal((await moderate(o.body.listing.id,'APPROVED',o.body.listing.revision)).response.status,404);
    assert.equal((await call('/admin/listings','POST',{...organizer,idempotencyKey:intent(9)},staff)).response.status,403);
    hallOnly=false;
    publicationHeld=saved.id;
    assert.equal((await moderate(saved.id,'APPROVED',saved.revision)).body.code,'EVENT_REGISTRATION_REQUIRED');
    publicationHeld='';
    const approved=await moderate(saved.id,'APPROVED',saved.revision);
    const organizerEdited=await call('/admin/listings','POST',{
      ...organizer,id:o.body.listing.id,revision:o.body.listing.revision,idempotencyKey:undefined,logo:undefined,
      title:'Updated organizer title',businessName:o.body.listing.businessName,
    },staff);
    assert.equal(organizerEdited.response.status,200);
    assert.equal(organizerEdited.body.listing.logo,eventLogo);
    const approvedOrganizer=await moderate(o.body.listing.id,'APPROVED',organizerEdited.body.listing.revision);
    assert.equal(approved.response.status,200);
    assert.equal(approved.body.listing.revision,2);
    const approvedReplay=await call('/admin/listings','POST',{...hall,idempotencyKey:intent(1)},staff);
    assert.equal(approvedReplay.response.status,200);
    assert.deepEqual(approvedReplay.body.listing,approved.body.listing);
    assert.equal(approvedOrganizer.response.status,200);
    assert.equal((await moderate(saved.id,'APPROVED',approved.body.listing.revision)).body.listing.revision,2);
    assert.equal((await moderate(saved.id,'BLOCKED',saved.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id,revision:1},staff)).body.code,'EVENT_REVISION_CONFLICT');
    for (const query of ['', '?kind=hall', '?cityId=city-kutaisi', '?kind=hall&cityId=', '?kind=hall&cityId=city-kutaisi&cityId=city-poti', '?kind=all&cityId=city-poti']) {
      assert.equal((await call('/listings'+query)).response.status,400,query);
    }
    const pub=(await call('/listings?kind=hall&cityId=city-kutaisi'));
    assert.equal(pub.response.headers.get('cache-control'),'no-store');
    assert.equal(pub.body.listings.length,1);
    assert.equal(pub.body.listings[0].id,saved.id);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&region=imereti&settlement=Test&guests=4&maxMinor=12500&from=2030-02-01&until=2030-02-03')).body.listings.length,1);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&from=2030-02-03&until=2030-02-04')).body.listings.length,0);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&maxMinor=12499')).body.listings.length,0);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&from=2030-02-03')).response.status,400);
    assert.equal('status' in pub.body.listings[0],false);
    assert.equal('revision' in pub.body.listings[0],false);
    assert.equal('businessId' in pub.body.listings[0],false);
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-poti')).body.listings,[]);
    const publicOrganizer=(await call('/listings?kind=organizer&cityId=city-poti')).body.listings[0];
    assert.equal(publicOrganizer.id,o.body.listing.id);
    const gallery=galleryPath(approvedOrganizer.body.listing.revision);
    assert.deepEqual(publicOrganizer.photos,[hall.photos[0],'/api/v1/events'+gallery]);
    const media=await fetch(base+gallery);
    assert.equal(media.status,200);
    assert.equal(media.headers.get('content-type'),'image/webp');
    assert.equal(media.headers.get('cache-control'),'no-store');
    assert.deepEqual(Buffer.from(await media.arrayBuffer()),Buffer.from(otherEventLogo.split(',')[1],'base64'));
    assert.equal((await call(galleryPath(o.body.listing.revision))).response.status,404);
    assert.ok((await call('/admin/listings?kind=organizer','GET',undefined,staff)).body.listings[0].photos[1].endsWith(gallery));
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id,revision:approved.body.listing.revision,phone:'555000111'},staff)).body.code,
      'EVENT_BUSINESS_DETAILS_CONFLICT');
    await db.exec("UPDATE public.cities SET is_active=false WHERE id='city-poti'");
    assert.deepEqual((await call('/listings?kind=organizer&cityId=city-poti')).body.listings,[]);
    assert.deepEqual((await call('/listings?kind=organizer&cityId=city-poti')).body.listings,[]);
    const savedEdit=await call('/admin/listings','POST',{...hall,id:saved.id,revision:approved.body.listing.revision,title:'Edited Hall'},staff);
    assert.equal(savedEdit.body.listing.status,'DRAFT');
    assert.equal(savedEdit.body.listing.revision,3);
    assert.equal((await moderate(saved.id,'APPROVED',approved.body.listing.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-kutaisi')).body.listings,[]);
    assert.equal((await moderate(o.body.listing.id,'BLOCKED',approvedOrganizer.body.listing.revision)).body.listing.status,'BLOCKED');
    assert.equal((await moderate(o.body.listing.id,'APPROVED',approvedOrganizer.body.listing.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-kutaisi')).body.listings,[]);
    assert.equal((await call(gallery)).response.status,404);
    assert.equal((await call('/admin/listings','GET',undefined,staff)).body.listings.length,3);
    assert.equal((await call('/admin/listings/'+saved.id)).response.status,401);
    assert.equal((await call('/admin/listings/'+saved.id,'GET',undefined,staff)).body.listing.revision,3);
    assert.equal((await call('/admin/listings/00000000-0000-0000-0000-000000000001','GET',undefined,staff)).response.status,404);

    await db.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,address,capacity,status)
      SELECT ('70000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,$1,'hall',ARRAY['city-kutaisi'],
        'Venue '||lpad(n::text,3,'0'),'Example address',10,'APPROVED' FROM generate_series(1,65) n`,[saved.businessId]);
    const pageOne=(await call('/listings?kind=hall&cityId=city-kutaisi')).body;
    assert.equal(pageOne.listings.length,60);
    assert.equal(pageOne.listings.at(-1).title,'Venue 060');
    assert.equal(pageOne.hasMore,true);
    assert.equal(typeof pageOne.nextCursor,'string');
    await moderate(pageOne.listings[0].id,'DRAFT',1); // Administrator withdraws a previously seen card.
    await moderate(pageOne.listings.at(-1).id,'DRAFT',1); // Cursor remains usable even when its anchor is withdrawn.
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&offset=60')).body.listings[0].title,'Venue 063');
    const pageTwo=(await call('/listings?kind=hall&cityId=city-kutaisi&after='+pageOne.nextCursor)).body;
    assert.deepEqual(pageTwo.listings.map((listing:{title:string})=>listing.title),
      ['Venue 061','Venue 062','Venue 063','Venue 064','Venue 065']);
    assert.equal(pageTwo.nextCursor,null);
    assert.equal(pageTwo.hasMore,false);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&after='+pageOne.nextCursor+'&offset=0')).response.status,400);
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi&after=not-a-cursor')).response.status,400);

    await db.query(`INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,address,capacity,created_at,updated_at)
      SELECT ('71000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,$1,'hall',ARRAY['city-kutaisi'],
        'Staff Hall '||lpad(n::text,3,'0'),'Example address',10,
        ('2031-01-01 00:00:00+00'::timestamptz + (106-n)*interval '1 microsecond'), now()
        FROM generate_series(1,105) n`,[saved.businessId]);
    const staffFirst=(await call('/admin/listings','GET',undefined,staff)).body;
    assert.equal(staffFirst.listings.length,100);
    assert.equal(staffFirst.listings.at(-1).title,'Staff Hall 100');
    assert.equal(typeof staffFirst.nextCursor,'string');
    const oldest=await call('/admin/listings/71000000-0000-4000-8000-000000000105','GET',undefined,staff);
    await moderate(oldest.body.listing.id,'BLOCKED',oldest.body.listing.revision);
    const staffSecond=(await call('/admin/listings?after='+staffFirst.nextCursor,'GET',undefined,staff)).body;
    assert.deepEqual(staffSecond.listings.slice(0,5).map((item:{title:string})=>item.title),
      ['Staff Hall 101','Staff Hall 102','Staff Hall 103','Staff Hall 104','Staff Hall 105']);
    assert.equal(staffSecond.listings[4].status,'BLOCKED');
    assert.equal(staffSecond.nextCursor,null);
    assert.equal((await call('/admin/listings?after='+staffFirst.nextCursor+'&offset=1','GET',undefined,staff)).response.status,400);
    assert.equal((await call('/admin/listings?after=not-a-cursor','GET',undefined,staff)).response.status,400);

    await db.exec('RESET ROLE; REVOKE UPDATE ON public.cities FROM masterboy_app; SET ROLE masterboy_app;');
    assert.deepEqual((await call('/availability')).body,{enabled:false});
    assert.equal((await call('/listings?kind=hall&cityId=city-kutaisi')).response.status,503);

  } finally {server.close();await db.close();}
});
