// Isolated HTTP regression checks; never connects to Supabase or creates accounts.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import type { Craftsman } from './server/types.js';
process.env.NODE_ENV = 'test';
process.env.RESTAURANTS_ENABLED = 'true';
process.env.EVENTS_DIRECTORY_ENABLED = 'true';
delete process.env.DATABASE_URL;
delete process.env.SUPABASE_DB_URL;
const { default: express } = await import('express');
const { seoRouter, escapeHtml } = await import('./server/seo.js');
const { db } = await import('./server/db.js');
const { platformInformationHandler } = await import('./server/platformInformation.js');
process.env.APP_ORIGIN = 'https://master-boy.onrender.com';
const app = express();
app.get('/api/v1/platform-information', platformInformationHandler);
app.use(seoRouter('dist/index.html'));
const listener = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => listener.once('listening', resolve));
const port = (listener.address() as {port:number}).port;
try {
  const get = (path: string) => fetch(`http://127.0.0.1:${port}${path}`);
  const legacy = 'master-boy.onrender.com';
  const primary = 'https://masterboy.ge';
  const probe = (path: string, method = 'GET', host = legacy) =>
    new Promise<{status: number | undefined, location?: string, cache?: string}>((resolve, reject) => {
      const call = request({
        hostname: '127.0.0.1', port, method, path,
        headers: { Host: host, 'X-Forwarded-Host': legacy }
      }, response => {
        response.resume();
        response.on('end', () => resolve({
          status: response.statusCode, location: response.headers.location, cache: response.headers['cache-control']
        }));
      });
      call.on('error', reject);
      call.end();
    });
  for (const path of [
    '/', '/robots.txt', '/sitemap.xml', '/ru/profesiebi/prof-sewer-cleaning',
    '/en/xelosani/example?professionId=prof-sewer-cleaning&lang=en',
    '/?bog_order=test%2Fid&ref=first+last&ref=2', '/?restaurant_registration_order=sample',
    '/%E1%83%90?next=https%3A%2F%2Fexample.org', '//example.org/path'
  ]) {
    for (const method of ['GET', 'HEAD']) {
      const result = await probe(path, method);
      assert.equal(result.status, 301, path);
      assert.equal(result.location, primary + path);
      assert.equal(new URL(result.location).origin, primary);
      if (path.includes('?')) assert.equal(result.cache, 'private, no-store');
    }
  }
  assert.equal((await probe('/index.html?ref=abc')).location, primary + '/?ref=abc');
  assert.equal((await probe('/favicon.ico')).location, primary + '/icons/icon-192.jpg');
  assert.equal((await probe('/tools', 'GET', 'www.masterboy.ge')).location, primary + '/tools');
  assert.equal((await probe('/', 'GET', 'MASTER-BOY.onrender.com:443')).location, primary + '/');
  for (const host of ['masterboy.ge', 'master-boy.onrender.com.example.org', 'localhost']) {
    assert.equal((await probe('/', 'GET', host)).status, 200);
  }
  for (const path of ['/api/v1/payments/bog/callback', '/api/v1/platform-information', '/health', '/ping',
    '/sw.js', '/manifest.json', '/icons/pwa-192.png', '/assets/app.js', '/cabinet-preview/cabinet-preview.js', '/desktop-business.css']) {
    assert.equal((await probe(path)).location, undefined, path);
  }
  for (const method of ['POST', 'OPTIONS', 'PUT']) {
    assert.equal((await probe('/', method)).location, undefined);
    assert.equal((await probe('/api/v1/payments/bog/callback', method)).location, undefined);
  }
  const home = await get('/');
  const favicon = await fetch(`http://127.0.0.1:${port}/favicon.ico`, { redirect: 'manual' });
  assert.equal(favicon.status, 301);
  assert.equal(favicon.headers.get('location'), '/icons/icon-192.jpg');
  assert.equal(favicon.headers.get('x-robots-tag'), null);
  const html = await home.text();
  assert.equal(home.status, 200);
  assert.match(html, /google-site-verification/);
  assert.match(html, /<title>Master Boy \| მასტერ ბოი — ხელოსნები, რესტორნები და ბინები საქართველოში<\/title>/);
  assert.match(html, /<meta name="description" content="[^"]*რესტორანი[^"]*საცხობი ან ბინა დასასვენებლად/);
  assert.match(html, /<meta property="og:title" content="[^"]*ხელოსნები, რესტორნები და ბინები/);
  assert.match(html, /<meta property="og:description" content="[^"]*რესტორანი/);
  assert.match(html, /<link rel="canonical" href="https:\/\/masterboy.ge\/"/);
  assert.match(html, /id="mb-public-page"/);
  assert.match(html, /mb-initial-loader/);
  assert.match(html, /<script[^>]+src="\/assets\//);
  assert.doesNotMatch(html, /<main style="max-width:512px/);
  assert.equal((html.match(/id="root"/g) || []).length, 1);
  assert.match(html, /<a href="\/profesiebi\/prof-plumber">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/masterboy.ge\/"/);
  const schema = (body: string) => JSON.parse(body.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1]);
  assert.equal(schema(html)['@graph'][0]['@type'], 'WebSite');
  const sitemap = await (await get('/sitemap.xml')).text();
  for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const target = url.replaceAll('&amp;', '&');
    const result = await probe(target.slice(primary.length));
    assert.equal(result.status, 301, target);
    assert.equal(result.location, target);
  }
  assert.ok((await (await get('/robots.txt')).text()).includes('Sitemap: https://masterboy.ge/sitemap.xml'));
  assert.ok(!sitemap.includes('master-boy.onrender.com'));
  for (const [, url] of sitemap.matchAll(/(?:<loc>|href=")(https?:[^"<]+)/g)) assert.equal(new URL(url).origin, 'https://masterboy.ge');
  assert.equal((sitemap.match(/<loc>/g) || []).length, 106);
  assert.match(sitemap, /xmlns:xhtml="http:\/\/www.w3.org\/1999\/xhtml"/);
  assert.match(sitemap, /<loc>https:\/\/masterboy.ge\/ru\/profesiebi\/prof-plumber<\/loc>/);
  const { craftSeoLanguages, localizedCraftPath } = await import('./src/craftSeo.js');
  const { profileSeo } = await import('./src/profileSeo.js');
  assert.match(html, /href="\/restaurants"/);
  for (const lang of craftSeoLanguages) {
    const route = localizedCraftPath('/restaurants', lang);
    const result = await get(route);
    const page = await result.text();
    assert.equal(result.status, 200);
    assert.ok(sitemap.includes(`<loc>https://masterboy.ge${route}</loc>`));
    assert.ok(page.includes(`<link rel="canonical" href="https://masterboy.ge${route}"`));
    assert.equal(schema(page)['@graph'][0].inLanguage,lang);
    assert.ok(page.includes('"screen":"restaurants"'));
    for (const alt of [...craftSeoLanguages,'x-default']) assert.ok(page.includes(`hreflang="${alt}"`));
  }
  process.env.RESTAURANTS_ENABLED = 'false';
  for (const lang of craftSeoLanguages) assert.equal((await get(localizedCraftPath('/restaurants',lang))).status,404);
  assert.doesNotMatch(await (await get('/sitemap.xml')).text(), /\/restaurants/);
  assert.doesNotMatch(await (await get('/')).text(), /href="\/restaurants"/);
  process.env.RESTAURANTS_ENABLED = 'true';
  const checkCraftMetadata = (page: string) => {
    const fields = page.match(/<title>[^<]*<\/title>|<meta (?:name="description"|property="og:(?:title|description)") [^>]+>|<h1>[^<]*<\/h1>/g) || [];
    assert.equal(fields.length, 5);
    const graph = schema(page)['@graph'];
    const breadcrumbs = graph.find((x: any) => x['@type'] === 'BreadcrumbList').itemListElement;
    assert.doesNotMatch(fields.join(' ') + breadcrumbs.map((x: any) => x.name).join(' '), /master[ _-]*boy|მასტერ[ _-]*ბოი/iu);
    assert.ok(breadcrumbs.every((x: any, i: number) => x.position === i + 1));
    assert.equal(breadcrumbs.at(-1).item, graph[1].url);
  };
  const tradeAdvice = new Set<string>();
  const directoryTitles = new Set<string>();
  const directoryDescriptions = new Set<string>();
  const directoryData = (html: string) => JSON.parse(html.match(/id="mb-public-page">([^<]+)<\/script>/)![1]).directory;
  const { getProfessionSeo } = await import('./server/professionSeoLocales.js');
  for (const profession of db.professions) {
    for (const lang of craftSeoLanguages) {
      for (const city of db.cities) {
        const detail = profileSeo({name: 'Demo', professionName: profession.name[lang], professionId: profession.id,
          cityName: city.name[lang], phoneVisible: false, phone: '+995555000001'}, lang);
        const phrases = [detail.heading, ...detail.tasks];
        assert.equal(phrases.length,10,profession.id);
        assert.equal(new Set(phrases.map(p=>p.trim().toLowerCase())).size,10,profession.id);
        assert.ok(phrases.every(p => p.length > 3 && ({ka:/[ა-ჰ]/,ru:/[а-яА-Я]/,en:/[a-zA-Z]/}[lang]).test(p)));
        assert.equal(detail.phone,undefined);
        assert.doesNotMatch(detail.description,/555000001/);
      }
      const path = localizedCraftPath(`/profesiebi/${profession.id}`, lang);
      const response = await get(path);
      const body = await response.text();
      assert.equal(response.status, 200, path);
      assert.match(body, new RegExp(`<html lang="${lang}">`));
      assert.ok(body.includes(`<link rel="canonical" href="https://masterboy.ge${path}"`));
      const info = getProfessionSeo(profession.id, lang);
      assert.ok(info, profession.id);
      const advice = directoryData(body).advice;
      assert.equal(advice.length, profession.id === 'prof-sewer-cleaning' ? 4 : 1);
      assert.equal(body.match(/<details data-quote-guide>/g)?.length, advice.length);
      for (const {title, text} of advice) {
        assert.ok(body.includes('<summary>' + escapeHtml(title) + '</summary><p>' + escapeHtml(text) + '</p>'));
        assert.ok(text.length > 65 && ({ka:/[ა-ჰ]/,ru:/[а-яА-Я]/,en:/[a-zA-Z]/}[lang]).test(text), path);
        assert.ok(!tradeAdvice.has(text), path);
        tradeAdvice.add(text);
      }
      const guide = body.match(/<details data-job-guide>([\s\S]*?)<\/details>/)?.[1];
      assert.equal(guide?.match(/<li>/g)?.length, 9, path);
      checkCraftMetadata(body);
      const title = body.match(/<title>([^<]+)<\/title>/)![1];
      const snippet = body.match(/name="description" content="([^"]+)"/)![1];
      assert.ok(!directoryTitles.has(title) && !title.includes(escapeHtml(info!.also)), path + ' ' + title);
      assert.ok(!directoryDescriptions.has(snippet), path + ' ' + snippet);
      directoryTitles.add(title);
      directoryDescriptions.add(snippet);
      assert.ok(body.includes('<h1>' + escapeHtml(directoryData(body).heading) + '</h1>'));
      assert.ok(body.includes(escapeHtml(info!.service)));
      assert.ok(body.includes(escapeHtml(info!.also)));
      assert.ok(body.includes(`"language":"${lang}"`));
      assert.equal(schema(body)['@graph'][1].inLanguage, lang);
      for (const alternate of craftSeoLanguages) {
        assert.ok(body.includes(`hreflang="${alternate}" href="https://masterboy.ge${localizedCraftPath(path, alternate)}"`));
      }
      assert.equal((body.match(/id="root"/g) || []).length, 1);
      assert.equal((body.match(/id="mb-public-page"/g) || []).length, 1);
      assert.doesNotMatch(body, /<li><a href="[^"]*\/xelosani\//);
    }
  }
  assert.equal(localizedCraftPath('/ru/profesiebi/prof-plumber', 'en'), '/en/profesiebi/prof-plumber');
  assert.equal(localizedCraftPath('/en/profesiebi/prof-plumber', 'ka'), '/profesiebi/prof-plumber');
  assert.equal(localizedCraftPath('/', 'ru'), '/');
  assert.equal(localizedCraftPath('/tools', 'ru'), '/tools');
  assert.match(await (await get('/ru/profesiebi/prof-plumber')).text(), /Сантехник/);
  assert.match(await (await get('/en/profesiebi/prof-electrician')).text(), /Electrician/);
  assert.match(await (await get('/profesiebi/prof-painting')).text(), /მალიარი/);
  assert.match(await (await get('/profesiebi/prof-plumber')).text(), /სანტექნიკი/);
  assert.equal((await get('/ru/profesiebi/unknown')).status, 404);
  assert.match(sitemap, /https:\/\/masterboy.ge\/tools/);
  const tools = await get('/tools');
  const toolsHtml = await tools.text();
  assert.equal(tools.status, 200);
  assert.match(toolsHtml, /"screen":"tools"/);
  assert.match(toolsHtml, /<link rel="canonical" href="https:\/\/masterboy.ge\/tools"/);
  assert.match(toolsHtml, /MET Norway/);
  assert.equal((toolsHtml.match(/id="root"/g) || []).length, 1);
  assert.match(sitemap, /https:\/\/masterboy.ge\/platform-info/);
  assert.match(html, /href="\/platform-info"/);
  const information = await get('/platform-info');
  const informationHtml = await information.text();
  assert.equal(information.status, 200);
  assert.match(informationHtml, /<link rel="canonical" href="https:\/\/masterboy.ge\/platform-info"/);
  assert.match(informationHtml, /"screen":"platform-info"/);
  const topics = [...informationHtml.matchAll(/<details id="([^"]+)" name="platform-information-terms"><summary[^>]*>([^<]+)<\/summary>([\s\S]*?)<\/details>(?=<details id=|<\/main>)/g)];
  assert.deepEqual(topics.map(topic => topic[1]), ['privacy','payments','restaurants','holiday-apartments','holiday-homes','craftsmen']);
  const bodies = Object.fromEntries(topics.map(topic => [topic[1],topic[3]]));
  assert.match(bodies.privacy, /SMS/);
  assert.match(bodies.payments, /CVV/);
  assert.match(bodies.restaurants, /restaurant-top15-2026-12-07/);
  assert.match(bodies.restaurants, /50 კერძს/);
  assert.doesNotMatch(bodies.restaurants, /2026-11-23-unipay-v2|href="\/financial-terms"/);
  assert.match(bodies.craftsmen, /2026-11-23-unipay-v2/);
  assert.doesNotMatch(bodies.craftsmen, /restaurant-top15-2026-12-07/);
  assert.match(bodies['holiday-apartments'], /სტუმრების რაოდენობა/);
  assert.match(bodies['holiday-homes'], /ფოტოები/);
  for (const body of Object.values(bodies)) assert.match(body, /საკონტაქტო ინფორმაცია/);
  for (let i = 0; i < 7; i++) assert.match(informationHtml, new RegExp(`id="information-${i}"`));
  assert.match(informationHtml, /2026-11-23-unipay-v2/);
  const dataResponse = await get('/api/v1/platform-information');
  assert.equal(dataResponse.status, 200);
  assert.equal(dataResponse.headers.get('cache-control'), 'no-store');
  const info = await dataResponse.json();
  assert.deepEqual(Object.keys(info).sort(), ['listing', 'merchant', 'top15']);
  assert.deepEqual(Object.keys(info.merchant).sort(), ['address', 'email', 'identificationCode', 'legalName', 'phone']);
  assert.deepEqual(Object.keys(info.listing).sort(), ['amountMinor', 'currency']);
  assert.ok(info.top15.length > 0);
  assert.deepEqual(Object.keys(info.top15[0]).sort(), ['amountMinor', 'city', 'currency', 'profession']);
  const previousPrice = db.listingPrice.amountMinor;
  const previousName = db.merchantDisclosure.legalName;
  try {
    db.listingPrice.amountMinor = 1234;
    db.merchantDisclosure.legalName = '<script>unsafe</script> $&';
    const updated = await (await get('/platform-info')).text();
    assert.match(updated, /12.34 GEL/);
    assert.match(updated, /&lt;script&gt;unsafe&lt;\/script&gt; \$&amp;/);
    assert.doesNotMatch(updated, /<script>unsafe/);
    const apiInfo = await (await get('/api/v1/platform-information')).json();
    assert.equal(apiInfo.listing.amountMinor, 1234);
    const english = await (await fetch(`http://127.0.0.1:${port}/api/v1/platform-information`, { headers: { 'Accept-Language': 'en' } })).json();
    assert.equal(english.top15[0].city, db.cities.find(c => c.isActive)!.name.en);
  } finally {
    db.listingPrice.amountMinor = previousPrice;
    db.merchantDisclosure.legalName = previousName;
  }
  assert.match(sitemap, /https:\/\/masterboy.ge\//);
  assert.match(sitemap, /https:\/\/masterboy.ge\/financial-terms/);
  const financialTerms = await get('/financial-terms');
  const financialTermsHtml = await financialTerms.text();
  assert.equal(financialTerms.status, 200);
  assert.match(financialTermsHtml, /<h1>ხელოსნის გადახდისა და დაბრუნების წესები<\/h1>/);
  assert.match(financialTermsHtml, /<link rel="canonical" href="https:\/\/masterboy.ge\/financial-terms"/);
  assert.match(financialTermsHtml, /<meta name="description" content="ეს წესები ეხება/);
  assert.match(financialTermsHtml, /<meta property="og:url" content="https:\/\/masterboy.ge\/financial-terms"/);
  assert.equal(schema(financialTermsHtml)['@graph'][0].url, 'https://masterboy.ge/financial-terms');
  assert.match(financialTermsHtml, /id="mb-public-page"/);
  for (const id of ['prof-electrician', 'prof-tiler', 'prof-sewer-cleaning', 'prof-heating', 'prof-house-cleaning', 'prof-apartment-renovation', 'prof-house-construction', 'prof-stairwell-cleaning']) {
    assert.match(sitemap, new RegExp(`/profesiebi/${id}`));
    const page = await get(`/profesiebi/${id}`);
    const body = await page.text();
    assert.equal(page.status, 200);
    assert.match(body, new RegExp(`<link rel="canonical" href="https://masterboy.ge/profesiebi/${id}"`));
    assert.match(body, /id="mb-public-page"/);
    assert.match(body, /<h1>/);
    assert.doesNotMatch(body, /<li><a href="\/xelosani\//);
  }
  assert.match(await (await get('/profesiebi/prof-electrician')).text(), /ელექტრიკი/);
  assert.match(await (await get('/profesiebi/prof-tiler')).text(), /კაფელშიკი/);
  assert.match(await (await get('/profesiebi/prof-sewer-cleaning')).text(), /კანალიზაცია/);
  assert.equal((await get('/profesiebi/unknown')).status, 404);
  const missing = await get('/xelosani/nonexistent');
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get('x-robots-tag'), 'noindex');
  for(const lang of ['', '/en', '/ru']){
    const empty=await get(lang+'/xelosnebi/city-tbilisi/prof-plumber');
    assert.equal(empty.status,200);
    assert.equal(empty.headers.get('x-robots-tag'),'noindex');
    const html=await empty.text();
    assert.match(html,/"screen":"results"/);
    assert.match(html,/"cityId":"city-tbilisi"/);
    assert.match(html,/"professionId":"prof-plumber"/);
    assert.doesNotMatch(html,/content="index, follow/);
  }
  assert.equal((await get('/xelosnebi/unknown/prof-plumber')).status,404);
  assert.equal((await get('/xelosnebi/city-tbilisi/unknown')).status,404);
  assert.match(await (await get('/robots.txt')).text(), /Sitemap:/);
  assert.equal(escapeHtml('<script>"&'), '&lt;script&gt;&quot;&amp;');
  // Synthetic public records only: prove TOP 15 discovery and privacy filtering.
  const now = new Date().toISOString();
  const future = new Date(Date.now() + 86400000).toISOString();
  const past = new Date(Date.now() - 86400000).toISOString();
  const addProfile = (id: string, overrides: Partial<Craftsman> = {}) => {
    const userId = `seo-user-${id}`;
    db.users.set(userId, { id: userId, phone: '+995555000001', password: 'not-a-real-credential', roles: ['CRAFTSMAN'], status: 'ACTIVE', createdAt: now });
    const c: Craftsman = { id, userId, name: `ხელოსანი ${id}`, description: 'სანტექნიკის მომსახურება', phone: '+995555000001', phoneVisible: false, latitude: null, longitude: null, workingHours: null, cityId: 'city-tbilisi', professionId: 'prof-plumber', status: 'ACTIVE', photos: [], createdAt: now, updatedAt: now, ...overrides };
    db.craftsmen.set(id, c);
    db.craftsmanListings.set(id, { id: `seo-listing-${id}`, craftsmanId: id, cityId: c.cityId, professionId: c.professionId, status: 'ACTIVE', startsAt: now, expiresAt: future, createdAt: now, updatedAt: now });
    return c;
  };
  const regular = addProfile('seo-regular');
  const top = addProfile('seo-top', { name: 'ოსტატი <script>alert(1)</script> $&', phoneVisible: true, workingHours: {monday: '9:00-17:30', tuesday: null, friday: '18:00–24:00', saturday: '00:00-24:00', sunday: 'invalid'}, photos: [{ id: 'seo-photo', craftsmanId: 'seo-top', url: '/icons/icon-192.jpg', displayOrder: 0, isPrimary: true, createdAt: now, updatedAt: now }] });
  db.top15Memberships.set('seo-membership', { id: 'seo-membership', craftsmanId: top.id, cityId: top.cityId, cityName: 'თბილისი', professionId: top.professionId, professionName: 'სანტექნიკოსი', startsAt: now, expiresAt: future, status: 'ACTIVE' });
  addProfile('seo-blocked', { status: 'BLOCKED', cityId: 'city-batumi' });
  addProfile('seo-draft', { status: 'UNPAID_DRAFT' });
  const expired = addProfile('seo-expired');
  db.craftsmanListings.get(expired.id)!.expiresAt = past;
  const blockedUser = addProfile('seo-blocked-user');
  db.users.get(blockedUser.userId)!.status = 'BLOCKED';
  const updatedSitemap = await (await get('/sitemap.xml')).text();
  assert.match(updatedSitemap, /\/xelosani\/seo-top<\/loc>/);
  assert.match(updatedSitemap, /\/xelosani\/seo-regular<\/loc>/);
  for (const id of ['seo-blocked', 'seo-draft', 'seo-expired', 'seo-blocked-user']) {
    assert.doesNotMatch(updatedSitemap, new RegExp(`/xelosani/${id}<`));
    const unavailable = await get(`/xelosani/${id}`);
    assert.equal(unavailable.status, 404);
    assert.equal(unavailable.headers.get('x-robots-tag'), 'noindex');
    await unavailable.text();
  }
  const profileHtml = await (await get(`/xelosani/${top.id}`)).text();
  const business = schema(profileHtml)['@graph'].find((entry: any) => entry['@type'] === 'LocalBusiness');
  assert.equal(business.name, top.name);
  assert.equal(business.telephone, top.phone);
  assert.equal(business.image, 'https://masterboy.ge/icons/icon-192.jpg');
  assert.match(profileHtml, /<span>TOP 15<\/span>/);
  assert.match(profileHtml, /&lt;script&gt;alert\(1\)&lt;\/script&gt; \$&amp;/);
  assert.doesNotMatch(profileHtml, /<script>alert\(1\)/);
  assert.equal((profileHtml.match(/id="root"/g) || []).length, 1);
  const privateHtml = await (await get(`/xelosani/${regular.id}`)).text();
  assert.doesNotMatch(privateHtml, /\+995555000001|"telephone"/);
  const categoryHtml = await (await get('/xelosnebi/city-tbilisi/prof-plumber')).text();
  assert.match(categoryHtml, /<meta name="description" content="სანტექნიკოსი თბილისში\./);
  const list = schema(categoryHtml)['@graph'].find((entry: any) => entry['@type'] === 'ItemList');
  assert.equal(list.numberOfItems, 2);
  assert.equal(list.itemListElement[0].url, 'https://masterboy.ge/xelosani/seo-top');
  assert.match(categoryHtml, /\/xelosani\/seo-top/);
  const professionHtml = await (await get('/profesiebi/prof-plumber')).text();
  assert.match(professionHtml, /href="\/xelosani\/seo-top"/);
  assert.doesNotMatch(professionHtml, /seo-blocked|seo-draft|seo-expired|<script>alert\(1\)/);
  for (const lang of craftSeoLanguages) {
    const profilePath = localizedCraftPath(`/xelosani/${top.id}`, lang);
    const translatedResponse = await get(profilePath);
    assert.equal(translatedResponse.status, 200);
    const translated = await translatedResponse.text();
    const business = schema(translated)['@graph'].find((v:any) => v['@type'] === 'LocalBusiness');
    assert.deepEqual(business.openingHoursSpecification.map((v:any) => [v.dayOfWeek, v.opens, v.closes]), [
      ['https://schema.org/Monday', '09:00', '17:30'], ['https://schema.org/Friday', '18:00', '00:00'],
      ['https://schema.org/Saturday', '00:00', '23:59'],
    ]);
    const schedule = translated.match(/<ul data-profile-hours>(.*?)<\/ul>/)?.[1];
    assert.ok(schedule?.includes(({ka:'ორშაბათი',ru:'Понедельник',en:'Monday'}[lang]) + ' 9:00-17:30'));
    assert.ok(!schedule?.includes('invalid'));
    assert.ok(!translated.includes('data-quote-guide'));
    assert.ok(updatedSitemap.includes(`<loc>https://masterboy.ge${profilePath}</loc>`));
    assert.match(translated, /<title>[^<]* — TOP 15<\/title>/);
    const localTitle = {ka:'სანტექნიკოსი თბილისში',ru:'Сантехник в Тбилиси',en:'Plumber in Tbilisi'}[lang];
    assert.ok(translated.includes(`<title>${localTitle} — `));
    assert.equal((translated.match(/<details data-job-guide>[\s\S]*?<\/details>/)?.[0].match(/<li>/g) || []).length,9);
    assert.match(translated, /<meta name="description" content="[^"]*\+995555000001/);
    assert.match(translated, /<a href="tel:\+995555000001">\+995555000001<\/a>/);
    assert.equal(schema(translated)['@graph'].find((v:any)=>v['@type']==='LocalBusiness').telephone,top.phone);
    const directory = await (await get(localizedCraftPath('/profesiebi/prof-plumber', lang))).text();
    const contacts = directoryData(directory).contacts;
    assert.deepEqual(contacts.map((c: any) => c.href), [profilePath, localizedCraftPath('/xelosani/seo-regular', lang)]);
    assert.equal(contacts[0].phone, top.phone);
    assert.equal(contacts[0].top, true);
    assert.equal(contacts[1].phone, undefined);
    assert.doesNotMatch(directory, /seo-blocked|seo-draft|seo-expired|<script>alert\(1\)/);
    const cityNavigation = directory.match(/<nav aria-label="[^"]+"><h2>[^<]+<\/h2><ul>([\s\S]*?)<\/ul><\/nav>/)![1];
    const cityPath = localizedCraftPath('/xelosnebi/city-tbilisi/prof-plumber', lang);
    assert.ok(cityNavigation.includes(`href="${cityPath}"`));
    assert.match(cityNavigation, / — TOP 15<\/a>/);
    assert.equal((cityNavigation.match(/<li>/g) || []).length, 1);
    assert.doesNotMatch(cityNavigation, /city-batumi/);
    assert.ok(translated.includes(`href="https://masterboy.ge${profilePath}"`));
    assert.match(translated, /&lt;script&gt;alert\(1\)&lt;\/script&gt; \$&amp;/);
    assert.doesNotMatch(translated, /<script>alert\(1\)/);
    assert.equal(schema(translated)['@graph'][1].inLanguage, lang);
    const hidden = await (await get(localizedCraftPath(`/xelosani/${regular.id}`, lang))).text();
    assert.doesNotMatch(hidden, /\+995555000001|"telephone"/);
    for (const id of ['seo-blocked','seo-draft','seo-expired','seo-blocked-user']) {
      const response = await get(localizedCraftPath(`/xelosani/${id}`, lang));
      assert.equal(response.status, 404);
      assert.equal(response.headers.get('x-robots-tag'), 'noindex');
    }
    const category = await (await get(localizedCraftPath('/xelosnebi/city-tbilisi/prof-plumber', lang))).text();
    for (const page of [directory,category]) {
      const entries = schema(page)['@graph'].find((entry:any) => entry['@type']==='ItemList').itemListElement;
      assert.equal(entries.length,2);
      assert.equal(entries[0].item.telephone,top.phone);
      assert.equal(entries[1].item?.telephone,undefined);
      assert.equal((page.match(/href="tel:/g)||[]).length,1);
    }
    assert.ok(category.includes('"cityHeading":"' + localTitle + '"'));
    checkCraftMetadata(category);
    checkCraftMetadata(translated);
    assert.equal(schema(category)['@graph'][1].inLanguage, lang);
    assert.equal(schema(category)['@graph'].find((v: any) => v['@type'] === 'ItemList').itemListElement[0].url, 'https://masterboy.ge' + profilePath);
  }
  top.phoneVisible = false;
  for (const lang of craftSeoLanguages) {
    const hidden = await (await get(localizedCraftPath('/xelosani/seo-top', lang))).text();
    assert.doesNotMatch(hidden,/555000001|tel:|"telephone"/);
    for (const route of ['/profesiebi/prof-plumber','/xelosnebi/city-tbilisi/prof-plumber']) {
      assert.doesNotMatch(await (await get(localizedCraftPath(route,lang))).text(), /555000001|tel:|"telephone"/);
    }
  }
  top.phoneVisible = true;
  db.top15Memberships.get('seo-membership')!.expiresAt = past;
  const expiredTopHtml = await (await get(`/xelosani/${top.id}`)).text();
  assert.doesNotMatch(expiredTopHtml, /<span>TOP 15<\/span>/);
  assert.doesNotMatch(expiredTopHtml, /<title>[^<]* — TOP 15/);
  const expiredDirectory = await (await get('/profesiebi/prof-plumber')).text();
  assert.match(expiredDirectory, /href="\/xelosnebi\/city-tbilisi\/prof-plumber"/);
  assert.doesNotMatch(expiredDirectory, / — TOP 15<\/a>|<title>[^<]* — TOP 15/);
  assert.match(await (await get('/sitemap.xml')).text(), /\/xelosani\/seo-top<\/loc>/);
  const sewerId = 'prof-sewer-cleaning';
  addProfile('seo-sewer-public', { professionId: sewerId, phone: '+995555000021', phoneVisible: true });
  addProfile('seo-sewer-hidden', { professionId: sewerId, phone: '+995555000022' });
  addProfile('seo-sewer-blocked', { professionId: sewerId, phone: '+995555000023', phoneVisible: true, status: 'BLOCKED' });
  const sewerSitemap = await (await get('/sitemap.xml')).text();
  for (const lang of craftSeoLanguages) {
    const wordForms = {
      ka: ['კანალიზაცია', 'კანალიზაციის'],
      ru: ['канализация', 'канализации'],
      en: ['sewer', 'sewers'],
    }[lang];
    const phrase = { ka: 'კანალიზაციის გაწმენდა', ru: 'Прочистка канализации', en: 'Sewer cleaning' }[lang];
    let nationalIntro = '';
    const plumber = { ka: 'სანტექნიკოსი', ru: 'сантехник', en: 'plumber' }[lang];
    const plumbing = await (await get(localizedCraftPath('/profesiebi/prof-plumber', lang))).text();
    const relatedPath = localizedCraftPath('/profesiebi/' + sewerId, lang);
    assert.ok(directoryData(plumbing).related.some((link: {href: string}) => link.href === relatedPath));
    assert.ok(plumbing.includes('href="' + relatedPath + '"'));
    assert.ok(plumbing.includes('href="' + localizedCraftPath('/xelosnebi/city-tbilisi/' + sewerId, lang) + '"'));
    assert.doesNotMatch(plumbing, /seo-sewer-public|555000021/);
    const sewerProfile = await (await get(localizedCraftPath('/xelosani/seo-sewer-public', lang))).text();
    assert.ok(sewerProfile.match(/<meta name="description" content="([^"]*)"/)?.[1].includes(plumber));
    const related = { ka: 'სანტექნიკი', ru: 'вызов сантехника', en: 'plumbing services' }[lang];
    wordForms.push(plumber);
    for (const suffix of [`/profesiebi/${sewerId}`, `/xelosnebi/city-tbilisi/${sewerId}`]) {
      const path = localizedCraftPath(suffix, lang);
      const response = await get(path);
      assert.equal(response.status, 200);
      const page = await response.text();
      if (suffix.startsWith('/profesiebi/')) {
        const locations = directoryData(page).locations;
        assert.deepEqual(locations.map((link: {href: string}) => link.href), [localizedCraftPath('/xelosnebi/city-tbilisi/' + sewerId, lang)]);
        const variants = { ka: ['კანალიზაციას', 'კანალიზაციაში', 'მილის გაწმენდას'], ru: ['прочистит канализацию', 'прочистки труб'], en: ['unclog a drain', 'sewer line cleaning'] }[lang];
        for (const query of [related, ...variants]) assert.ok(page.includes(query), query);
      }
      const localPhrase = { ka: 'კანალიზაციის გაწმენდა თბილისში', ru: 'Прочистка канализации в Тбилиси', en: 'Drain and sewer cleaning in Tbilisi' }[lang];
      const label = suffix.startsWith('/profesiebi/') ? phrase : localPhrase;
      assert.ok(page.includes('<title>' + label + '</title>') && page.includes('<h1>' + label + '</h1>'), path);
      assert.doesNotMatch(page, /<h2>(ხელოსნები ქალაქების მიხედვით|Мастера по городам|Tradespeople by city)<\/h2>/);
      if (label === phrase) assert.ok(page.includes('href="' + localizedCraftPath('/xelosnebi/city-tbilisi/' + sewerId, lang) + '">' + localPhrase));
      const visibleIntro = page.match(/<h1>[^<]*<\/h1><p>([^<]*)<\/p>/)?.[1] ?? '';
      const metaDescription = page.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
      assert.ok(metaDescription.startsWith(label + '. '), path);
      if (label === phrase) {
        nationalIntro = visibleIntro;
        assert.doesNotMatch(nationalIntro, /თბილის|Тбилиси|Tbilisi/iu);
        assert.equal(directoryData(page).heading, phrase);
      } else {
        assert.notEqual(visibleIntro, nationalIntro);
        assert.ok(page.includes('<a href="' + relatedPath + '">' + phrase + '</a>'), path);
      }
      for (const word of wordForms) {
        const standalone = new RegExp(`(?:^|[^\\p{L}])${word}(?:$|[^\\p{L}])`, 'iu');
        assert.match(visibleIntro, standalone, path);
        assert.match(metaDescription, standalone, path);
      }
      assert.ok(page.includes(`<link rel="canonical" href="https://masterboy.ge${path}"`));
      for (const alternate of craftSeoLanguages) {
        assert.ok(page.includes(`hreflang="${alternate}" href="https://masterboy.ge${localizedCraftPath(path, alternate)}"`));
      }
      assert.ok(sewerSitemap.includes(`<loc>https://masterboy.ge${path}</loc>`));
      assert.ok(page.includes(`href="${localizedCraftPath('/xelosani/seo-sewer-public', lang)}"`));
      assert.ok(page.includes('href="tel:+995555000021"'));
      {
        const entries = schema(page)['@graph'].find((v: any) => v['@type'] === 'ItemList').itemListElement;
        const contacts = entries.filter((entry: any) => entry.item?.telephone);
        assert.equal(contacts.length, 1);
        assert.equal(contacts[0].item.telephone, '+995555000021');
        assert.equal(contacts[0].item['@id'], 'https://masterboy.ge' + localizedCraftPath('/xelosani/seo-sewer-public', lang) + '#craftsman');
      }
      assert.doesNotMatch(page, /\+995555000022|\+995555000023|seo-sewer-blocked/);
    }
  }
  const paintingId = 'prof-painting';
  addProfile('seo-paint-public', { professionId: paintingId, phone: '+995555000031', phoneVisible: true });
  addProfile('seo-paint-hidden', { professionId: paintingId, phone: '+995555000032' });
  addProfile('seo-paint-blocked', { professionId: paintingId, phone: '+995555000033', phoneVisible: true, status: 'BLOCKED' });
  addProfile('seo-paint-outside', { professionId: paintingId, cityId: 'city-batumi', phone: '+995555000034', phoneVisible: true });
  const paintingSitemap = await (await get('/sitemap.xml')).text();
  for (const lang of craftSeoLanguages) {
    const path = localizedCraftPath(`/xelosnebi/city-tbilisi/${paintingId}`, lang);
    const heading = { ka: 'მალიარი თბილისში', ru: 'Маляр в Тбилиси', en: 'Painter in Tbilisi' }[lang];
    const work = { ka: 'მალიარკა', ru: 'малярка', en: 'interior painting' }[lang];
    const response = await get(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.ok(html.includes(`<title>${heading}`) && html.includes(`<h1>${heading}</h1>`));
    checkCraftMetadata(html);
    assert.ok(html.includes(work));
    assert.ok(html.includes('href="tel:+995555000031"'));
    assert.doesNotMatch(html, /\+99555500003[234]|seo-paint-blocked|seo-paint-outside/);
    for (const localPath of [path, localizedCraftPath('/xelosani/seo-paint-public', lang)]) {
      assert.ok(paintingSitemap.includes(`<loc>https://masterboy.ge${localPath}</loc>`));
    }
  }
  const branded = addProfile('seo-branded', { name: 'Master Boy', description: 'master-boy.onrender.com', professionId: 'prof-electrician' });
  db.top15Memberships.set('seo-branded-top', { id: 'seo-branded-top', craftsmanId: branded.id, cityId: branded.cityId,
    cityName: 'თბილისი', professionId: branded.professionId, professionName: 'ელექტრიკოსი', startsAt: now, expiresAt: future, status: 'ACTIVE' });
  for (const lang of craftSeoLanguages) {
    const html = await (await get(localizedCraftPath('/xelosani/seo-branded', lang))).text();
    checkCraftMetadata(html);
    const city = await (await get(localizedCraftPath('/xelosnebi/city-tbilisi/prof-electrician', lang))).text();
    const profileTitle = html.match(/<title>([^<]+)<\/title>/)![1];
    assert.notEqual(profileTitle, city.match(/<title>([^<]+)<\/title>/)![1]);
    const profileLabel = {ka:'ხელოსნის პროფილი', ru:'Профиль мастера', en:'Tradesperson profile'}[lang];
    assert.ok(profileTitle.endsWith(' — ' + profileLabel + ' — TOP 15'));
    assert.equal(schema(html)['@graph'][1].name, profileTitle);
    assert.doesNotMatch(profileTitle, /555000001|seo-branded/);
    assert.match(html, /<span data-nosnippet>master-boy.onrender.com<\/span>/);
    assert.equal(branded.name, 'Master Boy');
    assert.ok(html.includes('"name":"Master Boy"'));
  }
  // Exercise the real sitemap targets with synthetic public data, including second trades.
  const extraTrade = 'prof-tiler';
  const extra = { id:'extra-seo', craftsmanId:top.id, cityId:top.cityId, professionId:extraTrade,
    status:'ACTIVE' as const, startsAt:now, expiresAt:future, createdAt:now, updatedAt:now, lastPaymentId:'fixture' };
  db.additionalProfessionListings.set(top.id + ':' + extraTrade, extra);
  for (const lang of craftSeoLanguages) {
    const path = localizedCraftPath('/xelosani/seo-top?professionId=' + extraTrade, lang);
    const directory = await (await get(localizedCraftPath('/profesiebi/' + extraTrade, lang))).text();
    assert.equal(directoryData(directory).contacts[0].href, path);
    assert.ok(directory.includes('href="' + path + '"'));
    assert.ok((await (await get(path)).text()).includes('rel="canonical" href="https://masterboy.ge' + path + '"'));
  }
  extra.expiresAt = past;
  assert.equal(directoryData(await (await get('/profesiebi/' + extraTrade)).text()).contacts.length, 0);
  assert.equal((await get('/xelosani/seo-top?professionId=' + extraTrade)).status, 404);
  for (const [i, profession] of db.professions.entries()) {
    const id = 'seo-verified-' + i;
    const phone = '+99559900' + String(i).padStart(4,'0');
    addProfile(id, {professionId:profession.id,phone,phoneVisible:true});
    for (const lang of craftSeoLanguages) {
      const href = localizedCraftPath('/xelosani/' + id, lang);
      for (const route of ['/profesiebi/' + profession.id, '/xelosnebi/city-tbilisi/' + profession.id, '/xelosani/' + id]) {
        const path = localizedCraftPath(route,lang);
        const response = await get(path);
        assert.equal(response.status,200,path);
        const page = await response.text();
        checkCraftMetadata(page);
        assert.ok(page.includes('rel="canonical" href="https://masterboy.ge' + path + '"'),path);
        assert.ok(page.includes('href="tel:' + phone + '"'),path);
        const graph = schema(page)['@graph'];
        const item = path === href ? graph.find((v:any)=>v['@type']==='LocalBusiness') :
          graph.find((v:any)=>v['@type']==='ItemList').itemListElement.find((v:any)=>v.url==='https://masterboy.ge'+href)?.item;
        assert.equal(item?.telephone,phone,path);
        if (path !== href) assert.ok(page.includes('href="' + href + '"'),path);
      }
    }
  }
  const previousRentalFlag=process.env.EVENTS_DIRECTORY_ENABLED;
  try{
    process.env.EVENTS_DIRECTORY_ENABLED='false';
    assert.equal((await get('/holiday-rentals')).status,404);
    process.env.EVENTS_DIRECTORY_ENABLED='true';
    const map=await(await get('/sitemap.xml')).text();
    for(const [language,prefix] of [['ka',''],['ru','/ru'],['en','/en']]){
      const route=prefix+'/holiday-rentals';
      const response=await get(route);assert.equal(response.status,200);
      const body=await response.text();
      assert.match(body,new RegExp('<html lang="'+language+'"'));
      assert.ok(body.includes('href="https://masterboy.ge'+route+'"'));
      assert.ok(body.includes('"screen":"events"'));
      const description: Record<string,string> = {
        ka: 'მოძებნე დღიურად გასაქირავებელი ბინები, კოტეჯები და სახლები საქართველოში ქალაქის მიხედვით ან ჯარვისით. აქირავებ საცხოვრებელს? დაამატე განცხადება.',
        ru: 'Найдите квартиры, коттеджи и дома посуточно в Грузии по городу или с помощью Джарвиса. Сдаёте жильё? Добавьте объявление.',
        en: 'Find holiday apartments, cottages and homes in Georgia by city or with Jarvis. Renting out a property? Add your listing.',
      };
      assert.ok(body.includes(`<meta name="description" content="${description[language]}" />`));
      assert.ok(body.includes(`<meta property="og:description" content="${description[language]}" />`));
      assert.equal(schema(body)['@graph'][0].description,description[language]);
      assert.ok(body.includes(`<p>${description[language]}</p>`));

      assert.ok(map.includes('<loc>https://masterboy.ge'+route+'</loc>'));
      for(const l of ['ka','ru','en','x-default'])assert.ok(body.includes('hreflang="'+l+'"'));
    }
    assert.ok((await(await get('/')).text()).includes('href="/holiday-rentals"'));
  }finally{if(previousRentalFlag===undefined)delete process.env.EVENTS_DIRECTORY_ENABLED;else process.env.EVENTS_DIRECTORY_ENABLED=previousRentalFlag;}
  console.log('SEO HTTP checks passed: home discovery, metadata, structured data, public TOP 15 profiles, membership expiry, privacy, sitemap, bootstrap, assets, verification, financial terms, 32 professions in three languages, reciprocal hreflang, translated canonical URLs, 404, escaping.');
} finally { listener.close(); }
