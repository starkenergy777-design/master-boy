import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
process.env.NODE_ENV='test';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(key))delete process.env[key];
const [{StorageService},{db}]=await Promise.all([import('../.audit-build/storage.js'),import('../.audit-build/db.js')]);
const pg=await PGlite.create(), store=new StorageService();
let statements=0, affected=0, rejectSql=()=>false;
const query=async(sql,args)=>{
  statements++; if(rejectSql(sql,args))throw Error('isolated batch failure');
  const values=args?.map(value=>Array.isArray(value)?'{'+value.map(x=>JSON.stringify(String(x))).join(',')+'}':value);
  const result=await pg.query(sql,values);
  if(sql.startsWith('INSERT INTO public.'))affected+=result.affectedRows??0;
  return {...result,rowCount:result.affectedRows??result.rows.length};
};
store.pool={query,connect:async()=>({query,release(){}})};
const now=new Date().toISOString(), expiresAt=new Date(Date.now()+180*86400000).toISOString();
const user=i=>({id:'batch-user-'+i,phone:'+995555'+String(i).padStart(6,'0'),password:'isolated-hash',roles:[i===0?'SUPER_ADMIN':'CRAFTSMAN'],status:'ACTIVE',createdAt:now});
const people=Array.from({length:205},(_,i)=>user(i));
const cityId=db.cities[0].id,professionId=db.professions[0].id;
const craftsman=i=>({id:'batch-craftsman-'+i,userId:people[i+1].id,name:i?'Other':"O'Reilly'); DROP TABLE users; --",description:'Original',phone:people[i+1].phone,phoneVisible:true,cityId,professionId,status:'ACTIVE',photos:[{id:'batch-photo-'+i,craftsmanId:'batch-craftsman-'+i,url:'https://example.org/'+i+'.jpg',isPrimary:true,displayOrder:0,createdAt:now,updatedAt:now}],createdAt:now,updatedAt:now});
const craftsmen=[craftsman(0),craftsman(1)];
const state={users:new Map(people.map(u=>[u.id,u])),craftsmen:new Map(craftsmen.map(c=>[c.id,c])),craftsmanDrafts:new Map([[people[1].id,{step:2,data:{name:'Draft'},updatedAt:now}]]),
  top15Prices:new Map([...db.top15Prices].map(([id,p])=>[id,{...p,updatedBy:people[0].id}])),
  craftsmanListings:new Map(craftsmen.map((c,i)=>[c.id,{id:'batch-listing-'+i,craftsmanId:c.id,cityId,professionId,status:'ACTIVE',startsAt:now,expiresAt,createdAt:now,updatedAt:now}])),
  top15Reservations:new Map([['reservation',{id:'reservation',craftsmanId:craftsmen[0].id,cityId,professionId,amountMinor:1000,currency:'GEL',expiresAt:Date.now()+600000,status:'HELD'}]]),
  top15Memberships:new Map([['membership',{id:'membership',craftsmanId:craftsmen[0].id,cityId,professionId,status:'ACTIVE',startsAt:now,expiresAt}]]),
  paymentIntents:new Map([['payment',{id:'payment',craftsmanId:craftsmen[0].id,reservationId:'reservation',providerId:'prov-bog',amountMinor:1000,currency:'GEL',idempotencyKey:'batch-payment-key',status:'SUCCEEDED',createdAt:now}]]),
  advertisements:new Map([['ad',{id:'ad',company_name:'Fixture',phone_number:'+995555999999',password:'hash',expires_at:expiresAt,image_url:'',target_url:'',is_active:true,payment_status:'paid',terms_accepted:true,price_gel:10,days_duration:30,created_at:now,updated_at:now}]]),
  supportMessages:Array.from({length:205},(_,i)=>({id:'message-'+i,craftsmanId:craftsmen[0].id,sender:'CRAFTSMAN',body:'Test '+i,flaggedForHuman:false,createdAt:now})),
  aiReports:Array.from({length:205},(_,i)=>({id:'report-'+i,type:'HEALTH',craftsmanId:craftsmen[0].id,content:{fixture:i},createdAt:now})),
  auditLog:Array.from({length:425},(_,i)=>({id:'audit-'+i,actorType:'USER',actorId:people[0].id,action:'FIXTURE',targetType:'USER',targetId:people[1].id,reason:'Test '+i,createdAt:now})),
  listingPurgeLog:Array.from({length:205},(_,i)=>({id:'purge-'+i,craftsmanId:'historic-'+i,cityId,professionId,purgedAt:now,reason:'Fixture'}))};
const tables=['users','craftsmen','craftsman_photos','craftsman_drafts','craftsman_listings','top15_prices','top15_reservations','top15_memberships','payment_intents','advertisements','support_messages','ai_reports','audit_logs','listing_purge_logs'];
async function snapshot(){return Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await pg.query(`SELECT to_jsonb(t) AS row FROM public.${table} t ORDER BY 1::text`)).rows.map(x=>JSON.stringify(x.row)).sort()])));}
try{
  await pg.exec((await readFile(new URL('../migrations/001_initial_schema.sql',import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  for(const file of ['003_advertisements_schema.sql','004_runtime_storage.sql','011_hard_delete_craftsmen_and_reconcile_top15.sql','012_admin_share_percentage.sql','014_top15_candidate_reservations.sql','015_financial_terms_and_cases.sql','016_unipay_terms_consent.sql','017_bog_payment_checkout.sql'])await pg.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
  for(const c of db.cities)await pg.query('INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES($1,$2,$3,$4,$5,$6)',[c.id,c.name.ka,c.name.ru,c.name.en,c.lat,c.lng]);
  for(const p of db.professions)await pg.query('INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES($1,$2,$3,$4)',[p.id,p.name.ka,p.name.ru,p.name.en]);
  const batch=store.batchUpsert.bind(store);
  store.batchUpsert=async(client,sql,rows)=>{for(const row of rows)await client.query(sql,row);};
  statements=0;await store.saveRuntimeState(state);const referenceStatements=statements;
  await pg.query("UPDATE payment_intents SET provider_transaction_id='bank-fixture',provider_checkout='{\"processedAmountMinor\":1000}' WHERE id='payment'");
  await pg.query("INSERT INTO audit_logs(id,actor_type,actor_id,action,target_type) VALUES('campaign-audit','USER','owner','CAMPAIGN','TOP15_OFFER')");
  const before=await snapshot(); store.batchUpsert=batch;
  statements=0;affected=0;await store.saveRuntimeState(state);
  const batchStatements=statements;
  assert.ok(batchStatements<50);assert.ok(referenceStatements>1000);
  assert.equal(affected,0,'identical snapshot must not rewrite unchanged rows');
  assert.deepEqual(await snapshot(),before,'bulk upserts must preserve every stored value and SQL-only payment/campaign metadata');
  assert.equal((await pg.query('SELECT name FROM craftsmen WHERE id=$1',[craftsmen[0].id])).rows[0].name,craftsmen[0].name);
  console.log(JSON.stringify({referenceStatements,batchStatements,unchangedRowsRewritten:affected,storedUsers:people.length,prices:state.top15Prices.size,audits:state.auditLog.length}));
  state.users.get(people[1].id).phone='+995555888888';craftsmen[0].name='Changed';
  rejectSql=sql=>sql.startsWith('INSERT INTO public.audit_logs');
  await assert.rejects(store.saveRuntimeState(state),/isolated batch failure/);
  assert.deepEqual(await snapshot(),before,'failure late in the batch must roll back all earlier tables');
  rejectSql=()=>false;await store.saveRuntimeState(state);
  assert.equal((await pg.query('SELECT phone FROM users WHERE id=$1',[people[1].id])).rows[0].phone,'+995555888888');
  assert.equal((await pg.query('SELECT name FROM craftsmen WHERE id=$1',[craftsmen[0].id])).rows[0].name,'Changed');
  // A targeted commit followed by a snapshot reverting to an earlier value must
  // work as well: the optimizer must never assume a stale in-memory SQL cache.
  await store.updateCraftsmanProfile(craftsmen[0].id,people[1].id,{name:'Targeted'},now,()=>{});
  await store.saveRuntimeState(state);
  assert.equal((await pg.query('SELECT name FROM craftsmen WHERE id=$1',[craftsmen[0].id])).rows[0].name,'Changed');
  state.auditLog.push({...state.auditLog[0],reason:'Duplicate-ID final value',createdAt:new Date(Date.now()+1000).toISOString()});
  await store.saveRuntimeState(state);
  const duplicate=(await pg.query('SELECT reason,created_at FROM audit_logs WHERE id=$1',[state.auditLog[0].id])).rows[0];
  assert.equal(duplicate.reason,'Duplicate-ID final value');assert.equal(duplicate.created_at.toISOString(),now);
  console.log('PASS: bounded parameterized batches, zero unnecessary updates, complete rollback/retry, targeted-write interoperability, duplicate-ID semantics and payment/campaign metadata preservation');
}catch(error){console.error('FAIL:',error.code||error.name,String(error.message).slice(0,1200));process.exitCode=1;}
finally{await pg.close();}

