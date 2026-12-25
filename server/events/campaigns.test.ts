import {rentalFixtureSchema} from './rental-test-fixtures.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import express from 'express';
import {createEventCampaignRouter} from './campaign-http.js';
import type {EventPool} from './repository.js';
import {listEventCampaigns,parseEventCampaignWrite,saveEventCampaign} from './campaigns.js';
import {loadEventSettings,saveEventBulkFees,saveEventCityFees,saveEventSettings} from './settings.js';
import {quoteEventCommerce,startEventCommerce,EVENT_COMMERCE_TERMS_VERSION,type EventGateway} from './commerce.js';

test('event campaign quota, checkout race, price reconfirmation, scope, RLS and historical claims',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE masterboy_app;
   CREATE TYPE public.user_role AS ENUM ('ADMIN');CREATE TABLE public.users(id varchar(64) PRIMARY KEY,status text);
   CREATE TABLE public.cities(id varchar(64) PRIMARY KEY,is_active boolean NOT NULL);
   INSERT INTO cities VALUES('poti',true),('batumi',true);INSERT INTO users VALUES('owner','ACTIVE');`);
  for(const migration of ['00200_event_directory','00300_event_listing_revision','00400_event_create_intents','00500_event_staff_paging','00600_event_service_settings','00700_event_owner_accounts','00800_event_commerce','00900_event_top15_campaigns']){
   await db.exec(await readFile(new URL('../../migrations/202612200'+migration+'.sql',import.meta.url),'utf8'));
  }
  await db.exec(rentalFixtureSchema);
  let tail=Promise.resolve();
  async function acquire(){const before=tail;let release!:()=>void;tail=new Promise<void>(r=>release=r);await before;return release;}
  const pool={query:async(q:string,p?:unknown[])=>{const release=await acquire();try{return await db.query(q,p);}finally{release();}},
   connect:async()=>({query:db.query.bind(db),release:await acquire()})} as unknown as EventPool;
  const business=randomUUID(),halls=Array.from({length:3},()=>randomUUID()),organizer=randomUUID();
  await db.query("INSERT INTO masterboy_events.businesses(id,name,name_key,phone,owner_user_id) VALUES($1,'Test','test','+995555123456','owner')",[business]);
  for(const [i,id] of halls.entries())await db.query("INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,status,address,capacity) VALUES($1,$2,'hall',ARRAY[$3::varchar],$4,'APPROVED','Address',42)",[id,business,i===2?'batumi':'poti','Hall '+i]);
  await db.query("INSERT INTO masterboy_events.listings(id,business_id,kind,city_ids,title,status) VALUES($1,$2,'organizer',ARRAY['poti'],'Organizer','APPROVED')",[organizer,business]);
  await db.exec("INSERT INTO masterboy_events.tariffs VALUES('hall','poti','top15',3300),('organizer','poti','top15',4100)");
  let bankCalls=0;
  const gateway:EventGateway={environment:'sandbox',available:()=>true,create:async id=>{bankCalls++;return {bankId:'sandbox-'+id,redirectUrl:'https://payment-sandbox.bog.ge/?id='+id};},receipt:async()=>{throw Error('No bank call in fixture');}};
  const cfg={revision:0,enabled:true,limit:1,startsAt:new Date(Date.now()-60_000).toISOString(),endsAt:new Date(Date.now()+90_000).toISOString()};
  assert.throws(()=>parseEventCampaignWrite({...cfg,endsAt:'2027-02-30T00:00:00Z'}),{code:'EVENT_INVALID_CAMPAIGN'});
  const campaign=await saveEventCampaign(pool,'hall','poti',cfg);
  await assert.rejects(saveEventCampaign(pool,'hall','batumi',cfg),{code:'EVENT_CAMPAIGN_FREE_TARIFF_CONFLICT'});
  const initialSettings=await loadEventSettings(pool,'hall');
  await assert.rejects(saveEventCampaign(pool,'hall','batumi',{...cfg,replacementPrice:0}),{code:'EVENT_INVALID_CAMPAIGN'});
  const freeCity=await saveEventCampaign(pool,'hall','batumi',{...cfg,replacementPrice:700});
  const cityRates=await loadEventSettings(pool,'hall');
  assert.equal(cityRates.settings.revision,initialSettings.settings.revision+1);
  await assert.rejects(saveEventCampaign(pool,'hall','batumi',{...cfg,revision:freeCity.revision,replacementPrice:500}),{code:'EVENT_SETTINGS_REVISION_CONFLICT'});
  const makeFree={revision:cityRates.settings.revision,top15FeeTetri:0};
  await assert.rejects(saveEventCityFees(pool,'hall','batumi',makeFree),{
    code:'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION',
    campaigns:[{id:freeCity.id,revision:freeCity.revision,cityId:'batumi',startsAt:new Date(cfg.startsAt),endsAt:new Date(cfg.endsAt)}],
  });
  assert.equal((await loadEventSettings(pool,'hall')).cityFees.find(x=>x.cityId==='batumi')?.top15FeeTetri,700);
  const edited=await saveEventCampaign(pool,'hall','batumi',{...cfg,revision:freeCity.revision,limit:2});
  await assert.rejects(saveEventCityFees(pool,'hall','batumi',{...makeFree,confirmPause:[{id:freeCity.id,revision:freeCity.revision}]}),{code:'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION'});
  await saveEventCityFees(pool,'hall','batumi',{...makeFree,confirmPause:[{id:edited.id,revision:edited.revision}]});
  assert.equal((await listEventCampaigns(pool,'hall')).find(c=>c.id===freeCity.id)?.enabled,false);
  assert.equal((await listEventCampaigns(pool,'hall')).find(c=>c.id===campaign.id)?.enabled,true);
  assert.equal((await listEventCampaigns(pool,'organizer')).length,0);
  const buy=(id:string,product:'registration'|'top15',expectedAmountMinor:number,cityId?:string,expectedCampaignId?:string,requestKey=randomUUID())=>startEventCommerce(pool,'owner',id,{product,cityId,requestKey,expectedAmountMinor,expectedCampaignId,acceptedTermsVersion:EVENT_COMMERCE_TERMS_VERSION},gateway);
  await buy(halls[0],'registration',0);await buy(organizer,'registration',0);
  for(const hall of halls.slice(0,2)){
   const q=(await quoteEventCommerce(pool,'owner',hall)).cities[0];
   assert.equal(q.top15RegularFeeTetri,3300);assert.equal(q.top15FeeTetri,0);assert.equal(q.top15Campaign?.id,campaign.id);
  }
  assert.equal((await quoteEventCommerce(pool,'owner',organizer)).cities[0].top15FeeTetri,4100);
  assert.equal((await quoteEventCommerce(pool,'owner',halls[2])).cities[0].top15Campaign,null);
  await buy(halls[2],'top15',0,'batumi');
  assert.equal((await listEventCampaigns(pool,'hall')).find(c=>c.id===freeCity.id)?.used,0,'A regular zero tariff must not consume quota');
  const keys=[randomUUID(),randomUUID()];
  const result=await Promise.allSettled(halls.slice(0,2).map((id,i)=>buy(id,'top15',0,'poti',campaign.id,keys[i])));
  const win=result.findIndex(r=>r.status==='fulfilled'),lose=1-win;
  assert.ok(win>=0);const winner=result[win] as PromiseFulfilledResult<Awaited<ReturnType<typeof buy>>>;
  assert.equal(winner.value.state,'ACTIVE');
  assert.equal((result[lose] as PromiseRejectedResult).reason.code,'EVENT_PRICE_CHANGED');
  assert.equal((await buy(halls[win],'top15',0,'poti',campaign.id,keys[win])).id,winner.value.id);
  assert.equal(bankCalls,0,'No paid fallback without explicit reconfirmation');
  assert.equal((await quoteEventCommerce(pool,'owner',halls[lose])).cities[0].top15FeeTetri,3300);
  assert.equal((await buy(halls[lose],'top15',3300,'poti')).state,'PENDING');assert.equal(bankCalls,1);
  await assert.rejects(saveEventCampaign(pool,'hall','poti',{...cfg,revision:1,replace:true}),{code:'EVENT_CAMPAIGN_REPLACEMENT_CONFIRMATION'});
  const next=await saveEventCampaign(pool,'hall','poti',{...cfg,revision:campaign.revision,replace:true,confirmReplaceId:campaign.id});
  await assert.rejects(saveEventCampaign(pool,'hall','poti',{...cfg,revision:campaign.revision}),{code:'EVENT_CAMPAIGN_REVISION_CONFLICT'});
  assert.notEqual(next.id,campaign.id);assert.equal(next.used,0);
  assert.equal((await buy(halls[win],'top15',0,'poti',campaign.id,keys[win])).id,winner.value.id,'Campaign replacement must not alter prior order receipts');
  const app=express();app.use(express.json());app.use('/events/admin/campaigns',createEventCampaignRouter({pool:()=>pool,enabled:()=>true,
    requireSuperAdmin:(req,res,forward)=>{const auth=req.get('Authorization');if(!auth)return res.sendStatus(401);if(auth!=='Bearer synthetic-superadmin')return res.sendStatus(403);forward();}}));
  const server=app.listen(0,'127.0.0.1');
  try{
   await new Promise<void>((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
   const addr=server.address();assert.ok(addr&&typeof addr!=='string');
   const url='http://127.0.0.1:'+addr.port+'/events/admin/campaigns/hall';
   assert.equal((await fetch(url)).status,401);
   assert.equal((await fetch(url,{headers:{Authorization:'Bearer synthetic-admin'}})).status,403);
   const authorized=await fetch(url,{headers:{Authorization:'Bearer synthetic-superadmin'}});
   assert.equal(authorized.status,200);assert.equal((await authorized.json() as {campaigns:unknown[]}).campaigns.length,2);
   const forbidden=await fetch(url+'/poti',{method:'PUT',headers:{Authorization:'Bearer synthetic-superadmin','Content-Type':'application/json','Sec-Fetch-Site':'cross-site'},body:JSON.stringify({...cfg,revision:next.revision})});
   assert.equal(forbidden.status,403);
  }finally{server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()));}

  assert.equal((await db.query<{n:number}>("SELECT count(*)::int AS n FROM masterboy_events.top15_campaign_claims WHERE campaign_id=$1",[campaign.id])).rows[0].n,1);
  const another=await saveEventCampaign(pool,'organizer','poti',cfg);
  const current=await loadEventSettings(pool,'hall');
  const defaultWrite={...current.settings,top15FeeTetri:600};
  delete (defaultWrite as Partial<typeof defaultWrite>).kind;
  const fromDefault=await saveEventSettings(pool,'hall',defaultWrite);
  const confirmDefault={...defaultWrite,revision:fromDefault.settings.revision,top15FeeTetri:0};
  await saveEventSettings(pool,'hall',confirmDefault);
  assert.equal((await listEventCampaigns(pool,'hall')).find(x=>x.id===next.id)?.enabled,true,'positive city exception stays active when only default is zero');
  const reviewed=await loadEventSettings(pool,'hall');
  const bulk={top15FeeTetri:0,revision:reviewed.settings.revision};
  await assert.rejects(saveEventBulkFees(pool,'hall',bulk),{code:'EVENT_TOP15_CAMPAIGNS_PAUSE_CONFIRMATION'});
  await saveEventBulkFees(pool,'hall',{...bulk,confirmPause:[{id:next.id,revision:next.revision}],
    confirmOverrides:[{cityId:'poti',product:'top15',amountMinor:3300},{cityId:'batumi',product:'top15',amountMinor:0}]});
  assert.equal((await listEventCampaigns(pool,'hall')).find(x=>x.id===next.id)?.enabled,false);
  assert.equal((await listEventCampaigns(pool,'organizer')).find(x=>x.id===another.id)?.enabled,true,'other category untouched');
  assert.equal((await buy(halls[win],'top15',0,'poti',campaign.id,keys[win])).id,winner.value.id);

  for(const role of ['anon','authenticated']){await db.exec('SET ROLE '+role);await assert.rejects(db.query('SELECT * FROM masterboy_events.top15_campaigns'),{code:'42501'});await db.exec('RESET ROLE');}
 }finally{await db.close();}
});
