import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {createEventDirectoryRouter} from './http.js';
import type {EventPool} from './repository.js';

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
    INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title)
    VALUES('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','organizer',ARRAY['city-poti'],'Upgrade card');
  `);
  await db.exec(await readFile(new URL('../../migrations/20261220000300_event_listing_revision.sql',import.meta.url),'utf8'));
  assert.deepEqual((await db.query('SELECT title,revision FROM masterboy_events.listings')).rows,[{title:'Upgrade card',revision:1}]);
  await db.exec('DELETE FROM masterboy_events.listings; DELETE FROM masterboy_events.businesses; SET ROLE anon;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.listings'),{code:'42501'});
  await db.exec('RESET ROLE; SET ROLE authenticated;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.businesses'),{code:'42501'});
  await db.exec('RESET ROLE; SET ROLE masterboy_app;');
  await assert.rejects(db.query('DELETE FROM masterboy_events.listings'),{code:'42501'});
  const pool = {query:db.query.bind(db),async connect(){return {query:db.query.bind(db),release(){}};}} as unknown as EventPool;
  let enabled=false;
  const app=express();
  app.use(express.json());
  app.use('/api/v1/events',createEventDirectoryRouter({pool:()=>pool,enabled:()=>enabled,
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
    assert.deepEqual((await call('/availability')).body,{enabled:true});
    assert.equal((await call('/admin/listings')).response.status,401);
    assert.equal((await call('/admin/listings','GET',undefined,'nonadmin')).response.status,403);
    const hall={kind:'hall',cityIds:['city-kutaisi'],businessName:'Example Events',title:'Hall A',
      description:'Trilingual-ready catalog record',phone:'+995 555 123 456',address:'Example Street 1',
      capacity:39,eventTypes:['Training'],services:['Projector'],photos:['https://photo.example.com/hall.webp'],catering:true};
    assert.equal((await call('/admin/listings','POST',hall)).response.status,401);
    assert.equal((await call('/admin/listings','POST',{...hall,photos:['http://photo.example.com/hall.webp']},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,photos:['https://127.0.0.1/hall.webp']},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,cityIds:['city-inactive']},staff)).body.code,'EVENT_CITY_UNAVAILABLE');
    const created=await call('/admin/listings','POST',{...hall,status:'APPROVED'},staff);
    assert.equal(created.response.status,201);
    const saved=created.body.listing;
    assert.equal(saved.status,'DRAFT');
    assert.equal(saved.revision,1);
    assert.equal(saved.phone,'+995555123456');
    assert.deepEqual((await call('/listings')).body.listings,[]);
    const second=await call('/admin/listings','POST',{...hall,title:'Hall B',cityIds:['city-poti']},staff);
    assert.equal(second.body.listing.businessId,saved.businessId);
    const organizer={...hall,businessName:'example  events',title:'Events Organizer',kind:'organizer',
      cityIds:['city-kutaisi','city-poti'],address:undefined,capacity:undefined};
    const o=await call('/admin/listings','POST',organizer,staff);
    assert.equal(o.response.status,201);
    assert.equal(o.body.listing.businessId,saved.businessId);
    assert.equal((await call('/admin/listings','POST',organizer,staff)).body.code,'EVENT_ORGANIZER_ALREADY_EXISTS');
    assert.equal((await call('/admin/listings/'+saved.id+'/status','PATCH',{status:'APPROVED'},staff)).response.status,400);
    assert.equal((await call('/admin/listings/'+saved.id+'/status','PATCH',
      {status:'APPROVED',revision:saved.revision},staff)).body.code,'EVENT_PUBLICATION_CONFIRMATION_REQUIRED');
    assert.deepEqual((await call('/listings?kind=hall')).body.listings,[]);
    const moderate=(id:string,status:string,revision:number)=>call('/admin/listings/'+id+'/status','PATCH',
      {status,revision,...(status==='APPROVED' ? {publicationConfirmed:true} : {})},staff);
    const approved=await moderate(saved.id,'APPROVED',saved.revision);
    const approvedOrganizer=await moderate(o.body.listing.id,'APPROVED',o.body.listing.revision);
    assert.equal(approved.response.status,200);
    assert.equal(approved.body.listing.revision,2);
    assert.equal(approvedOrganizer.response.status,200);
    assert.equal((await moderate(saved.id,'APPROVED',approved.body.listing.revision)).body.listing.revision,2);
    assert.equal((await moderate(saved.id,'BLOCKED',saved.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id},staff)).response.status,400);
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id,revision:1},staff)).body.code,'EVENT_REVISION_CONFLICT');
    const pub=(await call('/listings?kind=hall&cityId=city-kutaisi'));
    assert.equal(pub.response.headers.get('cache-control'),'no-store');
    assert.equal(pub.body.listings.length,1);
    assert.equal(pub.body.listings[0].id,saved.id);
    assert.equal('status' in pub.body.listings[0],false);
    assert.equal('revision' in pub.body.listings[0],false);
    assert.equal('businessId' in pub.body.listings[0],false);
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-poti')).body.listings,[]);
    assert.equal((await call('/listings?kind=organizer&cityId=city-poti')).body.listings[0].id,o.body.listing.id);
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id,revision:approved.body.listing.revision,phone:'555000111'},staff)).body.code,
      'EVENT_BUSINESS_DETAILS_CONFLICT');
    await db.exec("UPDATE public.cities SET is_active=false WHERE id='city-poti'");
    assert.deepEqual((await call('/listings?cityId=city-poti')).body.listings,[]);
    assert.deepEqual((await call('/listings?kind=organizer')).body.listings[0].cityIds,['city-kutaisi']);
    const savedEdit=await call('/admin/listings','POST',{...hall,id:saved.id,revision:approved.body.listing.revision,title:'Edited Hall'},staff);
    assert.equal(savedEdit.body.listing.status,'DRAFT');
    assert.equal(savedEdit.body.listing.revision,3);
    assert.equal((await moderate(saved.id,'APPROVED',approved.body.listing.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.deepEqual((await call('/listings?kind=hall')).body.listings,[]);
    assert.equal((await moderate(o.body.listing.id,'BLOCKED',approvedOrganizer.body.listing.revision)).body.listing.status,'BLOCKED');
    assert.equal((await moderate(o.body.listing.id,'APPROVED',approvedOrganizer.body.listing.revision)).body.code,'EVENT_REVISION_CONFLICT');
    assert.deepEqual((await call('/listings')).body.listings,[]);
    assert.equal((await call('/admin/listings','GET',undefined,staff)).body.listings.length,3);
    assert.equal((await call('/admin/listings/'+saved.id)).response.status,401);
    assert.equal((await call('/admin/listings/'+saved.id,'GET',undefined,staff)).body.listing.revision,3);
    assert.equal((await call('/admin/listings/00000000-0000-0000-0000-000000000001','GET',undefined,staff)).response.status,404);

  } finally {server.close();await db.close();}
});
