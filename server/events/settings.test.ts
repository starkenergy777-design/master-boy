import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import type {EventPool} from './repository.js';
import {createEventSettingsRouter} from './settings-http.js';
import {staffHasEventScope} from './settings.js';

test('event settings separate kinds, scoped admin grants and city price overrides',async()=>{
  const db=new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE masterboy_app;
    CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL);
    INSERT INTO public.cities VALUES('city-a',true),('city-b',true),('city-inactive',false);
    GRANT SELECT,UPDATE ON public.cities TO masterboy_app;`);
  for (const file of ['20261220000200_event_directory.sql','20261220000600_event_service_settings.sql','20261220001000_event_registration_city_tariffs.sql']) {
    await db.exec(await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8'));
  }
  await db.exec('SET ROLE anon;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.tariffs'),{code:'42501'});
  await db.exec('RESET ROLE;SET ROLE authenticated;');
  await assert.rejects(db.query('SELECT * FROM masterboy_events.staff_scopes'),{code:'42501'});
  await db.exec('RESET ROLE;SET ROLE masterboy_app;');
  // The runtime role can clear city prices but cannot delete the global defaults.
  assert.equal((await db.query("DELETE FROM masterboy_events.tariffs WHERE city_id='' RETURNING kind")).rows.length,0);
  await assert.rejects(db.query("UPDATE masterboy_events.service_settings SET kind='other'"),{code:'42501'});
  const pool={query:db.query.bind(db),async connect(){return {query:db.query.bind(db),release(){}};}} as unknown as EventPool;
  let enabled=false;
  const app=express();
  app.use(express.json());
  app.use('/events',createEventSettingsRouter({pool:()=>pool,enabled:()=>enabled,
    eligibleStaff:id=>id==='eligible-admin',
    requireSuperAdmin:(req,res,next)=>{
      if (!req.headers.authorization) {res.sendStatus(401);return;}
      if (req.headers.authorization!=='Bearer settings-superadmin') {res.sendStatus(403);return;}
      next();
    },
  }));
  const server=app.listen(0,'127.0.0.1');
  try {
    await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
    const address=server.address();
    if (!address||typeof address==='string') throw new Error('missing server port');
    const base='http://127.0.0.1:'+address.port+'/events';
    const send=async (path:string,method='GET',body?:object,token?:string)=>{
      const res=await fetch(base+path,{method,headers:{...(body&&{'content-type':'application/json'}),
        ...(token&&{authorization:'Bearer '+token})},...(body&&{body:JSON.stringify(body)})});
      return {status:res.status,body:res.headers.get('content-type')?.includes('json')?await res.json():null};
    };
    const token='settings-superadmin';
    const config=(path:string,body?:object)=>send('/admin/settings/'+path,body?'PUT':'GET',body,token);
    assert.equal((await send('/settings?kind=hall')).status,404);
    enabled=true;
    assert.equal((await send('/admin/settings/hall')).status,401);
    assert.equal((await send('/admin/settings/hall','GET',undefined,'ordinary-admin')).status,403);
    const emptyHall=(await config('hall')).body;
    assert.equal(emptyHall.settings.registrationFeeTetri,0);
    assert.equal(emptyHall.settings.smsEnabled,false);
    assert.equal(emptyHall.settings.revision,1);
    const hallConfig={registrationFeeTetri:2200,top15FeeTetri:3000,defaultColorFeeTetri:400,smsEnabled:true,revision:1};
    assert.equal((await config('hall',{...hallConfig,top15FeeTetri:50001})).status,400);
    const updated=(await config('hall',hallConfig)).body;
    assert.equal(updated.settings.revision,2);
    assert.equal((await config('hall',hallConfig)).body.code,'EVENT_SETTINGS_REVISION_CONFLICT');
    const organizer=(await send('/settings?kind=organizer&cityId=city-a')).body.settings;
    assert.deepEqual(organizer,{kind:'organizer',registrationFeeTetri:0,top15FeeTetri:0,colorFeeTetri:0,smsEnabled:false});
    assert.equal((await config('hall/cities/city-inactive',{top15FeeTetri:0,colorFeeTetri:null,revision:2})).status,400);
    const cityA=await config('hall/cities/city-a',{registrationFeeTetri:1100,top15FeeTetri:0,colorFeeTetri:900,revision:2});
    assert.equal(cityA.status,200);
    assert.deepEqual(cityA.body.cityFees,[{cityId:'city-a',registrationFeeTetri:1100,top15FeeTetri:0,colorFeeTetri:900}]);
    assert.deepEqual((await send('/settings?kind=hall&cityId=city-a')).body.settings,
      {kind:'hall',registrationFeeTetri:1100,top15FeeTetri:0,colorFeeTetri:900,smsEnabled:true});
    assert.deepEqual((await send('/settings?kind=hall&cityId=city-b')).body.settings,
      {kind:'hall',registrationFeeTetri:2200,top15FeeTetri:3000,colorFeeTetri:400,smsEnabled:true});
    const cleared=(await config('hall/cities/city-a',{top15FeeTetri:null,colorFeeTetri:0,revision:3})).body;
    assert.deepEqual(cleared.cityFees,[{cityId:'city-a',registrationFeeTetri:1100,top15FeeTetri:null,colorFeeTetri:0}]);
    const clearedQuote=(await send('/settings?kind=hall&cityId=city-a')).body.settings;
    assert.equal(clearedQuote.top15FeeTetri,3000);
    assert.equal(clearedQuote.colorFeeTetri,0);
    assert.equal('staffUserIds' in clearedQuote,false);
    assert.equal((await config('hall/staff/not-an-admin',{enabled:true,revision:4})).body.code,'EVENT_STAFF_INELIGIBLE');
    assert.deepEqual((await config('hall/staff/eligible-admin',{enabled:true,revision:4})).body.staffUserIds,['eligible-admin']);
    assert.equal(await staffHasEventScope(pool,'eligible-admin','hall'),true);
    assert.equal(await staffHasEventScope(pool,'eligible-admin','organizer'),false);
    assert.equal((await config('hall/staff/eligible-admin',{enabled:false,revision:4})).status,409);
    assert.equal((await config('hall/staff/eligible-admin',{enabled:false,revision:5})).status,200);
    assert.equal(await staffHasEventScope(pool,'eligible-admin','hall'),false);
    assert.equal((await send('/admin/settings/hall/bulk','PUT',{registrationFeeTetri:2300,revision:6},'ordinary-admin')).status,403);
    assert.equal((await config('hall/bulk',{registrationFeeTetri:null,revision:6})).status,400);
    assert.equal((await config('hall/bulk',{registrationFeeTetri:2300,revision:5})).status,409);
    await db.exec("INSERT INTO masterboy_events.tariffs VALUES('hall','city-inactive','registration',2501)");
    const draft={registrationFeeTetri:2300,top15FeeTetri:900,revision:6};
    const preview=await config('hall/bulk',draft);
    assert.equal(preview.status,409);
    assert.deepEqual(preview.body.overrides,[{cityId:'city-a',product:'registration',amountMinor:1100}]);
    assert.equal((await send('/settings?kind=hall&cityId=city-a')).body.settings.registrationFeeTetri,1100);
    assert.equal((await config('hall/bulk',{...draft,confirmOverrides:[{...preview.body.overrides[0],amountMinor:1101}]})).status,409);
    const bulk=await config('hall/bulk',{...draft,confirmOverrides:preview.body.overrides});
    assert.equal(bulk.status,200);
    assert.equal((await db.query<{amount_minor:number}>("SELECT amount_minor FROM masterboy_events.tariffs WHERE kind='hall' AND city_id='city-inactive' AND product='registration'")).rows[0]?.amount_minor,2501);
    assert.deepEqual(bulk.body.cityFees,[{cityId:'city-a',registrationFeeTetri:null,top15FeeTetri:null,colorFeeTetri:0}]);
    assert.equal((await send('/settings?kind=hall&cityId=city-a')).body.settings.registrationFeeTetri,2300);
    assert.equal((await send('/settings?kind=hall&cityId=city-b')).body.settings.registrationFeeTetri,2300);
    assert.equal((await send('/settings?kind=organizer&cityId=city-a')).body.settings.registrationFeeTetri,0);

  } finally {server.close();await db.close();}
});
