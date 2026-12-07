import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectWebP, MAX_PHOTO_BYTES, PhotoError } from './webp.js';
import { createSupabasePhotoStorage, PHOTO_BUCKET } from './supabase.js';
import { managedPhotoId, photoUrlFor, registrationPhotoScope } from './service.js';
import { randomBytes, randomUUID } from 'node:crypto';

const image = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoBAAEAAQAcJaACdLoAA5gA/uwmX6FPtRTsP/1On/6nT/9Tp/9SgAAA','base64');
const alpha = Buffer.from('UklGRlgAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAIAAAAAFFZQOCAwAAAA0AEAnQEqAQABAAEAHCWgAnS6AfgAA7AA/vCwN/9wcewcewcfvW//PzO7cX85gAAA','base64');
const lossless = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAEAdQsqIUuRSBiOh/AAA=','base64');
const oversized = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvIAMAAAdQlP4Xqv+BiOh/AAA=','base64');
const hasCode = (code:string) => (error:unknown) => error instanceof PhotoError && error.code===code;

test('static WebP types are identified from bytes and bounded, independent of MIME text', () => {
  for(const sample of [image,alpha,lossless]) assert.deepEqual(inspectWebP(sample),{width:1,height:1,bytes:sample.length});
  assert.throws(()=>inspectWebP(oversized),hasCode('PHOTO_DIMENSIONS_LIMIT'));
  assert.throws(()=>inspectWebP(Buffer.alloc(MAX_PHOTO_BYTES+1)),hasCode('PHOTO_TOO_LARGE'));
  for(const sample of [Buffer.from('unrelated'),image.subarray(0,image.length-1),Buffer.concat([image,Buffer.from('unrelated')])]) {
    assert.throws(()=>inspectWebP(sample),hasCode('PHOTO_INVALID_WEBP'));
  }
  const animated = Buffer.from(alpha); animated[20] |= 0x02;
  assert.throws(()=>inspectWebP(animated),hasCode('PHOTO_INVALID_WEBP'));
});

test('photo routes accept only exact app-generated IDs; registration proof stays hashed', () => {
  const id = randomUUID(), proof=randomBytes(32).toString('base64url');
  assert.equal(managedPhotoId(photoUrlFor(id)),id);
  for(const other of ['https://foo.example'+photoUrlFor(id),photoUrlFor(id)+'?x',photoUrlFor('foo')]) assert.equal(managedPhotoId(other),null);
  const scope = registrationPhotoScope(proof);
  assert.equal(scope.kind,'registration'); assert.match(scope.ownerId,/^[a-f0-9]{64}$/);
  assert.notEqual(scope.ownerId,proof);
  assert.throws(()=>registrationPhotoScope('guess'),hasCode('PHOTO_UPLOAD_NOT_FOUND'));
});

test('Storage API validates the private bucket, requests no upsert, never returns secrets, and bounds object reads', async () => {
  const key = 'managed/'+randomUUID()+'.webp';
  const project = 'https://supabase.fixture.test', secret='server-only-fixture';
  let call = 0, query = '', responseQueue:Response[] = [
    Response.json({ id: PHOTO_BUCKET, public:false, file_size_limit:100000, allowed_mime_types:['image/webp'] }),
    Response.json({url:'/object/upload/sign/'+PHOTO_BUCKET+'/'+key+'?token=a.b.c'}),
    new Response(new Uint8Array(image),{headers:{'content-type':'image/webp'}}),
    new Response(new Uint8Array(MAX_PHOTO_BYTES+1),{headers:{'content-type':'image/webp'}}),
    Response.json({signedURL:'/object/sign/'+PHOTO_BUCKET+'/'+key+'?token=d.e.f'}),
    Response.json({url:'https://elsewhere.invalid/object/upload/sign/'+PHOTO_BUCKET+'/'+key+'?token=a.b.c'}),
    Response.json([]),
  ];
  const storage = createSupabasePhotoStorage(project,secret,async (url,init)=>{
    assert.ok(String(url).startsWith(project+'/storage/v1/'));
    assert.equal(init?.redirect,'error');
    const headers=new Headers(init?.headers);
    assert.equal(headers.get('apikey'),secret);
    assert.equal(headers.get('x-upsert'),null);
    if (call===1) assert.equal(init?.body,'{}');
    if (call===4) assert.deepEqual(JSON.parse(String(init?.body)),{expiresIn:60});
    if (call===6) query=String(init?.body);
    call++;
    return responseQueue.shift()!;
  });
  assert.equal(await storage.signUpload(key),project+'/storage/v1/object/upload/sign/'+PHOTO_BUCKET+'/'+key+'?token=a.b.c');
  assert.deepEqual(await storage.read(key),image);
  await assert.rejects(storage.read(key),hasCode('PHOTO_TOO_LARGE'));
  assert.equal(await storage.signRead(key),project+'/storage/v1/object/sign/'+PHOTO_BUCKET+'/'+key+'?token=d.e.f');
  await assert.rejects(storage.signUpload(key),hasCode('PHOTO_STORAGE_UNAVAILABLE'));
  await storage.remove(key);
  assert.deepEqual(JSON.parse(query),{prefixes:[key]});
  const publicBucket = createSupabasePhotoStorage(project,secret,async ()=>Response.json({id:PHOTO_BUCKET,public:true,file_size_limit:100000,allowed_mime_types:['image/webp']}));
  await assert.rejects(publicBucket.signUpload(key),hasCode('PHOTO_STORAGE_UNAVAILABLE'));
  for (const versioning_status of ['ENABLED', 'SUSPENDED']) {
    const versioned = createSupabasePhotoStorage(project,secret,async ()=>Response.json({
      id:PHOTO_BUCKET,public:false,file_size_limit:100000,allowed_mime_types:['image/webp'],versioning_status,
    }));
    await assert.rejects(versioned.signUpload(key),hasCode('PHOTO_STORAGE_UNAVAILABLE'));
  }
});
