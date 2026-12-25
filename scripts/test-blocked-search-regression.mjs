import assert from 'node:assert/strict';
import { once } from 'node:events';

process.env.NODE_ENV = 'test';
for (const key of Object.keys(process.env)) {
  if (/DATABASE|SUPABASE|PGHOST|PGPASSWORD/.test(key)) delete process.env[key];
}

const [{ default: express }, { apiRouter }, { db }] = await Promise.all([
  import('express'),
  import('../server/routes.ts'),
  import('../server/db.ts'),
]);

db.users.clear();
db.sessions.clear();
db.craftsmen.clear();
db.craftsmanListings.clear();
db.additionalProfessionListings.clear();
db.top15Memberships.clear();
db.craftsmanDrafts.clear();
db.supportMessages = [];
db.listingPurgeLog = [];
const clock = Date.now;
const halfHour = 30 * 60 * 1000;
const day = 24 * 60 * 60 * 1000;
const base = Math.floor(clock() / halfHour) * halfHour + 1;
const future = new Date(base + 180 * day).toISOString();
const nowIso = new Date(base).toISOString();
const city = db.cities[0].id;
const primary = db.professions[0].id;
const secondary = db.professions[1].id;

function fixture(id, { account = 'ACTIVE', profile = 'ACTIVE', primaryExpiresAt = future, extra = false, top15, role = 'CRAFTSMAN' } = {}) {
  const userId = 'user-' + id;
  const phone = '+995555000000';
  db.users.set(userId, { id: userId, phone, roles: [role], status: account, createdAt: nowIso });
  if (role !== 'CRAFTSMAN') {
    db.sessions.set(id, { userId, createdAt: base });
    return;
  }
  const c = { id, userId, name: id, description: '', phone, phoneVisible: true, cityId: city,
    professionId: primary, status: profile, photos: [], workingHours: {}, bankAccount: 'PRIVATE_ACCOUNT_CANARY' };
  db.craftsmen.set(id, c);
  const listing = { id: 'listing-' + id, craftsmanId: id, cityId: city, professionId: primary,
    status: 'ACTIVE', expiresAt: primaryExpiresAt, startsAt: nowIso, createdAt: nowIso, updatedAt: nowIso };
  db.craftsmanListings.set(id, listing);
  if (extra) db.additionalProfessionListings.set(id + ':' + secondary, { ...listing, id: 'extra-' + id, professionId: secondary, expiresAt: future });
  if (top15) db.top15Memberships.set('top-' + id, { id: 'top-' + id, craftsmanId: id, cityId: city,
    professionId: top15, status: 'ACTIVE', expiresAt: future, startsAt: nowIso });
  return { c, listing };
}

const records = Array.from({ length: 10 }, (_, i) => fixture('regular-' + i).c.id);
const both = fixture('blocked-with-expiry', {
  account: 'BLOCKED', profile: 'BLOCKED', primaryExpiresAt: new Date(base - 1).toISOString(), extra: true, top15: secondary,
});
const overdue = fixture('blocked-overdue', {
  account: 'BLOCKED', profile: 'BLOCKED', primaryExpiresAt: new Date(base - 31 * day).toISOString(),
});
const inconsistent = fixture('previously-overwritten', {
  account: 'BLOCKED', profile: 'EXPIRED', primaryExpiresAt: new Date(base - 31 * day).toISOString(), extra: true, top15: secondary,
});
const profileOnly = fixture('blocked-profile-only', { profile: 'BLOCKED', top15: primary });
const expiredPublic = fixture('unblocked-expired', { primaryExpiresAt: new Date(base - 31 * day).toISOString() });
const secondaryPublic = fixture('unblocked-secondary', { primaryExpiresAt: new Date(base - 1).toISOString(), extra: true, top15: secondary });
const topPublic = fixture('unblocked-top15', { top15: primary });
fixture('admin', { role: 'ADMIN' });
fixture('super', { role: 'SUPER_ADMIN' });
for (const id of [topPublic.c.id, secondaryPublic.c.id, records[0], both.c.id]) {
  db.sessions.set(id, { userId: db.craftsmen.get(id).userId, createdAt: base });
}
for (const professionId of [primary, secondary]) {
  db.top15Prices.set(city + ':' + professionId, { cityId: city, professionId, amountMinor: 500, currency: 'GEL' });
}
const app = express();
app.use('/api/v1', apiRouter);
const {storage}=await import('../server/storage.ts');
const readCases=storage.unresolvedCaseOwners;
const server = app.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port + '/api/v1';
  async function get(path, status = 200, token) {
    const response = await fetch(origin + path, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
    assert.equal(response.status, status, path);
    return response.json();
  }
  const search = (professionId, page = 1, size = 50) => get('/search?cityId=' + encodeURIComponent(city) +
    '&professionId=' + encodeURIComponent(professionId) + '&page=' + page + '&size=' + size);

  Date.now = () => base;
  for (const id of [both.c.id, overdue.c.id, inconsistent.c.id, profileOnly.c.id]) {
    for (const path of ['/craftsmen/', '/craftsman/']) {
      assert.equal((await get(path + id, 404)).code, 'NOT_FOUND');
    }
  }
  assert.equal((await get('/craftsmen/' + records[0])).id, records[0]);
  assert.equal((await get('/craftsmen/' + expiredPublic.c.id,404)).code,'NOT_FOUND');
  assert.equal((await get('/craftsmen/' + secondaryPublic.c.id)).professionId,secondary);

  assert.equal(db.getActiveTop15Count(city, secondary), 1);
  assert.equal(db.getActiveTop15Count(city, primary), 1);
  // No database is used by this HTTP fixture. Model each ledger outcome explicitly.
  storage.unresolvedCaseOwners=async()=>{throw new Error('ledger unavailable');};
  await search(secondary);
  assert.equal(expiredPublic.listing.status,'EXPIRED');
  assert.equal(db.craftsmen.get(expiredPublic.c.id),expiredPublic.c);
  storage.unresolvedCaseOwners=async()=>new Set([expiredPublic.c.id]);
  await search(secondary);
  assert.equal(expiredPublic.listing.status,'EXPIRED');
  assert.equal(db.craftsmen.get(expiredPublic.c.id),expiredPublic.c);
  storage.unresolvedCaseOwners=async()=>new Set();
  const secondaryResult = await search(secondary);
  assert.deepEqual(secondaryResult.top15.map(c => c.id), [secondaryPublic.c.id]);
  assert.equal(secondaryResult.data.length, 0);
  const primaryResult = await search(primary);
  assert.deepEqual(primaryResult.top15.map(c => c.id), [topPublic.c.id]);
  assert.deepEqual(new Set(primaryResult.data.map(c => c.id)), new Set(records));

  // Expiration still updates the blocked account's listing and grace timer; it never restores/publicizes it.
  assert.equal(both.c.status, 'BLOCKED');
  assert.equal(both.listing.status, 'EXPIRED');
  assert.equal(Date.parse(both.listing.graceEndsAt), base - 1 + 30 * day);
  assert.equal(overdue.listing.status, 'EXPIRED');
  assert.equal(db.craftsmen.get(overdue.c.id), overdue.c);
  assert.equal(inconsistent.c.status, 'BLOCKED');
  assert.equal(db.craftsmen.get(inconsistent.c.id), inconsistent.c);
  assert.equal(expiredPublic.listing.status, 'PURGED');
  assert.equal(db.craftsmen.has(expiredPublic.c.id), false);
  assert.equal(db.craftsmen.get(secondaryPublic.c.id).status, 'EXPIRED');
  assert.equal(db.top15Memberships.get('top-' + both.c.id).expiresAt, future);
  assert.equal(db.additionalProfessionListings.get(both.c.id + ':' + secondary).expiresAt, future);

  // Availability only marks the caller's own live membership in the requested category.
  const availability = professionId => '/top15/availability?cityId=' + encodeURIComponent(city) +
    '&professionId=' + encodeURIComponent(professionId);
  assert.equal((await get(availability(primary), 200, topPublic.c.id)).alreadyActive, true);
  assert.equal((await get(availability(secondary), 200, topPublic.c.id)).alreadyActive, false);
  assert.equal((await get(availability(secondary), 200, secondaryPublic.c.id)).alreadyActive, true);
  assert.equal((await get(availability(primary), 200, records[0])).alreadyActive, false);
  await get(availability(primary), 401);
  await get(availability(primary), 403, 'admin');
  await get(availability(secondary), 403, both.c.id);

  // Staff can still read blocked records, respecting their existing access scopes.
  for (const token of ['admin', 'super']) {
    const staff = await get('/admin/craftsmen?status=BLOCKED', 200, token);
    assert.deepEqual(new Set(staff.data.map(c => c.id)), new Set([both.c.id, overdue.c.id, inconsistent.c.id, profileOnly.c.id]));
    const retained = staff.data.find(c => c.id === overdue.c.id);
    assert.equal(retained.status, 'BLOCKED');
    assert.equal(retained.phone, overdue.c.phone);
    assert.equal(retained.listing.status, 'EXPIRED');
    assert.equal(retained.bankAccount, token === 'super' ? 'PRIVATE_ACCOUNT_CANARY' : undefined);
  }

  // Actual regular-search endpoint must change its ordering across 30-minute windows,
  // while a single window's page 1 and page 2 join to exactly the unpaginated order.
  const orders = new Set();
  for (let i = 0; i < 48; i++) {
    Date.now = () => base + i * halfHour;
    const full = await search(primary);
    const ids = full.data.map(c => c.id);
    assert.equal(full.currentEpoch, Math.floor((base + i * halfHour) / halfHour));
    assert.deepEqual(new Set(ids), new Set(records));
    assert.equal(ids.length, records.length);
    orders.add(ids.join(','));
    const p1 = await search(primary, 1, 5);
    const p2 = await search(primary, 2, 5);
    assert.deepEqual([...p1.data, ...p2.data].map(c => c.id), ids);
    assert.deepEqual((await search(primary)).data.map(c => c.id), ids);
    assert.deepEqual(full.top15.map(c => c.id), [topPublic.c.id]);
  }
  assert.ok(orders.size > 1, 'regular results must reshuffle across epochs');
  console.log('PASS: public detail aliases and search exclude blocked profile/account, TOP15 counts exclude blocks, expiry/grace retained without deletion, existing admin permissions, own-category membership availability and normal purge preserved; ' + orders.size + ' distinct regular orders across 48 epochs with stable paging.');
} finally {
  storage.unresolvedCaseOwners=readCases;
  Date.now = clock;
  await new Promise(resolve => server.close(resolve));
}
