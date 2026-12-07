// Isolated PostgreSQL (WASM), never opens a network/database connection.
// Run: PHOTO_PGLITE_MODULE=/path/to/pglite/dist/index.js node --import tsx scripts/test-managed-photos-isolated.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { createPhotoService, photoUrlFor, registrationPhotoScope } from '../server/photos/service.ts';
const { PGlite } = await import(process.env.PHOTO_PGLITE_MODULE || '@electric-sql/pglite');
const pg = await PGlite.create();
const pool = { query:(q,v)=>pg.query(q,v), connect:async()=>({query:(q,v)=>pg.query(q,v),release(){}}) };
const image = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoBAAEAAQAcJaACdLoAA5gA/uwmX6FPtRTsP/1On/6nT/9Tp/9SgAAA','base64');
const object = id => 'managed/'+id+'.webp';
const store = new Map();
const deleted = [];
let failRemoval = false;
const storage = {
  async signUpload(key) { return 'https://upload.example/'+key; },
  async read(key) { if(!store.has(key)) throw Error('missing storage fixture'); return store.get(key); },
  async signRead(key) { assert.ok(store.has(key)); return 'https://download.example/'+key; },
  async remove(key) { if(failRemoval) throw Error('retry'); store.delete(key); deleted.push(key); }
};
const tx = async work=>{const c=await pool.connect();await c.query('BEGIN');try{const res=await work(c);await c.query('COMMIT');return res;}catch(e){await c.query('ROLLBACK');throw e;}};
const migration = async name => (await readFile(new URL('../migrations/'+name,import.meta.url),'utf8')).replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";','');
const rejectCode = (code) => err => err?.code===code;
try {
  await pg.exec('CREATE ROLE anon; CREATE ROLE authenticated;');
  for(const file of ['001_initial_schema.sql','003_advertisements_schema.sql','004_runtime_storage.sql','20261207143001_restaurant_owners.sql','20261207144500_managed_photos.sql']) await pg.exec(await migration(file));
  for(const role of ['anon','authenticated']) {
    await pg.exec('SET ROLE '+role);
    await assert.rejects(pg.query('SELECT * FROM masterboy_photos.uploads'),/permission denied/);
    await pg.exec('RESET ROLE');
  }
  await pg.exec(`INSERT INTO cities(id,name_ka,name_ru,name_en,lat,lng) VALUES('city','ქალაქი','Город','City',42,42);
    INSERT INTO professions(id,name_ka,name_ru,name_en) VALUES('trade','ხელოსანი','Мастер','Craft');
    INSERT INTO users(id,phone,password_hash,roles) VALUES('owner','+995555000001','test',ARRAY['CRAFTSMAN']::user_role[]),('other','+995555000002','test',ARRAY['CRAFTSMAN']::user_role[]);
    INSERT INTO craftsmen(id,user_id,name,phone,city_id,profession_id,status) VALUES('craft','owner','Craft','+995555000001','city','trade','ACTIVE');
    INSERT INTO craftsman_photos(id,craftsman_id,url) VALUES('photo','craft','https://legacy.example/photo.webp');
    INSERT INTO craftsman_listings(id,craftsman_id,city_id,profession_id,status,expires_at) VALUES('listing','craft','city','trade','ACTIVE',NOW()+interval '1 day');
    INSERT INTO restaurants(id,owner_user_id,city_id,name,address,phone,latitude,longitude,status) VALUES('restaurant','other','city','Restaurant','Address','+995555000002',42,42,'ACTIVE');
    INSERT INTO restaurant_dishes(id,restaurant_id,name,price_tetri) VALUES('dish','restaurant','Dish',500);`);
  const service = createPhotoService(pool,storage);
  const scope={kind:'craftsman',ownerId:'owner',targetId:'craft'};
  const dishScope={kind:'restaurant-dish',ownerId:'other',targetId:'dish'};
  const fixture = async scope=>{const receipt=await service.reserve(scope);store.set(object(receipt.uploadId),image);return receipt;};
  const selectPhoto = async ()=>(await pg.query("SELECT url FROM craftsman_photos WHERE id='photo'")).rows[0].url;
  const replace = (db,url)=>db.query("UPDATE craftsman_photos SET url=$1 WHERE id='photo'",[url]);
  await pg.exec('SET ROLE masterboy_app');
  const first = await fixture(scope);
  await assert.rejects(service.verify(first.uploadId,{...scope,ownerId:'other'}),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  await assert.rejects(service.publicReadUrl(first.uploadId),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  const prepared = await service.verify(first.uploadId,scope);
  await assert.rejects(tx(db=>service.commit(db,prepared,async url=>{await replace(db,url);throw Error('simulated persistence rollback');})),/rollback/);
  assert.equal(await selectPhoto(),'https://legacy.example/photo.webp');
  assert.equal(deleted.length,0);
  await tx(db=>service.commit(db,prepared,url=>replace(db,url)));
  assert.equal(await selectPhoto(),photoUrlFor(first.uploadId));
  assert.equal(await service.publicReadUrl(first.uploadId),'https://download.example/'+object(first.uploadId));
  await assert.rejects(tx(db=>service.commit(db,prepared,url=>replace(db,url))),rejectCode('PHOTO_UPLOAD_EXPIRED_OR_USED'));
  const second=await fixture(scope), prepared2=await service.verify(second.uploadId,scope);
  await tx(db=>service.commit(db,prepared2,url=>replace(db,url)));
  assert.equal(await selectPhoto(),photoUrlFor(second.uploadId));assert.ok(store.has(object(first.uploadId)));
  const restarted=createPhotoService(pool,storage);
  await assert.rejects(restarted.publicReadUrl(first.uploadId),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  assert.match(await restarted.publicReadUrl(second.uploadId),/\/managed\//);
  await pg.query("UPDATE craftsman_listings SET expires_at=NOW()-interval '1 day' WHERE id='listing'");
  await assert.rejects(restarted.publicReadUrl(second.uploadId),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  assert.match(await restarted.ownerReadUrl(second.uploadId,scope),/\/managed\//);
  await pg.exec('RESET ROLE');
  const dish=await fixture(dishScope), dishProof=await service.verify(dish.uploadId,dishScope);
  await tx(db=>service.commit(db,dishProof,async url=>{await db.query("UPDATE restaurant_dishes SET photo_object_key=$1 WHERE id='dish'",[url]);}));
  await pg.exec('SET ROLE masterboy_app');
  assert.match(await service.publicReadUrl(dish.uploadId),/\/managed\//);
  await pg.exec('RESET ROLE');
  await pg.query("UPDATE restaurant_dishes SET is_available=false WHERE id='dish'");
  await pg.exec('SET ROLE masterboy_app');
  await assert.rejects(service.publicReadUrl(dish.uploadId),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  await tx(db=>service.retire(db,dishScope,'https://legacy.example/index.png'));
  await tx(db=>service.retire(db,dishScope,photoUrlFor(dish.uploadId)));
  const guest=await service.reserveRegistration(), draft=registrationPhotoScope(guest.draftProof);
  store.set(object(guest.uploadId),image);
  await assert.rejects(service.verify(guest.uploadId,registrationPhotoScope(randomBytes(32).toString('base64url'))),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  const guestVerified=await service.verify(guest.uploadId,draft);
  await tx(db=>service.stage(db,guestVerified));
  await assert.rejects(service.publicReadUrl(guest.uploadId),rejectCode('PHOTO_UPLOAD_NOT_FOUND'));
  await tx(db=>service.publishStaged(db,guest.uploadId,draft,scope,url=>replace(db,url)));
  assert.equal(await selectPhoto(),photoUrlFor(guest.uploadId));
  const abandoned=await fixture(scope);
  assert.deepEqual(await service.cleanup(),{removed:0,failures:0});
  await pg.query("UPDATE masterboy_photos.uploads SET expires_at=NOW()-interval '1 day',purge_after=NOW()-interval '1 day' WHERE state<>'ACTIVE'");
  failRemoval=true;
  assert.deepEqual(await service.cleanup(1),{removed:0,failures:1});
  assert.equal(deleted.length,0);
  failRemoval=false;
  await pg.query("UPDATE masterboy_photos.uploads SET purge_after=NOW()-interval '1 day' WHERE state<>'ACTIVE'");
  assert.deepEqual(await service.cleanup(),{removed:4,failures:0});
  assert.ok(deleted.includes(object(abandoned.uploadId)));
  assert.ok(store.has(object(guest.uploadId)));
  assert.equal(await selectPhoto(),photoUrlFor(guest.uploadId));
  console.log('PASS managed photos: private RLS, scoped upload, malformed claim denial, durable replacement/rollback, restart, photo visibility, pre-auth hashed proof and staged claim, delayed/retried cleanup; old and external URLs retained on failure.');
} finally { await pg.close(); }
