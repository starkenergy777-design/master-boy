import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {createEventDirectoryRouter} from './http.js';
import type {EventPool} from './repository.js';

test('event directory: private writes, shared business, approval, city filtering and blocking', async () => {
  const db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE masterboy_app;
    CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL);
    INSERT INTO public.cities VALUES('city-kutaisi',true),('city-poti',true),('city-inactive',false);
    GRANT SELECT, UPDATE ON public.cities TO masterboy_app;`);
  const migration=await readFile(new URL('../../migrations/20261220000200_event_directory.sql',import.meta.url),'utf8');
  await db.exec(migration);
  await db.exec('SET ROLE anon;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.listings'),{code:'42501'});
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
    for (const id of [saved.id,o.body.listing.id]) {
      assert.equal((await call('/admin/listings/'+id+'/status','PATCH',{status:'APPROVED'},staff)).response.status,200);
    }
    const pub=(await call('/listings?kind=hall&cityId=city-kutaisi'));
    assert.equal(pub.response.headers.get('cache-control'),'no-store');
    assert.equal(pub.body.listings.length,1);
    assert.equal(pub.body.listings[0].id,saved.id);
    assert.equal('status' in pub.body.listings[0],false);
    assert.deepEqual((await call('/listings?kind=hall&cityId=city-poti')).body.listings,[]);
    assert.equal((await call('/listings?kind=organizer&cityId=city-poti')).body.listings[0].id,o.body.listing.id);
    assert.equal((await call('/admin/listings','POST',{...hall,id:saved.id,phone:'555000111'},staff)).body.code,
      'EVENT_BUSINESS_DETAILS_CONFLICT');
    await db.exec("UPDATE public.cities SET is_active=false WHERE id='city-poti'");
    assert.deepEqual((await call('/listings?cityId=city-poti')).body.listings,[]);
    assert.deepEqual((await call('/listings?kind=organizer')).body.listings[0].cityIds,['city-kutaisi']);
    const savedEdit=await call('/admin/listings','POST',{...hall,id:saved.id,title:'Edited Hall'},staff);
    assert.equal(savedEdit.body.listing.status,'DRAFT');
    assert.deepEqual((await call('/listings?kind=hall')).body.listings,[]);
    assert.equal((await call('/admin/listings/'+o.body.listing.id+'/status','PATCH',{status:'BLOCKED'},staff)).body.listing.status,'BLOCKED');
    assert.deepEqual((await call('/listings')).body.listings,[]);
    assert.equal((await call('/admin/listings','GET',undefined,staff)).body.listings.length,3);
  } finally {server.close();await db.close();}
});
