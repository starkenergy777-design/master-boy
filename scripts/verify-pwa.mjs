import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path));
const manifest = JSON.parse(read('public/manifest.json').toString('utf8'));
const html = read('index.html').toString('utf8');
const worker = read('public/sw.js').toString('utf8');
const bootstrap = read('public/app-bootstrap.js').toString('utf8');

assert.match(html, /rel="manifest" href="\/manifest.json"/);
assert.equal(manifest.start_url, '/');
assert.equal(manifest.scope, '/');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.prefer_related_applications, false);
assert.equal(manifest.id, '/');
assert.doesNotMatch(html,/user-scalable=no|maximum-scale=1\.0/);
for (const icon of manifest.icons) {
  assert.equal(icon.type, 'image/png');
  assert.ok(icon.src.startsWith('/icons/'));
  const bytes = read('public' + icon.src);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  assert.equal(icon.sizes, width + 'x' + height);
  assert.equal(width, height);
  assert.ok(width === 192 || width === 512);
}
assert.ok(manifest.icons.some((icon) => icon.purpose.split(/\s+/).includes('maskable')));
assert.ok(manifest.icons.some((icon) => icon.purpose.split(/\s+/).includes('any')));

const workerHandlers = new Map();
let precached;
let installation;
let networkFailure=false;
const deleted=[];
const cacheWrites=[];
runInNewContext(worker, {
  self: { addEventListener: (type, fn) => workerHandlers.set(type, fn), skipWaiting() {}, location:{origin:'https://master-boy.example'}, clients:{async claim(){}} },
  caches: { async keys(){return ['master-boy-v5','master-boy-v6','master-boy-v7','unrelated-cache'];}, async delete(key){deleted.push(key);}, async open() { return { async addAll(paths) { precached = [...paths];cacheWrites.push(...paths); }, async match(){return undefined;} }; } },
  URL, Response, fetch:async request=>{if(networkFailure)throw Error('offline');return new Response('live');}, console,
}, { timeout: 2000 });
workerHandlers.get('install')({ waitUntil(work) { installation = work; } });
await installation;
const manifestIconPaths = [...new Set(manifest.icons
  .filter(({ purpose }) => purpose.split(/\s+/).includes('any'))
  .map(({ src }) => src))];
assert.deepEqual(precached, ['/manifest.json', ...manifestIconPaths]);
const iconBytes = manifestIconPaths.reduce((total, src) => total + read('public' + src).length, 0);
assert.ok(iconBytes <= 500_000, 'Precached manifest icons must stay under 500 kB total');
const activation=workerHandlers.get('activate');
let activated;activation({waitUntil(p){activated=p;}});
await activated;
assert.deepEqual(deleted,['master-boy-v5','master-boy-v6']);
const send=(path,mode='cors',method='GET')=>{
  let result;
  workerHandlers.get('fetch')({request:{url:new URL(path,'https://master-boy.example').href,mode,method},respondWith(p){result=p;}});
  return result;
};
assert.equal(send('/api/v1/auth/me'),undefined,'private APIs bypass cache');
assert.equal(send('/api/v1/auth/login','cors','POST'),undefined,'password submissions bypass cache');
assert.equal(send('/api/v1/restaurants/me/dishes/x/photo-view'),undefined,'private photos bypass cache');
assert.equal(send('/assets/index-a1.js'),undefined,'bundle uses browser network: no missing Response fallback');
assert.equal(send('/unknown-private.png'),undefined,'arbitrary image requests bypass cache');
assert.equal(send('https://other.example/icons/pwa-192.png'),undefined,'external requests bypass cache');
assert.equal(await (await send('/','navigate')).text(),'live');
networkFailure=true;
const offline=await send('/ru/?secret=DO-NOT-CACHE','navigate');
assert.equal(offline.status,503);
assert.equal(offline.headers.get('Cache-Control'),'no-store');
const body=await offline.text();
assert.match(body,/Нет подключения/);
assert.match(body,/href=""/);
assert.doesNotMatch(body,/DO-NOT-CACHE|<script/);
assert.equal((await send('/icons/pwa-192.png')).type,'error');
assert.deepEqual(cacheWrites,precached,'no navigational, credential, API or arbitrary content stored');
assert.match(bootstrap, /serviceWorker\.register\('\/sw\.js'\)/);
assert.match(bootstrap, /beforeinstallprompt/);
assert.match(bootstrap, /appinstalled/);
assert.doesNotMatch(bootstrap, /mb-install-dismissed/);
new Function(bootstrap);
new Function(worker);
console.log('PWA static checks passed: manifest, PNG dimensions, service worker and install prompt.');
