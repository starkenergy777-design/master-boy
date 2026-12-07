import assert from 'node:assert/strict';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { test } from 'node:test';
import { createSupabasePhotoStorage, PHOTO_BUCKET } from './supabase.js';
import { inspectWebP, MAX_PHOTO_BYTES, PhotoError } from './webp.js';

// Real loopback HTTP/streams; deliberately not a running Supabase deployment.
// Route shapes from Supabase Storage 686ececbbf8ae0b5b9dbc76260cf8e5aca46c268:
// src/http/routes/object/{getSignedUploadURL,uploadSignedObject,getSignedURL,getObject,deleteObjects}.ts,
// src/http/routes/bucket/getBucket.ts, src/storage/{object,uploader}.ts.
const projectOrigin = 'https://supabase.fixture.invalid';
const key = 'managed/' + randomUUID() + '.webp';
const fullKey = PHOTO_BUCKET + '/' + key;
const secret = 'sb_secret_local-fixture-never-used-externally';
const fixtureSigningKey = 'isolated-fixture-only';
const image = Buffer.from('UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoBAAEAAQAcJaACdLoAA5gA/uwmX6FPtRTsP/1On/6nT/9Tp/9SgAAA', 'base64');

type Claims = { url: string; scope: 'upload' | 'download'; upsert?: false; exp: number };
const sign = (claims: Claims) => {
  const part = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url') + '.' + Buffer.from(JSON.stringify(claims)).toString('base64url');
  return part + '.' + createHmac('sha256', fixtureSigningKey).update(part).digest('base64url');
};
function verify(token: string | null, path: string, scope: Claims['scope']) {
  if (!token) return false;
  try {
    const chunks = token.split('.');
    if (chunks.length !== 3) return false;
    const actual = Buffer.from(chunks[2], 'base64url');
    const expected = createHmac('sha256', fixtureSigningKey).update(chunks.slice(0, 2).join('.')).digest();
    const claims = JSON.parse(Buffer.from(chunks[1], 'base64url').toString()) as Claims;
    return actual.length === expected.length && timingSafeEqual(actual, expected) &&
      claims.url === path && claims.scope === scope && claims.exp * 1000 > Date.now() &&
      (scope !== 'upload' || claims.upsert === false);
  } catch { return false; }
}
async function body(req: IncomingMessage, limit = 131072) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    assert.ok(size <= limit, 'fixture request exceeded limit');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}
const json = (res: ServerResponse, status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
const checksum = (buffer: Buffer) => createHash('sha256').update(buffer).digest('hex');

test('Supabase source-shaped HTTP round-trip: binary direct PUT, scoped nonce, no overwrites, private GET, cleanup', async t => {
  let current: Buffer | undefined;
  const trace: string[] = [];
  const errors: unknown[] = [];
  const server = createServer((req, res) => {
    void dispatch(req, res).catch(error => {
      errors.push(error);
      if (!res.headersSent) json(res, 500, {});
      else res.destroy();
    });
  });
  async function dispatch(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url!, 'http://localhost');
    const path = url.pathname.replace(/^\/storage\/v1/, '');
    trace.push(req.method + ' ' + path);
    const authenticated = req.headers.apikey === secret;
    if (req.method === 'GET' && path === '/bucket/' + PHOTO_BUCKET && authenticated) {
      assert.equal(req.headers.authorization, undefined, 'sb_secret_ keys use only apikey');
      return json(res, 200, { id: PHOTO_BUCKET, public: false, file_size_limit: MAX_PHOTO_BYTES, allowed_mime_types: ['image/webp'], versioning_status: 'DISABLED' });
    }
    if (req.method === 'POST' && path === '/object/upload/sign/' + fullKey && authenticated) {
      assert.equal(req.headers['x-upsert'], undefined);
      assert.deepEqual(JSON.parse((await body(req)).toString()), {});
      const token = sign({url: fullKey, scope: 'upload', exp: Math.trunc(Date.now() / 1000) + 7200, upsert: false});
      return json(res, 200, {url: path + '?token=' + token, token});
    }
    if (req.method === 'PUT' && path === '/object/upload/sign/' + fullKey) {
      assert.equal(req.headers.apikey, undefined);
      assert.equal(req.headers.authorization, undefined);
      assert.equal(req.headers.cookie, undefined);
      if (!verify(url.searchParams.get('token'), fullKey, 'upload')) return json(res, 403, {});
      if (current) return json(res, 400, { code: 'KeyAlreadyExists' });
      if (req.headers['content-type'] !== 'image/webp') return json(res, 415, {});
      const photo = await body(req);
      if (photo.length > MAX_PHOTO_BYTES) return json(res, 413, {});
      current = photo;
      return json(res, 200, { Key:fullKey });
    }
    if (req.method === 'GET' && path === '/object/authenticated/' + fullKey && authenticated) {
      if (!current) return json(res, 404, { code: 'NoSuchKey' });
      return res.writeHead(200, { 'content-type': 'image/webp', 'content-length': current.length }).end(current);
    }
    if (req.method === 'POST' && path === '/object/sign/' + fullKey && authenticated) {
      assert.deepEqual(JSON.parse((await body(req)).toString()), { expiresIn: 60 });
      if (!current) return json(res, 404, { code: 'NoSuchKey' });
      const token = sign({url: fullKey, scope: 'download', exp: Math.trunc(Date.now() / 1000) + 60});
      return json(res, 200, {signedURL:path+'?token='+token});
    }
    if (req.method === 'GET' && path === '/object/sign/' + fullKey && verify(url.searchParams.get('token'), fullKey, 'download') && current) {
      return res.writeHead(200, { 'content-type': 'image/webp', 'content-length': current.length }).end(current);
    }
    if (req.method === 'DELETE' && path === '/object/' + PHOTO_BUCKET && authenticated) {
      assert.deepEqual(JSON.parse((await body(req)).toString()), { prefixes:[key] });
      current = undefined;
      return json(res, 200, []);
    }
    return json(res, 404, {});
  }
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise<void>(resolve => server.close(() => resolve())); });
  const address = server.address() as {port: number};
  const transport: typeof fetch = (resource, init) => {
    const url = new URL(String(resource));
    assert.equal(url.origin, projectOrigin, 'no real network access');
    return fetch('http://127.0.0.1:'+address.port+url.pathname+url.search, init);
  };
  const adapter = createSupabasePhotoStorage(projectOrigin, secret, transport);
  const rejectCode = (code: string) => (error: unknown) => error instanceof PhotoError && error.code === code;
  await assert.rejects(adapter.read(key), rejectCode('PHOTO_NOT_UPLOADED'));
  const signedUpload = await adapter.signUpload(key);
  const proof = new URL(signedUpload).searchParams.get('token')!;
  const directUpload = (url: string, bytes: Buffer, headers: Record<string,string> = {}) =>
    transport(url, {method: 'PUT', body: new Uint8Array(bytes), credentials:'omit', headers: {'content-type':'image/webp', ...headers}});
  assert.equal((await directUpload(signedUpload.replace(proof, sign({url:fullKey,scope:'upload',upsert:false,exp:0})),image)).status,403);
  assert.equal((await directUpload(signedUpload, Buffer.alloc(MAX_PHOTO_BYTES+1))).status,413);
  assert.equal((await directUpload(signedUpload, image, {'content-type':'image/png'})).status,415);
  assert.equal((await directUpload(signedUpload, image)).status,200);
  assert.equal((await directUpload(signedUpload, Buffer.from(image).fill(0), {'x-upsert':'true'})).status,400);
  assert.equal(checksum(await adapter.read(key)),checksum(image));
  assert.deepEqual(inspectWebP(await adapter.read(key)),{width:1,height:1,bytes:image.length});
  assert.equal((await transport(projectOrigin+'/storage/v1/object/public/'+fullKey)).status,404);
  const download = await adapter.signRead(key);
  assert.equal((await transport(download.replace('/object/sign/', '/object/upload/sign/'), {method:'PUT',body:new Uint8Array(image)})).status,403);
  assert.equal(checksum(Buffer.from(await (await transport(download)).arrayBuffer())),checksum(image));
  await adapter.remove(key);
  await assert.rejects(adapter.read(key),rejectCode('PHOTO_NOT_UPLOADED'));
  assert.ok(trace.includes('PUT /object/upload/sign/'+fullKey));
  assert.deepEqual(errors,[]);
});
