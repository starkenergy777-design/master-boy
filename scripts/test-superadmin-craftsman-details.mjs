import assert from 'node:assert/strict';
import {once} from 'node:events';
process.env.NODE_ENV='test';
for(const key of Object.keys(process.env))if(/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(key))delete process.env[key];
const [{default:express},{apiRouter},{db}]=await Promise.all([import('express'),import('../.audit-build/routes.js'),import('../.audit-build/db.js')]);
for(const map of [db.users,db.sessions,db.craftsmen,db.craftsmanListings,db.top15Memberships,db.top15Reservations,db.paymentIntents])map.clear();
const now=new Date().toISOString(), bank='GE00SUPERADMINONLY00000001', phone='+995555000001';
for(const role of ['SUPER_ADMIN','ADMIN','CRAFTSMAN','AD_PARTNER']){
  db.users.set(role,{id:role,phone:'+995555'+String(role.length).padStart(6,'0'),roles:[role],status:'ACTIVE',createdAt:now});
  db.sessions.set('session-'+role,{userId:role,createdAt:Date.now()});
}
const craftsman={id:'private-craftsman',userId:'CRAFTSMAN',name:'Private contact fixture',phone,phoneVisible:false,bankAccount:bank,cityId:'city-tbilisi',professionId:'prof-plumber',status:'ACTIVE',photos:[],createdAt:now,updatedAt:now};
db.craftsmen.set(craftsman.id,craftsman);
db.craftsmanListings.set(craftsman.id,{id:'listing',craftsmanId:craftsman.id,cityId:craftsman.cityId,professionId:craftsman.professionId,status:'ACTIVE',startsAt:now,expiresAt:new Date(Date.now()+180*86400000).toISOString(),createdAt:now,updatedAt:now});
db.top15Memberships.set('membership',{id:'membership',craftsmanId:craftsman.id,cityId:craftsman.cityId,professionId:craftsman.professionId,status:'ACTIVE',startsAt:now,expiresAt:new Date(Date.now()+30*86400000).toISOString()});
const standard={...craftsman,id:'standard-fixture',name:'Standard listing fixture',phone:'+995555000029'};
db.craftsmen.set(standard.id,standard);
db.craftsmanListings.set(standard.id,{...db.craftsmanListings.get(craftsman.id),id:'standard-listing',craftsmanId:standard.id});
db.top15Memberships.set('expired-fixture',{...db.top15Memberships.get('membership'),id:'expired-fixture',craftsmanId:standard.id,expiresAt:new Date(Date.now()-1000).toISOString()});
const app=express();app.use(express.json());app.use('/api/v1',apiRouter);
const server=app.listen(0,'127.0.0.1');await once(server,'listening');
const origin=`http://127.0.0.1:${server.address().port}/api/v1`;
async function request(path,role,method='GET',headers={}){
  const response=await fetch(origin+path,{method,headers:{...(role?{Authorization:'Bearer session-'+role}:{}),...headers}});
  return {status:response.status,headers:response.headers,data:await response.json()};
}
try{
  for(const path of ['/admin/craftsmen','/admin/top15/members']){
    const superadmin=await request(path,'SUPER_ADMIN');assert.equal(superadmin.status,200);
    assert.equal(superadmin.headers.get('cache-control'),'no-store');
    const record=path.endsWith('members')?superadmin.data[0]:superadmin.data.content[0];
    assert.equal(record.phone,phone);assert.equal(record.bankAccount,bank);
    if(!path.endsWith('members'))assert.equal(superadmin.data.data[0].bankAccount,bank);
    else assert.deepEqual(superadmin.data.map(member=>member.craftsmanId),[craftsman.id]);
    const staff=await request(path,'ADMIN','GET',{'X-Role':'SUPER_ADMIN'});assert.equal(staff.status,200);
    assert.ok(!JSON.stringify(staff.data).includes(bank));
    const staffRecord=path.endsWith('members')?staff.data[0]:staff.data.content[0];
    assert.equal('bankAccount' in staffRecord,false);
    if(path.endsWith('members'))assert.equal('phone' in staffRecord,false);
    else for(const {data} of [superadmin,staff]){
      const featured=data.content.find(row=>row.id===craftsman.id);
      const ordinary=data.content.find(row=>row.id===standard.id);
      assert.equal(featured.top15ExpiresAt,db.top15Memberships.get('membership').expiresAt);
      assert.equal(ordinary.top15ExpiresAt,null);
      assert.equal(ordinary.listing.expiresAt,db.craftsmanListings.get(standard.id).expiresAt);
    }
    for(const role of [undefined,'CRAFTSMAN','AD_PARTNER'])assert.equal((await request(path,role)).status,role?403:401);
  }
  db.craftsmen.delete(standard.id);db.craftsmanListings.delete(standard.id);db.top15Memberships.delete('expired-fixture');
  for(const role of ['SUPER_ADMIN','ADMIN']){
    for(const action of ['block','block','unblock','unblock']){
      const result=await request('/admin/craftsmen/'+craftsman.id+'/'+action,role,'PUT');assert.equal(result.status,200);
      assert.equal('bankAccount' in result.data.craftsman,role==='SUPER_ADMIN');
      if(role==='SUPER_ADMIN')assert.equal(result.data.craftsman.bankAccount,bank);
    }
  }
  for(const path of ['/craftsmen/'+craftsman.id,'/search?cityId=city-tbilisi&professionId=prof-plumber']){
    const result=await request(path);assert.equal(result.status,200);
    assert.ok(!JSON.stringify(result.data).includes(bank));assert.ok(!JSON.stringify(result.data).includes(phone));
  }
  craftsman.bankAccount=undefined;
  assert.equal((await request('/admin/top15/members','SUPER_ADMIN')).data[0].bankAccount,'');
  console.log('PASS: superadmin-only phone/account in listing and TOP15, uncached private responses, staff/anonymous/role-forgery isolation, public hidden-phone privacy and block/unblock serialization');
}finally{await new Promise(resolve=>server.close(resolve));}
