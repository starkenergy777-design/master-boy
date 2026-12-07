import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compressDishPhoto } from '../restaurants/compressDishPhoto.js';

const fakeWindowStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (key: string) => fakeWindowStorage.get(key) ?? null,
  setItem: (key: string, value: string) => fakeWindowStorage.set(key, value),
  removeItem: (key: string) => fakeWindowStorage.delete(key),
} });
const { uploadManagedPhoto, uploadCraftsmanPhoto, stageRegistrationPhoto, attachRegistrationPhoto } = await import('./managedPhoto.js');
const { api } = await import('../api.js');

type Transfer = { method: string; url: string; headers: Record<string, string>; credentials: boolean; body: Blob };
const transfers: Transfer[] = [];
let failTransfer = false;
class FakeRequest {
  private method = '';
  private url = '';
  private headers: Record<string, string> = {};
  upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
  withCredentials = false;
  status = 0;
  onload?: () => void;
  open(method: string, url: string) { this.method = method; this.url = url; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(body: Blob) {
    transfers.push({ method: this.method, url: this.url, headers: this.headers, body, credentials: this.withCredentials });
    this.upload.onprogress?.({ lengthComputable: true, loaded: 5, total: 10 });
    this.status = failTransfer ? 500 : 200;
    this.onload?.();
  }
}
Object.defineProperty(globalThis, 'XMLHttpRequest', { configurable: true, value: FakeRequest });
const grant = { uploadId: 'photo-id', uploadUrl: 'https://example.invalid/storage/upload?token=test-signed-grant', expiresAt: '2030-01-01' };
const webp = new Blob(['only-compressed-bytes'], { type: 'image/webp' });

test('direct transfer sends only WebP, reports progress, and forwards no credentials', async () => {
  const progress: number[] = [];
  await uploadManagedPhoto(grant, webp, value => progress.push(value));
  assert.deepEqual(progress, [0, 50, 100]);
  assert.deepEqual(transfers.at(-1), {
    method: 'PUT', url: grant.uploadUrl, headers: { 'Content-Type': 'image/webp' }, body: webp, credentials: false,
  });
  await assert.rejects(uploadManagedPhoto({ ...grant, uploadUrl: 'http://example.invalid/foo' }, webp, () => {}), /INVALID_UPLOAD_URL/);
  await assert.rejects(uploadManagedPhoto(grant, new Blob(['jpeg'], { type: 'image/jpeg' }), () => {}), /INVALID_PHOTO/);
});

test('craftsman replacement commits only after transfer; registration proof only reaches authenticated attach', async () => {
  const calls: { url: string; options: RequestInit }[] = [];
  const restoreFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const path = String(url);
    calls.push({ url: path, options: options ?? {} });
    const response = path.endsWith('/registration') && !path.includes('/craftsmen/')
      ? { ...grant, proof: 'draft-secret' }
      : options?.method === 'PUT'
        ? { photo: { url: '/api/v1/photos/photo-id' } }
        : grant;
    return new Response(JSON.stringify(response), { headers: { 'Content-Type': 'application/json' } });
  };
  try {
    api.setToken('test-session');
    failTransfer = true;
    await assert.rejects(uploadCraftsmanPhoto(webp, () => {}), /UPLOAD_FAILED/);
    assert.deepEqual(calls.map(x => x.options.method), ['POST']);
    failTransfer = false;
    await uploadCraftsmanPhoto(webp, () => {});
    assert.deepEqual(calls.slice(1).map(x => x.options.method), ['POST', 'PUT']);
    assert.deepEqual(JSON.parse(String(calls.at(-1)!.options.body)), { uploadId: grant.uploadId });
    api.setToken(null);
    const draft = await stageRegistrationPhoto(webp, () => {});
    assert.equal(new Headers(calls.at(-1)!.options.headers).get('Authorization'), null);
    api.setToken('new-account-session');
    await attachRegistrationPhoto(draft);
    assert.equal(new Headers(calls.at(-1)!.options.headers).get('Authorization'), 'Bearer new-account-session');
    assert.deepEqual(JSON.parse(String(calls.at(-1)!.options.body)), { uploadId: grant.uploadId, proof: 'draft-secret' });
  } finally { globalThis.fetch = restoreFetch; api.setToken(null); }
});

test('compressor bounds output dimensions and byte size and closes decoder on success and error', async () => {
  let closed = 0;
  let attempted = 0;
  const original = new File(['image'], 'a.jpg', { type: 'image/jpeg' });
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 2000, height: 1500, close: () => { closed++; } }) });
  const dimensions: number[][] = [];
  const canvas = { width: 0, height: 0,
    getContext: () => ({ drawImage: (_source: unknown, _x: number, _y: number, width: number, height: number) => dimensions.push([width, height]) }),
    toBlob: (callback: (blob: Blob) => void) => {
      const size=++attempted===1?100_002:99_998;
      const bytes=Buffer.alloc(size);
      bytes.write('RIFF',0);bytes.writeUInt32LE(size-8,4);bytes.write('WEBPVP8L',8);bytes.writeUInt32LE(size-20,16);
      callback(new Blob([bytes],{type:'image/webp'}));
    },
  };
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { createElement: () => canvas } });
  const result = await compressDishPhoto(original);
  assert.equal(result.type, 'image/webp');
  assert.equal(result.size, 99_998);
  assert.deepEqual(dimensions, [[800, 600]]);
  assert.equal(closed, 1);
  assert.deepEqual([canvas.width, canvas.height], [0, 0]);
  await assert.rejects(compressDishPhoto(new File(['gif'], 'a.gif', { type: 'image/gif' })));
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: async () => ({ width: 10000, height: 10000, close: () => { closed++; } }) });
  await assert.rejects(compressDishPhoto(original), /Invalid image dimensions/);
  assert.equal(closed, 2);
});

test('canvas ICC metadata is stripped without removing pixels or alpha',async()=>{
  const {stripWebPMetadata}=await import('../restaurants/compressDishPhoto.js');
  const chunk=(kind:string,payload:Buffer)=>{
    const header=Buffer.alloc(8);header.write(kind);header.writeUInt32LE(payload.length,4);
    return Buffer.concat([header,payload,...(payload.length%2?[Buffer.alloc(1)]:[])]);
  };
  const extended=Buffer.alloc(10);extended[0]=0x30;
  const rgba=chunk('ALPH',Buffer.from([0,255]));
  const frame=chunk('VP8 ',Buffer.from('001234','hex'));
  const contents=Buffer.concat([chunk('VP8X',extended),chunk('ICCP',Buffer.from('fixture')),rgba,frame]);
  const head=Buffer.from('RIFF0000WEBP');head.writeUInt32LE(contents.length+4,4);
  const clean=Buffer.from(await (await stripWebPMetadata(new Blob([Buffer.concat([head,contents])],{type:'image/webp'}))).arrayBuffer());
  assert.equal(clean[20],0x10);
  assert.equal(clean.includes('ICCP'),false);
  assert.equal(clean.readUInt32LE(4),clean.length-8);
  assert.deepEqual(clean.subarray(30),Buffer.concat([rgba,frame]));
});
