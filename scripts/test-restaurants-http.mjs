// Full route wiring against isolated PostgreSQL and a simulated private Storage API.
// No external requests, real bank orders or production credentials.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import express from 'express';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
for(const key of ['DATABASE_URL','SUPABASE_DB_URL','SUPABASE_DB_CA_CERT'])delete process.env[key];
process.env.NODE_ENV='test';
delete process.env.RESTAURANTS_ENABLED;delete process.env.MANAGED_PHOTOS_ENABLED;
const {apiRouter}=await import('../server/routes.ts');
const {storage}=await import('../server/storage.ts');
const {db}=await import('../server/db.ts');
const pg=await PGlite.create();
let queue=Promise.resolve();
const pool={
 async connect(){
   const previous=queue;
   let release;queue=new Promise(resolve=>{release=resolve;});
   await previous;
   return {query:async(sql,params)=>{
     // node-postgres serializes custom enum arrays as Postgres literals; PGlite
     // needs the same representation supplied explicitly for this custom type.
     const bind=params?.slice();
     if(bind&&sql.includes('$4::user_role[]')&&Array.isArray(bind[3]))bind[3]='{'+bind[3].join(',')+'}';
     const r=await pg.query(sql,bind);
     return {...r,rowCount:r.affectedRows??r.rows.length};
   },release};
 },
 async query(sql,params){const c=await this.connect();try{return await c.query(sql,params);}finally{c.release();}}
};
const bankAttempts=[];
const objects=new Map();
const image=Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoBAAEAAQAcJaACdLoAA5gA/uwmX6FPtRTsP/1On/6nT/9Tp/9SgAAA','base64');
const bucket='masterboy-managed-photos';
const originalFetch=fetch;
globalThis.fetch=async(url,options={})=>{
  const target=new URL(url);
  if(target.hostname==='test-storage.supabase.co'){
    const route=target.pathname.replace('/storage/v1','');
    const key=route.split('/').at(-1);
    if(options.method==='PUT'&&route.startsWith('/object/upload/sign/')){
      assert.equal(options.headers.Authorization,undefined);
      if(objects.has(key))return new Response(null,{status:409});
      objects.set(key,options.body);
      return Response.json({Key:key});
    }
    assert.equal(options.headers.apikey,'sb_secret_fixture');
    if(route.startsWith('/bucket/'))return Response.json({id:bucket,public:false,file_size_limit:100000,allowed_mime_types:['image/webp']});
    if(route.startsWith('/object/upload/sign/'))return Response.json({url:route+'?token=a.b.c'});
    if(route.startsWith('/object/sign/'))return Response.json({signedURL:route+'?token=a.b.c'});
    if(route.startsWith('/object/authenticated/')){
      const bytes=objects.get(key);
      return bytes?new Response(bytes,{headers:{'Content-Type':'image/webp'}}):new Response(null,{status:404});
    }
    throw new Error('Unknown fixture Storage API route: '+route);
  }
  if(target.hostname!=='127.0.0.1'){bankAttempts.push(target.origin);throw new Error('External requests prevented');}
  return originalFetch(url,options);
};
const catalog='city1';const trade='trade1';
let server;
try{
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for(const file of ['001_initial_schema.sql','003_advertisements_schema.sql','004_runtime_storage.sql','008_restaurants.sql','20261207143001_restaurant_owners.sql','20261207143100_restaurant_top15.sql','20261207144500_managed_photos.sql']){
    await pg.exec((await readFile(new URL('../migrations/'+file,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";',''));
  }
  await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES('${catalog}','ფოთი','Поти','Poti',42,41);
     INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES('${trade}','ხელოსანი','Мастер','Craft');
     INSERT INTO users(id,phone,password_hash,roles) VALUES('super','+995555399999','fixture',ARRAY['SUPER_ADMIN']::user_role[]),
       ('admin','+995555399998','fixture',ARRAY['ADMIN']::user_role[]),('existing-craft','+995555399997','fixture',ARRAY['CRAFTSMAN']::user_role[]);`);
  await pg.exec('SET ROLE masterboy_app');
  storage.pool=pool;
  db.users.clear();db.sessions.clear();db.craftsmen.clear();db.craftsmanListings.clear();db.craftsmanDrafts.clear();
  db.paymentIntents.clear();db.top15Memberships.clear();db.top15Reservations.clear();db.top15Prices.clear();db.advertisements.clear();
  db.auditLog=[];db.aiReports=[];db.supportMessages=[];db.listingPurgeLog=[];
  db.cities=[{id:catalog,name:{ka:'ფოთი',ru:'Поти',en:'Poti'},isActive:true,lat:42,lng:41}];
  db.professions=[{id:trade,name:{ka:'ხელოსანი',ru:'Мастер',en:'Craft'},isActive:true}];db.listingPrice.amountMinor=0;
  for(const [id,role,phone] of [['super','SUPER_ADMIN','+995555399999'],['admin','ADMIN','+995555399998'],['existing-craft','CRAFTSMAN','+995555399997']]){
    db.users.set(id,{id,roles:[role],phone,status:'ACTIVE',password:'fixture',createdAt:new Date().toISOString()});
    db.sessions.set(id,{userId:id,createdAt:Date.now()});
  }
  const app=express();app.use(express.json());app.use('/api/v1',apiRouter);
  await new Promise(resolve=>{server=app.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port+'/api/v1';
  const req=async(path,{method='GET',token,json,status=200}={})=>{
    const r=await fetch(origin+path,{method,redirect:'manual',headers:{...(token?{Authorization:'Bearer '+token}:{}),...(json?{'Content-Type':'application/json'}:{})},body:json?JSON.stringify(json):undefined});
    const text=await r.text();
    assert.equal(r.status,status,path+': '+text);
    try{return JSON.parse(text);}catch{return {text,location:r.headers.get('location')};}
  };
  assert.equal((await req('/restaurants/availability')).enabled,false);
  await req('/restaurants?cityId='+catalog,{status:404});
  await req('/restaurants/me/dishes',{status:404});
  assert.equal((await req('/photos/availability')).enabled,false);
  assert.equal((await req('/cities'))[0].name,'ფოთი');

  process.env.RESTAURANTS_ENABLED='true';process.env.MANAGED_PHOTOS_ENABLED='true';
  process.env.PHOTO_STORAGE_SUPABASE_URL='https://test-storage.supabase.co';
  process.env.PHOTO_STORAGE_SERVICE_KEY='sb_secret_fixture';
  const venue={cityId:catalog,name:'Our Restaurant',address:'Fixture Bank Street',phone:'+995555010123',mapsUrl:'https://www.google.com/maps?q=42,41',description:'Menu'};
  const register=phone=>req('/auth/restaurant/register',{method:'POST',json:{...venue,accountPhone:phone,password:'restaurant-fixture-strong',status:'ACTIVE'},status:201});
  const one=await register('555010321'),two=await register('+995555010322');
  assert.deepEqual(one.user.roles,['RESTAURANT_OWNER']);assert.equal(one.user.password,undefined);
  assert.equal(one.restaurant.status,'DRAFT');
  await req('/auth/restaurant/register',{method:'POST',json:{...venue,accountPhone:'555010321',password:'another-fixture-strong'},status:409});
  const logged=await req('/auth/login',{method:'POST',json:{phone:'555010321',password:'restaurant-fixture-strong'}});
  assert.equal(logged.isNewUser,false);
  assert.equal((await req('/auth/me',{token:logged.sessionToken})).id,one.user.id);
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants.length,0);
  assert.equal((await req('/restaurants/me',{token:one.sessionToken})).id,one.restaurant.id);
  await req('/admin/restaurants',{token:one.sessionToken,status:403});
  await req('/admin/restaurants',{token:'admin',status:403});
  await req('/restaurants/me/dishes',{token:'existing-craft',status:403});
  const dish=await req('/restaurants/me/dishes',{method:'POST',token:one.sessionToken,json:{name:'ხაჭაპური',description:'Fresh',priceTetri:1350,isAvailable:true,displayOrder:1,photoObjectKey:'fake.webp'},status:201});
  assert.equal(dish.photoObjectKey,null);assert.equal(dish.priceTetri,1350);
  const dishPath='/restaurants/me/dishes/'+dish.id;
  await req(dishPath,{method:'DELETE',token:two.sessionToken,status:404});
  const grant=await req(dishPath+'/photo-upload',{method:'POST',token:one.sessionToken,status:201});
  await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:grant.uploadId},status:409});
  await fetch(grant.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:image});
  const saved=await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:grant.uploadId}});
  assert.equal(saved.photoObjectKey,'/api/v1/photos/'+grant.uploadId);
  await req('/photos/'+grant.uploadId,{status:404});
  assert.match((await req(dishPath+'/photo-view',{token:one.sessionToken})).url,/test-storage\.supabase\.co/);
  await req(dishPath+'/photo-view',{token:two.sessionToken,status:404});
  await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'ACTIVE'}});
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants[0].id,one.restaurant.id);
  assert.equal((await req('/restaurants/'+one.restaurant.id+'/dishes'))[0].photoObjectKey,saved.photoObjectKey);
  assert.match((await req('/photos/'+grant.uploadId,{status:302})).location,/test-storage\.supabase\.co/);
  const invalid=await req(dishPath+'/photo-upload',{method:'POST',token:one.sessionToken,status:201});
  await fetch(invalid.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:Buffer.from('not a webp')});
  await req(dishPath+'/photo-upload',{method:'PUT',token:one.sessionToken,json:{uploadId:invalid.uploadId},status:422});
  assert.equal((await req('/restaurants/me/dishes',{token:one.sessionToken}))[0].photoObjectKey,saved.photoObjectKey);
  assert.equal((await req('/admin/restaurants',{token:'super'})).total,2);
  await req('/admin/restaurants/top15/'+catalog,{method:'PUT',token:'super',json:{amountMinor:500,campaign:null}});
  assert.equal((await req('/restaurants/me/top15',{token:one.sessionToken})).paidCheckoutAvailable,false);
  await req('/restaurants/me/top15',{method:'POST',token:one.sessionToken,json:{requestKey:randomUUID(),expectedAmountMinor:500},status:409});
  assert.equal((await req('/admin/restaurants/top15',{token:'super'}))[0].occupied,0);
  await req('/admin/restaurants/top15/'+catalog,{method:'PUT',token:'super',json:{amountMinor:500,campaign:{id:randomUUID(),limit:2,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+60000).toISOString()}}});
  const start=await req('/restaurants/me/top15',{method:'POST',token:one.sessionToken,json:{requestKey:randomUUID(),expectedAmountMinor:0},status:201});
  assert.equal(start.state,'ACTIVE');assert.equal(start.amountMinor,0);
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants[0].isTop15,true);
  assert.equal((await req('/admin/restaurants/top15',{token:'super'}))[0].occupied,1);
  await req('/admin/restaurants/'+one.restaurant.id+'/status',{method:'PATCH',token:'super',json:{status:'BLOCKED'}});
  assert.equal((await req('/restaurants?cityId='+catalog)).restaurants.length,0);
  await req('/photos/'+grant.uploadId,{status:404});

  const staged=await req('/photos/registration',{method:'POST',status:201});
  await fetch(staged.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:image});
  const newCraft=await req('/auth/craftsman/register',{method:'POST',json:{
    phone:'+995555010555',password:'craftsman-fixture-strong',name:'Fixture Craftsman',cityId:catalog,
    professionId:trade,bankAccount:'fixture-legacy-only',photos:[],
  },status:201});
  // In the legacy branch this is queued by server.ts on response finish.
  await db.persistRuntimeState();
  assert.equal((await req('/auth/me',{token:newCraft.sessionToken})).roles[0],'CRAFTSMAN');
  const attach=await req('/craftsmen/me/photo-upload/registration',{method:'POST',token:newCraft.sessionToken,json:{uploadId:staged.uploadId,proof:staged.proof}});
  assert.equal(attach.photo.url,'/api/v1/photos/'+staged.uploadId);
  await req('/photos/'+staged.uploadId,{status:302});
  const replacement=await req('/craftsmen/me/photo-upload',{method:'POST',token:newCraft.sessionToken,status:201});
  await fetch(replacement.uploadUrl,{method:'PUT',headers:{'Content-Type':'image/webp'},body:image});
  const replaced=await req('/craftsmen/me/photo-upload',{method:'PUT',token:newCraft.sessionToken,json:{uploadId:replacement.uploadId}});
  assert.equal(replaced.photo.id,attach.photo.id);
  await req('/photos/'+staged.uploadId,{status:404});
  assert.ok(objects.has(staged.uploadId+'.webp'),'old bytes retained during rollback window');
  await req('/photos/'+replacement.uploadId,{status:302});
  const rows=await storage.loadRuntimeCollection('craftsmen');
  assert.equal(rows[newCraft.craftsman.id].photos[0].url,replaced.photo.url);
  delete process.env.MANAGED_PHOTOS_ENABLED;
  await req('/craftsmen/me/photo-upload',{method:'POST',token:newCraft.sessionToken,status:404});
  await req('/photos/'+replacement.uploadId,{status:302});
  assert.deepEqual(bankAttempts,[]);
  console.log('PASS: existing city/craftsman/auth, flags, owner and admin ACL, atomic photos, private read, persistent profile, public restaurant and free TOP15; no bank traffic');
}finally{
  globalThis.fetch=originalFetch;
  server?.close();storage.pool=null;await pg.close();
}
