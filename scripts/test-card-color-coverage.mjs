import assert from 'node:assert/strict';
import {once} from 'node:events';
process.env.NODE_ENV='test';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD|BOG_|TBC_/.test(key))delete process.env[key];
const [{default:express},{apiRouter},{db},{storage}]=await Promise.all([import('express'),import('../server/routes.ts'),import('../server/db.ts'),import('../server/storage.ts')]);
for(const map of [db.users,db.sessions,db.craftsmen,db.craftsmanListings,db.top15Memberships,db.additionalProfessionListings,db.top15Reservations,db.paymentIntents])map.clear();
const city=db.cities[0].id,prof=db.professions[0].id,extra=db.professions[1].id;
const now=new Date().toISOString(),end=new Date(Date.now()+86400000).toISOString(),later=new Date(Date.now()+2*86400000).toISOString();
const starts=new Date(Date.now()-60000).toISOString(),past=new Date(Date.now()-1000).toISOString();
function add(id,status='ACTIVE',membership=true,until=end){
 const userId='u-'+id;
 db.users.set(userId,{id:userId,phone:'+995555111111',roles:['CRAFTSMAN'],status:'ACTIVE',createdAt:now});
 db.sessions.set('session-'+id,{userId,createdAt:Date.now()});
 db.craftsmen.set(id,{id,userId,name:'Fixture '+id,description:'',phone:'+995555111111',phoneVisible:false,cityId:city,professionId:prof,status,photos:[],workingHours:{},bankAccount:'PRIVATE-ACCOUNT-CANARY',createdAt:now,updatedAt:now});
 db.craftsmanListings.set(id,{id:'listing-'+id,craftsmanId:id,cityId:city,professionId:prof,status:'ACTIVE',startsAt:starts,expiresAt:later,graceEndsAt:later,createdAt:now,updatedAt:now});
 if(membership)db.top15Memberships.set('mem-'+id,{id:'mem-'+id,craftsmanId:id,cityId:city,professionId:prof,cityName:'City',professionName:'Trade',status:'ACTIVE',startsAt:starts,expiresAt:until});
}
add('green');add('ordinary','ACTIVE',false);add('plain');add('blocked','BLOCKED');add('expired','ACTIVE',true,past);
db.additionalProfessionListings.set('green:'+extra,{id:'additional-green',craftsmanId:'green',cityId:city,professionId:extra,status:'ACTIVE',startsAt:starts,expiresAt:later,createdAt:now,updatedAt:now,lastPaymentId:'fixture'});
// Same person has two paid places with distinct end dates. Only colored
// memberships contribute to the card, including when shown under another trade.
db.top15Memberships.set('secondary-green',{id:'secondary-green',craftsmanId:'green',cityId:city,professionId:extra,cityName:'City',professionName:'Extra',status:'ACTIVE',startsAt:starts,expiresAt:later});
for(const role of ['ADMIN','SUPER_ADMIN']){
 db.users.set(role,{id:role,phone:'+995555222222',roles:[role],status:'ACTIVE',createdAt:now});
 db.sessions.set('session-'+role,{userId:role,createdAt:Date.now()});
}
const old={status:storage.getStatus,db:storage.extensionDatabase,read:storage.readTop15OfferData};
let grants=new Set(['mem-green','mem-blocked','mem-expired']);let unavailable=false;
storage.getStatus=()=>({databaseConfigured:true,databaseConnected:true});
storage.extensionDatabase=()=>({query:async(sql,args)=>{
 if(!sql.includes('masterboy_card_color.'))throw Error('Unexpected query');
 if(unavailable)throw Error('Synthetic unavailable');
 assert.equal(args[0],'craftsman');return {rows:args[1].filter(id=>grants.has(id)).map(id=>({membership_id:id}))};
}});
storage.readTop15OfferData=async()=>[];
const app=express();app.use('/api/v1',apiRouter);const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
async function get(path,role){const r=await fetch(origin+path,{headers:role?{Authorization:'Bearer session-'+role}:{}});assert.equal(r.status,200,path);return r.json();}
const byId=(rows,id)=>rows.find(c=>c.id===id);
function check(rows){const c=byId(rows,'green');assert.ok(c);assert.equal(c.highlightUntil,end);for(const row of rows)if(row.id!=='green')assert.equal(row.highlightUntil,undefined);}
try{
 process.env.RESTAURANTS_ENABLED='true';
 for(const path of ['/restaurants','/restaurants?cityId=','/restaurants?cityId=all','/restaurants?cityId='+city+'&cityId='+city]){
  assert.equal((await fetch(origin+path)).status,400,path);
 }
 const scoped='/search?cityId='+city+'&professionId='+prof;
 for(const path of ['/search','/search?cityId='+city,'/search?professionId='+prof,scoped+'&cityId=all',scoped+'&professionId=all','/search?cityId=all&professionId='+prof,'/search?cityId='+city+'&professionId=all']){
  const response=await fetch(origin+path);assert.equal(response.status,400,path);
  assert.deepEqual(await response.json(),{code:'CITY_AND_PROFESSION_REQUIRED'});
 }
 for(const query of ['?cityId='+city+'&professionId='+prof,'?cityId='+city+'&professionId='+extra]){
  const result=await get('/search'+query);const rows=[...result.top15,...result.data];check(rows);
  assert.equal(rows.some(c=>c.id==='blocked'),false);
  assert.equal(byId(rows,'green').phone,null);
  assert.ok(!JSON.stringify(rows).includes('PRIVATE-ACCOUNT-CANARY'));
 }
 const page1=await get(scoped+'&size=1&page=1'),all=[...page1.top15,...page1.data];
 for(let page=2;page<=page1.totalPages;page++)all.push(...(await get(scoped+'&size=1&page='+page)).data);check(all);
 assert.equal((await get('/craftsmen/green')).highlightUntil,end);
 assert.equal((await get('/craftsmen/plain')).highlightUntil,undefined);
 assert.equal((await get('/public/home-top15')).cards.find(c=>c.id==='green')?.highlightUntil,end);
 for(const role of ['ADMIN','SUPER_ADMIN']){
  const rows=(await get('/admin/craftsmen',role)).content;check(rows);
  const members=await get('/admin/top15/members',role);
  assert.ok(members.filter(m=>m.craftsmanId==='green').length===2);
  assert.ok(members.filter(m=>m.craftsmanId==='green').every(m=>m.highlightUntil===end));
  assert.ok(members.filter(m=>m.craftsmanId!=='green').every(m=>m.highlightUntil===undefined));
  if(role==='ADMIN')assert.ok(!JSON.stringify(rows).includes('PRIVATE-ACCOUNT-CANARY'));
 }
 const mine=await get('/top15/me/memberships','green');assert.ok(mine.every(m=>m.highlightUntil===end));
 assert.ok([...db.top15Memberships.values()].every(m=>m.highlightUntil===undefined),'Do not mutate durable memory records');
 assert.equal((await fetch(origin+'/admin/top15/members')).status,401);
 // Independent membership expiry, revocation, and unavailable optional DB.
 grants.add('secondary-green');assert.equal((await get('/craftsmen/green')).highlightUntil,later);
 grants.delete('secondary-green');grants.delete('mem-green');
 assert.equal((await get('/craftsmen/green')).highlightUntil,undefined);
 assert.ok((await get('/admin/top15/members','ADMIN')).every(m=>m.highlightUntil===undefined));
 grants.add('mem-green');unavailable=true;
 assert.equal((await get('/craftsmen/green')).highlightUntil,undefined);
 assert.ok((await get(scoped)).data.length>0);
 console.log('PASS: all search filters and pages, profile, home, both staff cabinets, owner memberships, expiring/revoked/blocked highlights, role privacy and unchanged placement');
}finally{storage.getStatus=old.status;storage.extensionDatabase=old.db;storage.readTop15OfferData=old.read;await new Promise(r=>server.close(r));}
